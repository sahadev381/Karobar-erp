import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { ArrowRight, Plus, Upload, Database } from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  Expense,
  Product,
  Purchase,
  Sale,
  SheetId,
  Supplier,
  computeMetrics,
  formatMoney,
  getExpiryStatus,
} from '../types/erp';

interface DashboardViewProps {
  currency: CurrencyCode;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: Supplier[];
  sampleSeeded: boolean;
  seeding: boolean;
  onSeedSample: () => void;
  onNavigate: (sheet: SheetId) => void;
  onOpenNewSale: () => void;
  onOpenImport: () => void;
}

const CHART_COLORS = ['#107c41', '#1f6feb', '#d97706', '#475569', '#0ea5e9', '#64748b'];

export function DashboardView({
  currency,
  products,
  sales,
  purchases,
  expenses,
  customers,
  suppliers,
  sampleSeeded,
  seeding,
  onSeedSample,
  onNavigate,
  onOpenNewSale,
  onOpenImport,
}: DashboardViewProps) {
  const metrics = useMemo(
    () => computeMetrics(products, sales, purchases, expenses, customers, suppliers),
    [products, sales, purchases, expenses, customers, suppliers]
  );

  const isEmpty =
    products.length === 0 && sales.length === 0 && purchases.length === 0 && expenses.length === 0;

  const dailySeries = useMemo(() => {
    const map = new Map<string, { date: string; revenue: number; profit: number; expenses: number }>();
    for (const s of sales) {
      if (s.status === 'Voided') continue;
      const cur = map.get(s.date) ?? { date: s.date, revenue: 0, profit: 0, expenses: 0 };
      cur.revenue += s.totalAmount;
      cur.profit += s.grossProfit;
      map.set(s.date, cur);
    }
    for (const e of expenses) {
      const cur = map.get(e.date) ?? { date: e.date, revenue: 0, profit: 0, expenses: 0 };
      cur.expenses += e.amount;
      map.set(e.date, cur);
    }
    return [...map.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-10)
      .map((d) => ({
        ...d,
        label: d.date.slice(5),
        revenue: Number(d.revenue.toFixed(2)),
        profit: Number(d.profit.toFixed(2)),
        expenses: Number(d.expenses.toFixed(2)),
      }));
  }, [sales, expenses]);

  const categoryStock = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const val = p.costPrice * p.stockQty;
      map.set(p.category, (map.get(p.category) ?? 0) + val);
    }
    return [...map.entries()]
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [products]);

  const lowStockItems = useMemo(
    () =>
      products
        .filter((p) => p.stockQty <= p.reorderLevel)
        .sort((a, b) => a.stockQty - b.stockQty)
        .slice(0, 6),
    [products]
  );

  const expiryAlerts = useMemo(() => {
    const expired = products.filter((p) => getExpiryStatus(p.expiryDate).state === 'expired');
    const near = products.filter((p) => getExpiryStatus(p.expiryDate).state === 'near');
    return { expired, near };
  }, [products]);

  const recentSales = useMemo(() => sales.slice(0, 6), [sales]);

  if (isEmpty) {
    return (
      <div className="flex-1 overflow-auto p-6 lg:p-10 bg-slate-50">
        <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-lg p-8 lg:p-10 mt-6">
          <p className="text-xs font-medium text-[#107c41] mb-2">New Workbook Ready</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Start building your retail shop ledger
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
            Add products directly in the Inventory sheet, import your existing Excel (.xlsx or .csv) spreadsheet, or load a starter sample retail dataset with 10 linked records to explore the formulas and reports.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {!sampleSeeded && (
              <button
                type="button"
                onClick={onSeedSample}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md transition-colors"
              >
                <Database className="w-4 h-4" />
                <span>{seeding ? 'Loading sample data...' : 'Load Sample Retail Data'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Import Excel (.xlsx / .csv)</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors"
            >
              <span>Go to Inventory Sheet</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto bg-slate-50 p-5 lg:p-6">
      <div className="max-w-[1400px] mx-auto space-y-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <p className="text-xs font-medium text-slate-500">Total Revenue</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {formatMoney(metrics.totalRevenue, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.activeSalesCount} active invoices · Margin{' '}
              <span className="font-mono tabular-nums text-slate-700">{metrics.grossMarginPct.toFixed(1)}%</span>
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <p className="text-xs font-medium text-slate-500">Net Profit</p>
            <p
              className={`mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono tabular-nums ${
                metrics.netProfit >= 0 ? 'text-[#107c41]' : 'text-red-700'
              }`}
            >
              {formatMoney(metrics.netProfit, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Gross {formatMoney(metrics.totalGrossProfit, currency)} − Exp {formatMoney(metrics.totalExpenses, currency)}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <p className="text-xs font-medium text-slate-500">Inventory Cost Value</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {formatMoney(metrics.inventoryCostValue, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.skuCount} SKUs · {metrics.totalUnits.toLocaleString()} units on hand
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <p className="text-xs font-medium text-slate-500">Stock Alerts</p>
            <p
              className={`mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono tabular-nums ${
                metrics.outOfStockCount > 0
                  ? 'text-red-700'
                  : metrics.lowStockCount > 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
              }`}
            >
              {metrics.lowStockCount + metrics.outOfStockCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.outOfStockCount} out of stock · {metrics.lowStockCount} low stock
            </p>
          </button>
        </section>

        {/* Secondary Financial Row */}
        <section className="grid grid-cols-1 md:grid-cols-3 bg-white border border-slate-200 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200 text-sm overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors text-left"
          >
            <span className="text-slate-500">Retail Stock Value</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatMoney(metrics.inventoryRetailValue, currency)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors text-left"
          >
            <span className="text-slate-500">Customer Receivables</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatMoney(metrics.receivables, currency)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('suppliers')}
            className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors text-left"
          >
            <span className="text-slate-500">Supplier Payables</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatMoney(metrics.payables, currency)}
            </span>
          </button>
        </section>

        {(expiryAlerts.expired.length > 0 || expiryAlerts.near.length > 0) && (
          <section className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-amber-900">
              <span className="font-semibold">Batch / Expiry Alert:</span>{' '}
              {expiryAlerts.expired.length > 0 && (
                <span className="text-red-700 font-semibold">
                  {expiryAlerts.expired.length} expired
                </span>
              )}
              {expiryAlerts.expired.length > 0 && expiryAlerts.near.length > 0 && ' · '}
              {expiryAlerts.near.length > 0 && (
                <span className="font-semibold">
                  {expiryAlerts.near.length} expiring within 30 days
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap"
            >
              Review Inventory →
            </button>
          </section>
        )}

        {/* Charts Row */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Sales, Gross Profit & Expenses</h2>
                <p className="text-xs text-slate-500">Daily cash flow snapshot from active ledger sheets</p>
              </div>
              <button
                type="button"
                onClick={onOpenNewSale}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#107c41] hover:underline whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Record Sale
              </button>
            </div>
            {dailySeries.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                Record sales or expenses to populate the chart
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={58} />
                    <Tooltip
                      formatter={(value) => formatMoney(Number(value ?? 0), currency)}
                      contentStyle={{
                        fontSize: 12,
                        borderColor: '#cbd5e1',
                        borderRadius: 6,
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                    <Bar dataKey="revenue" name="Revenue" fill="#107c41" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="profit" name="Gross Profit" fill="#1f6feb" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Inventory Value by Category</h2>
                <p className="text-xs text-slate-500">Cost valuation across top product groups</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-[#107c41] hover:underline whitespace-nowrap shrink-0"
              >
                View Sheet
              </button>
            </div>
            {categoryStock.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                Add inventory SKUs to view category valuation
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryStock} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} width={92} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(value) => formatMoney(Number(value ?? 0), currency)}
                      contentStyle={{
                        fontSize: 12,
                        borderColor: '#cbd5e1',
                        borderRadius: 6,
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                    <Bar dataKey="value" name="Stock Value" radius={[0, 3, 3, 0]}>
                      {categoryStock.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Tables Row */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Restock Watchlist</h2>
              <button
                type="button"
                onClick={() => onNavigate('purchases')}
                className="text-xs font-medium text-[#107c41] hover:underline whitespace-nowrap shrink-0"
              >
                Create PO
              </button>
            </div>
            {lowStockItems.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">All SKUs are above their reorder levels.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-2 text-left font-medium">SKU / Product</th>
                      <th className="px-4 py-2 text-right font-medium">On Hand</th>
                      <th className="px-4 py-2 text-right font-medium">Reorder</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {lowStockItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 truncate max-w-[180px]">{item.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{item.sku}</div>
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                            item.stockQty <= 0 ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {item.stockQty} {item.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          {item.reorderLevel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Recent Sales Invoices</h2>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="text-xs font-medium text-[#107c41] hover:underline whitespace-nowrap shrink-0"
              >
                Open Sales Sheet
              </button>
            </div>
            {recentSales.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No invoices logged yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-2 text-left font-medium">Invoice</th>
                      <th className="px-4 py-2 text-left font-medium">Customer</th>
                      <th className="px-4 py-2 text-left font-medium">Product</th>
                      <th className="px-4 py-2 text-right font-medium">Total</th>
                      <th className="px-4 py-2 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {recentSales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-slate-800 whitespace-nowrap">
                          {s.invoiceNo}
                          <div className="text-[11px] text-slate-400">{s.date}</div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[130px]">{s.customerName}</td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[160px]">
                          {s.productName} <span className="text-slate-400">×{s.qty}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatMoney(s.totalAmount, currency)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-medium whitespace-nowrap ${
                            s.status === 'Paid'
                              ? 'text-emerald-700'
                              : s.status === 'Voided'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {s.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
