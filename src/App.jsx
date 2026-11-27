import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Toast from './components/Toast';
import ReceiptModal from './components/ReceiptModal';

import DashboardPage from './pages/DashboardPage';
import ActivityPage from './pages/ActivityPage';
import PosPage from './pages/PosPage';
import ProductsPage from './pages/ProductsPage';
import CashflowPage from './pages/CashflowPage';
import ReportsPage from './pages/ReportsPage';
import KasbonPage from './pages/KasbonPage';
import SettingsPage from './pages/SettingsPage';
import CustomerPage from './pages/CustomerPage';
import AdminWaPage from './pages/AdminWaPage';
import LoginPage from './pages/LoginPage';

import { checkStatusSchedule } from './services/scheduler';
import { db } from './services/db';
import './styles/style.css';

export default function App() {
    const [dbReady, setDbReady] = useState(false);
    const [dbError, setDbError] = useState(null);
    
    const [activeTab, setActiveTabState] = useState(() => {
        return localStorage.getItem('wb_active_tab') || 'dashboard';
    });

    const setActiveTab = (tab) => {
        setActiveTabState(tab);
        localStorage.setItem('wb_active_tab', tab);
    };

    const [theme, setTheme] = useState(() => {
        return localStorage.getItem('wb_theme') || 'dark';
    });

    const [mobileActive, setMobileActive] = useState(false);
    const [session, setSession] = useState(null);
    const [toast, setToast] = useState({ show: false, message: '' });
    const [receiptTrx, setReceiptTrx] = useState(null);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('wb_theme', theme);
        window.dispatchEvent(new CustomEvent('theme-changed', { detail: theme }));
    }, [theme]);

    const loadDatabase = async () => {
        setDbError(null);
        setDbReady(false);
        try {
            await db.init();
            const validSession = await db.validateCurrentSession();
            setSession(validSession);
            setDbReady(true);
        } catch (err) {
            console.error('DB init failed:', err);
            setDbError(err.message || 'Gagal memuat database dari API.');
        }
    };

    useEffect(() => {
        let schedulerInterval;

        loadDatabase();

        db.startRealtimeSync(2500);

        const handleSessionInvalidated = (e) => {
            const msg = e.detail || 'Sesi Administrator telah dialihkan ke perangkat lain.';
            showToast(`[KEAMANAN] ${msg}`);
            setSession(null);
        };
        window.addEventListener('session-invalidated', handleSessionInvalidated);

        schedulerInterval = setInterval(() => {
            checkStatusSchedule((newStatus, eventName) => {
                showToast(`[JADWAL] Status warung otomatis berubah menjadi: ${eventName}`);
            });
        }, 30000);

        checkStatusSchedule((newStatus, eventName) => {
            showToast(`[JADWAL] Status warung otomatis berubah menjadi: ${eventName}`);
        });

        return () => {
            if (schedulerInterval) clearInterval(schedulerInterval);
            db.stopRealtimeSync();
            window.removeEventListener('session-invalidated', handleSessionInvalidated);
        };
    }, []);

    const showToast = (message) => {
        setToast({ show: true, message });
        setTimeout(() => {
            setToast({ show: false, message: '' });
        }, 4500);
    };

    const handleLogout = async () => {
        if (session) {
            try {
                await fetch('/api/auth/logout', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ role: session.role, token: session.token })
                });
            } catch (_) {}
        }
        localStorage.removeItem('wb_session');
        setSession(null);
    };

    const handleReceiptShow = (trx) => {
        setReceiptTrx(trx);
        db.syncReceiptModal(trx);
    };

    const handleCloseReceiptModal = () => {
        setReceiptTrx(null);
        db.syncReceiptModal(null);
    };

    const pageTitles = {
        status: 'Aktivitas Warung',
        dashboard: 'Dashboard',
        pos: 'Transaksi (POS)',
        product: 'Stok Produk',
        cashflow: 'Kas & Cashflow',
        report: 'Laporan Analisis',
        kasbon: 'Daftar Pelanggan',
        'admin-wa': 'Export & WhatsApp Bot',
        setting: 'Pengaturan'
    };

    if (dbError) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', flexDirection: 'column', gap: '16px', padding: '24px', textAlign: 'center' }}>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#ef4444' }}>Gagal Terhubung ke Backend Server</div>
                <div style={{ color: '#6b7280', maxWidth: '480px', fontSize: '0.95rem' }}>{dbError}</div>
                <button
                    onClick={loadDatabase}
                    style={{ padding: '10px 20px', borderRadius: '8px', backgroundColor: 'var(--primary, #0d9488)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}
                >
                    Coba Lagi
                </button>
            </div>
        );
    }

    if (!dbReady) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', flexDirection: 'column', gap: '16px' }}>
                <div style={{ fontSize: '1.2rem', fontWeight: 600, animation: 'pulse 1.5s infinite' }}>Memuat sistem...</div>
            </div>
        );
    }

    if (!session) {
        return <LoginPage onLoginSuccess={(user) => setSession(user)} theme={theme} setTheme={setTheme} />;
    }

    const isPelanggan = session?.role === 'pelanggan';

    return (
        <div className="app-container">
            <Sidebar
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                mobileActive={mobileActive}
                setMobileActive={setMobileActive}
                onLogout={handleLogout}
                session={session}
                theme={theme}
                setTheme={setTheme}
            />

            <div className={`main-layout ${activeTab === 'dashboard' || activeTab === 'status' || isPelanggan ? 'dashboard-fit' : ''}`}>
                <Header
                    pageTitle={pageTitles[activeTab] || 'Dashboard'}
                    onToggleMobileSidebar={() => setMobileActive(!mobileActive)}
                    session={session}
                />

                <main className="page-content" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflowY: (activeTab === 'dashboard' || activeTab === 'status' || isPelanggan) ? 'hidden' : 'auto' }}>
                    {isPelanggan ? (
                        <CustomerPage onShowToast={showToast} />
                    ) : (
                        <>
                            {activeTab === 'dashboard' && (
                                <DashboardPage onNavigatePos={() => setActiveTab('pos')} />
                            )}

                            {activeTab === 'status' && (
                                <ActivityPage onShowToast={showToast} />
                            )}

                            {activeTab === 'pos' && (
                                <PosPage onShowReceipt={handleReceiptShow} session={session} onShowToast={showToast} />
                            )}

                            {activeTab === 'product' && (
                                <ProductsPage />
                            )}

                            {activeTab === 'cashflow' && (
                                <CashflowPage session={session} onShowToast={showToast} />
                            )}

                            {activeTab === 'report' && (
                                <ReportsPage />
                            )}

                            {activeTab === 'kasbon' && (
                                <KasbonPage session={session} onShowToast={showToast} />
                            )}

                            {activeTab === 'admin-wa' && (
                                session?.role === 'admin'
                                    ? <AdminWaPage session={session} onShowToast={showToast} />
                                    : <DashboardPage onNavigatePos={() => setActiveTab('pos')} />
                            )}

                            {activeTab === 'setting' && (
                                <SettingsPage onShowToast={showToast} session={session} />
                            )}
                        </>
                    )}
                </main>
            </div>

            <Toast toast={toast} />

            <ReceiptModal
                trx={receiptTrx}
                onClose={handleCloseReceiptModal}
                onGoDashboard={() => {
                    handleCloseReceiptModal();
                    setActiveTab('dashboard');
                }}
            />
        </div>
    );
}

