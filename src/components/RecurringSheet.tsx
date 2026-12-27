import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Play,
  Pause,
  FilePlus2,
  Trash2,
  X,
  CalendarClock,
} from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  DateDisplayMode,
  Product,
  RecurringDayMode,
  RecurringInvoice,
  RecurringItem,
  formatMoney,
  todayIso,
} from '../types/erp';
import { RecurringInvoiceInput } from '../lib/erpService';
import { adToBs, bsToAd, formatDisplayDate, getBsMonthDays } from '../lib/nepaliDate';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

export function computeNextBsRunDate(
  currentRunAdIso: string,
  dayMode: RecurringDayMode,
  dayOfMonth: number
): string {
  const bs = adToBs(currentRunAdIso);
  if (bs) {
    let nextYear = bs.year;
    let nextMonth = bs.month + 1;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    const maxDay = getBsMonthDays(nextYear, nextMonth);
    const targetDay = dayMode === 'last_day' ? maxDay : Math.min(maxDay, Math.max(1, dayOfMonth));
    const converted = bsToAd(nextYear, nextMonth, targetDay);
    if (converted) return converted;
  }
  // Fallback to AD next month if outside BS lookup table range
  const m = currentRunAdIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return todayIso();
  const y = Number(m[1]);
  const mo = Number(m[2]); // 1..12
  const nextY = mo === 12 ? y + 1 : y;
  const nextMo = mo === 12 ? 1 : mo + 1;
  const lastDay = new Date(Date.UTC(nextY, nextMo, 0)).getUTCDate();
  const target = dayMode === 'last_day' ? lastDay : Math.min(lastDay, Math.max(1, dayOfMonth));
  return `${nextY}-${String(nextMo).padStart(2, '0')}-${String(target).padStart(2, '0')}`;
}

interface RecurringSheetProps {
  currency: CurrencyCode;
  defaultTaxRate: number;
  dateMode: DateDisplayMode;
  templates: RecurringInvoice[];
  products: Product[];
  customers: Customer[];
  onCreateTemplate: (input: RecurringInvoiceInput) => Promise<void>;
  onToggleActive: (tpl: RecurringInvoice) => Promise<void>;
  onGenerateInvoice: (tpl: RecurringInvoice, nextRunDate: string) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
}

