import { useMemo, useRef, useState } from 'react';
import { Plus, Search, Download, X, QrCode, ImagePlus, Trash2, Upload, AlertTriangle, Lock, Camera, SlidersHorizontal } from 'lucide-react';
import {
  CurrencyCode,
  DateDisplayMode,
  Product,
  STOCK_ADJUSTMENT_REASONS,
  StockAdjustment,
  StockAdjustmentDirection,
  StockAdjustmentReason,
  Supplier,
  formatMoney,
  getExpiryStatus,
  todayIso,
} from '../types/erp';
import { ProductInput, StockAdjustmentInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { formatDisplayDate } from '../lib/nepaliDate';
import { ResizedImageResult, formatBytes, resizeProductImage } from '../lib/imageResize';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';
import { ProductQrModal } from './ProductQrModal';
import { CameraQrScannerModal } from './CameraQrScannerModal';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface InventorySheetProps {
  shopName?: string;
  currency: CurrencyCode;
  dateMode?: DateDisplayMode;
  products: Product[];
  suppliers: Supplier[];
  stockAdjustments?: StockAdjustment[];
  onAddProduct: (input: ProductInput) => Promise<void>;
  onUpdateProduct: (id: string, patch: Partial<ProductInput>) => Promise<void>;
  onDeleteProduct: (product: Product) => Promise<void>;
  onCreateStockAdjustment?: (input: StockAdjustmentInput) => Promise<void>;
  onDeleteStockAdjustment?: (adjustmentId: string) => Promise<void>;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out' | 'expiring' | 'expired';

export function InventorySheet({
  shopName = 'My Retail Shop',
  currency,
  dateMode = 'ad_bs',
  products,
  suppliers,
  stockAdjustments = [],
  onAddProduct,
  onCreateStockAdjustment,
  onDeleteStockAdjustment,
  onActiveCellChange,
}: InventorySheetProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'products' | 'adjustments'>('products');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustPreset, setAdjustPreset] = useState<{
    productId: string;
    reason: StockAdjustmentReason;
    direction: StockAdjustmentDirection;
    qty: string;
    notes: string;
  } | null>(null);
  const [qrModalIds, setQrModalIds] = useState<string[] | null>(null);
  const [showLookupScanner, setShowLookupScanner] = useState(false);
  const [showBarcodeCapture, setShowBarcodeCapture] = useState(false);
  const [scannedProductId, setScannedProductId] = useState<string | null>(null);
  const [addPhoto, setAddPhoto] = useState<ResizedImageResult | null>(null);
  const [addPhotoError, setAddPhotoError] = useState<string | null>(null);
  const addFileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<ProductInput>({
    sku: '',
    name: '',
    category: 'General',
    supplierName: '',
    unit: 'pcs',
    packUnit: '',
    packSize: 0,
    costPrice: 0,
    sellPrice: 0,
    wholesalePrice: 0,
    mrpPrice: 0,
    barcode: '',
    imageDataUrl: '',
    batchNo: '',
    expiryDate: '',
    stockQty: 0,
    reorderLevel: 10,
  });
  const [saving, setSaving] = useState(false);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products]
  );

  const stockStats = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const p of products) {
      if (p.stockQty <= 0) out += 1;
      else if (p.stockQty <= p.reorderLevel) low += 1;
    }
    return { low, out };
  }, [products]);

  const expiryStats = useMemo(() => {
    let expired = 0;
    let near = 0;
    for (const p of products) {
      const s = getExpiryStatus(p.expiryDate);
      if (s.state === 'expired') expired += 1;
      else if (s.state === 'near') near += 1;
    }
    return { expired, near };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (stockFilter === 'low_stock' && !(p.stockQty > 0 && p.stockQty <= p.reorderLevel)) return false;
      if (stockFilter === 'in_stock' && p.stockQty <= p.reorderLevel) return false;
      if (stockFilter === 'expiring' && getExpiryStatus(p.expiryDate).state !== 'near') return false;
      if (stockFilter === 'expired' && getExpiryStatus(p.expiryDate).state !== 'expired') return false;
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        (p.batchNo ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter, stockFilter]);

  const handlePickAddPhoto = async (file: File | undefined) => {
    if (!file) return;
    setAddPhotoError(null);
    try {
      const resized = await resizeProductImage(file);
      setAddPhoto(resized);
      setForm((prev) => ({ ...prev, imageDataUrl: resized.dataUrl }));
    } catch (err) {
      setAddPhotoError(err instanceof Error ? err.message : 'फोटो रिसाइज गर्न सकिएन।');
    }
  };

  const columns: GridColumn<Product>[] = useMemo(
    () => [
      {
        key: 'imageDataUrl',
        header: t('फोटो', 'Photo'),
        width: '56px',
        align: 'center',
        getValue: (r) => (r.imageDataUrl ? t('छ', 'Yes') : ''),
        format: (_v, row) => (
          <div className="mx-auto w-7 h-7 rounded border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
            {row.imageDataUrl ? (
              <img src={row.imageDataUrl} alt={row.name} className="w-full h-full object-cover" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-slate-300" />
            )}
          </div>
        ),
      },
      {
        key: 'sku',
        header: 'SKU',
        mono: true,
        editable: false,
        getValue: (r) => r.sku,
      },
      {
        key: 'name',
        header: t('सामानको नाम', 'Product Name'),
        editable: false,
        getValue: (r) => r.name,
        summary: (rows) => `${rows.length} ${t('सामान', 'items')}`,
      },
      {
        key: 'category',
        header: t('श्रेणी', 'Category'),
        editable: false,
        getValue: (r) => r.category,
      },
      {
        key: 'supplierName',
        header: t('आपूर्तिकर्ता', 'Supplier'),
        editable: false,
        getValue: (r) => r.supplierName,
      },
      {
        key: 'unit',
        header: t('एकाइ', 'Unit'),
        editable: false,
        align: 'center',
        getValue: (r) => r.unit,
        format: (_v, row) => (
          <div className="leading-tight">
            <span>{row.unit}</span>
            {row.packUnit && row.packSize && row.packSize > 1 && (
              <div className="text-[10px] text-slate-400 font-mono">
                1 {row.packUnit}={row.packSize}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'costPrice',
        header: t('खरिद दर', 'Cost Price'),
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.costPrice,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'sellPrice',
        header: t('खुद्रा दर', 'Retail Price'),
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.sellPrice,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'wholesalePrice',
        header: 'Wholesale',
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.wholesalePrice ?? 0,
        format: (v) => (Number(v) > 0 ? formatMoney(Number(v), currency) : '—'),
      },
      {
        key: 'mrpPrice',
        header: 'MRP',
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.mrpPrice ?? 0,
        format: (v) => (Number(v) > 0 ? formatMoney(Number(v), currency) : '—'),
      },
      {
        key: 'barcode',
        header: t('बारकोड', 'Barcode'),
        mono: true,
        editable: false,
        getValue: (r) => r.barcode ?? '',
      },
      {
        key: 'batchNo',
        header: t('ब्याच #', 'Batch #'),
        mono: true,
        editable: false,
        getValue: (r) => r.batchNo ?? '',
      },
      {
        key: 'expiryDate',
        header: t('म्याद मिति', 'Expiry Date'),
        mono: true,
        editable: false,
        type: 'date',
        getValue: (r) => r.expiryDate ?? '',
        format: (v) => {
          const val = String(v ?? '');
          if (!val) return <span className="text-slate-300">—</span>;
          const info = getExpiryStatus(val);
          if (info.state === 'expired') {
            return <span className="text-red-700 font-semibold">{val} · EXP</span>;
          }
          if (info.state === 'near') {
            return <span className="text-amber-700 font-semibold">{val} · {info.daysLeft}d</span>;
          }
          return <span className="text-slate-700">{val}</span>;
        },
      },
      {
        key: 'stockQty',
        header: t('स्टक परिमाण', 'Stock Qty'),
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.stockQty,
        format: (v, row) => {
          const n = Number(v);
          const isOut = n <= 0;
          const isLow = !isOut && n <= row.reorderLevel;
          return (
            <span
              className={`inline-flex items-center justify-end gap-1.5 ${
                isOut
                  ? 'text-red-700 font-semibold'
                  : isLow
                  ? 'text-amber-700 font-semibold'
                  : 'text-slate-900'
              }`}
            >
              {(isOut || isLow) && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 motion-safe:animate-pulse ${
                    isOut ? 'bg-red-500' : 'bg-amber-500'
                  }`}
                />
              )}
              {n}
            </span>
          );
        },
        summary: (rows) => rows.reduce((a, r) => a + r.stockQty, 0).toLocaleString(),
      },
      {
        key: 'reorderLevel',
        header: t('न्यूनतम स्तर', 'Reorder'),
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.reorderLevel,
      },
      {
        key: 'margin',
        header: t('मार्जिन %', 'Margin %'),
        mono: true,
        align: 'right',
        getValue: (r) => (r.sellPrice > 0 ? Number((((r.sellPrice - r.costPrice) / r.sellPrice) * 100).toFixed(1)) : 0),
        format: (v) => `${Number(v).toFixed(1)}%`,
        formulaHint: (rowNum) => `=IF(H${rowNum}>0,ROUND(((H${rowNum}-G${rowNum})/H${rowNum})*100,1),0)`,
        summary: (rows) => {
          const cost = rows.reduce((a, r) => a + r.costPrice * r.stockQty, 0);
          const retail = rows.reduce((a, r) => a + r.sellPrice * r.stockQty, 0);
          return retail > 0 ? `${(((retail - cost) / retail) * 100).toFixed(1)}%` : '0.0%';
        },
      },
      {
        key: 'stockValue',
        header: t('स्टक मूल्य', 'Stock Value'),
        mono: true,
        align: 'right',
        getValue: (r) => Number((r.costPrice * r.stockQty).toFixed(2)),
        format: (v) => formatMoney(Number(v), currency),
        formulaHint: (rowNum) => `=G${rowNum}*N${rowNum}`,
        summary: (rows) => formatMoney(rows.reduce((a, r) => a + r.costPrice * r.stockQty, 0), currency),
      },
      {
        key: 'status',
        header: t('अवस्था', 'Status'),
        align: 'center',
        getValue: (r) =>
          r.stockQty <= 0
            ? t('सकिएको', 'Out')
            : r.stockQty <= r.reorderLevel
            ? t('कम स्टक', 'Low Stock')
            : t('उपलब्ध', 'In Stock'),
        format: (_v, row) => {
          const isOut = row.stockQty <= 0;
          const isLow = !isOut && row.stockQty <= row.reorderLevel;
          const label = isOut
            ? t('सकिएको', 'Out')
            : isLow
            ? t('कम स्टक', 'Low Stock')
            : t('उपलब्ध', 'In Stock');
          const cls = isOut
            ? 'text-red-700 bg-red-50 border-red-200'
            : isLow
            ? 'text-amber-700 bg-amber-50 border-amber-200'
            : 'text-emerald-700 bg-emerald-50 border-emerald-200';
          return (
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap ${cls}`}>
              {(isOut || isLow) && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 motion-safe:animate-pulse ${
                    isOut ? 'bg-red-500' : 'bg-amber-500'
                  }`}
                />
              )}
              {label}
            </span>
          );
        },
      },
    ],
    [currency, t]
  );

  const handleExport = (format: 'xlsx' | 'csv') => {
    exportSheetFile(
      'Inventory',
      ['SKU', 'Barcode', 'Batch No', 'Expiry Date', 'Product Name', 'Category', 'Supplier', 'Unit', 'Cost Price', 'Retail Price', 'Wholesale', 'MRP', 'Stock Qty', 'Reorder Level', 'Stock Value'],
      filtered.map((p) => [
        p.sku,
        p.barcode ?? '',
        p.batchNo ?? '',
        p.expiryDate ?? '',
        p.name,
        p.category,
        p.supplierName,
        p.unit,
        p.costPrice,
        p.sellPrice,
        p.wholesalePrice ?? '',
        p.mrpPrice ?? '',
        p.stockQty,
        p.reorderLevel,
        Number((p.costPrice * p.stockQty).toFixed(2)),
      ]),
      format
    );
  };

  const submitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAddProduct({
        ...form,
        sku: form.sku.trim() || `SKU-${products.length + 101}`,
      });
      setShowAdd(false);
      setAddPhoto(null);
      setAddPhotoError(null);
      setForm({
        sku: '',
        name: '',
        category: 'General',
        supplierName: '',
        unit: 'pcs',
        packUnit: '',
        packSize: 0,
        costPrice: 0,
        sellPrice: 0,
        wholesalePrice: 0,
        mrpPrice: 0,
        barcode: '',
        imageDataUrl: '',
        batchNo: '',
        expiryDate: '',
        stockQty: 0,
        reorderLevel: 10,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Sheet Toolbar */}
      <div className={`${qrModalIds !== null ? 'no-print ' : ''}px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-200/70 p-0.5 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                activeTab === 'products' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('सामान', 'Products')} ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('adjustments')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                activeTab === 'adjustments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              {t('स्टक मिलान', 'Adjustments')} ({stockAdjustments.length})
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('SKU, सामान, आपूर्तिकर्ता खोज्नुहोस्...', 'Search SKU, name, supplier...')}
              className="pl-8 pr-3 py-1.5 w-52 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          {activeTab === 'products' && (
            <>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
              >
                <option value="all">{t('सबै श्रेणी', 'All Categories')}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs overflow-x-auto max-w-full">
                {(
                  [
                    { val: 'all', label: t('सबै', 'All'), count: 0, dot: '' },
                    { val: 'in_stock', label: t('उपलब्ध', 'In Stock'), count: 0, dot: '' },
                    { val: 'low_stock', label: t('कम', 'Low'), count: stockStats.low, dot: 'bg-amber-500' },
                    { val: 'out', label: t('सकिएको', 'Out'), count: stockStats.out, dot: 'bg-red-500' },
                    { val: 'expiring', label: t('म्याद नजिक', 'Expiring'), count: expiryStats.near, dot: '' },
                    { val: 'expired', label: t('म्याद सकिएको', 'Expired'), count: expiryStats.expired, dot: '' },
                  ] as const
                ).map(({ val, label, count, dot }) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setStockFilter(val)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                      stockFilter === val
                        ? val === 'expired'
                          ? 'bg-red-600 text-white shadow-sm'
                          : val === 'expiring'
                          ? 'bg-amber-500 text-white shadow-sm'
                          : 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {dot && count > 0 && (
                      <span className={`w-1.5 h-1.5 rounded-full motion-safe:animate-pulse shrink-0 ${dot}`} />
                    )}
                    <span>{label}</span>
                    {count > 0 && (
                      <span
                        className={`px-1 py-0 rounded-full text-[10px] font-mono font-bold tabular-nums leading-tight ${
                          stockFilter === val && (val === 'expired' || val === 'expiring')
                            ? 'bg-white/25 text-white'
                            : val === 'out' || val === 'expired'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Lock className="w-3 h-3" />
                {t('हेर्ने मात्र', 'Read-only')}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'products' ? (
            <>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  setScannedProductId(null);
                  setShowLookupScanner(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md transition-colors whitespace-nowrap"
                title={t('वेबक्यामबाट लगातार QR / बारकोड खोज', 'Continuous webcam QR / barcode lookup')}
              >
                <Camera className="w-3.5 h-3.5" />
                {t('लाइभ स्क्यान', 'Live Scan')}
              </button>
              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={() => setQrModalIds(filtered.map((p) => p.id))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#107c41] hover:text-[#107c41] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" />
                {t('QR / बारकोड लेबल पाना', 'Print Label Sheet')}
              </button>
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('सामान थप्नुहोस्', 'Add Product')}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={products.length === 0 || !onCreateStockAdjustment}
              onClick={() => setShowAdjustModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('स्टक मिलान थप्नुहोस्', 'Log Adjustment')}
            </button>
          )}
        </div>
      </div>

      {activeTab === 'products' ? (
        <>
          {(expiryStats.expired > 0 || expiryStats.near > 0) && qrModalIds === null && (
            <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-900">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  {expiryStats.expired > 0 && (
                    <strong className="text-red-700">
                      {expiryStats.expired} {t('म्याद सकिएको', 'expired')}
                    </strong>
                  )}
                  {expiryStats.expired > 0 && expiryStats.near > 0 && ' · '}
                  {expiryStats.near > 0 && (
                    <strong>
                      {expiryStats.near} {t('वटा ३० दिनभित्र सकिँदै', 'expiring within 30 days')}
                    </strong>
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {expiryStats.expired > 0 && (
                  <button
                    type="button"
                    onClick={() => setStockFilter('expired')}
                    className="text-red-700 font-semibold hover:underline"
                  >
                    {t('म्याद सकिएको देखाउनुहोस्', 'Show Expired')}
                  </button>
                )}
                {expiryStats.expired > 0 && onCreateStockAdjustment && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstExpired = products.find((p) => getExpiryStatus(p.expiryDate).state === 'expired' && p.stockQty > 0)
                        ?? products.find((p) => getExpiryStatus(p.expiryDate).state === 'expired');
                      if (!firstExpired) return;
                      setAdjustPreset({
                        productId: firstExpired.id,
                        reason: 'Expired',
                        direction: 'out',
                        qty: String(Math.max(1, firstExpired.stockQty)),
                        notes: firstExpired.batchNo
                          ? `Batch ${firstExpired.batchNo} expired (${firstExpired.expiryDate || ''})`
                          : `Expired (${firstExpired.expiryDate || ''})`,
                      });
                      setShowAdjustModal(true);
                    }}
                    className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-semibold"
                  >
                    {t('म्याद सकिएको घटाउनुहोस्', 'Log Expiry Write-Off')}
                  </button>
                )}
                {expiryStats.near > 0 && (
                  <button
                    type="button"
                    onClick={() => setStockFilter('expiring')}
                    className="text-amber-800 font-semibold hover:underline"
                  >
                    {t('नजिकको म्याद देखाउनुहोस्', 'Show Near Expiry')}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className={qrModalIds !== null ? 'no-print flex-1 flex flex-col min-h-0' : 'flex-1 flex flex-col min-h-0'}>
            <SpreadsheetGrid
              rows={filtered}
              columns={columns}
              rowActions={(row) => (
                <button
                  type="button"
                  onClick={() => setQrModalIds([row.id])}
                  title={t('बारकोड / QR लेबल प्रिन्ट गर्नुहोस्', 'Print Barcode / QR label')}
                  aria-label={`${row.name} barcode & QR`}
                  className="p-1.5 text-slate-500 hover:text-[#107c41] hover:bg-[#e6f4ec] rounded transition-colors"
                >
                  <QrCode className="w-3.5 h-3.5" />
                </button>
              )}
              onActiveCellChange={onActiveCellChange}
              emptyTitle={t('कुनै सामान भेटिएन', 'No products found')}
              emptyDescription={t(
                'स्टक, लागत र नाफा हेर्न पहिलो सामान थप्नुहोस् वा Excel फाइल आयात गर्नुहोस्।',
                'Add your first SKU or import an Excel sheet to track stock, cost, and margins.'
              )}
              emptyAction={
                <button
                  type="button"
                  onClick={() => setShowAdd(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
                >
                  {t('पहिलो सामान थप्नुहोस्', 'Add first product')}
                </button>
              }
            />
          </div>
        </>
      ) : (
        <StockAdjustmentsTab
          dateMode={dateMode}
          search={search}
          products={products}
          adjustments={stockAdjustments}
          onDelete={onDeleteStockAdjustment}
        />
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Add Inventory SKU</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitAdd} className="p-5 grid grid-cols-2 gap-3 text-xs max-h-[82vh] overflow-y-auto">
              {/* Auto-Resized Product Photo */}
              <div className="col-span-2 flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                <div className="w-14 h-14 rounded-md bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                  {form.imageDataUrl ? (
                    <img src={form.imageDataUrl} alt="Product preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImagePlus className="w-5 h-5 text-slate-300" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-medium text-slate-800">Product Photo (auto-resized)</div>
                  {addPhoto ? (
                    <p className="text-[11px] font-mono text-emerald-700">
                      {formatBytes(addPhoto.originalBytes)} → {formatBytes(addPhoto.compressedBytes)} ({addPhoto.width}×{addPhoto.height})
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Any photo is automatically shrunk to a tiny fast thumbnail (&le;220px).
                    </p>
                  )}
                  {addPhotoError && <p className="text-[11px] text-red-600">{addPhotoError}</p>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    ref={addFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handlePickAddPhoto(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => addFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white border border-slate-200 hover:border-[#107c41] hover:text-[#107c41] rounded"
                  >
                    <Upload className="w-3 h-3" />
                    {form.imageDataUrl ? 'Change' : 'Upload'}
                  </button>
                  {form.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddPhoto(null);
                        setForm((prev) => ({ ...prev, imageDataUrl: '' }));
                      }}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                      aria-label="Remove photo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">SKU</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  placeholder="BEV-101"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Category</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Product Name</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Organic Arabica Coffee 500g"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Supplier</label>
                <input
                  type="text"
                  list="inventory-suppliers-list"
                  maxLength={100}
                  placeholder="Optional"
                  value={form.supplierName}
                  onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
                <datalist id="inventory-suppliers-list">
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Unit (Base)</label>
                <input
                  type="text"
                  required
                  maxLength={20}
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Pack Unit (optional, e.g. Carton)</label>
                <input
                  type="text"
                  maxLength={20}
                  placeholder="Carton / Box / Dozen"
                  value={form.packUnit ?? ''}
                  onChange={(e) => setForm({ ...form, packUnit: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Units per {form.packUnit?.trim() || 'Pack'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="e.g. 24"
                  value={form.packSize || ''}
                  onChange={(e) => setForm({ ...form, packSize: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Cost Price</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.costPrice}
                  onChange={(e) => setForm({ ...form, costPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Retail Price</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.sellPrice}
                  onChange={(e) => setForm({ ...form, sellPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Wholesale Price (optional)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={form.wholesalePrice ?? 0}
                  onChange={(e) => setForm({ ...form, wholesalePrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">MRP (optional)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={form.mrpPrice ?? 0}
                  onChange={(e) => setForm({ ...form, mrpPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Barcode (optional)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    placeholder="Scan or type barcode number"
                    value={form.barcode ?? ''}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    className="flex-1 px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowBarcodeCapture(true)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md shrink-0"
                    title="क्यामेराबाट बारकोड तान्नुहोस्"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    स्क्यान
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Batch # (optional)</label>
                <input
                  type="text"
                  maxLength={40}
                  placeholder="e.g. B-2026-01"
                  value={form.batchNo ?? ''}
                  onChange={(e) => setForm({ ...form, batchNo: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Expiry Date (optional)</label>
                <input
                  type="date"
                  value={form.expiryDate ?? ''}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Opening Stock Qty</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.stockQty}
                  onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Reorder Level</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.reorderLevel}
                  onChange={(e) => setForm({ ...form, reorderLevel: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2 pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {saving ? t('थप्दैछ...', 'Adding...') : t('सामान सुरक्षित गर्नुहोस्', 'Save Product')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {qrModalIds !== null && (
        <ProductQrModal
          shopName={shopName}
          currency={currency}
          products={products}
          initialSelectedIds={qrModalIds}
          onClose={() => setQrModalIds(null)}
        />
      )}

      {showLookupScanner && (() => {
        const lookedUp = scannedProductId
          ? products.find((p) => p.id === scannedProductId)
          : undefined;
        return (
          <CameraQrScannerModal
            title={t('स्टक QR / बारकोड खोज (हेर्ने मात्र)', 'Inventory QR / Barcode Lookup (Read-only)')}
            subtitle={t(
              'सामानको विवरण र स्टक तुरुन्त हेर्न लगातार स्क्यान गर्नुहोस्।',
              'Scan continuously to inspect item price and live stock.'
            )}
            continuous
            resolvePreview={(rawCode) => {
              const q = rawCode.trim().toLowerCase();
              const match = products.find(
                (p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q
              );
              if (!match) {
                return { found: false, label: t('स्टकमा भेटिएन', 'Not found in inventory'), meta: rawCode };
              }
              return {
                found: true,
                label: match.name,
                meta: `${t('स्टक', 'Stock')} ${match.stockQty} ${match.unit} · ${formatMoney(match.sellPrice, currency)}`,
              };
            }}
            footerExtra={
              lookedUp ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center">
                        {lookedUp.imageDataUrl ? (
                          <img src={lookedUp.imageDataUrl} alt={lookedUp.name} className="w-full h-full object-cover" />
                        ) : (
                          <ImagePlus className="w-4 h-4 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{lookedUp.name}</div>
                        <div className="font-mono text-[10.5px] text-slate-500">
                          {lookedUp.sku}
                          {lookedUp.barcode ? ` · ${lookedUp.barcode}` : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono tabular-nums font-bold shrink-0 ${
                        lookedUp.stockQty <= 0
                          ? 'text-red-700'
                          : lookedUp.stockQty <= lookedUp.reorderLevel
                          ? 'text-amber-700'
                          : 'text-[#107c41]'
                      }`}
                    >
                      {lookedUp.stockQty <= lookedUp.reorderLevel && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full motion-safe:animate-pulse ${
                            lookedUp.stockQty <= 0 ? 'bg-red-500' : 'bg-amber-500'
                          }`}
                        />
                      )}
                      {lookedUp.stockQty} {lookedUp.unit}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 font-mono tabular-nums text-[11px]">
                    <div>
                      <span className="font-sans text-slate-400 block text-[10px]">{t('खरिद दर', 'Cost')}</span>
                      <span className="font-semibold text-slate-700">{formatMoney(lookedUp.costPrice, currency)}</span>
                    </div>
                    <div>
                      <span className="font-sans text-slate-400 block text-[10px]">{t('खुद्रा दर', 'Retail')}</span>
                      <span className="font-bold text-[#107c41]">{formatMoney(lookedUp.sellPrice, currency)}</span>
                    </div>
                    <div>
                      <span className="font-sans text-slate-400 block text-[10px]">{t('आपूर्तिकर्ता', 'Supplier')}</span>
                      <span className="font-sans text-slate-700 truncate block">{lookedUp.supplierName || '—'}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSearch(lookedUp.sku);
                        setShowLookupScanner(false);
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded"
                    >
                      {t('तालिकामा फिल्टर', 'Filter in grid')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLookupScanner(false);
                        setQrModalIds([lookedUp.id]);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded"
                    >
                      <QrCode className="w-3 h-3" />
                      {t('बारकोड / QR स्टिकर', 'Barcode & QR')}
                    </button>
                  </div>
                </div>
              ) : undefined
            }
            onScan={(rawCode) => {
              const q = rawCode.trim().toLowerCase();
              const match = products.find(
                (p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q
              );
              if (match) {
                setScannedProductId(match.id);
              }
            }}
            onClose={() => setShowLookupScanner(false)}
          />
        );
      })()}

      {showBarcodeCapture && (
        <CameraQrScannerModal
          title={t('नयाँ सामानको बारकोड स्क्यान', 'Scan Barcode for New Item')}
          subtitle={t('QR / बारकोड देखाउनुहोस् — स्वतः भरिन्छ।', 'Show a QR or barcode to autofill the field.')}
          continuous={false}
          onScan={(rawCode) => {
            setForm((prev) => ({ ...prev, barcode: rawCode.trim() }));
            setShowBarcodeCapture(false);
          }}
          onClose={() => setShowBarcodeCapture(false)}
        />
      )}

      {showAdjustModal && onCreateStockAdjustment && (
        <StockAdjustmentModal
          products={products}
          nextRefNo={`ADJ-${1001 + stockAdjustments.length}`}
          preset={adjustPreset}
          onClose={() => {
            setShowAdjustModal(false);
            setAdjustPreset(null);
          }}
          onSubmit={async (input) => {
            await onCreateStockAdjustment(input);
            setShowAdjustModal(false);
            setAdjustPreset(null);
            setActiveTab('adjustments');
          }}
        />
      )}
    </div>
  );
}

interface StockAdjustmentsTabProps {
  dateMode: DateDisplayMode;
  search: string;
  products: Product[];
  adjustments: StockAdjustment[];
  onDelete?: (adjustmentId: string) => Promise<void>;
}

function StockAdjustmentsTab({ dateMode, search, products, adjustments, onDelete }: StockAdjustmentsTabProps) {
  const { t } = useLanguage();
  const [onlyExpired, setOnlyExpired] = useState(false);
  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return adjustments.filter((a) => {
      if (onlyExpired && a.reason !== 'Expired') return false;
      if (!q) return true;
      return (
        a.refNo.toLowerCase().includes(q) ||
        a.productName.toLowerCase().includes(q) ||
        a.sku.toLowerCase().includes(q) ||
        a.reason.toLowerCase().includes(q) ||
        a.notes.toLowerCase().includes(q)
      );
    });
  }, [adjustments, search, onlyExpired]);

  const totalOutQty = filtered.filter((a) => a.direction === 'out').reduce((s, a) => s + a.qty, 0);
  const totalInQty = filtered.filter((a) => a.direction === 'in').reduce((s, a) => s + a.qty, 0);
  const expiredLogs = adjustments.filter((a) => a.reason === 'Expired');
  const expiredWriteOffQty = expiredLogs.reduce((s, a) => s + (a.direction === 'out' ? a.qty : 0), 0);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 divide-x divide-slate-200 bg-white text-xs">
        <div className="px-4 py-2.5">
          <div className="text-slate-500">{t('जम्मा मिलान', 'Total Logs')}</div>
          <div className="font-mono font-bold text-base text-slate-900">{filtered.length}</div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-emerald-700">{t('स्टक थप (In)', 'Adjusted In')}</div>
          <div className="font-mono font-bold text-base text-emerald-800">+{totalInQty}</div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-rose-700">{t('स्टक घटाइयो (Out)', 'Adjusted Out')}</div>
          <div className="font-mono font-bold text-base text-rose-800">−{totalOutQty}</div>
        </div>
        <button
          type="button"
          onClick={() => setOnlyExpired((v) => !v)}
          className={`px-4 py-2.5 text-left transition-colors ${onlyExpired ? 'bg-amber-50' : 'hover:bg-slate-50'}`}
        >
          <div className="text-amber-800 font-medium">
            {t('म्याद सकिएको राइट-अफ', 'Expiry Write-Offs')} ({expiredLogs.length})
          </div>
          <div className="font-mono font-bold text-base text-amber-900">−{expiredWriteOffQty}</div>
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs border-collapse min-w-[780px]">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
            <tr>
              <th className="px-3 py-2.5 text-left font-semibold">Ref #</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('मिति', 'Date')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('सामान / ब्याच', 'Product / Batch')}</th>
              <th className="px-3 py-2.5 text-center font-semibold">{t('कारण', 'Reason')}</th>
              <th className="px-3 py-2.5 text-right font-semibold">{t('परिवर्तन', 'Qty Change')}</th>
              <th className="px-3 py-2.5 text-right font-semibold">{t('पहिले → पछि', 'Stock Before → After')}</th>
              <th className="px-3 py-2.5 text-left font-semibold">{t('कैफियत', 'Notes')}</th>
              {onDelete && <th className="px-3 py-2.5 text-center font-semibold">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={onDelete ? 8 : 7} className="px-4 py-12 text-center text-slate-400">
                  {t(
                    'कुनै स्टक मिलान रेकर्ड छैन। क्षति, म्याद सकिएको वा गन्ती फरक परेमा यहाँ दर्ता गर्नुहोस्।',
                    'No stock adjustments logged yet. Record damaged, lost, expired, or count corrections here.'
                  )}
                </td>
              </tr>
            ) : (
              filtered.map((adj) => (
                <tr key={adj.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono font-semibold text-slate-800">{adj.refNo}</td>
                  <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                    {formatDisplayDate(adj.date, dateMode)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900">{adj.productName}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {adj.sku}
                      {productById.get(adj.productId)?.batchNo ? ` · Batch ${productById.get(adj.productId)?.batchNo}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${
                        adj.direction === 'in'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {adj.reason}
                    </span>
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                      adj.direction === 'in' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {adj.direction === 'in' ? '+' : '−'}
                    {adj.qty} {adj.unit}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                    {adj.prevStock} → <span className="font-semibold text-slate-900">{adj.newStock}</span>
                  </td>
                  <td className="px-3 py-2 text-slate-500 max-w-[200px] truncate">{adj.notes || '—'}</td>
                  {onDelete && (
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => onDelete(adj.id)}
                        title="Delete log record (does not revert stock)"
                        className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface StockAdjustmentModalProps {
  products: Product[];
  nextRefNo: string;
  preset?: {
    productId: string;
    reason: StockAdjustmentReason;
    direction: StockAdjustmentDirection;
    qty: string;
    notes: string;
  } | null;
  onClose: () => void;
  onSubmit: (input: StockAdjustmentInput) => Promise<void>;
}

function StockAdjustmentModal({ products, nextRefNo, preset, onClose, onSubmit }: StockAdjustmentModalProps) {
  const { t } = useLanguage();
  const [productId, setProductId] = useState(preset?.productId || products[0]?.id || '');
  const [date, setDate] = useState(todayIso());
  const [direction, setDirection] = useState<StockAdjustmentDirection>(preset?.direction ?? 'out');
  const [reason, setReason] = useState<StockAdjustmentReason>(preset?.reason ?? 'Damaged');
  const [qtyInput, setQtyInput] = useState(preset?.qty ?? '1');
  const [usePackUnit, setUsePackUnit] = useState(false);
  const [notes, setNotes] = useState(preset?.notes ?? '');
  const [saving, setSaving] = useState(false);

  const selected = products.find((p) => p.id === productId);
  const hasPack = Boolean(selected?.packUnit && selected?.packSize && selected.packSize > 1);
  const multiplier = hasPack && usePackUnit ? selected!.packSize! : 1;
  const baseQty = Math.max(0, (Number(qtyInput) || 0) * multiplier);
  const prevStock = selected?.stockQty ?? 0;
  const nextStock =
    direction === 'in'
      ? Math.round((prevStock + baseQty) * 100) / 100
      : Math.max(0, Math.round((prevStock - baseQty) * 100) / 100);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || baseQty <= 0) return;
    setSaving(true);
    try {
      await onSubmit({
        refNo: nextRefNo,
        date,
        product: selected,
        direction,
        reason,
        qty: baseQty,
        notes: usePackUnit && hasPack ? `${qtyInput} ${selected.packUnit} (${baseQty} ${selected.unit}) ${notes}`.trim() : notes,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md bg-white rounded-lg border border-slate-200 shadow-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {t('स्टक मिलान दर्ता', 'Log Stock Adjustment')} ({nextRefNo})
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('सामान', 'Product')}</label>
            <select
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setUsePackUnit(false);
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} ({p.stockQty} {p.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मिति (BS / AD)', 'Date (BS / AD)')}</label>
              <DualDatePicker value={date} onChange={setDate} compact />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('दिशा', 'Direction')}</label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as StockAdjustmentDirection)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="out">{t('घटाउनुहोस् (Stock Out)', 'Remove Stock (−)')}</option>
                <option value="in">{t('थप्नुहोस् (Stock In)', 'Add Stock (+)')}</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('कारण', 'Reason')}</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as StockAdjustmentReason)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
            >
              {STOCK_ADJUSTMENT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-medium text-slate-700">
                {t('परिमाण', 'Quantity')} ({hasPack && usePackUnit ? selected!.packUnit : selected?.unit || 'pcs'})
              </label>
              {hasPack && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#0d6835] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={usePackUnit}
                    onChange={(e) => setUsePackUnit(e.target.checked)}
                    className="accent-[#107c41]"
                  />
                  Use {selected!.packUnit} (×{selected!.packSize} {selected!.unit})
                </label>
              )}
            </div>
            <input
              type="number"
              min="0.01"
              step="any"
              required
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
            />
          </div>
          <div className="px-3 py-2 rounded bg-slate-50 border border-slate-200 flex items-center justify-between font-mono tabular-nums">
            <span className="font-sans text-slate-600">{t('स्टक प्रभाव', 'Stock Preview')}</span>
            <span>
              {prevStock} → <strong className={direction === 'in' ? 'text-emerald-700' : 'text-rose-700'}>{nextStock}</strong>{' '}
              {selected?.unit}
            </span>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
            <input
              type="text"
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('छोटो कारण लेख्नुहोस्...', 'Brief explanation...')}
              className="w-full px-3 py-2 border border-slate-200 rounded-md"
            />
          </div>
        </div>
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            {t('रद्द', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={saving || baseQty <= 0}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
          >
            {saving ? t('सेभ हुँदै...', 'Saving...') : t('मिलान सेभ गर्नुहोस्', 'Save Adjustment')}
          </button>
        </div>
      </form>
    </div>
  );
}
