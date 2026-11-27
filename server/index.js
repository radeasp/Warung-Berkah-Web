import express from 'express';
import cors from 'cors';
import os from 'os';
import crypto from 'crypto';
import sqlite, { resetDatabase, hashPin } from './db.js';
import {
    connectWhatsApp,
    disconnectWhatsApp,
    getWhatsAppStatus,
    getWaConfig,
    saveWaConfig,
    buildSalesReportText,
    sendReportToConfiguredRecipients,
    triggerOnCloseReport,
    startWhatsAppScheduler
} from './whatsapp.js';

const app = express();
const PORT = process.env.PORT || 3001;
let lastDataVersion = Date.now();

const getClientIp = (req) => {
    const raw = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
    const ip = raw.split(',')[0].trim();
    return ip.replace(/^::ffff:/, '');
};

const isPrivateOrLocalIp = (ip) => {
    if (!ip) return false;
    if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(ip)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(ip)) return true;
    if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(ip)) return true;
    if (/^(fe80|fc00|fd00):/i.test(ip)) return true;
    return false;
};

const isSuspiciousTunnelHost = (req) => {
    const host = (req.headers['host'] || '').toLowerCase();
    const xForwardedHost = (req.headers['x-forwarded-host'] || '').toLowerCase();
    const tunnelSignatures = [
        'ngrok', 'localtunnel', 'loca.lt', 'trycloudflare.com', 'pinggy.link',
        'serveo.net', 'pagekite.me', 'portmap.io', 'telebit.cloud', 'tunnel.me'
    ];
    return tunnelSignatures.some(sig => host.includes(sig) || xForwardedHost.includes(sig));
};

export const getLocalIpAddresses = () => {
    const interfaces = os.networkInterfaces();
    const addresses = [];
    for (const iface of Object.values(interfaces)) {
        for (const config of iface) {
            if (config.family === 'IPv4' && !config.internal) {
                addresses.push(config.address);
            }
        }
    }
    return addresses;
};

