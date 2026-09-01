import React from 'react';

export default function Toast({ toast }) {
    if (!toast || !toast.show) return null;

    return (
        <div 
            className="toast-banner"
            style={{
                position: 'fixed',
                bottom: '20px',
                right: '20px',
                backgroundColor: 'var(--bg-card)',
                borderLeft: '5px solid var(--color-primary)',
                boxShadow: 'var(--shadow-lg)',
                padding: '16px 24px',
                borderRadius: 'var(--radius-md)',
                zIndex: 9999,
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                opacity: 1,
                transform: 'translateY(0)',
                transition: 'all 0.3s ease'
            }}
        >
            <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                {toast.message}
            </div>
        </div>
    );
}
