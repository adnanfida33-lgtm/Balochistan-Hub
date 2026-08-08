// Balochistan Distribution Business - Central JS Controller

// Global App State
let appData = null;

// API Paths (Relative to support both local and cloud deployment)
const API_GET_DATA = "/api/data";
const API_POST_ENTRY = "/api/entry";
const API_UPDATE_SHIPMENT = "/api/shipment/status";

// Initialize Page when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
    initClock();
    initNavigation();
    initModal();
    fetchAndRenderData();
});

// 1. Dynamic Clock (Balochistan / PK Time - UTC+5)
function initClock() {
    const clockEl = document.getElementById("live-clock");
    if (!clockEl) return;
    
    const updateTime = () => {
        const options = {
            timeZone: "Asia/Karachi",
            hour12: true,
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            year: "numeric",
            month: "short",
            day: "2-digit"
        };
        const formatter = new Intl.DateTimeFormat([], options);
        clockEl.innerText = formatter.format(new Date());
    };
    
    updateTime();
    setInterval(updateTime, 1000);
}

// 2. Navigation Highlights (Multi-page Setup)
function initNavigation() {
    const path = window.location.pathname;
    const filename = path.split("/").pop() || "index.html";
    
    const links = document.querySelectorAll(".sidebar-item, .sidebar-link");
    links.forEach(link => {
        const href = link.getAttribute("href");
        if (href === filename || (filename === "index.html" && href === "/")) {
            link.classList.add("active");
        } else {
            link.classList.remove("active");
        }
    });
}

// 3. Global Modal Controller ("New Entry" Form Workflow)
function initModal() {
    const newEntryBtn = document.getElementById("new-entry-btn");
    const modalEl = document.getElementById("entry-modal");
    const closeModalBtn = document.getElementById("close-modal-btn");
    const formTypeSelect = document.getElementById("form-type-select");
    
    if (!modalEl) return;
    
    // Toggle Modal
    if (newEntryBtn) {
        newEntryBtn.addEventListener("click", () => {
            modalEl.classList.remove("hidden");
            modalEl.classList.add("flex");
            populateProductDropdowns();
        });
    }
    
    if (closeModalBtn) {
        closeModalBtn.addEventListener("click", () => {
            modalEl.classList.add("hidden");
            modalEl.classList.remove("flex");
        });
    }
    
    // Form Selection
    if (formTypeSelect) {
        formTypeSelect.addEventListener("change", (e) => {
            const type = e.target.value;
            document.getElementById("procurement-form-fields").classList.add("hidden");
            document.getElementById("sale-form-fields").classList.add("hidden");
            document.getElementById("shipment-form-fields").classList.add("hidden");
            
            if (type === "procurement") {
                document.getElementById("procurement-form-fields").classList.remove("hidden");
            } else if (type === "sale") {
                document.getElementById("sale-form-fields").classList.remove("hidden");
            } else if (type === "shipment") {
                document.getElementById("shipment-form-fields").classList.remove("hidden");
            }
        });
    }
    
    // Submit Button Handler
    const entryForm = document.getElementById("entry-form");
    if (entryForm) {
        entryForm.addEventListener("submit", handleFormSubmit);
    }
}

// Populate product selection elements
function populateProductDropdowns() {
    if (!appData || !appData.products) return;
    
    const dropdowns = [
        "procurement-product-select",
        "sale-product-select",
        "shipment-product-select"
    ];
    
    dropdowns.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.innerHTML = ""; // Clear existing
            appData.products.forEach(p => {
                const opt = document.createElement("option");
                opt.value = p.Unique_ID;
                opt.innerText = `${p.Unique_ID} - ${p.Item_Name} (${p.Unit_Type})`;
                el.appendChild(opt);
            });
        }
    });
}

