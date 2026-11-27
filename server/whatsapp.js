import makeWASocket, {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AUTH_DIR = path.join(__dirname, '..', 'data', 'wa_auth');

const DEFAULT_WA_LABELS = {
    omzet: 'Total Omzet',
    trxCount: 'Jumlah Transaksi',
    cashQrisHeader: 'Rincian Cash & QRIS',
    cash: 'Cash / Tunai',
    qris: 'QRIS',
    pribadi: 'Ambil Pribadi (Modal)',
    kasbonHeader: 'Catatan Kasbon',
    kasbonRepay: 'Pelunasan Kasbon',
    kasbonNew: 'Kasbon Baru',
    profit: 'Estimasi Laba Bersih',
    cashflowHeader: 'Arus Kas Manual',
    cashIn: 'Kas Masuk Tambahan',
    cashOut: 'Kas Keluar / Belanja',
    lowStock: 'Peringatan Stok Menipis'
};

const DEFAULT_WA_CONFIG = {
    enabled: false,
    recipients: [],
    frequency: 'daily', // 'daily' | 'on_close' | 'weekly' | 'manual'
    sendTime: '21:00',
    weeklyDay: 0, // 0 = Minggu ... 6 = Sabtu
    includeOmzet: true,
    includeTrxCount: true,
    includeCashQris: true,
    includeKasbon: true,
    includeProfit: false,
    includeCashflow: true,
    includeLowStock: true,
    customHeader: 'Laporan Penjualan Warung Berkah',
    labels: { ...DEFAULT_WA_LABELS }
};

let sock = null;
let waState = {
    status: 'disconnected', // 'disconnected' | 'connecting' | 'qr' | 'connected'
    qrDataUrl: null,
    connectedPhone: null,
    connectedName: null,
    lastError: null,
    lastSentAt: null,
    logs: []
};
let reconnectTimer = null;
let schedulerInterval = null;
let lastAutoTriggerKey = null;

function addLog(target, status, detail) {
    waState.logs.unshift({
        time: new Date().toISOString(),
        target: target || '-',
        status,
        detail
    });
    if (waState.logs.length > 25) {
        waState.logs = waState.logs.slice(0, 25);
    }
}

export function normalizePhoneNumber(raw) {
    let digits = String(raw || '').replace(/[^\d]/g, '');
    if (!digits) return null;
    if (digits.startsWith('0')) {
        digits = '62' + digits.slice(1);
    } else if (digits.startsWith('8')) {
        digits = '62' + digits;
    }
    return digits;
}

export function getWaConfig(sqlite) {
    try {
        const row = sqlite.prepare("SELECT value FROM schedules WHERE key = 'wa_config'").get();
        if (row && row.value) {
            const parsed = JSON.parse(row.value);
            return {
                ...DEFAULT_WA_CONFIG,
                ...parsed,
                labels: { ...DEFAULT_WA_LABELS, ...(parsed.labels || {}) }
            };
        }
    } catch (err) {
        console.error('[WA] Failed to load wa_config:', err);
    }
    return { ...DEFAULT_WA_CONFIG, labels: { ...DEFAULT_WA_LABELS } };
}

export function saveWaConfig(sqlite, config) {
    const merged = {
        ...DEFAULT_WA_CONFIG,
        ...config,
        labels: { ...DEFAULT_WA_LABELS, ...(config?.labels || {}) }
    };
    sqlite.prepare("INSERT OR REPLACE INTO schedules (key, value) VALUES ('wa_config', ?)").run(JSON.stringify(merged));
    return merged;
}

export function getWhatsAppStatus() {
    return {
        status: waState.status,
        qrDataUrl: waState.qrDataUrl,
        connectedPhone: waState.connectedPhone,
        connectedName: waState.connectedName,
        lastError: waState.lastError,
        lastSentAt: waState.lastSentAt,
        logs: waState.logs
    };
}

export async function connectWhatsApp() {
    if (waState.status === 'connected' || waState.status === 'connecting') {
        return getWhatsAppStatus();
    }

    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }

    waState.status = 'connecting';
    waState.lastError = null;
    waState.qrDataUrl = null;

    try {
        fs.mkdirSync(AUTH_DIR, { recursive: true });
        const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
        const { version } = await fetchLatestBaileysVersion();

        const logger = pino({ level: 'silent' });
        sock = makeWASocket({
            version,
            logger,
            auth: state,
            printQRInTerminal: false,
            browser: ['Warung Berkah POS', 'Chrome', '1.0.0'],
            syncFullHistory: false,
            markOnlineOnConnect: false
        });

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                try {
                    waState.qrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
                    waState.status = 'qr';
                    waState.lastError = null;
                } catch (err) {
                    console.error('[WA] QR generation error:', err);
                }
            }

            if (connection === 'open') {
                const jid = sock?.user?.id || '';
                const phone = jid.split(':')[0].split('@')[0];
                waState.status = 'connected';
                waState.qrDataUrl = null;
                waState.connectedPhone = phone || null;
                waState.connectedName = sock?.user?.name || 'WhatsApp Warung';
                waState.lastError = null;
                addLog('Sistem', 'SUCCESS', `Terhubung ke WhatsApp (${phone})`);
                console.log(`[WA] Connected as ${waState.connectedName} (${phone})`);
            }

            if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const isLoggedOut = statusCode === DisconnectReason.loggedOut;

                sock = null;
                waState.qrDataUrl = null;
                waState.connectedPhone = null;
                waState.connectedName = null;

                if (isLoggedOut) {
                    waState.status = 'disconnected';
                    waState.lastError = 'Sesi WhatsApp telah keluar (Logged Out). Silakan scan QR ulang.';
                    try {
                        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
                    } catch (_) { }
                    addLog('Sistem', 'INFO', 'Sesi WhatsApp terputus (Logged Out).');
                } else {
                    waState.status = 'disconnected';
                    const reasonMsg = lastDisconnect?.error?.message || 'Koneksi terputus';
                    waState.lastError = `${reasonMsg}. Mencoba menyambung ulang...`;
                    addLog('Sistem', 'WARN', `Koneksi terputus (${reasonMsg}), menyambung ulang dalam 5 detik...`);
                    reconnectTimer = setTimeout(() => {
                        connectWhatsApp();
                    }, 5000);
                }
            }
        });
    } catch (err) {
        console.error('[WA] Failed to connect:', err);
        waState.status = 'disconnected';
        waState.lastError = err.message || 'Gagal memulai koneksi WhatsApp.';
        sock = null;
    }

    return getWhatsAppStatus();
}

