import { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  Download,
  Plus,
  Printer,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import {
  Account,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  Expense,
  JOURNAL_ACCOUNT_TYPES,
  JournalAccountType,
  JournalEntry,
  JournalLine,
  PayrollRun,
  Product,
  Purchase,
  Sale,
  Supplier,
  formatMoney,
  todayIso,
} from '../types/erp';
import { JournalEntryInput } from '../lib/erpService';
import { formatDisplayDate } from '../lib/nepaliDate';
import { exportSheetFile } from '../lib/excelIO';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface JournalsSheetProps {
  currency: CurrencyCode;
  dateMode: DateDisplayMode;
  periodLockDate?: string;
  journals: JournalEntry[];
  accounts: Account[];
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: Supplier[];
  payrollRuns: PayrollRun[];
  onCreateJournal: (input: JournalEntryInput) => Promise<void>;
  onDeleteJournal: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const SUGGESTED_ACCOUNTS: { name: string; type: JournalAccountType }[] = [
  { name: 'Cash in Hand', type: 'Asset' },
  { name: 'Bank Account', type: 'Asset' },
  { name: 'Accounts Receivable', type: 'Asset' },
  { name: 'Inventory / Stock', type: 'Asset' },
  { name: 'Office Equipment', type: 'Asset' },
  { name: 'Accounts Payable', type: 'Liability' },
  { name: 'Output VAT Payable', type: 'Liability' },
  { name: 'TDS Payable', type: 'Liability' },
  { name: 'Loan Payable', type: 'Liability' },
  { name: 'Owner Capital', type: 'Equity' },
  { name: 'Owner Drawings', type: 'Equity' },
  { name: 'Sales Revenue', type: 'Income' },
  { name: 'Other Income', type: 'Income' },
  { name: 'Purchases / COGS', type: 'Expense' },
  { name: 'Rent Expense', type: 'Expense' },
  { name: 'Salaries & Wages', type: 'Expense' },
  { name: 'Utilities Expense', type: 'Expense' },
  { name: 'Depreciation Expense', type: 'Expense' },
  { name: 'Bank Charges', type: 'Expense' },
  { name: 'Miscellaneous Expense', type: 'Expense' },
];

interface TrialBalanceRow {
  accountName: string;
  accountType: JournalAccountType;
  debit: number;
  credit: number;
  source: string;
}

const EMPTY_LINE = (): JournalLine => ({
  accountName: '',
  accountType: 'Expense',
  debit: 0,
  credit: 0,
  partyName: '',
});

export function JournalsSheet({
  currency,
  dateMode,
  periodLockDate,
  journals,
  accounts,
  products,
  sales,
  purchases,
  expenses,
  customers,
  suppliers,
  payrollRuns,
  onCreateJournal,
  onDeleteJournal,
  onNotify,
}: JournalsSheetProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'vouchers' | 'trial-balance'>('vouchers');
  const [showNew, setShowNew] = useState(false);

  const nextVoucherNo = useMemo(() => {
    const nums = journals
      .map((j) => Number(j.voucherNo.replace(/\D/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0);
    const max = nums.length ? Math.max(...nums) : 0;
    return `JV-${String(max + 1).padStart(4, '0')}`;
  }, [journals]);

  const accountSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: { name: string; type: JournalAccountType }[] = [];
    for (const a of accounts) {
      const key = a.name.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ name: a.name, type: 'Asset' });
      }
    }
    for (const s of SUGGESTED_ACCOUNTS) {
      const key = s.name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(s);
      }
    }
    for (const j of journals) {
      for (const ln of j.lines) {
        const key = ln.accountName.trim().toLowerCase();
        if (key && !seen.has(key)) {
          seen.add(key);
          list.push({ name: ln.accountName, type: ln.accountType });
        }
      }
    }
    return list;
  }, [accounts, journals]);

  const trialBalance = useMemo<{
    rows: TrialBalanceRow[];
    totalDebit: number;
    totalCredit: number;
    difference: number;
  }>(() => {
    const map = new Map<string, TrialBalanceRow>();
    const add = (
      accountName: string,
      accountType: JournalAccountType,
      debit: number,
      credit: number,
      source: string
    ) => {
      const key = `${accountType}::${accountName.trim().toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.debit += debit;
        existing.credit += credit;
        if (!existing.source.includes(source)) {
          existing.source = `${existing.source}, ${source}`;
        }
      } else {
        map.set(key, {
          accountName: accountName.trim(),
          accountType,
          debit,
          credit,
          source,
        });
      }
    };

    // Operational ledger snapshot
    for (const acc of accounts) {
      if (acc.balance > 0) add(acc.name, 'Asset', acc.balance, 0, 'Accounts');
      else if (acc.balance < 0) add(acc.name, 'Asset', 0, Math.abs(acc.balance), 'Accounts');
    }

    const inventoryValue = products.reduce((a, p) => a + p.costPrice * p.stockQty, 0);
    if (inventoryValue > 0) add('Inventory / Stock', 'Asset', inventoryValue, 0, 'Inventory');

    const arTotal = customers.reduce((a, c) => a + Math.max(0, c.balanceDue), 0);
    if (arTotal > 0) add('Accounts Receivable', 'Asset', arTotal, 0, 'Customers');

    const apTotal = suppliers.reduce((a, s) => a + Math.max(0, s.balanceOwed), 0);
    if (apTotal > 0) add('Accounts Payable', 'Liability', 0, apTotal, 'Suppliers');

    const activeSales = sales.filter((s) => s.status !== 'Voided');
    const netSalesRev = activeSales.reduce((a, s) => a + Math.max(0, s.totalAmount - s.taxAmount), 0);
    const outputVat = activeSales.reduce((a, s) => a + Math.max(0, s.taxAmount), 0);
    if (netSalesRev > 0) add('Sales Revenue', 'Income', 0, netSalesRev, 'Sales');
    if (outputVat > 0) add('Output VAT Payable', 'Liability', 0, outputVat, 'Sales');

    const activePurchases = purchases.filter((p) => p.status !== 'Cancelled');
    const inputVat = activePurchases.reduce((a, p) => a + Math.max(0, p.vatAmount ?? 0), 0);
    const netPurchases = activePurchases.reduce(
      (a, p) => a + Math.max(0, p.totalCost - (p.vatMode === 'inclusive' ? p.vatAmount ?? 0 : 0)),
      0
    );
    if (netPurchases > 0) add('Purchases / COGS', 'Expense', netPurchases, 0, 'Purchases');
    if (inputVat > 0) add('Input VAT Credit', 'Asset', inputVat, 0, 'Purchases');

    const expByCat = new Map<string, number>();
    for (const e of expenses) {
      expByCat.set(e.category, (expByCat.get(e.category) ?? 0) + e.amount);
    }
    for (const [cat, amt] of expByCat.entries()) {
      if (amt > 0) add(`${cat} Expense`, 'Expense', amt, 0, 'Expenses');
    }

    const paidPayroll = payrollRuns
      .filter((r) => r.status === 'Paid')
      .reduce((a, r) => a + r.totalGross, 0);
    if (paidPayroll > 0) add('Payroll Salaries', 'Expense', paidPayroll, 0, 'Payroll');

    // Manual double-entry journal vouchers
    for (const j of journals) {
      for (const ln of j.lines) {
        add(ln.accountName, ln.accountType, ln.debit, ln.credit, 'Journal');
      }
    }

    const typeOrder: Record<JournalAccountType, number> = {
      Asset: 1,
      Liability: 2,
      Equity: 3,
      Income: 4,
      Expense: 5,
    };

    const rows = Array.from(map.values())
      .map((r) => {
        const net = r.debit - r.credit;
        return {
          ...r,
          debit: net > 0 ? Math.round(net * 100) / 100 : 0,
          credit: net < 0 ? Math.round(Math.abs(net) * 100) / 100 : 0,
        };
      })
      .filter((r) => r.debit > 0 || r.credit > 0)
      .sort((a, b) => typeOrder[a.accountType] - typeOrder[b.accountType] || a.accountName.localeCompare(b.accountName));

    const totalDebit = Math.round(rows.reduce((a, r) => a + r.debit, 0) * 100) / 100;
    const totalCredit = Math.round(rows.reduce((a, r) => a + r.credit, 0) * 100) / 100;
    return {
      rows,
      totalDebit,
      totalCredit,
      difference: Math.round((totalDebit - totalCredit) * 100) / 100,
    };
  }, [accounts, products, customers, suppliers, sales, purchases, expenses, payrollRuns, journals]);

  const totalJournalVolume = useMemo(
    () => journals.reduce((a, j) => a + j.totalDebit, 0),
    [journals]
  );

  const handleExportVouchers = () => {
    const rows: (string | number)[][] = [];
    for (const j of journals) {
      for (const ln of j.lines) {
        rows.push([
          j.voucherNo,
          j.date,
          j.narration,
          ln.accountName,
          ln.accountType,
          ln.partyName || '',
          ln.debit,
          ln.credit,
        ]);
      }
    }
    exportSheetFile(
      `Journal_Vouchers_${todayIso()}`,
      ['Voucher No', 'Date (AD)', 'Narration', 'Account', 'Type', 'Party', 'Debit', 'Credit'],
      rows,
      'csv'
    );
    onNotify(t('जर्नल CSV डाउनलोड भयो।', 'Journal vouchers exported to CSV.'));
  };

  const handleExportTrialBalance = () => {
    const rows: (string | number)[][] = trialBalance.rows.map((r) => [
      r.accountName,
      r.accountType,
      r.source,
      r.debit,
      r.credit,
    ]);
    rows.push(['TOTAL', '', '', trialBalance.totalDebit, trialBalance.totalCredit]);
    exportSheetFile(
      `Trial_Balance_${todayIso()}`,
      ['Account Name', 'Type', 'Source', 'Debit (NRS)', 'Credit (NRS)'],
      rows,
      'csv'
    );
    onNotify(t('ट्रायल ब्यालेन्स CSV डाउनलोड भयो।', 'Trial balance exported to CSV.'));
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50 p-4 sm:p-6 space-y-4">
      {/* Header */}
      {periodLockDate && (
        <div className="bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2 text-xs text-amber-900">
          Books locked through <strong className="font-mono">{formatDisplayDate(periodLockDate, dateMode)}</strong>. New journal vouchers must use a later date.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-md bg-[#e8f4ed] text-[#107c41] flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t('जर्नल भाउचर र ट्रायल ब्यालेन्स', 'Journal Vouchers & Trial Balance')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'दोहोरो प्रविष्टि (Debit = Credit) भाउचर र स्वतः गणना हुने ट्रायल ब्यालेन्स।',
                'Record balanced double-entry adjustments and inspect your combined trial balance.'
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={tab === 'vouchers' ? handleExportVouchers : handleExportTrialBalance}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            {t('CSV', 'Export CSV')}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('प्रिन्ट', 'Print')}
          </button>
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('नयाँ जर्नल भाउचर', 'New Journal Entry')}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {t('जम्मा जर्नल भाउचर', 'Posted Vouchers')}
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">{journals.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {t('जर्नल कुल कारोबार', 'Total Journal Volume')}
          </div>
          <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
            {formatMoney(totalJournalVolume, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            {t('ट्रायल ब्यालेन्स फरक (Opening/Equity)', 'Trial Balance Diff')}
          </div>
          <div
            className={`text-lg font-bold font-mono mt-0.5 ${
              Math.abs(trialBalance.difference) < 0.01 ? 'text-[#107c41]' : 'text-amber-700'
            }`}
          >
            {formatMoney(trialBalance.difference, currency)}
          </div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-xs">
        <button
          type="button"
          onClick={() => setTab('vouchers')}
          className={`px-3 py-1.5 rounded font-semibold transition-colors ${
            tab === 'vouchers' ? 'bg-[#107c41] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('जर्नल भाउचरहरू', 'Journal Vouchers')} ({journals.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('trial-balance')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
            tab === 'trial-balance' ? 'bg-[#107c41] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Scale className="w-3.5 h-3.5" />
          {t('ट्रायल ब्यालेन्स', 'Trial Balance')} ({trialBalance.rows.length})
        </button>
      </div>

      {/* Vouchers Tab */}
      {tab === 'vouchers' && (
        <div className="space-y-3">
          {journals.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center text-xs text-slate-400">
              {t(
                'अहिलेसम्म कुनै जर्नल भाउचर छैन। पूँजी, ह्रासकट्टी, वा समायोजन प्रविष्टिका लागि "नयाँ जर्नल भाउचर" थिच्नुहोस्।',
                'No journal vouchers posted yet. Click "New Journal Entry" to record opening equity, depreciation, or manual adjustments.'
              )}
            </div>
          ) : (
            journals.map((j) => (
              <div key={j.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <span className="font-mono font-bold text-[#107c41]">{j.voucherNo}</span>
                    <span className="text-slate-600 font-mono">
                      {formatDisplayDate(j.date, dateMode)}
                    </span>
                    <span className="font-medium text-slate-900 truncate">{j.narration}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold text-slate-700">
                      {formatMoney(j.totalDebit, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteJournal(j.id)}
                      className="no-print p-1 text-slate-400 hover:text-red-600 rounded"
                      title={t('भाउचर हटाउनुहोस्', 'Delete / reverse voucher')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse min-w-[560px]">
                    <thead className="text-[11px] text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-1.5 text-left font-medium">{t('खाता', 'Account')}</th>
                        <th className="px-4 py-1.5 text-left font-medium">{t('प्रकार', 'Type')}</th>
                        <th className="px-4 py-1.5 text-left font-medium">{t('पार्टी', 'Party')}</th>
                        <th className="px-4 py-1.5 text-right font-medium">{t('डेबिट', 'Debit')}</th>
                        <th className="px-4 py-1.5 text-right font-medium">{t('क्रेडिट', 'Credit')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {j.lines.map((ln, idx) => (
                        <tr key={idx}>
                          <td className={`px-4 py-2 text-slate-900 ${ln.credit > 0 ? 'pl-8' : 'font-medium'}`}>
                            {ln.accountName}
                          </td>
                          <td className="px-4 py-2 text-slate-500">{ln.accountType}</td>
                          <td className="px-4 py-2 text-slate-500">{ln.partyName || '—'}</td>
                          <td className="px-4 py-2 text-right font-mono text-slate-900">
                            {ln.debit > 0 ? formatMoney(ln.debit, currency) : '—'}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-slate-900">
                            {ln.credit > 0 ? formatMoney(ln.credit, currency) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Trial Balance Tab */}
      {tab === 'trial-balance' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">
              {t('समेकित ट्रायल ब्यालेन्स (अभियान + जर्नल)', 'Combined Trial Balance (Books + Journals)')}
            </span>
            <span className="text-[11px] text-slate-500">
              {t(
                'सुरुवाती पूँजी (Owner Capital) फरकलाई जर्नल भाउचरबाट समायोजन गर्न सक्नुहुन्छ।',
                'Post an Owner Capital / Opening Balance journal voucher to bring any opening variance to zero.'
              )}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[640px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">{t('खाताको नाम', 'Account')}</th>
                  <th className="px-4 py-2.5 text-left font-semibold">{t('समूह', 'Type')}</th>
                  <th className="px-4 py-2.5 text-left font-semibold">{t('स्रोत', 'Source')}</th>
                  <th className="px-4 py-2.5 text-right font-semibold">{t('डेबिट', 'Debit')}</th>
                  <th className="px-4 py-2.5 text-right font-semibold">{t('क्रेडिट', 'Credit')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {trialBalance.rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      {t('डाटा उपलब्ध छैन।', 'No balances available yet.')}
                    </td>
                  </tr>
                ) : (
                  trialBalance.rows.map((r) => (
                    <tr key={`${r.accountType}-${r.accountName}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-medium text-slate-900">{r.accountName}</td>
                      <td className="px-4 py-2 text-slate-600">{r.accountType}</td>
                      <td className="px-4 py-2 text-slate-500 text-[11px]">{r.source}</td>
                      <td className="px-4 py-2 text-right font-mono text-slate-900">
                        {r.debit > 0 ? formatMoney(r.debit, currency) : '—'}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-slate-900">
                        {r.credit > 0 ? formatMoney(r.credit, currency) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                <tr>
                  <td colSpan={3} className="px-4 py-2.5 text-right">
                    {t('कुल जम्मा', 'TOTAL')}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">
                    {formatMoney(trialBalance.totalDebit, currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">
                    {formatMoney(trialBalance.totalCredit, currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {showNew && (
        <NewJournalModal
          currency={currency}
          periodLockDate={periodLockDate}
          defaultVoucherNo={nextVoucherNo}
          suggestions={accountSuggestions}
          customers={customers}
          suppliers={suppliers}
          onClose={() => setShowNew(false)}
          onSubmit={async (input) => {
            await onCreateJournal(input);
            setShowNew(false);
          }}
        />
      )}
    </div>
  );
}

function NewJournalModal({
  currency,
  periodLockDate,
  defaultVoucherNo,
  suggestions,
  customers,
  suppliers,
  onClose,
  onSubmit,
}: {
  currency: CurrencyCode;
  periodLockDate?: string;
  defaultVoucherNo: string;
  suggestions: { name: string; type: JournalAccountType }[];
  customers: Customer[];
  suppliers: Supplier[];
  onClose: () => void;
  onSubmit: (input: JournalEntryInput) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [voucherNo, setVoucherNo] = useState(defaultVoucherNo);
  const [date, setDate] = useState(todayIso());
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<JournalLine[]>([
    { accountName: '', accountType: 'Expense', debit: 0, credit: 0, partyName: '' },
    { accountName: 'Cash in Hand', accountType: 'Asset', debit: 0, credit: 0, partyName: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const partyNames = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => set.add(c.name));
    suppliers.forEach((s) => set.add(s.name));
    return Array.from(set).sort();
  }, [customers, suppliers]);

  const totalDebit = useMemo(
    () => Math.round(lines.reduce((a, l) => a + (Number(l.debit) || 0), 0) * 100) / 100,
    [lines]
  );
  const totalCredit = useMemo(
    () => Math.round(lines.reduce((a, l) => a + (Number(l.credit) || 0), 0) * 100) / 100,
    [lines]
  );
  const diff = Math.round((totalDebit - totalCredit) * 100) / 100;
  const isBalanced = totalDebit > 0 && Math.abs(diff) < 0.01;

  const updateLine = (idx: number, patch: Partial<JournalLine>) => {
    setLines((prev) =>
      prev.map((ln, i) => {
        if (i !== idx) return ln;
        const next = { ...ln, ...patch };
        if (patch.accountName !== undefined) {
          const hit = suggestions.find(
            (s) => s.name.toLowerCase() === patch.accountName?.trim().toLowerCase()
          );
          if (hit) next.accountType = hit.type;
        }
        return next;
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (periodLockDate && date <= periodLockDate) {
      setError(`Period is locked through ${periodLockDate}. Choose a date after ${periodLockDate}.`);
      return;
    }
    if (!narration.trim()) {
      setError(t('विवरण (Narration) लेख्नुहोस्।', 'Enter a narration for this voucher.'));
      return;
    }
    const nonEmpty = lines.filter((l) => l.accountName.trim() && (l.debit > 0 || l.credit > 0));
    if (nonEmpty.length < 2) {
      setError(t('कम्तिमा २ लाइनमा खाता र रकम भर्नुहोस्।', 'Enter at least 2 lines with accounts and amounts.'));
      return;
    }
    if (!isBalanced) {
      setError(t('कुल डेबिट र क्रेडिट बराबर हुनुपर्छ।', 'Total Debit must equal Total Credit.'));
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        voucherNo: voucherNo.trim() || defaultVoucherNo,
        date,
        narration: narration.trim(),
        lines: nonEmpty,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save journal entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {t('नयाँ दोहोरो प्रविष्टि जर्नल भाउचर', 'New Double-Entry Journal Voucher')}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {t('भाउचर नं.', 'Voucher No')}
              </label>
              <input
                type="text"
                required
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मिति', 'Date')}</label>
              <DualDatePicker value={date} onChange={setDate} />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {t('विवरण / Narration', 'Narration')}
              </label>
              <input
                type="text"
                required
                maxLength={240}
                placeholder="e.g., Opening capital, Depreciation"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <datalist id="jv-account-options">
            {suggestions.map((s) => (
              <option key={s.name} value={s.name} />
            ))}
          </datalist>
          <datalist id="jv-party-options">
            {partyNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[600px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-2.5 py-2 text-left font-semibold">{t('खाता', 'Account')}</th>
                  <th className="px-2.5 py-2 text-left font-semibold w-28">{t('प्रकार', 'Type')}</th>
                  <th className="px-2.5 py-2 text-left font-semibold w-32">{t('पार्टी (ऐच्छिक)', 'Party')}</th>
                  <th className="px-2.5 py-2 text-right font-semibold w-28">{t('डेबिट', 'Debit')}</th>
                  <th className="px-2.5 py-2 text-right font-semibold w-28">{t('क्रेडिट', 'Credit')}</th>
                  <th className="px-2 py-2 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {lines.map((ln, idx) => (
                  <tr key={idx}>
                    <td className="p-1.5">
                      <input
                        type="text"
                        list="jv-account-options"
                        placeholder="Account name"
                        value={ln.accountName}
                        onChange={(e) => updateLine(idx, { accountName: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="p-1.5">
                      <select
                        value={ln.accountType}
                        onChange={(e) =>
                          updateLine(idx, { accountType: e.target.value as JournalAccountType })
                        }
                        className="w-full px-1.5 py-1.5 border border-slate-200 rounded bg-white"
                      >
                        {JOURNAL_ACCOUNT_TYPES.map((tp) => (
                          <option key={tp} value={tp}>
                            {tp}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        list="jv-party-options"
                        placeholder="Optional"
                        value={ln.partyName}
                        onChange={(e) => updateLine(idx, { partyName: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={ln.debit || ''}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          updateLine(idx, { debit: v, credit: v > 0 ? 0 : ln.credit });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-right font-mono"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={ln.credit || ''}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          updateLine(idx, { credit: v, debit: v > 0 ? 0 : ln.debit });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded text-right font-mono"
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      {lines.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={lines.length >= 20}
              onClick={() => setLines((prev) => [...prev, EMPTY_LINE()])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#107c41] border border-[#107c41]/30 bg-[#e8f4ed] hover:bg-[#d8ecdf] rounded-md disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('लाइन थप्नुहोस्', 'Add Line')}
            </button>

            <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
              <span>
                Dr: <strong>{formatMoney(totalDebit, currency)}</strong>
              </span>
              <span>
                Cr: <strong>{formatMoney(totalCredit, currency)}</strong>
              </span>
              {isBalanced ? (
                <span className="inline-flex items-center gap-1 text-[#107c41] font-semibold font-sans">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t('मिल्यो', 'Balanced')}
                </span>
              ) : (
                <span className="text-amber-700 font-semibold">
                  {t('फरक:', 'Diff:')} {formatMoney(diff, currency)}
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
            >
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || !isBalanced}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-50"
            >
              {saving ? t('सेभ हुँदैछ...', 'Saving...') : t('भाउचर पोस्ट गर्नुहोस्', 'Post Voucher')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
