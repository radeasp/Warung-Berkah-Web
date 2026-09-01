import React, { useState, useEffect } from 'react';
import {
    Store,
    Clock,
    MapPin,
    Phone,
    FileText,
    ShoppingCart,
    ShoppingBag,
    QrCode,
    Banknote,
    Printer,
    X,
    CheckCircle2,
    Info,
    AlertCircle
} from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, formatDateString } from '../services/formatters';
import qrisImg from '../assets/qris_sample.jpg';

export default function CustomerPage({ onShowToast }) {
    const [shopSettings, setShopSettings] = useState({
        shopName: 'Warung Berkah',
        shopAddress: '',
        shopPhone: '',
        receiptNote: ''
    });
    const [storeStatus, setStoreStatus] = useState('open');
    const [posState, setPosState] = useState({
        sessions: {},
        activeCustomerCartOwner: 'kasir',
        profiles: {}
    });
    const [syncedReceipt, setSyncedReceipt] = useState(null);
    const [customerClosedQris, setCustomerClosedQris] = useState(false);

    const loadData = () => {
        setShopSettings(db.getSettings());
        setStoreStatus(db.getStatus() || 'open');
        const pState = db.getPosState() || {};
        setPosState(pState);
        if (pState.lastSyncedReceipt && pState.lastSyncedReceipt.trx) {
            setSyncedReceipt(pState.lastSyncedReceipt.trx);
        } else {
            setSyncedReceipt(null);
        }
    };

    useEffect(() => {
        loadData();

        const handleDbUpdated = () => {
            loadData();
        };

        window.addEventListener('db-updated', handleDbUpdated);
        const timer = setInterval(loadData, 1500);

        return () => {
            window.removeEventListener('db-updated', handleDbUpdated);
            clearInterval(timer);
        };
    }, []);

    const activeOwnerRole = posState.activeCustomerCartOwner || 'kasir';
    const activeSession = (posState.sessions && posState.sessions[activeOwnerRole]) || {
        items: [],
        paymentMethod: null,
        payInputVal: '',
        changeVal: 0
    };
    const cartItems = activeSession.items || [];
    const paymentMethod = activeSession.paymentMethod;
    const operatorName = (posState.profiles && posState.profiles[activeOwnerRole]) || activeOwnerRole.toUpperCase();

    const cartTotal = cartItems.reduce((sum, item) => sum + (item.subtotal || (item.price * item.qty) || 0), 0);
    const totalQty = cartItems.reduce((sum, item) => sum + (item.qty || 0), 0);

    useEffect(() => {
        if (paymentMethod !== 'qris') {
            setCustomerClosedQris(false);
        }
    }, [paymentMethod]);

    const handleCancelQrisFromCustomer = async () => {
        setCustomerClosedQris(true);
        try {
            await db.cancelPosPayment(activeOwnerRole, 'Pelanggan membatalkan metode pembayaran QRIS.');
            if (onShowToast) {
                onShowToast('Pembayaran QRIS dibatalkan.');
            }
        } catch (err) {
            console.error('Gagal membatalkan QRIS:', err);
        }
    };

    const handleCloseCustomerReceipt = () => {
        setSyncedReceipt(null);
    };

    const handlePrintReceipt = () => {
        window.print();
    };

    const getStatusBadge = (status) => {
        switch (status) {
            case 'open':
                return { label: 'BUKA', bg: '#10b981', desc: 'Warung sedang beroperasi dan siap melayani pesanan Anda.' };
            case 'break':
                return { label: 'ISTIRAHAT', bg: '#f59e0b', desc: 'Warung sedang istirahat sejenak dan akan segera kembali buka.' };
            case 'closed':
                return { label: 'TUTUP', bg: '#ef4444', desc: 'Warung sudah tutup. Silakan kembali lagi besok.' };
            default:
                return { label: 'BUKA', bg: '#10b981', desc: 'Warung siap melayani pesanan Anda.' };
        }
    };

    const statusInfo = getStatusBadge(storeStatus);

    return (
        <div className="customer-page-container">
            <div className="customer-grid">
                <div className="customer-left-col">
                    <div className="card" style={{ padding: '14px 18px', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '10px',
                            backgroundColor: 'rgba(6, 182, 212, 0.12)',
                            color: '#06b6d4',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                        }}>
                            <ShoppingBag size={20} />
                        </div>
                        <div>
                            <div style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '0.5px' }}>
                                SELAMAT DATANG
                            </div>
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.35 }}>
                                Silahkan cek daftar belanjaan anda sebelum melakukan pembayaran.
                            </div>
                        </div>
                    </div>

                    <div className="card customer-store-info-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
                            <div style={{
                                width: '40px',
                                height: '40px',
                                borderRadius: '10px',
                                background: 'rgba(13, 148, 136, 0.15)',
                                color: 'var(--color-primary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                            }}>
                                <Store size={22} />
                            </div>
                            <div>
                                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
                                    {shopSettings.shopName || 'WARUNG BERKAH'}
                                </h2>
                                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                    Informasi Warung & Kontak
                                </span>
                            </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                                <MapPin size={16} style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }} />
                                <div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Alamat:</div>
                                    <div style={{ fontSize: '0.84rem', color: 'var(--text-main)', fontWeight: 500, lineHeight: 1.35 }}>
                                        {shopSettings.shopAddress || 'Alamat belum diatur'}
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                                <Phone size={16} style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }} />
                                <div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>No. Telepon / WhatsApp:</div>
                                    <div style={{ fontSize: '0.84rem', color: 'var(--text-main)', fontWeight: 600 }}>
                                        {shopSettings.shopPhone || '-'}
                                    </div>
                                </div>
                            </div>

                            {shopSettings.receiptNote && (
                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', background: 'rgba(255, 255, 255, 0.03)', padding: '8px 10px', borderRadius: '8px' }}>
                                    <FileText size={15} style={{ color: 'var(--text-muted)', marginTop: '2px', flexShrink: 0 }} />
                                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontStyle: 'italic', lineHeight: 1.35 }}>
                                        "{shopSettings.receiptNote}"
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="card customer-status-card">
                        <div style={{
                            width: '72px',
                            height: '72px',
                            borderRadius: '50%',
                            backgroundColor: `${statusInfo.bg}18`,
                            border: `2px solid ${statusInfo.bg}60`,
                            color: statusInfo.bg,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: '16px',
                            boxShadow: `0 4px 20px ${statusInfo.bg}30`
                        }}>
                            <Clock size={36} />
                        </div>

                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '1px' }}>
                            Status Operasional Warung
                        </div>

                        <div style={{
                            backgroundColor: statusInfo.bg,
                            color: '#ffffff',
                            fontSize: '1.25rem',
                            fontWeight: 900,
                            padding: '6px 28px',
                            borderRadius: '30px',
                            letterSpacing: '1px',
                            display: 'inline-block',
                            marginBottom: '14px',
                            boxShadow: `0 4px 14px ${statusInfo.bg}50`
                        }}>
                            {statusInfo.label}
                        </div>

                        <p style={{ fontSize: '0.92rem', color: 'var(--text-muted)', lineHeight: 1.5, margin: 0, maxWidth: '380px' }}>
                            {statusInfo.desc}
                        </p>
                    </div>
                </div>

                <div className="card customer-cart-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px', flexShrink: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <ShoppingCart size={22} style={{ color: 'var(--color-primary)' }} />
                            <div>
                                <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
                                    Keranjang Belanja
                                </h3>
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                    Dilayani oleh: <strong style={{ color: 'var(--color-primary)' }}>{operatorName}</strong>
                                </span>
                            </div>
                        </div>

                        <span className="badge" style={{ backgroundColor: 'rgba(13, 148, 136, 0.15)', color: 'var(--color-primary)', fontWeight: 700, padding: '4px 10px' }}>
                            {totalQty} Barang
                        </span>
                    </div>

                    <div className="customer-cart-table-wrapper">
                        {cartItems.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
                                <ShoppingCart size={48} style={{ margin: '0 auto 14px auto', opacity: 0.3 }} />
                                <div style={{ fontSize: '0.95rem', fontWeight: 600 }}>Keranjang Masih Kosong</div>
                                <div style={{ fontSize: '0.78rem', marginTop: '4px' }}>Barang yang dipindai kasir akan tampil di sini.</div>
                            </div>
                        ) : (
                            <table className="data-table" style={{ width: '100%', fontSize: '0.85rem' }}>
                                <thead>
                                    <tr>
                                        <th>Barang</th>
                                        <th style={{ textAlign: 'center', width: '50px' }}>Qty</th>
                                        <th style={{ textAlign: 'right', width: '90px' }}>Harga</th>
                                        <th style={{ textAlign: 'right', width: '100px' }}>Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {cartItems.map((item, idx) => (
                                        <tr key={idx}>
                                            <td>
                                                <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{item.name}</div>
                                                {item.breakdownText && (
                                                    <div style={{ fontSize: '0.7rem', color: 'var(--color-primary)', marginTop: '2px' }}>
                                                        {item.breakdownText}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ textAlign: 'center', fontWeight: 700 }}>
                                                {item.qty}
                                            </td>
                                            <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>
                                                {formatRupiah(item.price)}
                                            </td>
                                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-main)' }}>
                                                {formatRupiah(item.subtotal || (item.price * item.qty))}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>

                    <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px', flexShrink: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-muted)' }}>Total Tagihan:</span>
                            <span style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-primary)' }}>
                                {formatRupiah(cartTotal)}
                            </span>
                        </div>

                        {paymentMethod === 'cash' && (
                            <div style={{
                                background: 'rgba(16, 185, 129, 0.08)',
                                border: '1px solid rgba(16, 185, 129, 0.25)',
                                borderRadius: '10px',
                                padding: '12px 16px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '8px'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#10b981', fontWeight: 700, fontSize: '0.85rem' }}>
                                    <Banknote size={18} /> Pembayaran Tunai (Cash)
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                                    <span style={{ color: 'var(--text-muted)' }}>Jumlah Uang Diterima:</span>
                                    <strong style={{ color: '#10b981' }}>
                                        {activeSession.payInputVal ? formatRupiah(parseInt(activeSession.payInputVal.replace(/\D/g, '')) || 0) : 'Rp 0'}
                                    </strong>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                                    <span style={{ color: 'var(--text-muted)' }}>Kembalian:</span>
                                    <strong style={{ color: 'var(--color-secondary)', fontSize: '1rem' }}>
                                        {formatRupiah(activeSession.changeVal || 0)}
                                    </strong>
                                </div>
                            </div>
                        )}

                        {paymentMethod === 'qris' && !customerClosedQris && (
                            <div style={{
                                background: 'rgba(2, 132, 199, 0.08)',
                                border: '1px solid rgba(2, 132, 199, 0.3)',
                                borderRadius: '10px',
                                padding: '12px 16px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#0284c7', fontWeight: 700, fontSize: '0.85rem' }}>
                                    <QrCode size={18} /> Pembayaran QRIS Aktif
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    onClick={handleCancelQrisFromCustomer}
                                    style={{ borderColor: '#ef4444', color: '#ef4444', fontSize: '0.75rem', padding: '4px 8px' }}
                                >
                                    Batalkan QRIS
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {paymentMethod === 'qris' && !customerClosedQris && cartTotal > 0 && (
                <div className="modal active" style={{ zIndex: 1050 }}>
                    <div className="modal-container" style={{ maxWidth: '420px', textAlign: 'center', padding: '24px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <QrCode size={20} style={{ color: '#0284c7' }} />
                                <span style={{ fontWeight: 800, fontSize: '1rem', color: '#0284c7' }}>Pindai Kode QRIS</span>
                            </div>
                            <button
                                className="close-btn"
                                onClick={handleCancelQrisFromCustomer}
                                title="Batalkan / Tutup QRIS"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '16px' }}>
                            Silakan buka aplikasi e-wallet / mobile banking Anda dan pindai kode QR di bawah ini:
                        </p>

                        <div style={{
                            background: '#ffffff',
                            padding: '16px',
                            borderRadius: '12px',
                            display: 'inline-block',
                            boxShadow: '0 8px 30px rgba(0, 0, 0, 0.3)',
                            marginBottom: '16px'
                        }}>
                            <img
                                src={qrisImg}
                                alt="Kode QRIS Pembayaran"
                                style={{ width: '220px', height: '220px', objectFit: 'contain', display: 'block' }}
                            />
                        </div>

                        <div style={{ background: 'rgba(2, 132, 199, 0.08)', padding: '12px', borderRadius: '8px', marginBottom: '16px' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Total yang Harus Dibayar:</span>
                            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0284c7', marginTop: '2px' }}>
                                {formatRupiah(cartTotal)}
                            </div>
                        </div>

                        <button
                            type="button"
                            className="btn btn-outline"
                            onClick={handleCancelQrisFromCustomer}
                            style={{ width: '100%', padding: '10px', fontSize: '0.85rem', borderColor: 'var(--border-color)' }}
                        >
                            <X size={15} /> Batalkan / Tutup Pembayaran QRIS
                        </button>
                    </div>
                </div>
            )}

            {syncedReceipt && (
                <div className="modal active" style={{ zIndex: 1060 }}>
                    <div className="modal-container" style={{ maxWidth: '380px', padding: '24px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-primary)', fontWeight: 800, fontSize: '0.95rem' }}>
                                <CheckCircle2 size={18} /> Transaksi Selesai
                            </div>
                            <button className="close-btn" onClick={handleCloseCustomerReceipt}>
                                <X size={18} />
                            </button>
                        </div>

                        <div id="customer-printable-receipt" style={{ background: '#ffffff', color: '#000000', padding: '16px', borderRadius: '8px', fontFamily: 'monospace', fontSize: '0.78rem', lineHeight: 1.4, marginBottom: '16px' }}>
                            <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '0.95rem', marginBottom: '4px' }}>
                                {shopSettings.shopName || 'WARUNG BERKAH'}
                            </div>
                            <div style={{ textAlign: 'center', fontSize: '0.7rem', color: '#555', marginBottom: '8px' }}>
                                {shopSettings.shopAddress || ''}
                            </div>
                            <div style={{ borderBottom: '1px dashed #999', margin: '6px 0' }} />

                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                                <span>No: {syncedReceipt.id}</span>
                                <span>{formatDateString(syncedReceipt.date)}</span>
                            </div>
                            <div style={{ fontSize: '0.72rem', marginBottom: '6px' }}>
                                Metode: <strong>{syncedReceipt.paymentMethod}</strong>
                            </div>
                            <div style={{ borderBottom: '1px dashed #999', margin: '6px 0' }} />

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', margin: '8px 0' }}>
                                {(syncedReceipt.items || []).map((it, idx) => (
                                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <span>{it.qty}x {it.name}</span>
                                        <span>{formatRupiah(it.subtotal || (it.price * it.qty))}</span>
                                    </div>
                                ))}
                            </div>

                            <div style={{ borderBottom: '1px dashed #999', margin: '6px 0' }} />
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '0.85rem', marginTop: '4px' }}>
                                <span>TOTAL:</span>
                                <span>{formatRupiah(syncedReceipt.total)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginTop: '2px' }}>
                                <span>BAYAR:</span>
                                <span>{formatRupiah(syncedReceipt.pay)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginTop: '2px' }}>
                                <span>KEMBALI:</span>
                                <span>{formatRupiah(syncedReceipt.change)}</span>
                            </div>

                            <div style={{ borderBottom: '1px dashed #999', margin: '8px 0' }} />
                            <div style={{ textAlign: 'center', fontSize: '0.7rem', color: '#555', marginTop: '6px' }}>
                                {shopSettings.receiptNote || 'Terima kasih atas kunjungan Anda!'}
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                                type="button"
                                className="btn btn-outline"
                                onClick={handleCloseCustomerReceipt}
                                style={{ flex: 1, padding: '8px', fontSize: '0.85rem' }}
                            >
                                Tutup
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={handlePrintReceipt}
                                style={{ flex: 1, padding: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                            >
                                <Printer size={15} /> Cetak Struk
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