export async function disconnectWhatsApp(logout = true) {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }

    try {
        if (sock) {
            if (logout) {
                await sock.logout().catch(() => { });
            } else {
                sock.end(undefined);
            }
        }
    } catch (_) { }

    sock = null;
    waState.status = 'disconnected';
    waState.qrDataUrl = null;
    waState.connectedPhone = null;
    waState.connectedName = null;
    waState.lastError = null;

    if (logout) {
        try {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        } catch (_) { }
        addLog('Sistem', 'INFO', 'Koneksi WhatsApp diputuskan oleh Admin.');
    }

    return getWhatsAppStatus();
}

export async function sendWhatsAppMessage(rawPhone, text) {
    if (!sock || waState.status !== 'connected') {
        throw new Error('WhatsApp belum terhubung. Silakan scan QR terlebih dahulu.');
    }

    const phone = normalizePhoneNumber(rawPhone);
    if (!phone) {
        throw new Error(`Nomor tujuan tidak valid: ${rawPhone}`);
    }

    const jid = `${phone}@s.whatsapp.net`;
    await sock.sendMessage(jid, { text });
    waState.lastSentAt = new Date().toISOString();
    addLog(phone, 'SUCCESS', 'Laporan berhasil dikirim.');
    return { success: true, phone };
}

function formatRp(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
}

