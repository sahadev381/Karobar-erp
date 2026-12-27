import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  Trash2,
  X,
} from 'lucide-react';
import {
  BillTemplate,
  CHALLAN_STATUSES,
  ChallanItem,
  ChallanStatus,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  DeliveryChallan,
  Product,
  createDefaultBillTemplate,
  formatMoney,
  todayIso,
} from '../types/erp';
import { ChallanInput } from '../lib/erpService';
import { formatDisplayDate } from '../lib/nepaliDate';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface ChallansSheetProps {
  currency: CurrencyCode;
  shopName: string;
  defaultTaxRate: number;
  dateMode: DateDisplayMode;
  challans: DeliveryChallan[];
  products: Product[];
  customers: Customer[];
  billTemplate?: BillTemplate;
  onCreateChallan: (input: ChallanInput) => Promise<void>;
  onUpdateStatus: (challanId: string, status: ChallanStatus) => Promise<void>;
  onConvertToSale: (challan: DeliveryChallan) => Promise<void>;
  onDeleteChallan: (challanId: string) => Promise<void>;
}

const STATUS_STYLE: Record<ChallanStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-200',
  Delivered: 'bg-amber-50 text-amber-800 border-amber-200',
  Invoiced: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

const STATUS_LABEL_NE: Record<ChallanStatus, string> = {
  Draft: 'मस्यौदा',
  Delivered: 'पुर्याइएको (बिल बाँकी)',
  Invoiced: 'बिल बनेको',
  Cancelled: 'रद्द',
};

