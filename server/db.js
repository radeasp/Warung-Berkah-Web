import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, '..', 'data', 'warung_berkah.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const sqlite = new Database(dbPath);

sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 5000');

sqlite.exec(`
    CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        price INTEGER NOT NULL,
        cost INTEGER DEFAULT 0,
        stock INTEGER NOT NULL,
        unit TEXT DEFAULT 'Pouch',
        minStock INTEGER DEFAULT 5,
        tier_prices_json TEXT DEFAULT '[]'
    );
`);

try {
    sqlite.exec(`ALTER TABLE products ADD COLUMN tier_prices_json TEXT DEFAULT '[]'`);
} catch (e) {
}
try {
    sqlite.exec(`ALTER TABLE products ADD COLUMN upc TEXT DEFAULT ''`);
} catch (e) {
}

sqlite.exec(`

    CREATE TABLE IF NOT EXISTS categories (
        name TEXT PRIMARY KEY,
        color TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        items_json TEXT NOT NULL,
        total INTEGER NOT NULL,
        pay INTEGER NOT NULL,
        change INTEGER NOT NULL,
        paymentMethod TEXT NOT NULL,
        voided INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS mutations (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        note TEXT NOT NULL,
        operator TEXT DEFAULT 'kasir'
    );

    CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_status (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schedules (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        phone TEXT DEFAULT '',
        totalDebt INTEGER DEFAULT 0,
        balance INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS customer_savings (
        id TEXT PRIMARY KEY,
        customerId TEXT NOT NULL,
        customerName TEXT NOT NULL,
        date TEXT NOT NULL,
        amount INTEGER NOT NULL,
        operator TEXT DEFAULT 'kasir'
    );

    CREATE TABLE IF NOT EXISTS kasbon_repayments (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        customerId TEXT NOT NULL,
        customerName TEXT NOT NULL,
        paymentMethod TEXT NOT NULL,
        trxId TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
        role TEXT PRIMARY KEY,
        name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_pins (
        role TEXT PRIMARY KEY,
        salt TEXT NOT NULL,
        pin_hash TEXT NOT NULL
    );
`);

try {
    sqlite.prepare('ALTER TABLE customers ADD COLUMN balance INTEGER DEFAULT 0').run();
} catch (_) { }
try {
    sqlite.prepare("ALTER TABLE mutations ADD COLUMN operator TEXT DEFAULT 'kasir'").run();
} catch (_) { }

export function hashPin(pin, salt) {
    return crypto.pbkdf2Sync(String(pin), String(salt), 10000, 32, 'sha256').toString('hex');
}

const userCount = sqlite.prepare('SELECT COUNT(*) as count FROM user_profiles').get().count;
if (userCount === 0) {
    const insertProfile = sqlite.prepare('INSERT INTO user_profiles (role, name) VALUES (?, ?)');
    insertProfile.run('kasir', 'Kasir Warung');
    insertProfile.run('pemilik', 'Pemilik Warung');
    insertProfile.run('admin', 'Administrator Sistem');
    insertProfile.run('pelanggan', 'Pelanggan');
}

const pinCount = sqlite.prepare('SELECT COUNT(*) as count FROM auth_pins').get().count;
if (pinCount === 0) {
    const insertPin = sqlite.prepare('INSERT INTO auth_pins (role, salt, pin_hash) VALUES (?, ?, ?)');

    ['kasir', 'pemilik', 'admin', 'system_reset'].forEach(role => {
        const salt = crypto.randomBytes(16).toString('hex');
        insertPin.run(role, salt, hashPin('000000', salt));
    });
}

const resetPinRow = sqlite.prepare("SELECT salt, pin_hash FROM auth_pins WHERE role = 'system_reset'").get();
if (!resetPinRow) {
    const resetSalt = crypto.randomBytes(16).toString('hex');
    sqlite.prepare('INSERT OR REPLACE INTO auth_pins (role, salt, pin_hash) VALUES (?, ?, ?)').run('system_reset', resetSalt, hashPin('000000', resetSalt));
}
try {
    sqlite.prepare("DELETE FROM settings WHERE key = 'resetPin'").run();
} catch (_) { }

const catCount = sqlite.prepare('SELECT COUNT(*) as count FROM categories').get().count;
if (catCount === 0) {
    const insertCat = sqlite.prepare('INSERT INTO categories (name, color) VALUES (?, ?)');
    const initialCats = [
        { name: 'Sembako', color: '#0d9488' },
        { name: 'Minuman', color: '#8b5cf6' },
        { name: 'Makanan', color: '#ec4899' },
        { name: 'Snack', color: '#f59e0b' },
        { name: 'Bumbu', color: '#ef4444' },
        { name: 'Kebutuhan Rumah', color: '#10b981' }
    ];
    for (const c of initialCats) {
        insertCat.run(c.name, c.color);
    }
}

const insertDefaultSetting = sqlite.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
insertDefaultSetting.run('shopName', '-');
insertDefaultSetting.run('shopAddress', '-');
insertDefaultSetting.run('shopPhone', '-');
insertDefaultSetting.run('receiptNote', '-');
insertDefaultSetting.run('lowStockThreshold', '5');

sqlite.prepare("INSERT OR IGNORE INTO store_status (id, status) VALUES (1, 'open')").run();

export function resetDatabase() {
    sqlite.prepare('DELETE FROM products').run();
    sqlite.prepare('DELETE FROM transactions').run();
    sqlite.prepare('DELETE FROM mutations').run();
    sqlite.prepare('DELETE FROM customers').run();
    sqlite.prepare('DELETE FROM customer_savings').run();
    sqlite.prepare('DELETE FROM kasbon_repayments').run();
    sqlite.prepare("INSERT OR REPLACE INTO store_status (id, status) VALUES (1, 'open')").run();

    sqlite.prepare('DELETE FROM user_profiles').run();
    const insertProfile = sqlite.prepare('INSERT INTO user_profiles (role, name) VALUES (?, ?)');
    insertProfile.run('kasir', 'Kasir Warung');
    insertProfile.run('pemilik', 'Pemilik Warung');
    insertProfile.run('admin', 'Administrator Sistem');
    insertProfile.run('pelanggan', 'Pelanggan');

    sqlite.prepare('DELETE FROM auth_pins').run();
    const insertPin = sqlite.prepare('INSERT INTO auth_pins (role, salt, pin_hash) VALUES (?, ?, ?)');
    ['kasir', 'pemilik', 'admin', 'system_reset'].forEach(role => {
        const salt = crypto.randomBytes(16).toString('hex');
        insertPin.run(role, salt, hashPin('000000', salt));
    });

    const setStmt = sqlite.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    setStmt.run('shopName', '-');
    setStmt.run('shopAddress', '-');
    setStmt.run('shopPhone', '-');
    setStmt.run('receiptNote', '-');
    setStmt.run('lowStockThreshold', '5');
    try {
        sqlite.prepare("DELETE FROM settings WHERE key = 'resetPin'").run();
    } catch (_) { }
}

export default sqlite;
