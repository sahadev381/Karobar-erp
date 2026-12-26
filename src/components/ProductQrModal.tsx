import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Printer,
  X,
  QrCode,
  ScanBarcode,
  Search,
  Layers,
  RotateCcw,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import { CurrencyCode, Product, formatMoney } from '../types/erp';
import { encodeCode128B } from '../lib/code128';
import { useLanguage } from '../context/LanguageContext';

type LabelLayout =
  | 'thermal_38x25'
  | 'thermal_40x30'
  | 'thermal_50x25'
  | 'thermal_50x30'
  | 'thermal_60x40'
  | 'thermal_custom'
  | 'a4_3'
  | 'a4_4';

type CodeMode = 'both' | 'barcode' | 'qr';

interface ProductQrModalProps {
  shopName: string;
  currency: CurrencyCode;
  products: Product[];
  initialSelectedIds?: string[];
  onClose: () => void;
}

const MAX_COPIES_PER_ITEM = 60;
const MAX_TOTAL_STICKERS = 200;

interface ThermalPreset {
  widthMm: number;
  heightMm: number;
  label: string;
}

const THERMAL_PRESETS: Record<
  Exclude<LabelLayout, 'thermal_custom' | 'a4_3' | 'a4_4'>,
  ThermalPreset
> = {
  thermal_38x25: { widthMm: 38, heightMm: 25, label: '38×25mm' },
  thermal_40x30: { widthMm: 40, heightMm: 30, label: '40×30mm' },
  thermal_50x25: { widthMm: 50, heightMm: 25, label: '50×25mm' },
  thermal_50x30: { widthMm: 50, heightMm: 30, label: '50×30mm' },
  thermal_60x40: { widthMm: 60, heightMm: 40, label: '60×40mm' },
};

function BarcodeSvg({
  value,
  heightPx,
  showText,
}: {
  value: string;
  heightPx: number;
  showText?: boolean;
}) {
  const encoded = useMemo(() => encodeCode128B(value, 6), [value]);
  return (
    <div className="w-full flex flex-col items-center">
      <svg
        viewBox={`0 0 ${encoded.totalWidth} 40`}
        preserveAspectRatio="none"
        className="w-full block"
        style={{ height: `${heightPx}px`, maxWidth: '100%' }}
        shapeRendering="crispEdges"
        role="img"
        aria-label={`Barcode ${encoded.encodedText}`}
      >
        <rect x="0" y="0" width={encoded.totalWidth} height="40" fill="#ffffff" />
        {encoded.rects.map((r, i) => (
          <rect key={i} x={r.x} y="0" width={r.width} height="40" fill="#0f172a" />
        ))}
      </svg>
      {showText && (
        <span className="font-mono text-[8.5px] leading-tight text-slate-800 tracking-wider mt-0.5 truncate max-w-full">
          {encoded.encodedText}
        </span>
      )}
    </div>
  );
}

function clampMm(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val * 10) / 10));
}

