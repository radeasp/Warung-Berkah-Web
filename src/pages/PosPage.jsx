import React, { useState, useEffect, useRef } from 'react';
import {
    Trash2,
    Banknote,
    QrCode,
    FileText,
    ArrowLeft,
    CheckCircle2,
    UserCheck,
    Plus,
    User,
    AlertCircle,
    X,
    Camera,
    Search,
    ShoppingCart
} from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, formatDateString, getCategoryColor, isToday, generateStandardId } from '../services/formatters';
import BarcodeScannerView from '../components/BarcodeScannerView';
import { killAllCameraStreams } from '../services/cameraManager';
import qrisImg from '../assets/qris_sample.jpg';

export default function PosPage({ onShowReceipt, session, onShowToast }) {
    const savedSession = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('wb_session') || '{}') : {};
    const currentRole = session?.role || savedSession?.role || 'kasir';

    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [activeCategory, setActiveCategory] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [posMode, setPosMode] = useState('search');
    const [scanFeedback, setScanFeedback] = useState(null);
    const lastScannedTimeRef = useRef({});

    const [posState, setPosState] = useState(db.getPosState() || {});
    const [takeoverCooldown, setTakeoverCooldown] = useState(0);
    const lastNotifiedCancelTimeRef = useRef(0);

    const [cart, setCart] = useState([]);
    const [paymentMethod, setPaymentMethod] = useState(null);
    const [payInputVal, setPayInputVal] = useState("");
    const [changeVal, setChangeVal] = useState(0);

    const [customers, setCustomers] = useState([]);
    const [selectedCustomer, setSelectedCustomer] = useState("");
    const [custSearchKeyword, setCustSearchKeyword] = useState("");
    const [showCustDropdown, setShowCustDropdown] = useState(false);
    const [isNewCustInput, setIsNewCustInput] = useState(false);
    const [newCustName, setNewCustName] = useState("");
    const [newCustPhone, setNewCustPhone] = useState("");

    const [kasbonPayInput, setKasbonPayInput] = useState("");

    const [historyList, setHistoryList] = useState([]);

    const syncPosCartToServer = (newCart, newPaymentMethod = paymentMethod, newPayVal = payInputVal, newChange = changeVal, newCust = selectedCustomer) => {
        db.updatePosSession({
            role: currentRole,
            items: newCart,
            paymentMethod: newPaymentMethod,
            payInputVal: newPayVal,
            changeVal: newChange,
            customerName: newCust,
            isViewingPos: true
        }).catch(err => console.warn('Failed to sync POS session:', err));
    };

    const loadPosData = () => {
        setProducts(db.getProducts());
        setCategories(db.getCategories());
        setCustomers(db.getCustomers());
        loadHistoryData();

        const pState = db.getPosState() || {};
        setPosState(pState);

        if (pState.sessions && pState.sessions[currentRole]) {
            const roleSession = pState.sessions[currentRole];
            if (roleSession.items && Array.isArray(roleSession.items)) {
                setCart(prev => (prev.length === 0 && roleSession.items.length > 0 ? roleSession.items : prev));
            }
        }

        if (pState.lastPaymentCancellation && pState.lastPaymentCancellation.role === currentRole) {
            const cancelTime = pState.lastPaymentCancellation.timestamp || 0;
            if (cancelTime > lastNotifiedCancelTimeRef.current && Date.now() - cancelTime < 6000) {
                lastNotifiedCancelTimeRef.current = cancelTime;
                if (onShowToast) {
                    onShowToast(`[PELANGGAN] ${pState.lastPaymentCancellation.reason || 'Pelanggan membatalkan pembayaran.'}`);
                }
                setPaymentMethod(null);
                syncPosCartToServer(cart, null);
            }
        }
    };

    useEffect(() => {
        loadPosData();

        syncPosCartToServer(cart);

        const handleDbUpdated = () => {
            loadPosData();
        };

        window.addEventListener('db-updated', handleDbUpdated);
        const pollTimer = setInterval(loadPosData, 1500);

        return () => {
            window.removeEventListener('db-updated', handleDbUpdated);
            clearInterval(pollTimer);
            killAllCameraStreams();
        };
    }, [currentRole]);

    useEffect(() => {
        let timer;
        if (takeoverCooldown > 0) {
            timer = setInterval(() => {
                setTakeoverCooldown(prev => (prev > 0 ? prev - 1 : 0));
            }, 1000);
        }
        return () => clearInterval(timer);
    }, [takeoverCooldown]);

    const handleTakeoverCustomerDisplay = async () => {
        if (takeoverCooldown > 0) return;
        try {
            const res = await db.takeoverCustomerDisplay(currentRole);
            if (res && res.success) {
                setTakeoverCooldown(5);
                if (onShowToast) onShowToast('Tampilan layar pelanggan berhasil diambil alih.');
                loadPosData();
            }
        } catch (err) {
            if (onShowToast) onShowToast(err.message || 'Gagal mengambil alih layar pelanggan.');
        }
    };

    const loadHistoryData = () => {
        const allTrxs = db.getTransactions();
        setHistoryList(allTrxs.filter(t => isToday(t.date)));
    };

    const filteredProducts = products.filter(p => {
        const matchesCategory = !activeCategory || activeCategory === "Semua" || p.category === activeCategory;
        const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.id.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesCategory && matchesSearch;
    });

    const calculateCartItemTotal = (product, qty) => {
        if (!product || qty <= 0) return { total: 0, breakdownText: '', appliedTier: null };
        const normalPrice = product.price || 0;
        const tiers = (product.tierPrices || [])
            .filter(t => parseInt(t.minQty) > 1 && parseInt(t.price) > 0)
            .sort((a, b) => parseInt(b.minQty) - parseInt(a.minQty));

        if (tiers.length === 0) {
            return {
                total: normalPrice * qty,
                breakdownText: `${qty} x ${formatRupiah(normalPrice)}`,
                appliedTier: null
            };
        }

        let remainingQty = qty;
        let total = 0;
        let breakdownParts = [];
        let primaryTier = null;

        for (const tier of tiers) {
            const bundleSize = parseInt(tier.minQty) || 2;
            const bundlePrice = parseInt(tier.price) || 0;
            if (remainingQty >= bundleSize) {
                const numBundles = Math.floor(remainingQty / bundleSize);
                const bundleCost = numBundles * bundlePrice;
                total += bundleCost;
                remainingQty = remainingQty % bundleSize;
                breakdownParts.push(`${numBundles} paket (${bundleSize} pcs = ${formatRupiah(bundlePrice)})`);
                if (!primaryTier) primaryTier = tier;
            }
        }

        if (remainingQty > 0) {
            const normalCost = remainingQty * normalPrice;
            total += normalCost;
            breakdownParts.push(`${remainingQty} pcs x ${formatRupiah(normalPrice)}`);
        }

        return {
            total,
            breakdownText: breakdownParts.join(' + '),
            appliedTier: primaryTier
        };
    };

    const getAvailStock = (prodId) => db.getAvailableStock(prodId, currentRole);

    const isCartDisplayedToCustomer = posState.activeCustomerCartOwner === currentRole;
    const ownerRole = posState.activeCustomerCartOwner || 'kasir';
    const ownerDisplayName = (posState.profiles && posState.profiles[ownerRole]) || ownerRole.toUpperCase();

    const cartTotal = cart.reduce((sum, item) => sum + calculateCartItemTotal(item, item.qty).total, 0);

    const handleAddToCart = (product, delta = 1) => {
        const availStock = getAvailStock(product.id);
        if (availStock <= 0) {
            alert(`Stok ${product.name} telah habis atau sedang berada dalam keranjang kasir lain!`);
            return;
        }

        setCart(prevCart => {
            let updated;
            const existingIndex = prevCart.findIndex(item => item.id === product.id);
            if (existingIndex >= 0) {
                const currentQty = prevCart[existingIndex].qty;
                const newQty = currentQty + delta;
                if (newQty > (availStock + currentQty)) {
                    alert(`Stok ${product.name} tidak mencukupi untuk menambah lebih banyak! (Tersedia ${availStock} ${product.unit || 'pcs'})`);
                    return prevCart;
                }
                updated = [...prevCart];
                updated[existingIndex] = { ...updated[existingIndex], qty: newQty };
            } else {
                if (delta > availStock) {
                    alert(`Stok ${product.name} tidak mencukupi! (Tersedia ${availStock} ${product.unit || 'pcs'})`);
                    return prevCart;
                }
                updated = [...prevCart, { ...product, qty: delta }];
            }
            syncPosCartToServer(updated);
            return updated;
        });
    };

    const handleBarcodeScanned = (scannedCode) => {
        if (!scannedCode) return;
        const code = String(scannedCode).trim();

        const now = Date.now();
        const lastTime = lastScannedTimeRef.current[code] || 0;
        if (now - lastTime < 1200) {
            return;
        }
        lastScannedTimeRef.current[code] = now;

        const normalize = (s) => String(s || '').trim().toLowerCase();
        const noZeroes = (s) => normalize(s).replace(/^0+/, '');

        const normCode = normalize(code);
        const noZeroCode = noZeroes(code);

        const matchedProduct = products.find(p => {
            const pId = normalize(p.id);
            const pUpc = normalize(p.upc);
            const pName = normalize(p.name);

            return (
                pId === normCode ||
                pUpc === normCode ||
                pName === normCode ||
                (noZeroCode && noZeroes(p.id) === noZeroCode) ||
                (noZeroCode && noZeroes(p.upc) === noZeroCode)
            );
        });

        if (!matchedProduct) {
            setScanFeedback({
                type: 'warning',
                message: `Barcode "${code}" tidak ditemukan dalam database produk.`
            });
            return;
        }

        const availStock = getAvailStock(matchedProduct.id);
        if (availStock <= 0) {
            setScanFeedback({
                type: 'warning',
                message: `Stok "${matchedProduct.name}" telah habis / dipesan di kasir lain.`
            });
            return;
        }

        setCart(prevCart => {
            let updated;
            const existingIndex = prevCart.findIndex(item => item.id === matchedProduct.id);
            if (existingIndex >= 0) {
                const existing = prevCart[existingIndex];
                const nextQty = existing.qty + 1;
                if (nextQty > (availStock + existing.qty)) {
                    setScanFeedback({
                        type: 'warning',
                        message: `Stok "${matchedProduct.name}" tersisa ${availStock} ${matchedProduct.unit || 'pcs'}, tidak bisa ditambah lagi.`
                    });
                    return prevCart;
                }
                updated = [...prevCart];
                updated[existingIndex] = { ...existing, qty: nextQty };
                setScanFeedback({
                    type: 'success',
                    message: `✓ Kuantitas "${matchedProduct.name}" bertambah menjadi ${nextQty} ${matchedProduct.unit || 'pcs'}!`
                });
            } else {
                setScanFeedback({
                    type: 'success',
                    message: `✓ "${matchedProduct.name}" (1 ${matchedProduct.unit || 'pcs'}) dimasukkan ke keranjang!`
                });
                updated = [...prevCart, { ...matchedProduct, qty: 1 }];
            }
            syncPosCartToServer(updated);
            return updated;
        });
    };

    const handleUpdateQty = (id, delta) => {
        const product = products.find(p => p.id === id);
        const availStock = getAvailStock(id);
        const updated = cart.map(item => {
            if (item.id === id) {
                const newQty = item.qty + delta;
                if (newQty <= 0) return null;
                if (product && newQty > (availStock + item.qty)) {
                    alert(`Stok ${product.name} tidak mencukupi!`);
                    return item;
                }
                return { ...item, qty: newQty };
            }
            return item;
        }).filter(Boolean);
        setCart(updated);
        syncPosCartToServer(updated);
    };

    const handleRemoveCartItem = (id) => {
        const updated = cart.filter(item => item.id !== id);
        setCart(updated);
        syncPosCartToServer(updated);
    };

    const handleSelectPaymentMethod = (method) => {
        if (cart.length === 0) {
            alert("Keranjang belanja masih kosong!");
            return;
        }
        if (!isCartDisplayedToCustomer) {
            if (onShowToast) {
                onShowToast('[PERINGATAN] Silakan klik "Ambil Alih Tampilan Pelanggan" terlebih dahulu untuk memproses pembayaran.');
            }
            return;
        }
        setPaymentMethod(method);

        if (method === 'pribadi') {
            setSelectedCustomer("");
            setCustSearchKeyword("");
            setShowCustDropdown(false);
            setIsNewCustInput(false);
            setNewCustName("");
            setNewCustPhone("");
            setPayInputVal("");
            setChangeVal(0);
            setKasbonPayInput("");
            syncPosCartToServer(cart, method, "", 0, "Pemilik");
            return;
        }

        const currentCustName = selectedCustomer.trim() || newCustName.trim();
        const currentCusts = db.getCustomers();
        const custObj = currentCustName ? currentCusts.find(c => c.name.toLowerCase() === currentCustName.toLowerCase()) : null;
        const custBalance = custObj ? (custObj.balance || 0) : 0;

        if (method === 'cash') {
            if (custBalance > 0) {
                const initPayStr = custBalance.toString();
                const initChange = Math.max(0, custBalance - cartTotal);
                setPayInputVal(initPayStr);
                setChangeVal(initChange);
                syncPosCartToServer(cart, method, initPayStr, initChange, currentCustName);
            } else {
                setPayInputVal("");
                setChangeVal(0);
                syncPosCartToServer(cart, method, "", 0, currentCustName);
            }
            setKasbonPayInput("");
        } else if (method === 'kasbon') {
            if (custBalance > 0) {
                const initDp = Math.min(cartTotal, custBalance).toString();
                setKasbonPayInput(initDp);
            } else {
                setKasbonPayInput("");
            }
            setPayInputVal("");
            setChangeVal(0);
            syncPosCartToServer(cart, method, "", 0, currentCustName);
        } else {
            setPayInputVal("");
            setChangeVal(0);
            setKasbonPayInput("");
            syncPosCartToServer(cart, method, "", 0, currentCustName);
        }
    };

    const handleResetPaymentMethod = () => {
        setPaymentMethod(null);
        setPayInputVal("");
        setChangeVal(0);
        setKasbonPayInput("");
        syncPosCartToServer(cart, null, "", 0, selectedCustomer);
    };

    const handleQuickPayAdd = (amount) => {
        const currentVal = parseInt(payInputVal) || 0;
        const newVal = currentVal + amount;
        const change = Math.max(0, newVal - cartTotal);
        setPayInputVal(newVal.toString());
        setChangeVal(change);
        syncPosCartToServer(cart, paymentMethod, newVal.toString(), change, selectedCustomer);
    };

    const handleSetExactPay = () => {
        setPayInputVal(cartTotal.toString());
        setChangeVal(0);
        syncPosCartToServer(cart, paymentMethod, cartTotal.toString(), 0, selectedCustomer);
    };

    const handleResetPayInput = () => {
        setPayInputVal("");
        setChangeVal(0);
        syncPosCartToServer(cart, paymentMethod, "", 0, selectedCustomer);
    };

    const handlePayInputChange = (e) => {
        const valStr = e.target.value.replace(/\D/g, "");
        setPayInputVal(valStr);
        const valNum = parseInt(valStr) || 0;
        const change = Math.max(0, valNum - cartTotal);
        setChangeVal(change);
        syncPosCartToServer(cart, paymentMethod, valStr, change, selectedCustomer);
    };

    const resolveCustomerName = (isKasbon = false) => {
        let finalCustName = selectedCustomer.trim();
        if (isNewCustInput) {
            const typedName = newCustName.trim();
            if (typedName) {
                finalCustName = typedName;
                let currentCusts = db.getCustomers();
                let exists = currentCusts.find(c => c.name.toLowerCase() === typedName.toLowerCase());
                if (!exists) {
                    const newCustObj = {
                        id: `CUST-${Date.now().toString().slice(-6)}`,
                        name: typedName,
                        phone: newCustPhone.trim(),
                        totalDebt: 0,
                        balance: 0
                    };
                    currentCusts.push(newCustObj);
                    db.saveCustomers(currentCusts);
                    setCustomers(currentCusts);
                }
            }
        }
        return finalCustName;
    };

    const handleCheckoutPribadi = () => {
        if (cart.length === 0) {
            alert("Keranjang masih kosong!");
            return;
        }
        executeCheckout(0, 0, 0, "PRIBADI", "Pemilik");
    };

    const handleCheckoutCash = (saveChangeToSavings = false) => {
        if (cart.length === 0) {
            alert("Keranjang masih kosong!");
            return;
        }

        const payAmount = parseInt(payInputVal.replace(/\D/g, "")) || 0;
        if (payAmount < cartTotal) {
            alert("Uang bayar tidak cukup!");
            return;
        }

        const change = payAmount - cartTotal;
        const custName = resolveCustomerName(false);

        if (saveChangeToSavings && !custName) {
            alert("Pilih atau isi nama pelanggan terlebih dahulu untuk menyimpan sisa kembalian sebagai tabungan!");
            return;
        }

        if (custName) {
            let currentCusts = db.getCustomers();
            let custObj = currentCusts.find(c => c.name.toLowerCase() === custName.toLowerCase());
            if (custObj) {
                if (saveChangeToSavings) {
                    custObj.balance = change;
                } else {
                    if ((custObj.balance || 0) > 0) {
                        custObj.balance = 0;
                    }
                }
                db.saveCustomers(currentCusts);
                setCustomers(currentCusts);
            }
        }

        executeCheckout(cartTotal, payAmount, change, "CASH", custName);
    };

    const handleCheckoutQRIS = () => {
        if (cart.length === 0) {
            alert("Keranjang masih kosong!");
            return;
        }
        const custName = resolveCustomerName(false);
        executeCheckout(cartTotal, cartTotal, 0, "QRIS", custName);
    };

    const handleCheckoutKasbon = () => {
        if (cart.length === 0) {
            alert("Keranjang masih kosong!");
            return;
        }

        const custName = resolveCustomerName(true);
        const payAmt = parseInt(kasbonPayInput.replace(/\D/g, "")) || 0;
        if (payAmt > cartTotal) {
            alert("Uang bayar awal (DP) Kasbon tidak boleh melebihi total tagihan!");
            return;
        }

        const debtAmt = Math.max(0, cartTotal - payAmt);

        if (custName) {
            let currentCusts = db.getCustomers();
            let custObj = currentCusts.find(c => c.name.toLowerCase() === custName.toLowerCase());
            if (custObj) {
                custObj.balance = 0;
                custObj.totalDebt = (custObj.totalDebt || 0) + debtAmt;
                db.saveCustomers(currentCusts);
                setCustomers(currentCusts);
            }
        }

        executeCheckout(cartTotal, payAmt, 0, "KASBON", custName, debtAmt);
    };

    const executeCheckout = async (total, pay, change, method, customerName = '', debt = 0) => {
        const savedSession = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('wb_session') || '{}') : {};
        const opRole = session?.role || savedSession?.role || currentRole || 'kasir';

        const currentTrxs = db.getTransactions();
        const newTrxId = generateStandardId(currentTrxs, new Date());

        const updatedProducts = products.map(p => {
            const cartItem = cart.find(c => c.id === p.id);
            if (cartItem) {
                return { ...p, stock: Math.max(0, p.stock - cartItem.qty) };
            }
            return p;
        });

        db.saveProducts(updatedProducts);
        setProducts(updatedProducts);

        const itemsToSave = cart.map(item => {
            const calc = calculateCartItemTotal(item, item.qty);
            return {
                ...item,
                subtotal: calc.total,
                itemTotal: calc.total,
                breakdownText: calc.breakdownText
            };
        });

        const newTrx = {
            id: newTrxId,
            date: new Date().toISOString(),
            items: itemsToSave,
            total,
            pay,
            change,
            paymentMethod: method,
            customerName: customerName || '',
            debt,
            operator: opRole,
            confirmedBy: opRole,
            voided: false
        };

        currentTrxs.unshift(newTrx);
        db.saveTransactions(currentTrxs);

        setCart([]);
        setPaymentMethod(null);
        setPayInputVal("");
        setChangeVal(0);
        setKasbonPayInput("");
        setSelectedCustomer("");
        setCustSearchKeyword("");
        setShowCustDropdown(false);
        setIsNewCustInput(false);
        setNewCustName("");
        setNewCustPhone("");

        try {
            await db.completePosTransaction(opRole);
        } catch (e) {
            console.warn('Failed to complete POS transaction on server:', e);
        }

        await db.init();
        loadHistoryData();

        if (onShowReceipt) {
            onShowReceipt(newTrx);
        }
    };

    const handleVoidTransaction = (trxId) => {
        if (!window.confirm(`Apakah Anda yakin ingin membatalkan (void) Transaksi #${trxId}? Semua efek transaksi ini akan dibatalkan seutuhnya.`)) {
            return;
        }

        const transactions = db.getTransactions();
        const targetTrx = transactions.find(t => t.id === trxId);

        if (!targetTrx || targetTrx.voided) return;

        if (targetTrx.items && targetTrx.items.length > 0 && targetTrx.paymentMethod !== 'LUNAS_KASBON') {
            const currentProducts = db.getProducts();
            const restoredProducts = currentProducts.map(p => {
                const itemInVoid = targetTrx.items.find(i => i.id === p.id);
                if (itemInVoid) {
                    return { ...p, stock: p.stock + itemInVoid.qty };
                }
                return p;
            });
            db.saveProducts(restoredProducts);
            setProducts(restoredProducts);
        }

        if (targetTrx.paymentMethod === 'KASBON') {
            const unpaidDebt = (targetTrx.total || 0) - (targetTrx.pay || 0);
            if (unpaidDebt > 0 && targetTrx.customerName) {
                const currentCusts = db.getCustomers();
                const cust = currentCusts.find(c => c.name.toLowerCase() === targetTrx.customerName.toLowerCase());
                if (cust) {
                    cust.totalDebt = Math.max(0, (cust.totalDebt || 0) - unpaidDebt);
                    db.saveCustomers(currentCusts);
                    setCustomers(currentCusts);
                }
            }
        } else if (targetTrx.paymentMethod === 'LUNAS_KASBON') {
            const repaidAmt = targetTrx.total || targetTrx.pay || 0;
            if (repaidAmt > 0 && targetTrx.customerName) {
                const currentCusts = db.getCustomers();
                const cust = currentCusts.find(c => c.name.toLowerCase() === targetTrx.customerName.toLowerCase());
                if (cust) {
                    cust.totalDebt = (cust.totalDebt || 0) + repaidAmt;
                    db.saveCustomers(currentCusts);
                    setCustomers(currentCusts);
                }
            }
        }

        targetTrx.voided = true;
        db.saveTransactions(transactions);
        loadHistoryData();
    };

    const renderCustomerInputSection = (isKasbonMode = false) => {
        const filteredCusts = customers.filter(c =>
            c.name.toLowerCase().includes(custSearchKeyword.toLowerCase()) ||
            (c.phone && c.phone.includes(custSearchKeyword))
        );

        const handleSelectCustFromList = (custObj) => {
            const cName = custObj ? custObj.name : "";
            setSelectedCustomer(cName);
            setCustSearchKeyword(cName);
            setShowCustDropdown(false);

            if (custObj) {
                const bal = custObj.balance || 0;
                if (paymentMethod === 'cash') {
                    if (bal > 0) {
                        setPayInputVal(bal.toString());
                        const chg = Math.max(0, bal - cartTotal);
                        setChangeVal(chg);
                        syncPosCartToServer(cart, paymentMethod, bal.toString(), chg, cName);
                    } else {
                        syncPosCartToServer(cart, paymentMethod, payInputVal, changeVal, cName);
                    }
                } else if (paymentMethod === 'kasbon') {
                    if (bal > 0) {
                        setKasbonPayInput(Math.min(cartTotal, bal).toString());
                    }
                    syncPosCartToServer(cart, paymentMethod, "", 0, cName);
                } else {
                    syncPosCartToServer(cart, paymentMethod, payInputVal, changeVal, cName);
                }
            } else {
                syncPosCartToServer(cart, paymentMethod, payInputVal, changeVal, "");
            }
        };

        const activeCustObj = selectedCustomer ? customers.find(c => c.name.toLowerCase() === selectedCustomer.toLowerCase().trim()) : null;

        return (
            <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '10px', marginBottom: '10px', position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <User size={13} style={{ color: 'var(--color-primary)' }} />
                        <span>{isKasbonMode ? 'Nama Pelanggan (Wajib / Disarankan):' : 'Nama Pelanggan (Opsional):'}</span>
                    </label>
                    <button
                        type="button"
                        style={{ fontSize: '0.72rem', color: 'var(--color-primary)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                        onClick={() => {
                            setIsNewCustInput(!isNewCustInput);
                            setShowCustDropdown(false);
                        }}
                    >
                        {isNewCustInput ? 'Cari dari Daftar' : '+ Pelanggan Baru'}
                    </button>
                </div>

                {!isNewCustInput ? (
                    <div style={{ position: 'relative' }}>
                        <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                            <input
                                type="text"
                                className="form-control"
                                placeholder={isKasbonMode ? "Ketik nama pelanggan untuk mencari..." : "Ketik nama pelanggan (opsional)..."}
                                value={selectedCustomer ? selectedCustomer : custSearchKeyword}
                                onChange={(e) => {
                                    setSelectedCustomer("");
                                    setCustSearchKeyword(e.target.value);
                                    setShowCustDropdown(true);
                                }}
                                onFocus={() => setShowCustDropdown(true)}
                                style={{ fontSize: '0.82rem', padding: '6px 28px 6px 10px', width: '100%' }}
                            />
                            {(selectedCustomer || custSearchKeyword) && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedCustomer("");
                                        setCustSearchKeyword("");
                                        setShowCustDropdown(false);
                                        syncPosCartToServer(cart, paymentMethod, payInputVal, changeVal, "");
                                    }}
                                    style={{
                                        position: 'absolute',
                                        right: '8px',
                                        background: 'none',
                                        border: 'none',
                                        color: 'var(--text-muted)',
                                        cursor: 'pointer',
                                        padding: '2px',
                                        display: 'flex',
                                        alignItems: 'center'
                                    }}
                                    title="Hapus pilihan"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>

                        {showCustDropdown && (
                            <div
                                style={{
                                    position: 'absolute',
                                    top: '100%',
                                    left: 0,
                                    right: 0,
                                    backgroundColor: 'var(--bg-card)',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: 'var(--radius-sm)',
                                    marginTop: '4px',
                                    maxHeight: '180px',
                                    overflowY: 'auto',
                                    zIndex: 150,
                                    boxShadow: 'var(--shadow-lg)'
                                }}
                            >
                                <div
                                    onClick={() => handleSelectCustFromList(null)}
                                    style={{ padding: '7px 10px', fontSize: '0.78rem', color: 'var(--text-muted)', cursor: 'pointer', borderBottom: '1px solid var(--border-color)' }}
                                >
                                    -- Tanpa Nama (Pelanggan Umum) --
                                </div>
                                {filteredCusts.length === 0 ? (
                                    <div style={{ padding: '8px 10px', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                                        Tidak ditemukan pelanggan dengan nama "{custSearchKeyword}".
                                    </div>
                                ) : (
                                    filteredCusts.map(c => (
                                        <div
                                            key={c.id}
                                            onClick={() => handleSelectCustFromList(c)}
                                            style={{
                                                padding: '8px 10px',
                                                fontSize: '0.8rem',
                                                cursor: 'pointer',
                                                borderBottom: '1px solid rgba(255,255,255,0.04)',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                backgroundColor: selectedCustomer === c.name ? 'rgba(13, 148, 136, 0.2)' : 'transparent'
                                            }}
                                        >
                                            <strong>{c.name}</strong>
                                            {c.totalDebt > 0 ? (
                                                <span style={{ fontSize: '0.72rem', color: '#ef4444', fontWeight: 600 }}>
                                                    Hutang: {formatRupiah(c.totalDebt)}
                                                </span>
                                            ) : (c.balance || 0) > 0 ? (
                                                <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700 }}>
                                                    Tabungan: +{formatRupiah(c.balance)}
                                                </span>
                                            ) : (
                                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                    {c.phone || 'Lunas'}
                                                </span>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {activeCustObj && (
                            <div style={{ marginTop: '5px', fontSize: '0.74rem' }}>
                                {activeCustObj.totalDebt > 0 ? (
                                    <span style={{ color: '#ef4444', fontWeight: 600 }}>
                                        Status: Memiliki hutang kasbon {formatRupiah(activeCustObj.totalDebt)}
                                    </span>
                                ) : (activeCustObj.balance || 0) > 0 ? (
                                    <span style={{ color: '#10b981', fontWeight: 700 }}>
                                        Status: Memiliki saldo tabungan +{formatRupiah(activeCustObj.balance)}
                                    </span>
                                ) : null}
                            </div>
                        )}
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <input
                            type="text"
                            className="form-control"
                            placeholder="Ketik Nama Lengkap Pelanggan..."
                            value={newCustName}
                            onChange={(e) => setNewCustName(e.target.value)}
                            style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                        />
                        <input
                            type="text"
                            className="form-control"
                            placeholder="No. Telepon / HP (Opsional)"
                            value={newCustPhone}
                            onChange={(e) => setNewCustPhone(e.target.value)}
                            style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                        />
                    </div>
                )}
            </div>
        );
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="pos-container">
                <div className="card pos-catalog">
                    <button
                        type="button"
                        className={`btn ${posMode === 'scanner' ? 'btn-primary' : 'btn-outline'}`}
                        onClick={() => {
                            const nextMode = posMode === 'scanner' ? 'search' : 'scanner';
                            if (nextMode === 'search') {
                                killAllCameraStreams();
                            }
                            setPosMode(nextMode);
                            setScanFeedback(null);
                        }}
                        style={{
                            width: '100%',
                            height: '42px',
                            marginBottom: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '8px',
                            fontWeight: 700,
                            fontSize: '0.86rem',
                            borderRadius: 'var(--radius-md)',
                            backgroundColor: posMode === 'scanner' ? 'var(--color-primary)' : 'rgba(13, 148, 136, 0.08)',
                            borderColor: 'var(--color-primary)',
                            color: posMode === 'scanner' ? '#ffffff' : 'var(--color-primary)',
                            boxShadow: posMode === 'scanner' ? '0 0 14px rgba(13, 148, 136, 0.3)' : 'none',
                            transition: 'var(--transition)'
                        }}
                    >
                        {posMode === 'scanner' ? (
                            <>
                                <Search size={16} /> Beralih ke Mode Katalog
                            </>
                        ) : (
                            <>
                                <Camera size={16} /> Beralih ke Mode Scanner
                            </>
                        )}
                    </button>

                    {posMode === 'scanner' ? (
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, gap: '10px' }}>
                            {scanFeedback && (
                                <div style={{
                                    padding: '8px 12px',
                                    borderRadius: 'var(--radius-md)',
                                    fontSize: '0.8rem',
                                    fontWeight: 600,
                                    background: scanFeedback.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                    color: scanFeedback.type === 'success' ? '#10b981' : '#ef4444',
                                    border: `1px solid ${scanFeedback.type === 'success' ? '#10b98150' : '#ef444450'}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    animation: 'fadeIn 0.2s ease-in-out'
                                }}>
                                    <span>{scanFeedback.message}</span>
                                    <button
                                        type="button"
                                        onClick={() => setScanFeedback(null)}
                                        style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'flex' }}
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            )}
                            <div style={{ flex: 1, minHeight: 0 }}>
                                <BarcodeScannerView
                                    onScanSuccess={handleBarcodeScanned}
                                    title="Scanner Transaksi POS"
                                    subtitle="Arahkan barcode produk ke kamera untuk otomatis memasukkan ke keranjang"
                                />
                            </div>
                        </div>
                    ) : (
                        <>
                            <div style={{ marginBottom: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <input
                                    type="text"
                                    className="form-control"
                                    placeholder="Cari nama atau kode produk..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    style={{ height: '42px' }}
                                />

                                <div className="category-pills" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                                    {categories.map((c, idx) => {
                                        const catName = typeof c === 'object' ? c.name : c;
                                        const catColor = getCategoryColor(catName);
                                        const isActive = activeCategory === catName;
                                        return (
                                            <button
                                                key={idx}
                                                className={`pill-btn ${isActive ? 'active' : ''}`}
                                                onClick={() => setActiveCategory(activeCategory === catName ? "" : catName)}
                                                style={isActive ? {
                                                    backgroundColor: catColor,
                                                    borderColor: catColor,
                                                    color: '#ffffff',
                                                    fontWeight: 700,
                                                    boxShadow: `0 2px 10px ${catColor}55`
                                                } : {
                                                    backgroundColor: 'rgba(255, 255, 255, 0.04)',
                                                    border: `1px solid ${catColor}50`,
                                                    color: 'var(--text-main)',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '6px'
                                                }}
                                                title={isActive ? `Klik untuk membatalkan filter ${catName}` : `Filter kategori ${catName}`}
                                            >
                                                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: catColor, display: 'inline-block' }}></span>
                                                {catName}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="products-grid">
                                {filteredProducts.length === 0 ? (
                                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                                        Tidak ada produk ditemukan.
                                    </div>
                                ) : (
                                    filteredProducts.map(p => {
                                        const catColor = getCategoryColor(p.category);
                                        const availStock = getAvailStock(p.id);
                                        const isOut = availStock <= 0;
                                        const isLow = availStock <= (p.minStock || 5) && !isOut;
                                        const hasReservation = availStock < p.stock;
                                        return (
                                            <div
                                                key={p.id}
                                                className={`product-item-card ${isOut ? 'out-of-stock' : (isLow ? 'low-stock' : '')}`}
                                                onClick={() => !isOut && handleAddToCart(p)}
                                                style={{
                                                    height: 'auto',
                                                    minHeight: '120px',
                                                    padding: '10px 12px',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    justifyContent: 'space-between',
                                                    gap: '6px',
                                                    opacity: isOut ? 0.6 : 1,
                                                    cursor: isOut ? 'not-allowed' : 'pointer'
                                                }}
                                            >
                                                <div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '4px' }}>
                                                        <span className="badge" style={{ backgroundColor: catColor, color: '#ffffff', fontSize: '0.65rem', padding: '2px 6px' }}>
                                                            {p.category}
                                                        </span>
                                                        {hasReservation && !isOut && (
                                                            <span className="badge" style={{ backgroundColor: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b', fontSize: '0.62rem', padding: '1px 5px' }} title={`Sebagian stok sedang berada di keranjang kasir lain`}>
                                                                Dipesan: {p.stock - availStock}
                                                            </span>
                                                        )}
                                                        {isOut && (
                                                            <span className="badge" style={{ backgroundColor: '#ef4444', color: '#ffffff', fontSize: '0.62rem', padding: '1px 5px' }}>
                                                                Habis
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="p-item-name" style={{ marginTop: '5px', fontSize: '0.85rem', fontWeight: 600, lineHeight: 1.25 }}>
                                                        {p.name}
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '6px' }}>
                                                    <span className="p-item-price" style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                                                        {formatRupiah(p.price)}
                                                    </span>
                                                    <span className="p-item-stock" style={{ fontSize: '0.72rem', color: isOut ? '#ef4444' : (isLow ? 'var(--color-danger)' : 'var(--text-muted)') }}>
                                                        {availStock} {p.unit}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </>
                    )}
                </div>

                <div className="card pos-cart">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px', marginBottom: '10px' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Keranjang Belanja</span>
                        <span className="badge" style={{ backgroundColor: 'rgba(13, 148, 136, 0.15)', color: 'var(--color-primary)', fontWeight: 700 }}>
                            {cart.reduce((s, i) => s + i.qty, 0)} Item
                        </span>
                    </div>

                    <div style={{
                        borderRadius: 'var(--radius-md)',
                        padding: '8px 12px',
                        marginBottom: '12px',
                        border: isCartDisplayedToCustomer ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(245, 158, 11, 0.4)',
                        background: isCartDisplayedToCustomer ? 'rgba(16, 185, 129, 0.08)' : 'rgba(245, 158, 11, 0.08)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                backgroundColor: isCartDisplayedToCustomer ? '#10b981' : '#f59e0b',
                                display: 'inline-block'
                            }}></span>
                            <span style={{ fontSize: '0.76rem', fontWeight: 600, color: isCartDisplayedToCustomer ? '#10b981' : '#f59e0b' }}>
                                {isCartDisplayedToCustomer ? (
                                    'Layar Pelanggan: Menampilkan Keranjang Anda'
                                ) : (
                                    `Layar Pelanggan: Menampilkan Keranjang ${ownerDisplayName}`
                                )}
                            </span>
                        </div>

                        {!isCartDisplayedToCustomer && (
                            <button
                                type="button"
                                onClick={handleTakeoverCustomerDisplay}
                                disabled={takeoverCooldown > 0}
                                style={{
                                    backgroundColor: takeoverCooldown > 0 ? '#d97706' : '#f59e0b',
                                    color: '#0f172a',
                                    border: 'none',
                                    borderRadius: '6px',
                                    fontSize: '0.75rem',
                                    padding: '6px 12px',
                                    fontWeight: 800,
                                    cursor: takeoverCooldown > 0 ? 'not-allowed' : 'pointer',
                                    boxShadow: '0 2px 8px rgba(245, 158, 11, 0.35)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    opacity: takeoverCooldown > 0 ? 0.7 : 1,
                                    transition: 'all 0.2s ease'
                                }}
                            >
                                {takeoverCooldown > 0 ? `Ambil Alih (${takeoverCooldown}s)` : 'Ambil Alih Tampilan Pelanggan'}
                            </button>
                        )}
                    </div>

                    <div className="cart-items">
                        {cart.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                                Keranjang kosong.<br />Pilih produk di sebelah kiri.
                            </div>
                        ) : (
                            cart.map(item => {
                                const calc = calculateCartItemTotal(item, item.qty);
                                return (
                                    <div key={item.id} className="cart-item">
                                        <div className="cart-item-details">
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                <span className="cart-item-name">{item.name}</span>
                                                {calc.appliedTier && (
                                                    <span className="badge" style={{ backgroundColor: '#10b981', color: 'white', fontSize: '0.62rem', padding: '1px 5px' }}>
                                                        Paket {calc.appliedTier.minQty} pcs
                                                    </span>
                                                )}
                                            </div>
                                            <div style={{ marginTop: '2px' }}>
                                                <strong style={{ fontSize: '0.86rem', color: 'var(--color-primary)' }}>{formatRupiah(calc.total)}</strong>
                                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '6px' }}>
                                                    ({calc.breakdownText})
                                                </span>
                                            </div>
                                        </div>
                                        <div className="cart-item-actions">
                                            <div className="qty-control">
                                                <button className="qty-btn" onClick={() => handleUpdateQty(item.id, -1)}>-</button>
                                                <input type="text" className="qty-input" value={item.qty} readOnly />
                                                <button className="qty-btn" onClick={() => handleUpdateQty(item.id, 1)}>+</button>
                                            </div>
                                            <button className="btn-remove-item" onClick={() => handleRemoveCartItem(item.id)}>
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    <div className="cart-summary">
                        <div className="summary-row">
                            <span style={{ color: 'var(--text-muted)' }}>Subtotal:</span>
                            <span style={{ fontWeight: 600 }}>{formatRupiah(cartTotal)}</span>
                        </div>
                        <div className="summary-row total">
                            <span>TOTAL:</span>
                            <span>{formatRupiah(cartTotal)}</span>
                        </div>

                        {paymentMethod === null && (
                            <div style={{ marginTop: '10px' }}>
                                {renderCustomerInputSection(false)}

                                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '6px', display: 'block' }}>
                                    Pilih Metode Pembayaran:
                                </label>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' }}>
                                    <button
                                        className="btn btn-outline"
                                        onClick={() => handleSelectPaymentMethod('cash')}
                                        style={{ padding: '8px 2px', fontSize: '0.72rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', borderColor: '#10b981' }}
                                    >
                                        <Banknote size={18} style={{ color: '#10b981' }} />
                                        <span style={{ color: '#10b981', fontWeight: 600 }}>Cash</span>
                                    </button>

                                    <button
                                        className="btn btn-outline"
                                        onClick={() => handleSelectPaymentMethod('qris')}
                                        style={{ padding: '8px 2px', fontSize: '0.72rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', borderColor: '#0284c7' }}
                                    >
                                        <QrCode size={18} style={{ color: '#0284c7' }} />
                                        <span style={{ color: '#0284c7', fontWeight: 600 }}>QRIS</span>
                                    </button>

                                    <button
                                        className="btn btn-outline"
                                        onClick={() => handleSelectPaymentMethod('pribadi')}
                                        style={{ padding: '8px 2px', fontSize: '0.72rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', borderColor: '#f59e0b' }}
                                    >
                                        <UserCheck size={18} style={{ color: '#f59e0b' }} />
                                        <span style={{ color: '#f59e0b', fontWeight: 600 }}>Pribadi</span>
                                    </button>

                                    <button
                                        className="btn btn-outline"
                                        onClick={() => handleSelectPaymentMethod('kasbon')}
                                        style={{ padding: '8px 2px', fontSize: '0.72rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', borderColor: '#ef4444' }}
                                    >
                                        <FileText size={18} style={{ color: '#ef4444' }} />
                                        <span style={{ color: '#ef4444', fontWeight: 600 }}>Kasbon</span>
                                    </button>
                                </div>
                            </div>
                        )}

                        {paymentMethod === 'pribadi' && (
                            <div style={{ marginTop: '10px', textAlign: 'center', background: 'rgba(245, 158, 11, 0.05)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#f59e0b', marginBottom: '4px' }}>Penggunaan Pribadi</div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '10px', lineHeight: 1.4 }}>
                                    Stok akan berkurang tanpa menambah jumlah Omset.
                                </div>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                    <button className="btn btn-outline" onClick={handleResetPaymentMethod} style={{ flex: 1, padding: '10px', fontSize: '0.85rem' }}>
                                        <ArrowLeft size={14} /> Kembali
                                    </button>
                                    <button className="btn btn-primary" onClick={handleCheckoutPribadi} style={{ flex: 2, padding: '10px', fontSize: '0.85rem', backgroundColor: '#f59e0b', borderColor: '#f59e0b' }}>
                                        <CheckCircle2 size={16} /> Konfirmasi
                                    </button>
                                </div>
                            </div>
                        )}

                        {paymentMethod === 'cash' && (() => {
                            const currentPayAmt = parseInt(payInputVal.replace(/\D/g, "")) || 0;
                            const isPayValid = currentPayAmt >= cartTotal;
                            const hasChangeToSave = currentPayAmt > cartTotal;
                            const hasCustomerSelected = (selectedCustomer.trim().length > 0) || (isNewCustInput && newCustName.trim().length > 0);
                            const isBayarSimpanActive = hasChangeToSave && hasCustomerSelected;

                            return (
                                <div className="pay-calculator" style={{ marginTop: '10px' }}>
                                    {renderCustomerInputSection(false)}

                                    <div className="form-group" style={{ marginBottom: '8px' }}>
                                        <label style={{ fontSize: '0.75rem' }}>Uang Bayar (Nominal)</label>
                                        <div className="input-group">
                                            <span style={{ fontWeight: 600, color: 'var(--text-muted)', marginRight: '8px' }}>Rp</span>
                                            <input
                                                type="text"
                                                className="form-control"
                                                placeholder="0"
                                                style={{ fontSize: '1.15rem', fontWeight: 700, textAlign: 'right', color: '#10b981' }}
                                                value={payInputVal}
                                                onChange={handlePayInputChange}
                                            />
                                        </div>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', marginBottom: '6px' }}>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(500)} style={{ fontSize: '0.72rem', padding: '4px' }}>+500</button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(1000)} style={{ fontSize: '0.72rem', padding: '4px' }}>+1rb</button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(2000)} style={{ fontSize: '0.72rem', padding: '4px' }}>+2rb</button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(5000)} style={{ fontSize: '0.72rem', padding: '4px' }}>+5rb</button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(10000)} style={{ fontSize: '0.72rem', padding: '4px' }}>+10rb</button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(20000)} style={{ fontSize: '0.72rem', padding: '4px' }}>+20rb</button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(50000)} style={{ fontSize: '0.72rem', padding: '4px' }}>+50rb</button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleQuickPayAdd(100000)} style={{ fontSize: '0.72rem', padding: '4px' }}>+100rb</button>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', marginBottom: '8px' }}>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={handleSetExactPay} style={{ fontSize: '0.74rem', padding: '4px', borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}>
                                            Uang Pas ({formatRupiah(cartTotal)})
                                        </button>
                                        <button type="button" className="btn btn-outline btn-sm" onClick={handleResetPayInput} style={{ fontSize: '0.74rem', padding: '4px', color: '#ef4444' }}>
                                            Reset (C)
                                        </button>
                                    </div>
                                    <div className="summary-row">
                                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Kembalian:</span>
                                        <span style={{ fontWeight: 700, color: 'var(--color-secondary)' }}>{formatRupiah(changeVal)}</span>
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                                            <button
                                                type="button"
                                                className="btn btn-primary"
                                                onClick={() => handleCheckoutCash(false)}
                                                disabled={!isPayValid}
                                                style={{
                                                    padding: '9px 4px',
                                                    fontSize: '0.78rem',
                                                    backgroundColor: isPayValid ? '#10b981' : 'rgba(16, 185, 129, 0.2)',
                                                    borderColor: '#10b981',
                                                    color: '#fff',
                                                    opacity: isPayValid ? 1 : 0.45,
                                                    fontWeight: 700,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    alignItems: 'center',
                                                    gap: '3px'
                                                }}
                                                title={isPayValid ? "Kembalian diberikan tunai ke pembeli & habiskan saldo tabungan" : "Uang bayar masih kurang"}
                                            >
                                                <Banknote size={15} />
                                                <span>Bayar & Kembalikan</span>
                                            </button>

                                            <button
                                                type="button"
                                                className="btn btn-outline"
                                                onClick={() => handleCheckoutCash(true)}
                                                disabled={!isBayarSimpanActive}
                                                style={{
                                                    padding: '9px 4px',
                                                    fontSize: '0.78rem',
                                                    borderColor: '#10b981',
                                                    color: isBayarSimpanActive ? '#10b981' : 'var(--text-muted)',
                                                    opacity: isBayarSimpanActive ? 1 : 0.45,
                                                    fontWeight: 600,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    alignItems: 'center',
                                                    gap: '3px'
                                                }}
                                                title={!hasCustomerSelected ? "Pilih nama pelanggan untuk mengaktifkan simpan saldo" : !hasChangeToSave ? "Uang bayar harus melebihi total belanjaan untuk menyimpan sisa kembalian" : "Simpan sisa kembalian ke tabungan pelanggan"}
                                            >
                                                <CheckCircle2 size={15} />
                                                <span>Bayar & Simpan</span>
                                            </button>
                                        </div>

                                        <button
                                            type="button"
                                            className="btn btn-outline"
                                            onClick={handleResetPaymentMethod}
                                            style={{ padding: '8px', fontSize: '0.8rem', width: '100%' }}
                                        >
                                            <ArrowLeft size={14} /> Kembali
                                        </button>
                                    </div>
                                </div>
                            );
                        })()}

                        {paymentMethod === 'qris' && (
                            <div style={{ marginTop: '10px', textAlign: 'center', background: 'rgba(2, 132, 199, 0.04)', border: '1px solid rgba(2, 132, 199, 0.3)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                                <div style={{ textAlign: 'left' }}>
                                    {renderCustomerInputSection(false)}
                                </div>

                                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0284c7', marginBottom: '4px' }}>Kode QRIS Pembayaran</div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '8px' }}>Tunjukkan kode ini kepada pembeli</div>
                                <div style={{ background: 'white', padding: '10px', borderRadius: '8px', display: 'inline-block', marginBottom: '8px' }}>
                                    <img
                                        src={qrisImg}
                                        alt="QRIS Code"
                                        style={{ width: '140px', height: '140px', objectFit: 'contain', display: 'block', borderRadius: '4px' }}
                                    />
                                </div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                                    Total Tagihan: <strong style={{ color: '#0284c7', fontSize: '0.95rem' }}>{formatRupiah(cartTotal)}</strong>
                                </div>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                    <button className="btn btn-outline" onClick={handleResetPaymentMethod} style={{ flex: 1, padding: '10px', fontSize: '0.85rem' }}>
                                        <ArrowLeft size={14} /> Kembali
                                    </button>
                                    <button className="btn btn-primary" onClick={handleCheckoutQRIS} style={{ flex: 2, padding: '10px', fontSize: '0.9rem', backgroundColor: '#0284c7', borderColor: '#0284c7' }}>
                                        <CheckCircle2 size={16} /> Konfirmasi QRIS
                                    </button>
                                </div>
                            </div>
                        )}

                        {paymentMethod === 'kasbon' && (
                            <div style={{ marginTop: '10px', background: 'rgba(239, 68, 68, 0.04)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#ef4444', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <FileText size={16} /> Pencatatan Kasbon (Hutang)
                                </div>

                                {renderCustomerInputSection(true)}

                                {!selectedCustomer && !newCustName && (
                                    <div style={{ fontSize: '0.72rem', color: '#f59e0b', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                        <AlertCircle size={13} />
                                        <span>Jika nama dikosongkan, nama pelanggan dapat ditambahkan nanti di Kas & Cashflow.</span>
                                    </div>
                                )}

                                {selectedCustomer && (() => {
                                    const custObj = customers.find(c => c.name.toLowerCase() === selectedCustomer.toLowerCase().trim());
                                    if (custObj && (custObj.balance || 0) > 0) {
                                        return (
                                            <div style={{ fontSize: '0.74rem', color: '#10b981', fontWeight: 600, marginBottom: '8px', background: 'rgba(16, 185, 129, 0.1)', padding: '6px 10px', borderRadius: '4px' }}>
                                                Saldo tabungan (+{formatRupiah(custObj.balance)}) otomatis dialokasikan sebagai DP.
                                            </div>
                                        );
                                    }
                                    return null;
                                })()}

                                <div className="form-group" style={{ marginBottom: '8px' }}>
                                    <label style={{ fontSize: '0.75rem' }}>Uang Bayar Awal / DP (Opsional)</label>
                                    <input
                                        type="number"
                                        className="form-control"
                                        placeholder="0 (Isi jika ada bayar DP)"
                                        value={kasbonPayInput}
                                        onChange={(e) => setKasbonPayInput(e.target.value)}
                                        style={{ fontSize: '0.85rem' }}
                                    />
                                </div>

                                <div className="summary-row" style={{ marginTop: '6px', marginBottom: '10px' }}>
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Kekurangan Hutang:</span>
                                    <span style={{ fontWeight: 800, color: '#ef4444' }}>
                                        -{formatRupiah(Math.max(0, cartTotal - (parseInt(kasbonPayInput) || 0)))}
                                    </span>
                                </div>

                                <div style={{ display: 'flex', gap: '6px' }}>
                                    <button className="btn btn-outline" onClick={handleResetPaymentMethod} style={{ flex: 1, padding: '10px', fontSize: '0.85rem' }}>
                                        <ArrowLeft size={14} /> Kembali
                                    </button>
                                    <button className="btn btn-primary" onClick={handleCheckoutKasbon} style={{ flex: 2, padding: '10px', fontSize: '0.85rem', backgroundColor: '#ef4444', borderColor: '#ef4444' }}>
                                        <CheckCircle2 size={16} /> Konfirmasi Kasbon
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-title">
                    <span>Riwayat Transaksi Hari Ini</span>
                </div>
                <div className="table-responsive">
                    <table>
                        <thead>
                            <tr>
                                <th>ID Transaksi</th>
                                <th>Waktu</th>
                                <th>Metode</th>
                                <th>Pelanggan</th>
                                <th>Kasir / Operator</th>
                                <th>Total</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {historyList.length === 0 ? (
                                <tr>
                                    <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>
                                        Belum ada transaksi hari ini.
                                    </td>
                                </tr>
                            ) : (
                                historyList.map(t => {
                                    const isPribadi = t.paymentMethod === 'PRIBADI';
                                    const isKasbon = t.paymentMethod === 'KASBON';
                                    const isQRIS = t.paymentMethod === 'QRIS';
                                    const isLunasKasbon = t.paymentMethod === 'LUNAS_KASBON';

                                    const getBadgeStyle = () => {
                                        if (isKasbon) return { bg: '#ef4444', label: 'KASBON' };
                                        if (isPribadi) return { bg: '#f59e0b', label: 'PRIBADI' };
                                        if (isQRIS) return { bg: '#0284c7', label: 'QRIS' };
                                        if (isLunasKasbon) return { bg: '#8b5cf6', label: 'PELUNASAN' };
                                        return { bg: '#10b981', label: t.paymentMethod || 'CASH' };
                                    };
                                    const badge = getBadgeStyle();
                                    const op = t.operator || t.confirmedBy || 'kasir';

                                    return (
                                        <tr key={t.id} style={{ opacity: t.voided ? 0.4 : 1, textDecoration: t.voided ? 'line-through' : 'none' }}>
                                            <td><strong>#{t.id}</strong></td>
                                            <td>{formatDateString(t.date)}</td>
                                            <td>
                                                <span
                                                    className="badge"
                                                    style={{
                                                        backgroundColor: t.voided ? '#9ca3af' : badge.bg,
                                                        color: 'white',
                                                        padding: '3px 8px'
                                                    }}
                                                >
                                                    {t.voided ? 'VOID' : badge.label}
                                                </span>
                                            </td>
                                            <td>
                                                {isPribadi ? (
                                                    <span style={{ color: '#f59e0b', fontWeight: 700 }}>Pemilik</span>
                                                ) : t.customerName ? (
                                                    <strong>{t.customerName}</strong>
                                                ) : (
                                                    isKasbon ? (
                                                        <span style={{ color: '#ef4444', fontWeight: 600, fontSize: '0.75rem' }}>
                                                            ⚠️ Belum Ada Pelanggan
                                                        </span>
                                                    ) : (
                                                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                                                    )
                                                )}
                                            </td>
                                            <td>
                                                <span className="badge" style={{
                                                    backgroundColor: op === 'admin' ? 'rgba(139, 92, 246, 0.15)' : op === 'pemilik' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                                                    color: op === 'admin' ? '#8b5cf6' : op === 'pemilik' ? '#10b981' : '#3b82f6',
                                                    border: `1px solid ${op === 'admin' ? 'rgba(139, 92, 246, 0.3)' : op === 'pemilik' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`,
                                                    padding: '2px 8px',
                                                    fontSize: '0.72rem',
                                                    fontWeight: 600,
                                                    textTransform: 'capitalize'
                                                }}>
                                                    {op}
                                                </span>
                                            </td>
                                            <td><strong>{isPribadi ? 'Rp 0' : formatRupiah(t.total)}</strong></td>
                                            <td>
                                                {!t.voided && (
                                                    <button
                                                        className="btn btn-danger btn-sm"
                                                        onClick={() => handleVoidTransaction(t.id)}
                                                        style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                                                    >
                                                        Void
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {cart.length > 0 && (
                <div className="mobile-cart-float-bar">
                    <div className="mobile-cart-float-info">
                        <span className="mobile-cart-float-count">{cart.reduce((sum, i) => sum + i.qty, 0)} Item Dipilih</span>
                        <span className="mobile-cart-float-total">{formatRupiah(cartTotal)}</span>
                    </div>
                    <button
                        type="button"
                        className="btn btn-primary mobile-cart-float-btn"
                        onClick={() => {
                            const cartEl = document.querySelector('.pos-cart');
                            if (cartEl) {
                                cartEl.scrollIntoView({ behavior: 'smooth' });
                            }
                        }}
                    >
                        <ShoppingCart size={16} /> Ke Kasir / Bayar
                    </button>
                </div>
            )}
        </div>
    );
}
