import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
    MessageSquare,
    FileSpreadsheet,
    Download,
    QrCode,
    Wifi,
    WifiOff,
    Send,
    Save,
    Plus,
    Trash2,
    Eye,
    RefreshCw,
    Calendar,
    CheckCircle2,
    AlertCircle,
    Clock,
    ShieldCheck
} from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, getLocalDateStr, getTransactionPaidAmount } from '../services/formatters';

export default function AdminWaPage({ session, onShowToast }) {
    const adminToken = session?.token || '';
    const todayStr = getLocalDateStr(new Date());

    // Export date range state
    const [startDate, setStartDate] = useState(todayStr);
    const [endDate, setEndDate] = useState(todayStr);

    // WhatsApp state
    const [waStatus, setWaStatus] = useState({
        status: 'disconnected',
        qrDataUrl: null,
        connectedPhone: null,
        connectedName: null,
        lastError: null,
        lastSentAt: null,
        logs: []
    });

    const defaultLabels = {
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

    const [waConfig, setWaConfig] = useState({
        enabled: false,
        recipients: [],
        frequency: 'daily',
        sendTime: '21:00',
        weeklyDay: 0,
        includeOmzet: true,
        includeTrxCount: true,
        includeCashQris: true,
        includeKasbon: true,
        includeProfit: false,
        includeCashflow: true,
        includeLowStock: true,
        customHeader: 'Laporan Penjualan Warung Berkah',
        labels: { ...defaultLabels }
    });

    const [newPhone, setNewPhone] = useState('');
    const [previewText, setPreviewText] = useState('');
    const [loadingAction, setLoadingAction] = useState(false);
    const [savingConfig, setSavingConfig] = useState(false);
    const [sendingNow, setSendingNow] = useState(false);

    // Transactions & Products for Export
    const [transactions, setTransactions] = useState([]);
    const [products, setProducts] = useState([]);

    const authHeaders = {
        'Content-Type': 'application/json',
        'x-admin-token': adminToken
    };

    const loadLocalData = () => {
        setTransactions(db.getTransactions() || []);
        setProducts(db.getProducts() || []);
    };

    const fetchWaStatus = async (syncConfig = false) => {
        if (!adminToken) return;
        try {
            const res = await fetch('/api/whatsapp/status', {
                headers: { 'x-admin-token': adminToken }
            });
            if (!res.ok) return;
            const data = await res.json();
            setWaStatus({
                status: data.status || 'disconnected',
                qrDataUrl: data.qrDataUrl || null,
                connectedPhone: data.connectedPhone || null,
                connectedName: data.connectedName || null,
                lastError: data.lastError || null,
                lastSentAt: data.lastSentAt || null,
                logs: data.logs || []
            });
            if (syncConfig && data.config) {
                setWaConfig({
                    ...data.config,
                    labels: { ...defaultLabels, ...(data.config.labels || {}) }
                });
            }
        } catch (err) {
            console.error('Failed to fetch WA status:', err);
        }
    };

    useEffect(() => {
        loadLocalData();
        fetchWaStatus(true);

        const handleDbUpdated = () => loadLocalData();
        window.addEventListener('db-updated', handleDbUpdated);
        const pollTimer = setInterval(() => fetchWaStatus(false), 2500);

        return () => {
            window.removeEventListener('db-updated', handleDbUpdated);
            clearInterval(pollTimer);
        };
    }, [adminToken]);

    useEffect(() => {
        if (!adminToken) return;
        const timer = setTimeout(() => {
            handlePreviewMessage();
        }, 250);
        return () => clearTimeout(timer);
    }, [waConfig, startDate, endDate, adminToken]);

    // Filter transactions for Export
    const filteredTrxs = useMemo(() => {
        return transactions.filter(t => {
            if (t.voided) return false;
            const dStr = getLocalDateStr(t.date);
            if (startDate && dStr < startDate) return false;
            if (endDate && dStr > endDate) return false;
            return true;
        });
    }, [transactions, startDate, endDate]);

    const exportSummary = useMemo(() => {
        let omzet = 0;
        let profit = 0;
        let itemsSold = 0;
        let count = 0;

        filteredTrxs.forEach(t => {
            if (t.paymentMethod === 'PRIBADI') return;
            count += 1;
            omzet += getTransactionPaidAmount(t);
            (t.items || []).forEach(it => {
                if (it.id === 'LUNAS_KASBON') return;
                const qty = Number(it.qty) || 0;
                const price = Number(it.price) || 0;
                const cost = Number(it.cost) || 0;
                itemsSold += qty;
                if (t.paymentMethod !== 'KASBON') {
                    profit += (price - cost) * qty;
                }
            });
        });

        return { count, omzet, profit, itemsSold };
    }, [filteredTrxs]);

    const setPresetRange = (preset) => {
        const now = new Date();
        const end = getLocalDateStr(now);
        if (preset === 'today') {
            setStartDate(end);
            setEndDate(end);
        } else if (preset === '7days') {
            const s = new Date(now);
            s.setDate(s.getDate() - 6);
            setStartDate(getLocalDateStr(s));
            setEndDate(end);
        } else if (preset === 'month') {
            const s = new Date(now.getFullYear(), now.getMonth(), 1);
            setStartDate(getLocalDateStr(s));
            setEndDate(end);
        } else if (preset === 'all') {
            setStartDate('');
            setEndDate('');
        }
    };

    const buildExportRows = () => {
        const trxRows = filteredTrxs.map((t, idx) => {
            const d = new Date(t.date);
            const itemsSummary = (t.items || [])
                .map(it => `${it.name} (${it.qty}x ${it.price})`)
                .join(', ');

            return {
                No: idx + 1,
                'ID Transaksi': t.id,
                Tanggal: getLocalDateStr(t.date),
                Waktu: d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
                Pelanggan: t.customerName || (t.paymentMethod === 'PRIBADI' ? 'Pemilik' : 'Umum'),
                'Metode Pembayaran': t.paymentMethod || 'CASH',
                'Total Belanja (Rp)': Number(t.total || 0),
                'Nominal Dibayar (Rp)': Number(t.pay || 0),
                'Kembalian (Rp)': Number(t.change || 0),
                Operator: t.operator || 'kasir',
                'Daftar Item': itemsSummary
            };
        });

        const productMap = {};
        const prodLookup = {};
        products.forEach(p => { prodLookup[p.id] = p; });

        filteredTrxs.forEach(t => {
            if (t.paymentMethod === 'PRIBADI') return;
            (t.items || []).forEach(it => {
                if (it.id === 'LUNAS_KASBON') return;
                const key = it.name || it.id;
                if (!productMap[key]) {
                    productMap[key] = {
                        'Nama Produk': it.name || '-',
                        Kategori: prodLookup[it.id]?.category || '-',
                        'Qty Terjual': 0,
                        'Total Omzet (Rp)': 0,
                        'Estimasi Laba (Rp)': 0
                    };
                }
                const qty = Number(it.qty) || 0;
                const price = Number(it.price) || 0;
                const cost = Number(it.cost) || 0;
                productMap[key]['Qty Terjual'] += qty;
                productMap[key]['Total Omzet (Rp)'] += price * qty;
                productMap[key]['Estimasi Laba (Rp)'] += (price - cost) * qty;
            });
        });

        const productRows = Object.values(productMap).sort((a, b) => b['Qty Terjual'] - a['Qty Terjual']);
        return { trxRows, productRows };
    };

    const handleExport = (format) => {
        if (filteredTrxs.length === 0) {
            if (onShowToast) onShowToast('Tidak ada data transaksi pada rentang tanggal tersebut.');
            return;
        }

        const { trxRows, productRows } = buildExportRows();
        const rangeLabel = `${startDate || 'awal'}_sd_${endDate || 'akhir'}`;

        if (format === 'xlsx') {
            const wb = XLSX.utils.book_new();
            const wsTrx = XLSX.utils.json_to_sheet(trxRows);
            XLSX.utils.book_append_sheet(wb, wsTrx, 'Transaksi');

            if (productRows.length > 0) {
                const wsProd = XLSX.utils.json_to_sheet(productRows);
                XLSX.utils.book_append_sheet(wb, wsProd, 'Rekap Produk');
            }

            XLSX.writeFile(wb, `Laporan_Penjualan_${rangeLabel}.xlsx`);
            if (onShowToast) onShowToast(`Berhasil mengunduh Laporan_Penjualan_${rangeLabel}.xlsx`);
        } else {
            const wsTrx = XLSX.utils.json_to_sheet(trxRows);
            const csv = XLSX.utils.sheet_to_csv(wsTrx);
            const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `Laporan_Penjualan_${rangeLabel}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            if (onShowToast) onShowToast(`Berhasil mengunduh Laporan_Penjualan_${rangeLabel}.csv`);
        }
    };

    const handleConnectWa = async () => {
        setLoadingAction(true);
        try {
            const res = await fetch('/api/whatsapp/connect', {
                method: 'POST',
                headers: authHeaders
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Gagal menghubungkan WhatsApp');
            setWaStatus(prev => ({ ...prev, ...data }));
            if (onShowToast) onShowToast('Memulai koneksi WhatsApp... Tunggu QR Code muncul.');
        } catch (err) {
            if (onShowToast) onShowToast(err.message);
        } finally {
            setLoadingAction(false);
        }
    };

    const handleDisconnectWa = async () => {
        setLoadingAction(true);
        try {
            const res = await fetch('/api/whatsapp/disconnect', {
                method: 'POST',
                headers: authHeaders
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Gagal memutuskan WhatsApp');
            setWaStatus(prev => ({ ...prev, ...data }));
            if (onShowToast) onShowToast('Koneksi WhatsApp telah diputuskan.');
        } catch (err) {
            if (onShowToast) onShowToast(err.message);
        } finally {
            setLoadingAction(false);
        }
    };

    const handleAddRecipient = () => {
        const cleaned = newPhone.trim();
        if (!cleaned) return;
        if (waConfig.recipients.includes(cleaned)) {
            if (onShowToast) onShowToast('Nomor tersebut sudah ada di daftar.');
            return;
        }
        setWaConfig(prev => ({
            ...prev,
            recipients: [...prev.recipients, cleaned]
        }));
        setNewPhone('');
    };

    const handleRemoveRecipient = (idx) => {
        setWaConfig(prev => ({
            ...prev,
            recipients: prev.recipients.filter((_, i) => i !== idx)
        }));
    };

    const handleSaveWaConfig = async (e) => {
        if (e) e.preventDefault();
        setSavingConfig(true);
        try {
            const res = await fetch('/api/whatsapp/config', {
                method: 'PUT',
                headers: authHeaders,
                body: JSON.stringify(waConfig)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Gagal menyimpan pengaturan.');
            setWaConfig(data.config);
            if (onShowToast) onShowToast('Pengaturan WhatsApp Bot berhasil disimpan!');
        } catch (err) {
            if (onShowToast) onShowToast(err.message);
        } finally {
            setSavingConfig(false);
        }
    };

    const handlePreviewMessage = async () => {
        try {
            const res = await fetch('/api/whatsapp/preview', {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({
                    config: waConfig,
                    startDate: startDate || todayStr,
                    endDate: endDate || todayStr
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Gagal membuat preview');
            setPreviewText(data.previewText || '');
        } catch (err) {
            if (onShowToast) onShowToast(err.message);
        }
    };

    const handleSendNow = async () => {
        setSendingNow(true);
        try {
            // Save config first so recipients & fields match
            await fetch('/api/whatsapp/config', {
                method: 'PUT',
                headers: authHeaders,
                body: JSON.stringify(waConfig)
            });

            const res = await fetch('/api/whatsapp/send-now', {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({
                    startDate: startDate || todayStr,
                    endDate: endDate || todayStr
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Gagal mengirim pesan WhatsApp.');
            if (data.previewText) setPreviewText(data.previewText);

            const okCount = (data.results || []).filter(r => r.success).length;
            const failCount = (data.results || []).filter(r => !r.success).length;
            if (onShowToast) {
                onShowToast(`Laporan terkirim ke ${okCount} nomor${failCount > 0 ? `, ${failCount} gagal` : ''}.`);
            }
            fetchWaStatus(false);
        } catch (err) {
            if (onShowToast) onShowToast(err.message);
        } finally {
            setSendingNow(false);
        }
    };

    if (session?.role !== 'admin') {
        return (
            <div className="card" style={{ textAlign: 'center', padding: '40px' }}>
                <ShieldCheck size={48} style={{ color: 'var(--color-danger)', marginBottom: '12px' }} />
                <h3>Akses Terbatas</h3>
                <p style={{ color: 'var(--text-muted)', marginTop: '6px' }}>
                    Halaman ini hanya dapat diakses oleh akun Administrator.
                </p>
            </div>
        );
    }

    const getStatusBadge = () => {
        switch (waStatus.status) {
            case 'connected':
                return <span className="badge badge-success">Terhubung ({waStatus.connectedPhone || 'Aktif'})</span>;
            case 'qr':
                return <span className="badge badge-warning">Menunggu Scan QR</span>;
            case 'connecting':
                return <span className="badge badge-info">Menyambungkan...</span>;
            default:
                return <span className="badge badge-danger">Terputus</span>;
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* Bagian 1: Export Laporan Penjualan (XLSX & CSV) */}
            <div className="card">
                <div className="card-title">
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FileSpreadsheet size={20} style={{ color: 'var(--color-primary)' }} />
                        Export Laporan Penjualan
                    </span>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button type="button" className="pill-btn" onClick={() => setPresetRange('today')}>Hari Ini</button>
                        <button type="button" className="pill-btn" onClick={() => setPresetRange('7days')}>7 Hari Terakhir</button>
                        <button type="button" className="pill-btn" onClick={() => setPresetRange('month')}>Bulan Ini</button>
                        <button type="button" className="pill-btn" onClick={() => setPresetRange('all')}>Semua</button>
                    </div>
                </div>

                <div className="form-row" style={{ marginBottom: '16px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Calendar size={14} /> Dari Tanggal
                        </label>
                        <input
                            type="date"
                            className="form-control"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                        />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Calendar size={14} /> Sampai Tanggal
                        </label>
                        <input
                            type="date"
                            className="form-control"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                        />
                    </div>
                </div>

                <div className="dashboard-grid" style={{ marginBottom: '20px' }}>
                    <div className="card" style={{ padding: '14px 16px', background: 'var(--bg-input)' }}>
                        <div className="stat-label">Transaksi Terfilter</div>
                        <div className="stat-value" style={{ fontSize: '1.15rem', marginTop: '4px' }}>{exportSummary.count} Transaksi</div>
                    </div>
                    <div className="card" style={{ padding: '14px 16px', background: 'var(--bg-input)' }}>
                        <div className="stat-label">Total Omzet</div>
                        <div className="stat-value" style={{ fontSize: '1.15rem', marginTop: '4px', color: 'var(--color-primary)' }}>
                            {formatRupiah(exportSummary.omzet)}
                        </div>
                    </div>
                    <div className="card" style={{ padding: '14px 16px', background: 'var(--bg-input)' }}>
                        <div className="stat-label">Estimasi Profit</div>
                        <div className="stat-value" style={{ fontSize: '1.15rem', marginTop: '4px', color: 'var(--color-success)' }}>
                            {formatRupiah(exportSummary.profit)}
                        </div>
                    </div>
                    <div className="card" style={{ padding: '14px 16px', background: 'var(--bg-input)' }}>
                        <div className="stat-label">Total Item Terjual</div>
                        <div className="stat-value" style={{ fontSize: '1.15rem', marginTop: '4px' }}>{exportSummary.itemsSold} Item</div>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleExport('xlsx')}
                    >
                        <Download size={16} /> Download Excel (.xlsx)
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handleExport('csv')}
                    >
                        <Download size={16} /> Download CSV (.csv)
                    </button>
                </div>
            </div>

            {/* Bagian 2 & 3: Koneksi Baileys + Konfigurasi Pesan & Frekuensi */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '24px' }}>
                {/* Koneksi WhatsApp */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div className="card-title" style={{ marginBottom: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <QrCode size={20} style={{ color: 'var(--color-primary)' }} />
                            Integrasi WhatsApp
                        </span>
                        {getStatusBadge()}
                    </div>

                    {waStatus.lastError && (
                        <div style={{
                            padding: '10px 14px',
                            borderRadius: 'var(--radius-md)',
                            background: 'hsla(350, 80%, 55%, 0.12)',
                            border: '1px solid var(--color-danger)',
                            color: 'var(--color-danger)',
                            fontSize: '0.82rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                        }}>
                            <AlertCircle size={16} style={{ flexShrink: 0 }} />
                            <span>{waStatus.lastError}</span>
                        </div>
                    )}

                    {waStatus.status === 'qr' && waStatus.qrDataUrl ? (
                        <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            padding: '20px',
                            background: 'var(--bg-input)',
                            borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--border-color)',
                            textAlign: 'center',
                            gap: '12px'
                        }}>
                            <div style={{ background: '#ffffff', padding: '12px', borderRadius: '12px' }}>
                                <img src={waStatus.qrDataUrl} alt="WhatsApp QR Code" style={{ width: '220px', height: '220px', display: 'block' }} />
                            </div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                                Buka <strong>WhatsApp</strong> di HP pengirim → ketuk menu <strong>Perangkat Tertaut</strong> → <strong>Tautkan Perangkat</strong> → scan QR di atas.
                            </div>
                        </div>
                    ) : waStatus.status === 'connected' ? (
                        <div style={{
                            padding: '20px',
                            background: 'var(--color-primary-light)',
                            borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--color-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '14px'
                        }}>
                            <CheckCircle2 size={32} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                            <div>
                                <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                                    {waStatus.connectedName || 'WhatsApp Warung'}
                                </div>
                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    Nomor Terhubung: <strong>+{waStatus.connectedPhone}</strong>
                                </div>
                                {waStatus.lastSentAt && (
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                        Pengiriman terakhir: {new Date(waStatus.lastSentAt).toLocaleString('id-ID')}
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div style={{
                            padding: '24px',
                            background: 'var(--bg-input)',
                            borderRadius: 'var(--radius-md)',
                            border: '1px dashed var(--border-color)',
                            textAlign: 'center',
                            color: 'var(--text-muted)',
                            fontSize: '0.85rem'
                        }}>
                            <WifiOff size={32} style={{ marginBottom: '8px', opacity: 0.7 }} />
                            <div>WhatsApp belum terhubung. Klik tombol di bawah untuk memunculkan QR Code.</div>
                        </div>
                    )}

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        {waStatus.status !== 'connected' ? (
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={handleConnectWa}
                                disabled={loadingAction || waStatus.status === 'connecting'}
                            >
                                <Wifi size={16} /> {waStatus.status === 'connecting' ? 'Menghubungkan...' : 'Hubungkan / Tampilkan QR'}
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="btn btn-danger"
                                onClick={handleDisconnectWa}
                                disabled={loadingAction}
                            >
                                <WifiOff size={16} /> Putuskan Sesi WhatsApp
                            </button>
                        )}
                        <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => fetchWaStatus(false)}
                        >
                            <RefreshCw size={16} /> Refresh Status
                        </button>
                    </div>

                    {/* Daftar Nomor Tujuan */}
                    <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>
                            Nomor WhatsApp
                        </label>
                        <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                            <input
                                type="text"
                                className="form-control"
                                placeholder="Contoh: 081234567890"
                                value={newPhone}
                                onChange={(e) => setNewPhone(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddRecipient(); } }}
                            />
                            <button type="button" className="btn btn-secondary" onClick={handleAddRecipient}>
                                <Plus size={16} /> Tambah
                            </button>
                        </div>

                        {waConfig.recipients.length === 0 ? (
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                Belum ada nomor tujuan. Tambahkan minimal 1 nomor WhatsApp.
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                {waConfig.recipients.map((num, idx) => (
                                    <div key={idx} style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        padding: '8px 12px',
                                        background: 'var(--bg-input)',
                                        border: '1px solid var(--border-color)',
                                        borderRadius: 'var(--radius-sm)',
                                        fontSize: '0.85rem'
                                    }}>
                                        <span style={{ fontWeight: 600 }}>{num}</span>
                                        <button
                                            type="button"
                                            className="btn btn-outline btn-sm"
                                            style={{ color: 'var(--color-danger)', padding: '4px 8px' }}
                                            onClick={() => handleRemoveRecipient(idx)}
                                            title="Hapus Nomor"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Pengaturan Frekuensi & Isi Laporan */}
                <form className="card" onSubmit={handleSaveWaConfig} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div className="card-title" style={{ marginBottom: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <MessageSquare size={20} style={{ color: 'var(--color-primary)' }} />
                            Frekuensi & Isi Pesan Laporan
                        </span>
                    </div>

                    <label style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '12px',
                        background: 'var(--bg-input)',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-color)',
                        cursor: 'pointer'
                    }}>
                        <input
                            type="checkbox"
                            checked={waConfig.enabled}
                            onChange={(e) => setWaConfig({ ...waConfig, enabled: e.target.checked })}
                            style={{ width: '18px', height: '18px', accentColor: 'var(--color-primary)' }}
                        />
                        <div>
                            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Aktifkan Pengiriman Otomatis</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                Kirim laporan secara otomatis sesuai jadwal yang dipilih.
                            </div>
                        </div>
                    </label>

                    <div className="form-row">
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label>Frekuensi Pengiriman</label>
                            <select
                                className="form-control"
                                value={waConfig.frequency}
                                onChange={(e) => setWaConfig({ ...waConfig, frequency: e.target.value })}
                            >
                                <option value="daily">Harian (Jam Tertentu)</option>
                                <option value="on_close">Otomatis Saat Warung Tutup</option>
                                <option value="weekly">Mingguan</option>
                                <option value="manual">Manual Saja</option>
                            </select>
                        </div>

                        {(waConfig.frequency === 'daily' || waConfig.frequency === 'weekly') && (
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <Clock size={14} /> Jam Kirim
                                </label>
                                <input
                                    type="time"
                                    className="form-control"
                                    value={waConfig.sendTime}
                                    onChange={(e) => setWaConfig({ ...waConfig, sendTime: e.target.value })}
                                />
                            </div>
                        )}
                    </div>

                    {waConfig.frequency === 'weekly' && (
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label>Hari Pengiriman Mingguan</label>
                            <select
                                className="form-control"
                                value={waConfig.weeklyDay}
                                onChange={(e) => setWaConfig({ ...waConfig, weeklyDay: Number(e.target.value) })}
                            >
                                <option value={0}>Minggu</option>
                                <option value={1}>Senin</option>
                                <option value={2}>Selasa</option>
                                <option value={3}>Rabu</option>
                                <option value={4}>Kamis</option>
                                <option value={5}>Jumat</option>
                                <option value={6}>Sabtu</option>
                            </select>
                        </div>
                    )}

                    <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Judul Header Pesan</label>
                        <input
                            type="text"
                            className="form-control"
                            value={waConfig.customHeader}
                            onChange={(e) => setWaConfig({ ...waConfig, customHeader: e.target.value })}
                            placeholder="Laporan Penjualan Warung Berkah"
                        />
                    </div>

                    <div>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>
                            Poin Data & Kosakata yang Dikirim ke WhatsApp
                        </label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.84rem' }}>
                            {[
                                { key: 'includeOmzet', webLabel: 'Total Omzet Penjualan', labelKey: 'omzet' },
                                { key: 'includeTrxCount', webLabel: 'Jumlah Transaksi', labelKey: 'trxCount' },
                                { key: 'includeProfit', webLabel: 'Estimasi Laba Bersih', labelKey: 'profit' },
                                {
                                    key: 'includeCashQris',
                                    webLabel: 'Rincian Cash & QRIS',
                                    labelKey: 'cashQrisHeader',
                                    subLabels: [
                                        { key: 'cash', placeholder: 'Cash / Tunai' },
                                        { key: 'qris', placeholder: 'QRIS' },
                                        { key: 'pribadi', placeholder: 'Ambil Pribadi (Modal)' }
                                    ]
                                },
                                {
                                    key: 'includeKasbon',
                                    webLabel: 'Rincian Kasbon',
                                    labelKey: 'kasbonHeader',
                                    subLabels: [
                                        { key: 'kasbonRepay', placeholder: 'Pelunasan Kasbon' },
                                        { key: 'kasbonNew', placeholder: 'Kasbon Baru' }
                                    ]
                                },
                                {
                                    key: 'includeCashflow',
                                    webLabel: 'Arus Kas Masuk/Keluar',
                                    labelKey: 'cashflowHeader',
                                    subLabels: [
                                        { key: 'cashIn', placeholder: 'Kas Masuk Tambahan' },
                                        { key: 'cashOut', placeholder: 'Kas Keluar / Belanja' }
                                    ]
                                },
                                { key: 'includeLowStock', webLabel: 'Peringatan Stok Menipis', labelKey: 'lowStock' }
                            ].map(opt => {
                                const isChecked = !!waConfig[opt.key];
                                const curLabels = waConfig.labels || defaultLabels;
                                const updateLabel = (lKey, val) => {
                                    setWaConfig(prev => ({
                                        ...prev,
                                        labels: { ...(prev.labels || defaultLabels), [lKey]: val }
                                    }));
                                };
                                return (
                                    <div key={opt.key} style={{
                                        padding: '8px 12px',
                                        background: 'var(--bg-input)',
                                        borderRadius: 'var(--radius-sm)',
                                        border: '1px solid var(--border-color)',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '8px'
                                    }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', minWidth: '175px' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={(e) => setWaConfig({ ...waConfig, [opt.key]: e.target.checked })}
                                                    style={{ accentColor: 'var(--color-primary)' }}
                                                />
                                                <span style={{ fontWeight: 600 }}>{opt.webLabel}</span>
                                            </label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                value={curLabels[opt.labelKey] ?? ''}
                                                onChange={(e) => updateLabel(opt.labelKey, e.target.value)}
                                                placeholder={`Nama di WA (${defaultLabels[opt.labelKey]})`}
                                                disabled={!isChecked}
                                                style={{
                                                    flex: 1,
                                                    minWidth: '170px',
                                                    padding: '5px 10px',
                                                    fontSize: '0.8rem',
                                                    opacity: isChecked ? 1 : 0.5
                                                }}
                                            />
                                        </div>

                                        {isChecked && opt.subLabels && (
                                            <div style={{
                                                display: 'grid',
                                                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                                                gap: '6px',
                                                paddingLeft: '24px'
                                            }}>
                                                {opt.subLabels.map(sub => (
                                                    <div key={sub.key} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                            Label {sub.placeholder}:
                                                        </span>
                                                        <input
                                                            type="text"
                                                            className="form-control"
                                                            value={curLabels[sub.key] ?? ''}
                                                            onChange={(e) => updateLabel(sub.key, e.target.value)}
                                                            placeholder={sub.placeholder}
                                                            style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '8px' }}>
                        <button type="submit" className="btn btn-primary" disabled={savingConfig}>
                            <Save size={16} /> {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}
                        </button>
                        <button type="button" className="btn btn-outline" onClick={handlePreviewMessage}>
                            <Eye size={16} /> Preview Pesan
                        </button>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={handleSendNow}
                            disabled={sendingNow || waStatus.status !== 'connected'}
                            title={waStatus.status !== 'connected' ? 'Hubungkan WhatsApp terlebih dahulu' : 'Kirim laporan sekarang sesuai rentang tanggal di atas'}
                        >
                            <Send size={16} /> {sendingNow ? 'Mengirim...' : 'Kirim Sekarang'}
                        </button>
                    </div>
                </form>
            </div>

            {/* Bagian 4: Preview Pesan & Log Pengiriman */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '24px' }}>
                <div className="card">
                    <div className="card-title">
                        <span>Preview Tampilan Pesan WhatsApp</span>
                        <button type="button" className="btn btn-outline btn-sm" onClick={handlePreviewMessage}>
                            <RefreshCw size={14} /> Muat Preview
                        </button>
                    </div>
                    <pre style={{
                        whiteSpace: 'pre-wrap',
                        fontFamily: 'inherit',
                        fontSize: '0.85rem',
                        lineHeight: 1.55,
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-color)',
                        borderRadius: 'var(--radius-md)',
                        padding: '16px',
                        minHeight: '160px',
                        color: 'var(--text-main)'
                    }}>
                        {previewText || 'Klik tombol "Preview Pesan" untuk melihat format laporan yang akan diterima di WhatsApp.'}
                    </pre>
                </div>

                <div className="card">
                    <div className="card-title">
                        <span>Log Aktivitas WhatsApp Bot</span>
                    </div>
                    <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
                        <table>
                            <thead>
                                <tr>
                                    <th>Waktu</th>
                                    <th>Target</th>
                                    <th>Status</th>
                                    <th>Keterangan</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(waStatus.logs || []).length === 0 ? (
                                    <tr>
                                        <td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>
                                            Belum ada aktivitas pengiriman.
                                        </td>
                                    </tr>
                                ) : (
                                    waStatus.logs.map((log, i) => (
                                        <tr key={i}>
                                            <td style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                                                {new Date(log.time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                            </td>
                                            <td style={{ fontSize: '0.8rem', fontWeight: 600 }}>{log.target}</td>
                                            <td>
                                                <span className={`badge ${log.status === 'SUCCESS' ? 'badge-success' : log.status === 'ERROR' ? 'badge-danger' : 'badge-info'}`}>
                                                    {log.status}
                                                </span>
                                            </td>
                                            <td style={{ fontSize: '0.8rem' }}>{log.detail}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}