// Form Submission Handler
async function handleFormSubmit(e) {
    e.preventDefault();
    const type = document.getElementById("form-type-select").value;
    let data = {};
    
    if (type === "procurement") {
        data = {
            product_ref: document.getElementById("procurement-product-select").value,
            purchase_qty: parseFloat(document.getElementById("procurement-qty").value),
            unit_cost: parseFloat(document.getElementById("procurement-cost").value),
            source_district: "Panjgur",
            date_received: new Date().toISOString().split("T")[0]
        };
    } else if (type === "sale") {
        data = {
            product_ref: document.getElementById("sale-product-select").value,
            selling_qty: parseFloat(document.getElementById("sale-qty").value),
            selling_price: parseFloat(document.getElementById("sale-price").value),
            customer_name: document.getElementById("sale-customer").value || "Walk-in Customer",
            date_sold: new Date().toISOString().split("T")[0]
        };
    } else if (type === "shipment") {
        data = {
            product_ref: document.getElementById("shipment-product-select").value,
            quantity: parseFloat(document.getElementById("shipment-qty").value),
            transport_cost: parseFloat(document.getElementById("shipment-cost").value || 0),
            driver_name: document.getElementById("shipment-driver").value || "Unassigned",
            shipment_status: "Pending",
            date: new Date().toISOString().split("T")[0]
        };
    }
    
    try {
        const res = await fetch(API_POST_ENTRY, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type, data })
        });
        
        if (!res.ok) throw new Error("Backend save failed");
        
        const result = await res.json();
        alert(`Entry saved successfully! Assigned ID: ${result.id}`);
        
        // Close modal
        document.getElementById("entry-modal").classList.add("hidden");
        document.getElementById("entry-modal").classList.remove("flex");
        
        // Reset form
        e.target.reset();
        
        // Reload data
        fetchAndRenderData();
    } catch (err) {
        console.error(err);
        alert("Error saving transaction. Check terminal connection.");
    }
}

// 4. Data Sync and Routing Engine
async function fetchAndRenderData() {
    try {
        showLoading(true);
        const res = await fetch(API_GET_DATA);
        if (!res.ok) throw new Error("Failed to load records");
        appData = await res.json();
        
        // Bind export PDF click
        const pdfBtn = document.getElementById("pdf-report-btn");
        if (pdfBtn) {
            pdfBtn.onclick = () => exportPDFReport();
        }
        
        // Render content based on current page filename
        const path = window.location.pathname;
        const filename = path.split("/").pop() || "index.html";
        
        if (filename === "index.html" || filename === "" || path === "/") {
            renderDashboard();
        } else if (filename === "inventory.html") {
            renderInventory();
        } else if (filename === "sales.html") {
            renderSales();
        } else if (filename === "logistics.html") {
            renderLogistics();
        } else if (filename === "catalog.html") {
            renderCatalog();
        }
        
        showLoading(false);
    } catch (err) {
        console.error(err);
        showLoading(false);
        const errBanner = document.getElementById("error-banner");
        if (errBanner) errBanner.classList.remove("hidden");
    }
}

function showLoading(show) {
    const loader = document.getElementById("loading-overlay");
    if (loader) {
        if (show) loader.classList.remove("hidden");
        else loader.classList.add("hidden");
    }
}

// Format numbers as PKR currency
function formatCurrency(val) {
    return new Intl.NumberFormat('en-PK', {
        style: 'currency',
        currency: 'PKR',
        maximumFractionDigits: 0
    }).format(val || 0);
}

// 5. Dashboard View Setup
let salesChart = null;
let stockChart = null;

function renderDashboard() {
    if (!appData || !appData.dashboard) return;
    const db = appData.dashboard;
    
    // Core KPIs
    document.getElementById("kpi-sales").innerText = formatCurrency(db.total_revenue);
    document.getElementById("kpi-profit").innerText = formatCurrency(db.total_net_profit);
    document.getElementById("kpi-valuation").innerText = formatCurrency(db.total_procurement_cost);
    
    // Active Shipments count
    const activeShipments = (db.shipment_stats["Pending"] || 0) + (db.shipment_stats["In Transit"] || 0);
    document.getElementById("kpi-shipments").innerText = activeShipments;
    
    // Render charts
    renderDashboardCharts(db);
    
    // Render Recent Sales List (max 8 rows)
    const tbody = document.getElementById("recent-sales-tbody");
    if (tbody) {
        tbody.innerHTML = "";
        
        // Take latest sales entries
        const salesList = [...appData.sales].reverse().slice(0, 8);
        if (salesList.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" class="text-center py-8 text-gray-500">No sales transactions logged.</td></tr>`;
            return;
        }
        
        salesList.forEach(sale => {
            const tr = document.createElement("tr");
            tr.className = "data-row text-sm text-gray-300 border-b border-gray-800/50";
            tr.innerHTML = `
                <td class="px-6 py-4 whitespace-nowrap text-cyan-400 font-mono">${sale.Unique_ID}</td>
                <td class="px-6 py-4 whitespace-nowrap">${sale.Date_Sold}</td>
                <td class="px-6 py-4 whitespace-nowrap font-medium text-white">${sale.Item_Name}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono">${sale.Selling_Qty}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono">${formatCurrency(sale.Revenue)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono text-emerald-400">${formatCurrency(sale.Net_Profit)}</td>
            `;
            tbody.appendChild(tr);
        });
    }
}

