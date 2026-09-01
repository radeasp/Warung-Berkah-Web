import { db } from './db.js';

export function formatRupiah(amount) {
    if (amount === undefined || amount === null || isNaN(amount)) return "Rp 0";
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(amount);
}

export function formatDateString(dateInput) {
    if (!dateInput) return "--";
    const date = new Date(dateInput);
    const options = { 
        weekday: 'short', 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    };
    return date.toLocaleDateString("id-ID", options);
}

export function getLocalDateStr(dateInput = new Date()) {
    if (!dateInput) return "";
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return "";
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function isToday(dateInput) {
    if (!dateInput) return false;
    return getLocalDateStr(dateInput) === getLocalDateStr(new Date());
}

export function getTransactionPaidAmount(t) {
    if (!t || t.voided || t.paymentMethod === 'PRIBADI') return 0;
    if (t.paymentMethod === 'KASBON') {
        return Math.max(0, t.pay || 0);
    }
    if (t.paymentMethod === 'LUNAS_KASBON') {
        return Math.max(0, t.total || t.pay || 0);
    }
    return Math.max(0, t.total !== undefined ? t.total : (t.pay - (t.change || 0)));
}

export function getCategoryColor(categoryName) {
    if (!categoryName) return "#0d9488";
    try {
        const categories = db.getCategories();
        const found = categories.find(c => (typeof c === 'object' ? c.name : c) === categoryName);
        if (found && typeof found === 'object' && found.color) {
            return found.color;
        }
    } catch (e) {
    }

    const defaultColors = {
        "Sembako": "#0d9488",
        "Minuman": "#8b5cf6",
        "Makanan": "#ec4899",
        "Snack": "#f59e0b",
        "Bumbu": "#ef4444",
        "Rokok": "#ef4444",
        "Kebutuhan Rumah": "#10b981"
    };
    return defaultColors[categoryName] || "#0d9488";
}

export function generateStandardId(existingItems = [], targetDate = new Date()) {
    const d = typeof targetDate === 'string' ? new Date(targetDate) : (targetDate || new Date());
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const datePrefix = `${year}${month}${day}`;

    const sameDayItems = (existingItems || []).filter(item => {
        if (!item) return false;
        if (item.id && typeof item.id === 'string' && item.id.includes(`BKH-${datePrefix}`)) {
            return true;
        }
        if (item.date) {
            const itemD = new Date(item.date);
            return itemD.getFullYear() === year &&
                   itemD.getMonth() === d.getMonth() &&
                   itemD.getDate() === d.getDate();
        }
        return false;
    });

    let maxSeq = sameDayItems.length;
    sameDayItems.forEach(item => {
        if (item.id && typeof item.id === 'string') {
            const match = item.id.match(new RegExp(`BKH-${datePrefix}-(\\d+)`));
            if (match && match[1]) {
                const num = parseInt(match[1], 10);
                if (num > maxSeq) maxSeq = num;
            }
        }
    });

    const nextSeq = String(maxSeq + 1).padStart(3, '0');
    return `#BKH-${datePrefix}-${nextSeq}`;
}
