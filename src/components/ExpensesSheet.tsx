import { useMemo, useState } from 'react';
import { Plus, Search, Download, X } from 'lucide-react';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  Expense,
  ExpenseCategory,
  ExpensePaymentMethod,
  formatMoney,
  todayIso,
} from '../types/erp';
import { ExpenseInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';
import { useLanguage } from '../context/LanguageContext';

interface ExpensesSheetProps {
  currency: CurrencyCode;
  expenses: Expense[];
  onAddExpense: (input: ExpenseInput) => Promise<void>;
  onUpdateExpense: (id: string, patch: Partial<ExpenseInput>) => Promise<void>;
  onDeleteExpense: (expense: Expense) => Promise<void>;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

export function ExpensesSheet({
  currency,
  expenses,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onActiveCellChange,
}: ExpensesSheetProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ExpenseCategory>('all');
  const [showAdd, setShowAdd] = useState(false);

  const [form, setForm] = useState<ExpenseInput>({
    refNo: '',
    date: todayIso(),
    category: 'Utilities',
    description: '',
    amount: 0,
    paymentMethod: 'Bank Transfer',
  });
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        e.refNo.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
      );
    });
  }, [expenses, search, catFilter]);

  const columns: GridColumn<Expense>[] = useMemo(
    () => [
      { key: 'refNo', header: t('रेफ #', 'Ref #'), mono: true, editable: true, getValue: (r) => r.refNo },
      { key: 'date', header: t('मिति', 'Date'), mono: true, editable: true, type: 'date', getValue: (r) => r.date },
      {
        key: 'category',
        header: t('श्रेणी', 'Category'),
        editable: true,
        type: 'select',
        options: EXPENSE_CATEGORIES,
        getValue: (r) => r.category,
      },
      {
        key: 'description',
        header: t('विवरण', 'Description'),
        editable: true,
        getValue: (r) => r.description,
        summary: (rows) => `${rows.length} ${t('प्रविष्टि', 'entries')}`,
      },
      {
        key: 'amount',
        header: t('रकम', 'Amount'),
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.amount,
        format: (v) => formatMoney(Number(v), currency),
        summary: (rows) => formatMoney(rows.reduce((a, r) => a + r.amount, 0), currency),
      },
      {
        key: 'paymentMethod',
        header: t('भुक्तानी माध्यम', 'Payment Method'),
        editable: true,
        type: 'select',
        options: EXPENSE_PAYMENT_METHODS,
        getValue: (r) => r.paymentMethod,
      },
    ],
    [currency, t]
  );

  const openAdd = () => {
    setForm({
      refNo: `EXP-${301 + expenses.length}`,
      date: todayIso(),
      category: 'Utilities',
      description: '',
      amount: 0,
      paymentMethod: 'Bank Transfer',
    });
    setShowAdd(true);
  };

  const submitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAddExpense(form);
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('रेफ वा विवरण खोज्नुहोस्...', 'Search ref, description...')}
              className="pl-8 pr-3 py-1.5 w-full text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'all' | ExpenseCategory)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
          >
            <option value="all">{t('सबै श्रेणी', 'All Categories')}</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              exportSheetFile(
                'Expenses',
                ['Ref No', 'Date', 'Category', 'Description', 'Amount', 'Payment Method'],
                filtered.map((e) => [e.refNo, e.date, e.category, e.description, e.amount, e.paymentMethod]),
                'xlsx'
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('खर्च थप्नुहोस्', 'Log Expense')}
          </button>
        </div>
      </div>

      <SpreadsheetGrid
        rows={filtered}
        columns={columns}
        onEditCell={async (row, key, val) => {
          if (key === 'amount') {
            const n = Number(val);
            if (!Number.isFinite(n) || n <= 0) return;
            await onUpdateExpense(row.id, { amount: n });
          } else {
            await onUpdateExpense(row.id, { [key]: val } as Partial<ExpenseInput>);
          }
        }}
        onDeleteRow={(row) => {
          onDeleteExpense(row);
        }}
        onActiveCellChange={onActiveCellChange}
        emptyTitle={t('कुनै सञ्चालन खर्च रेकर्ड छैन', 'No operating expenses logged')}
        emptyDescription={t(
          'भाडा, बत्ती, तलब र पसल खर्च रेकर्ड गर्नुहोस् ताकि खुद नाफा सही देखियोस्।',
          'Record rent, utilities, payroll, and shop supplies so Net Profit is calculated accurately on your Summary sheet.'
        )}
        emptyAction={
          <button
            type="button"
            onClick={openAdd}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            {t('पहिलो खर्च थप्नुहोस्', 'Log First Expense')}
          </button>
        }
      />

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                {t('सञ्चालन खर्च थप्नुहोस्', 'Log Operating Expense')}
              </h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitAdd} className="p-5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('रेफ #', 'Ref #')}</label>
                <input
                  type="text"
                  required
                  value={form.refNo}
                  onChange={(e) => setForm({ ...form, refNo: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('मिति', 'Date')}</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('श्रेणी', 'Category')}</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('रकम', 'Amount')}</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={form.amount || ''}
                  onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">{t('विवरण', 'Description')}</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  placeholder={t('मासिक भाडा, बिजुली, झोला...', 'Monthly store rent, electricity, bags...')}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">{t('भुक्तानी माध्यम', 'Payment Method')}</label>
                <select
                  value={form.paymentMethod}
                  onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as ExpensePaymentMethod })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  {EXPENSE_PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 pt-2 flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">
                  {t('रद्द', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {saving ? t('सुरक्षित हुँदै...', 'Saving...') : t('खर्च सेभ गर्नुहोस्', 'Save Expense')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
