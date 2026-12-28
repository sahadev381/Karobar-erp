import { useMemo, useState } from 'react';
import { Plus, Search, Download, X, Lock, BellRing, RotateCcw, Trash2 } from 'lucide-react';
import {
  Account,
  CurrencyCode,
  PAYMENT_STATUSES,
  PURCHASE_RETURN_REFUND_METHODS,
  PURCHASE_STATUSES,
  PaymentStatus,
  Product,
  Purchase,
  PurchaseReturn,
  PurchaseReturnItem,
  PurchaseReturnRefundMethod,
  PurchaseStatus,
  PurchaseVatMode,
  Supplier,
  formatMoney,
  todayIso,
} from '../types/erp';
import { PurchaseInput, PurchaseReturnInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { formatDisplayDate } from '../lib/nepaliDate';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface PurchasesSheetProps {
  currency: CurrencyCode;
  defaultTaxRate?: number;
  purchases: Purchase[];
  purchaseReturns?: PurchaseReturn[];
  products: Product[];
  suppliers: Supplier[];
  accounts?: Account[];
  restockDueCount?: number;
  onOpenRestockReminders?: () => void;
  onAddPurchase: (input: PurchaseInput, currentStock?: number) => Promise<void>;
  onUpdatePurchaseStatus: (
    purchase: Purchase,
    status: PurchaseStatus,
    paymentStatus: PaymentStatus
  ) => Promise<void>;
  onDeletePurchase: (purchase: Purchase) => Promise<void>;
  onCreatePurchaseReturn?: (
    input: PurchaseReturnInput,
    opts: { linkedSupplier?: Supplier; linkedAccount?: Account }
  ) => Promise<void>;
  onDeletePurchaseReturn?: (ret: PurchaseReturn) => Promise<void>;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

export function PurchasesSheet({
  currency,
  defaultTaxRate = 13,
  purchases,
  purchaseReturns = [],
  products,
  suppliers,
  accounts = [],
  restockDueCount = 0,
  onOpenRestockReminders,
  onAddPurchase,
  onCreatePurchaseReturn,
  onDeletePurchaseReturn,
  onActiveCellChange,
}: PurchasesSheetProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'bills' | 'returns'>('bills');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showAddReturn, setShowAddReturn] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? '');
  const [poNo, setPoNo] = useState('');
  const [date, setDate] = useState(todayIso());
  const [supplierName, setSupplierName] = useState('');
  const [manualName, setManualName] = useState('');
  const [qty, setQty] = useState(10);
  const [unitCost, setUnitCost] = useState(products[0]?.costPrice ?? 0);
  const [vatMode, setVatMode] = useState<PurchaseVatMode>('none');
  const [vatRate, setVatRate] = useState<number>(defaultTaxRate > 0 ? defaultTaxRate : 13);
  const [status, setStatus] = useState<PurchaseStatus>('Ordered');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Unpaid');
  const [enterInPack, setEnterInPack] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const selectedHasPack = Boolean(selectedProduct?.packUnit && selectedProduct?.packSize && selectedProduct.packSize > 1);
  const effectiveQty = selectedHasPack && enterInPack ? qty * selectedProduct!.packSize! : qty;
  const effectiveUnitCost =
    selectedHasPack && enterInPack ? Number((unitCost / selectedProduct!.packSize!).toFixed(4)) : unitCost;
  const basePurchaseTotal = qty * unitCost;
  const computedVatPreview = useMemo(() => {
    const rate = vatMode === 'none' ? 0 : Math.max(0, Math.min(50, vatRate));
    if (vatMode === 'inclusive' && rate > 0) {
      const base = basePurchaseTotal / (1 + rate / 100);
      return { base, vat: basePurchaseTotal - base, grand: basePurchaseTotal };
    }
    if (vatMode === 'exclusive' && rate > 0) {
      const vat = (basePurchaseTotal * rate) / 100;
      return { base: basePurchaseTotal, vat, grand: basePurchaseTotal + vat };
    }
    return { base: basePurchaseTotal, vat: 0, grand: basePurchaseTotal };
  }, [basePurchaseTotal, vatMode, vatRate]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (!q) return true;
      return (
        p.poNo.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.productName.toLowerCase().includes(q)
      );
    });
  }, [purchases, search]);

  const filteredReturns = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return purchaseReturns;
    return purchaseReturns.filter(
      (r) =>
        r.debitNoteNo.toLowerCase().includes(q) ||
        r.poNo.toLowerCase().includes(q) ||
        r.supplierName.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
    );
  }, [purchaseReturns, search]);

  const totalReturnsAmount = useMemo(
    () => filteredReturns.reduce((a, r) => a + r.totalRefund, 0),
    [filteredReturns]
  );

  const columns: GridColumn<Purchase>[] = useMemo(
    () => [
      { key: 'poNo', header: 'PO #', mono: true, getValue: (r) => r.poNo },
      {
        key: 'date',
        header: t('मिति (AD / BS)', 'Date (AD / BS)'),
        mono: true,
        getValue: (r) => formatDisplayDate(r.date, 'ad_bs'),
      },
      {
        key: 'supplierName',
        header: t('आपूर्तिकर्ता', 'Supplier'),
        getValue: (r) => r.supplierName,
        summary: (rows) => `${rows.filter((x) => x.status !== 'Cancelled').length} ${t('सक्रिय PO', 'active PO')}`,
      },
      { key: 'sku', header: 'SKU', mono: true, getValue: (r) => r.sku },
      { key: 'productName', header: t('सामान', 'Product'), getValue: (r) => r.productName },
      {
        key: 'qty',
        header: t('परिमाण', 'Qty'),
        mono: true,
        align: 'right',
        getValue: (r) => r.qty,
        summary: (rows) => rows.filter((x) => x.status !== 'Cancelled').reduce((a, x) => a + x.qty, 0),
      },
      {
        key: 'unitCost',
        header: t('एकाइ लागत', 'Unit Cost'),
        mono: true,
        align: 'right',
        getValue: (r) => r.unitCost,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'totalCost',
        header: t('कुल लागत', 'Total Cost'),
        mono: true,
        align: 'right',
        getValue: (r) => r.totalCost,
        format: (v, row) => (
          <span className={row.status === 'Cancelled' ? 'line-through text-slate-400' : 'font-semibold text-slate-900'}>
            {formatMoney(Number(v), currency)}
          </span>
        ),
        formulaHint: (r) => `=F${r}*G${r}`,
        summary: (rows) =>
          formatMoney(
            rows.filter((x) => x.status !== 'Cancelled').reduce((a, x) => a + x.totalCost, 0),
            currency
          ),
      },
      {
        key: 'vatMode',
        header: t('भ्याट प्रकार', 'VAT Mode'),
        align: 'center',
        getValue: (r) => r.vatMode ?? 'legacy',
        format: (v, row) => {
          const m = String(v);
          if (m === 'inclusive') {
            return (
              <span className="text-[11px] font-mono text-blue-700 font-medium">
                {row.vatRate ?? 13}% Incl.
              </span>
            );
          }
          if (m === 'exclusive') {
            return (
              <span className="text-[11px] font-mono text-[#0d6835] font-medium">
                {row.vatRate ?? 13}% Excl.
              </span>
            );
          }
          if (m === 'none') {
            return <span className="text-[11px] text-slate-500">{t('बिना भ्याट', 'Non-VAT')}</span>;
          }
          return <span className="text-[11px] text-slate-400">—</span>;
        },
      },
      {
        key: 'status',
        header: t('डेलिभरी', 'Delivery'),
        editable: false,
        type: 'select',
        options: PURCHASE_STATUSES,
        align: 'center',
        getValue: (r) => r.status,
        format: (v) => {
          const s = String(v);
          const label =
            s === 'Received'
              ? t('प्राप्त भयो', 'Received')
              : s === 'Cancelled'
              ? t('रद्द', 'Cancelled')
              : t('अर्डर गरियो', 'Ordered');
          const cls =
            s === 'Received' ? 'text-emerald-700 font-medium' : s === 'Cancelled' ? 'text-red-700 font-medium' : 'text-amber-700 font-medium';
          return <span className={`text-xs ${cls}`}>{label}</span>;
        },
      },
      {
        key: 'paymentStatus',
        header: t('भुक्तानी', 'Payment'),
        editable: false,
        type: 'select',
        options: PAYMENT_STATUSES,
        align: 'center',
        getValue: (r) => r.paymentStatus,
        format: (v) => {
          const s = String(v);
          const label =
            s === 'Paid' ? t('तिरेको', 'Paid') : s === 'Unpaid' ? t('बाँकी', 'Unpaid') : t('आंशिक', 'Partial');
          const cls = s === 'Paid' ? 'text-emerald-700' : s === 'Unpaid' ? 'text-amber-700' : 'text-slate-700';
          return <span className={`text-xs font-medium ${cls}`}>{label}</span>;
        },
      },
    ],
    [currency, t]
  );

  const openAddModal = () => {
    const first = products[0];
    setSelectedProductId(first?.id ?? '');
    setUnitCost(first?.costPrice ?? 0);
    setSupplierName(first?.supplierName || suppliers[0]?.name || '');
    setPoNo(`PO-${2001 + purchases.length}`);
    setDate(todayIso());
    setQty(10);
    setVatMode('none');
    setVatRate(defaultTaxRate > 0 ? defaultTaxRate : 13);
    setStatus('Ordered');
    setPaymentStatus('Unpaid');
    setEnterInPack(false);
    setShowAdd(true);
  };

  const submitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const prod = products.find((p) => p.id === selectedProductId);
      await onAddPurchase(
        {
          poNo: poNo.trim() || `PO-${2001 + purchases.length}`,
          date,
          supplierName: supplierName.trim() || prod?.supplierName || 'Supplier',
          productId: prod?.id ?? '',
          sku: prod?.sku ?? 'MANUAL',
          productName: prod?.name ?? (manualName.trim() || 'Restock Item'),
          qty: effectiveQty,
          unitCost: effectiveUnitCost,
          status,
          paymentStatus,
          vatMode,
          vatRate: vatMode === 'none' ? 0 : vatRate,
        },
        prod?.stockQty
      );
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="inline-flex bg-slate-200/70 p-0.5 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('bills')}
              className={`px-2.5 py-1 rounded font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'bills'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('खरिद बिलहरू', 'Purchase Bills')} ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('returns')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'returns'
                  ? 'bg-white text-red-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <RotateCcw className="w-3 h-3" />
              {t('डेबिट नोट', 'Debit Notes')} ({purchaseReturns.length})
            </button>
          </div>
          <div className="relative flex-1 sm:flex-none min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'bills'
                  ? t('PO #, आपूर्तिकर्ता, SKU खोज्नुहोस्...', 'Search PO #, supplier, SKU...')
                  : t('DN #, PO #, आपूर्तिकर्ता खोज्नुहोस्...', 'Search DN #, PO #, supplier, reason...')
              }
              className="pl-8 pr-3 py-1.5 w-full sm:w-56 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          {activeTab === 'bills' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Lock className="w-3 h-3" />
              {t('हेर्ने मात्र', 'Read-only')}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'bills' && onOpenRestockReminders && (
            <button
              type="button"
              onClick={onOpenRestockReminders}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                restockDueCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BellRing className={`w-3.5 h-3.5 ${restockDueCount > 0 ? 'text-amber-700' : 'text-[#107c41]'}`} />
              <span>{t('WhatsApp रिमाइन्डर', 'WhatsApp Reminders')}</span>
              {restockDueCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-bold text-amber-800">
                  ({restockDueCount})
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'bills') {
                exportSheetFile(
                  'Purchases',
                  ['PO No', 'Date (AD)', 'Date (BS)', 'Supplier', 'SKU', 'Product', 'Qty', 'Unit Cost', 'VAT Mode', 'VAT Rate %', 'Input VAT', 'Total Cost', 'Delivery', 'Payment'],
                  filtered.map((p) => [
                    p.poNo,
                    p.date,
                    formatDisplayDate(p.date, 'bs'),
                    p.supplierName,
                    p.sku,
                    p.productName,
                    p.qty,
                    p.unitCost,
                    p.vatMode ?? 'legacy',
                    p.vatRate ?? 0,
                    p.vatAmount ?? 0,
                    p.totalCost,
                    p.status,
                    p.paymentStatus,
                  ]),
                  'xlsx'
                );
              } else {
                exportSheetFile(
                  'Purchase_Debit_Notes',
                  ['Debit Note No', 'Date (AD)', 'Date (BS)', 'PO No', 'Supplier', 'Items', 'Subtotal', 'VAT', 'Total Refund', 'Method', 'Account', 'Reason'],
                  filteredReturns.map((r) => [
                    r.debitNoteNo,
                    r.date,
                    formatDisplayDate(r.date, 'bs'),
                    r.poNo,
                    r.supplierName,
                    r.items.map((it) => `${it.productName} x${it.qty}`).join('; '),
                    r.subtotal,
                    r.taxAmount,
                    r.totalRefund,
                    r.refundMethod,
                    r.accountName,
                    r.reason,
                  ]),
                  'xlsx'
                );
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          {activeTab === 'bills' ? (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('नयाँ खरिद (PO)', 'New Purchase (PO)')}
            </button>
          ) : (
            onCreatePurchaseReturn && (
              <button
                type="button"
                onClick={() => setShowAddReturn(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('नयाँ डेबिट नोट', 'New Debit Note')}
              </button>
            )
          )}
        </div>
      </div>

      {activeTab === 'bills' ? (
        <SpreadsheetGrid
          rows={filtered}
          columns={columns}
          onActiveCellChange={onActiveCellChange}
          emptyTitle={t('कुनै खरिद अर्डर छैन', 'No purchase orders yet')}
          emptyDescription={t(
            'आपूर्तिकर्ताबाट सामान खरिद गर्दा यहाँ अभिलेख राख्नुहोस्। सबै पुराना रोहरू सुरक्षित रूपमा लक गरिएका छन्।',
            'Log supplier restocks and VAT purchase bills here. Existing rows stay strictly read-only.'
          )}
          emptyAction={
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              {t('पहिलो PO बनाउनुहोस्', 'Create First PO')}
            </button>
          }
        />
      ) : (
        <div className="flex-1 overflow-auto min-h-0">
          {filteredReturns.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <div className="w-11 h-11 rounded-full bg-red-50 text-red-600 flex items-center justify-center mb-3">
                <RotateCcw className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">
                {t('कुनै डेबिट नोट दर्ता छैन', 'No Debit Notes Recorded')}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                {t(
                  'बिग्रिएको वा आपूर्तिकर्तालाई फिर्ता गरेको सामान यहाँ दर्ता गर्नुहोस्। स्टक घट्छ र IRD खरिद खाता अद्यावधिक हुन्छ।',
                  'Record damaged or returned supplier stock here. Creating a debit note deducts inventory, adjusts supplier payable or refunds your account, and updates IRD Kharid Khata.'
                )}
              </p>
              {onCreatePurchaseReturn && (
                <button
                  type="button"
                  onClick={() => setShowAddReturn(true)}
                  className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md"
                >
                  {t('पहिलो डेबिट नोट बनाउनुहोस्', 'Create First Debit Note')}
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-xs border-collapse min-w-[920px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">{t('डेबिट नोट #', 'Debit Note #')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('मिति (AD / BS)', 'Date (AD / BS)')}</th>
                  <th className="px-3 py-2 text-left font-semibold">PO #</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('आपूर्तिकर्ता', 'Supplier')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('सामान', 'Items')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('उप-जम्मा', 'Subtotal')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('भ्याट', 'VAT')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('जम्मा फिर्ता', 'Total Refund')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('माध्यम', 'Method')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('कारण', 'Reason')}</th>
                  {onDeletePurchaseReturn && <th className="px-3 py-2 text-center font-semibold">{t('कार्य', 'Action')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReturns.map((ret) => (
                  <tr key={ret.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 font-mono font-semibold text-red-700 whitespace-nowrap">
                      {ret.debitNoteNo}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(ret.date, 'ad_bs')}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                      {ret.poNo || '—'}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-900">{ret.supplierName}</td>
                    <td className="px-3 py-2 text-slate-600 max-w-[220px]">
                      {ret.items.map((it) => `${it.productName} ×${it.qty}`).join(', ')}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatMoney(ret.subtotal, currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-blue-700">
                      {formatMoney(ret.taxAmount, currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-red-700">
                      {formatMoney(ret.totalRefund, currency)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="text-[11px] font-medium text-slate-700">{ret.refundMethod}</span>
                      {ret.accountName && (
                        <div className="text-[10px] text-slate-400">{ret.accountName}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-500 max-w-[180px] truncate">{ret.reason || '—'}</td>
                    {onDeletePurchaseReturn && (
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => onDeletePurchaseReturn(ret)}
                          aria-label={`Delete ${ret.debitNoteNo}`}
                          title="Delete Debit Note record"
                          className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                <tr>
                  <td colSpan={7} className="px-3 py-2 text-right text-slate-600 uppercase text-[11px]">
                    Total Debit Notes ({filteredReturns.length})
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-red-700">
                    {formatMoney(totalReturnsAmount, currency)}
                  </td>
                  <td colSpan={onDeletePurchaseReturn ? 3 : 2} />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{t('नयाँ खरिद अर्डर (PO)', 'New Purchase Order')}</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitAdd} className="p-5 grid grid-cols-2 gap-3 text-xs max-h-[82vh] overflow-y-auto">
              <div>
                <label className="block font-medium text-slate-700 mb-1">PO #</label>
                <input
                  type="text"
                  required
                  value={poNo}
                  onChange={(e) => setPoNo(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('खरिद मिति (BS / AD)', 'Purchase Date (BS / AD)')}</label>
                <DualDatePicker
                  value={date}
                  onChange={setDate}
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">{t('सामान', 'Product')}</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedProductId(pid);
                    setEnterInPack(false);
                    const prod = products.find((p) => p.id === pid);
                    if (prod) {
                      setUnitCost(prod.costPrice);
                      if (prod.supplierName) setSupplierName(prod.supplierName);
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({t('स्टक', 'Stock')}: {p.stockQty})
                    </option>
                  ))}
                  <option value="">{t('म्यानुअल / अन्य सामान', 'Manual / Custom Item')}</option>
                </select>
              </div>
              {!selectedProductId && (
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">{t('सामानको नाम', 'Item Name')}</label>
                  <input
                    type="text"
                    required
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
              )}
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">{t('आपूर्तिकर्ता', 'Supplier')}</label>
                <input
                  type="text"
                  list="po-suppliers-list"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
                <datalist id="po-suppliers-list">
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              {selectedHasPack && (
                <div className="col-span-2 px-3 py-2 bg-[#f4faf6] border border-[#cde6d7] rounded-md flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-[11px] font-medium text-[#0d6835] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enterInPack}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setEnterInPack(next);
                        if (selectedProduct?.packSize) {
                          setUnitCost((prev) =>
                            next
                              ? Number((prev * selectedProduct.packSize!).toFixed(2))
                              : Number((prev / selectedProduct.packSize!).toFixed(2))
                          );
                        }
                      }}
                      className="accent-[#107c41]"
                    />
                    {selectedProduct!.packUnit} {t('मा राख्नुहोस्', 'mode')} (1 {selectedProduct!.packUnit} = {selectedProduct!.packSize} {selectedProduct!.unit})
                  </label>
                  {enterInPack && (
                    <span className="font-mono text-[11px] text-slate-600">
                      → {effectiveQty} {selectedProduct!.unit} @ {formatMoney(effectiveUnitCost, currency)}/{selectedProduct!.unit}
                    </span>
                  )}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {t('परिमाण', 'Quantity')} ({selectedHasPack && enterInPack ? selectedProduct!.packUnit : selectedProduct?.unit || 'units'})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={qty}
                  onChange={(e) => setQty(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {t('प्रति एकाइ लागत', 'Cost per')} {selectedHasPack && enterInPack ? selectedProduct!.packUnit : selectedProduct?.unit || 'unit'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={unitCost}
                  onChange={(e) => setUnitCost(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('भ्याट प्रकार (IRD खरिद खाता)', 'VAT Mode (IRD Kharid Khata)')}</label>
                <select
                  value={vatMode}
                  onChange={(e) => setVatMode(e.target.value as PurchaseVatMode)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  <option value="none">{t('बिना भ्याट / छुट (0%)', 'Non-VAT / Exempt (0%)')}</option>
                  <option value="inclusive">{t('भ्याट सहित (Incl.)', 'VAT Inclusive (Unit Cost includes VAT)')}</option>
                  <option value="exclusive">{t('भ्याट बाहेक (+VAT थपिने)', 'VAT Exclusive (+VAT added on top)')}</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('भ्याट दर (%)', 'VAT Rate (%)')}</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  max="50"
                  disabled={vatMode === 'none'}
                  value={vatMode === 'none' ? 0 : vatRate}
                  onChange={(e) => setVatRate(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('डेलिभरी अवस्था', 'Delivery Status')}</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PurchaseStatus)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  <option value="Ordered">{t('अर्डर गरियो (पेन्डिङ)', 'Ordered (Pending)')}</option>
                  <option value="Received">{t('प्राप्त भयो (स्टक थप्नुहोस्)', 'Received (Add Stock Now)')}</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('भुक्तानी अवस्था', 'Payment Status')}</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  {PAYMENT_STATUSES.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1">
                {vatMode !== 'none' && (
                  <>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{t('कर योग्य रकम', 'Taxable Base Value')}</span>
                      <span className="font-mono tabular-nums">{formatMoney(computedVatPreview.base, currency)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-blue-700">
                      <span>{t('खरिद भ्याट', 'Input VAT')} ({vatRate}%)</span>
                      <span className="font-mono tabular-nums">{formatMoney(computedVatPreview.vat, currency)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-slate-600 font-medium">{t('जम्मा खरिद बिल', 'Total Purchase Bill')}</span>
                  <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                    {formatMoney(computedVatPreview.grand, currency)}
                  </span>
                </div>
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
                  {saving ? t('बचत हुँदै...', 'Saving...') : t('PO बचत गर्नुहोस्', 'Save PO')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {showAddReturn && onCreatePurchaseReturn && (
        <NewDebitNoteModal
          currency={currency}
          defaultTaxRate={defaultTaxRate}
          purchases={purchases}
          products={products}
          suppliers={suppliers}
          accounts={accounts}
          nextDebitNoteNo={`DN-${1001 + purchaseReturns.length}`}
          onClose={() => setShowAddReturn(false)}
          onSubmit={onCreatePurchaseReturn}
        />
      )}
    </div>
  );
}

interface NewDebitNoteModalProps {
  currency: CurrencyCode;
  defaultTaxRate: number;
  purchases: Purchase[];
  products: Product[];
  suppliers: Supplier[];
  accounts: Account[];
  nextDebitNoteNo: string;
  onClose: () => void;
  onSubmit: (
    input: PurchaseReturnInput,
    opts: { linkedSupplier?: Supplier; linkedAccount?: Account }
  ) => Promise<void>;
}

interface DraftReturnLine {
  key: string;
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitCost: number;
}

function NewDebitNoteModal({
  currency,
  defaultTaxRate,
  purchases,
  products,
  suppliers,
  accounts,
  nextDebitNoteNo,
  onClose,
  onSubmit,
}: NewDebitNoteModalProps) {
  const { t } = useLanguage();
  const [debitNoteNo, setDebitNoteNo] = useState(nextDebitNoteNo);
  const [date, setDate] = useState(todayIso());
  const [poNo, setPoNo] = useState('');
  const [supplierName, setSupplierName] = useState(suppliers[0]?.name ?? '');
  const [includeVat, setIncludeVat] = useState(false);
  const [vatRate, setVatRate] = useState(defaultTaxRate > 0 ? defaultTaxRate : 13);
  const [refundMethod, setRefundMethod] = useState<PurchaseReturnRefundMethod>('Adjust Payable');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [lines, setLines] = useState<DraftReturnLine[]>(() => {
    const first = products[0];
    return [
      {
        key: 'ln_1',
        productId: first?.id ?? '',
        sku: first?.sku ?? 'MANUAL',
        productName: first?.name ?? '',
        qty: 1,
        unitCost: first?.costPrice ?? 0,
      },
    ];
  });

  const activePurchases = useMemo(
    () => purchases.filter((p) => p.status !== 'Cancelled'),
    [purchases]
  );

  const handleSelectPo = (selectedPoNo: string) => {
    setPoNo(selectedPoNo);
    const po = activePurchases.find((p) => p.poNo === selectedPoNo);
    if (!po) return;
    setSupplierName(po.supplierName);
    const matchingLines = activePurchases.filter((p) => p.poNo === selectedPoNo);
    setLines(
      matchingLines.map((p, idx) => {
        const hasVat = p.vatMode === 'inclusive' || p.vatMode === 'exclusive';
        const effectiveRate = p.vatRate && p.vatRate > 0 ? p.vatRate : defaultTaxRate || 13;
        const unitBase =
          hasVat && p.vatAmount && p.qty > 0
            ? Math.max(0, (p.totalCost - p.vatAmount) / p.qty)
            : p.unitCost;
        return {
          key: `po_${idx}_${p.id}`,
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          qty: p.qty,
          unitCost: Number(unitBase.toFixed(2)),
        };
      })
    );
    const anyVat = matchingLines.find(
      (p) => (p.vatMode === 'inclusive' || p.vatMode === 'exclusive') && (p.vatAmount ?? 0) > 0
    );
    if (anyVat) {
      setIncludeVat(true);
      setVatRate(anyVat.vatRate && anyVat.vatRate > 0 ? anyVat.vatRate : defaultTaxRate || 13);
    } else {
      setIncludeVat(false);
    }
  };

  const subtotal = useMemo(
    () => lines.reduce((sum, l) => sum + Math.max(0, l.qty) * Math.max(0, l.unitCost), 0),
    [lines]
  );
  const taxAmount = includeVat ? (subtotal * Math.max(0, Math.min(50, vatRate))) / 100 : 0;
  const totalRefund = subtotal + taxAmount;

  const linkedSupplier = useMemo(
    () =>
      suppliers.find(
        (s) => s.name.trim().toLowerCase() === supplierName.trim().toLowerCase()
      ),
    [suppliers, supplierName]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const validLines: PurchaseReturnItem[] = lines
      .filter((l) => l.qty > 0 && l.productName.trim())
      .map((l) => ({
        productId: l.productId,
        sku: l.sku.trim() || 'MANUAL',
        productName: l.productName.trim(),
        qty: l.qty,
        unitCost: l.unitCost,
        refundSubtotal: Number((l.qty * l.unitCost).toFixed(2)),
      }));
    if (validLines.length === 0) {
      setError('Add at least one returned item with quantity greater than 0.');
      return;
    }
    if (totalRefund <= 0) {
      setError('Total debit note refund must be greater than 0.');
      return;
    }
    const linkedAccount =
      refundMethod !== 'Adjust Payable'
        ? accounts.find((a) => a.id === accountId)
        : undefined;

    setSaving(true);
    try {
      await onSubmit(
        {
          debitNoteNo: debitNoteNo.trim() || nextDebitNoteNo,
          poNo: poNo.trim(),
          date,
          supplierId: linkedSupplier?.id ?? '',
          supplierName: supplierName.trim() || 'Supplier',
          items: validLines,
          subtotal: Number(subtotal.toFixed(2)),
          taxAmount: Number(taxAmount.toFixed(2)),
          totalRefund: Number(totalRefund.toFixed(2)),
          refundMethod,
          accountName: linkedAccount?.name ?? '',
          reason: reason.trim(),
        },
        { linkedSupplier, linkedAccount }
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save debit note.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t('नयाँ डेबिट नोट (खरिद फिर्ता)', 'New Debit Note (Purchase Return)')}</h2>
            <p className="text-[11px] text-slate-500">
              {t('फिर्ता गरिएको स्टक घट्छ र आपूर्तिकर्तालाई तिर्नुपर्ने रकम समायोजन हुन्छ।', 'Deducts returned stock and lowers supplier payable (or refunds account). Syncs to IRD Kharid Khata.')}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="px-3 py-2 bg-red-50 border border-red-200 text-red-700 rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('डेबिट नोट #', 'Debit Note #')}</label>
              <input
                type="text"
                required
                value={debitNoteNo}
                onChange={(e) => setDebitNoteNo(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मिति (BS / AD)', 'Date (BS / AD)')}</label>
              <DualDatePicker value={date} onChange={setDate} />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मूल PO # (ऐच्छिक)', 'Original PO # (optional)')}</label>
              <select
                value={poNo}
                onChange={(e) => handleSelectPo(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
              >
                <option value="">{t('म्यानुअल फिर्ता (PO बिना)', 'Manual Return (No PO)')}</option>
                {Array.from(new Set(activePurchases.map((p) => p.poNo))).map((num) => (
                  <option key={num} value={num}>
                    {num}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('आपूर्तिकर्ता', 'Supplier')}</label>
              <input
                type="text"
                list="dn-suppliers-list"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
              <datalist id="dn-suppliers-list">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
              {linkedSupplier && (
                <p className="text-[10.5px] text-slate-500 mt-0.5 font-mono">
                  {t('तिर्न बाँकी', 'Current payable')}: {formatMoney(linkedSupplier.balanceOwed, currency)}
                </p>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('कारण / कैफियत', 'Reason / Note')}</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('बिग्रिएको ब्याच, गलत सामान...', 'Damaged batch, wrong item, short expiry...')}
                className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-md overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-semibold text-slate-700">{t('फिर्ता सामानहरू', 'Returned Items')}</span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      key: `ln_${Date.now()}`,
                      productId: products[0]?.id ?? '',
                      sku: products[0]?.sku ?? 'MANUAL',
                      productName: products[0]?.name ?? '',
                      qty: 1,
                      unitCost: products[0]?.costPrice ?? 0,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#107c41] hover:underline"
              >
                <Plus className="w-3 h-3" /> Add Item
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {lines.map((line) => (
                <div key={line.key} className="p-2.5 grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-5">
                    <select
                      value={line.productId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        const prod = products.find((p) => p.id === pid);
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? {
                                  ...l,
                                  productId: pid,
                                  sku: prod?.sku ?? 'MANUAL',
                                  productName: prod?.name ?? '',
                                  unitCost: prod?.costPrice ?? l.unitCost,
                                }
                              : l
                          )
                        );
                      }}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white outline-none focus:border-[#107c41]"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (Stock: {p.stockQty})
                        </option>
                      ))}
                      <option value="">Custom Item</option>
                    </select>
                    {!line.productId && (
                      <input
                        type="text"
                        placeholder="Item name"
                        value={line.productName}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((l) => (l.key === line.key ? { ...l, productName: e.target.value } : l))
                          )
                        }
                        className="mt-1 w-full px-2 py-1 border border-slate-200 rounded outline-none focus:border-[#107c41]"
                      />
                    )}
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      value={line.qty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) => (l.key === line.key ? { ...l, qty: Number(e.target.value) } : l))
                        )
                      }
                      placeholder="Qty"
                      className="w-full px-2 py-1.5 font-mono tabular-nums border border-slate-200 rounded outline-none focus:border-[#107c41]"
                    />
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={line.unitCost}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) => (l.key === line.key ? { ...l, unitCost: Number(e.target.value) } : l))
                        )
                      }
                      placeholder="Cost"
                      className="w-full px-2 py-1.5 font-mono tabular-nums border border-slate-200 rounded outline-none focus:border-[#107c41]"
                    />
                  </div>
                  <div className="col-span-2 text-right font-mono tabular-nums font-semibold text-slate-800">
                    {formatMoney(Math.max(0, line.qty) * Math.max(0, line.unitCost), currency)}
                  </div>
                  <div className="col-span-1 text-right">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="space-y-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Refund Settlement</label>
                <select
                  value={refundMethod}
                  onChange={(e) => setRefundMethod(e.target.value as PurchaseReturnRefundMethod)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  {PURCHASE_RETURN_REFUND_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m === 'Adjust Payable' ? 'Adjust Supplier Payable' : `Refund to ${m}`}
                    </option>
                  ))}
                </select>
              </div>
              {refundMethod !== 'Adjust Payable' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Deposit Refund Into Account</label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                  >
                    <option value="">No Account Update</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatMoney(a.balance, currency)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeVat}
                  onChange={(e) => setIncludeVat(e.target.checked)}
                  className="accent-[#107c41]"
                />
                <span>Include Input VAT reversal ({vatRate}%)</span>
              </label>
              {includeVat && (
                <input
                  type="number"
                  step="any"
                  min="0"
                  max="50"
                  value={vatRate}
                  onChange={(e) => setVatRate(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                  className="w-28 px-2.5 py-1.5 font-mono border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5">
              <div className="flex items-center justify-between text-slate-600">
                <span>{t('उप-जम्मा', 'Subtotal')}</span>
                <span className="font-mono tabular-nums">{formatMoney(subtotal, currency)}</span>
              </div>
              <div className="flex items-center justify-between text-blue-700">
                <span>{t('खरिद भ्याट फिर्ता', 'Input VAT Reversal')}</span>
                <span className="font-mono tabular-nums">{formatMoney(taxAmount, currency)}</span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between">
                <span className="font-semibold text-slate-900">{t('जम्मा डेबिट नोट', 'Total Debit Note')}</span>
                <span className="text-base font-bold font-mono tabular-nums text-red-700">
                  {formatMoney(totalRefund, currency)}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
            >
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-md"
            >
              {saving ? t('बचत हुँदै...', 'Saving...') : t('डेबिट नोट जारी गर्नुहोस्', 'Issue Debit Note')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
