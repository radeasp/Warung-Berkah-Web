import React, { useState, useEffect } from 'react';
import { Plus, Edit, Trash2, X, Camera } from 'lucide-react';
import { db } from '../services/db';
import { formatRupiah, getCategoryColor } from '../services/formatters';
import BarcodeScannerView from '../components/BarcodeScannerView';
import { killAllCameraStreams } from '../services/cameraManager';

export default function ProductsPage() {
    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [activeCategory, setActiveCategory] = useState(null);
    const [searchQuery, setSearchQuery] = useState("");

    const [showModal, setShowModal] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);
    const [showUpcScanner, setShowUpcScanner] = useState(false);
    const [upcScanWarning, setUpcScanWarning] = useState("");
    const [formData, setFormData] = useState({
        id: "",
        name: "",
        category: "Sembako",
        price: "",
        cost: "",
        margin: "100",
        tierPrices: [],
        stock: "",
        unit: "Bungkus",
        minStock: 5
    });

    useEffect(() => {
        loadData();
        return () => {
            killAllCameraStreams();
        };
    }, []);

    const loadData = () => {
        setProducts(db.getProducts());
        setCategories(db.getCategories());
    };

    const handleSelectCategoryBox = (catName) => {
        setActiveCategory(catName);
    };

    const handleBackToCategories = () => {
        setActiveCategory(null);
    };

    const openAddModal = () => {
        setEditingProduct(null);
        setUpcScanWarning('');
        setFormData({
            id: `PRD${String(products.length + 1).padStart(3, '0')}`,
            upc: `PRD${String(products.length + 1).padStart(3, '0')}`,
            name: "",
            category: activeCategory && activeCategory !== "Semua" && activeCategory !== "Menipis" ? activeCategory : "Sembako",
            price: "",
            cost: "",
            margin: "20",
            tierPrices: [],
            stock: "",
            unit: "Bungkus",
            minStock: 5
        });
        setShowModal(true);
    };

    const openEditModal = (product) => {
        setEditingProduct(product);
        setUpcScanWarning('');
        const costNum = parseFloat(product.cost) || 0;
        const priceNum = parseFloat(product.price) || 0;
        const calculatedMargin = costNum > 0 && priceNum > 0 ? Number((((priceNum / costNum) - 1) * 100).toFixed(2)) : 0;

        const tiers = (product.tierPrices || []).map(t => {
            const tQty = parseInt(t.minQty) || 2;
            const tPrice = parseFloat(t.price) || 0;
            const bundleCost = costNum * tQty;
            const tMargin = bundleCost > 0 && tPrice > 0 ? Number((((tPrice / bundleCost) - 1) * 100).toFixed(2)) : (t.margin || 0);
            return {
                minQty: tQty,
                price: t.price || '',
                margin: tMargin
            };
        });

        setFormData({
            ...product,
            upc: product.upc || product.id,
            margin: calculatedMargin.toString(),
            tierPrices: tiers
        });
        setShowModal(true);
    };

    const handleUpcScanned = (scannedCode) => {
        if (!scannedCode) return;
        const code = String(scannedCode).trim();

        const normalize = (s) => String(s || '').trim().toLowerCase();
        const noZeroes = (s) => normalize(s).replace(/^0+/, '');
        const normCode = normalize(code);
        const noZeroCode = noZeroes(code);

        const duplicate = products.find(p => {
            const pId = normalize(p.id);
            const pUpc = normalize(p.upc);
            const isMatch = (
                pId === normCode ||
                pUpc === normCode ||
                (noZeroCode && noZeroes(p.id) === noZeroCode) ||
                (noZeroCode && noZeroes(p.upc) === noZeroCode)
            );
            return isMatch;
        });

        if (duplicate && (!editingProduct || duplicate.id !== editingProduct.id)) {
            setUpcScanWarning(`Perhatian: Kode Barcode "${code}" sudah terdaftar pada produk "${duplicate.name}" (Kategori: ${duplicate.category})! Silakan gunakan barcode lain.`);
            return;
        }

        setFormData(prev => ({
            ...prev,
            id: code,
            upc: code
        }));
        setUpcScanWarning('');
        setShowUpcScanner(false);
    };

    const handleCostChange = (newCostVal) => {
        const costNum = parseFloat(newCostVal) || 0;
        const marginNum = parseFloat(formData.margin) || 0;
        let newPrice = formData.price;
        if (costNum > 0) {
            newPrice = Math.round(costNum * (1 + (marginNum / 100))).toString();
        }

        const updatedTiers = (formData.tierPrices || []).map(t => {
            const tQty = parseInt(t.minQty) || 2;
            const tMarginNum = parseFloat(t.margin) || 0;
            const bundleCost = costNum * tQty;
            const updatedTPrice = bundleCost > 0 ? Math.round(bundleCost * (1 + (tMarginNum / 100))).toString() : t.price;
            return {
                ...t,
                price: updatedTPrice
            };
        });

        setFormData(prev => ({
            ...prev,
            cost: newCostVal,
            price: newPrice,
            tierPrices: updatedTiers
        }));
    };

    const handleMarginChange = (newMarginVal) => {
        const marginNum = parseFloat(newMarginVal) || 0;
        const costNum = parseFloat(formData.cost) || 0;
        let newPrice = formData.price;
        if (costNum > 0) {
            newPrice = Math.round(costNum * (1 + (marginNum / 100))).toString();
        }

        setFormData(prev => ({
            ...prev,
            margin: newMarginVal,
            price: newPrice
        }));
    };

    const handlePriceChange = (newPriceVal) => {
        const priceNum = parseFloat(newPriceVal) || 0;
        const costNum = parseFloat(formData.cost) || 0;
        let newMargin = formData.margin;
        if (costNum > 0 && priceNum > 0) {
            newMargin = Number((((priceNum / costNum) - 1) * 100).toFixed(2)).toString();
        }

        setFormData(prev => ({
            ...prev,
            price: newPriceVal,
            margin: newMargin
        }));
    };

    const handleAddTier = () => {
        const costNum = parseFloat(formData.cost) || 0;
        const regMarginNum = parseFloat(formData.margin) || 0;
        const defaultQty = (formData.tierPrices.length + 1) * 2;
        const bundleCost = costNum * defaultQty;
        const defaultPrice = bundleCost > 0 ? Math.round(bundleCost * (1 + (regMarginNum / 100))).toString() : '';

        const newTier = {
            minQty: defaultQty,
            price: defaultPrice,
            margin: regMarginNum.toString()
        };

        setFormData(prev => ({
            ...prev,
            tierPrices: [...(prev.tierPrices || []), newTier]
        }));
    };

    const handleTierQtyChange = (index, qtyVal) => {
        const qNum = parseInt(qtyVal) || 1;
        const costNum = parseFloat(formData.cost) || 0;
        const tMarginNum = parseFloat(formData.tierPrices[index]?.margin) || 0;
        const bundleCost = costNum * qNum;
        const updatedPrice = bundleCost > 0 ? Math.round(bundleCost * (1 + (tMarginNum / 100))).toString() : formData.tierPrices[index]?.price;

        setFormData(prev => {
            const updated = [...(prev.tierPrices || [])];
            updated[index] = { ...updated[index], minQty: qtyVal, price: updatedPrice };
            return { ...prev, tierPrices: updated };
        });
    };

    const handleTierPriceChange = (index, priceVal) => {
        const pNum = parseFloat(priceVal) || 0;
        const costNum = parseFloat(formData.cost) || 0;
        const tQty = parseInt(formData.tierPrices[index]?.minQty) || 2;
        const bundleCost = costNum * tQty;
        let tMargin = formData.tierPrices[index]?.margin || 0;
        if (bundleCost > 0 && pNum > 0) {
            tMargin = Number((((pNum / bundleCost) - 1) * 100).toFixed(2)).toString();
        }

        setFormData(prev => {
            const updated = [...(prev.tierPrices || [])];
            updated[index] = { ...updated[index], price: priceVal, margin: tMargin };
            return { ...prev, tierPrices: updated };
        });
    };

    const handleTierMarginChange = (index, marginVal) => {
        const mNum = parseFloat(marginVal) || 0;
        const costNum = parseFloat(formData.cost) || 0;
        const tQty = parseInt(formData.tierPrices[index]?.minQty) || 2;
        const bundleCost = costNum * tQty;
        let tPrice = formData.tierPrices[index]?.price || '';
        if (bundleCost > 0) {
            tPrice = Math.round(bundleCost * (1 + (mNum / 100))).toString();
        }

        setFormData(prev => {
            const updated = [...(prev.tierPrices || [])];
            updated[index] = { ...updated[index], margin: marginVal, price: tPrice };
            return { ...prev, tierPrices: updated };
        });
    };

    const handleRemoveTier = (index) => {
        setFormData(prev => ({
            ...prev,
            tierPrices: (prev.tierPrices || []).filter((_, i) => i !== index)
        }));
    };

    const handleDelete = (id) => {
        if (window.confirm("Apakah Anda yakin ingin menghapus produk ini?")) {
            const updated = products.filter(p => p.id !== id);
            db.saveProducts(updated);
            setProducts(updated);
        }
    };

    const handleSaveForm = (e) => {
        e.preventDefault();
        if (!formData.name || !formData.price || !formData.stock) {
            alert("Harap isi semua bidang wajib!");
            return;
        }

        const numericPrice = parseInt(formData.price) || 0;
        const numericCost = parseInt(formData.cost) || 0;
        const numericStock = parseInt(formData.stock) || 0;
        const numericMinStock = parseInt(formData.minStock) || 0;

        const cleanTiers = (formData.tierPrices || [])
            .filter(t => parseInt(t.minQty) > 1 && parseInt(t.price) > 0)
            .map(t => ({
                minQty: parseInt(t.minQty),
                price: parseInt(t.price),
                margin: parseFloat(t.margin) || 0
            }))
            .sort((a, b) => a.minQty - b.minQty);

        const prodToSave = {
            id: formData.id,
            upc: formData.upc || formData.id,
            name: formData.name,
            category: formData.category,
            price: numericPrice,
            cost: numericCost,
            stock: numericStock,
            unit: formData.unit || 'Bungkus',
            minStock: numericMinStock,
            tierPrices: cleanTiers
        };

        let updated;
        if (editingProduct) {
            updated = products.map(p => p.id === editingProduct.id ? prodToSave : p);
        } else {
            updated = [prodToSave, ...products];
        }

        db.saveProducts(updated);
        setProducts(updated);
        setShowModal(false);
    };

    const displayProducts = products.filter(p => {
        let matchesCat = true;
        if (activeCategory === "Menipis") {
            matchesCat = p.stock <= p.minStock;
        } else if (activeCategory && activeCategory !== "Semua") {
            matchesCat = p.category === activeCategory;
        }
        const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.id.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesCat && matchesSearch;
    });

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {activeCategory === null ? (
                <div className="card">
                    <div className="card-title">
                        <span>Pilih Kategori Produk</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '10px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
                            <div
                                className="card card-action"
                                style={{ padding: '20px', cursor: 'pointer', borderColor: 'var(--color-primary)' }}
                                onClick={() => handleSelectCategoryBox("Semua")}
                            >
                                <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--color-primary)' }}>Semua Produk</div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                    Lihat seluruh stok {products.length} barang
                                </div>
                            </div>

                            <div
                                className="card card-action"
                                style={{ padding: '20px', cursor: 'pointer', borderColor: 'var(--color-danger)' }}
                                onClick={() => handleSelectCategoryBox("Menipis")}
                            >
                                <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--color-danger)' }}>Stok Produk Menipis</div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                    {products.filter(p => p.stock <= p.minStock).length} produk hampir habis
                                </div>
                            </div>
                        </div>

                        <div className="category-grid-select-bottom">
                            {categories.map((cat, idx) => {
                                const catName = typeof cat === 'object' ? cat.name : cat;
                                const catColor = getCategoryColor(catName);
                                const count = products.filter(p => p.category === catName).length;
                                return (
                                    <div
                                        key={idx}
                                        className="card card-action"
                                        style={{ padding: '16px', cursor: 'pointer', borderTop: `4px solid ${catColor}` }}
                                        onClick={() => handleSelectCategoryBox(catName)}
                                    >
                                        <span className="badge" style={{ backgroundColor: catColor, color: 'white', fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px' }}>
                                            {catName}
                                        </span>
                                        <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-main)', marginTop: '8px' }}>
                                            {catName}
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                            {count} Barang
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <button className="btn btn-outline btn-sm" onClick={handleBackToCategories}>
                                &larr; Pilih Kategori
                            </button>
                            <h3 style={{ margin: 0, fontSize: '1.1rem' }}>
                                Kategori: <span style={{ color: 'var(--color-primary)' }}>{activeCategory}</span>
                            </h3>
                        </div>

                        <div style={{ display: 'flex', gap: '10px', flex: 1, maxWidth: '500px', justifyContent: 'flex-end' }}>
                            <input
                                type="text"
                                className="form-control"
                                placeholder="Cari Nama / UPC produk..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                style={{ maxWidth: '240px' }}
                            />
                            <button className="btn btn-primary" onClick={openAddModal}>
                                <Plus size={16} /> Tambah Produk
                            </button>
                        </div>
                    </div>

                    <div className="table-responsive">
                        <table>
                            <thead>
                                <tr>
                                    <th>Kode UPC</th>
                                    <th>Nama Produk</th>
                                    <th>Kategori</th>
                                    <th>Harga Jual</th>
                                    <th>Modal</th>
                                    <th>Stok</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {displayProducts.length === 0 ? (
                                    <tr>
                                        <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '30px' }}>
                                            Tidak ada produk dalam kategori ini.
                                        </td>
                                    </tr>
                                ) : (
                                    displayProducts.map(p => {
                                        const isLow = p.stock <= p.minStock;
                                        const catColor = getCategoryColor(p.category);
                                        return (
                                            <tr key={p.id}>
                                                <td><strong>{p.id}</strong></td>
                                                <td>
                                                    <div>
                                                        <strong>{p.name}</strong>
                                                        {p.tierPrices && p.tierPrices.length > 0 && (
                                                            <div style={{ fontSize: '0.7rem', color: '#10b981', fontWeight: 600 }}>
                                                                {p.tierPrices.map(t => `${t.minQty} pcs = ${formatRupiah(t.price)}`).join(', ')}
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="badge" style={{ backgroundColor: catColor, color: 'white' }}>
                                                        {p.category}
                                                    </span>
                                                </td>
                                                <td><strong>{formatRupiah(p.price)}</strong></td>
                                                <td style={{ color: 'var(--text-muted)' }}>{formatRupiah(p.cost)}</td>
                                                <td>
                                                    <strong style={{ color: isLow ? 'var(--color-danger)' : 'inherit' }}>
                                                        {p.stock} {p.unit}
                                                    </strong>
                                                </td>
                                                <td>
                                                    <div style={{ display: 'flex', gap: '4px' }}>
                                                        <button className="btn btn-outline btn-sm" onClick={() => openEditModal(p)} style={{ padding: '4px 8px' }}>
                                                            <Edit size={14} />
                                                        </button>
                                                        <button className="btn btn-danger btn-sm" onClick={() => handleDelete(p.id)} style={{ padding: '4px 8px' }}>
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {showModal && (
                <div className="modal active">
                    <div className="modal-container" style={{ maxWidth: '820px' }}>
                        <div className="modal-header">
                            <span className="modal-title">{editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}</span>
                            <button className="close-btn" onClick={() => setShowModal(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveForm}>
                            <div className="modal-body" style={{ maxHeight: 'calc(90vh - 130px)', overflowY: 'auto' }}>
                                <div className="product-form-split-grid">
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                        <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--color-primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                                            Informasi & Stok Barang
                                        </div>

                                        <div className="form-group" style={{ marginBottom: 0 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                                <label style={{ margin: 0, fontWeight: 600, fontSize: '0.85rem' }}>Kode UPC Produk</label>
                                                <button
                                                    type="button"
                                                    className="btn btn-outline btn-sm"
                                                    onClick={() => {
                                                        setUpcScanWarning('');
                                                        setShowUpcScanner(true);
                                                    }}
                                                    style={{
                                                        fontSize: '0.75rem',
                                                        padding: '2px 10px',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '5px',
                                                        borderColor: 'var(--color-primary)',
                                                        color: 'var(--color-primary)'
                                                    }}
                                                >
                                                    <Camera size={13} /> Pindai
                                                </button>
                                            </div>
                                            <input
                                                type="text"
                                                className="form-control"
                                                placeholder="Contoh: 8999909001234 atau PRD001"
                                                value={formData.id}
                                                onChange={(e) => setFormData({ ...formData, id: e.target.value, upc: e.target.value })}
                                                required
                                            />
                                        </div>

                                        <div className="form-group" style={{ marginBottom: 0 }}>
                                            <label>Nama Produk</label>
                                            <input
                                                type="text"
                                                className="form-control"
                                                value={formData.name}
                                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                                required
                                            />
                                        </div>

                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label>Kategori</label>
                                                <select
                                                    className="form-control"
                                                    value={formData.category}
                                                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                                >
                                                    {categories.map((c, idx) => {
                                                        const name = typeof c === 'object' ? c.name : c;
                                                        return <option key={idx} value={name}>{name}</option>;
                                                    })}
                                                </select>
                                            </div>
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label>Satuan Unit</label>
                                                <input
                                                    type="text"
                                                    className="form-control"
                                                    value={formData.unit}
                                                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                                                />
                                            </div>
                                        </div>

                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label>Jumlah Stok</label>
                                                <input
                                                    type="number"
                                                    className="form-control"
                                                    value={formData.stock}
                                                    onChange={(e) => setFormData({ ...formData, stock: e.target.value })}
                                                    required
                                                />
                                            </div>
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label>Ambang Bawah Stok</label>
                                                <input
                                                    type="number"
                                                    className="form-control"
                                                    value={formData.minStock}
                                                    onChange={(e) => setFormData({ ...formData, minStock: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                        <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--color-primary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                                            Penetapan Harga & Margin Keuntungan
                                        </div>

                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label>Harga Modal (Rp)</label>
                                                <input
                                                    type="number"
                                                    className="form-control"
                                                    placeholder="0"
                                                    value={formData.cost}
                                                    onChange={(e) => handleCostChange(e.target.value)}
                                                />
                                            </div>
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label>Margin Keuntungan (%)</label>
                                                <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                                                    <input
                                                        type="number"
                                                        step="0.1"
                                                        className="form-control"
                                                        placeholder="100"
                                                        value={formData.margin}
                                                        onChange={(e) => handleMarginChange(e.target.value)}
                                                        style={{ paddingRight: '28px' }}
                                                    />
                                                    <span style={{ position: 'absolute', right: '10px', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.85rem' }}>%</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="form-group" style={{ marginBottom: 0 }}>
                                            <label>Harga Jual Satuan (Rp)</label>
                                            <input
                                                type="number"
                                                className="form-control"
                                                placeholder="0"
                                                value={formData.price}
                                                onChange={(e) => handlePriceChange(e.target.value)}
                                                style={{ fontWeight: 700, color: 'var(--color-primary)', fontSize: '1.05rem' }}
                                                required
                                            />
                                        </div>

                                        <div style={{ background: 'rgba(255, 255, 255, 0.02)', border: '1px dashed var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '12px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-main)' }}>
                                                    Harga Jual Khusus:
                                                </label>
                                                <button
                                                    type="button"
                                                    className="btn btn-outline btn-sm"
                                                    onClick={handleAddTier}
                                                    style={{ fontSize: '0.72rem', padding: '3px 8px' }}
                                                >
                                                    <Plus size={13} /> Tambah
                                                </button>
                                            </div>

                                            {(formData.tierPrices || []).length === 0 ? (
                                                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', textAlign: 'center', padding: '10px 6px', lineHeight: '1.4' }}>
                                                    Belum ada harga khusus.<br />Klik "Tambah" untuk menambahkan.
                                                </div>
                                            ) : (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto', paddingRight: '2px' }}>
                                                    {formData.tierPrices.map((tier, idx) => (
                                                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr 1.2fr 32px', gap: '6px', alignItems: 'center' }}>
                                                            <div>
                                                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Kelipatan (Qty)</span>
                                                                <input
                                                                    type="number"
                                                                    min="2"
                                                                    className="form-control"
                                                                    placeholder="2"
                                                                    value={tier.minQty}
                                                                    onChange={(e) => handleTierQtyChange(idx, e.target.value)}
                                                                    style={{ padding: '5px 6px', fontSize: '0.8rem' }}
                                                                />
                                                            </div>
                                                            <div>
                                                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Harga Paket (Rp)</span>
                                                                <input
                                                                    type="number"
                                                                    className="form-control"
                                                                    placeholder="0"
                                                                    value={tier.price}
                                                                    onChange={(e) => handleTierPriceChange(idx, e.target.value)}
                                                                    style={{ padding: '5px 6px', fontSize: '0.8rem', fontWeight: 600, color: '#10b981' }}
                                                                />
                                                            </div>
                                                            <div>
                                                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Margin Khusus (%)</span>
                                                                <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                                                                    <input
                                                                        type="number"
                                                                        step="0.1"
                                                                        className="form-control"
                                                                        placeholder="0"
                                                                        value={tier.margin}
                                                                        onChange={(e) => handleTierMarginChange(idx, e.target.value)}
                                                                        style={{ padding: '5px 18px 5px 6px', fontSize: '0.8rem' }}
                                                                    />
                                                                    <span style={{ position: 'absolute', right: '5px', color: 'var(--text-muted)', fontSize: '0.72rem' }}>%</span>
                                                                </div>
                                                            </div>
                                                            <div style={{ paddingTop: '14px' }}>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-outline btn-sm"
                                                                    onClick={() => handleRemoveTier(idx)}
                                                                    style={{ padding: '5px', color: '#ef4444', borderColor: '#ef4444' }}
                                                                    title="Hapus Tier"
                                                                >
                                                                    <Trash2 size={13} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="modal-footer">
                                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Batal</button>
                                <button type="submit" className="btn btn-primary">Simpan Produk</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showUpcScanner && (
                <div className="modal active" style={{ zIndex: 1100 }}>
                    <div className="modal-container" style={{ maxWidth: '480px', padding: 0, overflow: 'hidden', background: '#090d16', border: '1px solid var(--border-color)' }}>
                        {upcScanWarning && (
                            <div style={{
                                padding: '10px 14px',
                                margin: '12px 12px 0 12px',
                                borderRadius: 'var(--radius-md)',
                                fontSize: '0.82rem',
                                background: 'rgba(239, 68, 68, 0.15)',
                                color: '#ef4444',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                lineHeight: 1.4,
                                animation: 'fadeIn 0.2s ease-in-out'
                            }}>
                                {upcScanWarning}
                            </div>
                        )}
                        <BarcodeScannerView
                            isModal={true}
                            onScanSuccess={handleUpcScanned}
                            onClose={() => {
                                killAllCameraStreams();
                                setShowUpcScanner(false);
                            }}
                            title="Pindai Barcode Produk"
                            subtitle="Arahkan kamera ke barcode produk untuk mengisi kolom Kode UPC"
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
