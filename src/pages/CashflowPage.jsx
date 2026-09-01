import React, { useState, useEffect } from 'react';
import { Wallet, ArrowDownRight, ArrowUpRight, Plus, X, Filter, AlertCircle, Edit2, CheckCircle2, User, TrendingUp } from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, formatDateString, getLocalDateStr, getTransactionPaidAmount, generateStandardId } from '../services/formatters';
import { calculateSalesAndRevenue } from '../services/revenueEngine';
import ReceiptModal from '../components/ReceiptModal';

export default function CashflowPage({ onShowToast, session }) {
    const [mutations, setMutations] = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [products, setProducts] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [selectedTrx, setSelectedTrx] = useState(null);

    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    const [methodFilter, setMethodFilter] = useState('ALL');

    const [showModal, setShowModal] = useState(false);
    const [formData, setFormData] = useState({
        type: 'in',
        amount: '',
        note: ''
    });

    const [showEditCustModal, setShowEditCustModal] = useState(false);
    const [targetTrxForEdit, setTargetTrxForEdit] = useState(null);
    const [selectedCustForTrx, setSelectedCustForTrx] = useState('');
    const [isNewCustForTrx, setIsNewCustForTrx] = useState(false);
    const [newCustNameForTrx, setNewCustNameForTrx] = useState('');
    const [newCustPhoneForTrx, setNewCustPhoneForTrx] = useState('');

    useEffect(() => {
        setMutations(db.getMutations());
        setTransactions(db.getTransactions());
        setProducts(db.getProducts());
        setCustomers(db.getCustomers());
    }, []);

    const filteredMutations = mutations.filter(m => {
        if (!startDate && !endDate) return true;
        const dStr = getLocalDateStr(m.date);
        if (startDate && dStr < startDate) return false;
        if (endDate && dStr > endDate) return false;
        return true;
    });

    const filteredTransactions = transactions.filter(t => {
        const dStr = getLocalDateStr(t.date);
        if (startDate && dStr < startDate) return false;
        if (endDate && dStr > endDate) return false;

        if (methodFilter !== 'ALL') {
            if (methodFilter === 'CASH' && t.paymentMethod !== 'CASH') return false;
            if (methodFilter === 'QRIS' && t.paymentMethod !== 'QRIS') return false;
            if (methodFilter === 'PRIBADI' && t.paymentMethod !== 'PRIBADI') return false;
            if (methodFilter === 'KASBON' && t.paymentMethod !== 'KASBON') return false;
            if (methodFilter === 'LUNAS_KASBON' && t.paymentMethod !== 'LUNAS_KASBON') return false;
        }

        return true;
    });

    const unassignedKasbonCount = transactions.filter(t =>
        !t.voided && t.paymentMethod === 'KASBON' && (!t.customerName || t.customerName.trim() === '')
    ).length;

    const manualIn = filteredMutations.filter(m => m.type === 'in').reduce((sum, m) => sum + m.amount, 0);
    const totalOut = filteredMutations.filter(m => m.type === 'out').reduce((sum, m) => sum + m.amount, 0);

    const revenueStats = calculateSalesAndRevenue(products, filteredTransactions);
    const recognizedOmset = revenueStats.totalRevenue;

    const currentBalance = (recognizedOmset + manualIn) - totalOut;

    const handleSaveMutation = (e) => {
        e.preventDefault();
        const amt = parseInt(formData.amount) || 0;
        if (amt <= 0 || !formData.note) {
            alert("Harap masukkan nominal dan keterangan yang valid!");
            return;
        }

        const currentMutations = db.getMutations();
        const savedSession = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('wb_session') || '{}') : {};
        const op = session?.role || savedSession?.role || 'kasir';
        const newMut = {
            id: generateStandardId(currentMutations, new Date()),
            date: new Date().toISOString(),
            type: formData.type,
            amount: amt,
            note: formData.note,
            operator: op,
            confirmedBy: op
        };

        const updated = [newMut, ...mutations];
        db.saveMutations(updated);
        setMutations(updated);
        setShowModal(false);
        setFormData({ type: 'in', amount: '', note: '' });
    };

    const handleResetDateFilter = () => {
        setStartDate('');
        setEndDate('');
        setMethodFilter('ALL');
    };

    const handleOpenEditCustomer = (trx, e) => {
        if (e) e.stopPropagation();
        setTargetTrxForEdit(trx);
        setSelectedCustForTrx(trx.customerName || '');
        setIsNewCustForTrx(false);
        setNewCustNameForTrx('');
        setNewCustPhoneForTrx('');
        setShowEditCustModal(true);
    };

    const handleSaveEditCustomer = (e) => {
        e.preventDefault();
        if (!targetTrxForEdit) return;

        let finalName = selectedCustForTrx.trim();

        if (isNewCustForTrx) {
            const typedName = newCustNameForTrx.trim();
            if (typedName) {
                finalName = typedName;
                let currentCusts = db.getCustomers();
                let exists = currentCusts.find(c => c.name.toLowerCase() === typedName.toLowerCase());
                if (!exists) {
                    const newCust = {
                        id: `CUST-${Date.now().toString().slice(-6)}`,
                        name: typedName,
                        phone: newCustPhoneForTrx.trim(),
                        totalDebt: 0
                    };
                    currentCusts.push(newCust);
                    db.saveCustomers(currentCusts);
                    setCustomers(currentCusts);
                }
            }
        }

        const oldName = targetTrxForEdit.customerName || '';
        const isKasbon = targetTrxForEdit.paymentMethod === 'KASBON';
        const debtAmt = (targetTrxForEdit.total || 0) - (targetTrxForEdit.pay || 0);

        if (isKasbon && debtAmt > 0 && oldName !== finalName) {
            let currentCusts = db.getCustomers();

            if (oldName) {
                let oldCust = currentCusts.find(c => c.name.toLowerCase() === oldName.toLowerCase());
                if (oldCust) {
                    oldCust.totalDebt = Math.max(0, (oldCust.totalDebt || 0) - debtAmt);
                }
            }

            if (finalName) {
                let newCust = currentCusts.find(c => c.name.toLowerCase() === finalName.toLowerCase());
                if (newCust) {
                    newCust.totalDebt = (newCust.totalDebt || 0) + debtAmt;
                }
            }

            db.saveCustomers(currentCusts);
            setCustomers(currentCusts);
        }

        const currentTrxs = db.getTransactions();
        const updatedTrxs = currentTrxs.map(t => {
            if (t.id === targetTrxForEdit.id) {
                return { ...t, customerName: finalName };
            }
            return t;
        });

        db.saveTransactions(updatedTrxs);
        setTransactions(updatedTrxs);
        setShowEditCustModal(false);
        setTargetTrxForEdit(null);
    };

    const getPaymentBadgeStyle = (method) => {
        switch (method) {
            case 'CASH':
                return { bg: '#10b981', label: 'CASH' };
            case 'QRIS':
                return { bg: '#0284c7', label: 'QRIS' };
            case 'PRIBADI':
                return { bg: '#f59e0b', label: 'PRIBADI' };
            case 'KASBON':
                return { bg: '#ef4444', label: 'KASBON' };
            case 'LUNAS_KASBON':
                return { bg: '#8b5cf6', label: 'PELUNASAN' };
            default:
                return { bg: '#10b981', label: method || 'CASH' };
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="card" style={{ padding: '14px 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>
                        <Filter size={18} style={{ color: 'var(--color-primary)' }} />
                        <span>Filter Rentang Tanggal</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Mulai:</span>
                            <input
                                type="date"
                                className="form-control"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                            />
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Selesai:</span>
                            <input
                                type="date"
                                className="form-control"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                            />
                        </div>

                        {(startDate || endDate || methodFilter !== 'ALL') && (
                            <button className="btn btn-outline btn-sm" onClick={handleResetDateFilter} style={{ fontSize: '0.78rem' }}>
                                Reset Filter
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <div className="dashboard-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Total Saldo Kas</span>
                        <span className="stat-value" style={{ color: currentBalance >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                            {formatRupiah(currentBalance)}
                        </span>
                    </div>
                    <div className="stat-icon primary">
                        <Wallet size={22} />
                    </div>
                </div>

                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Omset Penjualan</span>
                        <span className="stat-value" style={{ color: 'var(--color-primary)' }}>
                            {formatRupiah(recognizedOmset)}
                        </span>
                    </div>
                    <div className="stat-icon tertiary" style={{ background: 'rgba(13, 148, 136, 0.15)', color: 'var(--color-primary)' }}>
                        <TrendingUp size={22} />
                    </div>
                </div>

                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Kas Masuk (Mutasi)</span>
                        <span className="stat-value" style={{ color: 'var(--color-success)' }}>
                            +{formatRupiah(manualIn)}
                        </span>
                    </div>
                    <div className="stat-icon success">
                        <ArrowDownRight size={22} />
                    </div>
                </div>

                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Kas Keluar (Mutasi)</span>
                        <span className="stat-value" style={{ color: 'var(--color-danger)' }}>
                            -{formatRupiah(totalOut)}
                        </span>
                    </div>
                    <div className="stat-icon secondary">
                        <ArrowUpRight size={22} />
                    </div>
                </div>
            </div>

            {unassignedKasbonCount > 0 && (
                <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: 'var(--radius-md)', padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <AlertCircle size={20} style={{ color: '#ef4444', flexShrink: 0 }} />
                        <div>
                            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#ef4444' }}>
                                Perhatian: Terdapat {unassignedKasbonCount} Transaksi Kasbon Belum Memiliki Nama Pelanggan!
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                Klik ikon atau baris transaksi kasbon di bawah untuk mengaitkan nama pelanggan agar tercatat di database hutang.
                            </div>
                        </div>
                    </div>
                    <button
                        className="btn btn-outline btn-sm"
                        onClick={() => setMethodFilter('KASBON')}
                        style={{ borderColor: '#ef4444', color: '#ef4444', fontSize: '0.75rem' }}
                    >
                        Tampilkan Kasbon Saja
                    </button>
                </div>
            )}

            <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                    <div className="card-title" style={{ margin: 0 }}>
                        <span>Riwayat Mutasi Kas</span>
                    </div>

                    <button className="btn btn-primary" onClick={() => setShowModal(true)}>
                        <Plus size={16} /> Catat Mutasi Kas
                    </button>
                </div>

                <div className="table-responsive">
                    <table>
                        <thead>
                            <tr>
                                <th>ID Mutasi</th>
                                <th>Waktu</th>
                                <th>Jenis</th>
                                <th>Keterangan</th>
                                <th>Operator</th>
                                <th>Nominal</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredMutations.length === 0 ? (
                                <tr>
                                    <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '30px' }}>
                                        Belum ada riwayat mutasi kas dalam rentang tanggal ini.
                                    </td>
                                </tr>
                            ) : (
                                filteredMutations.map(m => {
                                    const op = m.operator || m.confirmedBy || 'kasir';
                                    return (
                                        <tr key={m.id}>
                                            <td><strong>#{m.id}</strong></td>
                                            <td>{formatDateString(m.date)}</td>
                                            <td>
                                                <span className={`badge ${m.type === 'in' ? 'badge-success' : 'badge-danger'}`}>
                                                    {m.type === 'in' ? 'KAS MASUK' : 'KAS KELUAR'}
                                                </span>
                                            </td>
                                            <td>{m.note}</td>
                                            <td>
                                                <span className="badge" style={{
                                                    backgroundColor: op === 'admin' ? 'rgba(139, 92, 246, 0.15)' : op === 'pemilik' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                                                    color: op === 'admin' ? '#8b5cf6' : op === 'pemilik' ? '#10b981' : '#3b82f6',
                                                    border: `1px solid ${op === 'admin' ? 'rgba(139, 92, 246, 0.3)' : op === 'pemilik' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`,
                                                    padding: '2px 8px',
                                                    fontSize: '0.72rem',
                                                    fontWeight: 600,
                                                    textTransform: 'capitalize'
                                                }}>
                                                    {op}
                                                </span>
                                            </td>
                                            <td>
                                                <strong style={{ color: m.type === 'in' ? 'var(--color-success)' : 'var(--color-danger)' }}>
                                                    {m.type === 'in' ? '+' : '-'}{formatRupiah(m.amount)}
                                                </strong>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                    <div className="card-title" style={{ margin: 0 }}>
                        <span>Riwayat Transaksi Penjualan</span>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                            className={`pill-btn ${methodFilter === 'ALL' ? 'active' : ''}`}
                            onClick={() => setMethodFilter('ALL')}
                            style={{ fontSize: '0.75rem', padding: '5px 12px' }}
                        >
                            Semua
                        </button>
                        <button
                            className={`pill-btn ${methodFilter === 'CASH' ? 'active' : ''}`}
                            onClick={() => setMethodFilter('CASH')}
                            style={methodFilter === 'CASH' ? {
                                backgroundColor: '#10b981',
                                borderColor: '#10b981',
                                color: '#ffffff',
                                fontSize: '0.75rem',
                                padding: '5px 12px',
                                fontWeight: 700
                            } : {
                                border: '1px solid rgba(16, 185, 129, 0.4)',
                                color: 'var(--text-main)',
                                fontSize: '0.75rem',
                                padding: '5px 12px'
                            }}
                        >
                            Cash
                        </button>
                        <button
                            className={`pill-btn ${methodFilter === 'QRIS' ? 'active' : ''}`}
                            onClick={() => setMethodFilter('QRIS')}
                            style={methodFilter === 'QRIS' ? {
                                backgroundColor: '#0284c7',
                                borderColor: '#0284c7',
                                color: '#ffffff',
                                fontSize: '0.75rem',
                                padding: '5px 12px',
                                fontWeight: 700
                            } : {
                                border: '1px solid rgba(2, 132, 199, 0.4)',
                                color: 'var(--text-main)',
                                fontSize: '0.75rem',
                                padding: '5px 12px'
                            }}
                        >
                            QRIS
                        </button>
                        <button
                            className={`pill-btn ${methodFilter === 'PRIBADI' ? 'active' : ''}`}
                            onClick={() => setMethodFilter('PRIBADI')}
                            style={methodFilter === 'PRIBADI' ? {
                                backgroundColor: '#f59e0b',
                                borderColor: '#f59e0b',
                                color: '#ffffff',
                                fontSize: '0.75rem',
                                padding: '5px 12px',
                                fontWeight: 700
                            } : {
                                border: '1px solid rgba(245, 158, 11, 0.4)',
                                color: 'var(--text-main)',
                                fontSize: '0.75rem',
                                padding: '5px 12px'
                            }}
                        >
                            Pribadi
                        </button>
                        <button
                            className={`pill-btn ${methodFilter === 'KASBON' ? 'active' : ''}`}
                            onClick={() => setMethodFilter('KASBON')}
                            style={methodFilter === 'KASBON' ? {
                                backgroundColor: '#ef4444',
                                borderColor: '#ef4444',
                                color: '#ffffff',
                                fontSize: '0.75rem',
                                padding: '5px 12px',
                                fontWeight: 700
                            } : {
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                color: 'var(--text-main)',
                                fontSize: '0.75rem',
                                padding: '5px 12px'
                            }}
                        >
                            Kasbon
                        </button>
                        <button
                            className={`pill-btn ${methodFilter === 'LUNAS_KASBON' ? 'active' : ''}`}
                            onClick={() => setMethodFilter('LUNAS_KASBON')}
                            style={methodFilter === 'LUNAS_KASBON' ? {
                                backgroundColor: '#8b5cf6',
                                borderColor: '#8b5cf6',
                                color: '#ffffff',
                                fontSize: '0.75rem',
                                padding: '5px 12px',
                                fontWeight: 700
                            } : {
                                border: '1px solid rgba(139, 92, 246, 0.4)',
                                color: 'var(--text-main)',
                                fontSize: '0.75rem',
                                padding: '5px 12px'
                            }}
                        >
                            Pelunasan Kasbon
                        </button>
                    </div>
                </div>

                <div className="table-responsive">
                    <table>
                        <thead>
                            <tr>
                                <th>ID Transaksi</th>
                                <th>Waktu</th>
                                <th>Metode Transaksi</th>
                                <th>Pelanggan</th>
                                <th>Operator</th>
                                <th>Nominal Tagihan</th>
                                <th style={{ textAlign: 'center' }}>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredTransactions.length === 0 ? (
                                <tr>
                                    <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '30px' }}>
                                        Tidak ada transaksi penjualan dalam kategori ini.
                                    </td>
                                </tr>
                            ) : (
                                filteredTransactions.map(t => {
                                    const badgeInfo = getPaymentBadgeStyle(t.paymentMethod);
                                    const isPribadi = t.paymentMethod === 'PRIBADI';
                                    const isKasbon = t.paymentMethod === 'KASBON';
                                    const isUnassignedKasbon = isKasbon && (!t.customerName || t.customerName.trim() === '');
                                    const op = t.operator || t.confirmedBy || 'kasir';

                                    return (
                                        <tr
                                            key={t.id}
                                            onClick={() => setSelectedTrx(t)}
                                            style={{ cursor: 'pointer', opacity: t.voided ? 0.4 : 1, textDecoration: t.voided ? 'line-through' : 'none' }}
                                            title="Klik untuk membuka Nota Struk"
                                        >
                                            <td><strong>#{t.id}</strong></td>
                                            <td>{formatDateString(t.date)}</td>
                                            <td>
                                                <span
                                                    className="badge"
                                                    style={{ backgroundColor: t.voided ? '#9ca3af' : badgeInfo.bg, color: 'white', padding: '3px 8px' }}
                                                >
                                                    {t.voided ? 'VOID' : badgeInfo.label}
                                                </span>
                                            </td>
                                            <td>
                                                {isPribadi ? (
                                                    <span style={{ color: '#f59e0b', fontWeight: 700 }}>Pemilik</span>
                                                ) : isUnassignedKasbon ? (
                                                    <span
                                                        className="badge"
                                                        onClick={(e) => handleOpenEditCustomer(t, e)}
                                                        style={{
                                                            backgroundColor: 'rgba(239, 68, 68, 0.2)',
                                                            color: '#ef4444',
                                                            border: '1px solid #ef4444',
                                                            cursor: 'pointer',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '4px'
                                                        }}
                                                        title="Klik untuk menentukan nama pelanggan"
                                                    >
                                                        ⚠️ Belum Ada Pelanggan
                                                    </span>
                                                ) : (
                                                    <span style={{ fontWeight: t.customerName ? 600 : 400 }}>
                                                        {t.customerName || '-'}
                                                    </span>
                                                )}
                                            </td>
                                            <td>
                                                <span className="badge" style={{
                                                    backgroundColor: op === 'admin' ? 'rgba(139, 92, 246, 0.15)' : op === 'pemilik' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                                                    color: op === 'admin' ? '#8b5cf6' : op === 'pemilik' ? '#10b981' : '#3b82f6',
                                                    border: `1px solid ${op === 'admin' ? 'rgba(139, 92, 246, 0.3)' : op === 'pemilik' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`,
                                                    padding: '2px 8px',
                                                    fontSize: '0.72rem',
                                                    fontWeight: 600,
                                                    textTransform: 'capitalize'
                                                }}>
                                                    {op}
                                                </span>
                                            </td>
                                            <td>
                                                <strong>{isPribadi ? 'Rp 0 (Pribadi)' : formatRupiah(t.total)}</strong>
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                {!isPribadi && !t.voided && (
                                                    <button
                                                        className="btn btn-outline btn-sm"
                                                        onClick={(e) => handleOpenEditCustomer(t, e)}
                                                        style={{ fontSize: '0.72rem', padding: '3px 8px' }}
                                                        title="Ubah / Tambah Nama Pelanggan"
                                                    >
                                                        <Edit2 size={12} /> {t.customerName ? 'Edit' : '+ Pelanggan'}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {showEditCustModal && targetTrxForEdit && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '420px' }}>
                        <div className="modal-header">
                            <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <User size={18} style={{ color: 'var(--color-primary)' }} />
                                <span>Hubungkan Pelanggan: #{targetTrxForEdit.id}</span>
                            </span>
                            <button className="close-btn" onClick={() => setShowEditCustModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveEditCustomer}>
                            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div style={{ background: 'var(--bg-main)', padding: '10px', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem' }}>
                                    <div>Metode Pembayaran: <strong>{targetTrxForEdit.paymentMethod}</strong></div>
                                    <div>Total Transaksi: <strong>{formatRupiah(targetTrxForEdit.total)}</strong></div>
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Pilih Pelanggan:</label>
                                    <button
                                        type="button"
                                        style={{ fontSize: '0.75rem', color: 'var(--color-primary)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                                        onClick={() => setIsNewCustForTrx(!isNewCustForTrx)}
                                    >
                                        {isNewCustForTrx ? 'Pilih dari Database' : '+ Pelanggan Baru'}
                                    </button>
                                </div>

                                {!isNewCustForTrx ? (
                                    <select
                                        className="form-control"
                                        value={selectedCustForTrx}
                                        onChange={(e) => setSelectedCustForTrx(e.target.value)}
                                    >
                                        <option value="">-- Tanpa Pelanggan (Kosongkan) --</option>
                                        {customers.map(c => (
                                            <option key={c.id} value={c.name}>
                                                {c.name} {c.totalDebt > 0 ? `(Hutang: ${formatRupiah(c.totalDebt)})` : ''}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                        <input
                                            type="text"
                                            className="form-control"
                                            placeholder="Nama Lengkap Pelanggan Baru..."
                                            value={newCustNameForTrx}
                                            onChange={(e) => setNewCustNameForTrx(e.target.value)}
                                            required
                                        />
                                        <input
                                            type="text"
                                            className="form-control"
                                            placeholder="No. Telepon / HP (Opsional)"
                                            value={newCustPhoneForTrx}
                                            onChange={(e) => setNewCustPhoneForTrx(e.target.value)}
                                        />
                                    </div>
                                )}
                            </div>
                            <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowEditCustModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-primary">
                                    <CheckCircle2 size={16} /> Simpan Perubahan
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showModal && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '420px' }}>
                        <div className="modal-header">
                            <span className="modal-title">Catat Mutasi Kas Baru</span>
                            <button className="close-btn" onClick={() => setShowModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveMutation}>
                            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div className="form-group">
                                    <label>Jenis Mutasi</label>
                                    <select
                                        className="form-control"
                                        value={formData.type}
                                        onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                                    >
                                        <option value="in">Kas Masuk (+)</option>
                                        <option value="out">Kas Keluar (-)</option>
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Nominal (Rp)</label>
                                    <input
                                        type="number"
                                        className="form-control"
                                        placeholder="0"
                                        value={formData.amount}
                                        onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Keterangan</label>
                                    <input
                                        type="text"
                                        className="form-control"
                                        placeholder="Contoh: Tambah Modal, Beli Plastik, dll."
                                        value={formData.note}
                                        onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>
                            <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-primary">Simpan Mutasi</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <ReceiptModal
                trx={selectedTrx}
                onClose={() => setSelectedTrx(null)}
                onGoDashboard={() => setSelectedTrx(null)}
            />
        </div>
    );
}
