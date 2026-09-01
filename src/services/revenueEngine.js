
export function calculateSalesAndRevenue(products = [], transactions = []) {
    const productStats = {};
    products.forEach(p => {
        productStats[p.id] = {
            id: p.id,
            name: p.name,
            cost: p.cost || 0,
            category: p.category || 'Umum',
            stock: p.stock || 0,
            unit: p.unit || 'Pcs',
            soldQty: 0,
            revenue: 0,
            profit: 0
        };
    });

    const validTrxs = transactions.filter(t => !t.voided);

    let totalPribadiCost = 0;

    const customerRepayments = {};
    validTrxs.forEach(t => {
        if (t.paymentMethod === 'LUNAS_KASBON' && t.customerName) {
            const custKey = t.customerName.toLowerCase().trim();
            customerRepayments[custKey] = (customerRepayments[custKey] || 0) + (t.total || t.pay || 0);
        }
    });

    const regularTrxs = [];
    const kasbonTrxsByCustomer = {};

    validTrxs.forEach(t => {
        if (t.paymentMethod === 'LUNAS_KASBON') {
            return;
        }

        if (t.paymentMethod === 'KASBON') {
            const custKey = (t.customerName || 'UNKNOWN_CUSTOMER').toLowerCase().trim();
            if (!kasbonTrxsByCustomer[custKey]) {
                kasbonTrxsByCustomer[custKey] = [];
            }
            kasbonTrxsByCustomer[custKey].push(t);
        } else {
            regularTrxs.push(t);
        }
    });

    regularTrxs.forEach(t => {
        const isPribadi = t.paymentMethod === 'PRIBADI';
        (t.items || []).forEach(item => {
            if (item.id === 'LUNAS_KASBON') return;

            if (!productStats[item.id]) {
                productStats[item.id] = {
                    id: item.id,
                    name: item.name,
                    cost: item.cost || 0,
                    category: 'Lainnya',
                    stock: 0,
                    unit: 'Pcs',
                    soldQty: 0,
                    revenue: 0,
                    profit: 0
                };
            }

            productStats[item.id].soldQty += item.qty;

            if (!isPribadi) {
                const itemRevenue = item.qty * item.price;
                const itemProfit = (item.price - (item.cost || 0)) * item.qty;
                productStats[item.id].revenue += itemRevenue;
                productStats[item.id].profit += itemProfit;
            } else {
                const unitCost = (item.cost !== undefined && item.cost !== null) 
                    ? (Number(item.cost) || 0) 
                    : (Number(productStats[item.id]?.cost) || 0);
                totalPribadiCost += (Number(item.qty) || 0) * unitCost;
            }
        });
    });

    Object.keys(kasbonTrxsByCustomer).forEach(custKey => {
        const customerKasbons = kasbonTrxsByCustomer[custKey];

        customerKasbons.sort((a, b) => new Date(a.date) - new Date(b.date));

        const totalDownPayments = customerKasbons.reduce((sum, t) => sum + (t.pay || 0), 0);
        const totalRepayments = customerRepayments[custKey] || 0;
        let unallocatedMoney = totalDownPayments + totalRepayments;

        customerKasbons.forEach(trx => {
            (trx.items || []).forEach(item => {
                if (item.id === 'LUNAS_KASBON') return;

                if (!productStats[item.id]) {
                    productStats[item.id] = {
                        id: item.id,
                        name: item.name,
                        category: 'Lainnya',
                        stock: 0,
                        unit: 'Pcs',
                        soldQty: 0,
                        revenue: 0,
                        profit: 0
                    };
                }

                productStats[item.id].soldQty += item.qty;

                const itemTotalCost = item.price * item.qty;
                if (item.price > 0 && unallocatedMoney > 0) {
                    const fullyPaidUnits = Math.min(item.qty, Math.floor(unallocatedMoney / item.price));
                    const recognizedRevenue = fullyPaidUnits * item.price;
                    const recognizedProfit = fullyPaidUnits * (item.price - (item.cost || 0));

                    productStats[item.id].revenue += recognizedRevenue;
                    productStats[item.id].profit += recognizedProfit;

                    unallocatedMoney = Math.max(0, unallocatedMoney - itemTotalCost);
                }
            });
        });
    });

    const allProductList = Object.values(productStats).filter(p => p.id !== 'LUNAS_KASBON');

    const totalRevenue = allProductList.reduce((sum, p) => sum + p.revenue, 0);
    const totalProfit = allProductList.reduce((sum, p) => sum + p.profit, 0);
    const totalTrxCount = validTrxs.length;

    const top10Sold = [...allProductList]
        .filter(p => p.soldQty > 0)
        .sort((a, b) => b.soldQty - a.soldQty || b.revenue - a.revenue)
        .slice(0, 10);

    const top10Unsold = [...allProductList]
        .sort((a, b) => a.soldQty - b.soldQty || a.stock - b.stock)
        .slice(0, 10);

    return {
        productStats,
        allProductList,
        top10Sold,
        top10Unsold,
        totalRevenue,
        totalProfit,
        totalTrxCount,
        totalPribadiCost
    };
}
