import React, { useState, useEffect } from 'react';
import {
    Users,
    User,
    CreditCard,
    Banknote,
    QrCode,
    Plus,
    CheckCircle2,
    ArrowLeft,
    Search,
    Receipt,
    X,
    Edit2,
    Trash2,
    ArrowUpDown,
    ArrowUp,
    ArrowDown
} from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, formatDateString, generateStandardId } from '../services/formatters';
import ReceiptModal from '../components/ReceiptModal';
import qrisImg from '../assets/qris_sample.jpg';

export default function KasbonPage({ onShowToast, session }) {
    const [customers, setCustomers] = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');

    const [sortBy, setSortBy] = useState('name');
    const [sortOrder, setSortOrder] = useState('asc');

    const [showCustModal, setShowCustModal] = useState(false);
    const [editingCust, setEditingCust] = useState(null);
    const [custNameInput, setCustNameInput] = useState('');
    const [custPhoneInput, setCustPhoneInput] = useState('');

    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [selectedTrx, setSelectedTrx] = useState(null);

    const [customerSavings, setCustomerSavings] = useState([]);
    const [showDepositModal, setShowDepositModal] = useState(false);
    const [depositAmountInput, setDepositAmountInput] = useState('');
    const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false);

    const [showRepayModal, setShowRepayModal] = useState(false);
    const [repayAmountInput, setRepayAmountInput] = useState('');
    const [repayMethod, setRepayMethod] = useState('cash');
    const [isSubmittingRepay, setIsSubmittingRepay] = useState(false);

    const [selectedCustIds, setSelectedCustIds] = useState([]);

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        setCustomers(db.getCustomers());
        setTransactions(db.getTransactions());
        const savings = await db.getCustomerSavings();
        setCustomerSavings(savings || []);
    };

    const getCustomerTrxCount = (custName) => {
        if (!custName) return 0;
        return transactions.filter(t => t.customerName && t.customerName.toLowerCase() === custName.toLowerCase() && !t.voided).length;
    };

    const totalCustomersCount = customers.length;
    const totalPiutang = customers.reduce((sum, c) => sum + (c.totalDebt || 0), 0);
    const totalDebiturCount = customers.filter(c => (c.totalDebt || 0) > 0).length;

    const filteredList = customers.filter(c =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.phone && c.phone.includes(searchQuery))
    );

    const sortedCustomers = [...filteredList].sort((a, b) => {
        if (sortBy === 'debt') {
            const debtA = a.totalDebt || 0;
            const debtB = b.totalDebt || 0;
            if (debtA !== debtB) {
                return sortOrder === 'asc' ? debtA - debtB : debtB - debtA;
            }
            return a.name.localeCompare(b.name);
        } else if (sortBy === 'trxCount') {
            const countA = getCustomerTrxCount(a.name);
            const countB = getCustomerTrxCount(b.name);
            if (countA !== countB) {
                return sortOrder === 'asc' ? countA - countB : countB - countA;
            }
            return a.name.localeCompare(b.name);
        } else {
            const comp = a.name.localeCompare(b.name);
            return sortOrder === 'asc' ? comp : -comp;
        }
    });

    const handleSortByName = () => {
        if (sortBy === 'name') {
            setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
        } else {
            setSortBy('name');
            setSortOrder('asc');
        }
    };

    const handleSortByDebt = () => {
        if (sortBy === 'debt') {
            setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc');
        } else {
            setSortBy('debt');
            setSortOrder('desc');
        }
    };

    const handleSortByTrxCount = () => {
        if (sortBy === 'trxCount') {
            setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc');
        } else {
            setSortBy('trxCount');
            setSortOrder('desc');
        }
    };

    const handleOpenAddCustomer = () => {
        setEditingCust(null);
        setCustNameInput('');
        setCustPhoneInput('');
        setShowCustModal(true);
    };

    const handleOpenEditCustomer = (cust, e) => {
        if (e) e.stopPropagation();
        setEditingCust(cust);
        setCustNameInput(cust.name);
        setCustPhoneInput(cust.phone || '');
        setShowCustModal(true);
    };

    const handleSaveCustomer = (e) => {
        e.preventDefault();
        const trimmedName = custNameInput.trim();
        if (!trimmedName) return;

        let currentCusts = [...customers];

        if (editingCust) {
            const oldName = editingCust.name;
            const updated = currentCusts.map(c => {
                if (c.id === editingCust.id) {
                    return { ...c, name: trimmedName, phone: custPhoneInput.trim() };
                }
                return c;
            });

            if (oldName !== trimmedName) {
                const currentTrxs = db.getTransactions();
                const updatedTrxs = currentTrxs.map(t => {
                    if (t.customerName && t.customerName.toLowerCase() === oldName.toLowerCase()) {
                        return { ...t, customerName: trimmedName };
                    }
                    return t;
                });
                db.saveTransactions(updatedTrxs);
                setTransactions(updatedTrxs);
            }

            db.saveCustomers(updated);
            setCustomers(updated);
            setShowCustModal(false);

            if (selectedCustomer && selectedCustomer.id === editingCust.id) {
                setSelectedCustomer({ ...selectedCustomer, name: trimmedName, phone: custPhoneInput.trim() });
            }

            if (onShowToast) {
                onShowToast(`Data pelanggan "${trimmedName}" berhasil diperbarui!`);
            }
        } else {
            const exists = currentCusts.some(c => c.name.toLowerCase() === trimmedName.toLowerCase());
            if (exists) {
                alert('Pelanggan dengan nama ini sudah terdaftar!');
                return;
            }

            const newCust = {
                id: `CUST-${Date.now().toString().slice(-6)}`,
                name: trimmedName,
                phone: custPhoneInput.trim(),
                totalDebt: 0
            };

            const updated = [...currentCusts, newCust];
            db.saveCustomers(updated);
            setCustomers(updated);
            setShowCustModal(false);

            if (onShowToast) {
                onShowToast(`Pelanggan baru "${trimmedName}" berhasil ditambahkan!`);
            }
        }
    };

    const handleDeleteCustomer = (cust, e) => {
        if (e) e.stopPropagation();
        if (cust.totalDebt > 0) {
            alert(`Tidak dapat menghapus pelanggan yang masih memiliki hutang (${formatRupiah(cust.totalDebt)})!`);
            return;
        }

        if (!window.confirm(`Apakah Anda yakin ingin menghapus pelanggan "${cust.name}" dari database?`)) {
            return;
        }

        const updated = customers.filter(c => c.id !== cust.id);
        db.saveCustomers(updated);
        setCustomers(updated);
        setSelectedCustIds(prev => prev.filter(id => id !== cust.id));

        if (selectedCustomer && selectedCustomer.id === cust.id) {
            setSelectedCustomer(null);
        }

        if (onShowToast) {
            onShowToast(`Pelanggan "${cust.name}" berhasil dihapus.`);
        }
    };

    const handleSelectAll = (e) => {
        if (e.target.checked) {
            setSelectedCustIds(sortedCustomers.map(c => c.id));
        } else {
            setSelectedCustIds([]);
        }
    };

    const handleToggleCustSelect = (id) => {
        setSelectedCustIds(prev =>
            prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
        );
    };

    const handleBulkDelete = () => {
        if (selectedCustIds.length === 0) return;

        const selectedList = customers.filter(c => selectedCustIds.includes(c.id));
        const withDebt = selectedList.filter(c => (c.totalDebt || 0) > 0);
        const eligible = selectedList.filter(c => (c.totalDebt || 0) === 0);

        if (eligible.length === 0) {
            alert('Semua pelanggan yang dipilih masih memiliki sisa hutang dan tidak dapat dihapus!');
            return;
        }

        let confirmMsg = `Apakah Anda yakin ingin menghapus ${eligible.length} pelanggan terpilih?`;
        if (withDebt.length > 0) {
            confirmMsg = `${withDebt.length} pelanggan yang memiliki sisa hutang tidak dapat dihapus dan akan dilewati. Lanjutkan menghapus ${eligible.length} pelanggan lainnya?`;
        }

        if (!window.confirm(confirmMsg)) return;

        const eligibleIds = eligible.map(c => c.id);
        const updated = customers.filter(c => !eligibleIds.includes(c.id));
        db.saveCustomers(updated);
        setCustomers(updated);
        setSelectedCustIds([]);

        if (selectedCustomer && eligibleIds.includes(selectedCustomer.id)) {
            setSelectedCustomer(null);
        }

        if (onShowToast) {
            onShowToast(`${eligible.length} pelanggan berhasil dihapus sekaligus.`);
        }
    };

    const handleOpenRepayModal = (customer, e) => {
        if (e) e.stopPropagation();
        setSelectedCustomer(customer);
        setRepayAmountInput(customer.totalDebt ? customer.totalDebt.toString() : '');
        setRepayMethod('cash');
        setShowRepayModal(true);
    };

    const handleExecuteRepayment = async (e) => {
        e.preventDefault();
        const amt = parseInt(repayAmountInput) || 0;
        if (amt <= 0) {
            alert('Masukkan nominal pembayaran yang valid!');
            return;
        }

        if (amt > selectedCustomer.totalDebt) {
            alert(`Nominal pembayaran (${formatRupiah(amt)}) melebihi total hutang (${formatRupiah(selectedCustomer.totalDebt)})!`);
            return;
        }

        setIsSubmittingRepay(true);

        try {
            const methodDetail = repayMethod === 'qris' ? 'QRIS' : 'CASH';
            const standardRepayId = generateStandardId(transactions, new Date());
            const savedSession = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('wb_session') || '{}') : {};
            const op = session?.role || savedSession?.role || 'kasir';
            const result = await db.repayKasbon({
                repayId: standardRepayId,
                customerId: selectedCustomer.id,
                customerName: selectedCustomer.name,
                amount: amt,
                paymentMethod: 'LUNAS_KASBON',
                repayMethodDetail: methodDetail,
                operator: op,
                confirmedBy: op
            });

            await db.init();
            const freshCusts = db.getCustomers();
            const freshTrxs = db.getTransactions();
            setCustomers(freshCusts);
            setTransactions(freshTrxs);

            setShowRepayModal(false);
            setIsSubmittingRepay(false);

            const remainingDebt = result.newDebt !== undefined ? result.newDebt : Math.max(0, selectedCustomer.totalDebt - amt);

            setSelectedCustomer({
                ...selectedCustomer,
                totalDebt: remainingDebt
            });

            const repayTrx = {
                id: result.repayId || standardRepayId,
                date: new Date().toISOString(),
                items: [{ id: 'LUNAS_KASBON', name: `Pelunasan Kasbon - ${selectedCustomer.name}`, price: amt, qty: 1 }],
                total: amt,
                pay: amt,
                change: 0,
                paymentMethod: 'LUNAS_KASBON',
                repayMethodDetail: methodDetail,
                customerName: selectedCustomer.name,
                debt: remainingDebt,
                operator: op,
                confirmedBy: op
            };

            setSelectedTrx(repayTrx);

            if (onShowToast) {
                if (remainingDebt === 0) {
                    onShowToast(`Kasbon ${selectedCustomer.name} sebesar ${formatRupiah(amt)} Lunas!`);
                } else {
                    onShowToast(`Pembayaran kasbon ${selectedCustomer.name} sebesar ${formatRupiah(amt)} tercatat. Sisa hutang: ${formatRupiah(remainingDebt)}.`);
                }
            }
        } catch (err) {
            setIsSubmittingRepay(false);
            alert(err.message || 'Gagal memproses pelunasan Kasbon.');
        }
    };

    const handleExecuteDeposit = async (e) => {
        e.preventDefault();
        const amt = parseInt(depositAmountInput) || 0;
        if (amt <= 0) {
            alert('Masukkan nominal uang yang valid!');
            return;
        }

        setIsSubmittingDeposit(true);
        try {
            const savedSession = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('wb_session') || '{}') : {};
            const op = session?.role || savedSession?.role || 'kasir';
            const res = await db.depositCustomerBalance({
                customerId: selectedCustomer.id,
                customerName: selectedCustomer.name,
                amount: amt,
                operator: op
            });

            await db.init();
            const freshCusts = db.getCustomers();
            setCustomers(freshCusts);
            const freshSavings = await db.getCustomerSavings();
            setCustomerSavings(freshSavings || []);

            const updatedCust = freshCusts.find(c => c.id === selectedCustomer.id);
            if (updatedCust) {
                setSelectedCustomer(updatedCust);
            }

            setShowDepositModal(false);
            setDepositAmountInput('');

            if (onShowToast) {
                onShowToast(res.message || `Tabungan sebesar ${formatRupiah(amt)} berhasil disimpan untuk ${selectedCustomer.name}!`);
            }
        } catch (err) {
            alert(err.message || 'Gagal menyimpan uang tabungan.');
        } finally {
            setIsSubmittingDeposit(false);
        }
    };

    const getCustomerTransactions = (custName) => {
        if (!custName) return [];
        return transactions.filter(t =>
            t.customerName && t.customerName.toLowerCase() === custName.toLowerCase()
        );
    };

    const getCustomerFullHistory = (custName) => {
        if (!custName) return [];
        const trxs = transactions
            .filter(t => t.customerName && t.customerName.toLowerCase() === custName.toLowerCase() && !t.voided)
            .map(t => ({
                id: t.id,
                date: t.date,
                paymentMethod: t.paymentMethod,
                total: t.total,
                operator: t.operator || t.confirmedBy || 'kasir',
                isSavings: false,
                rawTrx: t
            }));

        const savings = (customerSavings || [])
            .filter(s => s.customerName && s.customerName.toLowerCase() === custName.toLowerCase())
            .map(s => ({
                id: '-',
                date: s.date,
                paymentMethod: 'TABUNGAN',
                total: s.amount,
                operator: s.operator || 'kasir',
                isSavings: true,
                rawTrx: null
            }));

        return [...trxs, ...savings].sort((a, b) => new Date(b.date) - new Date(a.date));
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
            case 'TABUNGAN':
                return { bg: '#10b981', label: 'TABUNGAN' };
            default:
                return { bg: '#10b981', label: method || 'CASH' };
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="dashboard-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <div className="card stat-card" style={{ borderLeft: '4px solid var(--color-primary)' }}>
                    <div className="stat-info">
                        <span className="stat-label">Total Pelanggan Terdaftar</span>
                        <span className="stat-value" style={{ color: 'var(--text-main)' }}>
                            {totalCustomersCount} Orang
                        </span>
                    </div>
                    <div className="stat-icon primary">
                        <Users size={22} />
                    </div>
                </div>

                <div className="card stat-card" style={{ borderLeft: '4px solid #ef4444' }}>
                    <div className="stat-info">
                        <span className="stat-label">Total Piutang (Kasbon)</span>
                        <span className="stat-value" style={{ color: '#ef4444' }}>
                            {formatRupiah(totalPiutang)}
                        </span>
                    </div>
                    <div className="stat-icon secondary" style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444' }}>
                        <CreditCard size={22} />
                    </div>
                </div>

                <div className="card stat-card" style={{ borderLeft: '4px solid #f59e0b' }}>
                    <div className="stat-info">
                        <span className="stat-label">Debitur Belum Lunas</span>
                        <span className="stat-value" style={{ color: '#f59e0b' }}>
                            {totalDebiturCount} Orang
                        </span>
                    </div>
                    <div className="stat-icon warning" style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b' }}>
                        <User size={22} />
                    </div>
                </div>
            </div>

            <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                    <div className="card-title" style={{ margin: 0 }}>
                        <span>Daftar Pelanggan</span>
                    </div>

                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <div className="input-group" style={{ maxWidth: '240px' }}>
                            <input
                                type="text"
                                className="form-control"
                                placeholder="Cari nama / no. hp..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                style={{ padding: '6px 10px', fontSize: '0.82rem' }}
                            />
                        </div>
                        <button className="btn btn-primary" onClick={handleOpenAddCustomer}>
                            <Plus size={16} /> Tambah Pelanggan
                        </button>
                        {selectedCustIds.length > 0 && (
                            <button
                                className="btn btn-danger"
                                onClick={handleBulkDelete}
                                style={{ fontSize: '0.82rem', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                            >
                                <Trash2 size={15} /> Hapus Terpilih ({selectedCustIds.length})
                            </button>
                        )}
                    </div>
                </div>

                <div className="table-responsive">
                    <table>
                        <thead>
                            <tr>
                                <th style={{ width: '38px', textAlign: 'center' }}>
                                    <input
                                        type="checkbox"
                                        checked={sortedCustomers.length > 0 && selectedCustIds.length === sortedCustomers.length}
                                        onChange={handleSelectAll}
                                        title="Pilih Semua Pelanggan"
                                    />
                                </th>
                                <th style={{ width: '40px', textAlign: 'center' }}>No</th>

                                <th
                                    onClick={handleSortByName}
                                    style={{ cursor: 'pointer', userSelect: 'none' }}
                                    title="Klik untuk mengurutkan berdasarkan nama (Abjad)"
                                >
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                        <span>Pelanggan</span>
                                        {sortBy === 'name' ? (
                                            sortOrder === 'asc' ? <ArrowUp size={14} style={{ color: 'var(--color-primary)' }} /> : <ArrowDown size={14} style={{ color: 'var(--color-primary)' }} />
                                        ) : (
                                            <ArrowUpDown size={13} style={{ color: 'var(--text-muted)', opacity: 0.5 }} />
                                        )}
                                    </div>
                                </th>

                                <th>Kontak</th>

                                <th
                                    onClick={handleSortByDebt}
                                    style={{ cursor: 'pointer', userSelect: 'none' }}
                                    title="Klik untuk mengurutkan berdasarkan akumulasi kasbon / hutang terbesar"
                                >
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                        <span>Status</span>
                                        {sortBy === 'debt' ? (
                                            sortOrder === 'desc' ? <ArrowDown size={14} style={{ color: '#ef4444' }} /> : <ArrowUp size={14} style={{ color: '#ef4444' }} />
                                        ) : (
                                            <ArrowUpDown size={13} style={{ color: 'var(--text-muted)', opacity: 0.5 }} />
                                        )}
                                    </div>
                                </th>

                                <th
                                    onClick={handleSortByTrxCount}
                                    style={{ textAlign: 'center', cursor: 'pointer', userSelect: 'none' }}
                                    title="Klik untuk mengurutkan berdasarkan frekuensi / jumlah riwayat belanja"
                                >
                                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                                        <span>Riwayat</span>
                                        {sortBy === 'trxCount' ? (
                                            sortOrder === 'desc' ? <ArrowDown size={14} style={{ color: 'var(--color-primary)' }} /> : <ArrowUp size={14} style={{ color: 'var(--color-primary)' }} />
                                        ) : (
                                            <ArrowUpDown size={13} style={{ color: 'var(--text-muted)', opacity: 0.5 }} />
                                        )}
                                    </div>
                                </th>
                                <th style={{ textAlign: 'center' }}>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedCustomers.length === 0 ? (
                                <tr>
                                    <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '30px' }}>
                                        Belum ada data pelanggan terdaftar.<br />Klik "Tambah Pelanggan" untuk mendaftarkan.
                                    </td>
                                </tr>
                            ) : (
                                sortedCustomers.map((c, idx) => {
                                    const custTrxs = getCustomerTransactions(c.name);
                                    const hasDebt = (c.totalDebt || 0) > 0;
                                    const isChecked = selectedCustIds.includes(c.id);
                                    return (
                                        <tr key={c.id} style={{ background: isChecked ? 'rgba(13, 148, 136, 0.08)' : 'transparent' }}>
                                            <td style={{ textAlign: 'center' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => handleToggleCustSelect(c.id)}
                                                />
                                            </td>
                                            <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                                            <td>
                                                <strong
                                                    style={{ color: 'var(--color-primary)', cursor: 'pointer', textDecoration: 'underline' }}
                                                    onClick={() => setSelectedCustomer(c)}
                                                    title="Klik untuk melihat seluruh riwayat nota pembelian"
                                                >
                                                    {c.name}
                                                </strong>
                                            </td>
                                            <td>{c.phone || '-'}</td>
                                            <td>
                                                {hasDebt ? (
                                                    <strong style={{ color: '#ef4444' }}>
                                                        -{formatRupiah(c.totalDebt)}
                                                    </strong>
                                                ) : (c.balance || 0) > 0 ? (
                                                    <strong style={{ color: '#10b981' }}>
                                                        +{formatRupiah(c.balance)}
                                                    </strong>
                                                ) : (
                                                    <strong style={{ color: 'var(--color-success)' }}>
                                                        Lunas (Rp 0)
                                                    </strong>
                                                )}
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                <button
                                                    className="btn btn-outline btn-sm"
                                                    onClick={() => setSelectedCustomer(c)}
                                                    style={{ fontSize: '0.75rem', padding: '3px 8px' }}
                                                >
                                                    <Receipt size={13} /> {custTrxs.length} Transaksi
                                                </button>
                                            </td>
                                            <td style={{ textAlign: 'center' }}>
                                                <div style={{ display: 'inline-flex', gap: '4px' }}>
                                                    {hasDebt && (
                                                        <button
                                                            className="btn btn-primary btn-sm"
                                                            onClick={(e) => handleOpenRepayModal(c, e)}
                                                            style={{ backgroundColor: '#10b981', borderColor: '#10b981', fontSize: '0.72rem', padding: '3px 7px' }}
                                                            title="Bayar Kasbon"
                                                        >
                                                            <Banknote size={13} /> Bayar
                                                        </button>
                                                    )}
                                                    <button
                                                        className="btn btn-outline btn-sm"
                                                        onClick={(e) => handleOpenEditCustomer(c, e)}
                                                        style={{ fontSize: '0.72rem', padding: '3px 7px' }}
                                                        title="Edit Data Pelanggan"
                                                    >
                                                        <Edit2 size={13} />
                                                    </button>
                                                    <button
                                                        className="btn btn-outline btn-sm"
                                                        onClick={(e) => handleDeleteCustomer(c, e)}
                                                        style={{ fontSize: '0.72rem', padding: '3px 7px', color: '#ef4444' }}
                                                        title="Hapus Pelanggan"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {selectedCustomer && !showRepayModal && !showDepositModal && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '640px' }}>
                        <div className="modal-header">
                            <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <User size={18} style={{ color: 'var(--color-primary)' }} />
                                <span>Riwayat Belanja & Nota: {selectedCustomer.name}</span>
                            </span>
                            <button className="close-btn" onClick={() => setSelectedCustomer(null)}>
                                <X size={18} />
                            </button>
                        </div>
                        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            <div style={{ background: 'var(--bg-main)', padding: '12px 16px', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                                <div>
                                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Status Hutang / Tabungan:</div>
                                    <div style={{
                                        fontSize: '1.2rem',
                                        fontWeight: 800,
                                        color: (selectedCustomer.totalDebt || 0) > 0
                                            ? '#ef4444'
                                            : (selectedCustomer.balance || 0) > 0
                                                ? '#10b981'
                                                : 'var(--color-success)'
                                    }}>
                                        {(selectedCustomer.totalDebt || 0) > 0
                                            ? `-${formatRupiah(selectedCustomer.totalDebt)}`
                                            : (selectedCustomer.balance || 0) > 0
                                                ? `+${formatRupiah(selectedCustomer.balance)}`
                                                : 'Lunas (Rp 0)'}
                                    </div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                        Kontak: {selectedCustomer.phone || 'Tidak dicantumkan'}
                                    </div>
                                </div>
                                {(selectedCustomer.totalDebt || 0) > 0 && (
                                    <button
                                        className="btn btn-primary"
                                        onClick={(e) => handleOpenRepayModal(selectedCustomer, e)}
                                        style={{ backgroundColor: '#10b981', borderColor: '#10b981' }}
                                    >
                                        <Banknote size={16} /> Bayar Kasbon
                                    </button>
                                )}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 0' }}>
                                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Riwayat Transaksi:</div>
                                <button
                                    className="btn btn-outline btn-sm"
                                    onClick={() => {
                                        if ((selectedCustomer.totalDebt || 0) > 0) {
                                            alert("Tidak bisa menambah uang tabungan selama pelanggan masih memiliki hutang kasbon!");
                                            return;
                                        }
                                        setDepositAmountInput('');
                                        setShowDepositModal(true);
                                    }}
                                    disabled={(selectedCustomer.totalDebt || 0) > 0}
                                    style={{
                                        color: (selectedCustomer.totalDebt || 0) > 0 ? 'var(--text-muted)' : '#10b981',
                                        borderColor: (selectedCustomer.totalDebt || 0) > 0 ? 'var(--border-color)' : '#10b981',
                                        fontSize: '0.75rem',
                                        padding: '4px 10px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '6px'
                                    }}
                                    title={(selectedCustomer.totalDebt || 0) > 0 ? "Pelanggan masih berhutang" : "Tambah uang simpanan / tabungan pelanggan"}
                                >
                                    <Plus size={14} /> Tambah Tabungan
                                </button>
                            </div>

                            <div className="table-responsive" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                                <table>
                                    <thead>
                                        <tr>
                                            <th>ID Transaksi</th>
                                            <th>Waktu</th>
                                            <th>Metode</th>
                                            <th>Kasir / Operator</th>
                                            <th>Total Tagihan</th>
                                            <th>Nota</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {getCustomerFullHistory(selectedCustomer.name).length === 0 ? (
                                            <tr>
                                                <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                                                    Belum ada riwayat transaksi belanja atas nama ini.
                                                </td>
                                            </tr>
                                        ) : (
                                            getCustomerFullHistory(selectedCustomer.name).map((t, tIdx) => {
                                                const badgeInfo = getPaymentBadgeStyle(t.paymentMethod);
                                                const op = t.operator || 'kasir';
                                                return (
                                                    <tr
                                                        key={t.id !== '-' ? t.id : `sav-${tIdx}`}
                                                        onClick={() => t.rawTrx && setSelectedTrx(t.rawTrx)}
                                                        style={{ cursor: t.rawTrx ? 'pointer' : 'default' }}
                                                        title={t.rawTrx ? "Klik untuk membuka Struk Nota" : "Setoran Tabungan"}
                                                    >
                                                        <td><strong>{t.id !== '-' ? `#${t.id}` : '-'}</strong></td>
                                                        <td>{formatDateString(t.date)}</td>
                                                        <td>
                                                            <span className="badge" style={{ backgroundColor: badgeInfo.bg, color: 'white', padding: '2px 8px' }}>
                                                                {badgeInfo.label}
                                                            </span>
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
                                                            <strong style={{ color: t.isSavings ? '#10b981' : 'var(--text-main)' }}>
                                                                {t.isSavings ? `+${formatRupiah(t.total)}` : formatRupiah(t.total)}
                                                            </strong>
                                                        </td>
                                                        <td>
                                                            {t.rawTrx ? (
                                                                <span style={{ fontSize: '0.75rem', color: 'var(--color-primary)', textDecoration: 'underline' }}>
                                                                    Buka Nota ➔
                                                                </span>
                                                            ) : (
                                                                <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 600 }}>
                                                                    Tabungan Disimpan
                                                                </span>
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
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setSelectedCustomer(null)}>Tutup</button>
                        </div>
                    </div>
                </div>
            )}

            {showDepositModal && selectedCustomer && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '400px' }}>
                        <div className="modal-header">
                            <span className="modal-title" style={{ color: '#10b981' }}>Tambah Tabungan: {selectedCustomer.name}</span>
                            <button className="close-btn" onClick={() => setShowDepositModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleExecuteDeposit}>
                            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                <div style={{ background: 'rgba(16, 185, 129, 0.08)', borderLeft: '4px solid #10b981', padding: '10px 14px', borderRadius: '4px', fontSize: '0.8rem', color: '#047857' }}>
                                    Masukkan nominal uang yang sengaja ditinggalkan / disimpan pelanggan di warung.
                                </div>
                                <div className="form-group">
                                    <label>Nominal Simpanan (Rp)</label>
                                    <input
                                        type="number"
                                        className="form-control"
                                        min="1000"
                                        placeholder="Contoh: 20000"
                                        value={depositAmountInput}
                                        onChange={(e) => setDepositAmountInput(e.target.value)}
                                        style={{ fontSize: '1.1rem', fontWeight: 700, color: '#10b981' }}
                                        required
                                        autoFocus
                                    />
                                </div>
                            </div>
                            <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowDepositModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-primary" style={{ backgroundColor: '#10b981', borderColor: '#10b981' }} disabled={isSubmittingDeposit}>
                                    {isSubmittingDeposit ? 'Menyimpan...' : 'OK (Simpan Tabungan)'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showRepayModal && selectedCustomer && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: repayMethod === 'qris' ? '700px' : '440px', transition: 'max-width 0.25s ease' }}>
                        <div className="modal-header">
                            <span className="modal-title">Pelunasan Kasbon: {selectedCustomer.name}</span>
                            <button className="close-btn" onClick={() => setShowRepayModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleExecuteRepayment}>
                            <div className={`modal-body ${repayMethod === 'qris' ? 'kasbon-repay-qris-grid' : ''}`} style={{ maxHeight: 'calc(90vh - 120px)', overflowY: 'auto' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                                    <div style={{ background: 'rgba(16, 185, 129, 0.1)', padding: '10px 14px', borderRadius: '4px', borderLeft: '4px solid #10b981' }}>
                                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Total Sisa Hutang:</div>
                                        <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#ef4444' }}>
                                            {formatRupiah(selectedCustomer.totalDebt)}
                                        </div>
                                    </div>

                                    <div className="form-group">
                                        <label>Pilih Metode Pembayaran</label>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '4px' }}>
                                            <button
                                                type="button"
                                                className={`btn ${repayMethod === 'cash' ? 'btn-primary' : 'btn-outline'}`}
                                                onClick={() => setRepayMethod('cash')}
                                                style={repayMethod === 'cash' ? { backgroundColor: '#10b981', borderColor: '#10b981' } : {}}
                                            >
                                                <Banknote size={16} /> Cash (Tunai)
                                            </button>
                                            <button
                                                type="button"
                                                className={`btn ${repayMethod === 'qris' ? 'btn-primary' : 'btn-outline'}`}
                                                onClick={() => setRepayMethod('qris')}
                                                style={repayMethod === 'qris' ? { backgroundColor: '#0284c7', borderColor: '#0284c7' } : {}}
                                            >
                                                <QrCode size={16} /> QRIS
                                            </button>
                                        </div>
                                    </div>

                                    <div className="form-group">
                                        <label>Nominal Pembayaran (Rp)</label>
                                        <input
                                            type="number"
                                            className="form-control"
                                            min="1"
                                            max={selectedCustomer.totalDebt}
                                            value={repayAmountInput}
                                            onChange={(e) => setRepayAmountInput(e.target.value)}
                                            style={{ fontSize: '1.1rem', fontWeight: 700, color: '#10b981' }}
                                            required
                                        />
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                                            <button
                                                type="button"
                                                className="btn btn-outline btn-sm"
                                                onClick={() => setRepayAmountInput(selectedCustomer.totalDebt.toString())}
                                                style={{ fontSize: '0.72rem', padding: '3px 8px' }}
                                            >
                                                Bayar Lunas ({formatRupiah(selectedCustomer.totalDebt)})
                                            </button>
                                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                Sisa: <strong style={{ color: (selectedCustomer.totalDebt - (parseInt(repayAmountInput) || 0)) > 0 ? '#ef4444' : '#10b981' }}>
                                                    {formatRupiah(Math.max(0, selectedCustomer.totalDebt - (parseInt(repayAmountInput) || 0)))}
                                                </strong>
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {repayMethod === 'qris' && (
                                    <div style={{
                                        textAlign: 'center',
                                        background: 'rgba(2, 132, 199, 0.04)',
                                        border: '1px solid rgba(2, 132, 199, 0.3)',
                                        borderRadius: 'var(--radius-md)',
                                        padding: '16px',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        height: '100%'
                                    }}>
                                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0284c7', marginBottom: '2px' }}>Kode QRIS Pelunasan Kasbon</div>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '10px' }}>Tunjukkan kode QR ini kepada pembeli</div>
                                        <div style={{ background: 'white', padding: '10px', borderRadius: '8px', display: 'inline-block', marginBottom: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}>
                                            <img
                                                src={qrisImg}
                                                alt="QRIS Pelunasan"
                                                style={{ width: '145px', height: '145px', objectFit: 'contain', display: 'block', borderRadius: '4px' }}
                                            />
                                        </div>
                                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            Nominal Dibayar: <strong style={{ color: '#0284c7' }}>{formatRupiah(parseInt(repayAmountInput) || 0)}</strong>
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowRepayModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-primary" disabled={isSubmittingRepay} style={{ backgroundColor: '#10b981', borderColor: '#10b981' }}>
                                    <CheckCircle2 size={16} /> Konfirmasi Pembayaran
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showCustModal && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '420px' }}>
                        <div className="modal-header">
                            <span className="modal-title">
                                {editingCust ? 'Edit Data Pelanggan' : 'Daftarkan Pelanggan Baru'}
                            </span>
                            <button className="close-btn" onClick={() => setShowCustModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveCustomer}>
                            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div className="form-group">
                                    <label>Nama Lengkap Pelanggan</label>
                                    <input
                                        type="text"
                                        className="form-control"
                                        placeholder="Contoh: Pak Budi, Ibu Ani..."
                                        value={custNameInput}
                                        onChange={(e) => setCustNameInput(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Nomor Telepon / HP (Opsional)</label>
                                    <input
                                        type="text"
                                        className="form-control"
                                        placeholder="0812-xxxx-xxxx"
                                        value={custPhoneInput}
                                        onChange={(e) => setCustPhoneInput(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                                <button type="button" className="btn btn-outline" onClick={() => setShowCustModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-primary">
                                    {editingCust ? 'Simpan Perubahan' : 'Simpan Pelanggan'}
                                </button>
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
