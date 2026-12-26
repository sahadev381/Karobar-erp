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
  ArrowLeftRight,
  BookmarkPlus,
  Trash2,
} from 'lucide-react';
import { CurrencyCode, Product, formatMoney } from '../types/erp';
import { encodeCode128B } from '../lib/code128';
import { useLanguage } from '../context/LanguageContext';

type LabelLayout =
  | 'thermal_38x25'
  | 'thermal_40x25'
  | 'thermal_40x30'
  | 'thermal_50x25'
  | 'thermal_50x30'
  | 'thermal_60x40'
  | 'thermal_75x50'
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

const STORAGE_KEY = 'ledgersheet.thermalLabelPrefs.v1';

interface SavedCustomPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  paddingMm: number;
  rollCols: 1 | 2 | 3;
  rollGapMm: number;
}

interface StoredLabelPrefs {
  layout?: string;
  customWidthMm?: number;
  customHeightMm?: number;
  customPaddingMm?: number;
  rollCols?: 1 | 2 | 3;
  rollGapMm?: number;
  savedPresets?: SavedCustomPreset[];
}

function readStoredPrefs(): StoredLabelPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredLabelPrefs;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredPrefs(prefs: StoredLabelPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

const MIN_WIDTH_MM = 20;
const MAX_WIDTH_MM = 150;
const MIN_HEIGHT_MM = 12;
const MAX_HEIGHT_MM = 120;
const MIN_PADDING_MM = 0;
const MAX_PADDING_MM = 6;
const MAX_SAVED_PRESETS = 8;

const THERMAL_PRESETS: Record<
  Exclude<LabelLayout, 'thermal_custom' | 'a4_3' | 'a4_4'>,
  ThermalPreset
> = {
  thermal_38x25: { widthMm: 38, heightMm: 25, label: '38×25mm' },
  thermal_40x25: { widthMm: 40, heightMm: 25, label: '40×25mm' },
  thermal_40x30: { widthMm: 40, heightMm: 30, label: '40×30mm' },
  thermal_50x25: { widthMm: 50, heightMm: 25, label: '50×25mm' },
  thermal_50x30: { widthMm: 50, heightMm: 30, label: '50×30mm' },
  thermal_60x40: { widthMm: 60, heightMm: 40, label: '60×40mm' },
  thermal_75x50: { widthMm: 75, heightMm: 50, label: '75×50mm' },
};

const VALID_LAYOUTS: ReadonlySet<string> = new Set<LabelLayout>([
  'thermal_38x25',
  'thermal_40x25',
  'thermal_40x30',
  'thermal_50x25',
  'thermal_50x30',
  'thermal_60x40',
  'thermal_75x50',
  'thermal_custom',
  'a4_3',
  'a4_4',
]);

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
  const initialPrefs = useMemo(() => readStoredPrefs(), []);
  const [search, setSearch] = useState('');
  const [codeMode, setCodeMode] = useState<CodeMode>('both');
  const [layout, setLayout] = useState<LabelLayout>(() => {
    if (initialPrefs.layout && VALID_LAYOUTS.has(initialPrefs.layout)) {
      return initialPrefs.layout as LabelLayout;
    }
    return initialSelectedIds && initialSelectedIds.length === 1
      ? 'thermal_50x30'
      : 'thermal_40x25';
  });
  const [customWidthMm, setCustomWidthMm] = useState(() =>
    clampMm(initialPrefs.customWidthMm ?? 40, MIN_WIDTH_MM, MAX_WIDTH_MM, 40)
  );
  const [customHeightMm, setCustomHeightMm] = useState(() =>
    clampMm(initialPrefs.customHeightMm ?? 25, MIN_HEIGHT_MM, MAX_HEIGHT_MM, 25)
  );
  const [customWidthInput, setCustomWidthInput] = useState(() =>
    String(clampMm(initialPrefs.customWidthMm ?? 40, MIN_WIDTH_MM, MAX_WIDTH_MM, 40))
  );
  const [customHeightInput, setCustomHeightInput] = useState(() =>
    String(clampMm(initialPrefs.customHeightMm ?? 25, MIN_HEIGHT_MM, MAX_HEIGHT_MM, 25))
  );
  const [customPaddingMm, setCustomPaddingMm] = useState(() =>
    clampMm(initialPrefs.customPaddingMm ?? 1.5, MIN_PADDING_MM, MAX_PADDING_MM, 1.5)
  );
  const [rollCols, setRollCols] = useState<1 | 2 | 3>(() => {
    const c = initialPrefs.rollCols;
    return c === 2 || c === 3 ? c : 1;
  });
  const [rollGapMm, setRollGapMm] = useState(() =>
    clampMm(initialPrefs.rollGapMm ?? 2, 0, 10, 2)
  );
  const [savedPresets, setSavedPresets] = useState<SavedCustomPreset[]>(() =>
    Array.isArray(initialPrefs.savedPresets)
      ? initialPrefs.savedPresets.slice(0, MAX_SAVED_PRESETS)
      : []
  );
  const [presetNameInput, setPresetNameInput] = useState('');
  const [previewZoom, setPreviewZoom] = useState<1 | 1.25 | 1.5>(1.25);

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

  useEffect(() => {
    writeStoredPrefs({
      layout,
      customWidthMm,
      customHeightMm,
      customPaddingMm,
      rollCols,
      rollGapMm,
      savedPresets,
    });
  }, [layout, customWidthMm, customHeightMm, customPaddingMm, rollCols, rollGapMm, savedPresets]);

  const isA4 = layout === 'a4_3' || layout === 'a4_4';
  const isThermal = !isA4;

  const stickerWidthMm = isThermal
    ? layout === 'thermal_custom'
      ? clampMm(customWidthMm, MIN_WIDTH_MM, MAX_WIDTH_MM, 40)
      : THERMAL_PRESETS[layout].widthMm
    : layout === 'a4_4'
    ? 48
    : 63;

  const stickerHeightMm = isThermal
    ? layout === 'thermal_custom'
      ? clampMm(customHeightMm, MIN_HEIGHT_MM, MAX_HEIGHT_MM, 25)
      : THERMAL_PRESETS[layout].heightMm
    : layout === 'a4_4'
    ? 29
    : 36;

  const effectiveGapMm = clampMm(rollGapMm, 0, 10, 2);
  const effectivePaddingMm = isThermal
    ? layout === 'thermal_custom'
      ? clampMm(customPaddingMm, MIN_PADDING_MM, MAX_PADDING_MM, 1.5)
      : stickerHeightMm <= 26 || stickerWidthMm <= 40
      ? 1.2
      : 1.8
    : layout === 'a4_4'
    ? 2
    : 2.5;

  const rollWidthMm = isThermal
    ? rollCols > 1
      ? Math.round((stickerWidthMm * rollCols + effectiveGapMm * (rollCols - 1)) * 10) / 10
      : stickerWidthMm
    : 210;

  const applyCustomDimensions = (
    w: number,
    h: number,
    opts?: { paddingMm?: number; rollCols?: 1 | 2 | 3; rollGapMm?: number }
  ) => {
    const safeW = clampMm(w, MIN_WIDTH_MM, MAX_WIDTH_MM, 40);
    const safeH = clampMm(h, MIN_HEIGHT_MM, MAX_HEIGHT_MM, 25);
    setCustomWidthMm(safeW);
    setCustomHeightMm(safeH);
    setCustomWidthInput(String(safeW));
    setCustomHeightInput(String(safeH));
    if (opts?.paddingMm !== undefined) {
      setCustomPaddingMm(clampMm(opts.paddingMm, MIN_PADDING_MM, MAX_PADDING_MM, 1.5));
    }
    if (opts?.rollCols !== undefined) setRollCols(opts.rollCols);
    if (opts?.rollGapMm !== undefined) setRollGapMm(clampMm(opts.rollGapMm, 0, 10, 2));
    setLayout('thermal_custom');
  };

  const handleSwapCustom = () => {
    applyCustomDimensions(customHeightMm, customWidthMm);
  };

  const handleSaveCustomPreset = () => {
    const safeW = clampMm(customWidthMm, MIN_WIDTH_MM, MAX_WIDTH_MM, 40);
    const safeH = clampMm(customHeightMm, MIN_HEIGHT_MM, MAX_HEIGHT_MM, 25);
    const defaultName = `${safeW}×${safeH}mm${rollCols > 1 ? ` ×${rollCols}` : ''}`;
    const name = presetNameInput.trim().slice(0, 24) || defaultName;
    const preset: SavedCustomPreset = {
      id: `p_${Date.now()}`,
      name,
      widthMm: safeW,
      heightMm: safeH,
      paddingMm: clampMm(customPaddingMm, MIN_PADDING_MM, MAX_PADDING_MM, 1.5),
      rollCols,
      rollGapMm: effectiveGapMm,
    };
    setSavedPresets((prev) => {
      const deduped = prev.filter(
        (x) =>
          !(
            x.widthMm === preset.widthMm &&
            x.heightMm === preset.heightMm &&
            x.rollCols === preset.rollCols &&
            x.rollGapMm === preset.rollGapMm
          )
      );
      return [preset, ...deduped].slice(0, MAX_SAVED_PRESETS);
    });
    setPresetNameInput('');
  };

  const handleDeleteCustomPreset = (id: string) => {
    setSavedPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const parsedWidthVal = Number(customWidthInput);
  const parsedHeightVal = Number(customHeightInput);
  const widthOutOfRange =
    layout === 'thermal_custom' &&
    (customWidthInput.trim() === '' ||
      !Number.isFinite(parsedWidthVal) ||
      parsedWidthVal < MIN_WIDTH_MM ||
      parsedWidthVal > MAX_WIDTH_MM);
  const heightOutOfRange =
    layout === 'thermal_custom' &&
    (customHeightInput.trim() === '' ||
      !Number.isFinite(parsedHeightVal) ||
      parsedHeightVal < MIN_HEIGHT_MM ||
      parsedHeightVal > MAX_HEIGHT_MM);

  // Inject dynamic @page print dimensions for thermal barcode printers and screen-only preview zoom
  useEffect(() => {
    const styleId = 'thermal-label-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    if (isThermal) {
      styleEl.textContent = `@media screen {
        .thermal-preview-zoom { zoom: ${previewZoom}; }
      }
      @media print {
        @page { size: ${rollWidthMm}mm ${stickerHeightMm}mm; margin: 0; }
        body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
        .thermal-preview-zoom { zoom: 1 !important; transform: none !important; }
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
  }, [isThermal, rollWidthMm, stickerHeightMm, previewZoom]);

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

  // Chunk stickers into rows for multi-column thermal rolls (1-up, 2-up, 3-up)
  const thermalRows = useMemo(() => {
    if (!isThermal || rollCols === 1) return stickers.map((s) => [s]);
    const rows: (typeof stickers)[] = [];
    for (let i = 0; i < stickers.length; i += rollCols) {
      rows.push(stickers.slice(i, i + rollCols));
    }
    return rows;
  }, [stickers, isThermal, rollCols]);

  const rawTotalCount = useMemo(
    () => selectedIds.reduce((sum, id) => sum + (copiesMap[id] ?? 0), 0),
    [selectedIds, copiesMap]
  );

  const isCompactSticker = stickerHeightMm <= 26 || stickerWidthMm <= 42 || layout === 'a4_4';
  const isMicroSticker = stickerHeightMm <= 20 || stickerWidthMm <= 32;
  const barcodeHeightPx = useMemo(() => {
    const hRatio = codeMode === 'barcode' ? 0.36 : 0.28;
    const raw = Math.round(stickerHeightMm * 3.78 * hRatio);
    return Math.max(14, Math.min(54, raw));
  }, [codeMode, stickerHeightMm]);
  const qrSizePx = useMemo(() => {
    const factor = codeMode === 'qr' ? 0.5 : 0.42;
    const byHeight = Math.round(stickerHeightMm * 3.78 * factor);
    const byWidth = Math.round(stickerWidthMm * 3.78 * (codeMode === 'qr' ? 0.58 : 0.34));
    return Math.max(24, Math.min(92, Math.min(byHeight, byWidth)));
  }, [codeMode, stickerHeightMm, stickerWidthMm]);

  const renderStickerCard = (item: { key: string; product: Product; code: string }) => {
    const { product, code } = item;
    const qrSrc = qrUrls[product.id];
    const hasBatchOrExpiry = Boolean(product.batchNo || product.expiryDate);

    return (
      <div
        key={item.key}
        className="bg-white border border-slate-300 print:border-0 rounded-[2px] print:rounded-none flex flex-col items-center justify-between text-center overflow-hidden box-border shrink-0"
        style={
          isThermal
            ? {
                width: `${stickerWidthMm}mm`,
                height: `${stickerHeightMm}mm`,
                padding: `${effectivePaddingMm}mm`,
              }
            : {
                padding: `${effectivePaddingMm}mm`,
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
          <div className="w-full flex items-center justify-center gap-1 my-0.5 min-h-0 flex-1">
            <div className="shrink-0 flex items-center justify-center">
              {qrSrc ? (
                <img
                  src={qrSrc}
                  alt={`QR ${code}`}
                  style={{ width: `${qrSizePx}px`, height: `${qrSizePx}px` }}
                  className="object-contain"
                />
              ) : (
                <div
                  style={{ width: `${qrSizePx}px`, height: `${qrSizePx}px` }}
                  className="bg-slate-100 rounded animate-pulse"
                />
              )}
            </div>
            <div className="flex-1 min-w-0 flex flex-col items-center justify-center">
              <BarcodeSvg value={code} heightPx={barcodeHeightPx} showText={false} />
              {showCode && (
                <span
                  className={`font-mono font-medium text-slate-800 leading-tight truncate max-w-full mt-0.5 ${
                    isMicroSticker ? 'text-[6px]' : 'text-[7.5px]'
                  }`}
                >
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
                style={{ width: `${qrSizePx}px`, height: `${qrSizePx}px` }}
                className="object-contain"
              />
            ) : (
              <div
                style={{ width: `${qrSizePx}px`, height: `${qrSizePx}px` }}
                className="bg-slate-100 rounded animate-pulse"
              />
            )}
            {showCode && (
              <span
                className={`font-mono font-medium text-slate-800 leading-tight truncate max-w-full mt-0.5 ${
                  isMicroSticker ? 'text-[6.5px]' : 'text-[8px]'
                }`}
              >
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
                      ? `${stickerWidthMm}×${stickerHeightMm}mm${rollCols > 1 ? ` ×${rollCols}` : ''}`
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
                    onClick={() => {
                      if (isThermal && layout !== 'thermal_custom') {
                        const preset = THERMAL_PRESETS[layout];
                        applyCustomDimensions(preset.widthMm, preset.heightMm);
                      } else {
                        setLayout('thermal_custom');
                      }
                    }}
                    className={`py-1 px-1 rounded border font-medium inline-flex items-center justify-center gap-0.5 transition-colors ${
                      layout === 'thermal_custom'
                        ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <SlidersHorizontal className="w-2.5 h-2.5" />
                    {t('कस्टम', 'Custom')}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 mt-1 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setLayout('a4_3')}
                    className={`py-1 px-1.5 rounded border font-medium transition-colors ${
                      layout === 'a4_3'
                        ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {t('A4 पाना (3×8)', 'A4 Sheet (3×8)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout('a4_4')}
                    className={`py-1 px-1.5 rounded border font-medium transition-colors ${
                      layout === 'a4_4'
                        ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {t('A4 पाना (4×10)', 'A4 Sheet (4×10)')}
                  </button>
                </div>

                {/* Saved custom label presets */}
                {savedPresets.length > 0 && (
                  <div className="mt-1.5">
                    <div className="text-[10px] font-medium text-slate-500 mb-1">
                      {t('सेभ गरिएका साइजहरू', 'Saved Custom Sizes')}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {savedPresets.map((preset) => {
                        const isActive =
                          layout === 'thermal_custom' &&
                          customWidthMm === preset.widthMm &&
                          customHeightMm === preset.heightMm &&
                          rollCols === preset.rollCols &&
                          effectiveGapMm === preset.rollGapMm;
                        return (
                          <div
                            key={preset.id}
                            className={`inline-flex items-center rounded border text-[10px] overflow-hidden ${
                              isActive
                                ? 'bg-[#e8f4ed] border-[#107c41] text-[#0d6835]'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                applyCustomDimensions(preset.widthMm, preset.heightMm, {
                                  paddingMm: preset.paddingMm,
                                  rollCols: preset.rollCols,
                                  rollGapMm: preset.rollGapMm,
                                })
                              }
                              className="px-1.5 py-0.5 font-mono hover:bg-slate-50"
                              title={`${preset.widthMm}×${preset.heightMm}mm · ${preset.rollCols}-up`}
                            >
                              {preset.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomPreset(preset.id)}
                              className="px-1 py-0.5 text-slate-400 hover:text-red-600 hover:bg-red-50 border-l border-slate-200/80"
                              aria-label={t('हटाउनुहोस्', 'Delete preset')}
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Custom mm dimensions & thermal roll columns */}
                {isThermal && (
                  <div className="mt-2 p-2 bg-white border border-slate-200 rounded-md space-y-2">
                    {layout === 'thermal_custom' && (
                      <div className="space-y-2">
                        <div className="flex items-end gap-1.5 text-[11px]">
                          <label className="flex-1 min-w-0 block">
                            <span className="text-slate-500 block mb-0.5 text-[10px]">
                              {t('चौडाइ (mm)', 'Width (mm)')}
                            </span>
                            <input
                              type="number"
                              min={MIN_WIDTH_MM}
                              max={MAX_WIDTH_MM}
                              step={0.5}
                              value={customWidthInput}
                              onChange={(e) => {
                                setCustomWidthInput(e.target.value);
                                const v = Number(e.target.value);
                                if (
                                  e.target.value.trim() !== '' &&
                                  Number.isFinite(v) &&
                                  v >= MIN_WIDTH_MM &&
                                  v <= MAX_WIDTH_MM
                                ) {
                                  setCustomWidthMm(Math.round(v * 10) / 10);
                                }
                              }}
                              onBlur={() => {
                                const safe = clampMm(
                                  Number(customWidthInput),
                                  MIN_WIDTH_MM,
                                  MAX_WIDTH_MM,
                                  customWidthMm
                                );
                                setCustomWidthMm(safe);
                                setCustomWidthInput(String(safe));
                              }}
                              className={`w-full px-2 py-1 font-mono bg-slate-50 border rounded outline-none ${
                                widthOutOfRange
                                  ? 'border-amber-400 focus:border-amber-500'
                                  : 'border-slate-200 focus:border-[#107c41]'
                              }`}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={handleSwapCustom}
                            title={t('चौडाइ र उचाइ साट्नुहोस्', 'Swap width and height')}
                            className="mb-0.5 p-1.5 text-slate-500 hover:text-[#107c41] hover:bg-slate-100 border border-slate-200 rounded shrink-0"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                          </button>
                          <label className="flex-1 min-w-0 block">
                            <span className="text-slate-500 block mb-0.5 text-[10px]">
                              {t('उचाइ (mm)', 'Height (mm)')}
                            </span>
                            <input
                              type="number"
                              min={MIN_HEIGHT_MM}
                              max={MAX_HEIGHT_MM}
                              step={0.5}
                              value={customHeightInput}
                              onChange={(e) => {
                                setCustomHeightInput(e.target.value);
                                const v = Number(e.target.value);
                                if (
                                  e.target.value.trim() !== '' &&
                                  Number.isFinite(v) &&
                                  v >= MIN_HEIGHT_MM &&
                                  v <= MAX_HEIGHT_MM
                                ) {
                                  setCustomHeightMm(Math.round(v * 10) / 10);
                                }
                              }}
                              onBlur={() => {
                                const safe = clampMm(
                                  Number(customHeightInput),
                                  MIN_HEIGHT_MM,
                                  MAX_HEIGHT_MM,
                                  customHeightMm
                                );
                                setCustomHeightMm(safe);
                                setCustomHeightInput(String(safe));
                              }}
                              className={`w-full px-2 py-1 font-mono bg-slate-50 border rounded outline-none ${
                                heightOutOfRange
                                  ? 'border-amber-400 focus:border-amber-500'
                                  : 'border-slate-200 focus:border-[#107c41]'
                              }`}
                            />
                          </label>
                        </div>

                        {(widthOutOfRange || heightOutOfRange) && (
                          <div className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-1">
                            {t(
                              `दायरा: चौडाइ ${MIN_WIDTH_MM}–${MAX_WIDTH_MM}mm, उचाइ ${MIN_HEIGHT_MM}–${MAX_HEIGHT_MM}mm`,
                              `Range: Width ${MIN_WIDTH_MM}–${MAX_WIDTH_MM}mm, Height ${MIN_HEIGHT_MM}–${MAX_HEIGHT_MM}mm`
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                          <label className="inline-flex items-center gap-1.5 text-slate-600">
                            <span>{t('भित्री मार्जिन (mm)', 'Padding (mm)')}</span>
                            <input
                              type="number"
                              min={MIN_PADDING_MM}
                              max={MAX_PADDING_MM}
                              step={0.5}
                              value={customPaddingMm}
                              onChange={(e) =>
                                setCustomPaddingMm(
                                  clampMm(
                                    Number(e.target.value),
                                    MIN_PADDING_MM,
                                    MAX_PADDING_MM,
                                    1.5
                                  )
                                )
                              }
                              className="w-12 px-1 py-0.5 font-mono text-center bg-slate-50 border border-slate-200 rounded outline-none focus:border-[#107c41]"
                            />
                          </label>
                          <span className="font-mono text-[10px] text-slate-400">
                            {rollWidthMm}×{stickerHeightMm}mm
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            maxLength={24}
                            value={presetNameInput}
                            onChange={(e) => setPresetNameInput(e.target.value)}
                            placeholder={t(
                              `नाम (उदा. ${customWidthMm}×${customHeightMm}mm)`,
                              `Preset name (e.g. ${customWidthMm}×${customHeightMm}mm)`
                            )}
                            className="flex-1 min-w-0 px-2 py-1 text-[10.5px] bg-slate-50 border border-slate-200 rounded focus:border-[#107c41] outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleSaveCustomPreset}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium bg-[#e8f4ed] border border-[#107c41]/40 text-[#0d6835] hover:bg-[#d8eee1] rounded shrink-0"
                            title={t('कस्टम साइज सेभ गर्नुहोस्', 'Save custom label size')}
                          >
                            <BookmarkPlus className="w-3 h-3" />
                            {t('सेभ', 'Save')}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 font-medium">
                        {t('रोल लेआउट', 'Roll Columns')}
                      </span>
                      <div className="inline-flex bg-slate-100 p-0.5 rounded">
                        {([1, 2, 3] as const).map((cols) => (
                          <button
                            key={cols}
                            type="button"
                            onClick={() => setRollCols(cols)}
                            className={`px-2 py-0.5 rounded font-medium ${
                              rollCols === cols
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-500'
                            }`}
                          >
                            {cols}-up
                          </button>
                        ))}
                      </div>
                      {rollCols > 1 && (
                        <label className="w-full flex items-center justify-between text-[10.5px] text-slate-500 pt-1 border-t border-slate-100">
                          <span>{t('स्टिकर बीचको ग्याप (mm)', 'Gap between labels (mm)')}</span>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            step={0.5}
                            value={rollGapMm}
                            onChange={(e) =>
                              setRollGapMm(clampMm(Number(e.target.value), 0, 10, 2))
                            }
                            className="w-12 px-1 py-0.5 font-mono text-center bg-slate-50 border border-slate-200 rounded outline-none focus:border-[#107c41]"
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
            {isThermal && stickers.length > 0 && (
              <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="font-mono">
                  {t(
                    `लेबल: ${stickerWidthMm}×${stickerHeightMm}mm · रोल चौडाइ: ${rollWidthMm}mm (${rollCols}-up) · ${thermalRows.length} पङ्क्ति`,
                    `Label: ${stickerWidthMm}×${stickerHeightMm}mm · Roll width: ${rollWidthMm}mm (${rollCols}-up) · ${thermalRows.length} row${thermalRows.length === 1 ? '' : 's'}`
                  )}
                </span>
                <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded p-0.5">
                  <span className="px-1.5 text-[10px] text-slate-400">
                    {t('जूम', 'Zoom')}
                  </span>
                  {([1, 1.25, 1.5] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setPreviewZoom(z)}
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                        previewZoom === z
                          ? 'bg-[#e8f4ed] text-[#0d6835] font-semibold'
                          : 'text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      {Math.round(z * 100)}%
                    </button>
                  ))}
                </div>
              </div>
            )}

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
              <div className="thermal-preview-zoom flex flex-col items-center gap-3 print:gap-0 print:block">
                {thermalRows.map((rowItems, rowIdx) => (
                  <div
                    key={rowIdx}
                    className={`flex items-start justify-start print:m-0 ${
                      rowIdx < thermalRows.length - 1 ? 'print:break-after-page' : ''
                    }`}
                    style={{
                      gap: rollCols > 1 ? `${effectiveGapMm}mm` : 0,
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
