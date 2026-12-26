import { useMemo, useState } from 'react';
import { Plus, Search, Download, X, Lock, BellRing } from 'lucide-react';
import {
  CurrencyCode,
  PAYMENT_STATUSES,
  PURCHASE_STATUSES,
  PaymentStatus,
  Product,
  Purchase,
  PurchaseStatus,
  Supplier,
  formatMoney,
  todayIso,
} from '../types/erp';
import { PurchaseInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { formatDisplayDate } from '../lib/nepaliDate';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';
import { DualDatePicker } from './DualDatePicker';

interface PurchasesSheetProps {
  currency: CurrencyCode;
  purchases: Purchase[];
  products: Product[];
  suppliers: Supplier[];
  restockDueCount?: number;
  onOpenRestockReminders?: () => void;
  onAddPurchase: (input: PurchaseInput, currentStock?: number) => Promise<void>;
  onUpdatePurchaseStatus: (
    purchase: Purchase,
    status: PurchaseStatus,
    paymentStatus: PaymentStatus
  ) => Promise<void>;
  onDeletePurchase: (purchase: Purchase) => Promise<void>;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

export function PurchasesSheet({
  currency,
  purchases,
  products,
  suppliers,
  restockDueCount = 0,
  onOpenRestockReminders,
  onAddPurchase,
  onActiveCellChange,
}: PurchasesSheetProps) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? '');
  const [poNo, setPoNo] = useState('');
  const [date, setDate] = useState(todayIso());
  const [supplierName, setSupplierName] = useState('');
  const [manualName, setManualName] = useState('');
  const [qty, setQty] = useState(10);
  const [unitCost, setUnitCost] = useState(products[0]?.costPrice ?? 0);
  const [status, setStatus] = useState<PurchaseStatus>('Ordered');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Unpaid');
  const [saving, setSaving] = useState(false);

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

  const columns: GridColumn<Purchase>[] = useMemo(
    () => [
      { key: 'poNo', header: 'PO #', mono: true, getValue: (r) => r.poNo },
      {
        key: 'date',
        header: 'मिति (AD / BS)',
        mono: true,
        getValue: (r) => formatDisplayDate(r.date, 'ad_bs'),
      },
      {
        key: 'supplierName',
        header: 'आपूर्तिकर्ता',
        getValue: (r) => r.supplierName,
        summary: (rows) => `${rows.filter((x) => x.status !== 'Cancelled').length} सक्रिय PO`,
      },
      { key: 'sku', header: 'SKU', mono: true, getValue: (r) => r.sku },
      { key: 'productName', header: 'सामान', getValue: (r) => r.productName },
      {
        key: 'qty',
        header: 'परिमाण',
        mono: true,
        align: 'right',
        getValue: (r) => r.qty,
        summary: (rows) => rows.filter((x) => x.status !== 'Cancelled').reduce((a, x) => a + x.qty, 0),
      },
      {
        key: 'unitCost',
        header: 'एकाइ लागत',
        mono: true,
        align: 'right',
        getValue: (r) => r.unitCost,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'totalCost',
        header: 'कुल लागत',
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
        key: 'status',
        header: 'डेलिभरी',
        editable: false,
        type: 'select',
        options: PURCHASE_STATUSES,
        align: 'center',
        getValue: (r) => r.status,
        format: (v) => {
          const s = String(v);
          const label = s === 'Received' ? 'प्राप्त भयो' : s === 'Cancelled' ? 'रद्द' : 'अर्डर गरियो';
          const cls =
            s === 'Received' ? 'text-emerald-700 font-medium' : s === 'Cancelled' ? 'text-red-700 font-medium' : 'text-amber-700 font-medium';
          return <span className={`text-xs ${cls}`}>{label}</span>;
        },
      },
      {
        key: 'paymentStatus',
        header: 'भुक्तानी',
        editable: false,
        type: 'select',
        options: PAYMENT_STATUSES,
        align: 'center',
        getValue: (r) => r.paymentStatus,
        format: (v) => {
          const s = String(v);
          const label = s === 'Paid' ? 'तिरेको' : s === 'Unpaid' ? 'बाँकी' : 'आंशिक';
          const cls = s === 'Paid' ? 'text-emerald-700' : s === 'Unpaid' ? 'text-amber-700' : 'text-slate-700';
          return <span className={`text-xs font-medium ${cls}`}>{label}</span>;
        },
      },
    ],
    [currency]
  );

  const openAddModal = () => {
    const first = products[0];
    setSelectedProductId(first?.id ?? '');
    setUnitCost(first?.costPrice ?? 0);
    setSupplierName(first?.supplierName || suppliers[0]?.name || '');
    setPoNo(`PO-${2001 + purchases.length}`);
    setDate(todayIso());
    setQty(10);
    setStatus('Ordered');
    setPaymentStatus('Unpaid');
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
          qty,
          unitCost,
          status,
          paymentStatus,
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
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="PO #, आपूर्तिकर्ता, SKU खोज्नुहोस्..."
              className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Lock className="w-3 h-3" />
            हेर्ने मात्र
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenRestockReminders && (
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
              <span>WhatsApp रिमाइन्डर</span>
              {restockDueCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-bold text-amber-800">
                  ({restockDueCount})
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportSheetFile(
                'Purchases',
                ['PO No', 'Date (AD)', 'Date (BS)', 'Supplier', 'SKU', 'Product', 'Qty', 'Unit Cost', 'Total Cost', 'Delivery', 'Payment'],
                filtered.map((p) => [p.poNo, p.date, formatDisplayDate(p.date, 'bs'), p.supplierName, p.sku, p.productName, p.qty, p.unitCost, p.totalCost, p.status, p.paymentStatus]),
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
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            नयाँ खरिद (PO)
          </button>
        </div>
      </div>

      <SpreadsheetGrid
        rows={filtered}
        columns={columns}
        onActiveCellChange={onActiveCellChange}
        emptyTitle="कुनै खरिद अर्डर छैन"
        emptyDescription="आपूर्तिकर्ताबाट सामान खरिद गर्दा यहाँ अभिलेख राख्नुहोस्। सबै पुराना रोहरू सुरक्षित रूपमा लक गरिएका छन्।"
        emptyAction={
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            पहिलो PO बनाउनुहोस्
          </button>
        }
      />

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">New Purchase Order</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitAdd} className="p-5 grid grid-cols-2 gap-3 text-xs">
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
                <label className="block font-medium text-slate-700 mb-1">खरिद मिति (BS / AD)</label>
                <DualDatePicker
                  value={date}
                  onChange={setDate}
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Product</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedProductId(pid);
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
                      {p.sku} — {p.name} (Stock: {p.stockQty})
                    </option>
                  ))}
                  <option value="">Manual / Custom Item</option>
                </select>
              </div>
              {!selectedProductId && (
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Item Name</label>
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
                <label className="block font-medium text-slate-700 mb-1">Supplier</label>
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
              <div>
                <label className="block font-medium text-slate-700 mb-1">Quantity</label>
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
                <label className="block font-medium text-slate-700 mb-1">Unit Cost</label>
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
                <label className="block font-medium text-slate-700 mb-1">Delivery Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PurchaseStatus)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  <option value="Ordered">Ordered (Pending)</option>
                  <option value="Received">Received (Add Stock Now)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Status</label>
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
              <div className="col-span-2 bg-slate-50 border border-slate-200 rounded-md p-3 flex items-center justify-between">
                <span className="text-slate-500">Total Purchase Cost</span>
                <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                  {formatMoney(qty * unitCost, currency)}
                </span>
              </div>
              <div className="col-span-2 pt-2 flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {saving ? 'Saving...' : 'Save PO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