function renderDashboardCharts(db) {
    // 1. Sales vs profit trend
    const salesCtx = document.getElementById("salesTrendChart");
    if (salesCtx) {
        if (salesChart) salesChart.destroy();
        
        // Aggregate sales by date
        const salesByDate = {};
        const profitByDate = {};
        
        // Sort sales chronologically
        const sortedSales = [...appData.sales].sort((a, b) => new Date(a.Date_Sold) - new Date(b.Date_Sold));
        
        sortedSales.forEach(s => {
            const date = s.Date_Sold;
            salesByDate[date] = (salesByDate[date] || 0) + parseFloat(s.Revenue || 0);
            profitByDate[date] = (profitByDate[date] || 0) + parseFloat(s.Net_Profit || 0);
        });
        
        const labels = Object.keys(salesByDate);
        const salesData = Object.values(salesByDate);
        const profitData = Object.values(profitByDate);
        
        salesChart = new Chart(salesCtx, {
            type: 'line',
            data: {
                labels: labels.length ? labels : ['No Data'],
                datasets: [
                    {
                        label: 'Revenue',
                        data: salesData.length ? salesData : [0],
                        borderColor: '#3b82f6',
                        backgroundColor: 'rgba(59, 130, 246, 0.1)',
                        tension: 0.3,
                        fill: true
                    },
                    {
                        label: 'Net Profit',
                        data: profitData.length ? profitData : [0],
                        borderColor: '#10b981',
                        backgroundColor: 'rgba(16, 185, 129, 0.1)',
                        tension: 0.3,
                        fill: true
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: '#9ca3af' } }
                },
                scales: {
                    x: { grid: { color: 'rgba(31,41,55,0.2)' }, ticks: { color: '#9ca3af' } },
                    y: { grid: { color: 'rgba(31,41,55,0.2)' }, ticks: { color: '#9ca3af' } }
                }
            }
        });
    }

    // 2. Stock levels per product
    const stockCtx = document.getElementById("stockLevelChart");
    if (stockCtx) {
        if (stockChart) stockChart.destroy();
        
        const labels = db.stock_levels.map(s => s.Item_Name);
        const values = db.stock_levels.map(s => s.Stock_Balance);
        
        stockChart = new Chart(stockCtx, {
            type: 'bar',
            data: {
                labels: labels.length ? labels : ['No Data'],
                datasets: [{
                    label: 'Stock Balance',
                    data: values.length ? values : [0],
                    backgroundColor: 'rgba(6, 182, 212, 0.55)',
                    borderColor: '#06b6d4',
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    x: { grid: { color: 'rgba(31,41,55,0.2)' }, ticks: { color: '#9ca3af' } },
                    y: { grid: { color: 'rgba(31,41,55,0.2)' }, ticks: { color: '#9ca3af' } }
                }
            }
        });
    }
}

