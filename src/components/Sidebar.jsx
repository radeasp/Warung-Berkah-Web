import React, { useState, useEffect } from 'react';
import {
    Store,
    LayoutDashboard,
    ShoppingCart,
    Package,
    Wallet,
    BarChart3,
    Users,
    Settings,
    User,
    LogOut,
    X,
    Edit3,
    Check,
    ShoppingBag,
    Sun,
    Moon,
    MessageSquare
} from 'lucide-react';
import { db } from '../services/db';

export default function Sidebar({ activeTab, setActiveTab, mobileActive, setMobileActive, onLogout, session, onUsernameUpdated, theme = 'dark', setTheme }) {
    const [isEditingName, setIsEditingName] = useState(false);
    const [editNameVal, setEditNameVal] = useState('');
    const [profiles, setProfiles] = useState({});

    useEffect(() => {
        setProfiles(db.getUserProfiles() || {});
        const handleDbUpdated = () => {
            setProfiles(db.getUserProfiles() || {});
        };
        window.addEventListener('db-updated', handleDbUpdated);
        return () => window.removeEventListener('db-updated', handleDbUpdated);
    }, []);

    const isPelanggan = session?.role === 'pelanggan';

    const navItems = [
        { id: 'status', label: 'Aktivitas Warung', icon: Store },
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'pos', label: 'Transaksi (POS)', icon: ShoppingCart },
        { id: 'product', label: 'Stok Produk', icon: Package },
        { id: 'cashflow', label: 'Arus Kas', icon: Wallet },
        { id: 'report', label: 'Laporan', icon: BarChart3 },
        { id: 'kasbon', label: 'Daftar Pelanggan', icon: Users },
        ...(session?.role === 'admin' ? [{ id: 'admin-wa', label: 'Export Data', icon: MessageSquare }] : []),
        { id: 'setting', label: 'Pengaturan', icon: Settings }
    ];

    const currentLiveName = (profiles && session?.role && profiles[session.role]) || session?.name;

    const getRoleBadge = (role) => {
        switch (role) {
            case 'admin':
                return { label: 'Administrator', color: '#8b5cf6', defaultName: 'Administrator Sistem' };
            case 'pemilik':
                return { label: 'Pemilik', color: '#10b981', defaultName: 'Pemilik Warung' };
            case 'kasir':
                return { label: 'Kasir', color: '#3b82f6', defaultName: 'Kasir Warung' };
            case 'pelanggan':
                return { label: 'Pelanggan', color: '#06b6d4', defaultName: 'Pelanggan' };
            default:
                return { label: 'Pengguna', color: '#0d9488', defaultName: 'Pengguna' };
        }
    };

    const roleInfo = getRoleBadge(session?.role);
    const displayName = currentLiveName || roleInfo.defaultName;

    const handleStartEdit = () => {
        setEditNameVal(displayName);
        setIsEditingName(true);
    };

    const handleSaveName = async () => {
        if (!editNameVal.trim()) return;
        try {
            await db.updateUserProfile(session?.role, editNameVal.trim());
            const curSession = JSON.parse(localStorage.getItem('wb_session') || '{}');
            curSession.name = editNameVal.trim();
            localStorage.setItem('wb_session', JSON.stringify(curSession));
            setIsEditingName(false);
            if (onUsernameUpdated) onUsernameUpdated(editNameVal.trim());
        } catch (err) {
            console.error('Failed to update username:', err);
        }
    };

    return (
        <>
            <div
                className={`sidebar-backdrop ${mobileActive ? 'active' : ''}`}
                onClick={() => setMobileActive && setMobileActive(false)}
            />

            <aside className={`app-sidebar ${mobileActive ? 'active' : ''}`}>
                <div className="sidebar-brand">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Store className="brand-icon" />
                        <span className="brand-text">Berkah POS</span>
                    </div>
                    <button
                        type="button"
                        className="sidebar-close-btn"
                        onClick={() => setMobileActive && setMobileActive(false)}
                        title="Tutup Menu"
                    >
                        <X size={18} />
                    </button>
                </div>

                {!isPelanggan ? (
                    <nav className="sidebar-nav">
                        {navItems.map(item => {
                            const IconComponent = item.icon;
                            const isActive = activeTab === item.id;
                            return (
                                <a
                                    key={item.id}
                                    href={`#${item.id}`}
                                    className={`nav-link ${isActive ? 'active' : ''}`}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        setActiveTab(item.id);
                                        if (setMobileActive) setMobileActive(false);
                                    }}
                                >
                                    <IconComponent size={18} />
                                    <span>{item.label}</span>
                                </a>
                            );
                        })}
                    </nav>
                ) : (
                    <div style={{ flex: 1 }} />
                )}

                <div className="sidebar-footer">
                    {/* Theme Switcher Toggle (Light / Dark) */}
                    <div className="theme-switch-wrapper">
                        <button
                            type="button"
                            className={`theme-switch-btn ${theme === 'dark' ? 'active' : ''}`}
                            onClick={() => setTheme && setTheme('dark')}
                            title="Gunakan Tema Gelap"
                        >
                            <Moon size={13} />
                            <span>Gelap</span>
                        </button>
                        <button
                            type="button"
                            className={`theme-switch-btn ${theme === 'light' ? 'active' : ''}`}
                            onClick={() => setTheme && setTheme('light')}
                            title="Gunakan Tema Terang"
                        >
                            <Sun size={13} />
                            <span>Terang</span>
                        </button>
                    </div>

                    <div className="user-profile" style={{ position: 'relative' }}>
                        <div style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            backgroundColor: `${roleInfo.color}25`,
                            color: roleInfo.color,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                        }}>
                            <User size={16} />
                        </div>

                        {isEditingName ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flex: 1 }}>
                                <input
                                    type="text"
                                    value={editNameVal}
                                    onChange={(e) => setEditNameVal(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveName();
                                        if (e.key === 'Escape') setIsEditingName(false);
                                    }}
                                    autoFocus
                                    style={{
                                        fontSize: '0.78rem',
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        border: '1px solid var(--color-primary)',
                                        background: 'var(--bg-card)',
                                        color: 'var(--text-main)',
                                        width: '100%'
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={handleSaveName}
                                    title="Simpan Nama"
                                    style={{ background: 'none', border: 'none', color: '#10b981', cursor: 'pointer', padding: '2px' }}
                                >
                                    <Check size={15} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsEditingName(false)}
                                    title="Batal"
                                    style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                                >
                                    <X size={15} />
                                </button>
                            </div>
                        ) : (
                            <div className="user-info" style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <span className="user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={displayName}>
                                        {displayName}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleStartEdit}
                                        title="Ubah Nama Pengguna"
                                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0 2px', display: 'flex', alignItems: 'center' }}
                                    >
                                        <Edit3 size={12} />
                                    </button>
                                </div>
                                <span className="user-role" style={{ color: roleInfo.color, fontWeight: 700 }}>
                                    {roleInfo.label}
                                </span>
                            </div>
                        )}
                    </div>
                    <button className="logout-btn" onClick={onLogout} title="Keluar dari Akun">
                        <LogOut size={16} />
                        <span>Keluar</span>
                    </button>
                </div>
            </aside>
        </>
    );
}

