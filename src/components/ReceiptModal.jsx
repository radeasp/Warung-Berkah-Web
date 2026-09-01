import React from 'react';
import { Home, Printer, X } from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, formatDateString } from '../services/formatters';

export default function ReceiptModal({ trx, onClose, onGoDashboard }) {
    if (!trx) return null;

    const settings = db.getSettings();

    const handlePrint = () => {
        window.print();
    };

    const isPribadi = trx.paymentMethod === 'PRIBADI';
    const isKasbon = trx.paymentMethod === 'KASBON';
    const isQRIS = trx.paymentMethod === 'QRIS';
    const isLunasKasbon = trx.paymentMethod === 'LUNAS_KASBON';
    const debtAmount = (trx.total || 0) - (trx.pay || 0);

    const getPaymentColor = () => {
        if (isKasbon) return '#ef4444';
        if (isPribadi) return '#f59e0b';
        if (isQRIS) return '#0284c7';
        if (isLunasKasbon) return '#8b5cf6';
        return '#10b981';
    };

    return (
        <div className="modal active" id="receipt-modal">
            <div className="modal-container" style={{ maxWidth: '380px' }}>
                <div className="modal-header">
                    <span className="modal-title">
                        {isLunasKasbon ? 'Struk Pelunasan Kasbon' : (isKasbon ? 'Nota Struk Kasbon' : 'Struk Penjualan')}
                    </span>
                    <button className="close-btn" onClick={onClose}>
                        <X size={18} />
                    </button>
                </div>

                <div className="modal-body" style={{ padding: '15px', background: '#f0f2f5' }}>
                    <div className="receipt-paper" id="receipt-print-area">
                        <div className="receipt-header">
                            <h3>{settings.shopName}</h3>
                            <p>{settings.shopAddress}</p>
                            <p>{settings.shopPhone}</p>
                            <p style={{ fontSize: '0.7rem', marginTop: '5px' }}>ID: {trx.id}</p>
                            <p style={{ fontSize: '0.7rem' }}>Waktu: {formatDateString(trx.date)}</p>
                            <p style={{ fontSize: '0.7rem', textTransform: 'capitalize' }}>
                                Operator: <strong>{trx.operator || trx.confirmedBy || 'Kasir'}</strong>
                            </p>
                            {trx.customerName ? (
                                <p style={{ fontSize: '0.75rem', fontWeight: 700, marginTop: '4px', color: '#111827' }}>
                                    PELANGGAN: {trx.customerName}
                                </p>
                            ) : isKasbon ? (
                                <p style={{ fontSize: '0.7rem', fontWeight: 700, marginTop: '4px', color: '#ef4444' }}>
                                    ⚠️ (BELUM DITENTUKAN PELANGGAN)
                                </p>
                            ) : null}
                        </div>
                        <div className="receipt-divider"></div>
                        <div className="receipt-items">
                            {trx.items && trx.items.map((i, idx) => {
                                const itemTotal = i.subtotal !== undefined ? i.subtotal : (i.qty * i.price);
                                return (
                                    <div key={idx} style={{ marginBottom: '6px' }}>
                                        <div>{i.name}</div>
                                        <div className="receipt-item-row" style={{ fontSize: '0.75rem', color: '#444' }}>
                                            <span>{i.qty} x {formatRupiah(i.price)}</span>
                                            <span>{formatRupiah(itemTotal)}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="receipt-divider"></div>
                        <div className="receipt-totals">
                            <div className="receipt-item-row" style={{ fontSize: '0.75rem', color: '#555', marginBottom: '2px' }}>
                                <span>METODE BAYAR:</span>
                                <span style={{ fontWeight: 700, color: getPaymentColor() }}>
                                    {isPribadi ? 'PENGGUNAAN PRIBADI' : (isKasbon ? 'KASBON (HUTANG)' : (isLunasKasbon ? `PELUNASAN KASBON (${trx.repayMethodDetail || 'CASH'})` : (trx.paymentMethod || 'CASH')))}
                                </span>
                            </div>

                            {isKasbon ? (
                                <>
                                    <div className="receipt-item-row" style={{ fontWeight: 'bold' }}>
                                        <span>TOTAL TAGIHAN:</span>
                                        <span>{formatRupiah(trx.total)}</span>
                                    </div>
                                    <div className="receipt-item-row">
                                        <span>BAYAR AWAL:</span>
                                        <span>{formatRupiah(trx.pay)}</span>
                                    </div>
                                    <div className="receipt-item-row" style={{ fontWeight: 800, color: '#ef4444' }}>
                                        <span>HUTANG:</span>
                                        <span>-{formatRupiah(debtAmount)}</span>
                                    </div>
                                </>
                            ) : isLunasKasbon ? (
                                <>
                                    <div className="receipt-item-row" style={{ fontWeight: 'bold', color: 'var(--color-success)' }}>
                                        <span>NOMINAL DIBAYAR:</span>
                                        <span>{formatRupiah(trx.total)}</span>
                                    </div>
                                    <div className="receipt-item-row">
                                        <span>SISA HUTANG:</span>
                                        <span>{formatRupiah(trx.debt !== undefined ? trx.debt : (trx.remainingDebt || 0))}</span>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="receipt-item-row" style={{ fontWeight: 'bold' }}>
                                        <span>TOTAL:</span>
                                        <span>{formatRupiah(isPribadi ? 0 : trx.total)}</span>
                                    </div>
                                    <div className="receipt-item-row">
                                        <span>BAYAR:</span>
                                        <span>{formatRupiah(isPribadi ? 0 : trx.pay)}</span>
                                    </div>
                                    <div className="receipt-item-row">
                                        <span>KEMBALIAN:</span>
                                        <span>{formatRupiah(isPribadi ? 0 : trx.change)}</span>
                                    </div>
                                </>
                            )}
                        </div>
                        <div className="receipt-divider"></div>
                        <div className="receipt-footer">
                            <p>{settings.receiptNote}</p>
                        </div>
                    </div>
                </div>

                <div className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', width: '100%' }}>
                    {onGoDashboard && (
                        <button 
                            className="btn btn-outline" 
                            onClick={onGoDashboard}
                            style={{ marginRight: 'auto', padding: '8px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                            <Home size={14} /> Dashboard
                        </button>
                    )}
                    <button className="btn btn-outline" onClick={onClose}>
                        Tutup
                    </button>
                    <button className="btn btn-primary" onClick={handlePrint}>
                        <Printer size={16} /> Cetak Nota
                    </button>
                </div>
            </div>
        </div>
    );
}
