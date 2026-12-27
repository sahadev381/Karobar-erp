import { useMemo, useState } from 'react';
import { Search, Download, Printer, X, Calculator } from 'lucide-react';
import {
  BillTemplate,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  Expense,
  Payment,
  Purchase,
  Sale,
  SalesReturn,
  formatMoney,
  todayIso,
} from '../types/erp';
import { exportSheetFile } from '../lib/excelIO';
import { formatDisplayDate } from '../lib/nepaliDate';
import { BillPreview } from './BillPreview';
import { DualDatePicker } from './DualDatePicker';
import { ShiftClosingModal } from './ShiftClosingModal';
import { useLanguage } from '../context/LanguageContext';

type DaybookType = 'all' | 'Sale' | 'Purchase' | 'Expense' | 'Payment' | 'Return';

interface DaybookEntry {
  id: string;
  date: string;
  refNo: string;
  type: 'Sale' | 'Purchase' | 'Expense' | 'Payment' | 'Return';
  party: string;
  particulars: string;
  paymentMethod: string;
  status: string;
  cashIn: number;
  cashOut: number;
  invoiceNo?: string;
}

interface DaybookSheetProps {
  uid: string;
  shopName: string;
  currency: CurrencyCode;
  displayDateMode?: DateDisplayMode;
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  payments?: Payment[];
  salesReturns?: SalesReturn[];
  customers: Customer[];
  billTemplate: BillTemplate;
  onNotify?: (msg: string) => void;
}

function offsetDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function DaybookSheet({
  uid,
  shopName,
  currency,
  displayDateMode = 'ad_bs',
  sales,
  purchases,
  expenses,
  payments = [],
  salesReturns = [],
  customers,
  billTemplate,
  onNotify,
}: DaybookSheetProps) {
  const { t } = useLanguage();
  const [dateMode, setDateMode] = useState<'single' | 'all'>('single');
  const [selectedDate, setSelectedDate] = useState(todayIso());
  const [typeFilter, setTypeFilter] = useState<DaybookType>('all');
  const [search, setSearch] = useState('');
  const [billInvoiceNo, setBillInvoiceNo] = useState<string | null>(null);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);

  const allEntries = useMemo<DaybookEntry[]>(() => {
    const list: DaybookEntry[] = [];
    for (const s of sales) {
      if (s.status === 'Voided') continue;
      list.push({
        id: `s_${s.id}`,
        date: s.date,
        refNo: s.invoiceNo,
        type: 'Sale',
        party: s.customerName,
        particulars: `${s.productName} ×${s.qty}`,
        paymentMethod: s.paymentMethod,
        status: s.status,
        cashIn: s.totalAmount,
        cashOut: 0,
        invoiceNo: s.invoiceNo,
      });
    }
    for (const p of purchases) {
      if (p.status === 'Cancelled') continue;
      list.push({
        id: `p_${p.id}`,
        date: p.date,
        refNo: p.poNo,
        type: 'Purchase',
        party: p.supplierName,
        particulars: `${p.productName} ×${p.qty}`,
        paymentMethod: p.paymentStatus,
        status: p.status,
        cashIn: 0,
        cashOut: p.totalCost,
      });
    }
    for (const e of expenses) {
      list.push({
        id: `e_${e.id}`,
        date: e.date,
        refNo: e.refNo,
        type: 'Expense',
        party: e.category,
        particulars: e.description,
        paymentMethod: e.paymentMethod,
        status: 'Paid',
        cashIn: 0,
        cashOut: e.amount,
      });
    }
    for (const pay of payments) {
      list.push({
        id: `pay_${pay.id}`,
        date: pay.date,
        refNo: pay.refNo,
        type: 'Payment',
        party: pay.partyName,
        particulars: pay.notes || (pay.type === 'in' ? 'Udhaaro Payment Received' : 'Supplier Payment Made'),
        paymentMethod: pay.paymentMethod,
        status: pay.type === 'in' ? 'In' : 'Out',
        cashIn: pay.type === 'in' ? pay.amount : 0,
        cashOut: pay.type === 'out' ? pay.amount : 0,
      });
    }
    for (const r of salesReturns) {
      list.push({
        id: `ret_${r.id}`,
        date: r.date,
        refNo: r.creditNoteNo,
        type: 'Return',
        party: r.customerName,
        particulars: `Credit Note (${r.invoiceNo}) · ${r.reason || `${r.items.length} item${r.items.length === 1 ? '' : 's'}`}`,
        paymentMethod: r.refundMethod,
        status: 'Return',
        cashIn: 0,
        cashOut: r.refundMethod === 'Adjust Udhaaro' ? 0 : r.totalRefund,
      });
    }
    return list.sort((a, b) => b.date.localeCompare(a.date) || a.refNo.localeCompare(b.refNo));
  }, [sales, purchases, expenses, payments, salesReturns]);

  const billSales = useMemo(
    () => (billInvoiceNo ? sales.filter((s) => s.invoiceNo === billInvoiceNo) : []),
    [sales, billInvoiceNo]
  );

  const openingBalance = useMemo(() => {
    if (dateMode === 'all') return 0;
    return allEntries
      .filter((e) => e.date < selectedDate)
      .reduce((acc, e) => acc + e.cashIn - e.cashOut, 0);
  }, [allEntries, dateMode, selectedDate]);

  const dayEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (dateMode === 'single' && e.date !== selectedDate) return false;
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (!q) return true;
      return (
        e.refNo.toLowerCase().includes(q) ||
        e.party.toLowerCase().includes(q) ||
        e.particulars.toLowerCase().includes(q) ||
        e.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [allEntries, dateMode, selectedDate, typeFilter, search]);

  const totals = useMemo(() => {
    const cashIn = dayEntries.reduce((acc, e) => acc + e.cashIn, 0);
    const cashOut = dayEntries.reduce((acc, e) => acc + e.cashOut, 0);
    const cashSales = dayEntries
      .filter((e) => e.type === 'Sale' && e.paymentMethod === 'Cash')
      .reduce((acc, e) => acc + e.cashIn, 0);
    const digitalSales = dayEntries
      .filter((e) => e.type === 'Sale' && (e.paymentMethod === 'Digital Wallet' || e.paymentMethod === 'Card' || e.paymentMethod === 'Bank Transfer'))
      .reduce((acc, e) => acc + e.cashIn, 0);
    return {
      cashIn,
      cashOut,
      net: cashIn - cashOut,
      closing: openingBalance + cashIn - cashOut,
      cashSales,
      digitalSales,
    };
  }, [dayEntries, openingBalance]);

  const rowsWithRunning = useMemo(() => {
    // Show running balance chronologically (oldest to newest inside selected slice)
    const asc = [...dayEntries].reverse();
    let running = openingBalance;
    const withBal = asc.map((entry) => {
      running += entry.cashIn - entry.cashOut;
      return { ...entry, balance: running };
    });
    return withBal;
  }, [dayEntries, openingBalance]);

  const handleExport = (format: 'xlsx' | 'csv') => {
    exportSheetFile(
      dateMode === 'single' ? `Daybook_${selectedDate}` : 'Daybook_All',
      ['Date', 'Ref #', 'Type', 'Party / Category', 'Particulars', 'Payment', 'Cash In (NRS)', 'Cash Out (NRS)', 'Running Balance (NRS)'],
      rowsWithRunning.map((r) => [
        r.date,
        r.refNo,
        r.type,
        r.party,
        r.particulars,
        r.paymentMethod,
        r.cashIn,
        r.cashOut,
        Number(r.balance.toFixed(2)),
      ]),
      format
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Toolbar */}
      <div className="no-print px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs">
            <button
              type="button"
              onClick={() => {
                setDateMode('single');
                setSelectedDate(todayIso());
              }}
              className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                dateMode === 'single' && selectedDate === todayIso()
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                setDateMode('single');
                setSelectedDate(offsetDate(-1));
              }}
              className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                dateMode === 'single' && selectedDate === offsetDate(-1)
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Yesterday
            </button>
            <button
              type="button"
              onClick={() => setDateMode('all')}
              className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                dateMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Dates
            </button>
          </div>

          <DualDatePicker
            value={selectedDate}
            onChange={(next) => {
              setSelectedDate(next);
              setDateMode('single');
            }}
            compact
            className="w-[218px]"
          />

          <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs">
            {(['all', 'Sale', 'Purchase', 'Expense', 'Payment', 'Return'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  typeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'all' ? 'All' : `${t}s`}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, party, item..."
              className="pl-8 pr-3 py-1.5 w-48 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShiftModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5" />
            {t('सिफ्ट बन्द / Z-रिपोर्ट', 'Close Shift / Z-Report')}
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('डेबुक प्रिन्ट', 'Print Daybook')}
          </button>
        </div>
      </div>

      {/* Print Header */}
      <div className={shiftModalOpen ? 'hidden' : 'hidden print:block px-6 pt-6 pb-3 border-b border-slate-300'}>
        <h1 className="text-lg font-bold text-slate-900">{shopName} — Daily Daybook</h1>
        <p className="text-xs text-slate-600 font-mono mt-0.5">
          Period: {dateMode === 'single' ? selectedDate : 'All Recorded Dates'}
        </p>
      </div>

      {/* Daybook Summary Strip */}
      <div className={`${shiftModalOpen ? 'no-print ' : ''}grid grid-cols-2 lg:grid-cols-4 bg-white border-b border-slate-200 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 shrink-0`}>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Opening Balance</p>
          <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-800">
            {formatMoney(openingBalance, currency)}
          </p>
          <p className="text-[11px] text-slate-400">
            {dateMode === 'single' ? `Carried into ${selectedDate}` : 'Starting from zero'}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Cash In (Sales)</p>
          <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#107c41]">
            {formatMoney(totals.cashIn, currency)}
          </p>
          <p className="text-[11px] text-slate-400 font-mono tabular-nums">
            Cash {formatMoney(totals.cashSales, currency)} · Digital {formatMoney(totals.digitalSales, currency)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Cash Out (PO + Exp)</p>
          <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-red-700">
            {formatMoney(totals.cashOut, currency)}
          </p>
          <p className="text-[11px] text-slate-400">
            {dayEntries.filter((e) => e.cashOut > 0).length} outgoing entries
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">Closing Balance</p>
          <p
            className={`mt-0.5 text-base font-bold font-mono tabular-nums ${
              totals.closing >= 0 ? 'text-slate-900' : 'text-red-700'
            }`}
          >
            {formatMoney(totals.closing, currency)}
          </p>
          <p className="text-[11px] text-slate-400 font-mono tabular-nums">
            Day net: {totals.net >= 0 ? '+' : ''}
            {formatMoney(totals.net, currency)}
          </p>
        </div>
      </div>

      {/* Daybook Register Table */}
      <div className={shiftModalOpen ? 'no-print flex-1 overflow-auto' : 'flex-1 overflow-auto'}>
        {rowsWithRunning.length === 0 ? (
          <div className="h-full flex items-center justify-center p-10 text-center">
            <div className="max-w-sm">
              <p className="text-sm font-semibold text-slate-900">
                No transactions for {dateMode === 'single' ? selectedDate : 'this filter'}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">
                Sales, purchases, and expenses logged on this date will appear automatically in chronological order.
              </p>
              {dateMode === 'single' && (
                <button
                  type="button"
                  onClick={() => setDateMode('all')}
                  className="mt-4 px-3.5 py-1.5 text-xs font-medium text-[#107c41] border border-[#107c41]/30 hover:bg-[#e6f4ec] rounded-md"
                >
                  View All Dates
                </button>
              )}
            </div>
          </div>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-[13px]">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="w-10 border-r border-slate-200 py-2 text-center font-mono font-normal text-slate-400">#</th>
                <th className="px-3 py-2 border-r border-slate-200 text-left font-semibold">Date</th>
                <th className="px-3 py-2 border-r border-slate-200 text-left font-semibold">Ref #</th>
                <th className="px-3 py-2 border-r border-slate-200 text-left font-semibold">Type</th>
                <th className="px-3 py-2 border-r border-slate-200 text-left font-semibold">Party / Category</th>
                <th className="px-3 py-2 border-r border-slate-200 text-left font-semibold">Particulars</th>
                <th className="px-3 py-2 border-r border-slate-200 text-left font-semibold">Payment</th>
                <th className="px-3 py-2 border-r border-slate-200 text-right font-semibold">Cash In</th>
                <th className="px-3 py-2 border-r border-slate-200 text-right font-semibold">Cash Out</th>
                <th className="px-3 py-2 border-r border-slate-200 text-right font-semibold">Balance</th>
                <th className="no-print w-16 px-2 py-2 text-center font-semibold">Bill</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rowsWithRunning.map((row, idx) => (
                <tr key={row.id} className="hover:bg-slate-50/70 h-9">
                  <td className="border-r border-slate-200 bg-slate-50 text-center text-[11px] font-mono text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {formatDisplayDate(row.date, displayDateMode)}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 font-mono text-xs text-slate-800 whitespace-nowrap">
                    {row.refNo}
                  </td>
                  <td
                    className={`px-3 py-1.5 border-r border-slate-200 text-xs font-medium whitespace-nowrap ${
                      row.type === 'Sale'
                        ? 'text-emerald-700'
                        : row.type === 'Purchase'
                        ? 'text-blue-700'
                        : row.type === 'Payment'
                        ? 'text-indigo-700'
                        : row.type === 'Return'
                        ? 'text-rose-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {row.type}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 text-slate-800 max-w-[160px] truncate">
                    {row.party}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 text-slate-600 max-w-[220px] truncate">
                    {row.particulars}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 text-xs text-slate-600 whitespace-nowrap">
                    {row.paymentMethod}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-xs text-[#107c41] whitespace-nowrap">
                    {row.cashIn > 0 ? formatMoney(row.cashIn, currency) : '—'}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-xs text-red-700 whitespace-nowrap">
                    {row.cashOut > 0 ? formatMoney(row.cashOut, currency) : '—'}
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {formatMoney(row.balance, currency)}
                  </td>
                  <td className="no-print px-2 py-1 text-center">
                    {row.invoiceNo ? (
                      <button
                        type="button"
                        onClick={() => setBillInvoiceNo(row.invoiceNo!)}
                        title="Print designed bill"
                        className="p-1.5 text-slate-400 hover:text-[#107c41] hover:bg-[#e6f4ec] rounded transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="text-slate-300 text-xs">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 z-10 bg-slate-100 border-t-2 border-slate-300 font-semibold text-xs">
              <tr className="h-9">
                <td className="border-r border-slate-200 text-center font-mono text-slate-500">Σ</td>
                <td colSpan={6} className="px-3 py-1.5 border-r border-slate-200 text-slate-700">
                  {rowsWithRunning.length} entries · Closing balance includes opening {formatMoney(openingBalance, currency)}
                </td>
                <td className="px-3 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-[#107c41]">
                  {formatMoney(totals.cashIn, currency)}
                </td>
                <td className="px-3 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-red-700">
                  {formatMoney(totals.cashOut, currency)}
                </td>
                <td className="px-3 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-slate-900">
                  {formatMoney(totals.closing, currency)}
                </td>
                <td className="no-print" />
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* Bill Modal */}
      {billInvoiceNo && billSales.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-auto">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl overflow-hidden my-auto">
            <div className="no-print px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-semibold text-slate-700">
                Bill Preview · {billInvoiceNo} ({billTemplate.paperSize})
              </span>
              <button type="button" onClick={() => setBillInvoiceNo(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-slate-50 overflow-auto max-h-[75vh] print:p-0 print:bg-white print:max-h-none">
              <BillPreview
                template={billTemplate}
                sales={billSales}
                customer={customers.find((c) => c.name === billSales[0].customerName)}
                currency={currency}
                dateMode={displayDateMode}
              />
            </div>
            <div className="no-print px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBillInvoiceNo(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {shiftModalOpen && (
        <ShiftClosingModal
          uid={uid}
          shopName={shopName}
          currency={currency}
          billTemplate={billTemplate}
          sales={sales}
          payments={payments}
          expenses={expenses}
          salesReturns={salesReturns}
          defaultDate={dateMode === 'single' ? selectedDate : todayIso()}
          onClose={() => setShiftModalOpen(false)}
          onSaved={(saved) =>
            onNotify?.(
              t(
                `सिफ्ट बन्द ${saved.shiftNo} सेभ भयो।`,
                `Shift closing ${saved.shiftNo} saved.`
              )
            )
          }
        />
      )}
    </div>
  );
}
