import { db } from './db.js';

export function playAlarmBeep() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        setTimeout(() => {
            osc.stop();
            ctx.close();
        }, 400);
    } catch(e) {
        console.log("Audio not supported or user interaction required:", e);
    }
}

export function checkStatusSchedule(onStatusChange) {
    const schedEnabled = db.getSchedEnabled();
    const alarmEnabled = db.getAlarmEnabled();
    
    if (schedEnabled) {
        const now = new Date();
        const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
        const currentDayName = dayNames[now.getDay()];
        const currentTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        
        const daySchedules = db.getDaySchedules();
        const sch = daySchedules[currentDayName];
        
        if (sch && sch.enabled) {
            let targetStatus = null;
            let eventName = "";
            
            if (sch.openTime === currentTimeStr) {
                targetStatus = "open";
                eventName = "BUKA";
            } else if (sch.closedTime === currentTimeStr) {
                targetStatus = "closed";
                eventName = "TUTUP";
            } else if (sch.breaks && sch.breaks.length > 0) {
                const matchStart = sch.breaks.find(b => b.start === currentTimeStr);
                if (matchStart) {
                    targetStatus = "break";
                    eventName = "ISTIRAHAT";
                } else {
                    const matchEnd = sch.breaks.find(b => b.end === currentTimeStr);
                    if (matchEnd) {
                        targetStatus = "open";
                        eventName = "BUKA";
                    }
                }
            }
            
            if (targetStatus) {
                const lastTrig = localStorage.getItem("wb_last_trig");
                const trigKey = `${currentDayName}-${currentTimeStr}-${targetStatus}`;
                
                if (lastTrig !== trigKey) {
                    localStorage.setItem("wb_last_trig", trigKey);
                    db.saveStatus(targetStatus);
                    
                    if (alarmEnabled) {
                        playAlarmBeep();
                    }
                    
                    if (onStatusChange) {
                        onStatusChange(targetStatus, eventName);
                    }
                }
            }
        }
    }
}