// 6. Inventory View Setup
function renderInventory() {
    const tbody = document.getElementById("inventory-tbody");
    if (!tbody) return;
    
    const searchInput = document.getElementById("inventory-search");
    const categorySelect = document.getElementById("inventory-category-filter");
    
    // Fill category choices dynamically
    if (categorySelect && categorySelect.options.length <= 1) {
        const categories = [...new Set(appData.inventory.map(i => i.Category))];
        categories.forEach(c => {
            const opt = document.createElement("option");
            opt.value = c;
            opt.innerText = c;
            categorySelect.appendChild(opt);
        });
    }
    
    const drawTable = () => {
        tbody.innerHTML = "";
        const search = searchInput ? searchInput.value.toLowerCase() : "";
        const category = categorySelect ? categorySelect.value : "";
        
        const filtered = appData.inventory.filter(row => {
            const matchSearch = 
                row.Unique_ID.toLowerCase().includes(search) || 
                row.Item_Name.toLowerCase().includes(search) ||
                row.Product_Ref.toLowerCase().includes(search);
            const matchCategory = !category || row.Category === category;
            return matchSearch && matchCategory;
        });
        
        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center py-12 text-gray-500">No matching procurement records found.</td></tr>`;
            return;
        }
        
        filtered.forEach(row => {
            const isLowStock = parseFloat(row.Stock_Balance || 0) < 5;
            const stockDisplay = isLowStock 
                ? `<div class="flex items-center justify-center gap-1.5"><span class="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-red-500/20 text-red-400 border border-red-500/30 low-stock-alert">Low Stock</span><span class="text-rose-500 font-bold font-mono">${row.Stock_Balance}</span></div>`
                : `<span class="text-emerald-400 font-mono font-bold">${row.Stock_Balance}</span>`;
            
            const tr = document.createElement("tr");
            tr.className = "data-row text-sm text-gray-300 border-b border-gray-800/50";
            tr.innerHTML = `
                <td class="px-6 py-4 whitespace-nowrap text-cyan-400 font-mono">${row.Unique_ID}</td>
                <td class="px-6 py-4 whitespace-nowrap text-gray-400 font-mono">${row.Product_Ref}</td>
                <td class="px-6 py-4 whitespace-nowrap font-medium text-white">${row.Item_Name}</td>
                <td class="px-6 py-4 whitespace-nowrap"><span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-800 text-gray-300 border border-gray-700">${row.Category}</span></td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono">${row.Purchase_Qty}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono">${formatCurrency(row.Unit_Cost)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono font-semibold text-cyan-400">${formatCurrency(row.Total_Cost)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-center">${stockDisplay}</td>
            `;
            tbody.appendChild(tr);
        });
    };
    
    // Bind search and filter
    if (searchInput) searchInput.addEventListener("input", drawTable);
    if (categorySelect) categorySelect.addEventListener("change", drawTable);
    
    drawTable();
}

// 7. Sales Tracker View Setup
function renderSales() {
    const tbody = document.getElementById("sales-tbody");
    if (!tbody) return;
    
    const searchInput = document.getElementById("sales-search");
    
    const drawTable = () => {
        tbody.innerHTML = "";
        const search = searchInput ? searchInput.value.toLowerCase() : "";
        
        const filtered = appData.sales.filter(row => {
            return (
                row.Unique_ID.toLowerCase().includes(search) || 
                row.Item_Name.toLowerCase().includes(search) ||
                row.Customer_Name.toLowerCase().includes(search)
            );
        });
        
        let sumRevenue = 0;
        let sumProfit = 0;
        
        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center py-12 text-gray-500">No sales transactions logged.</td></tr>`;
            document.getElementById("sum-revenue").innerText = formatCurrency(0);
            document.getElementById("sum-profit").innerText = formatCurrency(0);
            return;
        }
        
        filtered.forEach(row => {
            sumRevenue += parseFloat(row.Revenue || 0);
            sumProfit += parseFloat(row.Net_Profit || 0);
            
            const tr = document.createElement("tr");
            tr.className = "data-row text-sm text-gray-300 border-b border-gray-800/50";
            tr.innerHTML = `
                <td class="px-6 py-4 whitespace-nowrap text-cyan-400 font-mono">${row.Unique_ID}</td>
                <td class="px-6 py-4 whitespace-nowrap text-gray-400">${row.Date_Sold}</td>
                <td class="px-6 py-4 whitespace-nowrap font-medium text-white">${row.Item_Name}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono">${row.Selling_Qty}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono">${formatCurrency(row.Selling_Price)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono font-semibold text-white">${formatCurrency(row.Revenue)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono text-gray-400">${formatCurrency(row.COGS_Ref)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono font-bold text-emerald-400">${formatCurrency(row.Net_Profit)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-gray-300 font-medium text-center">${row.Customer_Name}</td>
            `;
            tbody.appendChild(tr);
        });
        
        // Update summary panels on Sales page
        document.getElementById("sum-revenue").innerText = formatCurrency(sumRevenue);
        document.getElementById("sum-profit").innerText = formatCurrency(sumProfit);
    };
    
    if (searchInput) searchInput.addEventListener("input", drawTable);
    
    drawTable();
}

