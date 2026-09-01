import React, { useState, useEffect } from 'react';
import { Save, Plus, Trash2, RefreshCw, X, Calendar, Filter, Shuffle, Lock, ShieldCheck, Wifi, Globe, Copy, CheckCircle2, Shield, Key } from 'lucide-react';
import { db } from '../services/db';

export default function SettingsPage({ onShowToast, session }) {
    const userRole = session?.role || 'admin';

    const [settings, setSettings] = useState({
        shopName: "",
        shopAddress: "",
        shopPhone: "",
        receiptNote: "",
        lowStockThreshold: 5
    });

    const [categories, setCategories] = useState([]);
    const [newCategoryName, setNewCategoryName] = useState("");
    const [newCategoryColor, setNewCategoryColor] = useState("#0d9488");

    const [networkInfo, setNetworkInfo] = useState(null);
    const [copiedUrl, setCopiedUrl] = useState(false);

    const [pinForm, setPinForm] = useState({
        targetRole: userRole === 'admin' ? 'admin' : userRole,
        oldPin: '',
        newPin: '',
        confirmPin: ''
    });
    const [pinError, setPinError] = useState('');
    const [pinSuccess, setPinSuccess] = useState('');
    const [isSubmittingPin, setIsSubmittingPin] = useState(false);

    const [showResetModal, setShowResetModal] = useState(false);
    const [resetPinInput, setResetPinInput] = useState("");
    const [resetError, setResetError] = useState("");

    const [delStartDate, setDelStartDate] = useState("");
    const [delEndDate, setDelEndDate] = useState("");
    const [showDelTrxModal, setShowDelTrxModal] = useState(false);
    const [delPinInput, setDelPinInput] = useState("");
    const [delTrxError, setDelTrxError] = useState("");

    useEffect(() => {
        setSettings(db.getSettings());
        setCategories(db.getCategories());
        db.getNetworkInfo().then(data => {
            if (data && data.success) {
                setNetworkInfo(data);
            }
        }).catch(err => console.error('Failed to load network info:', err));
    }, []);

    const handleChangePin = async (e) => {
        e.preventDefault();
        setPinError('');
        setPinSuccess('');

        if (!pinForm.oldPin || !pinForm.newPin || !pinForm.confirmPin) {
            setPinError('Semua kolom PIN wajib diisi!');
            return;
        }

        if (pinForm.newPin !== pinForm.confirmPin) {
            setPinError('Konfirmasi PIN baru tidak cocok!');
            return;
        }

        if (pinForm.newPin.length < 4 || pinForm.newPin.length > 8 || !/^\d+$/.test(pinForm.newPin)) {
            setPinError('PIN baru harus berupa angka 4 sampai 8 digit!');
            return;
        }

        setIsSubmittingPin(true);
        try {
            const res = await db.changePin({
                role: userRole,
                oldPin: pinForm.oldPin,
                newPin: pinForm.newPin,
                targetRole: userRole === 'admin' ? pinForm.targetRole : userRole
            });

            if (res.error) {
                setPinError(res.error);
            } else {
                setPinSuccess(res.message || 'PIN berhasil diubah!');
                setPinForm({
                    targetRole: userRole === 'admin' ? 'admin' : userRole,
                    oldPin: '',
                    newPin: '',
                    confirmPin: ''
                });
                if (onShowToast) onShowToast(res.message || 'PIN berhasil diubah!');
            }
        } catch (err) {
            setPinError(err.message || 'Gagal mengubah PIN.');
        } finally {
            setIsSubmittingPin(false);
        }
    };

    const handleCopyUrl = (url) => {
        navigator.clipboard.writeText(url);
        setCopiedUrl(url);
        if (onShowToast) onShowToast(`URL "${url}" berhasil disalin ke clipboard!`);
        setTimeout(() => setCopiedUrl(false), 2500);
    };

    const handleRandomColor = () => {
        const vibrantPalette = [
            '#0d9488', '#8b5cf6', '#ec4899', '#f59e0b', '#ef4444', '#10b981',
            '#3b82f6', '#6366f1', '#14b8a6', '#f97316', '#06b6d4', '#d946ef',
            '#84cc16', '#e11d48', '#0ea5e9', '#a855f7', '#eab308', '#22c55e',
            '#0284c7', '#7c3aed', '#db2777', '#ca8a04', '#16a34a', '#4f46e5'
        ];
        const randomHex = vibrantPalette[Math.floor(Math.random() * vibrantPalette.length)];
        setNewCategoryColor(randomHex);
    };

    const handleSaveSettings = (e) => {
        e.preventDefault();
        db.saveSettings(settings);
        if (onShowToast) {
            onShowToast("Pengaturan warung berhasil disimpan!");
        }
    };

    const handleAddCategory = (e) => {
        e.preventDefault();
        const trimmed = newCategoryName.trim();
        if (!trimmed) return;

        const exists = categories.some(c => {
            const name = typeof c === 'object' ? c.name : c;
            return name.toLowerCase() === trimmed.toLowerCase();
        });

        if (exists) {
            alert("Kategori ini sudah ada!");
            return;
        }

        const newCat = { name: trimmed, color: newCategoryColor };
        const updated = [...categories, newCat];
        db.saveCategories(updated);
        setCategories(db.getCategories());
        setNewCategoryName("");
        setNewCategoryColor("#0d9488");

        if (onShowToast) {
            onShowToast(`Kategori "${trimmed}" berhasil ditambahkan!`);
        }
    };

    const handleUpdateCategoryColor = (catName, colorVal) => {
        const updated = categories.map(c => {
            const name = typeof c === 'object' ? c.name : c;
            if (name === catName) {
                return { name, color: colorVal };
            }
            return typeof c === 'object' ? c : { name: c, color: colorVal };
        });

        db.saveCategories(updated);
        setCategories(updated);

        if (onShowToast) {
            onShowToast(`Warna kategori "${catName}" diperbarui!`);
        }
    };

    const handleDeleteCategory = (catName) => {
        if (categories.length <= 1) {
            alert("Minimal harus ada 1 kategori!");
            return;
        }
        if (window.confirm(`Hapus kategori "${catName}"?`)) {
            const updated = categories.filter(c => {
                const name = typeof c === 'object' ? c.name : c;
                return name !== catName;
            });
            db.saveCategories(updated);
            setCategories(updated);
        }
    };

    const handleConfirmReset = async (e) => {
        e.preventDefault();
        setResetError("");

        try {
            const res = await fetch('/api/reset-database', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ resetPin: resetPinInput })
            });

            const data = await res.json();
            if (!res.ok) {
                setResetError(data.error || "Gagal mengosongkan database.");
                return;
            }

            setShowResetModal(false);
            setResetPinInput("");

            // Logout all sessions and notify
            localStorage.removeItem('wb_session');
            window.dispatchEvent(new CustomEvent('session-invalidated', {
                detail: data.message || 'Database dan PIN akun berhasil di-reset ke default. Seluruh sesi telah dikeluarkan. Silakan masuk kembali.'
            }));
        } catch (err) {
            setResetError("Terjadi kesalahan koneksi ke server API.");
        }
    };

    const handleOpenDeleteTrxModal = (e) => {
        e.preventDefault();
        if (!delStartDate || !delEndDate) {
            alert("Harap pilih tanggal mulai dan tanggal selesai!");
            return;
        }
        if (delStartDate > delEndDate) {
            alert("Tanggal mulai tidak boleh melebihi tanggal selesai!");
            return;
        }
        setDelTrxError("");
        setDelPinInput("");
        setShowDelTrxModal(true);
    };

    const handleConfirmDeleteTrxDateRange = async (e) => {
        e.preventDefault();
        setDelTrxError("");

        try {
            const res = await fetch('/api/delete-transactions-by-date', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    resetPin: delPinInput,
                    startDate: delStartDate,
                    endDate: delEndDate
                })
            });

            const data = await res.json();
            if (!res.ok) {
                setDelTrxError(data.error || "Gagal menghapus transaksi.");
                return;
            }

            await db.init();
            setShowDelTrxModal(false);
            setDelPinInput("");

            if (onShowToast) {
                onShowToast(data.message || "Transaksi berhasil dihapus!");
            }
        } catch (err) {
            setDelTrxError("Terjadi kesalahan koneksi ke server API.");
        }
    };

    const renderChangePinCard = () => (
        <div className="card" style={{ border: '1px solid rgba(139, 92, 246, 0.3)', background: 'rgba(139, 92, 246, 0.03)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
                <div style={{ width: '38px', height: '38px', borderRadius: '8px', background: 'rgba(139, 92, 246, 0.15)', color: '#8b5cf6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Key size={20} />
                </div>
                <div>
                    <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-main)' }}>
                        Ubah PIN Keamanan Akun {userRole === 'admin' ? '' : userRole.toUpperCase()}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Masukkan PIN lama dan tentukan PIN baru untuk memperbarui keamanan akun
                    </div>
                </div>
            </div>

            {pinError && (
                <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: 'var(--color-danger)', padding: '10px 14px', borderRadius: '6px', fontSize: '0.82rem', marginBottom: '14px', fontWeight: 600 }}>
                    {pinError}
                </div>
            )}

            {pinSuccess && (
                <div style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', padding: '10px 14px', borderRadius: '6px', fontSize: '0.82rem', marginBottom: '14px', fontWeight: 600 }}>
                    ✓ {pinSuccess}
                </div>
            )}

            <form onSubmit={handleChangePin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {userRole === 'admin' && (
                    <div className="form-group">
                        <label style={{ fontSize: '0.82rem' }}>Pilih Akun yang Ingin Diubah PIN-nya</label>
                        <select
                            className="form-control"
                            value={pinForm.targetRole}
                            onChange={(e) => setPinForm({ ...pinForm, targetRole: e.target.value })}
                        >
                            <option value="admin">Administrator</option>
                            <option value="pemilik">Pemilik Warung</option>
                            <option value="kasir">Kasir</option>
                            <option value="system_reset">PIN Keamanan Reset Sistem</option>
                        </select>
                    </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                    <div className="form-group">
                        <label style={{ fontSize: '0.82rem' }}>PIN Lama Anda</label>
                        <input
                            type="password"
                            className="form-control"
                            placeholder="Masukkan PIN lama"
                            value={pinForm.oldPin}
                            onChange={(e) => setPinForm({ ...pinForm, oldPin: e.target.value })}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label style={{ fontSize: '0.82rem' }}>PIN Baru (4-8 Digit Angka)</label>
                        <input
                            type="password"
                            className="form-control"
                            placeholder="Masukkan PIN baru"
                            value={pinForm.newPin}
                            onChange={(e) => setPinForm({ ...pinForm, newPin: e.target.value })}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label style={{ fontSize: '0.82rem' }}>Konfirmasi PIN Baru</label>
                        <input
                            type="password"
                            className="form-control"
                            placeholder="Ketik ulang PIN baru"
                            value={pinForm.confirmPin}
                            onChange={(e) => setPinForm({ ...pinForm, confirmPin: e.target.value })}
                            required
                        />
                    </div>
                </div>

                <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isSubmittingPin}
                    style={{ alignSelf: 'flex-start', marginTop: '4px', backgroundColor: '#8b5cf6', borderColor: '#8b5cf6' }}
                >
                    <Key size={16} /> {isSubmittingPin ? 'Memproses...' : 'Simpan PIN Baru'}
                </button>
            </form>
        </div>
    );

    if (userRole === 'kasir') {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div className="card-title" style={{ margin: 0 }}>
                    <span>Pengaturan Akun Kasir</span>
                </div>
                {renderChangePinCard()}
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="settings-split-grid">
                <div className="card">
                    <div className="card-title">
                        <span>Pengaturan Informasi Toko / Warung</span>
                    </div>

                    <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '10px' }}>
                        <div className="form-group">
                            <label>Nama Warung / Toko</label>
                            <input
                                type="text"
                                className="form-control"
                                value={settings.shopName}
                                onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                                required
                            />
                        </div>

                        <div className="form-group">
                            <label>Alamat Toko</label>
                            <input
                                type="text"
                                className="form-control"
                                value={settings.shopAddress}
                                onChange={(e) => setSettings({ ...settings, shopAddress: e.target.value })}
                            />
                        </div>

                        <div className="form-group">
                            <label>No. HP / WhatsApp</label>
                            <input
                                type="text"
                                className="form-control"
                                value={settings.shopPhone}
                                onChange={(e) => setSettings({ ...settings, shopPhone: e.target.value })}
                            />
                        </div>

                        <div className="form-group">
                            <label>Catatan Struk (Footer)</label>
                            <input
                                type="text"
                                className="form-control"
                                value={settings.receiptNote}
                                onChange={(e) => setSettings({ ...settings, receiptNote: e.target.value })}
                            />
                        </div>

                        <div className="form-group">
                            <label>Batas Peringatan Stok Menipis</label>
                            <input
                                type="number"
                                className="form-control"
                                value={settings.lowStockThreshold}
                                onChange={(e) => setSettings({ ...settings, lowStockThreshold: parseInt(e.target.value) || 0 })}
                                min="1"
                            />
                        </div>

                        <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start', marginTop: '6px' }}>
                            <Save size={16} /> Simpan Pengaturan
                        </button>
                    </form>
                </div>

                <div className="card">
                    <div className="card-title">
                        <span>Manajemen Kategori Produk</span>
                    </div>

                    <form onSubmit={handleAddCategory} style={{ display: 'flex', gap: '8px', marginTop: '10px', marginBottom: '16px', flexWrap: 'wrap' }}>
                        <input
                            type="text"
                            className="form-control"
                            placeholder="Nama kategori baru..."
                            value={newCategoryName}
                            onChange={(e) => setNewCategoryName(e.target.value)}
                            style={{ flex: '1 1 140px' }}
                        />

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <input
                                type="color"
                                value={newCategoryColor}
                                onChange={(e) => setNewCategoryColor(e.target.value)}
                                style={{ cursor: 'pointer', border: 'none', width: '38px', height: '38px', borderRadius: 'var(--radius-sm)', background: 'transparent' }}
                                title="Pilih warna custom"
                            />
                            <button
                                type="button"
                                className="btn btn-outline"
                                onClick={handleRandomColor}
                                title="Pilih warna acak"
                                style={{ padding: '8px 10px', height: '38px' }}
                            >
                                <Shuffle size={14} />
                            </button>
                        </div>

                        <button type="submit" className="btn btn-primary" style={{ padding: '8px 14px', height: '38px' }}>
                            <Plus size={16} /> Tambah
                        </button>
                    </form>

                    <div className="table-responsive">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>No</th>
                                    <th style={{ textAlign: 'center' }}>Warna Tag</th>
                                    <th>Nama Kategori</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {categories.map((cat, idx) => {
                                    const name = typeof cat === 'object' ? cat.name : cat;
                                    const color = typeof cat === 'object' && cat.color ? cat.color : "#0d9488";
                                    return (
                                        <tr key={idx}>
                                            <td style={{ width: '35px' }}>{idx + 1}</td>
                                            <td style={{ width: '80px', textAlign: 'center' }}>
                                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                    <input
                                                        type="color"
                                                        value={color}
                                                        onChange={(e) => handleUpdateCategoryColor(name, e.target.value)}
                                                        style={{ cursor: 'pointer', border: 'none', width: '28px', height: '28px', borderRadius: '4px', background: 'transparent' }}
                                                        title="Klik untuk ubah warna kategori"
                                                    />
                                                </div>
                                            </td>
                                            <td>
                                                <span
                                                    className="badge"
                                                    style={{ backgroundColor: color, color: 'white', padding: '4px 10px', borderRadius: '4px', fontWeight: 600 }}
                                                >
                                                    {name}
                                                </span>
                                            </td>
                                            <td style={{ width: '50px' }}>
                                                <button className="btn btn-danger btn-sm" onClick={() => handleDeleteCategory(name)} style={{ padding: '4px 8px' }}>
                                                    <Trash2 size={14} />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {renderChangePinCard()}

            {userRole === 'admin' && (
                <>
                    <div className="card" style={{ border: '1px solid rgba(13, 148, 136, 0.3)', background: 'rgba(13, 148, 136, 0.03)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: '38px', height: '38px', borderRadius: '8px', background: 'rgba(13, 148, 136, 0.15)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Wifi size={20} />
                                </div>
                                <div>
                                    <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-main)' }}>
                                        AKSES PORTAL WARUNG
                                    </div>
                                </div>
                            </div>

                            <span className="badge" style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#10b981', display: 'inline-block' }}></span>
                                Sistem Aktif
                            </span>
                        </div>

                        <div style={{ background: 'var(--bg-main)', borderRadius: 'var(--radius-md)', padding: '14px 16px', marginBottom: '16px', border: '1px solid var(--border-color)' }}>
                            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                Alamat URL
                            </div>

                            {networkInfo && networkInfo.accessUrls && networkInfo.accessUrls.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    {networkInfo.accessUrls.map((url, idx) => (
                                        <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(255, 255, 255, 0.04)', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.06)', flexWrap: 'wrap', gap: '8px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <Globe size={16} style={{ color: 'var(--color-primary)' }} />
                                                <code style={{ fontSize: '0.95rem', fontWeight: 700, color: '#38bdf8', letterSpacing: '0.5px' }}>{url}</code>
                                            </div>
                                            <button
                                                type="button"
                                                className="btn btn-outline btn-sm"
                                                onClick={() => handleCopyUrl(url)}
                                                style={{ fontSize: '0.75rem', padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                            >
                                                {copiedUrl === url ? (
                                                    <>
                                                        <CheckCircle2 size={13} style={{ color: '#10b981' }} /> Tersalin!
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy size={13} /> Salin URL
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    Buka <code>http://localhost:3000</code> pada komputer server ini, atau gunakan IP WiFi lokal minicomputer/PC Anda.
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="card" style={{ border: '1px solid rgba(245, 158, 11, 0.4)', background: 'rgba(245, 158, 11, 0.03)' }}>
                        <div className="card-title" style={{ color: '#f59e0b' }}>
                            <span>Hapus Riwayat Transaksi</span>
                        </div>
                        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '14px', lineHeight: 1.5 }}>
                            Pilih rentang tanggal transaksi yang ingin dihapus.
                        </div>

                        <form onSubmit={handleOpenDeleteTrxModal} style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Tanggal Mulai:</span>
                                <input
                                    type="date"
                                    className="form-control"
                                    value={delStartDate}
                                    onChange={(e) => setDelStartDate(e.target.value)}
                                    required
                                />
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Tanggal Selesai:</span>
                                <input
                                    type="date"
                                    className="form-control"
                                    value={delEndDate}
                                    onChange={(e) => setDelEndDate(e.target.value)}
                                    required
                                />
                            </div>

                            <button type="submit" className="btn btn-outline" style={{ borderColor: '#f59e0b', color: '#f59e0b', padding: '8px 14px', fontWeight: 600 }}>
                                <Trash2 size={15} /> Hapus Transaksi Terpilih
                            </button>
                        </form>
                    </div>

                    <div className="card" style={{ border: '1px solid rgba(239, 68, 68, 0.4)', background: 'rgba(239, 68, 68, 0.03)' }}>
                        <div className="card-title" style={{ color: 'var(--color-danger)' }}>
                            <span>Reset Seluruh Sistem</span>
                        </div>
                        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '14px', lineHeight: 1.5 }}>
                            Tindakan ini akan menghapus seluruh data, mereset PIN seluruh akun kembali ke default, serta mengeluarkan seluruh sesi login yang sedang aktif.
                        </div>
                        <button
                            className="btn btn-danger"
                            onClick={() => {
                                setResetError("");
                                setResetPinInput("");
                                setShowResetModal(true);
                            }}
                            style={{ padding: '10px 18px', fontWeight: 600 }}
                        >
                            <RefreshCw size={16} /> Reset Sistem
                        </button>
                    </div>
                </>
            )}

            {showDelTrxModal && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '400px' }}>
                        <div className="modal-header">
                            <span className="modal-title" style={{ color: '#f59e0b' }}>Konfirmasi Hapus Transaksi</span>
                            <button className="close-btn" onClick={() => setShowDelTrxModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleConfirmDeleteTrxDateRange}>
                            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                <div style={{ background: 'rgba(245, 158, 11, 0.1)', borderLeft: '4px solid #f59e0b', padding: '10px 14px', borderRadius: '4px', fontSize: '0.8rem', color: '#b45309' }}>
                                    Anda akan menghapus transaksi penjualan dari tanggal <strong>{delStartDate}</strong> s/d <strong>{delEndDate}</strong>. Masukkan PIN Reset untuk melanjutkan.
                                </div>

                                {delTrxError && (
                                    <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: 'var(--color-danger)', padding: '8px 12px', borderRadius: '4px', fontSize: '0.8rem', textAlign: 'center', fontWeight: 600 }}>
                                        {delTrxError}
                                    </div>
                                )}

                                <div className="form-group">
                                    <label style={{ fontSize: '0.8rem' }}>PIN Keamanan Reset</label>
                                    <input
                                        type="password"
                                        className="form-control"
                                        placeholder="Masukkan PIN Reset"
                                        value={delPinInput}
                                        onChange={(e) => setDelPinInput(e.target.value)}
                                        style={{ textAlign: 'center', fontSize: '1.2rem', letterSpacing: '4px' }}
                                        autoFocus
                                        required
                                    />
                                </div>
                            </div>
                            <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowDelTrxModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-danger" style={{ backgroundColor: '#f59e0b', borderColor: '#f59e0b' }}>Hapus Transaksi Periode Ini</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showResetModal && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '400px' }}>
                        <div className="modal-header">
                            <span className="modal-title" style={{ color: 'var(--color-danger)' }}>Konfirmasi Reset Database</span>
                            <button className="close-btn" onClick={() => setShowResetModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleConfirmReset}>
                            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                <div style={{ background: 'rgba(239, 68, 68, 0.1)', borderLeft: '4px solid var(--color-danger)', padding: '10px 14px', borderRadius: '4px', fontSize: '0.8rem', color: 'var(--color-danger)' }}>
                                    <strong>Peringatan!</strong> Masukkan PIN Keamanan Reset untuk mengkonfirmasi penghapusan.
                                </div>

                                {resetError && (
                                    <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: 'var(--color-danger)', padding: '8px 12px', borderRadius: '4px', fontSize: '0.8rem', textAlign: 'center', fontWeight: 600 }}>
                                        {resetError}
                                    </div>
                                )}

                                <div className="form-group">
                                    <label style={{ fontSize: '0.8rem' }}>PIN Keamanan Reset</label>
                                    <input
                                        type="password"
                                        className="form-control"
                                        placeholder="Masukkan PIN Reset"
                                        value={resetPinInput}
                                        onChange={(e) => setResetPinInput(e.target.value)}
                                        style={{ textAlign: 'center', fontSize: '1.2rem', letterSpacing: '4px' }}
                                        autoFocus
                                        required
                                    />
                                </div>
                            </div>
                            <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowResetModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-danger">Konfirmasi Reset</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
