import React, { useState } from 'react';
import { Store, Lock, Users, ShoppingBag, ShieldCheck, ArrowLeft, KeyRound, AlertCircle, Sun, Moon } from 'lucide-react';
import loginBackdrop from '../assets/login_backdrop.jpg';

export default function LoginPage({ onLoginSuccess, theme, setTheme }) {
    const currentTheme = theme || (typeof localStorage !== 'undefined' ? localStorage.getItem('wb_theme') : 'dark') || 'dark';
    const isLight = currentTheme === 'light';

    const handleToggleTheme = (newTheme) => {
        if (setTheme) {
            setTheme(newTheme);
        } else {
            localStorage.setItem('wb_theme', newTheme);
            document.documentElement.setAttribute('data-theme', newTheme);
            window.dispatchEvent(new CustomEvent('theme-changed', { detail: newTheme }));
        }
    };
    const [selectedRole, setSelectedRole] = useState(null);
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const roles = [
        {
            id: 'pelanggan',
            title: 'Pelanggan',
            subtitle: 'Tampilan Keranjang Belanja',
            icon: Users,
            color: '#06b6d4',
            bgLight: 'rgba(6, 182, 212, 0.12)',
            isPlaceholder: false,
        },
        {
            id: 'kasir',
            title: 'Kasir',
            subtitle: 'Operasional Kasir & Transaksi POS',
            icon: ShoppingBag,
            color: '#3b82f6',
            bgLight: 'rgba(59, 130, 246, 0.12)',
            isPlaceholder: false
        },
        {
            id: 'pemilik',
            title: 'Pemilik',
            subtitle: 'Manajemen Toko & Laporan Keuangan',
            icon: Store,
            color: '#10b981',
            bgLight: 'rgba(16, 185, 129, 0.12)',
            isPlaceholder: false
        },
        {
            id: 'admin',
            title: 'Administrator',
            subtitle: 'Konfigurasi Sistem',
            icon: ShieldCheck,
            color: '#8b5cf6',
            bgLight: 'rgba(139, 92, 246, 0.12)',
            isPlaceholder: false
        }
    ];

    const handleDirectLogin = async (roleId) => {
        setLoading(true);
        setError('');
        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ role: roleId, pin: '' })
            });
            const data = await res.json();
            setLoading(false);
            if (!res.ok || !data.success) {
                setError(data.error || 'Gagal masuk sebagai Pelanggan.');
                return;
            }
            localStorage.setItem('wb_session', JSON.stringify(data.user));
            if (onLoginSuccess) {
                onLoginSuccess(data.user);
            }
        } catch (err) {
            setLoading(false);
            setError('Gagal menghubungi server.');
        }
    };

    const handleSelectRole = (role) => {
        if (role.id === 'pelanggan') {
            handleDirectLogin('pelanggan');
            return;
        }
        setSelectedRole(role);
        setPin('');
        setError('');
    };

    const handleBack = () => {
        setSelectedRole(null);
        setPin('');
        setError('');
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        if (!selectedRole) return;
        if (!pin.trim()) {
            setError('Silakan masukkan PIN Anda.');
            return;
        }

        setLoading(true);
        setError('');

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    role: selectedRole.id,
                    pin: pin.trim()
                })
            });

            const data = await res.json();
            setLoading(false);

            if (!res.ok || !data.success) {
                setError(data.error || 'PIN tidak sesuai! Silakan coba lagi.');
                return;
            }

            localStorage.setItem('wb_session', JSON.stringify(data.user));
            if (onLoginSuccess) {
                onLoginSuccess(data.user);
            }
        } catch (err) {
            setLoading(false);
            console.error('Login error:', err);
            setError('Gagal menghubungi server. Pastikan server backend sedang aktif.');
        }
    };

    return (
        <div style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            minHeight: '100vh',
            width: '100%',
            position: 'relative',
            background: isLight
                ? `#f1f5f9 url(${loginBackdrop}) center/cover no-repeat fixed`
                : `#0b1120 url(${loginBackdrop}) center/cover no-repeat fixed`,
            padding: '20px'
        }}>
            <div style={{
                position: 'absolute',
                inset: 0,
                background: isLight
                    ? 'linear-gradient(135deg, rgba(241, 245, 249, 0.88) 0%, rgba(226, 232, 240, 0.94) 100%)'
                    : 'linear-gradient(135deg, rgba(11, 17, 32, 0.88) 0%, rgba(9, 13, 22, 0.94) 100%)',
                backdropFilter: 'blur(10px)',
                zIndex: 1
            }} />

            <div className="card login-glass-card" style={{
                width: '100%',
                maxWidth: selectedRole ? '420px' : '620px',
                padding: '32px 28px',
                textAlign: 'center',
                zIndex: 2,
                position: 'relative',
                background: isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(20px)',
                border: isLight ? '1px solid rgba(0, 0, 0, 0.1)' : '1px solid rgba(255, 255, 255, 0.1)',
                boxShadow: isLight ? '0 20px 45px -10px rgba(0, 0, 0, 0.15)' : '0 25px 60px -15px rgba(0, 0, 0, 0.75)',
                borderRadius: '16px',
                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
            }}>
                {/* Theme Switcher Toggle in Top-Left Corner */}
                <div style={{ position: 'absolute', top: '16px', left: '16px', zIndex: 10 }}>
                    <div className="theme-switch-wrapper" style={{ padding: '2px', width: 'auto', background: isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.06)' }}>
                        <button
                            type="button"
                            className={`theme-switch-btn ${currentTheme === 'dark' ? 'active' : ''}`}
                            onClick={() => handleToggleTheme('dark')}
                            title="Gunakan Tema Gelap"
                            style={{ padding: '4px 8px', fontSize: '0.72rem', gap: '4px' }}
                        >
                            <Moon size={12} />
                            <span>Gelap</span>
                        </button>
                        <button
                            type="button"
                            className={`theme-switch-btn ${currentTheme === 'light' ? 'active' : ''}`}
                            onClick={() => handleToggleTheme('light')}
                            title="Gunakan Tema Terang"
                            style={{ padding: '4px 8px', fontSize: '0.72rem', gap: '4px' }}
                        >
                            <Sun size={12} />
                            <span>Terang</span>
                        </button>
                    </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '22px' }}>
                    <div style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '14px',
                        background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.3) 0%, rgba(16, 185, 129, 0.2) 100%)',
                        border: '1px solid rgba(13, 148, 136, 0.5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: '12px',
                        boxShadow: '0 8px 24px rgba(13, 148, 136, 0.25)'
                    }}>
                        <Store size={28} style={{ color: 'var(--color-primary, #0d9488)' }} />
                    </div>
                    <h2 style={{ fontSize: '1.45rem', fontWeight: 800, letterSpacing: '0.5px', color: isLight ? '#0f172a' : '#ffffff', margin: 0 }}>
                        WARUNG BERKAH
                    </h2>
                    <p style={{ fontSize: '0.8rem', color: isLight ? '#64748b' : 'var(--text-muted, #94a3b8)', marginTop: '4px', marginBottom: 0 }}>
                        Sistem Kasir & Manajemen Warung Kelontong
                    </p>
                </div>

                {!selectedRole ? (
                    <div>
                        <div style={{
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            color: isLight ? '#0f172a' : 'var(--text-main, #f8fafc)',
                            marginBottom: '16px',
                            textAlign: 'left'
                        }}>
                            Pilih Akun Akses:
                        </div>

                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                            gap: '12px'
                        }}>
                            {roles.map((role) => {
                                const IconComponent = role.icon;
                                return (
                                    <div
                                        key={role.id}
                                        onClick={() => handleSelectRole(role)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '14px',
                                            padding: '14px 16px',
                                            borderRadius: '12px',
                                            background: isLight ? '#ffffff' : 'rgba(255, 255, 255, 0.04)',
                                            border: isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
                                            boxShadow: isLight ? '0 2px 6px rgba(0, 0, 0, 0.04)' : 'none',
                                            cursor: role.isPlaceholder ? 'not-allowed' : 'pointer',
                                            opacity: role.isPlaceholder ? 0.65 : 1,
                                            textAlign: 'left',
                                            transition: 'all 0.2s ease',
                                            position: 'relative',
                                            overflow: 'hidden'
                                        }}
                                        className="role-tile-btn"
                                    >
                                        <div style={{
                                            width: '42px',
                                            height: '42px',
                                            borderRadius: '10px',
                                            backgroundColor: role.bgLight,
                                            color: role.color,
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            flexShrink: 0
                                        }}>
                                            <IconComponent size={22} />
                                        </div>

                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <span style={{ fontWeight: 700, fontSize: '0.95rem', color: isLight ? '#0f172a' : '#ffffff' }}>
                                                    {role.title}
                                                </span>
                                                {role.badge && (
                                                    <span style={{
                                                        fontSize: '0.65rem',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px',
                                                        backgroundColor: 'rgba(6, 182, 212, 0.2)',
                                                        color: '#38bdf8',
                                                        fontWeight: 600
                                                    }}>
                                                        {role.badge}
                                                    </span>
                                                )}
                                            </div>
                                            <div style={{ fontSize: '0.72rem', color: isLight ? '#64748b' : 'var(--text-muted, #94a3b8)', marginTop: '2px', lineHeight: 1.3 }}>
                                                {role.subtitle}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div style={{ marginTop: '20px', fontSize: '0.72rem', color: isLight ? '#94a3b8' : 'var(--text-muted, #64748b)' }}>
                            Versi 2.0<br /><br />Idea by Radea S. P<br />Executed by Gemini AI Agent
                        </div>
                    </div>
                ) : (
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                            <button
                                type="button"
                                onClick={handleBack}
                                className="btn btn-sm"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    padding: '6px 14px',
                                    borderRadius: '8px',
                                    backgroundColor: isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.08)',
                                    color: isLight ? '#0f172a' : '#ffffff',
                                    border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.2)',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease'
                                }}
                            >
                                <ArrowLeft size={14} style={{ color: isLight ? '#0f172a' : '#ffffff' }} />
                                <span style={{ color: isLight ? '#0f172a' : '#ffffff' }}>Ganti Akun</span>
                            </button>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    color: selectedRole.color,
                                    backgroundColor: selectedRole.bgLight,
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: `1px solid ${selectedRole.color}40`
                                }}>
                                    <selectedRole.icon size={13} /> {selectedRole.title}
                                </span>
                            </div>
                        </div>

                        <div style={{ marginBottom: '16px', textAlign: 'left' }}>
                            <div style={{ fontSize: '0.85rem', fontWeight: 600, color: isLight ? '#0f172a' : '#f8fafc' }}>
                                Masukkan PIN Akses
                            </div>
                            <div style={{ fontSize: '0.72rem', color: isLight ? '#64748b' : 'var(--text-muted, #94a3b8)', marginTop: '2px' }}>
                                Masukkan 6 digit PIN untuk membuka akun {selectedRole.title}.
                            </div>
                        </div>

                        {error && (
                            <div style={{
                                background: 'rgba(239, 68, 68, 0.15)',
                                border: '1px solid var(--color-danger, #ef4444)',
                                color: 'var(--color-danger, #ef4444)',
                                padding: '10px 14px',
                                borderRadius: '8px',
                                fontSize: '0.8rem',
                                marginBottom: '16px',
                                textAlign: 'center',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px'
                            }}>
                                <AlertCircle size={15} /> {error}
                            </div>
                        )}

                        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            <div className="form-group">
                                <div style={{ position: 'relative' }}>
                                    <input
                                        type="password"
                                        className="form-control"
                                        placeholder="••••••"
                                        value={pin}
                                        onChange={(e) => setPin(e.target.value)}
                                        maxLength={10}
                                        style={{
                                            textAlign: 'center',
                                            fontSize: '1.4rem',
                                            letterSpacing: '8px',
                                            height: '48px',
                                            borderRadius: '10px',
                                            backgroundColor: isLight ? '#f8fafc' : 'rgba(0, 0, 0, 0.3)',
                                            borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.15)',
                                            color: isLight ? '#0f172a' : '#ffffff'
                                        }}
                                        autoFocus
                                    />
                                    <div style={{
                                        position: 'absolute',
                                        left: '14px',
                                        top: '50%',
                                        transform: 'translateY(-50%)',
                                        color: isLight ? '#64748b' : 'var(--text-muted, #64748b)'
                                    }}>
                                        <KeyRound size={18} />
                                    </div>
                                </div>
                            </div>

                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={loading}
                                style={{
                                    padding: '12px',
                                    fontSize: '0.95rem',
                                    fontWeight: 700,
                                    borderRadius: '10px',
                                    backgroundColor: selectedRole.color,
                                    borderColor: selectedRole.color,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '8px'
                                }}
                            >
                                <Lock size={16} /> {loading ? 'Memverifikasi...' : `Masuk sebagai ${selectedRole.title}`}
                            </button>
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
}
