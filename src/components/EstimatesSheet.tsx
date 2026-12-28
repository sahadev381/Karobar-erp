import { useMemo, useState } from 'react';
import { Plus, Trash2, Printer, ArrowRightLeft, X, Search } from 'lucide-react';
import {
  BillTemplate,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  Estimate,
  EstimateItem,
  EstimateStatus,
  Product,
  Sale,
  createDefaultBillTemplate,
  formatMoney,
  todayIso,
} from '../types/erp';
import { EstimateInput } from '../lib/erpService';
import { formatDisplayDate } from '../lib/nepaliDate';
import { BillPreview } from './BillPreview';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface EstimatesSheetProps {
  currency: CurrencyCode;
  shopName: string;
  defaultTaxRate: number;
  dateMode: DateDisplayMode;
  estimates: Estimate[];
  products: Product[];
  customers: Customer[];
  billTemplate?: BillTemplate;
  onCreateEstimate: (input: EstimateInput) => Promise<void>;
  onUpdateStatus: (estimateId: string, status: EstimateStatus) => Promise<void>;
  onConvertToSale: (estimate: Estimate) => Promise<void>;
  onDeleteEstimate: (estimateId: string) => Promise<void>;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function EstimatesSheet({
  currency,
  shopName,
  defaultTaxRate,
  dateMode,
  estimates,
  products,
  customers,
  billTemplate,
  onCreateEstimate,
  onUpdateStatus,
  onConvertToSale,
  onDeleteEstimate,
}: EstimatesSheetProps) {
  const { t } = useLanguage();
  const effectiveTemplate = billTemplate ?? createDefaultBillTemplate(shopName);
  const [search, setSearch] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [previewEstimate, setPreviewEstimate] = useState<Estimate | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return estimates.filter((e) => {
      if (!q) return true;
      return (
        e.estimateNo.toLowerCase().includes(q) ||
        e.customerName.toLowerCase().includes(q) ||
        e.status.toLowerCase().includes(q)
      );
    });
  }, [estimates, search]);

  const previewAsSales: Sale[] = useMemo(() => {
    if (!previewEstimate) return [];
    const gross = previewEstimate.items.reduce((a, it) => a + Math.max(0, it.qty * it.unitPrice - it.discount), 0);
    return previewEstimate.items.map((it, idx) => {
      const net = Math.max(0, it.qty * it.unitPrice - it.discount);
      const share = gross > 0 ? net / gross : 1 / previewEstimate.items.length;
      const tax = previewEstimate.taxAmount * share;
      const disc = it.discount + previewEstimate.discount * share;
      return {
        id: `${previewEstimate.id}_${idx}`,
        ownerId: previewEstimate.ownerId,
        invoiceNo: previewEstimate.estimateNo,
        date: previewEstimate.date,
        customerName: previewEstimate.customerName,
        productId: it.productId,
        sku: it.sku,
        productName: it.productName,
        qty: it.qty,
        unitPrice: it.unitPrice,
        unitCost: it.unitCost,
        discount: disc,
        taxAmount: tax,
        totalAmount: Math.max(0, net - previewEstimate.discount * share + tax),
        grossProfit: 0,
        paymentMethod: 'Cash',
        status: 'Pending',
      };
    });
  }, [previewEstimate]);

  const handleConvert = async (est: Estimate) => {
    setConvertingId(est.id);
    try {
      await onConvertToSale(est);
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 sm:flex-none min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('अनुमान #, ग्राहक खोज्नुहोस्...', 'Search estimate #, customer...')}
            className="pl-8 pr-3 py-1.5 w-full sm:w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {t('नयाँ कोटेशन / अनुमान', 'New Estimate')}
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs border-collapse min-w-[740px]">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">{t('अनुमान #', 'Estimate #')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('मिति', 'Date')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('मान्य मिति', 'Valid Until')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('ग्राहक', 'Customer')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('सामान', 'Items')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('जम्मा', 'Total')}</th>
              <th className="px-3 py-2 text-center font-semibold">{t('अवस्था', 'Status')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('कार्य', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-14 text-center">
                  <div className="max-w-sm mx-auto space-y-2">
                    <Printer className="w-7 h-7 mx-auto text-slate-300" />
                    <p className="text-sm font-semibold text-slate-700">
                      {t('कुनै कोटेशन वा अनुमान छैन', 'No estimates or quotations yet')}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t(
                        'कोटेशन बनाएर एकै क्लिकमा बिक्री बिलमा बदल्नुहोस्।',
                        'Create a quotation and convert it to a Sale Invoice in one click.'
                      )}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((est) => (
                <tr key={est.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono font-medium text-slate-900">{est.estimateNo}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                    {formatDisplayDate(est.date, dateMode)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">{est.validUntil}</td>
                  <td className="px-3 py-2.5 text-slate-900">{est.customerName}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{est.items.length}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatMoney(est.totalAmount, currency)}
                  </td>
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">
                    <span
                      className={`text-xs font-medium ${
                        est.status === 'Converted'
                          ? 'text-[#107c41]'
                          : est.status === 'Expired'
                          ? 'text-red-600'
                          : 'text-amber-700'
                      }`}
                    >
                      {est.status === 'Converted'
                        ? t('बिल बन्यो', 'Converted')
                        : est.status === 'Expired'
                        ? t('म्याद सकियो', 'Expired')
                        : t('खुला', 'Open')}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewEstimate(est)}
                        className="p-1.5 text-slate-500 hover:text-[#107c41] hover:bg-[#e8f4ed] rounded"
                        title={t('प्रिन्ट / पूर्वावलोकन', 'Print / preview estimate')}
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {est.status === 'Open' && (
                        <>
                          <button
                            type="button"
                            disabled={convertingId === est.id}
                            onClick={() => handleConvert(est)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] rounded disabled:opacity-50 whitespace-nowrap"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            {convertingId === est.id ? t('बदलिँदै...', 'Converting...') : t('बिलमा बदल्नुहोस्', 'To Sale')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(est.id, 'Expired')}
                            className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded whitespace-nowrap"
                          >
                            {t('म्याद सकियो', 'Expire')}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteEstimate(est.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                        aria-label={t('अनुमान मेटाउनुहोस्', 'Delete estimate')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showNew && (
        <NewEstimateModal
          currency={currency}
          defaultTaxRate={defaultTaxRate}
          products={products}
          customers={customers}
          nextNo={`EST-${1001 + estimates.length}`}
          onCreate={onCreateEstimate}
          onClose={() => setShowNew(false)}
        />
      )}

      {previewEstimate && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-auto">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl overflow-hidden my-auto">
            <div className="no-print px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {t('अनुमान पूर्वावलोकन', 'Estimate Preview')} · {previewEstimate.estimateNo}
              </span>
              <button type="button" onClick={() => setPreviewEstimate(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-slate-50 overflow-auto max-h-[75vh] print:p-0 print:bg-white print:max-h-none">
              <BillPreview
                template={{ ...effectiveTemplate, invoiceTitle: 'ESTIMATE / QUOTATION' }}
                sales={previewAsSales}
                customer={customers.find((c) => c.name === previewEstimate.customerName)}
                currency={currency}
                dateMode={dateMode}
              />
            </div>
            <div className="no-print px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewEstimate(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
              >
                {t('बन्द', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('अनुमान प्रिन्ट गर्नुहोस्', 'Print Estimate')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NewEstimateModal({
  currency,
  defaultTaxRate,
  products,
  customers,
  nextNo,
  onCreate,
  onClose,
}: {
  currency: CurrencyCode;
  defaultTaxRate: number;
  products: Product[];
  customers: Customer[];
  nextNo: string;
  onCreate: (input: EstimateInput) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [estimateNo, setEstimateNo] = useState(nextNo);
  const [date, setDate] = useState(todayIso());
  const [validUntil, setValidUntil] = useState(addDaysIso(7));
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [items, setItems] = useState<EstimateItem[]>([
    {
      productId: products[0]?.id ?? '',
      sku: products[0]?.sku ?? 'ITEM',
      productName: products[0]?.name ?? 'Custom Item',
      qty: 1,
      unitPrice: products[0]?.sellPrice ?? 0,
      unitCost: products[0]?.costPrice ?? 0,
      discount: 0,
    },
  ]);
  const [billDiscount, setBillDiscount] = useState(0);
  const [applyTax, setApplyTax] = useState(defaultTaxRate > 0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const subtotal = items.reduce((a, it) => a + Math.max(0, it.qty * it.unitPrice - it.discount), 0);
  const taxable = Math.max(0, subtotal - billDiscount);
  const taxAmount = applyTax ? Number(((taxable * defaultTaxRate) / 100).toFixed(2)) : 0;
  const totalAmount = Number((taxable + taxAmount).toFixed(2));

  const updateItem = (idx: number, patch: Partial<EstimateItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;
    setSaving(true);
    try {
      await onCreate({
        estimateNo,
        date,
        validUntil,
        customerName,
        items,
        discount: billDiscount,
        taxAmount,
        totalAmount,
        status: 'Open',
        notes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl shadow-xl overflow-hidden my-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{t('नयाँ अनुमान / कोटेशन बनाउनुहोस्', 'Create Estimate / Quotation')}</h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('अनुमान #', 'Estimate #')}</label>
              <input value={estimateNo} onChange={(e) => setEstimateNo(e.target.value)} required className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मिति (BS / AD)', 'Date (BS / AD)')}</label>
              <DualDatePicker value={date} onChange={setDate} compact />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मान्य मिति', 'Valid Until')}</label>
              <DualDatePicker value={validUntil} onChange={setValidUntil} compact />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('ग्राहक', 'Customer')}</label>
              <select value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white">
                <option value="Walk-in Customer">{t('सामान्य ग्राहक (Walk-in)', 'Walk-in Customer')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-xs min-w-[540px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-2.5 py-2 text-left font-semibold">{t('सामान', 'Product')}</th>
                  <th className="px-2 py-2 text-right font-semibold w-20">{t('परिमाण', 'Qty')}</th>
                  <th className="px-2 py-2 text-right font-semibold w-28">{t('दर', 'Rate')}</th>
                  <th className="px-2.5 py-2 text-right font-semibold w-28">{t('रकम', 'Amount')}</th>
                  <th className="px-2 py-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="px-2 py-2">
                      <select
                        value={it.productId}
                        onChange={(e) => {
                          const prod = products.find((p) => p.id === e.target.value);
                          if (prod) {
                            updateItem(idx, {
                              productId: prod.id,
                              sku: prod.sku,
                              productName: prod.name,
                              unitPrice: prod.sellPrice,
                              unitCost: prod.costPrice,
                            });
                          }
                        }}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
                        ))}
                        <option value="">Custom Item</option>
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input type="number" min="0.01" step="any" value={it.qty} onChange={(e) => updateItem(idx, { qty: Math.max(0.01, Number(e.target.value) || 0) })} className="w-full px-2 py-1.5 text-right font-mono border border-slate-200 rounded" />
                    </td>
                    <td className="px-2 py-2">
                      <input type="number" min="0" step="any" value={it.unitPrice} onChange={(e) => updateItem(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })} className="w-full px-2 py-1.5 text-right font-mono border border-slate-200 rounded" />
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold">
                      {formatMoney(Math.max(0, it.qty * it.unitPrice - it.discount), currency)}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        disabled={items.length === 1}
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-3 py-2 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      productId: products[0]?.id ?? '',
                      sku: products[0]?.sku ?? 'ITEM',
                      productName: products[0]?.name ?? 'Custom Item',
                      qty: 1,
                      unitPrice: products[0]?.sellPrice ?? 0,
                      unitCost: products[0]?.costPrice ?? 0,
                      discount: 0,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#107c41] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('सामान थप्नुहोस्', 'Add item')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <label className="font-medium text-slate-700 w-24">{t('छुट', 'Discount')}</label>
                <input type="number" min="0" step="any" value={billDiscount} onChange={(e) => setBillDiscount(Math.max(0, Number(e.target.value) || 0))} className="w-32 px-2.5 py-1.5 font-mono border border-slate-200 rounded-md" />
              </div>
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input type="checkbox" checked={applyTax} onChange={(e) => setApplyTax(e.target.checked)} className="accent-[#107c41]" />
                <span>{t(`भ्याट लागू गर्नुहोस् (${defaultTaxRate}%)`, `Include VAT (${defaultTaxRate}%)`)}</span>
              </label>
              <input
                type="text"
                maxLength={240}
                placeholder={t('कैफियत / डेलिभरी सर्तहरू...', 'Notes / delivery terms...')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md font-mono tabular-nums space-y-1 text-xs">
              <div className="flex justify-between text-slate-600"><span className="font-sans">{t('उप-जम्मा', 'Subtotal')}</span><span>{formatMoney(subtotal, currency)}</span></div>
              <div className="flex justify-between text-slate-600"><span className="font-sans">{t('भ्याट', 'VAT')}</span><span>{formatMoney(taxAmount, currency)}</span></div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200"><span className="font-sans">{t('अनुमानित जम्मा', 'Estimate Total')}</span><span>{formatMoney(totalAmount, currency)}</span></div>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">{t('रद्द', 'Cancel')}</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md">
              {saving ? t('बचत हुँदै...', 'Saving...') : t('अनुमान बचत गर्नुहोस्', 'Save Estimate')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