export function ProductQrModal({
  shopName,
  currency,
  products,
  initialSelectedIds,
  onClose,
}: ProductQrModalProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [codeMode, setCodeMode] = useState<CodeMode>('both');
  const [layout, setLayout] = useState<LabelLayout>(
    initialSelectedIds && initialSelectedIds.length === 1 ? 'thermal_50x30' : 'thermal_50x25'
  );
  const [customWidthMm, setCustomWidthMm] = useState(50);
  const [customHeightMm, setCustomHeightMm] = useState(30);
  const [rollCols, setRollCols] = useState<1 | 2>(1);
  const [rollGapMm, setRollGapMm] = useState(2);

  const [showShop, setShowShop] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showMrp, setShowMrp] = useState(true);
  const [showCode, setShowCode] = useState(true);
  const [showBatchExpiry, setShowBatchExpiry] = useState(false);

  const [copiesMap, setCopiesMap] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    const ids =
      initialSelectedIds && initialSelectedIds.length > 0
        ? initialSelectedIds
        : products.slice(0, 12).map((p) => p.id);
    for (const id of ids) {
      map[id] = 1;
    }
    return map;
  });

  const [qrUrls, setQrUrls] = useState<Record<string, string>>({});

  const isA4 = layout === 'a4_3' || layout === 'a4_4';
  const isThermal = !isA4;

  const stickerWidthMm = isThermal
    ? layout === 'thermal_custom'
      ? clampMm(customWidthMm, 25, 120, 50)
      : THERMAL_PRESETS[layout].widthMm
    : layout === 'a4_4'
    ? 48
    : 63;

  const stickerHeightMm = isThermal
    ? layout === 'thermal_custom'
      ? clampMm(customHeightMm, 18, 100, 30)
      : THERMAL_PRESETS[layout].heightMm
    : layout === 'a4_4'
    ? 29
    : 36;

  const rollWidthMm = isThermal
    ? rollCols === 2
      ? stickerWidthMm * 2 + clampMm(rollGapMm, 0, 10, 2)
      : stickerWidthMm
    : 210;

  // Inject dynamic @page print dimensions for thermal barcode printers
  useEffect(() => {
    const styleId = 'thermal-label-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    if (isThermal) {
      styleEl.textContent = `@media print {
        @page { size: ${rollWidthMm}mm ${stickerHeightMm}mm; margin: 0; }
        body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
      }`;
    } else {
      styleEl.textContent = `@media print {
        @page { size: A4 portrait; margin: 6mm; }
        body { margin: 0 !important; background: #fff !important; }
      }`;
    }
    return () => {
      styleEl?.remove();
    };
  }, [isThermal, rollWidthMm, stickerHeightMm]);

  const selectedIds = useMemo(
    () => Object.keys(copiesMap).filter((id) => (copiesMap[id] ?? 0) > 0),
    [copiesMap]
  );

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stockQty <= p.reorderLevel),
    [products]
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
    if (codeMode === 'barcode') return;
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
            width: 240,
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
  }, [selectedIds, products, codeMode]);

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

  const selectLowStockOnly = () => {
    const next: Record<string, number> = {};
    for (const p of lowStockProducts) {
      next[p.id] = 1;
    }
    setCopiesMap(next);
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

  // Chunk stickers into rows for 2-column thermal rolls
  const thermalRows = useMemo(() => {
    if (!isThermal || rollCols === 1) return stickers.map((s) => [s]);
    const rows: (typeof stickers)[] = [];
    for (let i = 0; i < stickers.length; i += 2) {
      rows.push(stickers.slice(i, i + 2));
    }
    return rows;
  }, [stickers, isThermal, rollCols]);

  const rawTotalCount = useMemo(
    () => selectedIds.reduce((sum, id) => sum + (copiesMap[id] ?? 0), 0),
    [selectedIds, copiesMap]
  );

  // Convert mm to comfortable preview px (approx 4px/mm for crisp preview)
  const previewScale = isThermal ? (stickerWidthMm <= 42 ? 4.4 : 3.9) : 3.78;
  const isCompactSticker = stickerHeightMm <= 26 || stickerWidthMm <= 40 || layout === 'a4_4';
  const barcodeHeightPx =
    codeMode === 'barcode'
      ? isCompactSticker
        ? 26
        : 38
      : isCompactSticker
      ? 20
      : 28;

  const renderStickerCard = (item: { key: string; product: Product; code: string }) => {
    const { product, code } = item;
    const qrSrc = qrUrls[product.id];
    const hasBatchOrExpiry = Boolean(product.batchNo || product.expiryDate);

    return (
      <div
        key={item.key}
        className="bg-white border border-slate-300 print:border-0 rounded-[2px] print:rounded-none flex flex-col items-center justify-between text-center overflow-hidden box-border"
        style={
          isThermal
            ? {
                width: `${stickerWidthMm}mm`,
                height: `${stickerHeightMm}mm`,
                padding: isCompactSticker ? '1.2mm 1.5mm' : '1.8mm 2mm',
                minWidth: `${stickerWidthMm * (previewScale / 3.78)}mm`,
              }
            : {
                padding: isCompactSticker ? '2mm' : '2.5mm',
              }
        }
      >
        {/* Top line: shop + product */}
        <div className="w-full min-w-0">
          {showShop && (
            <div
              className={`w-full font-semibold uppercase tracking-wide text-slate-600 truncate leading-tight ${
                isCompactSticker ? 'text-[7px]' : 'text-[8.5px]'
              }`}
            >
              {shopName}
            </div>
          )}
          <div
            className={`w-full font-bold text-slate-900 leading-tight truncate ${
              isCompactSticker ? 'text-[8.5px]' : 'text-[10px]'
            }`}
          >
            {product.name}
          </div>
        </div>

        {/* Center codes */}
        {codeMode === 'both' ? (
          <div className="w-full flex items-center justify-center gap-1.5 my-0.5 min-h-0 flex-1">
            <div className="shrink-0 flex items-center justify-center">
              {qrSrc ? (
                <img
                  src={qrSrc}
                  alt={`QR ${code}`}
                  className={
                    isCompactSticker ? 'w-10 h-10 object-contain' : 'w-12 h-12 object-contain'
                  }
                />
              ) : (
                <div className="w-10 h-10 bg-slate-100 rounded animate-pulse" />
              )}
            </div>
            <div className="flex-1 min-w-0 flex flex-col items-center justify-center">
              <BarcodeSvg value={code} heightPx={barcodeHeightPx} showText={false} />
              {showCode && (
                <span className="font-mono text-[7.5px] font-medium text-slate-800 leading-tight truncate max-w-full mt-0.5">
                  {code}
                </span>
              )}
            </div>
          </div>
        ) : codeMode === 'barcode' ? (
          <div className="w-full flex flex-col items-center justify-center my-0.5 flex-1 min-h-0 px-0.5">
            <BarcodeSvg value={code} heightPx={barcodeHeightPx} showText={showCode} />
          </div>
        ) : (
          <div className="w-full flex flex-col items-center justify-center my-0.5 flex-1 min-h-0">
            {qrSrc ? (
              <img
                src={qrSrc}
                alt={`QR ${code}`}
                className={
                  isCompactSticker ? 'w-12 h-12 object-contain' : 'w-16 h-16 object-contain'
                }
              />
            ) : (
              <div className="w-12 h-12 bg-slate-100 rounded animate-pulse" />
            )}
            {showCode && (
              <span className="font-mono text-[8px] font-medium text-slate-800 leading-tight truncate max-w-full mt-0.5">
                {code}
              </span>
            )}
          </div>
        )}

        {/* Bottom price / MRP / batch strip */}
        <div className="w-full flex flex-col items-center leading-tight">
          {(showPrice || (showMrp && (product.mrpPrice ?? 0) > 0)) && (
            <div className="flex items-center justify-center gap-1.5 flex-wrap font-mono tabular-nums">
              {showPrice && (
                <span
                  className={`font-bold text-slate-900 ${
                    isCompactSticker ? 'text-[9px]' : 'text-[10.5px]'
                  }`}
                >
                  {formatMoney(product.sellPrice, currency)}
                </span>
              )}
              {showMrp && (product.mrpPrice ?? 0) > 0 && (
                <span className="text-[7.5px] text-slate-500 line-through">
                  MRP {formatMoney(product.mrpPrice!, currency)}
                </span>
              )}
            </div>
          )}
          {showBatchExpiry && hasBatchOrExpiry && (
            <div className="font-mono text-[6.5px] text-slate-600 truncate max-w-full">
              {product.batchNo ? `B:${product.batchNo}` : ''}
              {product.batchNo && product.expiryDate ? ' · ' : ''}
              {product.expiryDate ? `EXP:${product.expiryDate}` : ''}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-2 sm:p-5 print:static print:bg-white print:p-0 print:block">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-6xl max-h-[94vh] shadow-2xl flex flex-col overflow-hidden print:border-0 print:shadow-none print:max-h-none print:max-w-none print:rounded-none">
        {/* Header */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#e6f4ec] text-[#107c41] flex items-center justify-center shrink-0">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 truncate">
                {t('थर्मल बारकोड र QR स्टिकर प्रिन्ट', 'Batch Barcode & QR Sticker Sheet')}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {t(
                  'Code 128 बारकोड र QR स्टिकर — थर्मल प्रिन्टर साइज मिलाएर ब्याचमा प्रिन्ट गर्नुहोस्।',
                  'Crisp vector Code 128 barcodes & QR codes sized for thermal roll printers and A4 label sheets.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded shrink-0"
            aria-label={t('बन्द गर्नुहोस्', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden print:block print:overflow-visible">
          {/* Controls Sidebar */}
          <div className="no-print w-full md:w-80 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col bg-slate-50/70 max-h-72 md:max-h-none overflow-hidden">
            <div className="p-3 border-b border-slate-200 space-y-2.5 overflow-y-auto max-h-[58%]">
              {/* Code Mode */}
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  {t('स्टिकर प्रकार', 'Code Format')}
                </div>
                <div className="grid grid-cols-3 gap-1 bg-slate-200/70 p-0.5 rounded-md text-[11px]">
                  {(
                    [
                      ['both', t('QR + बारकोड', 'Both')],
                      ['barcode', t('बारकोड मात्र', 'Barcode')],
                      ['qr', t('QR मात्र', 'QR Only')],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCodeMode(val)}
                      className={`py-1 rounded font-medium transition-colors ${
                        codeMode === val
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Label Size Presets */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                    {t('लेबल साइज (mm)', 'Label Size (mm)')}
                  </span>
                  <span className="font-mono text-[10px] text-[#107c41] font-semibold">
                    {isThermal
                      ? `${stickerWidthMm}×${stickerHeightMm}mm${rollCols === 2 ? ' ×2' : ''}`
                      : layout === 'a4_4'
                      ? 'A4 4×10'
                      : 'A4 3×8'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10.5px]">
                  {(
                    Object.entries(THERMAL_PRESETS) as [
                      keyof typeof THERMAL_PRESETS,
                      ThermalPreset,
                    ][]
                  ).map(([key, preset]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLayout(key)}
                      className={`py-1 px-1 rounded border font-mono font-medium transition-colors ${
                        layout === key
                          ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {preset.label.replace('mm', '')}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setLayout('thermal_custom')}
                    className={`py-1 px-1 rounded border font-medium inline-flex items-center justify-center gap-0.5 transition-colors ${
                      layout === 'thermal_custom'
                        ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <SlidersHorizontal className="w-2.5 h-2.5" />
                    {t('कस्टम', 'Custom')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout('a4_3')}
                    className={`py-1 px-1 rounded border font-medium transition-colors ${
                      layout === 'a4_3'
                        ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    A4 3×8
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout('a4_4')}
                    className={`py-1 px-1 rounded border font-medium transition-colors ${
                      layout === 'a4_4'
                        ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    A4 4×10
                  </button>
                </div>

                {/* Custom mm dimensions & thermal roll columns */}
                {isThermal && (
                  <div className="mt-2 p-2 bg-white border border-slate-200 rounded-md space-y-2">
                    {layout === 'thermal_custom' && (
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <label className="block">
                          <span className="text-slate-500 block mb-0.5">
                            {t('चौडाइ (mm)', 'Width (mm)')}
                          </span>
                          <input
                            type="number"
                            min={25}
                            max={120}
                            value={customWidthMm}
                            onChange={(e) => setCustomWidthMm(Number(e.target.value))}
                            className="w-full px-2 py-1 font-mono bg-slate-50 border border-slate-200 rounded focus:border-[#107c41] outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500 block mb-0.5">
                            {t('उचाइ (mm)', 'Height (mm)')}
                          </span>
                          <input
                            type="number"
                            min={18}
                            max={100}
                            value={customHeightMm}
                            onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                            className="w-full px-2 py-1 font-mono bg-slate-50 border border-slate-200 rounded focus:border-[#107c41] outline-none"
                          />
                        </label>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 font-medium">
                        {t('रोल लेआउट', 'Roll Columns')}
                      </span>
                      <div className="inline-flex bg-slate-100 p-0.5 rounded">
                        <button
                          type="button"
                          onClick={() => setRollCols(1)}
                          className={`px-2 py-0.5 rounded font-medium ${
                            rollCols === 1 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                          }`}
                        >
                          1-up
                        </button>
                        <button
                          type="button"
                          onClick={() => setRollCols(2)}
                          className={`px-2 py-0.5 rounded font-medium ${
                            rollCols === 2 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                          }`}
                        >
                          2-up
                        </button>
                      </div>
                      {rollCols === 2 && (
                        <label className="inline-flex items-center gap-1 text-[10.5px] text-slate-500">
                          <span>{t('ग्याप', 'Gap')}</span>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            step={0.5}
                            value={rollGapMm}
                            onChange={(e) => setRollGapMm(Number(e.target.value))}
                            className="w-11 px-1 py-0.5 font-mono text-center bg-slate-50 border border-slate-200 rounded outline-none"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Field Toggles */}
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showShop}
                    onChange={(e) => setShowShop(e.target.checked)}
                    className="accent-[#107c41]"
                  />
                  <span>{t('पसलको नाम', 'Shop Name')}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPrice}
                    onChange={(e) => setShowPrice(e.target.checked)}
                    className="accent-[#107c41]"
                  />
                  <span>{t('खुद्रा मूल्य', 'Retail Price')}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMrp}
                    onChange={(e) => setShowMrp(e.target.checked)}
                    className="accent-[#107c41]"
                  />
                  <span>MRP</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCode}
                    onChange={(e) => setShowCode(e.target.checked)}
                    className="accent-[#107c41]"
                  />
                  <span>{t('SKU / कोड', 'SKU / Code')}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer col-span-2">
                  <input
                    type="checkbox"
                    checked={showBatchExpiry}
                    onChange={(e) => setShowBatchExpiry(e.target.checked)}
                    className="accent-[#107c41]"
                  />
                  <span>{t('ब्याच # / म्याद मिति', 'Batch # / Expiry Date')}</span>
                </label>
              </div>

              {/* Quick Copy Helpers */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={matchStockQty}
                  disabled={selectedIds.length === 0}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 hover:border-[#107c41] hover:text-[#107c41] rounded disabled:opacity-50"
                >
                  <Layers className="w-3 h-3" />
                  {t('स्टक अनुसार', 'Match Stock')}
                </button>
                <button
                  type="button"
                  onClick={resetCopies}
                  disabled={selectedIds.length === 0}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 hover:bg-slate-100 rounded disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('१× प्रत्येक', '1× each')}
                </button>
                {lowStockProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={selectLowStockOnly}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded"
                  >
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                    {t(
                      `कम स्टक मात्र छान्नुहोस् (${lowStockProducts.length})`,
                      `Select Low Stock (${lowStockProducts.length})`
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Product Search & Checklist */}
            <div className="p-2.5 border-b border-slate-200 space-y-1.5 bg-white">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('सामान वा SKU खोज्नुहोस्...', 'Pick products...')}
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  {t(
                    `${selectedIds.length} छानिएको · ${stickers.length} स्टिकर`,
                    `${selectedIds.length} selected · ${stickers.length} labels`
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllFiltered}
                    className="text-[#107c41] hover:underline font-medium"
                  >
                    {t('सबै', 'All')}
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="text-slate-500 hover:text-red-600 hover:underline"
                  >
                    {t('हटाउनुहोस्', 'Clear')}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70">
              {filteredProducts.map((p) => {
                const count = copiesMap[p.id] ?? 0;
                const checked = count > 0;
                const isOut = p.stockQty <= 0;
                const isLow = !isOut && p.stockQty <= p.reorderLevel;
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
                      <div className="font-medium text-slate-800 truncate flex items-center gap-1.5">
                        {(isOut || isLow) && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 motion-safe:animate-pulse ${
                              isOut ? 'bg-red-500' : 'bg-amber-500'
                            }`}
                          />
                        )}
                        <span className="truncate">{p.name}</span>
                      </div>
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
          <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6 print:bg-white print:p-0 print:overflow-visible">
            {rawTotalCount > MAX_TOTAL_STICKERS && (
              <div className="no-print mb-3 px-3 py-2 bg-amber-50 border border-amber-200 rounded text-[11.5px] text-amber-800">
                {t(
                  `एक पटकमा पहिलो ${MAX_TOTAL_STICKERS} स्टिकर मात्र देखाइँदैछ (माग: ${rawTotalCount})।`,
                  `Showing first ${MAX_TOTAL_STICKERS} stickers per print batch (requested ${rawTotalCount}).`
                )}
              </div>
            )}

            {stickers.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                <QrCode className="w-9 h-9 text-slate-300" />
                <p>
                  {t(
                    'बारकोड / QR स्टिकर तयार गर्न बायाँतिरबाट सामान छान्नुहोस्।',
                    'Select at least one product on the left to generate barcode & QR stickers.'
                  )}
                </p>
              </div>
            ) : isThermal ? (
              <div className="flex flex-col items-center gap-3 print:gap-0 print:block">
                {thermalRows.map((rowItems, rowIdx) => (
                  <div
                    key={rowIdx}
                    className="flex items-start justify-center print:justify-start print:break-after-page print:m-0"
                    style={{
                      gap: rollCols === 2 ? `${clampMm(rollGapMm, 0, 10, 2)}mm` : 0,
                      width: `${rollWidthMm}mm`,
                      height: `${stickerHeightMm}mm`,
                    }}
                  >
                    {rowItems.map((item) => renderStickerCard(item))}
                  </div>
                ))}
              </div>
            ) : (
              <div
                className={
                  layout === 'a4_4'
                    ? 'grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-2 print:gap-1.5'
                    : 'grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-2.5 print:gap-2'
                }
              >
                {stickers.map((item) => renderStickerCard(item))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="no-print px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            {isThermal
              ? t(
                  `थर्मल प्रिन्ट सेटिङ: पेज साइज ${rollWidthMm}×${stickerHeightMm}mm, Margin: None, Scale: 100% राख्नुहोस्।`,
                  `Thermal printer tip: set paper size ${rollWidthMm}×${stickerHeightMm}mm, Margins: None, Scale: 100%.`
                )
              : t(
                  'A4 स्टिकर पानाको लागि Scale: 100% र Margins: Default राख्नुहोस्।',
                  'For A4 sticker sheets, keep Scale at 100% and disable browser headers/footers.'
                )}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
            >
              {t('बन्द गर्नुहोस्', 'Close')}
            </button>
            <button
              type="button"
              disabled={stickers.length === 0}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              {t(
                `${stickers.length} लेबल प्रिन्ट गर्नुहोस्`,
                `Print ${stickers.length} Label${stickers.length === 1 ? '' : 's'}`
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