export function RecurringSheet({
  currency,
  defaultTaxRate,
  dateMode,
  templates,
  products,
  customers,
  onCreateTemplate,
  onToggleActive,
  onGenerateInvoice,
  onDeleteTemplate,
}: RecurringSheetProps) {
  const { t } = useLanguage();
  const today = todayIso();
  const [search, setSearch] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const summary = useMemo(() => {
    const active = templates.filter((x) => x.active);
    const due = active.filter((x) => x.nextRunDate <= today);
    const monthlyTotal = active.reduce((a, x) => a + x.totalAmount, 0);
    return {
      total: templates.length,
      activeCount: active.length,
      dueCount: due.length,
      monthlyTotal,
    };
  }, [templates, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((x) => {
      if (!q) return true;
      return (
        x.templateName.toLowerCase().includes(q) ||
        x.customerName.toLowerCase().includes(q) ||
        x.notes.toLowerCase().includes(q)
      );
    });
  }, [templates, search]);

  const handleAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-white">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">{t('जम्मा टेम्प्लेट', 'Total Templates')}</p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">{summary.total}</p>
        </div>
        <div className={`px-4 py-3 ${summary.dueCount > 0 ? 'bg-amber-50/50' : ''}`}>
          <p className={`text-[11px] font-medium ${summary.dueCount > 0 ? 'text-amber-800' : 'text-slate-500'}`}>
            {t('बिल काट्न बाँकी', 'Due Now')}
          </p>
          <p className={`mt-0.5 text-lg font-bold font-mono tabular-nums ${summary.dueCount > 0 ? 'text-amber-900' : 'text-slate-700'}`}>
            {summary.dueCount}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-emerald-700">{t('सक्रिय टेम्प्लेट', 'Active Schedules')}</p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-800">{summary.activeCount}</p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">{t('मासिक अनुमानित बिल', 'Monthly Expected')}</p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
            {formatMoney(summary.monthlyTotal, currency)}
          </p>
        </div>
      </div>

      {/* Info banner */}
      <div className="px-4 py-2 bg-[#f6fbf8] border-b border-slate-200 flex items-center gap-2 text-[11px] text-[#0d5a2e]">
        <CalendarClock className="w-3.5 h-3.5 text-[#107c41] shrink-0" />
        <span>
          {t(
            'सुरक्षाको लागि बिलहरू स्वतः बन्दैनन् — समय पुगेपछि "बिल बनाउनुहोस्" क्लिक गर्नुहोस्। अर्को मिति BS महिना अनुसार स्वतः सरेर सेभ हुन्छ।',
            'Invoices are never posted silently — click "Generate Invoice" when due. Next run date advances cleanly using BS month lengths.'
          )}
        </span>
      </div>

      {/* Toolbar */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('टेम्प्लेट वा ग्राहक खोज्नुहोस्...', 'Search template or customer...')}
            className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {t('नयाँ दोहोरिने बिल', 'New Template')}
        </button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs border-collapse min-w-[820px]">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
            <tr>
              <th className="px-3 py-2.5 text-left font-semibold">{t('टेम्प्लेट', 'Template')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('ग्राहक', 'Customer')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('तालिका (BS)', 'Schedule (BS)')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('अर्को मिति', 'Next Run')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('पछिल्लो बिल', 'Last Run')}</th>
              <th className="px-3 py-2.5 text-right font-semibold">{t('रकम', 'Amount')}</th>
              <th className="px-3 py-2.5 text-center font-semibold">{t('स्थिति', 'Status')}</th>
              <th className="px-3 py-2.5 text-right font-semibold">{t('कार्य', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                  {t(
                    'कुनै दोहोरिने बिल टेम्प्लेट छैन। मासिक भाडा, सेवा शुल्क वा नियमित अर्डरको लागि नयाँ टेम्प्लेट बनाउनुहोस्।',
                    'No recurring invoice templates yet. Add one for monthly rent, retainers, or regular supply bills.'
                  )}
                </td>
              </tr>
            ) : (
              filtered.map((tpl) => {
                const isDue = tpl.active && tpl.nextRunDate <= today;
                const isBusy = busyId === tpl.id;
                const scheduleText =
                  tpl.dayMode === 'last_day'
                    ? t('महिनाको अन्तिम दिन', 'Last day of BS month')
                    : t(`हरेक महिनाको ${tpl.dayOfMonth} गते`, `BS day ${tpl.dayOfMonth} monthly`);
                return (
                  <tr key={tpl.id} className={`hover:bg-slate-50 ${isDue ? 'bg-amber-50/30' : ''}`}>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{tpl.templateName}</p>
                      <p className="text-[11px] text-slate-500">
                        {tpl.items.length} {tpl.items.length === 1 ? 'item' : 'items'}
                        {tpl.notes ? ` · ${tpl.notes}` : ''}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-800">{tpl.customerName}</td>
                    <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{scheduleText}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                      <span>{formatDisplayDate(tpl.nextRunDate, dateMode)}</span>
                      {isDue && (
                        <span className="ml-2 inline-block px-1.5 py-0.5 text-[10px] font-sans font-semibold bg-amber-100 text-amber-900 rounded">
                          {t('बाँकी', 'DUE')}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                      {tpl.lastRunDate ? formatDisplayDate(tpl.lastRunDate, dateMode) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(tpl.totalAmount, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${
                          tpl.active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {tpl.active ? t('सक्रिय', 'Active') : t('रोकिएको', 'Paused')}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            const nextDate = computeNextBsRunDate(
                              tpl.nextRunDate,
                              tpl.dayMode,
                              tpl.dayOfMonth
                            );
                            handleAction(tpl.id, () => onGenerateInvoice(tpl, nextDate));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded disabled:opacity-50 whitespace-nowrap"
                        >
                          <FilePlus2 className="w-3 h-3" />
                          <span>{t('बिल बनाउनुहोस्', 'Generate Invoice')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(tpl.id, () => onToggleActive(tpl))}
                          title={tpl.active ? t('रोक्नुहोस्', 'Pause') : t('सक्रिय गर्नुहोस्', 'Resume')}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 rounded disabled:opacity-50"
                        >
                          {tpl.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(tpl.id, () => onDeleteTemplate(tpl.id))}
                          title={t('मेटाउनुहोस्', 'Delete')}
                          className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {showNew && (
        <NewRecurringModal
          currency={currency}
          defaultTaxRate={defaultTaxRate}
          products={products}
          customers={customers}
          onClose={() => setShowNew(false)}
          onSubmit={async (input) => {
            await onCreateTemplate(input);
            setShowNew(false);
          }}
        />
      )}
    </div>
  );
}

interface NewRecurringModalProps {
  currency: CurrencyCode;
  defaultTaxRate: number;
  products: Product[];
  customers: Customer[];
  onClose: () => void;
  onSubmit: (input: RecurringInvoiceInput) => Promise<void>;
}

function NewRecurringModal({
  currency,
  defaultTaxRate,
  products,
  customers,
  onClose,
  onSubmit,
}: NewRecurringModalProps) {
  const { t } = useLanguage();
  const [templateName, setTemplateName] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [dayMode, setDayMode] = useState<RecurringDayMode>('number');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [nextRunDate, setNextRunDate] = useState(todayIso());
  const [discount, setDiscount] = useState('0');
  const [applyVat, setApplyVat] = useState(false);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<RecurringItem[]>([
    { productId: '', sku: '', productName: '', qty: 1, unitPrice: 0, unitCost: 0, discount: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectCustomer = (name: string) => {
    setCustomerName(name);
    const matched = customers.find((c) => c.name === name);
    setCustomerId(matched?.id ?? '');
  };

  const updateItem = (idx: number, patch: Partial<RecurringItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const pickProduct = (idx: number, productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) {
      updateItem(idx, { productId: '', sku: '' });
      return;
    }
    updateItem(idx, {
      productId: p.id,
      sku: p.sku,
      productName: p.name,
      unitPrice: p.sellPrice,
      unitCost: p.costPrice,
    });
  };

  const validItems = items.filter((it) => it.productName.trim() && it.qty > 0);
  const subtotal = validItems.reduce((a, it) => a + Math.max(0, it.qty * it.unitPrice - it.discount), 0);
  const discNum = Math.max(0, Number(discount) || 0);
  const taxable = Math.max(0, subtotal - discNum);
  const taxRate = applyVat ? defaultTaxRate : 0;
  const taxAmount = applyVat ? Number(((taxable * defaultTaxRate) / 100).toFixed(2)) : 0;
  const totalAmount = Number((taxable + taxAmount).toFixed(2));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateName.trim()) {
      setError(t('टेम्प्लेटको नाम लेख्नुहोस्।', 'Please enter a template name.'));
      return;
    }
    if (!customerName.trim()) {
      setError(t('ग्राहकको नाम छान्नुहोस् वा लेख्नुहोस्।', 'Please select or enter a customer name.'));
      return;
    }
    if (validItems.length === 0) {
      setError(t('कम्तिमा एक सामान वा सेवा थप्नुहोस्।', 'Please add at least one line item.'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        templateName: templateName.trim(),
        customerId,
        customerName: customerName.trim(),
        items: validItems,
        discount: discNum,
        taxRate,
        taxAmount,
        totalAmount,
        dayMode,
        dayOfMonth: Math.min(32, Math.max(1, Math.round(Number(dayOfMonth) || 1))),
        nextRunDate,
        lastRunDate: '',
        active: true,
        notes: notes.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save template.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-3xl bg-white rounded-lg border border-slate-200 shadow-xl flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            {t('नयाँ दोहोरिने बिल टेम्प्लेट', 'New Recurring Invoice Template')}
          </h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="px-3 py-2 rounded bg-rose-50 border border-rose-200 text-rose-700">{error}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('टेम्प्लेट नाम', 'Template Name')} *
              </label>
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder={t('जस्तै: मासिक पसल भाडा / AMC', 'e.g., Monthly AMC, Shop Rent')}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('ग्राहक', 'Customer')} *
              </label>
              <input
                list="recurring-customers"
                value={customerName}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                placeholder={t('ग्राहक छान्नुहोस् वा लेख्नुहोस्', 'Pick or type customer name')}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded focus:border-[#107c41] outline-none"
              />
              <datalist id="recurring-customers">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('मासिक नियम (BS)', 'Monthly Day Rule (BS)')}
              </label>
              <select
                value={dayMode}
                onChange={(e) => setDayMode(e.target.value as RecurringDayMode)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white focus:border-[#107c41] outline-none"
              >
                <option value="number">{t('निश्चित गते (१–३२)', 'Fixed BS Day (1–32)')}</option>
                <option value="last_day">{t('महिनाको अन्तिम दिन', 'Last Day of BS Month')}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('गते (Day of Month)', 'Day of Month')}
              </label>
              <input
                type="number"
                min={1}
                max={32}
                disabled={dayMode === 'last_day'}
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono disabled:bg-slate-100 focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('पहिलो / अर्को बिल मिति', 'Next Run Date (BS / AD)')}
              </label>
              <DualDatePicker value={nextRunDate} onChange={setNextRunDate} compact />
            </div>
          </div>

          {/* Line items */}
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-semibold text-slate-700">{t('बिल हुने सामान / सेवा', 'Line Items')}</span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { productId: '', sku: '', productName: '', qty: 1, unitPrice: 0, unitCost: 0, discount: 0 },
                  ])
                }
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#107c41] hover:underline"
              >
                <Plus className="w-3 h-3" /> {t('लाइन थप्नुहोस्', 'Add Row')}
              </button>
            </div>
            <div className="divide-y divide-slate-200">
              {items.map((it, idx) => (
                <div key={idx} className="p-2.5 grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-12 sm:col-span-5 space-y-1">
                    <select
                      value={it.productId}
                      onChange={(e) => pickProduct(idx, e.target.value)}
                      className="w-full px-2 py-1 border border-slate-200 rounded bg-white text-[11px]"
                    >
                      <option value="">{t('— कस्टम सेवा वा सामान छान्नुहोस् —', '— Custom service or pick product —')}</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatMoney(p.sellPrice, currency)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={it.productName}
                      onChange={(e) => updateItem(idx, { productName: e.target.value })}
                      placeholder={t('सामान वा सेवाको नाम', 'Item or service description')}
                      className="w-full px-2 py-1 border border-slate-200 rounded text-[11px]"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="block text-[10px] text-slate-400">{t('परिमाण', 'Qty')}</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={it.qty}
                      onChange={(e) => updateItem(idx, { qty: Math.max(0.01, Number(e.target.value) || 0) })}
                      className="w-full px-2 py-1 border border-slate-200 rounded font-mono text-right"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="block text-[10px] text-slate-400">{t('दर', 'Rate')}</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={it.unitPrice}
                      onChange={(e) => updateItem(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-2 py-1 border border-slate-200 rounded font-mono text-right"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2 text-right font-mono tabular-nums font-semibold text-slate-800 pt-3">
                    {formatMoney(Math.max(0, it.qty * it.unitPrice - it.discount), currency)}
                  </div>
                  <div className="col-span-1 text-right pt-3">
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('कैफियत', 'Notes')}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={240}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded focus:border-[#107c41] outline-none"
              />
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="font-sans text-slate-600">{t('उप-जम्मा', 'Subtotal')}</span>
                <span>{formatMoney(subtotal, currency)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">{t('छुट', 'Discount')}</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-28 px-2 py-1 border border-slate-200 rounded bg-white font-mono text-right"
                />
              </div>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-600 flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={applyVat}
                    onChange={(e) => setApplyVat(e.target.checked)}
                    className="accent-[#107c41]"
                  />
                  {t(`VAT (${defaultTaxRate}%)`, `VAT (${defaultTaxRate}%)`)}
                </span>
                <span className="font-mono tabular-nums">{formatMoney(taxAmount, currency)}</span>
              </label>
              <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-sm font-mono tabular-nums text-slate-900">
                <span className="font-sans">{t('जम्मा बिल रकम', 'Monthly Total')}</span>
                <span>{formatMoney(totalAmount, currency)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            {t('रद्द', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
          >
            {saving ? t('सेभ हुँदै...', 'Saving...') : t('टेम्प्लेट सेभ गर्नुहोस्', 'Save Template')}
          </button>
        </div>
      </form>
    </div>
  );
}
