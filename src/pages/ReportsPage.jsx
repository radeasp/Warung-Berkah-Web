import React, { useState, useEffect } from 'react';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { TrendingUp, ShoppingBag, Coins, UserCheck } from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, getLocalDateStr, getTransactionPaidAmount, getCategoryColor } from '../services/formatters';
import { calculateSalesAndRevenue } from '../services/revenueEngine';

ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend
);

export default function ReportsPage() {
    const [totalRevenue, setTotalRevenue] = useState(0);
    const [totalProfit, setTotalProfit] = useState(0);
    const [totalTrx, setTotalTrx] = useState(0);
    const [totalPribadiCost, setTotalPribadiCost] = useState(0);
    const [chartData, setChartData] = useState({ labels: [], datasets: [] });

    const [top10Sold, setTop10Sold] = useState([]);
    const [top10Unsold, setTop10Unsold] = useState([]);

    useEffect(() => {
        const trxs = db.getTransactions();
        const allProducts = db.getProducts();

        const stats = calculateSalesAndRevenue(allProducts, trxs);

        setTotalRevenue(stats.totalRevenue);
        setTotalProfit(stats.totalProfit);
        setTotalTrx(stats.totalTrxCount);
        setTotalPribadiCost(stats.totalPribadiCost || 0);
        setTop10Sold(stats.top10Sold);
        setTop10Unsold(stats.top10Unsold);

        const labels = [];
        const dataValues = [];
        const validTrxs = trxs.filter(t => !t.voided && t.paymentMethod !== 'PRIBADI');

        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dStr = getLocalDateStr(d);
            const label = d.toLocaleDateString("id-ID", { day: 'numeric', month: 'short' });
            labels.push(label);

            const dayTotal = validTrxs
                .filter(t => getLocalDateStr(t.date) === dStr)
                .reduce((sum, t) => sum + getTransactionPaidAmount(t), 0);
            dataValues.push(dayTotal);
        }

        setChartData({
            labels,
            datasets: [
                {
                    label: 'Pendapatan Diterima (Rp)',
                    data: dataValues,
                    backgroundColor: 'rgba(13, 148, 136, 0.75)',
                    borderColor: 'rgb(13, 148, 136)',
                    borderWidth: 1,
                    borderRadius: 4
                }
            ]
        });

        const handleThemeChanged = () => {
            setChartData(prev => ({ ...prev }));
        };
        window.addEventListener('theme-changed', handleThemeChanged);
        return () => window.removeEventListener('theme-changed', handleThemeChanged);
    }, []);

    const isLightMode = typeof document !== 'undefined' && (document.documentElement.getAttribute('data-theme') === 'light' || localStorage.getItem('wb_theme') === 'light');

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div className="card-title" style={{ margin: 0 }}>
                    <span>Ringkasan Laporan Penjualan</span>
                </div>
            </div>

            <div className="dashboard-grid">
                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Total Omset</span>
                        <span className="stat-value" style={{ color: 'var(--color-primary)' }}>
                            {formatRupiah(totalRevenue)}
                        </span>
                    </div>
                    <div className="stat-icon primary">
                        <TrendingUp size={22} />
                    </div>
                </div>

                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Keuntungan Bersih</span>
                        <span className="stat-value" style={{ color: 'var(--color-success)' }}>
                            {formatRupiah(totalProfit)}
                        </span>
                    </div>
                    <div className="stat-icon success">
                        <Coins size={22} />
                    </div>
                </div>

                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Total Transaksi</span>
                        <span className="stat-value">
                            {totalTrx} Transaksi
                        </span>
                    </div>
                    <div className="stat-icon tertiary">
                        <ShoppingBag size={22} />
                    </div>
                </div>

                <div className="card stat-card">
                    <div className="stat-info">
                        <span className="stat-label">Penggunaan Pribadi</span>
                        <span className="stat-value" style={{ color: '#f59e0b' }}>
                            {formatRupiah(totalPribadiCost)}
                        </span>
                    </div>
                    <div className="stat-icon secondary" style={{ backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
                        <UserCheck size={22} />
                    </div>
                </div>
            </div>

            <div className="card chart-card">
                <div className="card-title">
                    <span>Tren Penjualan Mingguan</span>
                </div>
                <div style={{ height: '300px', width: '100%', position: 'relative' }}>
                    <Bar
                        data={chartData}
                        options={{
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: {
                                legend: {
                                    display: false
                                },
                                tooltip: {
                                    callbacks: {
                                        label: (context) => formatRupiah(context.parsed.y)
                                    }
                                }
                            },
                            scales: {
                                y: {
                                    beginAtZero: true,
                                    ticks: {
                                        callback: (value) => formatRupiah(value),
                                        color: isLightMode ? '#64748b' : '#9ca3af'
                                    },
                                    grid: {
                                        color: isLightMode ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.05)'
                                    }
                                },
                                x: {
                                    ticks: {
                                        color: isLightMode ? '#64748b' : '#9ca3af'
                                    },
                                    grid: {
                                        display: false
                                    }
                                }
                            }
                        }}
                    />
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '20px' }}>
                <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
                    <div className="card-title" style={{ marginBottom: '14px' }}>
                        <span>Top 10 Produk Terlaku</span>
                    </div>
                    <div className="table-responsive" style={{ flex: 1 }}>
                        <table>
                            <thead>
                                <tr>
                                    <th style={{ width: '40px', textAlign: 'center' }}>No</th>
                                    <th>Nama Produk</th>
                                    <th>Kategori</th>
                                    <th style={{ textAlign: 'center' }}>Terjual</th>
                                    <th style={{ textAlign: 'right' }}>Omset</th>
                                </tr>
                            </thead>
                            <tbody>
                                {top10Sold.length === 0 ? (
                                    <tr>
                                        <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                                            Belum ada data produk terjual.
                                        </td>
                                    </tr>
                                ) : (
                                    top10Sold.map((p, idx) => (
                                        <tr key={p.id || idx}>
                                            <td style={{ textAlign: 'center', fontWeight: 700, color: idx < 3 ? '#f59e0b' : 'var(--text-muted)' }}>
                                                {idx + 1}
                                            </td>
                                            <td><strong>{p.name}</strong></td>
                                            <td>
                                                <span className="badge" style={{ backgroundColor: getCategoryColor(p.category), color: '#ffffff', fontWeight: 600 }}>
                                                    {p.category}
                                                </span>
                                            </td>
                                            <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--color-success)' }}>
                                                {p.soldQty} {p.unit}
                                            </td>
                                            <td style={{ textAlign: 'right', fontWeight: 600 }}>
                                                {formatRupiah(p.revenue)}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
                    <div className="card-title" style={{ marginBottom: '14px' }}>
                        <span>Top 10 Produk Kurang Laku</span>
                    </div>
                    <div className="table-responsive" style={{ flex: 1 }}>
                        <table>
                            <thead>
                                <tr>
                                    <th style={{ width: '40px', textAlign: 'center' }}>No</th>
                                    <th>Nama Produk</th>
                                    <th>Kategori</th>
                                    <th style={{ textAlign: 'center' }}>Terjual</th>
                                    <th style={{ textAlign: 'center' }}>Sisa Stok</th>
                                </tr>
                            </thead>
                            <tbody>
                                {top10Unsold.length === 0 ? (
                                    <tr>
                                        <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                                            Belum ada data katalog produk.
                                        </td>
                                    </tr>
                                ) : (
                                    top10Unsold.map((p, idx) => (
                                        <tr key={p.id || idx}>
                                            <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-muted)' }}>
                                                {idx + 1}
                                            </td>
                                            <td><strong>{p.name}</strong></td>
                                            <td>
                                                <span className="badge" style={{ backgroundColor: getCategoryColor(p.category), color: '#ffffff', fontWeight: 600 }}>
                                                    {p.category}
                                                </span>
                                            </td>
                                            <td style={{ textAlign: 'center', fontWeight: 700, color: p.soldQty === 0 ? '#ef4444' : 'var(--text-main)' }}>
                                                {p.soldQty} {p.unit}
                                            </td>
                                            <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                                                {p.stock} {p.unit}
                                            </td>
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
