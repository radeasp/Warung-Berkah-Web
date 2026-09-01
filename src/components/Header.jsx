import React, { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';
import { db } from '../services/db';

export default function Header({ pageTitle, onToggleMobileSidebar, session }) {
    const [dateStr, setDateStr] = useState('--');
    const [timeStr, setTimeStr] = useState('00:00:00');
    const [shopName, setShopName] = useState('WARUNG BERKAH');
    const [storeStatus, setStoreStatus] = useState('open');

    const isPelanggan = session?.role === 'pelanggan';

    useEffect(() => {
        const settings = db.getSettings();
        if (settings && settings.shopName) {
            setShopName(settings.shopName.toUpperCase());
        }
        setStoreStatus(db.getStatus() || 'open');

        const updateClock = () => {
            const now = new Date();
            const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
            const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
            
            setDateStr(`${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`);
            setTimeStr(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`);
            
            setStoreStatus(db.getStatus() || 'open');
        };

        updateClock();
        const timer = setInterval(updateClock, 1000);
        return () => clearInterval(timer);
    }, []);

    const getStatusInfo = (status) => {
        switch (status) {
            case 'open':
                return { label: 'BUKA', bg: '#10b981' };
            case 'break':
                return { label: 'ISTIRAHAT', bg: '#f59e0b' };
            case 'closed':
                return { label: 'TUTUP', bg: '#ef4444' };
            default:
                return { label: 'BUKA', bg: '#10b981' };
        }
    };

    const statusInfo = getStatusInfo(storeStatus);

    return (
        <header className="app-header">
            <div className="header-left">
                <button className="sidebar-toggle-btn" onClick={onToggleMobileSidebar} title="Buka Menu / Profil">
                    <Menu size={20} />
                </button>
                {!isPelanggan && (
                    <h2 className="page-title">{pageTitle}</h2>
                )}
            </div>

            <h1 className="header-brand-title">{shopName}</h1>

            <div className="header-right" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div className="clock-widget">
                    <span className="clock-date">{dateStr}</span>
                    <span className="clock-time">{timeStr}</span>
                </div>

                <div 
                    style={{ 
                        padding: '6px 14px', 
                        borderRadius: 'var(--radius-sm)', 
                        fontSize: '0.75rem', 
                        fontWeight: 800, 
                        letterSpacing: '0.5px',
                        backgroundColor: statusInfo.bg, 
                        color: '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        userSelect: 'none',
                        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.2)'
                    }}
                    title={`Status Warung Saat Ini: ${statusInfo.label}`}
                >
                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#ffffff', display: 'inline-block' }}></span>
                    <span>{statusInfo.label}</span>
                </div>
            </div>
        </header>
    );
}
