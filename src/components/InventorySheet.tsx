import { useMemo, useRef, useState } from 'react';
import { Plus, Search, Download, X, QrCode, ImagePlus, Trash2, Upload, AlertTriangle } from 'lucide-react';
import { CurrencyCode, Product, Supplier, formatMoney, getExpiryStatus } from '../types/erp';
import { ProductInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { ResizedImageResult, formatBytes, resizeProductImage } from '../lib/imageResize';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';
import { ProductQrModal } from './ProductQrModal';

interface InventorySheetProps {
  shopName?: string;
  currency: CurrencyCode;
  products: Product[];
  suppliers: Supplier[];
  onAddProduct: (input: ProductInput) => Promise<void>;
  onUpdateProduct: (id: string, patch: Partial<ProductInput>) => Promise<void>;
  onDeleteProduct: (product: Product) => Promise<void>;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out' | 'expiring' | 'expired';

export function InventorySheet({
  shopName = 'My Retail Shop',
  currency,
  products,
  suppliers,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onActiveCellChange,
}: InventorySheetProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [qrModalIds, setQrModalIds] = useState<string[] | null>(null);
  const [photoProduct, setPhotoProduct] = useState<Product | null>(null);
  const [photoDraft, setPhotoDraft] = useState<ResizedImageResult | null>(null);
  const [photoDraftRemoved, setPhotoDraftRemoved] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSaving, setPhotoSaving] = useState(false);

  const [addPhoto, setAddPhoto] = useState<ResizedImageResult | null>(null);
  const [addPhotoError, setAddPhotoError] = useState<string | null>(null);
  const addFileRef = useRef<HTMLInputElement>(null);
  const editFileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<ProductInput>({
    sku: '',
    name: '',
    category: 'General',
    supplierName: '',
    unit: 'pcs',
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

  const openPhotoModal = (product: Product) => {
    setPhotoProduct(product);
    setPhotoDraft(null);
    setPhotoDraftRemoved(false);
    setPhotoError(null);
  };

  const handlePickAddPhoto = async (file: File | undefined) => {
    if (!file) return;
    setAddPhotoError(null);
    try {
      const resized = await resizeProductImage(file);
      setAddPhoto(resized);
      setForm((prev) => ({ ...prev, imageDataUrl: resized.dataUrl }));
    } catch (err) {
      setAddPhotoError(err instanceof Error ? err.message : 'Failed to resize image.');
    }
  };

  const handlePickEditPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null);
    try {
      const resized = await resizeProductImage(file);
      setPhotoDraft(resized);
      setPhotoDraftRemoved(false);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Failed to resize image.');
    }
  };

  const saveEditPhoto = async () => {
    if (!photoProduct) return;
    setPhotoSaving(true);
    try {
      if (photoDraft) {
        await onUpdateProduct(photoProduct.id, { imageDataUrl: photoDraft.dataUrl });
      } else if (photoDraftRemoved) {
        await onUpdateProduct(photoProduct.id, { imageDataUrl: '' });
      }
      setPhotoProduct(null);
    } finally {
      setPhotoSaving(false);
    }
  };

  const columns: GridColumn<Product>[] = useMemo(
    () => [
      {
        key: 'imageDataUrl',
        header: 'Photo',
        width: '56px',
        align: 'center',
        getValue: (r) => (r.imageDataUrl ? 'Has photo' : ''),
        format: (_v, row) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openPhotoModal(row);
            }}
            title={row.imageDataUrl ? 'Change or remove product photo' : 'Upload auto-resized product photo'}
            className="mx-auto w-7 h-7 rounded border border-slate-200 bg-slate-50 hover:border-[#107c41] overflow-hidden flex items-center justify-center transition-colors"
          >
            {row.imageDataUrl ? (
              <img src={row.imageDataUrl} alt={row.name} className="w-full h-full object-cover" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>
        ),
      },
      {
        key: 'sku',
        header: 'SKU',
        mono: true,
        editable: true,
        getValue: (r) => r.sku,
      },
      {
        key: 'name',
        header: 'Product Name',
        editable: true,
        getValue: (r) => r.name,
        summary: (rows) => `${rows.length} SKUs`,
      },
      {
        key: 'category',
        header: 'Category',
        editable: true,
        getValue: (r) => r.category,
      },
      {
        key: 'supplierName',
        header: 'Supplier',
        editable: true,
        getValue: (r) => r.supplierName,
      },
      {
        key: 'unit',
        header: 'Unit',
        editable: true,
        align: 'center',
        getValue: (r) => r.unit,
      },
      {
        key: 'costPrice',
        header: 'Cost Price',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.costPrice,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'sellPrice',
        header: 'Retail Price',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.sellPrice,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'wholesalePrice',
        header: 'Wholesale',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.wholesalePrice ?? 0,
        format: (v) => (Number(v) > 0 ? formatMoney(Number(v), currency) : '—'),
      },
      {
        key: 'mrpPrice',
        header: 'MRP',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.mrpPrice ?? 0,
        format: (v) => (Number(v) > 0 ? formatMoney(Number(v), currency) : '—'),
      },
      {
        key: 'barcode',
        header: 'Barcode',
        mono: true,
        editable: true,
        getValue: (r) => r.barcode ?? '',
      },
      {
        key: 'batchNo',
        header: 'Batch #',
        mono: true,
        editable: true,
        getValue: (r) => r.batchNo ?? '',
      },
      {
        key: 'expiryDate',
        header: 'Expiry Date',
        mono: true,
        editable: true,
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
        header: 'Stock Qty',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.stockQty,
        format: (v, row) => {
          const n = Number(v);
          const cls =
            n <= 0 ? 'text-red-700 font-semibold' : n <= row.reorderLevel ? 'text-amber-700 font-semibold' : 'text-slate-900';
          return <span className={cls}>{n}</span>;
        },
        summary: (rows) => rows.reduce((a, r) => a + r.stockQty, 0).toLocaleString(),
      },
      {
        key: 'reorderLevel',
        header: 'Reorder Lvl',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.reorderLevel,
      },
      {
        key: 'margin',
        header: 'Margin %',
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
        header: 'Stock Value',
        mono: true,
        align: 'right',
        getValue: (r) => Number((r.costPrice * r.stockQty).toFixed(2)),
        format: (v) => formatMoney(Number(v), currency),
        formulaHint: (rowNum) => `=G${rowNum}*N${rowNum}`,
        summary: (rows) => formatMoney(rows.reduce((a, r) => a + r.costPrice * r.stockQty, 0), currency),
      },
      {
        key: 'status',
        header: 'Status',
        align: 'center',
        getValue: (r) => (r.stockQty <= 0 ? 'Out of Stock' : r.stockQty <= r.reorderLevel ? 'Low Stock' : 'In Stock'),
        format: (v) => {
          const s = String(v);
          const cls =
            s === 'Out of Stock' ? 'text-red-700 font-medium' : s === 'Low Stock' ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium';
          return <span className={`text-xs ${cls}`}>{s}</span>;
        },
      },
    ],
    [currency]
  );

  const handleEditCell = async (row: Product, key: string, nextValue: string) => {
    const numericKeys = ['costPrice', 'sellPrice', 'wholesalePrice', 'mrpPrice', 'stockQty', 'reorderLevel'];
    if (numericKeys.includes(key)) {
      const n = Number(nextValue);
      if (!Number.isFinite(n) || n < 0) return;
      await onUpdateProduct(row.id, { [key]: n } as Partial<ProductInput>);
    } else {
      await onUpdateProduct(row.id, { [key]: nextValue } as Partial<ProductInput>);
    }
  };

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
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter SKU, product, supplier..."
              className="pl-8 pr-3 py-1.5 w-56 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs">
            {(
              [
                ['all', 'All'],
                ['in_stock', 'In Stock'],
                ['low_stock', 'Low'],
                ['out', 'Out'],
                ['expiring', `Soon Exp${expiryStats.near > 0 ? ` (${expiryStats.near})` : ''}`],
                ['expired', `Expired${expiryStats.expired > 0 ? ` (${expiryStats.expired})` : ''}`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStockFilter(val)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  stockFilter === val
                    ? val === 'expired'
                      ? 'bg-red-600 text-white shadow-sm'
                      : val === 'expiring'
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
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
            disabled={filtered.length === 0}
            onClick={() => setQrModalIds(filtered.map((p) => p.id))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-[#107c41] hover:text-[#107c41] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            QR Labels
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product
          </button>
        </div>
      </div>

      {(expiryStats.expired > 0 || expiryStats.near > 0) && qrModalIds === null && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              {expiryStats.expired > 0 && (
                <strong className="text-red-700">{expiryStats.expired} expired</strong>
              )}
              {expiryStats.expired > 0 && expiryStats.near > 0 && ' · '}
              {expiryStats.near > 0 && (
                <strong>{expiryStats.near} expiring within 30 days</strong>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {expiryStats.expired > 0 && (
              <button
                type="button"
                onClick={() => setStockFilter('expired')}
                className="text-red-700 font-semibold hover:underline"
              >
                Show Expired
              </button>
            )}
            {expiryStats.near > 0 && (
              <button
                type="button"
                onClick={() => setStockFilter('expiring')}
                className="text-amber-800 font-semibold hover:underline"
              >
                Show Near Expiry
              </button>
            )}
          </div>
        </div>
      )}

      <div className={qrModalIds !== null ? 'no-print flex-1 flex flex-col min-h-0' : 'flex-1 flex flex-col min-h-0'}>
        <SpreadsheetGrid
          rows={filtered}
          columns={columns}
          onEditCell={handleEditCell}
          onDeleteRow={(row) => {
            onDeleteProduct(row);
          }}
          rowActions={(row) => (
            <button
              type="button"
              onClick={() => setQrModalIds([row.id])}
              title="Print QR stock sticker"
              aria-label={`Print QR sticker for ${row.name}`}
              className="p-1.5 text-slate-500 hover:text-[#107c41] hover:bg-[#e6f4ec] rounded transition-colors"
            >
              <QrCode className="w-3.5 h-3.5" />
            </button>
          )}
          onActiveCellChange={onActiveCellChange}
          emptyTitle="No inventory SKUs match"
          emptyDescription="Add your first retail product or import a spreadsheet to start tracking stock quantities, costs, and margins."
          emptyAction={
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              Add First Product
            </button>
          }
        />
      </div>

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
                <label className="block font-medium text-slate-700 mb-1">Unit</label>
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
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Scan or type barcode number"
                  value={form.barcode ?? ''}
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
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
                  {saving ? 'Adding...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {photoProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">{photoProduct.name}</h2>
                <p className="text-[11px] font-mono text-slate-500">{photoProduct.sku}</p>
              </div>
              <button type="button" onClick={() => setPhotoProduct(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex flex-col items-center gap-3 p-4 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
                <div className="w-28 h-28 rounded-lg bg-white border border-slate-200 overflow-hidden flex items-center justify-center shadow-sm">
                  {photoDraft ? (
                    <img src={photoDraft.dataUrl} alt="Preview" className="w-full h-full object-cover" />
                  ) : !photoDraftRemoved && photoProduct.imageDataUrl ? (
                    <img src={photoProduct.imageDataUrl} alt={photoProduct.name} className="w-full h-full object-cover" />
                  ) : (
                    <ImagePlus className="w-8 h-8 text-slate-300" />
                  )}
                </div>

                {photoDraft ? (
                  <div className="text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
                    Auto-resized: {formatBytes(photoDraft.originalBytes)} → {formatBytes(photoDraft.compressedBytes)} ({photoDraft.width}×{photoDraft.height})
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 text-center">
                    Upload JPG, PNG, or WebP — automatically shrunk to &le;220px minimum size for fast loading.
                  </p>
                )}

                {photoError && (
                  <p className="text-[11px] text-red-600 text-center">{photoError}</p>
                )}

                <input
                  ref={editFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handlePickEditPhoto(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => editFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-[#107c41] hover:text-[#107c41] rounded-md"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose Photo
                  </button>
                  {(photoDraft || (!photoDraftRemoved && photoProduct.imageDataUrl)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoDraft(null);
                        setPhotoDraftRemoved(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPhotoProduct(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={photoSaving || (!photoDraft && !photoDraftRemoved)}
                  onClick={saveEditPhoto}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
                >
                  {photoSaving ? 'Saving...' : 'Save Photo'}
                </button>
              </div>
            </div>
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
    </div>
  );
}
