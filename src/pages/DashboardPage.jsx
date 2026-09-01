import React, { useState, useEffect } from 'react';
import {
    TrendingUp,
    ShoppingBag,
    Landmark,
    AlertTriangle
} from 'lucide-react';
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
import { db } from '../services/db';
import { formatRupiah, isToday, getLocalDateStr, getTransactionPaidAmount } from '../services/formatters';
import { calculateSalesAndRevenue } from '../services/revenueEngine';

ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend
);

export default function DashboardPage({ onNavigatePos }) {
    const [omzet, setOmzet] = useState(0);
    const [trxCount, setTrxCount] = useState(0);
    const [cashIn, setCashIn] = useState(0);
    const [cashOut, setCashOut] = useState(0);
    const [lowStockProducts, setLowStockProducts] = useState([]);
    const [topProducts, setTopProducts] = useState([]);
    const [chartData, setChartData] = useState({ labels: [], datasets: [] });

    useEffect(() => {
        const products = db.getProducts();
        const transactions = db.getTransactions();
        const mutations = db.getMutations();

        const validTrxs = transactions.filter(t => !t.voided && t.paymentMethod !== 'PRIBADI');
        const todayTransactions = validTrxs.filter(t => isToday(t.date));

        const todaySales = todayTransactions.reduce((sum, t) => sum + getTransactionPaidAmount(t), 0);
        setOmzet(todaySales);
        setTrxCount(todayTransactions.length);

        const todayMutations = mutations.filter(m => isToday(m.date));
        const manualIn = todayMutations.filter(m => m.type === "in").reduce((sum, m) => sum + m.amount, 0);
        const manualOut = todayMutations.filter(m => m.type === "out").reduce((sum, m) => sum + m.amount, 0);

        setCashIn(manualIn + todaySales);
        setCashOut(manualOut);

        const lowStockList = products
            .filter(p => p.stock <= (p.minStock || 5))
            .sort((a, b) => a.stock - b.stock);
        setLowStockProducts(lowStockList);

        const stats = calculateSalesAndRevenue(products, transactions);
        setTopProducts(stats.top10Sold.slice(0, 5));

        const labels = [];
        const dataValues = [];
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
                    label: 'Omzet Penjualan (Rp)',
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

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: (context) => `Omzet: ${formatRupiah(context.raw)}`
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
                grid: { color: isLightMode ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.05)' }
            },
            x: {
                ticks: {
                    color: isLightMode ? '#64748b' : '#9ca3af'
                },
                grid: { display: false }
            }
        }
    };

    return (
        <div className="dashboard-body-grid">
            <div className="dashboard-col-left">
                <div className="dashboard-grid dash-section-stats">
                    <div className="card stat-card">
                        <div className="stat-info">
                            <span className="stat-label">Omzet Hari Ini</span>
                            <span className="stat-value">{formatRupiah(omzet)}</span>
                        </div>
                        <div className="stat-icon primary">
                            <TrendingUp size={22} />
                        </div>
                    </div>

                    <div className="card stat-card">
                        <div className="stat-info">
                            <span className="stat-label">Transaksi Hari Ini</span>
                            <span className="stat-value">{trxCount} Transaksi</span>
                        </div>
                        <div className="stat-icon tertiary">
                            <ShoppingBag size={22} />
                        </div>
                    </div>

                    <div className="card stat-card">
                        <div className="stat-info" style={{ gap: '2px' }}>
                            <span className="stat-label">ARUS KAS</span>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--color-success)', marginTop: '5px' }}>
                                +{formatRupiah(cashIn)}
                            </div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--color-danger)' }}>
                                -{formatRupiah(cashOut)}
                            </div>
                        </div>
                        <div className="stat-icon success">
                            <Landmark size={22} />
                        </div>
                    </div>

                    <div className="card stat-card">
                        <div className="stat-info">
                            <span className="stat-label">Stok Menipis</span>
                            <span className="stat-value">{lowStockProducts.length} Produk</span>
                        </div>
                        <div className="stat-icon secondary">
                            <AlertTriangle size={22} />
                        </div>
                    </div>
                </div>

                <div className="card card-chart dash-section-chart">
                    <div className="card-title">
                        <span>Tren Penjualan Mingguan</span>
                    </div>
                    <div className="chart-container">
                        {chartData.labels.length > 0 && <Bar data={chartData} options={chartOptions} />}
                    </div>
                </div>

                <div className="card card-table dash-section-lowstock">
                    <div className="card-title">
                        <span>Stok Produk yang Menipis</span>
                        <span className="badge badge-danger">Perhatian</span>
                    </div>
                    <div className="table-responsive">
                        <table>
                            <thead>
                                <tr>
                                    <th>Kode UPC</th>
                                    <th>Nama Produk</th>
                                    <th>Kategori</th>
                                    <th>Stok Sekarang</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lowStockProducts.length === 0 ? (
                                    <tr>
                                        <td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                                            Semua stok produk mencukupi.
                                        </td>
                                    </tr>
                                ) : (
                                    lowStockProducts.map(p => (
                                        <tr key={p.id}>
                                            <td><strong>{p.id}</strong></td>
                                            <td>{p.name}</td>
                                            <td><span className="badge badge-warning">{p.category}</span></td>
                                            <td>
                                                <strong style={{ color: 'var(--color-danger)' }}>
                                                    {p.stock} {p.unit}
                                                </strong>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <div className="dashboard-col-right">
                <div className="card card-table dash-section-top-products">
                    <div className="card-title">
                        <span>Produk Terlaris</span>
                    </div>
                    <div className="table-responsive" style={{ border: 'none' }}>
                        <table style={{ fontSize: '0.82rem' }}>
                            <thead>
                                <tr>
                                    <th>Produk</th>
                                    <th>Jumlah</th>
                                    <th>Pendapatan</th>
                                </tr>
                            </thead>
                            <tbody>
                                {topProducts.length === 0 ? (
                                    <tr>
                                        <td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                                            Belum ada data transaksi.
                                        </td>
                                    </tr>
                                ) : (
                                    topProducts.map((p, idx) => (
                                        <tr key={idx}>
                                            <td><strong>{p.name}</strong></td>
                                            <td><strong style={{ color: 'var(--color-primary)' }}>{p.soldQty !== undefined ? p.soldQty : (p.qty || 0)}</strong> {p.unit || 'pcs'}</td>
                                            <td>{formatRupiah(p.revenue)}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <a
                    href="#pos"
                    className="pos-shortcut-card card-action dash-section-pos-btn"
                    style={{ textDecoration: 'none' }}
                    onClick={(e) => {
                        e.preventDefault();
                        if (onNavigatePos) onNavigatePos();
                    }}
                >
                    <div className="pos-shortcut-icon">
                        <ShoppingBag size={24} />
                    </div>
                    <div style={{ marginTop: '4px' }}>
                        <div style={{ fontWeight: 800, fontSize: '1.25rem', color: 'var(--text-main)', letterSpacing: '0.5px' }}>
                            MULAI TRANSAKSI
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '1px' }}>
                            Buka mesin kasir transaksi
                        </div>
                    </div>
                </a>
            </div>
        </div>
    );
}
