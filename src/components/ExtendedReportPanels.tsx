import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { CurrencyCode, PayrollRun, Sale, formatMoney } from '../types/erp';
import {
  CustomerSalesRow,
  ExpenseBreakdownResult,
  MonthlyPnlRow,
  PaymentModeRow,
  StockValuationRow,
  CategoryValuationRow,
  SupplierPurchaseRow,
  TaxReconciliationResult,
  TrialBalanceRow,
} from '../lib/reportAnalytics';
import { useLanguage } from '../context/LanguageContext';

export function MonthlyPnlPanel({
  rows,
  currency,
}: {
  rows: MonthlyPnlRow[];
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  const totals = useMemo(
    () =>
      rows.reduce(
        (a, r) => ({
          invoices: a.invoices + r.invoices,
          grossSales: a.grossSales + r.grossSales,
          returns: a.returns + r.returns,
          netSales: a.netSales + r.netSales,
          cogs: a.cogs + r.cogs,
          grossProfit: a.grossProfit + r.grossProfit,
          expenses: a.expenses + r.expenses,
          payroll: a.payroll + r.payroll,
          netProfit: a.netProfit + r.netProfit,
        }),
        {
          invoices: 0,
          grossSales: 0,
          returns: 0,
          netSales: 0,
          cogs: 0,
          grossProfit: 0,
          expenses: 0,
          payroll: 0,
          netProfit: 0,
        }
      ),
    [rows]
  );

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">
          {t('मासिक तुलनात्मक नाफा-नोक्सान', 'Monthly Comparative P&L')}
        </h3>
        <span className="text-xs font-mono text-slate-500">{rows.length} month(s)</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[820px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Month</th>
              <th className="px-3 py-2 text-right font-semibold">Bills</th>
              <th className="px-3 py-2 text-right font-semibold">Gross Sales</th>
              <th className="px-3 py-2 text-right font-semibold">Returns</th>
              <th className="px-3 py-2 text-right font-semibold">Net Sales</th>
              <th className="px-3 py-2 text-right font-semibold">COGS</th>
              <th className="px-3 py-2 text-right font-semibold">Gross Profit</th>
              <th className="px-3 py-2 text-right font-semibold">Expenses</th>
              <th className="px-3 py-2 text-right font-semibold">Payroll</th>
              <th className="px-3 py-2 text-right font-semibold">Net Profit</th>
              <th className="px-3 py-2 text-right font-semibold">Margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-slate-400 font-sans">
                  {t('यस अवधिमा कुनै कारोबार छैन।', 'No activity in selected period.')}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.month} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-semibold text-slate-900">{r.month}</td>
                  <td className="px-3 py-2 text-right text-slate-600">{r.invoices}</td>
                  <td className="px-3 py-2 text-right">{formatMoney(r.grossSales, currency)}</td>
                  <td className="px-3 py-2 text-right text-red-600">
                    {r.returns > 0 ? `-${formatMoney(r.returns, currency)}` : '—'}
                  </td>
                  <td className="px-3 py-2 text-right">{formatMoney(r.netSales, currency)}</td>
                  <td className="px-3 py-2 text-right text-slate-600">{formatMoney(r.cogs, currency)}</td>
                  <td className="px-3 py-2 text-right font-semibold text-[#107c41]">
                    {formatMoney(r.grossProfit, currency)}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-700">{formatMoney(r.expenses, currency)}</td>
                  <td className="px-3 py-2 text-right text-slate-700">
                    {r.payroll > 0 ? formatMoney(r.payroll, currency) : '—'}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-bold ${
                      r.netProfit >= 0 ? 'text-[#0d6835]' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(r.netProfit, currency)}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-600">{r.marginPct.toFixed(1)}%</td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-mono font-bold tabular-nums">
              <tr>
                <td className="px-3 py-2.5 font-sans text-slate-900">TOTAL</td>
                <td className="px-3 py-2.5 text-right">{totals.invoices}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(totals.grossSales, currency)}</td>
                <td className="px-3 py-2.5 text-right text-red-700">
                  {totals.returns > 0 ? `-${formatMoney(totals.returns, currency)}` : '—'}
                </td>
                <td className="px-3 py-2.5 text-right">{formatMoney(totals.netSales, currency)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(totals.cogs, currency)}</td>
                <td className="px-3 py-2.5 text-right text-[#107c41]">{formatMoney(totals.grossProfit, currency)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(totals.expenses, currency)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(totals.payroll, currency)}</td>
                <td
                  className={`px-3 py-2.5 text-right ${
                    totals.netProfit >= 0 ? 'text-[#0d6835]' : 'text-red-700'
                  }`}
                >
                  {formatMoney(totals.netProfit, currency)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {totals.netSales > 0 ? ((totals.netProfit / totals.netSales) * 100).toFixed(1) : '0.0'}%
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

export function TrialBalancePanel({
  rows,
  totalDebit,
  totalCredit,
  diff,
  currency,
}: {
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
  diff: number;
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Debits (Dr)</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
            {formatMoney(totalDebit, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Credits (Cr)</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
            {formatMoney(totalCredit, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Difference / Opening Equity Gap</p>
          <p
            className={`text-lg font-mono font-bold mt-0.5 tabular-nums ${
              Math.abs(diff) < 1 ? 'text-[#107c41]' : 'text-amber-700'
            }`}
          >
            {formatMoney(diff, currency)}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {t('सन्तुलन परीक्षण (Trial Balance)', 'Trial Balance (All-Time Snapshot + Journals)')}
          </h3>
          <span className="text-xs text-slate-500">{rows.length} accounts</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[560px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">Account</th>
                <th className="px-4 py-2 text-left font-semibold">Type</th>
                <th className="px-4 py-2 text-left font-semibold">Source</th>
                <th className="px-4 py-2 text-right font-semibold">Debit (Dr)</th>
                <th className="px-4 py-2 text-right font-semibold">Credit (Cr)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => (
                <tr key={`${r.accountType}-${r.accountName}`} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-medium text-slate-900">{r.accountName}</td>
                  <td className="px-4 py-2 text-slate-600">{r.accountType}</td>
                  <td className="px-4 py-2 text-slate-500">{r.source}</td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums">
                    {r.netDebit > 0 ? formatMoney(r.netDebit, currency) : '—'}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums">
                    {r.netCredit > 0 ? formatMoney(r.netCredit, currency) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-mono font-bold tabular-nums">
              <tr>
                <td colSpan={3} className="px-4 py-2.5 font-sans text-slate-900">
                  TOTAL
                </td>
                <td className="px-4 py-2.5 text-right">{formatMoney(totalDebit, currency)}</td>
                <td className="px-4 py-2.5 text-right">{formatMoney(totalCredit, currency)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SalesSummaryPanel({
  modeData,
  voidedSales,
  currency,
}: {
  modeData: {
    rows: PaymentModeRow[];
    totalRevenue: number;
    totalInvoices: number;
    totalDiscount: number;
    avgBasket: number;
  };
  voidedSales: Sale[];
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  const voidedTotal = voidedSales.reduce((a, s) => a + s.totalAmount, 0);
  const voidedInvoices = new Set(voidedSales.map((s) => s.invoiceNo)).size;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Total Bills</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">{modeData.totalInvoices}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Average Basket</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">
            {formatMoney(modeData.avgBasket, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Discounts Given</p>
          <p className="text-lg font-mono font-bold text-amber-700 mt-0.5">
            {formatMoney(modeData.totalDiscount, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Voided Bills</p>
          <p className="text-lg font-mono font-bold text-red-700 mt-0.5">
            {voidedInvoices} ({formatMoney(voidedTotal, currency)})
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            {t('भुक्तानी माध्यम अनुसार बिक्री', 'Sales Breakdown by Payment Mode')}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[640px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">Payment Mode</th>
                <th className="px-4 py-2 text-right font-semibold">Invoices</th>
                <th className="px-4 py-2 text-right font-semibold">Item Lines</th>
                <th className="px-4 py-2 text-right font-semibold">Discounts</th>
                <th className="px-4 py-2 text-right font-semibold">VAT</th>
                <th className="px-4 py-2 text-right font-semibold">Total Sales</th>
                <th className="px-4 py-2 text-left font-semibold w-40">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {modeData.rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No active sales in this period.
                  </td>
                </tr>
              ) : (
                modeData.rows.map((r) => (
                  <tr key={r.method} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{r.method}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{r.invoices}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600">{r.lines}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700">
                      {r.discount > 0 ? formatMoney(r.discount, currency) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                      {formatMoney(r.tax, currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900">
                      {formatMoney(r.total, currency)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <progress
                          max={100}
                          value={Math.min(100, Math.round(r.sharePct))}
                          className="flex-1 h-1.5 rounded-full overflow-hidden accent-[#107c41]"
                        />
                        <span className="font-mono text-[11px] text-slate-600 w-10 text-right">
                          {r.sharePct.toFixed(0)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function CustomerSalesPanel({
  rows,
  currency,
}: {
  rows: CustomerSalesRow[];
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.phone.toLowerCase().includes(q)
    );
  }, [rows, query]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">
          {t('ग्राहक अनुसार बिक्री र नाफा', 'Customer-wise Sales & Profit')} ({filtered.length})
        </h3>
        <div className="relative no-print">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter customer..."
            className="pl-7 pr-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[780px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Customer</th>
              <th className="px-3 py-2 text-left font-semibold">Phone</th>
              <th className="px-3 py-2 text-right font-semibold">Bills</th>
              <th className="px-3 py-2 text-right font-semibold">Net Sales</th>
              <th className="px-3 py-2 text-right font-semibold">Returns</th>
              <th className="px-3 py-2 text-right font-semibold">Gross Profit</th>
              <th className="px-3 py-2 text-right font-semibold">Margin</th>
              <th className="px-3 py-2 text-right font-semibold">Open Due</th>
              <th className="px-3 py-2 text-left font-semibold">Last Bill</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                  No customer sales found.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const overLimit = r.creditLimit > 0 && r.balanceDue > r.creditLimit;
                return (
                  <tr key={r.name} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-3 py-2 font-mono text-slate-500">{r.phone || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono">{r.invoices}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">
                      {formatMoney(r.netSales, currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-red-600">
                      {r.returns > 0 ? `-${formatMoney(r.returns, currency)}` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-[#107c41]">
                      {formatMoney(r.grossProfit, currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-600">
                      {r.marginPct.toFixed(1)}%
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-semibold ${
                        overLimit
                          ? 'text-red-700'
                          : r.balanceDue > 0
                          ? 'text-amber-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {r.balanceDue > 0 ? formatMoney(r.balanceDue, currency) : '—'}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-500">{r.lastDate || '—'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SupplierPurchasesPanel({
  rows,
  currency,
}: {
  rows: SupplierPurchaseRow[];
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.phone.toLowerCase().includes(q)
    );
  }, [rows, query]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">
          {t('आपूर्तिकर्ता अनुसार खरिद', 'Supplier-wise Purchases')} ({filtered.length})
        </h3>
        <div className="relative no-print">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter supplier..."
            className="pl-7 pr-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[780px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Supplier</th>
              <th className="px-3 py-2 text-right font-semibold">POs</th>
              <th className="px-3 py-2 text-right font-semibold">Total Purchased</th>
              <th className="px-3 py-2 text-right font-semibold">Returns</th>
              <th className="px-3 py-2 text-right font-semibold">Paid</th>
              <th className="px-3 py-2 text-right font-semibold">Pending</th>
              <th className="px-3 py-2 text-right font-semibold">Input VAT</th>
              <th className="px-3 py-2 text-right font-semibold">Balance Owed</th>
              <th className="px-3 py-2 text-left font-semibold">Last PO</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                  No supplier purchases found.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.name} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-semibold text-slate-900">{r.name}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.pos}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">
                    {formatMoney(r.totalPurchased, currency)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-red-600">
                    {r.returns > 0 ? `-${formatMoney(r.returns, currency)}` : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[#107c41]">
                    {formatMoney(r.paidAmount, currency)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-amber-700">
                    {r.pendingAmount > 0 ? formatMoney(r.pendingAmount, currency) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-600">
                    {r.vatAmount > 0 ? formatMoney(r.vatAmount, currency) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-red-700">
                    {r.balanceOwed > 0 ? formatMoney(r.balanceOwed, currency) : '—'}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-500">{r.lastDate || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function StockValuationPanel({
  data,
  currency,
}: {
  data: {
    rows: StockValuationRow[];
    categories: CategoryValuationRow[];
    totalCostValue: number;
    totalRetailValue: number;
    totalPotentialProfit: number;
    expiredCount: number;
    nearExpiryCount: number;
  };
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'expired' | 'near'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.rows.filter((r) => {
      if (filter === 'expired' && !(r.expiryState === 'expired' && r.stockQty > 0)) return false;
      if (filter === 'near' && !(r.expiryState === 'near' && r.stockQty > 0)) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });
  }, [data.rows, query, filter]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Stock at Cost</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">
            {formatMoney(data.totalCostValue, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Stock at Retail</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">
            {formatMoney(data.totalRetailValue, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Potential Margin</p>
          <p className="text-lg font-mono font-bold text-[#107c41] mt-0.5">
            {formatMoney(data.totalPotentialProfit, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Expiry Alerts</p>
          <p className="text-sm font-mono font-bold mt-1">
            <span className="text-red-700">{data.expiredCount} expired</span>
            <span className="text-slate-300 mx-1.5">·</span>
            <span className="text-amber-700">{data.nearExpiryCount} ≤30d</span>
          </p>
        </div>
      </div>

      {data.categories.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
            {t('श्रेणी अनुसार स्टक मूल्याङ्कन', 'Valuation by Category')}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[540px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold">Category</th>
                  <th className="px-4 py-2 text-right font-semibold">SKUs</th>
                  <th className="px-4 py-2 text-right font-semibold">Units</th>
                  <th className="px-4 py-2 text-right font-semibold">Cost Value</th>
                  <th className="px-4 py-2 text-right font-semibold">Retail Value</th>
                  <th className="px-4 py-2 text-right font-semibold">Est. Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono">
                {data.categories.map((c) => (
                  <tr key={c.category} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-sans font-semibold text-slate-900">{c.category}</td>
                    <td className="px-4 py-2 text-right">{c.skus}</td>
                    <td className="px-4 py-2 text-right">{c.units}</td>
                    <td className="px-4 py-2 text-right">{formatMoney(c.costValue, currency)}</td>
                    <td className="px-4 py-2 text-right">{formatMoney(c.retailValue, currency)}</td>
                    <td className="px-4 py-2 text-right text-[#107c41]">
                      {formatMoney(c.potentialProfit, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs">
            {(['all', 'expired', 'near'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded font-medium ${
                  filter === f
                    ? 'bg-[#e8f4ed] text-[#0d6835] font-semibold'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {f === 'all'
                  ? `All (${data.rows.length})`
                  : f === 'expired'
                  ? `Expired (${data.expiredCount})`
                  : `Expiring ≤30d (${data.nearExpiryCount})`}
              </button>
            ))}
          </div>
          <div className="relative no-print">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SKU or name..."
              className="pl-7 pr-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[740px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">SKU</th>
                <th className="px-3 py-2 text-left font-semibold">Product</th>
                <th className="px-3 py-2 text-right font-semibold">Qty</th>
                <th className="px-3 py-2 text-right font-semibold">Cost</th>
                <th className="px-3 py-2 text-right font-semibold">Sell</th>
                <th className="px-3 py-2 text-right font-semibold">Cost Value</th>
                <th className="px-3 py-2 text-right font-semibold">Retail Value</th>
                <th className="px-3 py-2 text-left font-semibold">Expiry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    No matching items.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-slate-600">{r.sku}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">
                      {r.stockQty} {r.unit}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-600">
                      {formatMoney(r.costPrice, currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-600">
                      {formatMoney(r.sellPrice, currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">
                      {formatMoney(r.costValue, currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[#107c41]">
                      {formatMoney(r.retailValue, currency)}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {r.expiryState === 'expired' ? (
                        <span className="text-red-700 font-semibold">{r.expiryDate} (Expired)</span>
                      ) : r.expiryState === 'near' ? (
                        <span className="text-amber-700 font-semibold">
                          {r.expiryDate} ({r.daysLeft}d)
                        </span>
                      ) : (
                        <span className="text-slate-400">{r.expiryDate || '—'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ExpenseReportPanel({
  data,
  rangePayroll,
  currency,
}: {
  data: ExpenseBreakdownResult;
  rangePayroll: PayrollRun[];
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  const paidRuns = rangePayroll.filter((r) => r.status === 'Paid');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Operating Expenses</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">
            {formatMoney(data.totalExpenses, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Paid Staff Payroll</p>
          <p className="text-lg font-mono font-bold text-slate-900 mt-0.5">
            {formatMoney(data.totalPayroll, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <p className="text-[11px] text-slate-500 font-medium">Total Outflow (Exp + Payroll)</p>
          <p className="text-lg font-mono font-bold text-red-700 mt-0.5">
            {formatMoney(data.combinedOutflow, currency)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
            {t('शीर्षक अनुसार खर्च', 'By Category')}
          </div>
          <div className="divide-y divide-slate-200 text-xs">
            {data.byCategory.length === 0 ? (
              <p className="px-4 py-6 text-center text-slate-400">No expenses in this period.</p>
            ) : (
              data.byCategory.map((c) => (
                <div key={c.category} className="px-4 py-2.5 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between mb-1">
                      <span className="font-medium text-slate-900">
                        {c.category}{' '}
                        <span className="text-slate-400 font-normal">({c.count})</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatMoney(c.amount, currency)}
                      </span>
                    </div>
                    <progress
                      max={100}
                      value={Math.min(100, Math.round(c.sharePct))}
                      className="w-full h-1.5 rounded-full overflow-hidden accent-slate-700"
                    />
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 w-10 text-right">
                    {c.sharePct.toFixed(0)}%
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
              {t('भुक्तानी माध्यम अनुसार खर्च', 'By Payment Method')}
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {data.byMethod.length === 0 ? (
                <p className="px-4 py-6 text-center text-slate-400">No expense entries.</p>
              ) : (
                data.byMethod.map((m) => (
                  <div key={m.method} className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">
                      {m.method} <span className="text-slate-400">({m.count})</span>
                    </span>
                    <span className="font-mono font-semibold">
                      {formatMoney(m.amount, currency)}{' '}
                      <span className="text-slate-400 font-normal">({m.sharePct.toFixed(0)}%)</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
              {t('भुक्तानी भएको तलब (Payroll Runs)', 'Paid Payroll Runs')} ({paidRuns.length})
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {paidRuns.length === 0 ? (
                <p className="px-4 py-6 text-center text-slate-400">No paid payroll runs in range.</p>
              ) : (
                paidRuns.map((r) => (
                  <div key={r.id} className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700 font-medium">
                      {r.runNo} · {r.periodBs} ({r.date})
                    </span>
                    <span className="font-mono font-semibold">{formatMoney(r.totalGross, currency)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TaxReconciliationPanel({
  tax,
  taxRate,
  currency,
}: {
  tax: TaxReconciliationResult;
  taxRate: number;
  currency: CurrencyCode;
}) {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-5xl">
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
          <h3 className="text-sm font-bold text-slate-900">
            {t(`VAT मिलान (${taxRate}%)`, `VAT Reconciliation (${taxRate}%)`)}
          </h3>
          <span
            className={`text-xs font-mono font-bold ${
              tax.vatBalanceDue > 0 ? 'text-red-700' : 'text-[#107c41]'
            }`}
          >
            {tax.vatBalanceDue > 0 ? 'Due' : 'Credit'}: {formatMoney(Math.abs(tax.vatBalanceDue), currency)}
          </span>
        </div>
        <div className="divide-y divide-slate-200 text-xs font-mono tabular-nums">
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-700">Taxable Sales (excl. VAT)</span>
            <span className="font-semibold text-slate-900">{formatMoney(tax.taxableSales, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-700">Output VAT Collected (Gross)</span>
            <span className="font-semibold text-slate-900">{formatMoney(tax.outputVatGross, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-600">Less: Sales Return VAT (Credit Notes)</span>
            <span className="text-red-600">−{formatMoney(tax.salesReturnVat, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between bg-slate-50 font-bold">
            <span className="font-sans text-slate-900">Net Output VAT</span>
            <span>{formatMoney(tax.netOutputVat, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-700">Input VAT on Purchases (Gross)</span>
            <span className="text-[#107c41]">−{formatMoney(tax.inputVatGross, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-600">Add back: Purchase Return VAT (Debit Notes)</span>
            <span className="text-slate-700">+{formatMoney(tax.purchaseReturnVat, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between bg-slate-50 font-bold">
            <span className="font-sans text-slate-900">Net Input VAT Credit</span>
            <span className="text-[#107c41]">−{formatMoney(tax.netInputVat, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-700">Net VAT Payable (before deposits)</span>
            <span className="font-semibold">{formatMoney(tax.netVatPayable, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-600">Less: VAT Deposited to IRD</span>
            <span className="text-[#107c41]">−{formatMoney(tax.vatDeposited, currency)}</span>
          </div>
          <div className="px-5 py-3 flex justify-between bg-[#e8f4ed] font-bold text-[#0d6835]">
            <span className="font-sans">
              {tax.vatBalanceDue >= 0 ? 'Remaining VAT Payable' : 'VAT Credit Carry-Forward'}
            </span>
            <span>{formatMoney(Math.abs(tax.vatBalanceDue), currency)}</span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden h-fit">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
          <h3 className="text-sm font-bold text-slate-900">
            {t('TDS मिलान (Withholding Tax)', 'TDS Reconciliation')}
          </h3>
          <span
            className={`text-xs font-mono font-bold ${
              tax.tdsBalanceDue > 0 ? 'text-red-700' : 'text-[#107c41]'
            }`}
          >
            {formatMoney(tax.tdsBalanceDue, currency)}
          </span>
        </div>
        <div className="divide-y divide-slate-200 text-xs font-mono tabular-nums">
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-700">TDS Deducted (Period)</span>
            <span className="font-semibold text-slate-900">{formatMoney(tax.tdsDeducted, currency)}</span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-600">Less: TDS Deposited to IRD</span>
            <span className="text-[#107c41]">−{formatMoney(tax.tdsDeposited, currency)}</span>
          </div>
          <div className="px-5 py-3 flex justify-between bg-slate-50 font-bold">
            <span className="font-sans text-slate-900">Remaining TDS Payable</span>
            <span className={tax.tdsBalanceDue > 0 ? 'text-red-700' : 'text-[#107c41]'}>
              {formatMoney(tax.tdsBalanceDue, currency)}
            </span>
          </div>
          <div className="px-5 py-2.5 flex justify-between">
            <span className="font-sans text-slate-500">Total Purchases (Period)</span>
            <span className="text-slate-700">{formatMoney(tax.purchaseTotal, currency)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