function getLocalDateStr(dateInput) {
    const d = dateInput ? new Date(dateInput) : new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

export function buildSalesReportText(sqlite, config, startDate, endDate) {
    const startStr = startDate || getLocalDateStr();
    const endStr = endDate || startStr;

    const settingsRows = sqlite.prepare('SELECT key, value FROM settings').all();
    const settings = {};
    settingsRows.forEach(r => { settings[r.key] = r.value; });
    const shopName = settings.shopName || 'Warung Berkah';

    const allTrx = sqlite.prepare('SELECT * FROM transactions').all().map(t => {
        let items = [];
        try { items = JSON.parse(t.items_json || '[]'); } catch (_) { }
        return { ...t, items, voided: Boolean(t.voided) };
    });

    const filteredTrx = allTrx.filter(t => {
        if (t.voided) return false;
        const dStr = getLocalDateStr(t.date);
        return dStr >= startStr && dStr <= endStr;
    });

    let totalOmzet = 0;
    let totalProfit = 0;
    let trxCount = 0;
    let cashTotal = 0;
    let qrisTotal = 0;
    let kasbonTotal = 0;
    let lunasTotal = 0;
    let pribadiCost = 0;
    const itemSoldMap = {};

    filteredTrx.forEach(t => {
        const pm = (t.paymentMethod || 'CASH').toUpperCase();
        if (pm === 'PRIBADI') {
            (t.items || []).forEach(it => {
                pribadiCost += (Number(it.cost) || 0) * (Number(it.qty) || 0);
            });
            return;
        }

        trxCount += 1;
        const paid = pm === 'KASBON' ? Number(t.pay || 0) : Number(t.total || 0);

        if (pm === 'CASH') {
            cashTotal += paid;
            totalOmzet += paid;
        } else if (pm === 'QRIS') {
            qrisTotal += paid;
            totalOmzet += paid;
        } else if (pm === 'KASBON') {
            kasbonTotal += Math.max(0, Number(t.total || 0) - paid);
            if (paid > 0) {
                cashTotal += paid;
                totalOmzet += paid;
            }
        } else if (pm === 'LUNAS_KASBON') {
            lunasTotal += Number(t.total || t.pay || 0);
            totalOmzet += Number(t.total || t.pay || 0);
        } else {
            totalOmzet += paid;
        }

        (t.items || []).forEach(it => {
            if (it.id === 'LUNAS_KASBON') return;
            const qty = Number(it.qty) || 0;
            const price = Number(it.price) || 0;
            const cost = Number(it.cost) || 0;
            totalProfit += (price - cost) * qty;

            if (!itemSoldMap[it.name]) {
                itemSoldMap[it.name] = { name: it.name, qty: 0, omzet: 0 };
            }
            itemSoldMap[it.name].qty += qty;
            itemSoldMap[it.name].omzet += price * qty;
        });
    });

    const periodLabel = startStr === endStr
        ? new Date(startStr + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        : `${startStr} s/d ${endStr}`;

    const L = { ...DEFAULT_WA_LABELS, ...(config.labels || {}) };
    const lines = [];
    lines.push(`*${config.customHeader || 'Laporan Penjualan ' + shopName}*`);
    lines.push(`Toko: *${shopName}*`);
    lines.push(`Periode: ${periodLabel}`);
    lines.push(`--------------------------------`);

    if (config.includeOmzet) {
        lines.push(`*${L.omzet}:* ${formatRp(totalOmzet)}`);
    }
    if (config.includeProfit) {
        lines.push(`*${L.profit}:* ${formatRp(totalProfit)}`);
    }
    if (config.includeTrxCount) {
        lines.push(`*${L.trxCount}:* ${trxCount} transaksi`);
    }

    if (config.includeCashQris) {
        lines.push('');
        lines.push(`*${L.cashQrisHeader}:*`);
        lines.push(`• ${L.cash}: ${formatRp(cashTotal)}`);
        lines.push(`• ${L.qris}: ${formatRp(qrisTotal)}`);
        if (pribadiCost > 0) {
            lines.push(`• ${L.pribadi}: ${formatRp(pribadiCost)}`);
        }
    }

    if (config.includeKasbon) {
        lines.push('');
        lines.push(`*${L.kasbonHeader}:*`);
        lines.push(`• ${L.kasbonRepay}: ${formatRp(lunasTotal)}`);
        lines.push(`• ${L.kasbonNew}: ${formatRp(kasbonTotal)}`);
    }

    if (config.includeCashflow) {
        const mutations = sqlite.prepare('SELECT * FROM mutations').all().filter(m => {
            const dStr = getLocalDateStr(m.date);
            return dStr >= startStr && dStr <= endStr;
        });
        const manualIn = mutations.filter(m => m.type === 'in').reduce((s, m) => s + Number(m.amount || 0), 0);
        const manualOut = mutations.filter(m => m.type === 'out').reduce((s, m) => s + Number(m.amount || 0), 0);

        lines.push('');
        lines.push(`*${L.cashflowHeader}:*`);
        lines.push(`• ${L.cashIn}: ${formatRp(manualIn)}`);
        lines.push(`• ${L.cashOut}: ${formatRp(manualOut)}`);
    }

    if (config.includeLowStock) {
        const lowProducts = sqlite.prepare('SELECT name, stock, unit, minStock FROM products WHERE stock <= COALESCE(minStock, 5) ORDER BY stock ASC LIMIT 8').all();
        lines.push('');
        lines.push(`*${L.lowStock}:*`);
        if (lowProducts.length > 0) {
            lowProducts.forEach(p => {
                lines.push(`• ${p.name}: sisa *${p.stock}* ${p.unit || 'pcs'}`);
            });
        } else {
            lines.push(`• Semua stok aman ✅`);
        }
    }

    lines.push('');
    lines.push(`_Dikirim otomatis oleh Sistem ${shopName}_`);

    return lines.join('\n');
}

export async function sendReportToConfiguredRecipients(sqlite, startDate, endDate) {
    const config = getWaConfig(sqlite);
    const recipients = (config.recipients || []).filter(r => String(r || '').trim().length > 0);
    if (recipients.length === 0) {
        throw new Error('Belum ada nomor WhatsApp tujuan yang diatur.');
    }

    const text = buildSalesReportText(sqlite, config, startDate, endDate);
    const results = [];

    for (const rawPhone of recipients) {
        try {
            const res = await sendWhatsAppMessage(rawPhone, text);
            results.push({ phone: rawPhone, success: true, normalized: res.phone });
        } catch (err) {
            addLog(rawPhone, 'ERROR', err.message);
            results.push({ phone: rawPhone, success: false, error: err.message });
        }
    }

    return { results, previewText: text };
}

export async function triggerOnCloseReport(sqlite) {
    try {
        const config = getWaConfig(sqlite);
        if (!config.enabled || config.frequency !== 'on_close') return;
        if (waState.status !== 'connected') return;

        const today = getLocalDateStr();
        const triggerKey = `on_close_${today}`;
        if (lastAutoTriggerKey === triggerKey) return;

        lastAutoTriggerKey = triggerKey;
        await sendReportToConfiguredRecipients(sqlite, today, today);
        console.log('[WA] Auto-sent on_close report.');
    } catch (err) {
        console.error('[WA] triggerOnCloseReport failed:', err.message);
    }
}

export function startWhatsAppScheduler(sqlite) {
    if (fs.existsSync(path.join(AUTH_DIR, 'creds.json'))) {
        connectWhatsApp().catch(err => console.error('[WA] Auto-connect on startup failed:', err.message));
    }

    if (schedulerInterval) return;

    schedulerInterval = setInterval(async () => {
        try {
            const config = getWaConfig(sqlite);
            if (!config.enabled || waState.status !== 'connected') return;
            if (config.frequency !== 'daily' && config.frequency !== 'weekly') return;

            const now = new Date();
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');
            const currentTime = `${hh}:${mm}`;
            const today = getLocalDateStr(now);

            if (currentTime !== (config.sendTime || '21:00')) return;

            if (config.frequency === 'weekly' && now.getDay() !== Number(config.weeklyDay ?? 0)) {
                return;
            }

            const triggerKey = `${config.frequency}_${today}_${currentTime}`;
            if (lastAutoTriggerKey === triggerKey) return;
            lastAutoTriggerKey = triggerKey;

            let startDate = today;
            if (config.frequency === 'weekly') {
                const start = new Date(now);
                start.setDate(start.getDate() - 6);
                startDate = getLocalDateStr(start);
            }

            await sendReportToConfiguredRecipients(sqlite, startDate, today);
            console.log(`[WA] Auto-sent ${config.frequency} report.`);
        } catch (err) {
            console.error('[WA] Scheduler error:', err.message);
        }
    }, 30000);
}