// 8. Logistics & Status Action Buttons Setup
function renderLogistics() {
    const tbody = document.getElementById("logistics-tbody");
    if (!tbody) return;
    
    const searchInput = document.getElementById("logistics-search");
    
    const drawTable = () => {
        tbody.innerHTML = "";
        const search = searchInput ? searchInput.value.toLowerCase() : "";
        
        const filtered = appData.shipments.filter(row => {
            return (
                row.Unique_ID.toLowerCase().includes(search) || 
                row.Item_Name.toLowerCase().includes(search) ||
                row.Driver_Name.toLowerCase().includes(search)
            );
        });
        
        let activeTransportCost = 0;
        
        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" class="text-center py-12 text-gray-500">No active cargo shipments found.</td></tr>`;
            document.getElementById("sum-logistics-cost").innerText = formatCurrency(0);
            return;
        }
        
        filtered.forEach(row => {
            if (!row.Status) {
                activeTransportCost += parseFloat(row.Transport_Cost || 0);
            }
            
            // Format status badge
            let statusBadge = "";
            if (row.Shipment_Status === "Pending") {
                statusBadge = `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">Pending</span>`;
            } else if (row.Shipment_Status === "In Transit") {
                statusBadge = `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">In Transit</span>`;
            } else if (row.Shipment_Status === "Delivered") {
                statusBadge = `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Delivered</span>`;
            }
            
            // Construct delivery button toggle options
            let actionButtons = "";
            if (row.Shipment_Status !== "Delivered") {
                actionButtons = `
                    <div class="flex items-center justify-center gap-2">
                        ${row.Shipment_Status === "Pending" ? `
                            <button onclick="toggleShipmentStatus('${row.Unique_ID}', 'In Transit', false)" class="px-3 py-1 text-xs rounded font-semibold bg-blue-600 hover:bg-blue-500 text-white transition">
                                Dispatch
                            </button>
                        ` : ""}
                        <button onclick="toggleShipmentStatus('${row.Unique_ID}', 'Delivered', true)" class="px-3 py-1 text-xs rounded font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition">
                            Complete Delivery
                        </button>
                    </div>
                `;
            } else {
                actionButtons = `<span class="text-xs text-gray-500 font-medium">✓ Cargo Completed</span>`;
            }
            
            const tr = document.createElement("tr");
            tr.className = "data-row text-sm text-gray-300 border-b border-gray-800/50";
            tr.innerHTML = `
                <td class="px-6 py-4 whitespace-nowrap text-cyan-400 font-mono">${row.Unique_ID}</td>
                <td class="px-6 py-4 whitespace-nowrap text-gray-400">${row.Date}</td>
                <td class="px-6 py-4 whitespace-nowrap font-medium text-white">${row.Item_Name}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono">${row.Quantity}</td>
                <td class="px-6 py-4 whitespace-nowrap text-center">${statusBadge}</td>
                <td class="px-6 py-4 whitespace-nowrap text-center text-gray-400 font-mono text-xs">${row.Delivery_Timestamp || '-'}</td>
                <td class="px-6 py-4 whitespace-nowrap text-right font-mono text-cyan-400 font-semibold">${formatCurrency(row.Transport_Cost)}</td>
                <td class="px-6 py-4 whitespace-nowrap font-medium">${row.Driver_Name}</td>
                <td class="px-6 py-4 whitespace-nowrap text-center">
                    <span class="inline-block w-2.5 h-2.5 rounded-full ${row.Status ? 'bg-emerald-500' : 'bg-amber-500'}-400"></span>
                </td>
                <td class="px-6 py-4 whitespace-nowrap text-center">${actionButtons}</td>
            `;
            tbody.appendChild(tr);
        });
        
        // Update summary panels on Logistics page
        document.getElementById("sum-logistics-cost").innerText = formatCurrency(activeTransportCost);
    };
    
    if (searchInput) searchInput.addEventListener("input", drawTable);
    
    drawTable();
}

