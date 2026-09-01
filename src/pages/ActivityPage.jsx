import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { db } from '../services/db';
import { playAlarmBeep } from '../services/scheduler';

export default function ActivityPage({ onShowToast }) {
    const [currentStatus, setCurrentStatus] = useState('open');
    const [dateStr, setDateStr] = useState('--');
    const [timeStr, setTimeStr] = useState('00:00:00');

    const [schedEnabled, setSchedEnabled] = useState(false);
    const [alarmEnabled, setAlarmEnabled] = useState(false);
    const [daySchedules, setDaySchedules] = useState({});

    const defaultDays = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

    useEffect(() => {
        setCurrentStatus(db.getStatus());

        const isSched = db.getSchedEnabled();
        const isAlarm = db.getAlarmEnabled();
        setSchedEnabled(isSched);
        setAlarmEnabled(isAlarm);

        let savedDaySchedules = db.getDaySchedules();
        if (Object.keys(savedDaySchedules).length === 0) {
            savedDaySchedules = {};
            defaultDays.forEach(d => {
                savedDaySchedules[d] = {
                    enabled: false,
                    openTime: "",
                    closedTime: "",
                    breaks: []
                };
            });
            db.setDaySchedules(savedDaySchedules);
        }
        setDaySchedules(savedDaySchedules);

        const updateClock = () => {
            const now = new Date();
            const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
            const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

            setDateStr(`${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`);
            setTimeStr(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`);
        };

        updateClock();
        const timer = setInterval(updateClock, 1000);
        return () => clearInterval(timer);
    }, []);

    const handleSetStatus = (status) => {
        db.saveStatus(status);
        setCurrentStatus(status);

        const labelMap = { open: "BUKA", break: "ISTIRAHAT", closed: "TUTUP" };
        const statusName = labelMap[status] || status.toUpperCase();

        if (onShowToast) {
            onShowToast(`Status warung diubah menjadi: ${statusName}`);
        }

        if (db.getAlarmEnabled()) {
            playAlarmBeep();
        }
    };

    const handleToggleSched = (e) => {
        const checked = e.target.checked;
        setSchedEnabled(checked);
        db.setSchedEnabled(checked);
    };

    const handleToggleAlarm = (e) => {
        const checked = e.target.checked;
        setAlarmEnabled(checked);
        db.setAlarmEnabled(checked);
    };

    const handleDayActive = (day, checked) => {
        const updated = {
            ...daySchedules,
            [day]: { ...daySchedules[day], enabled: checked }
        };
        setDaySchedules(updated);
        db.setDaySchedules(updated);
    };

    const handleUpdateOpenTime = (day, value) => {
        const updated = {
            ...daySchedules,
            [day]: { ...daySchedules[day], openTime: value }
        };
        setDaySchedules(updated);
        db.setDaySchedules(updated);
    };

    const handleUpdateClosedTime = (day, value) => {
        const updated = {
            ...daySchedules,
            [day]: { ...daySchedules[day], closedTime: value }
        };
        setDaySchedules(updated);
        db.setDaySchedules(updated);
    };

    const handleAddBreak = (day) => {
        const startInput = document.getElementById(`break-start-${day}`);
        const endInput = document.getElementById(`break-end-${day}`);
        if (!startInput || !endInput) return;

        const start = startInput.value;
        const end = endInput.value;

        if (!start || !end) {
            alert("Masukkan jam mulai dan jam selesai istirahat!");
            return;
        }

        if (start >= end) {
            alert("Jam selesai harus setelah jam mulai istirahat!");
            return;
        }

        const currentBreaks = daySchedules[day]?.breaks || [];
        if (currentBreaks.some(b => b.start === start && b.end === end)) {
            alert("Jadwal istirahat ini sudah ditambahkan!");
            return;
        }

        const updatedBreaks = [...currentBreaks, { start, end }];
        const updated = {
            ...daySchedules,
            [day]: { ...daySchedules[day], breaks: updatedBreaks }
        };

        setDaySchedules(updated);
        db.setDaySchedules(updated);

        startInput.value = "";
        endInput.value = "";
    };

    const handleDeleteBreak = (day, idx) => {
        const currentBreaks = daySchedules[day]?.breaks || [];
        const updatedBreaks = currentBreaks.filter((_, i) => i !== idx);
        const updated = {
            ...daySchedules,
            [day]: { ...daySchedules[day], breaks: updatedBreaks }
        };
        setDaySchedules(updated);
        db.setDaySchedules(updated);
    };

    return (
        <div className="activity-page-container">
            <div className="activity-left-col">
                <div className="large-clock-card">
                    <span className="large-clock-date">{dateStr}</span>
                    <span className="large-clock-time">{timeStr}</span>
                </div>

                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', justifyContent: 'center', padding: '24px', flexShrink: 0 }}>
                    <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-main)', marginBottom: '8px' }}>
                        Status Warung:
                    </div>
                    <div className="status-options" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', width: '100%' }}>
                        <button
                            id="status-open"
                            className={`status-btn open ${currentStatus === 'open' ? 'active' : ''}`}
                            onClick={() => handleSetStatus('open')}
                            style={{
                                padding: '14px 0',
                                fontSize: '0.95rem',
                                borderRadius: 'var(--radius-md)',
                                backgroundColor: currentStatus === 'open' ? '#10b981' : 'rgba(255, 255, 255, 0.04)',
                                borderColor: currentStatus === 'open' ? '#10b981' : 'var(--border-color)',
                                color: currentStatus === 'open' ? '#ffffff' : 'var(--text-muted)',
                                fontWeight: 700
                            }}
                        >
                            Buka
                        </button>
                        <button
                            id="status-break"
                            className={`status-btn break ${currentStatus === 'break' ? 'active' : ''}`}
                            onClick={() => handleSetStatus('break')}
                            style={{
                                padding: '14px 0',
                                fontSize: '0.95rem',
                                borderRadius: 'var(--radius-md)',
                                backgroundColor: currentStatus === 'break' ? '#f59e0b' : 'rgba(255, 255, 255, 0.04)',
                                borderColor: currentStatus === 'break' ? '#f59e0b' : 'var(--border-color)',
                                color: currentStatus === 'break' ? '#ffffff' : 'var(--text-muted)',
                                fontWeight: 700
                            }}
                        >
                            Istirahat
                        </button>
                        <button
                            id="status-closed"
                            className={`status-btn closed ${currentStatus === 'closed' ? 'active' : ''}`}
                            onClick={() => handleSetStatus('closed')}
                            style={{
                                padding: '14px 0',
                                fontSize: '0.95rem',
                                borderRadius: 'var(--radius-md)',
                                backgroundColor: currentStatus === 'closed' ? '#ef4444' : 'rgba(255, 255, 255, 0.04)',
                                borderColor: currentStatus === 'closed' ? '#ef4444' : 'var(--border-color)',
                                color: currentStatus === 'closed' ? '#ffffff' : 'var(--text-muted)',
                                fontWeight: 700
                            }}
                        >
                            Tutup
                        </button>
                    </div>
                </div>
            </div>

            <div className="activity-right-col">
                <div className="card" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '10px', flexShrink: 0 }}>
                    <div className="switch-container">
                        <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>Ubah Status Otomatis</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Aktifkan perubahan aktivitas warung terjadwal</div>
                        </div>
                        <label className="switch">
                            <input type="checkbox" checked={schedEnabled} onChange={handleToggleSched} />
                            <span className="slider"></span>
                        </label>
                    </div>
                    <div style={{ borderBottom: '1px solid var(--border-color)', margin: '2px 0' }}></div>
                    <div className="switch-container">
                        <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '0.95rem' }}>Pengingat / Alarm Bunyi</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Mainkan suara saat status berubah</div>
                        </div>
                        <label className="switch">
                            <input type="checkbox" checked={alarmEnabled} onChange={handleToggleAlarm} />
                            <span className="slider"></span>
                        </label>
                    </div>
                </div>

                <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', padding: '16px' }}>
                    <div className="card-title" style={{ marginBottom: '10px', flexShrink: 0 }}>
                        <span>Penjadwalan</span>
                    </div>

                    <div className="table-responsive" style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
                        <table style={{ fontSize: '0.8rem', borderCollapse: 'collapse', width: '100%' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                                    <th style={{ width: '45px', textAlign: 'center', padding: '8px 4px' }}>Aktif</th>
                                    <th style={{ width: '70px', textAlign: 'center', padding: '8px 4px' }}>Hari</th>
                                    <th style={{ width: '100px', textAlign: 'center', padding: '8px 4px' }}>Jam Buka</th>
                                    <th style={{ textAlign: 'center', padding: '8px 4px' }}>Jam Istirahat</th>
                                    <th style={{ width: '100px', textAlign: 'center', padding: '8px 4px' }}>Jam Tutup</th>
                                </tr>
                            </thead>
                            <tbody>
                                {defaultDays.map(day => {
                                    const sch = daySchedules[day] || { enabled: false, openTime: "", closedTime: "", breaks: [] };
                                    return (
                                        <tr key={day} style={{ borderBottom: '1px solid var(--border-color)', height: '62px' }}>
                                            <td style={{ textAlign: 'center', verticalAlign: 'middle', padding: '6px 4px' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={sch.enabled}
                                                    onChange={(e) => handleDayActive(day, e.target.checked)}
                                                    style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                                                />
                                            </td>
                                            <td style={{ fontWeight: 700, verticalAlign: 'middle', textAlign: 'center', padding: '6px 4px', color: 'var(--text-main)' }}>
                                                {day}
                                            </td>
                                            <td style={{ verticalAlign: 'middle', textAlign: 'center', padding: '6px 4px' }}>
                                                <input
                                                    type="time"
                                                    step="60"
                                                    className="form-control"
                                                    value={sch.openTime || ''}
                                                    onChange={(e) => handleUpdateOpenTime(day, e.target.value)}
                                                    style={{ padding: '4px', fontSize: '0.75rem', width: '85px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'var(--text-main)', borderRadius: '4px', textAlign: 'center' }}
                                                />
                                            </td>
                                            <td style={{ verticalAlign: 'middle', textAlign: 'center', padding: '6px 4px' }}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'center' }}>
                                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px', justifyContent: 'center' }}>
                                                        {sch.breaks && sch.breaks.length > 0 ? (
                                                            sch.breaks.map((b, idx) => (
                                                                <span key={idx} className="badge badge-warning" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 6px', fontSize: '0.72rem', borderRadius: '4px', margin: '2px', color: 'var(--color-warning)', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                                                                    {b.start} - {b.end}
                                                                    <X
                                                                        size={10}
                                                                        onClick={() => handleDeleteBreak(day, idx)}
                                                                        style={{ cursor: 'pointer', color: 'var(--color-warning)' }}
                                                                    />
                                                                </span>
                                                            ))
                                                        ) : (
                                                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Tidak ada istirahat</span>
                                                        )}
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center', justifyContent: 'center', marginTop: '2px' }}>
                                                        <input type="time" step="60" id={`break-start-${day}`} className="form-control" style={{ padding: '2px 4px', fontSize: '0.7rem', width: '62px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'var(--text-main)', borderRadius: '4px', textAlign: 'center' }} />
                                                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>-</span>
                                                        <input type="time" step="60" id={`break-end-${day}`} className="form-control" style={{ padding: '2px 4px', fontSize: '0.7rem', width: '62px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'var(--text-main)', borderRadius: '4px', textAlign: 'center' }} />
                                                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAddBreak(day)} style={{ padding: '2px 6px', fontSize: '0.75rem', borderRadius: '4px' }}>+</button>
                                                    </div>
                                                </div>
                                            </td>
                                            <td style={{ verticalAlign: 'middle', textAlign: 'center', padding: '6px 4px' }}>
                                                <input
                                                    type="time"
                                                    step="60"
                                                    className="form-control"
                                                    value={sch.closedTime || ''}
                                                    onChange={(e) => handleUpdateClosedTime(day, e.target.value)}
                                                    style={{ padding: '4px', fontSize: '0.75rem', width: '85px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', color: 'var(--text-main)', borderRadius: '4px', textAlign: 'center' }}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}
