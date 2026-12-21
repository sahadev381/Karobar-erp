import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X, QrCode, Search, Layers, RotateCcw } from 'lucide-react';
import { CurrencyCode, Product, formatMoney } from '../types/erp';

type LabelLayout = 'a4_3' | 'a4_4' | 'thermal_50';

interface ProductQrModalProps {
  shopName: string;
  currency: CurrencyCode;
  products: Product[];
  initialSelectedIds?: string[];
  onClose: () => void;
}

const MAX_COPIES_PER_ITEM = 60;
const MAX_TOTAL_STICKERS = 180;

export function ProductQrModal({
  shopName,
  currency,
  products,
  initialSelectedIds,
  onClose,
}: ProductQrModalProps) {
  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<LabelLayout>(
    initialSelectedIds && initialSelectedIds.length === 1 ? 'thermal_50' : 'a4_3'
  );
  const [showShop, setShowShop] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showMrp, setShowMrp] = useState(true);
  const [showCode, setShowCode] = useState(true);

  const [copiesMap, setCopiesMap] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    const ids = initialSelectedIds && initialSelectedIds.length > 0
      ? initialSelectedIds
      : products.slice(0, 12).map((p) => p.id);
    for (const id of ids) {
      map[id] = 1;
    }
    return map;
  });

  const [qrUrls, setQrUrls] = useState<Record<string, string>>({});

  const selectedIds = useMemo(
    () => Object.keys(copiesMap).filter((id) => (copiesMap[id] ?? 0) > 0),
    [copiesMap]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q)
    );
  }, [products, search]);

  useEffect(() => {
    let cancelled = false;
    const generate = async () => {
      const next: Record<string, string> = {};
      for (const id of selectedIds) {
        const prod = products.find((p) => p.id === id);
        if (!prod) continue;
        if (qrUrls[id]) {
          next[id] = qrUrls[id];
          continue;
        }
        const payload = (prod.barcode?.trim() || prod.sku).slice(0, 80);
        try {
          next[id] = await QRCode.toDataURL(payload, {
            width: 220,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0f172a', light: '#ffffff' },
          });
        } catch {
          next[id] = '';
        }
      }
      if (!cancelled) {
        setQrUrls((prev) => ({ ...prev, ...next }));
      }
    };
    generate();
    return () => {
      cancelled = true;
    };
  }, [selectedIds, products]);

  const toggleProduct = (id: string) => {
    setCopiesMap((prev) => {
      const next = { ...prev };
      if ((next[id] ?? 0) > 0) {
        delete next[id];
      } else {
        next[id] = 1;
      }
      return next;
    });
  };

  const setCopies = (id: string, value: number) => {
    const safe = Math.max(0, Math.min(MAX_COPIES_PER_ITEM, Math.round(value) || 0));
    setCopiesMap((prev) => {
      const next = { ...prev };
      if (safe === 0) {
        delete next[id];
      } else {
        next[id] = safe;
      }
      return next;
    });
  };

  const matchStockQty = () => {
    setCopiesMap((prev) => {
      const ids = Object.keys(prev).filter((id) => (prev[id] ?? 0) > 0);
      const next: Record<string, number> = {};
      for (const id of ids) {
        const prod = products.find((p) => p.id === id);
        if (!prod) continue;
        next[id] = Math.max(1, Math.min(MAX_COPIES_PER_ITEM, Math.round(prod.stockQty) || 1));
      }
      return next;
    });
  };

  const resetCopies = () => {
    setCopiesMap((prev) => {
      const next: Record<string, number> = {};
      for (const id of Object.keys(prev)) {
        if ((prev[id] ?? 0) > 0) next[id] = 1;
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setCopiesMap((prev) => {
      const next = { ...prev };
      for (const p of filteredProducts) {
        if (!next[p.id]) next[p.id] = 1;
      }
      return next;
    });
  };

  const clearSelection = () => setCopiesMap({});

  const stickers = useMemo(() => {
    const out: { key: string; product: Product; code: string }[] = [];
    for (const id of selectedIds) {
      const prod = products.find((p) => p.id === id);
      if (!prod) continue;
      const qty = Math.min(MAX_COPIES_PER_ITEM, copiesMap[id] ?? 0);
      const code = prod.barcode?.trim() || prod.sku;
      for (let i = 0; i < qty; i++) {
        if (out.length >= MAX_TOTAL_STICKERS) break;
        out.push({ key: `${prod.id}_${i}`, product: prod, code });
      }
    }
    return out;
  }, [selectedIds, products, copiesMap]);

  const rawTotalCount = useMemo(
    () => selectedIds.reduce((sum, id) => sum + (copiesMap[id] ?? 0), 0),
    [selectedIds, copiesMap]
  );

  const gridClass =
    layout === 'a4_4'
      ? 'grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-2 print:gap-1.5'
      : layout === 'thermal_50'
      ? 'flex flex-col items-center gap-3 print:gap-0'
      : 'grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-2.5 print:gap-2';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-5 print:static print:bg-white print:p-0 print:block">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[92vh] shadow-2xl flex flex-col overflow-hidden print:border-0 print:shadow-none print:max-h-none print:max-w-none print:rounded-none">
        {/* Header */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#e6f4ec] text-[#107c41] flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Print Stock QR Labels</h2>
              <p className="text-[11px] text-slate-500">
                Scannable QR stickers encoding barcode / SKU — stick on stock for instant POS &amp; New Sale scan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden print:block print:overflow-visible">
          {/* Controls Sidebar */}
          <div className="no-print w-full md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col bg-slate-50/70 max-h-64 md:max-h-none">
            <div className="p-3 border-b border-slate-200 space-y-2.5">
              {/* Layout */}
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                  Label Layout
                </div>
                <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-0.5 rounded-md text-[11px]">
                  {(
                    [
                      ['a4_3', 'A4 3×8'],
                      ['a4_4', 'A4 4×10'],
                      ['thermal_50', 'Thermal'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setLayout(val)}
                      className={`py-1 rounded font-medium transition-colors ${
                        layout === val ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11.5px] text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showShop} onChange={(e) => setShowShop(e.target.checked)} className="accent-[#107c41]" />
                  <span>Shop Name</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} className="accent-[#107c41]" />
                  <span>Retail Price</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showMrp} onChange={(e) => setShowMrp(e.target.checked)} className="accent-[#107c41]" />
                  <span>MRP</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showCode} onChange={(e) => setShowCode(e.target.checked)} className="accent-[#107c41]" />
                  <span>SKU / Code</span>
                </label>
              </div>

              {/* Quick Copy Helpers */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={matchStockQty}
                  disabled={selectedIds.length === 0}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 hover:border-[#107c41] hover:text-[#107c41] rounded disabled:opacity-50"
                >
                  <Layers className="w-3 h-3" />
                  Match Stock
                </button>
                <button
                  type="button"
                  onClick={resetCopies}
                  disabled={selectedIds.length === 0}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 hover:bg-slate-100 rounded disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" />
                  1× each
                </button>
              </div>

              {/* Product filter */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pick products..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>{selectedIds.length} selected · {stickers.length} labels</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={selectAllFiltered} className="text-[#107c41] hover:underline font-medium">
                    All
                  </button>
                  <button type="button" onClick={clearSelection} className="text-slate-500 hover:text-red-600 hover:underline">
                    Clear
                  </button>
                </div>
              </div>
            </div>

            {/* Product Checklist */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70">
              {filteredProducts.map((p) => {
                const count = copiesMap[p.id] ?? 0;
                const checked = count > 0;
                return (
                  <div
                    key={p.id}
                    className={`px-3 py-2 flex items-center gap-2 text-xs transition-colors ${
                      checked ? 'bg-white' : 'bg-transparent hover:bg-white/60'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProduct(p.id)}
                      className="accent-[#107c41] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-800 truncate">{p.name}</div>
                      <div className="text-[10.5px] font-mono text-slate-500 truncate">
                        {p.barcode?.trim() || p.sku} · Qty {p.stockQty}
                      </div>
                    </div>
                    {checked && (
                      <input
                        type="number"
                        min={1}
                        max={MAX_COPIES_PER_ITEM}
                        value={count}
                        onChange={(e) => setCopies(p.id, Number(e.target.value))}
                        aria-label={`Copies for ${p.name}`}
                        className="w-12 px-1.5 py-1 text-center font-mono text-[11px] bg-slate-50 border border-slate-200 rounded focus:border-[#107c41] outline-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Preview & Print Area */}
          <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-5 print:bg-white print:p-0 print:overflow-visible">
            {rawTotalCount > MAX_TOTAL_STICKERS && (
              <div className="no-print mb-3 px-3 py-2 bg-amber-50 border border-amber-200 rounded text-[11.5px] text-amber-800">
                Showing first {MAX_TOTAL_STICKERS} stickers per print batch (requested {rawTotalCount}).
              </div>
            )}

            {stickers.length === 0 ? (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                <QrCode className="w-8 h-8 text-slate-300" />
                <p>Select at least one product on the left to generate QR stickers.</p>
              </div>
            ) : (
              <div className={`print-qr-sheet ${gridClass}`}>
                {stickers.map(({ key, product, code }) => {
                  const qrSrc = qrUrls[product.id];
                  const isThermal = layout === 'thermal_50';
                  const isCompact = layout === 'a4_4';
                  return (
                    <div
                      key={key}
                      className={`bg-white border border-slate-300 print:border-slate-400 rounded-sm flex flex-col items-center justify-between text-center break-inside-avoid ${
                        isThermal
                          ? 'w-[189px] min-h-[126px] p-2.5 print:break-after-page print:border-0 print:mx-auto'
                          : isCompact
                          ? 'p-2'
                          : 'p-2.5'
                      }`}
                    >
                      {showShop && (
                        <div
                          className={`w-full font-semibold uppercase tracking-wide text-slate-600 truncate ${
                            isCompact ? 'text-[8.5px]' : 'text-[9.5px]'
                          }`}
                        >
                          {shopName}
                        </div>
                      )}
                      <div
                        className={`w-full font-bold text-slate-900 leading-tight line-clamp-2 ${
                          isCompact ? 'text-[10px] mt-0.5' : 'text-[11px] mt-0.5'
                        }`}
                      >
                        {product.name}
                      </div>
                      <div className="my-1 flex items-center justify-center">
                        {qrSrc ? (
                          <img
                            src={qrSrc}
                            alt={`QR for ${code}`}
                            className={
                              isThermal
                                ? 'w-20 h-20 object-contain'
                                : isCompact
                                ? 'w-16 h-16 object-contain'
                                : 'w-20 h-20 object-contain'
                            }
                          />
                        ) : (
                          <div className="w-16 h-16 bg-slate-100 rounded animate-pulse" />
                        )}
                      </div>
                      <div className="w-full space-y-0.5">
                        {showCode && (
                          <div className="font-mono text-[9.5px] font-medium text-slate-700 truncate">
                            {code}
                          </div>
                        )}
                        {(showPrice || (showMrp && (product.mrpPrice ?? 0) > 0)) && (
                          <div className="flex items-center justify-center gap-1.5 flex-wrap font-mono tabular-nums">
                            {showPrice && (
                              <span className={isCompact ? 'text-[10px] font-bold text-slate-900' : 'text-[11px] font-bold text-slate-900'}>
                                {formatMoney(product.sellPrice, currency)}
                              </span>
                            )}
                            {showMrp && (product.mrpPrice ?? 0) > 0 && (
                              <span className="text-[9px] text-slate-500">
                                MRP {formatMoney(product.mrpPrice!, currency)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="no-print px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Tip: Stick labels cleanly onto items or shelf bins. Scan with any QR reader gun or POS search box.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
            >
              Close
            </button>
            <button
              type="button"
              disabled={stickers.length === 0}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              Print {stickers.length} Label{stickers.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