// Global toggle delivery function
window.toggleShipmentStatus = async function(unique_id, new_status, is_completed) {
    try {
        showLoading(true);
        const res = await fetch(API_UPDATE_SHIPMENT, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                unique_id: unique_id,
                shipment_status: new_status,
                status: is_completed
            })
        });
        
        if (!res.ok) throw new Error("Status update failed");
        
        // Reload data
        fetchAndRenderData();
    } catch (err) {
        console.error(err);
        showLoading(false);
        alert("Failed to update status. Check terminal/network connection.");
    }
};

// 9. Catalog View Setup
function renderCatalog() {
    const grid = document.getElementById("catalog-grid");
    if (!grid) return;
    
    const searchInput = document.getElementById("catalog-search");
    
    const drawGrid = () => {
        grid.innerHTML = "";
        const search = searchInput ? searchInput.value.toLowerCase() : "";
        
        const filtered = appData.products.filter(row => {
            return (
                row.Unique_ID.toLowerCase().includes(search) || 
                row.Item_Name.toLowerCase().includes(search) ||
                row.Category.toLowerCase().includes(search)
            );
        });
        
        if (filtered.length === 0) {
            grid.innerHTML = `<div class="col-span-full text-center py-12 text-gray-500">No matching products in catalog.</div>`;
            return;
        }
        
        filtered.forEach(p => {
            // Find current stock balance
            let stockBal = 0;
            if (appData && appData.dashboard) {
                const matched = appData.dashboard.stock_levels.find(sl => sl.Product_Ref === p.Unique_ID);
                if (matched) stockBal = matched.Stock_Balance;
            }
            
            const isLowStock = parseFloat(stockBal) < 5;
            const nameDisplay = isLowStock 
                ? `${p.Item_Name} <span class="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-red-500/20 text-red-400 border border-red-500/30 low-stock-alert ml-1">Low Stock</span>`
                : p.Item_Name;
                
            const stockDisplay = isLowStock
                ? `<span class="text-md font-bold font-mono text-rose-500">${stockBal} ${p.Unit_Type}</span>`
                : `<span class="text-md font-bold font-mono text-emerald-400">${stockBal} ${p.Unit_Type}</span>`;

            const card = document.createElement("div");
            card.className = "card-glass card-glass-hover flex flex-col justify-between";
            card.innerHTML = `
                <div>
                    <div class="flex items-center justify-between mb-4">
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-800 text-gray-300 border border-gray-700">${p.Category}</span>
                        <span class="text-xs text-gray-400 font-mono">${p.Unique_ID}</span>
                    </div>
                    <h3 class="text-lg font-bold text-white mb-2 font-serif-title">${nameDisplay}</h3>
                    <p class="text-sm text-gray-400">Unit packaging: <span class="text-white">${p.Unit_Type}</span></p>
                </div>
                <div class="mt-6 pt-4 border-t border-gray-800/50 flex items-center justify-between">
                    <span class="text-sm text-gray-400">Stock Balance:</span>
                    ${stockDisplay}
                </div>
            `;
            grid.appendChild(card);
        });
    };
    
    if (searchInput) searchInput.addEventListener("input", drawGrid);
    
    drawGrid();
}

