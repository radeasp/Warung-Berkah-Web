async function fetchJson(url, options = {}) {
    const res = await fetch(url, options);
    if (!res.ok) {
        let errDetail = `HTTP ${res.status} ${res.statusText}`;
        try {
            const data = await res.json();
            if (data && data.error) errDetail += `: ${data.error}`;
        } catch (_) { }
        throw new Error(`Gagal memuat ${url} (${errDetail})`);
    }
    return res.json();
}

class DB {
    constructor() {
        this._cache = {
            products: [],
            categories: [],
            transactions: [],
            mutations: [],
            customers: [],
            settings: {},
            status: 'open',
            schedConfig: {
                schedEnabled: false,
                alarmEnabled: false,
                daySchedules: {}
            },
            profiles: {
                kasir: 'Kasir Warung',
                pemilik: 'Pemilik Warung',
                admin: 'Administrator Sistem',
                pelanggan: 'Pelanggan'
            },
            posState: {
                sessions: {},
                activeCustomerCartOwner: 'kasir',
                posAccessQueue: [],
                takeoverCooldowns: {},
                lastPaymentCancellation: null,
                lastSyncedReceipt: null
            }
        };
        this._ready = false;
        this._syncInterval = null;
        this._lastDataVersion = 0;
    }

    async init(maxRetries = 5, retryDelayMs = 1000) {
        let lastErr = null;
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                const [products, categories, transactions, mutations, customers, settings, statusRes, schedEnabledRes, alarmEnabledRes, daySchedulesRes, profilesRes, posStateRes] = await Promise.all([
                    fetchJson('/api/products'),
                    fetchJson('/api/categories'),
                    fetchJson('/api/transactions'),
                    fetchJson('/api/mutations'),
                    fetchJson('/api/customers'),
                    fetchJson('/api/settings'),
                    fetchJson('/api/status'),
                    fetchJson('/api/config/sched_enabled'),
                    fetchJson('/api/config/alarm_enabled'),
                    fetchJson('/api/config/day_schedules'),
                    fetchJson('/api/auth/profiles').catch(() => ({})),
                    fetchJson('/api/pos/state').catch(() => ({}))
                ]);

                this._cache.products = Array.isArray(products) ? products : [];
                this._cache.categories = Array.isArray(categories) ? categories : [];
                this._cache.transactions = Array.isArray(transactions) ? transactions : [];
                this._cache.mutations = Array.isArray(mutations) ? mutations : [];
                this._cache.customers = Array.isArray(customers) ? customers : [];
                this._cache.settings = (settings && typeof settings === 'object') ? settings : {};
                this._cache.status = (statusRes && statusRes.status) || 'open';
                this._cache.schedConfig = {
                    schedEnabled: schedEnabledRes?.value === 'true',
                    alarmEnabled: alarmEnabledRes?.value === 'true',
                    daySchedules: (() => { try { return JSON.parse(daySchedulesRes?.value || '{}'); } catch { return {}; } })()
                };
                if (profilesRes && typeof profilesRes === 'object') {
                    this._cache.profiles = { ...this._cache.profiles, ...profilesRes };
                }
                if (posStateRes && typeof posStateRes === 'object') {
                    this._cache.posState = { ...this._cache.posState, ...posStateRes };
                }
                this._ready = true;
                return;
            } catch (err) {
                lastErr = err;
                console.warn(`[DB init attempt ${attempt}/${maxRetries} failed]:`, err.message);
                if (attempt < maxRetries) {
                    await new Promise(resolve => setTimeout(resolve, retryDelayMs));
                }
            }
        }
        console.error('Failed to initialize database from API after retries:', lastErr);
        throw lastErr;
    }

    async validateCurrentSession() {
        const savedSessionStr = localStorage.getItem('wb_session');
        if (!savedSessionStr) return null;
        try {
            const sess = JSON.parse(savedSessionStr);
            if (!sess || (!sess.token && !sess.role)) {
                localStorage.removeItem('wb_session');
                return null;
            }
            const check = await fetchJson(`/api/auth/validate-session?role=${encodeURIComponent(sess.role || '')}&token=${encodeURIComponent(sess.token || '')}&sessionEpoch=${encodeURIComponent(sess.sessionEpoch || 0)}`);
            if (check && check.valid) {
                return sess;
            } else {
                localStorage.removeItem('wb_session');
                return null;
            }
        } catch (e) {
            console.warn('[DB] validateCurrentSession error:', e);
            localStorage.removeItem('wb_session');
            return null;
        }
    }

    startRealtimeSync(intervalMs = 2500) {
        if (this._syncInterval) return;

        this._syncInterval = setInterval(async () => {
            try {
                const state = await fetchJson('/api/sync/state');
                if (state && state.version) {
                    if (this._lastDataVersion !== 0 && state.version !== this._lastDataVersion) {
                        await this.init(2, 400);
                        window.dispatchEvent(new CustomEvent('db-updated'));
                    }
                    this._lastDataVersion = state.version;
                }

                const savedSessionStr = localStorage.getItem('wb_session');
                if (savedSessionStr) {
                    try {
                        const sess = JSON.parse(savedSessionStr);
                        if (sess && (sess.token || sess.role)) {
                            const check = await fetchJson(`/api/auth/validate-session?role=${encodeURIComponent(sess.role || '')}&token=${encodeURIComponent(sess.token || '')}&sessionEpoch=${encodeURIComponent(sess.sessionEpoch || 0)}`);
                            if (check && check.valid === false) {
                                localStorage.removeItem('wb_session');
                                window.dispatchEvent(new CustomEvent('session-invalidated', {
                                    detail: check.message || 'Sesi akun telah berakhir.'
                                }));
                            }
                        }
                    } catch (_) { }
                }
            } catch (_) { }
        }, intervalMs);
    }

    stopRealtimeSync() {
        if (this._syncInterval) {
            clearInterval(this._syncInterval);
            this._syncInterval = null;
        }
    }

    async _apiPut(url, data, retries = 3) {
        for (let i = 0; i < retries; i++) {
            try {
                await fetchJson(url, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                return;
            } catch (err) {
                if (i === retries - 1) {
                    console.error(`API PUT ${url} failed after ${retries} attempts:`, err);
                } else {
                    await new Promise(r => setTimeout(r, 600));
                }
            }
        }
    }

    getProducts() {
        return this._cache.products;
    }
    saveProducts(products) {
        this._cache.products = [...products];
        this._apiPut('/api/products', products);
    }

    getCategories() {
        return [...this._cache.categories].sort((a, b) => {
            const nameA = typeof a === 'object' ? a.name : a;
            const nameB = typeof b === 'object' ? b.name : b;
            return nameA.localeCompare(nameB, 'id', { sensitivity: 'base' });
        });
    }
    saveCategories(categories) {
        const sorted = [...categories].sort((a, b) => {
            const nameA = typeof a === 'object' ? a.name : a;
            const nameB = typeof b === 'object' ? b.name : b;
            return nameA.localeCompare(nameB, 'id', { sensitivity: 'base' });
        });
        this._cache.categories = sorted;
        this._apiPut('/api/categories', sorted);
    }

    getTransactions() {
        return this._cache.transactions;
    }
    saveTransactions(transactions) {
        this._cache.transactions = [...transactions];
        this._apiPut('/api/transactions', transactions);
    }

    getMutations() {
        return this._cache.mutations;
    }
    saveMutations(mutations) {
        this._cache.mutations = [...mutations];
        this._apiPut('/api/mutations', mutations);
    }

    getSettings() {
        return this._cache.settings;
    }
    saveSettings(settings) {
        this._cache.settings = { ...settings };
        this._apiPut('/api/settings', settings);
    }

    getStatus() {
        return this._cache.status;
    }
    saveStatus(status) {
        this._cache.status = status;
        this._apiPut('/api/status', { status });
    }

    getCustomers() {
        return this._cache.customers;
    }
    saveCustomers(customers) {
        this._cache.customers = [...customers];
        this._apiPut('/api/customers', customers);
    }
    async repayKasbon(repayData) {
        const res = await fetch('/api/kasbon/repay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(repayData)
        });
        if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.error || 'Pelunasan Kasbon gagal');
        }
        await this.init();
        return res.json();
    }
    async depositCustomerBalance({ customerId, customerName, amount, operator }) {
        const res = await fetchJson('/api/customers/deposit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customerId, customerName, amount, operator })
        });
        await this.init();
        return res;
    }
    async getCustomerSavings() {
        return await fetchJson('/api/customers/savings').catch(() => []);
    }

    getSchedEnabled() {
        return this._cache.schedConfig.schedEnabled;
    }
    setSchedEnabled(val) {
        this._cache.schedConfig.schedEnabled = val;
        this._apiPut('/api/config/sched_enabled', { value: String(val) });
    }
    getAlarmEnabled() {
        return this._cache.schedConfig.alarmEnabled;
    }
    setAlarmEnabled(val) {
        this._cache.schedConfig.alarmEnabled = val;
        this._apiPut('/api/config/alarm_enabled', { value: String(val) });
    }
    getDaySchedules() {
        return this._cache.schedConfig.daySchedules;
    }
    setDaySchedules(schedules) {
        this._cache.schedConfig.daySchedules = { ...schedules };
        this._apiPut('/api/config/day_schedules', { value: JSON.stringify(schedules) });
    }

    getPosState() {
        return this._cache.posState;
    }

    getUserProfiles() {
        return this._cache.profiles;
    }

    async updateUserProfile(role, name) {
        const res = await fetchJson('/api/auth/profile', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, name })
        });
        if (res && res.profiles) {
            this._cache.profiles = res.profiles;
        }
        return res;
    }

    async updatePosSession(sessionData) {
        const res = await fetchJson('/api/pos/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sessionData)
        });
        if (res && res.session && this._cache.posState) {
            if (!this._cache.posState.sessions) this._cache.posState.sessions = {};
            this._cache.posState.sessions[sessionData.role] = res.session;
            if (res.activeCustomerCartOwner) {
                this._cache.posState.activeCustomerCartOwner = res.activeCustomerCartOwner;
            }
        }
        return res;
    }

    async takeoverCustomerDisplay(role) {
        const res = await fetchJson('/api/pos/takeover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role })
        });
        if (res && res.activeCustomerCartOwner && this._cache.posState) {
            this._cache.posState.activeCustomerCartOwner = res.activeCustomerCartOwner;
        }
        return res;
    }

    async cancelPosPayment(role, reason) {
        const res = await fetchJson('/api/pos/cancel-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, reason })
        });
        return res;
    }

    async syncReceiptModal(trx) {
        const res = await fetchJson('/api/pos/receipt-sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ trx })
        });
        return res;
    }

    async completePosTransaction(role) {
        if (this._cache.posState && this._cache.posState.sessions && this._cache.posState.sessions[role]) {
            this._cache.posState.sessions[role].items = [];
            this._cache.posState.sessions[role].paymentMethod = null;
            this._cache.posState.sessions[role].payInputVal = '';
            this._cache.posState.sessions[role].changeVal = 0;
            this._cache.posState.sessions[role].customerName = '';
        }
        const res = await fetchJson('/api/pos/complete-transaction', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role })
        });
        return res;
    }

    async getNetworkInfo() {
        return await fetchJson('/api/network-info');
    }

    async changePin({ role, oldPin, newPin, targetRole }) {
        return await fetchJson('/api/auth/change-pin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, oldPin, newPin, targetRole })
        });
    }

    getAvailableStock(productId, currentRole) {
        const product = this._cache.products.find(p => p.id === productId);
        if (!product) return 0;
        const baseStock = product.stock || 0;

        let reservedInOtherCarts = 0;
        const sessions = this._cache.posState?.sessions || {};
        Object.keys(sessions).forEach(role => {
            if (role !== currentRole) {
                const roleItems = sessions[role]?.items || [];
                const found = roleItems.find(i => i.id === productId);
                if (found) {
                    reservedInOtherCarts += (found.qty || 0);
                }
            }
        });

        return Math.max(0, baseStock - reservedInOtherCarts);
    }
}

export const db = new DB();