export function ChallansSheet({
  currency,
  shopName,
  defaultTaxRate,
  dateMode,
  challans,
  products,
  customers,
  billTemplate,
  onCreateChallan,
  onUpdateStatus,
  onConvertToSale,
  onDeleteChallan,
}: ChallansSheetProps) {
  const { t } = useLanguage();
  const effectiveTemplate = billTemplate ?? createDefaultBillTemplate(shopName);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ChallanStatus>('All');
  const [showNew, setShowNew] = useState(false);
  const [printingChallan, setPrintingChallan] = useState<DeliveryChallan | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const summary = useMemo(() => {
    const delivered = challans.filter((c) => c.status === 'Delivered');
    const draft = challans.filter((c) => c.status === 'Draft');
    const invoiced = challans.filter((c) => c.status === 'Invoiced');
    return {
      total: challans.length,
      deliveredCount: delivered.length,
      deliveredValue: delivered.reduce((a, c) => a + c.totalAmount, 0),
      draftCount: draft.length,
      invoicedCount: invoiced.length,
    };
  }, [challans]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return challans.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.challanNo.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.deliveryAddress.toLowerCase().includes(q) ||
        c.invoicedNo.toLowerCase().includes(q)
      );
    });
  }, [challans, search, statusFilter]);

  const nextChallanNo = useMemo(() => {
    const nums = challans
      .map((c) => {
        const m = c.challanNo.match(/(\d+)$/);
        return m ? Number(m[1]) : 0;
      })
      .filter((n) => Number.isFinite(n));
    const max = nums.length ? Math.max(...nums) : 1000;
    return `CH-${max + 1}`;
  }, [challans]);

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
          <p className="text-[11px] font-medium text-slate-500">{t('जम्मा चालान', 'Total Challans')}</p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">{summary.total}</p>
        </div>
        <div className="px-4 py-3 bg-amber-50/40">
          <p className="text-[11px] font-medium text-amber-800">
            {t('पुर्याइएको — बिल बाँकी', 'Delivered — Not Billed')}
          </p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-amber-900">
            {summary.deliveredCount}
            <span className="ml-2 text-xs font-semibold text-amber-700">
              {formatMoney(summary.deliveredValue, currency)}
            </span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500">{t('मस्यौदा', 'Draft')}</p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-700">{summary.draftCount}</p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-emerald-700">{t('बिलमा परिणत', 'Invoiced')}</p>
          <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-800">{summary.invoicedCount}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('चालान #, ग्राहक, ठेगाना खोज्नुहोस्...', 'Search challan #, customer, address...')}
              className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(['All', ...CHALLAN_STATUSES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                  statusFilter === st
                    ? 'bg-[#e8f4ed] border-[#b7dcc6] text-[#0d6835] font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {st === 'All' ? t('सबै', 'All') : t(STATUS_LABEL_NE[st], st)}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {t('नयाँ चालान', 'New Challan')}
        </button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs border-collapse min-w-[820px]">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
            <tr>
              <th className="px-3 py-2.5 text-left font-semibold">{t('चालान #', 'Challan #')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('मिति', 'Date')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('ग्राहक', 'Customer')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('डेलिभरी ठेगाना', 'Delivery Address')}</th>
              <th className="px-3 py-2.5 text-right font-semibold">{t('सामान', 'Items')}</th>
              <th className="px-3 py-2.5 text-right font-semibold">{t('जम्मा', 'Total')}</th>
              <th className="px-3 py-2.5 text-center font-semibold">{t('स्थिति', 'Status')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('बिल #', 'Invoice #')}</th>
              <th className="px-3 py-2.5 text-right font-semibold">{t('कार्य', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center text-slate-400">
                  {t('कुनै डेलिभरी चालान छैन। नयाँ चालान बनाउन माथि क्लिक गर्नुहोस्।', 'No delivery challans found. Create one to track goods dispatched before billing.')}
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const isLocked = c.status === 'Invoiced' || c.status === 'Cancelled';
                const isBusy = busyId === c.id;
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{c.challanNo}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(c.date, dateMode)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{c.customerName}</td>
                    <td className="px-3 py-2.5 text-slate-600 max-w-[180px] truncate">
                      {c.deliveryAddress || '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                      {c.items.length}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(c.totalAmount, currency)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${STATUS_STYLE[c.status]}`}
                      >
                        {t(STATUS_LABEL_NE[c.status], c.status)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">{c.invoicedNo || '—'}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        {c.status === 'Draft' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(c.id, () => onUpdateStatus(c.id, 'Delivered'))}
                            title={t('पुर्याइएको चिन्ह लगाउनुहोस्', 'Mark Delivered')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{t('पुर्याइयो', 'Deliver')}</span>
                          </button>
                        )}
                        {(c.status === 'Draft' || c.status === 'Delivered') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(c.id, () => onConvertToSale(c))}
                            title={t('बिक्री बिलमा परिणत गर्नुहोस्', 'Convert to Sale Invoice')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded disabled:opacity-50 whitespace-nowrap"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            <span>{t('बिल बनाउनुहोस्', 'Invoice')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPrintingChallan(c)}
                          title={t('चालान प्रिन्ट गर्नुहोस्', 'Print Challan Slip')}
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {!isLocked && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(c.id, () => onUpdateStatus(c.id, 'Cancelled'))}
                            title={t('रद्द गर्नुहोस्', 'Cancel Challan')}
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(c.id, () => onDeleteChallan(c.id))}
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
        <NewChallanModal
          currency={currency}
          defaultTaxRate={defaultTaxRate}
          challanNo={nextChallanNo}
          products={products}
          customers={customers}
          onClose={() => setShowNew(false)}
          onSubmit={async (input) => {
            await onCreateChallan(input);
            setShowNew(false);
          }}
        />
      )}

      {printingChallan && (
        <ChallanPrintModal
          challan={printingChallan}
          currency={currency}
          dateMode={dateMode}
          template={effectiveTemplate}
          onClose={() => setPrintingChallan(null)}
        />
      )}
    </div>
  );
}

interface NewChallanModalProps {
  currency: CurrencyCode;
  defaultTaxRate: number;
  challanNo: string;
  products: Product[];
  customers: Customer[];
  onClose: () => void;
  onSubmit: (input: ChallanInput) => Promise<void>;
}

function NewChallanModal({
  currency,
  defaultTaxRate,
  challanNo: initialNo,
  products,
  customers,
  onClose,
  onSubmit,
}: NewChallanModalProps) {
  const { t } = useLanguage();
  const [challanNo, setChallanNo] = useState(initialNo);
  const [date, setDate] = useState(todayIso());
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [status, setStatus] = useState<'Draft' | 'Delivered'>('Delivered');
  const [discount, setDiscount] = useState('0');
  const [applyVat, setApplyVat] = useState(false);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ChallanItem[]>([
    { productId: '', sku: '', productName: '', qty: 1, unit: 'pcs', unitPrice: 0, unitCost: 0, discount: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectCustomer = (name: string) => {
    setCustomerName(name);
    const matched = customers.find((c) => c.name === name);
    setCustomerId(matched?.id ?? '');
  };

  const updateItem = (idx: number, patch: Partial<ChallanItem>) => {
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
      unit: p.unit || 'pcs',
      unitPrice: p.sellPrice,
      unitCost: p.costPrice,
    });
  };

  const validItems = items.filter((it) => it.productName.trim() && it.qty > 0);
  const subtotal = validItems.reduce((a, it) => a + Math.max(0, it.qty * it.unitPrice - it.discount), 0);
  const discNum = Math.max(0, Number(discount) || 0);
  const taxable = Math.max(0, subtotal - discNum);
  const taxAmount = applyVat ? Number(((taxable * defaultTaxRate) / 100).toFixed(2)) : 0;
  const totalAmount = Number((taxable + taxAmount).toFixed(2));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setError(t('कृपया ग्राहकको नाम छान्नुहोस् वा लेख्नुहोस्।', 'Please select or enter a customer name.'));
      return;
    }
    if (validItems.length === 0) {
      setError(t('कम्तिमा एक सामान थप्नुहोस्।', 'Please add at least one line item.'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        challanNo: challanNo.trim() || initialNo,
        date,
        customerId,
        customerName: customerName.trim(),
        deliveryAddress: deliveryAddress.trim(),
        items: validItems,
        discount: discNum,
        taxAmount,
        totalAmount,
        status,
        invoicedNo: '',
        notes: notes.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save challan.');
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
            {t('नयाँ डेलिभरी चालान', 'New Delivery Challan')}
          </h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="px-3 py-2 rounded bg-rose-50 border border-rose-200 text-rose-700">{error}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('चालान नम्बर', 'Challan #')}
              </label>
              <input
                type="text"
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded font-mono focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('मिति (BS / AD)', 'Date (BS / AD)')}
              </label>
              <DualDatePicker value={date} onChange={setDate} compact />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('प्रारम्भिक स्थिति', 'Initial Status')}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Draft' | 'Delivered')}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white focus:border-[#107c41] outline-none"
              >
                <option value="Delivered">{t('पुर्याइएको (Delivered)', 'Delivered')}</option>
                <option value="Draft">{t('मस्यौदा (Draft)', 'Draft')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('ग्राहक', 'Customer')} *
              </label>
              <input
                list="challan-customers"
                value={customerName}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                placeholder={t('ग्राहक छान्नुहोस् वा नाम लेख्नुहोस्', 'Pick or type customer name')}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded focus:border-[#107c41] outline-none"
              />
              <datalist id="challan-customers">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {t('डेलिभरी ठेगाना', 'Delivery Address')}
              </label>
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder={t('स्थल / टोल / शहर', 'Site, area or street')}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded focus:border-[#107c41] outline-none"
              />
            </div>
          </div>

          {/* Line items */}
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-semibold text-slate-700">{t('सामान सूची', 'Items Dispatched')}</span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { productId: '', sku: '', productName: '', qty: 1, unit: 'pcs', unitPrice: 0, unitCost: 0, discount: 0 },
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
                      <option value="">{t('— कस्टम सामान वा छान्नुहोस् —', '— Custom item or pick product —')}</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.stockQty} {p.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={it.productName}
                      onChange={(e) => updateItem(idx, { productName: e.target.value })}
                      placeholder={t('सामानको नाम', 'Item description')}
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
                {t('कैफियत / गाडी नम्बर', 'Notes / Vehicle #')}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={240}
                placeholder={t('जस्तै: ड्राइभर नाम, गाडी नम्बर...', 'e.g., Driver name, vehicle #, remarks...')}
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
                  {t(`VAT (${defaultTaxRate}%) लागू गर्नुहोस्`, `Apply VAT (${defaultTaxRate}%)`)}
                </span>
                <span className="font-mono tabular-nums">{formatMoney(taxAmount, currency)}</span>
              </label>
              <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-sm font-mono tabular-nums text-slate-900">
                <span className="font-sans">{t('जम्मा मूल्य', 'Est. Total')}</span>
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
            {saving ? t('सेभ हुँदै...', 'Saving...') : t('चालान सेभ गर्नुहोस्', 'Save Challan')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ChallanPrintModalProps {
  challan: DeliveryChallan;
  currency: CurrencyCode;
  dateMode: DateDisplayMode;
  template: BillTemplate;
  onClose: () => void;
}

function ChallanPrintModal({ challan, currency, dateMode, template, onClose }: ChallanPrintModalProps) {
  const { t } = useLanguage();
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
      <div className="w-full max-w-2xl bg-white rounded-lg border border-slate-200 shadow-xl overflow-hidden print:shadow-none print:border-0 print:max-w-none">
        <div className="no-print px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            {t('डेलिभरी चालान प्रिभ्यू', 'Delivery Challan Preview')} — {challan.challanNo}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('प्रिन्ट', 'Print')}
            </button>
            <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:bg-slate-200 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 text-xs text-slate-800">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div>
              <h1 className="text-lg font-bold text-slate-900">{template.shopName}</h1>
              {template.address && <p className="text-slate-500">{template.address}</p>}
              {template.phone && <p className="text-slate-500 font-mono">{template.phone}</p>}
            </div>
            <div className="text-right">
              <p className="text-sm font-bold tracking-wide text-[#107c41]">DELIVERY CHALLAN</p>
              <p className="font-mono font-semibold text-slate-900 mt-1">{challan.challanNo}</p>
              <p className="font-mono text-slate-600">{formatDisplayDate(challan.date, dateMode)}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Delivered To</p>
              <p className="font-semibold text-slate-900 mt-0.5">{challan.customerName}</p>
              {challan.deliveryAddress && <p className="text-slate-600">{challan.deliveryAddress}</p>}
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Status</p>
              <p className="font-semibold text-slate-900 mt-0.5">{challan.status}</p>
              {challan.invoicedNo && (
                <p className="font-mono text-slate-600">Invoice: {challan.invoicedNo}</p>
              )}
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-200">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="border border-slate-200 px-2.5 py-2 text-left">#</th>
                <th className="border border-slate-200 px-2.5 py-2 text-left">Item Description</th>
                <th className="border border-slate-200 px-2.5 py-2 text-right">Qty</th>
                <th className="border border-slate-200 px-2.5 py-2 text-left">Unit</th>
                <th className="border border-slate-200 px-2.5 py-2 text-right">Rate</th>
                <th className="border border-slate-200 px-2.5 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {challan.items.map((it, idx) => (
                <tr key={idx}>
                  <td className="border border-slate-200 px-2.5 py-1.5 font-mono">{idx + 1}</td>
                  <td className="border border-slate-200 px-2.5 py-1.5 font-medium">{it.productName}</td>
                  <td className="border border-slate-200 px-2.5 py-1.5 text-right font-mono tabular-nums">{it.qty}</td>
                  <td className="border border-slate-200 px-2.5 py-1.5">{it.unit || 'pcs'}</td>
                  <td className="border border-slate-200 px-2.5 py-1.5 text-right font-mono tabular-nums">
                    {formatMoney(it.unitPrice, currency)}
                  </td>
                  <td className="border border-slate-200 px-2.5 py-1.5 text-right font-mono tabular-nums">
                    {formatMoney(Math.max(0, it.qty * it.unitPrice - it.discount), currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-between items-start gap-6 pt-2">
            <div className="text-slate-600 flex-1">
              {challan.notes && (
                <>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Remarks / Dispatch Info</p>
                  <p className="mt-0.5">{challan.notes}</p>
                </>
              )}
            </div>
            <div className="w-56 space-y-1 font-mono tabular-nums">
              {challan.discount > 0 && (
                <div className="flex justify-between">
                  <span className="font-sans text-slate-600">Discount</span>
                  <span>−{formatMoney(challan.discount, currency)}</span>
                </div>
              )}
              {challan.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span className="font-sans text-slate-600">VAT</span>
                  <span>{formatMoney(challan.taxAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900">
                <span className="font-sans">Total Value</span>
                <span>{formatMoney(challan.totalAmount, currency)}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-12 pt-10 text-[11px] text-slate-500">
            <div className="border-t border-slate-300 pt-1.5">Dispatched By (Signature)</div>
            <div className="border-t border-slate-300 pt-1.5 text-right">Received By (Signature &amp; Stamp)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