// 10. Automated PDF Report Generator (using jsPDF + jsPDF-AutoTable)
function exportPDFReport() {
    if (!appData) {
        alert("Data is not synced. Cannot generate report.");
        return;
    }
    
    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({
            orientation: "p",
            unit: "mm",
            format: "a4"
        });
        
        const timestamp = new Date().toLocaleString("en-US", { timeZone: "Asia/Karachi" });
        const db = appData.dashboard;

        // 1. Corporate Header
        doc.setFillColor(9, 13, 22); // Hex #090d16
        doc.rect(0, 0, 210, 42, "F");
        
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(22);
        doc.setFont("helvetica", "bold");
        doc.text("BALOCHISTAN DISTRIBUTION APP", 14, 18);
        
        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(156, 163, 175);
        doc.text("Panjgur Procurement & Hub Sales Hub", 14, 25);
        
        // Metadata Box (Right side of header)
        doc.setFontSize(9);
        doc.setTextColor(255, 255, 255);
        doc.text("OPERATIONAL SUMMARY REPORT", 140, 15);
        doc.setTextColor(156, 163, 175);
        doc.text(`Generated PKT: ${timestamp}`, 140, 21);
        doc.text(`Sheets Sync status: Active`, 140, 27);
        doc.text(`Google Sheet ID: 1fgcwML...`, 140, 33);
        
        // 2. Financial Scorecard
        doc.setTextColor(31, 41, 55);
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.text("Financial Overview", 14, 52);
        
        const financeHeaders = [["Key Metric", "Calculated Valuation"]];
        const financeRows = [
            ["Total Sales Revenue", formatCurrency(db.total_revenue)],
            ["Total Cost of Goods Sold (COGS)", formatCurrency(db.total_cogs)],
            ["Total Net Profit Generated", formatCurrency(db.total_net_profit)],
            ["Total Procurement Stock Valuation", formatCurrency(db.total_procurement_cost)],
            ["Average Operating Margin", db.total_revenue > 0 ? `${((db.total_net_profit / db.total_revenue) * 100).toFixed(1)}%` : "0%"]
        ];
        
        doc.autoTable({
            startY: 56,
            head: financeHeaders,
            body: financeRows,
            theme: "grid",
            headStyles: { fillColor: [59, 130, 246] },
            columnStyles: {
                0: { fontStyle: "bold" },
                1: { halign: "right", fontStyle: "bold", textColor: [16, 185, 129] }
            }
        });

        // 3. Current Live Stock & Valuation
        let currentY = doc.lastAutoTable.finalY + 12;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.setTextColor(31, 41, 55);
        doc.text("Stock Valuation Levels", 14, currentY);
        
        const stockHeaders = [["SKU", "Item Name", "Category", "Total Procured", "Total Sold", "Available Stock", "Last Delivered"]];
        const stockRows = db.stock_levels.map(s => {
            // Find latest delivery timestamp for this product
            const productShipments = appData.shipments.filter(shp => shp.Product_Ref === s.Product_Ref && shp.Shipment_Status === "Delivered" && shp.Delivery_Timestamp);
            let lastDelivered = "-";
            if (productShipments.length > 0) {
                productShipments.sort((a, b) => new Date(b.Delivery_Timestamp) - new Date(a.Delivery_Timestamp));
                lastDelivered = productShipments[0].Delivery_Timestamp;
            }
            return [
                s.Product_Ref,
                s.Item_Name,
                s.Category,
                s.Total_Procured.toString(),
                s.Total_Sold.toString(),
                `${s.Stock_Balance} ${s.Unit_Type}`,
                lastDelivered
            ];
        });
        
        doc.autoTable({
            startY: currentY + 4,
            head: stockHeaders,
            body: stockRows,
            theme: "striped",
            headStyles: { fillColor: [6, 182, 212] }
        });

        // 4. Logistics Tracker Status
        currentY = doc.lastAutoTable.finalY + 12;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.setTextColor(31, 41, 55);
        doc.text("Logistics Operations", 14, currentY);
        
        const logHeaders = [["Shipment ID", "Date", "Product", "Qty", "Driver", "Freight Cost", "Status", "Delivery Timestamp"]];
        const logRows = appData.shipments.map(s => [
            s.Unique_ID,
            s.Date,
            s.Item_Name,
            s.Quantity.toString(),
            s.Driver_Name,
            formatCurrency(s.Transport_Cost),
            s.Shipment_Status,
            s.Delivery_Timestamp || "-"
        ]);
        
        if (logRows.length === 0) {
            doc.setFontSize(10);
            doc.setFont("helvetica", "italic");
            doc.setTextColor(107, 114, 128);
            doc.text("No cargo shipments in transit log.", 14, currentY + 6);
        } else {
            doc.autoTable({
                startY: currentY + 4,
                head: logHeaders,
                body: logRows,
                theme: "striped",
                headStyles: { fillColor: [31, 41, 55] }
            });
        }
        
        // Save PDF file
        doc.save(`Operational_Report_${new Date().toISOString().split("T")[0]}.pdf`);
        
    } catch (e) {
        console.error(e);
        alert("Failed to export PDF: " + e.message);
    }
}
