import { useMemo, useState } from 'react';
import { Download, MessageCircle } from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  Expense,
  Product,
  Purchase,
  Sale,
  Supplier,
  formatMoney,
  todayIso,
} from '../types/erp';
import { getFiscalYearAdRange, getNepaliFiscalYear } from '../lib/nepaliDate';
import { exportSheetFile } from '../lib/excelIO';
import { buildSupplierWhatsAppHref } from '../lib/whatsapp';
import { DualDatePicker } from './DualDatePicker';
import { RevenueTrendChart } from './RevenueTrendChart';

type ReportTab = 'pnl' | 'trend' | 'aging' | 'item-profit' | 'low-stock' | 'vat';

interface ReportsViewProps {
  shopName?: string;
  currency: CurrencyCode;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  customers: Customer[];
  suppliers?: Supplier[];
}

export function ReportsView({
  shopName = 'My Retail Shop',
  currency,
  products,
  sales,
  purchases,
  expenses,
  customers,
  suppliers = [],
}: ReportsViewProps) {
  const currentFy = getNepaliFiscalYear(todayIso()) || '2083/84';
  const fyRange = getFiscalYearAdRange(currentFy);
  const [tab, setTab] = useState<ReportTab>('pnl');
  const [startDate, setStartDate] = useState(fyRange?.start ?? '');
  const [endDate, setEndDate] = useState(todayIso());

  const applyFy = (fy: string) => {
    const r = getFiscalYearAdRange(fy);
    if (r) {
      setStartDate(r.start);
      setEndDate(r.end);
    }
  };

  const inRange = (d: string) => {
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const activeSales = useMemo(
    () => sales.filter((s) => s.status !== 'Voided' && inRange(s.date)),
    [sales, startDate, endDate]
  );
  const rangeExpenses = useMemo(
    () => expenses.filter((e) => inRange(e.date)),
    [expenses, startDate, endDate]
  );
  const rangePurchases = useMemo(
    () => purchases.filter((p) => p.status !== 'Cancelled' && inRange(p.date)),
    [purchases, startDate, endDate]
  );

  // P&L summary
  const pnl = useMemo(() => {
    const revenue = activeSales.reduce((a, s) => a + s.totalAmount, 0);
    const tax = activeSales.reduce((a, s) => a + s.taxAmount, 0);
    const netSales = revenue - tax;
    const cogs = activeSales.reduce((a, s) => a + s.unitCost * s.qty, 0);
    const grossProfit = activeSales.reduce((a, s) => a + s.grossProfit, 0);
    const totalExpenses = rangeExpenses.reduce((a, e) => a + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;
    const expByCat = new Map<string, number>();
    for (const e of rangeExpenses) {
      expByCat.set(e.category, (expByCat.get(e.category) ?? 0) + e.amount);
    }
    return {
      revenue,
      tax,
      netSales,
      cogs,
      grossProfit,
      totalExpenses,
      netProfit,
      expByCat: Array.from(expByCat.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [activeSales, rangeExpenses]);

  // Udhaaro Aging
  const agingRows = useMemo(() => {
    const nowMs = Date.now();
    return customers
      .filter((c) => c.balanceDue > 0)
      .map((c) => {
        const lastSale = sales
          .filter((s) => s.customerName === c.name && s.status !== 'Voided')
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        const ageDays = lastSale
          ? Math.max(0, Math.floor((nowMs - new Date(lastSale.date).getTime()) / 86400000))
          : 0;
        const bucket =
          ageDays <= 7 ? '0–7 days' : ageDays <= 30 ? '8–30 days' : ageDays <= 60 ? '31–60 days' : '60+ days';
        return {
          name: c.name,
          phone: c.phone,
          lastDate: lastSale?.date ?? '—',
          ageDays,
          bucket,
          balanceDue: c.balanceDue,
        };
      })
      .sort((a, b) => b.balanceDue - a.balanceDue);
  }, [customers, sales]);

  // Item-wise Profit
  const itemProfitRows = useMemo(() => {
    const map = new Map<string, { sku: string; name: string; qty: number; revenue: number; cost: number; profit: number }>();
    for (const s of activeSales) {
      const key = s.sku || s.productName;
      const prev = map.get(key) ?? { sku: s.sku, name: s.productName, qty: 0, revenue: 0, cost: 0, profit: 0 };
      prev.qty += s.qty;
      prev.revenue += s.totalAmount;
      prev.cost += s.unitCost * s.qty;
      prev.profit += s.grossProfit;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.profit - a.profit);
  }, [activeSales]);

  // Low-Stock Reorder
  const lowStockRows = useMemo(
    () =>
      products
        .filter((p) => p.stockQty <= p.reorderLevel)
        .map((p) => ({
          ...p,
          suggestedQty: Math.max(1, p.reorderLevel * 2 - p.stockQty),
          estCost: Math.max(1, p.reorderLevel * 2 - p.stockQty) * p.costPrice,
        }))
        .sort((a, b) => a.stockQty - b.stockQty),
    [products]
  );

  const reorderGroups = useMemo(() => {
    const bySup = new Map<string, { name: string; supplier?: Supplier; items: Product[] }>();
    for (const item of lowStockRows) {
      const name = item.supplierName?.trim() || 'Unassigned Supplier';
      const key = name.toLowerCase();
      const existing = bySup.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        const matched = suppliers.find((s) => s.name.trim().toLowerCase() === key);
        bySup.set(key, { name, supplier: matched, items: [item] });
      }
    }
    return Array.from(bySup.values()).sort((a, b) => b.items.length - a.items.length);
  }, [lowStockRows, suppliers]);

  // VAT / Tax Summary
  const vatRows = useMemo(() => {
    const taxableSales = activeSales.reduce((a, s) => a + Math.max(0, s.totalAmount - s.taxAmount), 0);
    const outputVat = activeSales.reduce((a, s) => a + s.taxAmount, 0);
    const purchaseTotal = rangePurchases.reduce((a, p) => a + p.totalCost, 0);
    return { taxableSales, outputVat, purchaseTotal, grossSales: taxableSales + outputVat };
  }, [activeSales, rangePurchases]);

  const handleExportCurrent = () => {
    if (tab === 'pnl') {
      exportSheetFile(
        'Profit_Loss',
        ['Line Item', 'Amount (NRS)'],
        [
          ['Gross Revenue', pnl.revenue],
          ['Output VAT / Tax', pnl.tax],
          ['Net Sales', pnl.netSales],
          ['Cost of Goods Sold (COGS)', pnl.cogs],
          ['Gross Profit', pnl.grossProfit],
          ...pnl.expByCat.map(([cat, amt]) => [`Expense: ${cat}`, amt]),
          ['Total Operating Expenses', pnl.totalExpenses],
          ['Net Profit', pnl.netProfit],
        ],
        'xlsx'
      );
    } else if (tab === 'aging') {
      exportSheetFile(
        'Udhaaro_Aging',
        ['Customer', 'Phone', 'Last Bill Date', 'Age (Days)', 'Bucket', 'Balance Due (NRS)'],
        agingRows.map((r) => [r.name, r.phone, r.lastDate, r.ageDays, r.bucket, r.balanceDue]),
        'xlsx'
      );
    } else if (tab === 'item-profit') {
      exportSheetFile(
        'Item_Wise_Profit',
        ['SKU', 'Product', 'Qty Sold', 'Revenue (NRS)', 'COGS (NRS)', 'Gross Profit (NRS)'],
        itemProfitRows.map((r) => [r.sku, r.name, r.qty, r.revenue, r.cost, r.profit]),
        'xlsx'
      );
    } else if (tab === 'low-stock') {
      exportSheetFile(
        'Low_Stock_Reorder',
        ['SKU', 'Product', 'Supplier', 'Current Stock', 'Reorder Level', 'Suggested Order Qty', 'Est. Reorder Cost'],
        lowStockRows.map((r) => [r.sku, r.name, r.supplierName, r.stockQty, r.reorderLevel, r.suggestedQty, r.estCost]),
        'xlsx'
      );
    } else if (tab === 'trend') {
      const map = new Map<string, { rev: number; profit: number; exp: number }>();
      for (const s of activeSales) {
        const cur = map.get(s.date) ?? { rev: 0, profit: 0, exp: 0 };
        cur.rev += s.totalAmount;
        cur.profit += s.grossProfit;
        map.set(s.date, cur);
      }
      for (const e of rangeExpenses) {
        const cur = map.get(e.date) ?? { rev: 0, profit: 0, exp: 0 };
        cur.exp += e.amount;
        map.set(e.date, cur);
      }
      const rows = Array.from(map.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([d, v]) => [d, Number(v.rev.toFixed(2)), Number(v.profit.toFixed(2)), Number(v.exp.toFixed(2)), Number((v.profit - v.exp).toFixed(2))]);
      exportSheetFile(
        'Sales_Revenue_Trend',
        ['Date (AD)', 'Revenue (NRS)', 'Gross Profit (NRS)', 'Expenses (NRS)', 'Net Profit (NRS)'],
        rows,
        'xlsx'
      );
    } else {
      exportSheetFile(
        'VAT_Summary',
        ['Metric', 'Amount (NRS)'],
        [
          ['Taxable Sales (excl. VAT)', vatRows.taxableSales],
          ['Output VAT Collected', vatRows.outputVat],
          ['Gross Sales (incl. VAT)', vatRows.grossSales],
          ['Total Purchases', vatRows.purchaseTotal],
        ],
        'xlsx'
      );
    }
  };

  const TABS: { id: ReportTab; label: string }[] = [
    { id: 'pnl', label: 'Profit & Loss' },
    { id: 'trend', label: 'बिक्री ट्रेन्ड (Trend)' },
    { id: 'aging', label: 'Udhaaro Aging' },
    { id: 'item-profit', label: 'Item-wise Profit' },
    { id: 'low-stock', label: 'Low-Stock Reorder' },
    { id: 'vat', label: 'VAT / Tax Summary' },
  ];

  const prevFy = (() => {
    const startYear = Number(currentFy.split('/')[0]);
    if (!Number.isFinite(startYear)) return '';
    return `${startYear - 1}/${String(startYear % 100).padStart(2, '0')}`;
  })();

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
      {/* Toolbar */}
      <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#e8f4ed] text-[#0d6835] font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleExportCurrent}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Export Report .xlsx
        </button>
      </div>

      {/* Date / Fiscal Year bar */}
      <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500 font-medium">अवधि (BS / AD):</span>
        <DualDatePicker
          value={startDate}
          onChange={setStartDate}
          compact
          placeholder="सुरु मिति"
          className="w-[215px]"
        />
        <span className="text-slate-400">देखि</span>
        <DualDatePicker
          value={endDate}
          onChange={setEndDate}
          compact
          placeholder="अन्तिम मिति"
          className="w-[215px]"
        />
        <button
          type="button"
          onClick={() => applyFy(currentFy)}
          className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700 font-medium"
        >
          FY {currentFy} (Shrawan–Ashadh)
        </button>
        {prevFy && (
          <button
            type="button"
            onClick={() => applyFy(prevFy)}
            className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700 font-medium"
          >
            FY {prevFy}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setStartDate('');
            setEndDate('');
          }}
          className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-600"
        >
          All Time
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {tab === 'pnl' && (
          <div className="space-y-5 max-w-5xl">
            <RevenueTrendChart
              currency={currency}
              sales={activeSales}
              expenses={rangeExpenses}
            />
            <div className="max-w-3xl bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Profit &amp; Loss Statement</h3>
                <span className="text-xs font-mono text-slate-500">{activeSales.length} active sale lines</span>
              </div>
            <div className="divide-y divide-slate-200 text-xs font-mono tabular-nums">
              <div className="px-5 py-3 flex justify-between">
                <span className="font-sans text-slate-700">Gross Revenue (incl. VAT)</span>
                <span className="font-semibold text-slate-900">{formatMoney(pnl.revenue, currency)}</span>
              </div>
              <div className="px-5 py-3 flex justify-between">
                <span className="font-sans text-slate-600">Less: Output VAT / Tax</span>
                <span className="text-slate-600">−{formatMoney(pnl.tax, currency)}</span>
              </div>
              <div className="px-5 py-3 flex justify-between">
                <span className="font-sans text-slate-600">Less: Cost of Goods Sold (COGS)</span>
                <span className="text-slate-600">−{formatMoney(pnl.cogs, currency)}</span>
              </div>
              <div className="px-5 py-3 flex justify-between bg-slate-50">
                <span className="font-sans font-semibold text-slate-900">Gross Profit</span>
                <span className="font-bold text-[#107c41]">{formatMoney(pnl.grossProfit, currency)}</span>
              </div>
              {pnl.expByCat.map(([cat, amt]) => (
                <div key={cat} className="px-5 py-2.5 flex justify-between pl-9">
                  <span className="font-sans text-slate-600">{cat}</span>
                  <span className="text-red-700">−{formatMoney(amt, currency)}</span>
                </div>
              ))}
              <div className="px-5 py-3 flex justify-between">
                <span className="font-sans font-medium text-slate-700">Total Operating Expenses</span>
                <span className="font-semibold text-red-700">−{formatMoney(pnl.totalExpenses, currency)}</span>
              </div>
              <div className="px-5 py-4 flex justify-between bg-[#f6fbf8] text-sm">
                <span className="font-sans font-bold text-slate-900">Net Profit / (Loss)</span>
                <span className={`font-bold ${pnl.netProfit >= 0 ? 'text-[#107c41]' : 'text-red-700'}`}>
                  {formatMoney(pnl.netProfit, currency)}
                </span>
              </div>
            </div>
            </div>
          </div>
        )}

        {tab === 'trend' && (
          <div className="max-w-5xl">
            <RevenueTrendChart
              currency={currency}
              sales={activeSales}
              expenses={rangeExpenses}
              showTable
            />
          </div>
        )}

        {tab === 'aging' && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[640px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Customer</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Phone</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Last Bill</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Age (Days)</th>
                  <th className="px-4 py-2.5 text-center font-semibold">Aging Bucket</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {agingRows.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-400">No pending customer Udhaaro balances.</td></tr>
                ) : (
                  agingRows.map((r) => (
                    <tr key={r.name} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.name}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{r.phone || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{r.lastDate}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.ageDays}</td>
                      <td className="px-4 py-2.5 text-center font-medium text-amber-700">{r.bucket}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatMoney(r.balanceDue, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'item-profit' && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[640px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">SKU</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Product</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Qty Sold</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Revenue</th>
                  <th className="px-4 py-2.5 text-right font-semibold">COGS</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {itemProfitRows.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-400">No sales in the selected period.</td></tr>
                ) : (
                  itemProfitRows.map((r) => (
                    <tr key={r.sku + r.name} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-600">{r.sku}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.qty}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(r.revenue, currency)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">{formatMoney(r.cost, currency)}</td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${r.profit >= 0 ? 'text-[#107c41]' : 'text-red-700'}`}>
                        {formatMoney(r.profit, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'low-stock' && (
          <div className="space-y-4">
            {reorderGroups.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900">
                  1-Click WhatsApp Purchase Order (by Supplier)
                </div>
                <div className="flex flex-wrap gap-2">
                  {reorderGroups.map((g) => (
                    <a
                      key={g.name}
                      href={buildSupplierWhatsAppHref(shopName, g.supplier, g.items, g.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>
                        {g.name} ({g.items.length} item{g.items.length === 1 ? '' : 's'})
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            )}
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[680px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">SKU</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Product</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Supplier</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Stock</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Reorder At</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Suggested Qty</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {lowStockRows.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-[#107c41]">All products are healthy and above reorder level.</td></tr>
                ) : (
                  lowStockRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-600">{r.sku}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{r.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.supplierName || '—'}</td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${r.stockQty <= 0 ? 'text-red-700' : 'text-amber-700'}`}>
                        {r.stockQty} {r.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.reorderLevel}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">{r.suggestedQty}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(r.estCost, currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'vat' && (
          <div className="max-w-xl bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">VAT / Tax Summary</h3>
            </div>
            <div className="divide-y divide-slate-200 text-xs font-mono tabular-nums">
              <div className="px-5 py-3 flex justify-between">
                <span className="font-sans text-slate-700">Taxable Sales (excl. VAT)</span>
                <span className="font-semibold text-slate-900">{formatMoney(vatRows.taxableSales, currency)}</span>
              </div>
              <div className="px-5 py-3 flex justify-between">
                <span className="font-sans text-slate-700">Output VAT Collected</span>
                <span className="font-bold text-[#107c41]">{formatMoney(vatRows.outputVat, currency)}</span>
              </div>
              <div className="px-5 py-3 flex justify-between">
                <span className="font-sans text-slate-700">Gross Sales (incl. VAT)</span>
                <span className="font-semibold text-slate-900">{formatMoney(vatRows.grossSales, currency)}</span>
              </div>
              <div className="px-5 py-3 flex justify-between bg-slate-50">
                <span className="font-sans text-slate-700">Total Purchases (Period)</span>
                <span className="font-semibold text-slate-900">{formatMoney(vatRows.purchaseTotal, currency)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