app.use((req, res, next) => {
    if (isSuspiciousTunnelHost(req)) {
        console.warn(`[CYBERSECURITY ALERT] Blocked tunnel request: Host=${req.headers.host}, Path=${req.url}`);
        return res.status(403).json({
            error: 'Akses Ditolak: Sistem POS lokal ini tidak mengizinkan akses melalui Public Tunneling demi keamanan data.',
            code: 'TUNNEL_FORBIDDEN'
        });
    }

    const clientIp = getClientIp(req);
    if (!isPrivateOrLocalIp(clientIp)) {
        console.warn(`[CYBERSECURITY ALERT] Blocked external WAN request from IP: ${clientIp} to ${req.url}`);
        return res.status(403).json({
            error: 'Akses Ditolak: Hanya perangkat yang terhubung ke jaringan lokal (WiFi/LAN rumah) yang diizinkan mengakses sistem ini.',
            code: 'WAN_IP_FORBIDDEN'
        });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=*');

    next();
});

app.use(cors());
app.use(express.json());

const handleError = (res, req, err) => {
    console.error(`[API Error ${req.method} ${req.url}]:`, err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
};

app.get('/api/products', (req, res) => {
    try {
        const products = sqlite.prepare('SELECT * FROM products ORDER BY category ASC, name ASC').all();
        const parsed = products.map(p => {
            let tierPrices = [];
            if (p.tier_prices_json) {
                try {
                    tierPrices = JSON.parse(p.tier_prices_json);
                } catch (e) { }
            }
            return {
                ...p,
                tierPrices
            };
        });
        res.json(parsed);
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveProducts = (req, res) => {
    try {
        const products = req.body;
        if (Array.isArray(products)) {
            const deleteStmt = sqlite.prepare('DELETE FROM products');
            const insertStmt = sqlite.prepare('INSERT INTO products (id, name, category, price, cost, stock, unit, minStock, tier_prices_json, upc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');

            const transaction = sqlite.transaction((prods) => {
                deleteStmt.run();
                for (const p of prods) {
                    const tierJson = JSON.stringify(p.tierPrices || []);
                    insertStmt.run(p.id, p.name, p.category, p.price, p.cost || 0, p.stock, p.unit || 'Pouch', p.minStock || 5, tierJson, p.upc || '');
                }
            });
            transaction(products);
            lastDataVersion = Date.now();
            res.json({ success: true, message: 'Products synced successfully' });
        } else {
            const { id, name, category, price, cost, stock, unit, minStock, tierPrices, upc } = products;
            const tierJson = JSON.stringify(tierPrices || []);
            const insertStmt = sqlite.prepare('INSERT OR REPLACE INTO products (id, name, category, price, cost, stock, unit, minStock, tier_prices_json, upc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            insertStmt.run(id, name, category, price, cost || 0, stock, unit || 'Pouch', minStock || 5, tierJson, upc || '');
            lastDataVersion = Date.now();
            res.json({ success: true, id });
        }
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/products', handleSaveProducts);
app.put('/api/products', handleSaveProducts);

app.delete('/api/products/:id', (req, res) => {
    try {
        const { id } = req.params;
        sqlite.prepare('DELETE FROM products WHERE id = ?').run(id);
        lastDataVersion = Date.now();
        res.json({ success: true, id });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.get('/api/categories', (req, res) => {
    try {
        const categories = sqlite.prepare('SELECT name, color FROM categories ORDER BY name ASC').all();
        res.json(categories);
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveCategories = (req, res) => {
    try {
        const categories = req.body;
        if (Array.isArray(categories)) {
            const deleteStmt = sqlite.prepare('DELETE FROM categories');
            const insertStmt = sqlite.prepare('INSERT INTO categories (name, color) VALUES (?, ?)');

            const transaction = sqlite.transaction((cats) => {
                deleteStmt.run();
                for (const c of cats) {
                    const name = typeof c === 'object' ? c.name : c;
                    const color = typeof c === 'object' && c.color ? c.color : '#0d9488';
                    insertStmt.run(name, color);
                }
            });
            transaction(categories);
            lastDataVersion = Date.now();
            res.json({ success: true, message: 'Categories synced successfully' });
        } else {
            const { name, color } = categories;
            sqlite.prepare('INSERT OR REPLACE INTO categories (name, color) VALUES (?, ?)').run(name, color || '#0d9488');
            lastDataVersion = Date.now();
            res.json({ success: true, name });
        }
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/categories', handleSaveCategories);
app.put('/api/categories', handleSaveCategories);

app.delete('/api/categories/:name', (req, res) => {
    try {
        const { name } = req.params;
        sqlite.prepare('DELETE FROM categories WHERE name = ?').run(name);
        lastDataVersion = Date.now();
        res.json({ success: true, name });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.get('/api/transactions', (req, res) => {
    try {
        const rows = sqlite.prepare('SELECT * FROM transactions ORDER BY date DESC').all();
        const transactions = rows.map(r => {
            let items = [];
            let customerName = '';
            let debt = 0;
            let repayMethodDetail = '';
            let op = 'kasir';
            let conf = 'kasir';
            try {
                const parsed = JSON.parse(r.items_json);
                if (Array.isArray(parsed)) {
                    items = parsed;
                } else if (parsed && typeof parsed === 'object') {
                    items = parsed.items || [];
                    customerName = parsed.customerName || '';
                    debt = parsed.debt !== undefined ? parsed.debt : (parsed.remainingDebt || 0);
                    repayMethodDetail = parsed.repayMethodDetail || '';
                    op = parsed.operator || parsed.confirmedBy || 'kasir';
                    conf = parsed.confirmedBy || parsed.operator || 'kasir';
                }
            } catch (e) {
                items = [];
            }
            return {
                id: r.id,
                date: r.date,
                items,
                total: r.total,
                pay: r.pay,
                change: r.change,
                paymentMethod: r.paymentMethod,
                customerName: customerName || r.customerName || '',
                debt: debt || 0,
                repayMethodDetail: repayMethodDetail || '',
                operator: op,
                confirmedBy: conf,
                voided: r.voided === 1
            };
        });
        res.json(transactions);
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveTransactions = (req, res) => {
    try {
        const trxs = req.body;
        if (Array.isArray(trxs)) {
            const deleteStmt = sqlite.prepare('DELETE FROM transactions');
            const insertStmt = sqlite.prepare('INSERT INTO transactions (id, date, items_json, total, pay, change, paymentMethod, voided) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');

            const transaction = sqlite.transaction((items) => {
                deleteStmt.run();
                for (const t of items) {
                    const payloadJson = JSON.stringify({
                        items: t.items || [],
                        customerName: t.customerName || '',
                        debt: t.debt !== undefined ? t.debt : (t.remainingDebt || 0),
                        repayMethodDetail: t.repayMethodDetail || '',
                        operator: t.operator || t.confirmedBy || 'kasir',
                        confirmedBy: t.confirmedBy || t.operator || 'kasir'
                    });
                    insertStmt.run(t.id, t.date, payloadJson, t.total, t.pay, t.change, t.paymentMethod || 'CASH', t.voided ? 1 : 0);
                }
            });
            transaction(trxs);
            lastDataVersion = Date.now();
            res.json({ success: true });
        } else {
            const { id, date, items, total, pay, change, paymentMethod, customerName, debt, remainingDebt, repayMethodDetail, operator, confirmedBy, voided } = trxs;
            const payloadJson = JSON.stringify({
                items: items || [],
                customerName: customerName || '',
                debt: debt !== undefined ? debt : (remainingDebt || 0),
                repayMethodDetail: repayMethodDetail || '',
                operator: operator || confirmedBy || 'kasir',
                confirmedBy: confirmedBy || operator || 'kasir'
            });
            const insertStmt = sqlite.prepare('INSERT OR REPLACE INTO transactions (id, date, items_json, total, pay, change, paymentMethod, voided) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            insertStmt.run(id, date, payloadJson, total, pay, change, paymentMethod || 'CASH', voided ? 1 : 0);
            lastDataVersion = Date.now();
            res.json({ success: true, id });
        }
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/transactions', handleSaveTransactions);
app.put('/api/transactions', handleSaveTransactions);

app.get('/api/customers', (req, res) => {
    try {
        const customers = sqlite.prepare('SELECT * FROM customers ORDER BY name ASC').all();
        res.json(customers);
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveCustomers = (req, res) => {
    try {
        const customers = req.body;
        if (Array.isArray(customers)) {
            const deleteStmt = sqlite.prepare('DELETE FROM customers');
            const insertStmt = sqlite.prepare('INSERT INTO customers (id, name, phone, totalDebt, balance) VALUES (?, ?, ?, ?, ?)');
            const transaction = sqlite.transaction((list) => {
                deleteStmt.run();
                for (const c of list) {
                    insertStmt.run(c.id, c.name, c.phone || '', c.totalDebt || 0, c.balance || 0);
                }
            });
            transaction(customers);
            lastDataVersion = Date.now();
            res.json({ success: true });
        } else {
            const { id, name, phone, totalDebt, balance } = customers;
            const insertStmt = sqlite.prepare('INSERT OR REPLACE INTO customers (id, name, phone, totalDebt, balance) VALUES (?, ?, ?, ?, ?)');
            insertStmt.run(id, name, phone || '', totalDebt || 0, balance || 0);
            lastDataVersion = Date.now();
            res.json({ success: true, id });
        }
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/customers', handleSaveCustomers);
app.put('/api/customers', handleSaveCustomers);

app.delete('/api/customers/:id', (req, res) => {
    try {
        const { id } = req.params;
        sqlite.prepare('DELETE FROM customers WHERE id = ?').run(id);
        lastDataVersion = Date.now();
        res.json({ success: true, id });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.get('/api/customers/savings', (req, res) => {
    try {
        const savings = sqlite.prepare('SELECT * FROM customer_savings ORDER BY date DESC').all();
        res.json(savings);
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/customers/deposit', (req, res) => {
    try {
        const { customerId, customerName, amount, operator } = req.body;
        const amt = parseInt(amount) || 0;
        if (amt <= 0 || !customerName) {
            return res.status(400).json({ error: 'Nominal tabungan dan nama pelanggan wajib diisi!' });
        }

        const customer = sqlite.prepare('SELECT * FROM customers WHERE id = ? OR name = ?').get(customerId, customerName);
        if (!customer) {
            return res.status(404).json({ error: 'Data pelanggan tidak ditemukan!' });
        }

        if ((customer.totalDebt || 0) > 0) {
            return res.status(400).json({ error: 'Pelanggan masih memiliki hutang kasbon! Tabungan hanya dapat ditambahkan jika kasbon sudah lunas.' });
        }

        const newBalance = (customer.balance || 0) + amt;
        sqlite.prepare('UPDATE customers SET balance = ? WHERE id = ?').run(newBalance, customer.id);

        const savingsId = `SAV-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const nowIso = new Date().toISOString();
        const op = operator || 'kasir';

        sqlite.prepare('INSERT INTO customer_savings (id, customerId, customerName, date, amount, operator) VALUES (?, ?, ?, ?, ?, ?)')
            .run(savingsId, customer.id, customer.name, nowIso, amt, op);

        lastDataVersion = Date.now();
        res.json({
            success: true,
            message: `Tabungan sebesar ${amt} berhasil disimpan untuk ${customer.name}!`,
            savingsId,
            newBalance
        });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/kasbon/repay', (req, res) => {
    try {
        const { customerId, customerName, amount, paymentMethod, repayMethodDetail, operator, confirmedBy } = req.body;
        const amt = parseInt(amount) || 0;
        if (amt <= 0 || !customerName) {
            return res.status(400).json({ error: 'Nominal pelunasan dan nama pelanggan wajib diisi!' });
        }

        const customer = sqlite.prepare('SELECT * FROM customers WHERE id = ? OR name = ?').get(customerId, customerName);
        let newDebt = 0;
        if (customer) {
            newDebt = Math.max(0, (customer.totalDebt || 0) - amt);
            sqlite.prepare('UPDATE customers SET totalDebt = ? WHERE id = ?').run(newDebt, customer.id);
        }

        let repayId = req.body.repayId || req.body.id;
        const now = new Date();
        const nowIso = now.toISOString();

        if (!repayId) {
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            const prefix = `BKH-${year}${month}${day}`;

            const existing = sqlite.prepare("SELECT id FROM transactions WHERE id LIKE ?").all(`%${prefix}%`);
            let maxSeq = existing.length;
            existing.forEach(r => {
                const match = r.id.match(new RegExp(`${prefix}-(\\d+)`));
                if (match && match[1]) {
                    const num = parseInt(match[1], 10);
                    if (num > maxSeq) maxSeq = num;
                }
            });
            repayId = `#${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
        }

        const opRole = operator || confirmedBy || 'kasir';

        const payloadJson = JSON.stringify({
            items: [{ id: 'LUNAS_KASBON', name: `Pelunasan Kasbon - ${customerName}`, price: amt, qty: 1 }],
            customerName: customerName,
            remainingDebt: newDebt,
            repayMethodDetail: repayMethodDetail || 'CASH',
            operator: opRole,
            confirmedBy: opRole
        });

        sqlite.prepare('INSERT INTO transactions (id, date, items_json, total, pay, change, paymentMethod, voided) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .run(repayId, nowIso, payloadJson, amt, amt, 0, 'LUNAS_KASBON', 0);

        lastDataVersion = Date.now();
        res.json({ success: true, repayId, newDebt });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.get('/api/mutations', (req, res) => {
    try {
        const mutations = sqlite.prepare("SELECT id, date, type, amount, note, COALESCE(operator, 'kasir') as operator FROM mutations ORDER BY date DESC").all();
        res.json(mutations);
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveMutations = (req, res) => {
    try {
        const mutations = req.body;
        if (Array.isArray(mutations)) {
            const deleteStmt = sqlite.prepare('DELETE FROM mutations');
            const insertStmt = sqlite.prepare('INSERT INTO mutations (id, date, type, amount, note, operator) VALUES (?, ?, ?, ?, ?, ?)');

            const transaction = sqlite.transaction((items) => {
                deleteStmt.run();
                for (const m of items) {
                    insertStmt.run(m.id, m.date, m.type, m.amount, m.note, m.operator || m.confirmedBy || 'kasir');
                }
            });
            transaction(mutations);
            lastDataVersion = Date.now();
            res.json({ success: true });
        } else {
            const { id, date, type, amount, note, operator, confirmedBy } = mutations;
            const insertStmt = sqlite.prepare('INSERT OR REPLACE INTO mutations (id, date, type, amount, note, operator) VALUES (?, ?, ?, ?, ?, ?)');
            insertStmt.run(id, date, type, amount, note, operator || confirmedBy || 'kasir');
            lastDataVersion = Date.now();
            res.json({ success: true, id });
        }
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/mutations', handleSaveMutations);
app.put('/api/mutations', handleSaveMutations);

app.get('/api/settings', (req, res) => {
    try {
        const rows = sqlite.prepare("SELECT key, value FROM settings WHERE key != 'resetPin'").all();
        const settings = {};
        for (const r of rows) {
            if (r.key === 'lowStockThreshold') {
                settings[r.key] = parseInt(r.value) || 5;
            } else {
                settings[r.key] = r.value;
            }
        }
        res.json(settings);
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveSettings = (req, res) => {
    try {
        const settings = req.body;
        const insertStmt = sqlite.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
        const transaction = sqlite.transaction((obj) => {
            for (const [key, val] of Object.entries(obj)) {
                if (key !== 'resetPin') {
                    insertStmt.run(key, String(val));
                }
            }
        });
        transaction(settings);
        lastDataVersion = Date.now();
        res.json({ success: true });
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/settings', handleSaveSettings);
app.put('/api/settings', handleSaveSettings);

app.get('/api/status', (req, res) => {
    try {
        const row = sqlite.prepare('SELECT status FROM store_status WHERE id = 1').get();
        res.json({ status: row ? row.status : 'open' });
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveStatus = (req, res) => {
    try {
        const { status } = req.body;
        sqlite.prepare('INSERT OR REPLACE INTO store_status (id, status) VALUES (1, ?)').run(status);
        lastDataVersion = Date.now();
        if (status === 'closed') {
            triggerOnCloseReport(sqlite);
        }
        res.json({ success: true, status });
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/status', handleSaveStatus);
app.put('/api/status', handleSaveStatus);

app.get('/api/config/:key', (req, res) => {
    try {
        const { key } = req.params;
        const row = sqlite.prepare('SELECT value FROM schedules WHERE key = ?').get(key);
        res.json({ key, value: row ? row.value : '' });
    } catch (err) {
        handleError(res, req, err);
    }
});

const handleSaveConfig = (req, res) => {
    try {
        const { key } = req.params;
        const { value } = req.body;
        sqlite.prepare('INSERT OR REPLACE INTO schedules (key, value) VALUES (?, ?)').run(key, String(value || ''));
        lastDataVersion = Date.now();
        res.json({ success: true, key, value });
    } catch (err) {
        handleError(res, req, err);
    }
};

app.post('/api/config/:key', handleSaveConfig);
app.put('/api/config/:key', handleSaveConfig);

app.post('/api/delete-transactions-by-date', (req, res) => {
    try {
        const { resetPin, startDate, endDate } = req.body;

        if (!verifyResetPin(resetPin)) {
            return res.status(400).json({ error: 'PIN Keamanan Reset Salah!' });
        }

        if (!startDate || !endDate) {
            return res.status(400).json({ error: 'Pilih rentang tanggal mulai dan tanggal selesai!' });
        }

        const startISO = `${startDate}T00:00:00.000Z`;
        const endISO = `${endDate}T23:59:59.999Z`;

        const result = sqlite.prepare('DELETE FROM transactions WHERE date >= ? AND date <= ?').run(startISO, endISO);
        res.json({ success: true, count: result.changes, message: `${result.changes} transaksi berhasil dihapus.` });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/reset-database', (req, res) => {
    try {
        const { resetPin } = req.body;

        if (!verifyResetPin(resetPin)) {
            return res.status(400).json({ error: 'PIN Keamanan Reset Salah!' });
        }

        resetDatabase();

        currentSessionEpoch = Date.now();
        activeSessions.clear();
        currentAdminSessionToken = null;

        Object.keys(posSessions).forEach(r => {
            posSessions[r] = { items: [], paymentMethod: null, payInputVal: '', changeVal: 0, customerName: '', lastActive: Date.now() };
        });
        posAccessQueue = [];
        activeCustomerCartOwner = 'kasir';
        lastPaymentCancellation = { role: null, reason: null, timestamp: 0 };
        lastSyncedReceipt = { trx: null, timestamp: 0 };
        lastDataVersion = Date.now();

        res.json({ success: true, message: 'Seluruh database dan PIN seluruh akun berhasil di-reset ke default (000000)! Seluruh sesi telah dikeluarkan.' });
    } catch (err) {
        handleError(res, req, err);
    }
});

let currentSessionEpoch = Date.now();
const activeSessions = new Map();
let currentAdminSessionToken = null;

const posSessions = {
    kasir: { items: [], paymentMethod: null, payInputVal: '', changeVal: 0, customerName: '', lastActive: Date.now() },
    pemilik: { items: [], paymentMethod: null, payInputVal: '', changeVal: 0, customerName: '', lastActive: Date.now() },
    admin: { items: [], paymentMethod: null, payInputVal: '', changeVal: 0, customerName: '', lastActive: Date.now() }
};
let activeCustomerCartOwner = 'kasir';
let posAccessQueue = [];
const takeoverCooldowns = { kasir: 0, pemilik: 0, admin: 0 };
let lastPaymentCancellation = { role: null, reason: null, timestamp: 0 };
let lastSyncedReceipt = { trx: null, timestamp: 0 };

const getUserProfiles = () => {
    try {
        const rows = sqlite.prepare('SELECT role, name FROM user_profiles').all();
        const profiles = {
            kasir: 'Kasir Warung',
            pemilik: 'Pemilik Warung',
            admin: 'Administrator Sistem',
            pelanggan: 'Pelanggan'
        };
        rows.forEach(r => {
            profiles[r.role] = r.name;
        });
        return profiles;
    } catch (e) {
        return {
            kasir: 'Kasir Warung',
            pemilik: 'Pemilik Warung',
            admin: 'Administrator Sistem',
            pelanggan: 'Pelanggan'
        };
    }
};

app.get('/api/auth/profiles', (req, res) => {
    try {
        res.json(getUserProfiles());
    } catch (err) {
        handleError(res, req, err);
    }
});

app.put('/api/auth/profile', (req, res) => {
    try {
        const { role, name } = req.body;
        if (!role || !name || !name.trim()) {
            return res.status(400).json({ error: 'Nama pengguna tidak boleh kosong.' });
        }
        const cleanName = name.trim();
        sqlite.prepare('INSERT OR REPLACE INTO user_profiles (role, name) VALUES (?, ?)').run(role, cleanName);
        lastDataVersion = Date.now();
        res.json({ success: true, role, name: cleanName, profiles: getUserProfiles() });
    } catch (err) {
        handleError(res, req, err);
    }
});

const loginAttempts = new Map();

const checkLoginRateLimit = (ip, role) => {
    const key = `${ip}_${role}`;
    const now = Date.now();
    const record = loginAttempts.get(key);

    if (record) {
        if (record.lockoutUntil && record.lockoutUntil > now) {
            const remainingSec = Math.ceil((record.lockoutUntil - now) / 1000);
            return {
                allowed: false,
                message: `Terlalu banyak percobaan PIN gagal. Akses akun terkunci sementara selama ${remainingSec} detik demi keamanan.`
            };
        }
        if (record.lockoutUntil && record.lockoutUntil <= now) {
            loginAttempts.delete(key);
        }
    }
    return { allowed: true };
};

const recordFailedLogin = (ip, role) => {
    const key = `${ip}_${role}`;
    const now = Date.now();
    const record = loginAttempts.get(key) || { attempts: 0, firstAttempt: now };

    record.attempts += 1;
    if (record.attempts >= 5) {
        record.lockoutUntil = now + (5 * 60 * 1000);
    }
    loginAttempts.set(key, record);
    return record;
};

const recordSuccessfulLogin = (ip, role) => {
    const key = `${ip}_${role}`;
    loginAttempts.delete(key);
};

const verifyRolePin = (role, inputPin) => {
    try {
        const row = sqlite.prepare('SELECT salt, pin_hash FROM auth_pins WHERE role = ?').get(role);
        if (!row) {
            const defaults = { kasir: '000000', pemilik: '000000', admin: '000000' };
            return defaults[role] === inputPin;
        }
        const calculatedHash = hashPin(inputPin, row.salt);
        const hashA = Buffer.from(calculatedHash);
        const hashB = Buffer.from(row.pin_hash);
        if (hashA.length !== hashB.length) return false;
        return crypto.timingSafeEqual(hashA, hashB);
    } catch (err) {
        console.error(`Error verifying PIN for ${role}:`, err);
        return false;
    }
};

const verifyResetPin = (inputPin) => {
    try {
        if (!inputPin) return false;
        const row = sqlite.prepare("SELECT salt, pin_hash FROM auth_pins WHERE role = 'system_reset'").get();
        if (!row) {
            return String(inputPin) === '000000';
        }
        const calculatedHash = hashPin(String(inputPin), row.salt);
        const hashA = Buffer.from(calculatedHash);
        const hashB = Buffer.from(row.pin_hash);
        if (hashA.length !== hashB.length) return false;
        return crypto.timingSafeEqual(hashA, hashB);
    } catch (err) {
        console.error('Error verifying reset PIN:', err);
        return false;
    }
};

app.post('/api/auth/login', (req, res) => {
    try {
        const { role, pin } = req.body;
        const profiles = getUserProfiles();
        const clientIp = getClientIp(req);

        if (role === 'pelanggan') {
            const token = 'pelanggan_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
            activeSessions.set(token, { role: 'pelanggan', sessionEpoch: currentSessionEpoch, createdAt: Date.now() });
            return res.json({
                success: true,
                user: {
                    role: 'pelanggan',
                    name: profiles.pelanggan || 'Pelanggan',
                    token,
                    sessionEpoch: currentSessionEpoch,
                    loginAt: new Date().toISOString()
                }
            });
        }

        if (!['kasir', 'pemilik', 'admin'].includes(role)) {
            return res.status(400).json({ error: 'Role akun tidak dikenali.' });
        }

        const rateLimitCheck = checkLoginRateLimit(clientIp, role);
        if (!rateLimitCheck.allowed) {
            return res.status(429).json({ error: rateLimitCheck.message });
        }

        const isPinValid = verifyRolePin(role, pin);
        if (!isPinValid) {
            const failedRecord = recordFailedLogin(clientIp, role);
            const remainingAttempts = Math.max(0, 5 - failedRecord.attempts);
            if (failedRecord.lockoutUntil) {
                return res.status(429).json({
                    error: 'PIN salah 5 kali! Akun dikunci sementara selama 5 menit demi keamanan sistem.'
                });
            }
            return res.status(401).json({
                error: `PIN ${role.toUpperCase()} tidak sesuai! (Sisa percobaan: ${remainingAttempts})`
            });
        }

        recordSuccessfulLogin(clientIp, role);

        const token = `${role}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        if (role === 'admin') {
            currentAdminSessionToken = token;
        }
        activeSessions.set(token, { role, sessionEpoch: currentSessionEpoch, createdAt: Date.now() });

        return res.json({
            success: true,
            user: {
                role,
                name: profiles[role] || role,
                token,
                sessionEpoch: currentSessionEpoch,
                loginAt: new Date().toISOString()
            }
        });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/auth/change-pin', (req, res) => {
    try {
        const { role, oldPin, newPin, targetRole } = req.body;
        const effectiveRole = (role === 'admin' && targetRole) ? targetRole : role;

        if (!['kasir', 'pemilik', 'admin', 'system_reset'].includes(effectiveRole)) {
            return res.status(400).json({ error: 'Role akun tidak valid.' });
        }

        if (effectiveRole === 'system_reset' && role !== 'admin') {
            return res.status(403).json({ error: 'Hanya Administrator yang berhak mengubah PIN Reset Sistem.' });
        }

        if (!oldPin || !newPin) {
            return res.status(400).json({ error: 'PIN lama dan PIN baru wajib diisi!' });
        }

        if (newPin.length < 4 || newPin.length > 8 || !/^\d+$/.test(newPin)) {
            return res.status(400).json({ error: 'PIN baru harus berupa angka 4-8 digit!' });
        }

        const isOldPinValid = verifyRolePin(role, oldPin);
        if (!isOldPinValid) {
            return res.status(401).json({ error: 'PIN lama Anda tidak sesuai!' });
        }

        const newSalt = crypto.randomBytes(16).toString('hex');
        const newHash = hashPin(newPin, newSalt);

        sqlite.prepare('INSERT OR REPLACE INTO auth_pins (role, salt, pin_hash) VALUES (?, ?, ?)').run(effectiveRole, newSalt, newHash);

        lastDataVersion = Date.now();
        console.log(`[AUTH] PIN for role ${effectiveRole} successfully updated.`);
        const roleLabel = effectiveRole === 'system_reset' ? 'Keamanan Reset Sistem' : `akun ${effectiveRole.toUpperCase()}`;
        res.json({ success: true, message: `PIN ${roleLabel} berhasil diperbarui!` });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.get('/api/network-info', (req, res) => {
    try {
        const localIps = getLocalIpAddresses();
        const clientIp = getClientIp(req);
        res.json({
            success: true,
            localIps,
            clientIp,
            port: 3000,
            apiPort: PORT,
            accessUrls: localIps.map(ip => `http://${ip}:3000`),
            security: {
                lanWhitelisting: true,
                antiTunneling: true,
                bruteForceShield: true,
                pinHashing: true
            }
        });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.get('/api/auth/validate-session', (req, res) => {
    try {
        const { role, token, sessionEpoch } = req.query;
        if (!token) {
            return res.json({ valid: false, message: 'Token sesi tidak ditemukan.' });
        }
        if (sessionEpoch && Number(sessionEpoch) !== currentSessionEpoch) {
            return res.json({ valid: false, message: 'Sesi akun telah berakhir atau database telah di-reset. Silakan masuk kembali.' });
        }
        if (role === 'admin') {
            if (!currentAdminSessionToken || currentAdminSessionToken !== token) {
                return res.json({ valid: false, message: 'Sesi Administrator telah dialihkan ke perangkat lain atau telah berakhir.' });
            }
        }
        if (!activeSessions.has(token)) {
            return res.json({ valid: false, message: 'Sesi akun telah berakhir atau database telah di-reset. Silakan masuk kembali.' });
        }
        res.json({ valid: true });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/auth/logout', (req, res) => {
    try {
        const { role, token } = req.body || {};
        if (role === 'admin' && currentAdminSessionToken === token) {
            currentAdminSessionToken = null;
        }
        if (token) {
            activeSessions.delete(token);
        }
        res.json({ success: true });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.get('/api/pos/state', (req, res) => {
    try {
        const profiles = getUserProfiles();
        res.json({
            sessions: posSessions,
            activeCustomerCartOwner,
            posAccessQueue,
            takeoverCooldowns,
            lastPaymentCancellation,
            lastSyncedReceipt,
            profiles
        });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/pos/session', (req, res) => {
    try {
        const { role, items, paymentMethod, payInputVal, changeVal, customerName, isViewingPos } = req.body;
        if (!role || role === 'pelanggan') {
            return res.status(400).json({ error: 'Role tidak valid untuk sesi POS.' });
        }

        if (!posSessions[role]) {
            posSessions[role] = {};
        }

        posSessions[role] = {
            items: Array.isArray(items) ? items : (posSessions[role].items || []),
            paymentMethod: paymentMethod !== undefined ? paymentMethod : posSessions[role].paymentMethod,
            payInputVal: payInputVal !== undefined ? payInputVal : posSessions[role].payInputVal,
            changeVal: changeVal !== undefined ? changeVal : posSessions[role].changeVal,
            customerName: customerName !== undefined ? customerName : posSessions[role].customerName,
            lastActive: Date.now()
        };

        if (isViewingPos) {
            if (!posAccessQueue.includes(role)) {
                posAccessQueue.push(role);
            }
            if (!activeCustomerCartOwner || !posAccessQueue.includes(activeCustomerCartOwner)) {
                activeCustomerCartOwner = role;
            }
        }

        lastDataVersion = Date.now();
        res.json({ success: true, session: posSessions[role], activeCustomerCartOwner });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/pos/takeover', (req, res) => {
    try {
        const { role } = req.body;
        if (!role || role === 'pelanggan') {
            return res.status(400).json({ error: 'Role tidak valid.' });
        }

        const now = Date.now();
        const lastTakeover = takeoverCooldowns[role] || 0;
        const elapsed = now - lastTakeover;

        if (elapsed < 5000) {
            const remainingSec = Math.ceil((5000 - elapsed) / 1000);
            return res.status(429).json({
                error: `Tombol dalam cooldown. Silakan tunggu ${remainingSec} detik lagi.`,
                remainingSec
            });
        }

        activeCustomerCartOwner = role;
        takeoverCooldowns[role] = now;

        posAccessQueue = [role, ...posAccessQueue.filter(r => r !== role)];

        lastDataVersion = Date.now();
        res.json({
            success: true,
            activeCustomerCartOwner,
            cooldownUntil: now + 5000
        });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/pos/cancel-payment', (req, res) => {
    try {
        const { role, reason } = req.body;
        const targetRole = role || activeCustomerCartOwner;

        lastPaymentCancellation = {
            role: targetRole,
            reason: reason || 'Pelanggan membatalkan metode pembelian.',
            timestamp: Date.now()
        };

        if (posSessions[targetRole]) {
            posSessions[targetRole].paymentMethod = null;
        }

        lastDataVersion = Date.now();
        res.json({ success: true, targetRole });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/pos/receipt-sync', (req, res) => {
    try {
        const { trx } = req.body;
        lastSyncedReceipt = {
            trx: trx || null,
            timestamp: Date.now()
        };
        lastDataVersion = Date.now();
        res.json({ success: true, syncedReceipt: lastSyncedReceipt });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/pos/complete-transaction', (req, res) => {
    try {
        const { role } = req.body;
        if (posSessions[role]) {
            posSessions[role] = {
                items: [],
                paymentMethod: null,
                payInputVal: '',
                changeVal: 0,
                customerName: '',
                lastActive: Date.now()
            };
        }

        posAccessQueue = posAccessQueue.filter(r => r !== role);
        if (posAccessQueue.length > 0) {
            activeCustomerCartOwner = posAccessQueue[0];
        }

        lastDataVersion = Date.now();
        res.json({ success: true, activeCustomerCartOwner });
    } catch (err) {
        handleError(res, req, err);
    }
});

const requireAdmin = (req, res, next) => {
    const token = req.headers['x-admin-token'] || req.query.token;
    if (!token || token !== currentAdminSessionToken || !activeSessions.has(token)) {
        return res.status(403).json({
            error: 'Akses Ditolak: Fitur ini hanya dapat diakses oleh akun Administrator.'
        });
    }
    const sess = activeSessions.get(token);
    if (!sess || sess.role !== 'admin' || sess.sessionEpoch !== currentSessionEpoch) {
        return res.status(403).json({
            error: 'Sesi Administrator tidak valid atau telah berakhir.'
        });
    }
    next();
};

app.get('/api/whatsapp/status', requireAdmin, (req, res) => {
    try {
        res.json({
            ...getWhatsAppStatus(),
            config: getWaConfig(sqlite)
        });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/whatsapp/connect', requireAdmin, async (req, res) => {
    try {
        const status = await connectWhatsApp();
        res.json({ success: true, ...status });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/whatsapp/disconnect', requireAdmin, async (req, res) => {
    try {
        const status = await disconnectWhatsApp(true);
        res.json({ success: true, ...status });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.put('/api/whatsapp/config', requireAdmin, (req, res) => {
    try {
        const saved = saveWaConfig(sqlite, req.body || {});
        res.json({ success: true, config: saved });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/whatsapp/preview', requireAdmin, (req, res) => {
    try {
        const { config, startDate, endDate } = req.body || {};
        const effectiveConfig = config ? { ...getWaConfig(sqlite), ...config } : getWaConfig(sqlite);
        const previewText = buildSalesReportText(sqlite, effectiveConfig, startDate, endDate);
        res.json({ success: true, previewText });
    } catch (err) {
        handleError(res, req, err);
    }
});

app.post('/api/whatsapp/send-now', requireAdmin, async (req, res) => {
    try {
        const { startDate, endDate } = req.body || {};
        const out = await sendReportToConfiguredRecipients(sqlite, startDate, endDate);
        res.json({ success: true, ...out });
    } catch (err) {
        res.status(400).json({ error: err.message || 'Gagal mengirim laporan WhatsApp.' });
    }
});

app.get('/api/sync/state', (req, res) => {
    res.json({ version: lastDataVersion });
});

app.use(express.static('public'));

app.listen(PORT, '0.0.0.0', () => {
    const localIps = getLocalIpAddresses();
    console.log('\n============================================================');
    console.log('  WARUNG BERKAH POS  ');
    console.log('============================================================');
    startWhatsAppScheduler(sqlite);
});
