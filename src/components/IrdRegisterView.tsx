import { useEffect, useMemo, useState } from 'react';
import { Download, Printer, FileSpreadsheet, FileText } from 'lucide-react';
import {
  BillTemplate,
  CurrencyCode,
  Customer,
  Purchase,
  PurchaseReturn,
  Sale,
  SalesReturn,
  Supplier,
  formatMoney,
} from '../types/erp';
import { formatBsShort } from '../lib/nepaliDate';
import { exportSheetFile } from '../lib/excelIO';
import { useLanguage } from '../context/LanguageContext';

export type InputVatMode = 'none' | 'inclusive' | 'exclusive';
export type BikriVatFilter = 'all' | 'taxable' | 'exempt';

export interface BikriRow {
  invoiceNo: string;
  dateAd: string;
  dateBs: string;
  buyerName: string;
  buyerPan: string;
  totalSales: number;
  exemptSales: number;
  taxableSales: number;
  vatRatePct: number;
  vatAmount: number;
}

export interface KharidRow {
  poNo: string;
  dateAd: string;
  dateBs: string;
  supplierName: string;
  supplierPan: string;
  totalPurchase: number;
  exemptPurchase: number;
  taxablePurchase: number;
  vatRatePct: number;
  inputVat: number;
  paymentStatus: string;
}

export function extractPanFromNotes(notes?: string): string {
  if (!notes) return '';
  const m = notes.match(/(?:PAN|VAT|पान)[:\s#\-]*([0-9]{9})/i);
  if (m) return m[1];
  const bare = notes.match(/\b([0-9]{9})\b/);
  return bare ? bare[1] : '';
}

export function buildPartyPanMap(parties: { name: string; notes?: string }[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of parties) {
    const pan = extractPanFromNotes(p.notes);
    if (pan) map.set(p.name.trim().toLowerCase(), pan);
  }
  return map;
}

export function computeBikriData(
  sales: Sale[],
  salesReturns: SalesReturn[],
  customerPanMap: Map<string, string>,
  vatFilter: BikriVatFilter = 'all',
  searchQuery = ''
) {
  const byInv = new Map<string, BikriRow>();
  for (const s of sales) {
    if (s.status === 'Voided') continue;
    const existing = byInv.get(s.invoiceNo);
    const lineTotal = s.totalAmount;
    const lineVat = s.taxAmount;
    const lineBase = Math.max(0, lineTotal - lineVat);
    const lineTaxable = lineVat > 0 ? lineBase : 0;
    const lineExempt = lineVat > 0 ? 0 : lineBase;

    if (existing) {
      existing.totalSales += lineTotal;
      existing.taxableSales += lineTaxable;
      existing.exemptSales += lineExempt;
      existing.vatAmount += lineVat;
      existing.vatRatePct =
        existing.taxableSales > 0 ? (existing.vatAmount / existing.taxableSales) * 100 : 0;
    } else {
      byInv.set(s.invoiceNo, {
        invoiceNo: s.invoiceNo,
        dateAd: s.date,
        dateBs: formatBsShort(s.date).replace(' BS', ''),
        buyerName: s.customerName,
        buyerPan: customerPanMap.get(s.customerName.trim().toLowerCase()) || '',
        totalSales: lineTotal,
        exemptSales: lineExempt,
        taxableSales: lineTaxable,
        vatRatePct: lineTaxable > 0 ? (lineVat / lineTaxable) * 100 : 0,
        vatAmount: lineVat,
      });
    }
  }

  const q = searchQuery.trim().toLowerCase();
  let rows = Array.from(byInv.values()).sort(
    (a, b) => a.dateAd.localeCompare(b.dateAd) || a.invoiceNo.localeCompare(b.invoiceNo)
  );
  if (vatFilter === 'taxable') rows = rows.filter((r) => r.vatAmount > 0);
  if (vatFilter === 'exempt') rows = rows.filter((r) => r.vatAmount === 0);
  if (q) {
    rows = rows.filter(
      (r) =>
        r.invoiceNo.toLowerCase().includes(q) ||
        r.buyerName.toLowerCase().includes(q) ||
        r.buyerPan.includes(q)
    );
  }

  const filteredReturns = salesReturns.filter((ret) => {
    if (vatFilter === 'taxable' && ret.taxAmount <= 0) return false;
    if (vatFilter === 'exempt' && ret.taxAmount > 0) return false;
    if (!q) return true;
    const pan = customerPanMap.get(ret.customerName.trim().toLowerCase()) || '';
    return (
      ret.creditNoteNo.toLowerCase().includes(q) ||
      ret.invoiceNo.toLowerCase().includes(q) ||
      ret.customerName.toLowerCase().includes(q) ||
      pan.includes(q)
    );
  });

  const grossTotal = rows.reduce((a, r) => a + r.totalSales, 0);
  const grossExempt = rows.reduce((a, r) => a + r.exemptSales, 0);
  const grossTaxable = rows.reduce((a, r) => a + r.taxableSales, 0);
  const grossVat = rows.reduce((a, r) => a + r.vatAmount, 0);

  const retTotal = filteredReturns.reduce((a, r) => a + r.totalRefund, 0);
  const retTaxable = filteredReturns.reduce((a, r) => a + (r.taxAmount > 0 ? r.subtotal : 0), 0);
  const retExempt = filteredReturns.reduce((a, r) => a + (r.taxAmount > 0 ? 0 : r.subtotal), 0);
  const retVat = filteredReturns.reduce((a, r) => a + r.taxAmount, 0);

  return {
    rows,
    filteredReturns,
    totals: {
      grossTotal,
      grossExempt,
      grossTaxable,
      grossVat,
      retTotal,
      retTaxable,
      retExempt,
      retVat,
      netTotal: grossTotal - retTotal,
      netExempt: grossExempt - retExempt,
      netTaxable: grossTaxable - retTaxable,
      netVat: grossVat - retVat,
    },
  };
}

export function computeKharidData(
  purchases: Purchase[],
  supplierPanMap: Map<string, string>,
  inputVatMode: InputVatMode,
  effectiveVatPct: number,
  searchQuery = '',
  purchaseReturns: PurchaseReturn[] = []
) {
  const byPo = new Map<string, KharidRow>();
  for (const p of purchases) {
    if (p.status === 'Cancelled') continue;
    const base = p.totalCost;
    let totalPurchase = base;
    let taxablePurchase = 0;
    let exemptPurchase = base;
    let inputVat = 0;
    let vatRatePct = 0;

    if (p.vatMode === 'none') {
      totalPurchase = base;
      taxablePurchase = 0;
      exemptPurchase = base;
      inputVat = 0;
      vatRatePct = 0;
    } else if (p.vatMode === 'inclusive' || p.vatMode === 'exclusive') {
      const savedVat = typeof p.vatAmount === 'number' ? p.vatAmount : 0;
      const savedRate = typeof p.vatRate === 'number' && p.vatRate > 0 ? p.vatRate : effectiveVatPct;
      if (savedVat > 0) {
        totalPurchase = base;
        inputVat = savedVat;
        taxablePurchase = Math.max(0, base - savedVat);
        exemptPurchase = 0;
        vatRatePct = savedRate;
      } else if (p.vatMode === 'inclusive') {
        taxablePurchase = base / (1 + savedRate / 100);
        inputVat = base - taxablePurchase;
        exemptPurchase = 0;
        vatRatePct = savedRate;
      } else {
        taxablePurchase = Math.max(0, base / (1 + savedRate / 100));
        inputVat = base - taxablePurchase;
        exemptPurchase = 0;
        vatRatePct = savedRate;
      }
    } else {
      // Legacy purchase without saved vatMode: use global fallback mode
      if (inputVatMode === 'inclusive') {
        taxablePurchase = base / (1 + effectiveVatPct / 100);
        inputVat = base - taxablePurchase;
        exemptPurchase = 0;
        vatRatePct = effectiveVatPct;
      } else if (inputVatMode === 'exclusive') {
        taxablePurchase = base;
        inputVat = (base * effectiveVatPct) / 100;
        totalPurchase = base + inputVat;
        exemptPurchase = 0;
        vatRatePct = effectiveVatPct;
      }
    }

    const existing = byPo.get(p.poNo);
    if (existing) {
      existing.totalPurchase += totalPurchase;
      existing.taxablePurchase += taxablePurchase;
      existing.exemptPurchase += exemptPurchase;
      existing.inputVat += inputVat;
      existing.vatRatePct =
        existing.taxablePurchase > 0 ? (existing.inputVat / existing.taxablePurchase) * 100 : 0;
    } else {
      byPo.set(p.poNo, {
        poNo: p.poNo,
        dateAd: p.date,
        dateBs: formatBsShort(p.date).replace(' BS', ''),
        supplierName: p.supplierName,
        supplierPan: supplierPanMap.get(p.supplierName.trim().toLowerCase()) || '',
        totalPurchase,
        exemptPurchase,
        taxablePurchase,
        vatRatePct,
        inputVat,
        paymentStatus: p.paymentStatus,
      });
    }
  }

  const q = searchQuery.trim().toLowerCase();
  let rows = Array.from(byPo.values()).sort(
    (a, b) => a.dateAd.localeCompare(b.dateAd) || a.poNo.localeCompare(b.poNo)
  );
  if (q) {
    rows = rows.filter(
      (r) =>
        r.poNo.toLowerCase().includes(q) ||
        r.supplierName.toLowerCase().includes(q) ||
        r.supplierPan.includes(q)
    );
  }

  const filteredPurchaseReturns = purchaseReturns.filter((ret) => {
    if (!q) return true;
    const pan = supplierPanMap.get(ret.supplierName.trim().toLowerCase()) || '';
    return (
      ret.debitNoteNo.toLowerCase().includes(q) ||
      ret.poNo.toLowerCase().includes(q) ||
      ret.supplierName.toLowerCase().includes(q) ||
      pan.includes(q)
    );
  });

  const grossTotal = rows.reduce((a, r) => a + r.totalPurchase, 0);
  const grossExempt = rows.reduce((a, r) => a + r.exemptPurchase, 0);
  const grossTaxable = rows.reduce((a, r) => a + r.taxablePurchase, 0);
  const grossInputVat = rows.reduce((a, r) => a + r.inputVat, 0);

  const retTotal = filteredPurchaseReturns.reduce((a, r) => a + r.totalRefund, 0);
  const retTaxable = filteredPurchaseReturns.reduce((a, r) => a + (r.taxAmount > 0 ? r.subtotal : 0), 0);
  const retExempt = filteredPurchaseReturns.reduce((a, r) => a + (r.taxAmount > 0 ? 0 : r.subtotal), 0);
  const retInputVat = filteredPurchaseReturns.reduce((a, r) => a + r.taxAmount, 0);

  const netTotal = grossTotal - retTotal;
  const netExempt = grossExempt - retExempt;
  const netTaxable = grossTaxable - retTaxable;
  const netInputVat = grossInputVat - retInputVat;

  return {
    rows,
    filteredPurchaseReturns,
    totals: {
      grossTotal,
      grossExempt,
      grossTaxable,
      grossInputVat,
      retTotal,
      retExempt,
      retTaxable,
      retInputVat,
      netTotal,
      netExempt,
      netTaxable,
      netInputVat,
      totalPurchase: netTotal,
      exemptPurchase: netExempt,
      taxablePurchase: netTaxable,
      inputVat: netInputVat,
    },
  };
}

interface IrdRegisterViewProps {
  mode: 'bikri' | 'kharid';
  shopName: string;
  currency: CurrencyCode;
  taxRate: number;
  fiscalYear: string;
  startDate: string;
  endDate: string;
  billTemplate?: BillTemplate;
  sales: Sale[];
  purchases: Purchase[];
  salesReturns?: SalesReturn[];
  purchaseReturns?: PurchaseReturn[];
  customers: Customer[];
  suppliers: Supplier[];
  hideControls?: boolean;
  inputVatMode?: InputVatMode;
  onInputVatModeChange?: (mode: InputVatMode) => void;
  vatFilter?: BikriVatFilter;
  onVatFilterChange?: (filter: BikriVatFilter) => void;
  searchQuery?: string;
}

export function IrdRegisterView({
  mode,
  shopName,
  currency,
  taxRate,
  fiscalYear,
  startDate,
  endDate,
  billTemplate,
  sales,
  purchases,
  salesReturns = [],
  purchaseReturns = [],
  customers,
  suppliers,
  hideControls = false,
  inputVatMode: controlledInputVatMode,
  onInputVatModeChange,
  vatFilter: controlledVatFilter,
  onVatFilterChange,
  searchQuery = '',
}: IrdRegisterViewProps) {
  const { t } = useLanguage();
  const [localInputVatMode, setLocalInputVatMode] = useState<InputVatMode>('none');
  const [localVatFilter, setLocalVatFilter] = useState<BikriVatFilter>('all');

  const inputVatMode = controlledInputVatMode ?? localInputVatMode;
  const setInputVatMode = (next: InputVatMode) => {
    setLocalInputVatMode(next);
    onInputVatModeChange?.(next);
  };

  const vatFilter = controlledVatFilter ?? localVatFilter;
  const setVatFilter = (next: BikriVatFilter) => {
    setLocalVatFilter(next);
    onVatFilterChange?.(next);
  };

  // Inject A4 landscape @page while viewing/printing IRD Annex registers
  useEffect(() => {
    const styleId = 'ird-register-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print {
      @page { size: A4 landscape; margin: 8mm; }
      body { margin: 0 !important; background: #fff !important; }
    }`;
    return () => {
      styleEl?.remove();
    };
  }, []);

  const customerPanMap = useMemo(() => buildPartyPanMap(customers), [customers]);
  const supplierPanMap = useMemo(() => buildPartyPanMap(suppliers), [suppliers]);
  const effectiveVatPct = taxRate > 0 ? taxRate : 13;

  const { rows: bikriRows, filteredReturns, totals: bikriTotals } = useMemo(
    () => computeBikriData(sales, salesReturns, customerPanMap, vatFilter, searchQuery),
    [sales, salesReturns, customerPanMap, vatFilter, searchQuery]
  );

  const { rows: kharidRows, filteredPurchaseReturns, totals: kharidTotals } = useMemo(
    () =>
      computeKharidData(
        purchases,
        supplierPanMap,
        inputVatMode,
        effectiveVatPct,
        searchQuery,
        purchaseReturns
      ),
    [purchases, supplierPanMap, inputVatMode, effectiveVatPct, searchQuery, purchaseReturns]
  );

  // Cross-register VAT reconciliation (unfiltered totals for accurate tax liability)
  const vatReconciliation = useMemo(() => {
    const outputVat =
      sales.filter((s) => s.status !== 'Voided').reduce((a, s) => a + s.taxAmount, 0) -
      salesReturns.reduce((a, r) => a + r.taxAmount, 0);
    const fullKharid = computeKharidData(
      purchases,
      supplierPanMap,
      inputVatMode,
      effectiveVatPct,
      '',
      purchaseReturns
    );
    const inputVat = fullKharid.totals.inputVat;
    return {
      outputVat,
      inputVat,
      netPayable: outputVat - inputVat,
    };
  }, [sales, salesReturns, purchases, purchaseReturns, supplierPanMap, inputVatMode, effectiveVatPct]);

  const handleExport = (format: 'xlsx' | 'csv') => {
    if (mode === 'bikri') {
      const data: (string | number)[][] = bikriRows.map((r) => [
        r.dateBs,
        r.dateAd,
        r.invoiceNo,
        r.buyerName,
        r.buyerPan,
        Number(r.totalSales.toFixed(2)),
        Number(r.exemptSales.toFixed(2)),
        Number(r.taxableSales.toFixed(2)),
        Number(r.vatRatePct.toFixed(1)),
        Number(r.vatAmount.toFixed(2)),
      ]);
      for (const ret of filteredReturns) {
        data.push([
          formatBsShort(ret.date).replace(' BS', ''),
          ret.date,
          `${ret.creditNoteNo} (Return: ${ret.invoiceNo})`,
          ret.customerName,
          customerPanMap.get(ret.customerName.trim().toLowerCase()) || '',
          Number((-ret.totalRefund).toFixed(2)),
          Number((ret.taxAmount > 0 ? 0 : -ret.subtotal).toFixed(2)),
          Number((ret.taxAmount > 0 ? -ret.subtotal : 0).toFixed(2)),
          ret.taxAmount > 0 && ret.subtotal > 0 ? Number(((ret.taxAmount / ret.subtotal) * 100).toFixed(1)) : 0,
          Number((-ret.taxAmount).toFixed(2)),
        ]);
      }
      data.push([
        'TOTAL',
        '',
        'NET TOTAL',
        '',
        '',
        Number(bikriTotals.netTotal.toFixed(2)),
        Number(bikriTotals.netExempt.toFixed(2)),
        Number(bikriTotals.netTaxable.toFixed(2)),
        '',
        Number(bikriTotals.netVat.toFixed(2)),
      ]);
      exportSheetFile(
        `IRD_Bikri_Khata_${fiscalYear.replace('/', '-')}`,
        [
          'Date (BS)',
          'Date (AD)',
          'Invoice / CN No',
          'Buyer Name',
          'Buyer PAN',
          'Total Sales (NRS)',
          'Non-Taxable / Exempt (NRS)',
          'Taxable Sales (NRS)',
          'VAT Rate (%)',
          'Output VAT (NRS)',
        ],
        data,
        format
      );
    } else {
      const data: (string | number)[][] = kharidRows.map((r) => [
        r.dateBs,
        r.dateAd,
        r.poNo,
        r.supplierName,
        r.supplierPan,
        Number(r.totalPurchase.toFixed(2)),
        Number(r.exemptPurchase.toFixed(2)),
        Number(r.taxablePurchase.toFixed(2)),
        Number(r.vatRatePct.toFixed(1)),
        Number(r.inputVat.toFixed(2)),
        r.paymentStatus,
      ]);
      for (const ret of filteredPurchaseReturns) {
        data.push([
          formatBsShort(ret.date).replace(' BS', ''),
          ret.date,
          ret.poNo ? `${ret.debitNoteNo} (Return: ${ret.poNo})` : ret.debitNoteNo,
          ret.supplierName,
          supplierPanMap.get(ret.supplierName.trim().toLowerCase()) || '',
          Number((-ret.totalRefund).toFixed(2)),
          Number((ret.taxAmount > 0 ? 0 : -ret.subtotal).toFixed(2)),
          Number((ret.taxAmount > 0 ? -ret.subtotal : 0).toFixed(2)),
          ret.taxAmount > 0 && ret.subtotal > 0 ? Number(((ret.taxAmount / ret.subtotal) * 100).toFixed(1)) : 0,
          Number((-ret.taxAmount).toFixed(2)),
          `Debit Note (${ret.refundMethod})`,
        ]);
      }
      data.push([
        'TOTAL',
        '',
        'NET TOTAL',
        '',
        '',
        Number(kharidTotals.netTotal.toFixed(2)),
        Number(kharidTotals.netExempt.toFixed(2)),
        Number(kharidTotals.netTaxable.toFixed(2)),
        '',
        Number(kharidTotals.netInputVat.toFixed(2)),
        '',
      ]);
      exportSheetFile(
        `IRD_Kharid_Khata_${fiscalYear.replace('/', '-')}`,
        [
          'Date (BS)',
          'Date (AD)',
          'PO / Bill No',
          'Supplier Name',
          'Supplier PAN',
          'Total Purchase (NRS)',
          'Non-Taxable / Non-VAT (NRS)',
          'Taxable Purchase (NRS)',
          'VAT Rate (%)',
          'Input VAT (NRS)',
          'Payment Status',
        ],
        data,
        format
      );
    }
  };

  const rangeLabel =
    startDate || endDate
      ? `${startDate ? formatBsShort(startDate) : '—'} – ${endDate ? formatBsShort(endDate) : '—'}`
      : t('सम्पूर्ण अवधि', 'All Time');

  return (
    <div className="space-y-4">
      {/* Formal IRD Print Header */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-4 text-center">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
          {t('नेपाल सरकार · आन्तरिक राजस्व विभाग (अनुसूची ढाँचा)', 'Government of Nepal · Inland Revenue Department Format')}
        </div>
        <h2 className="text-lg font-bold text-slate-900 mt-0.5">
          {mode === 'bikri'
            ? t('बिक्री खाता (Sales Register — Bikri Khata)', 'Bikri Khata — IRD Sales Register')
            : t('खरिद खाता (Purchase Register — Kharid Khata)', 'Kharid Khata — IRD Purchase Register')}
        </h2>
        <div className="text-xs text-slate-700 mt-1 flex flex-wrap justify-center gap-x-5 gap-y-0.5 font-medium">
          <span>{t('करदाता / पसल:', 'Taxpayer / Shop:')} {shopName}</span>
          <span>{t('स्थायी लेखा नं. (PAN/VAT):', 'PAN/VAT No:')} {billTemplate?.panVatNo || '—'}</span>
          <span>{t('आर्थिक वर्ष:', 'Fiscal Year:')} {fiscalYear}</span>
          <span>{t('अवधि:', 'Period:')} {rangeLabel}</span>
        </div>
      </div>

      {/* Controls Bar (hidden when embedded in dedicated IrdRegisterSheet) */}
      {!hideControls && (
        <div className="no-print bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#e8f4ed] text-[#107c41] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {mode === 'bikri'
                  ? t('बिक्री खाता (IRD Sales Register)', 'Bikri Khata (IRD Sales Register)')
                  : t('खरिद खाता (IRD Purchase Register)', 'Kharid Khata (IRD Purchase Register)')}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                PAN/VAT:{' '}
                <span className="font-mono font-medium text-slate-700">
                  {billTemplate?.panVatNo || t('सेट गरिएको छैन', 'Not set in Bill Designer')}
                </span>{' '}
                · {t('आ.व.', 'FY')} <span className="font-mono">{fiscalYear}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {mode === 'bikri' ? (
              <div className="inline-flex bg-slate-100 p-0.5 rounded-md">
                {(['all', 'taxable', 'exempt'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setVatFilter(f)}
                    className={`px-2.5 py-1 rounded font-medium ${
                      vatFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {f === 'all'
                      ? t('सबै', 'All')
                      : f === 'taxable'
                      ? t('करयोग्य', 'Taxable')
                      : t('कर छुट', 'Exempt')}
                  </button>
                ))}
              </div>
            ) : (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                <span>{t('इनपुट VAT गणना:', 'Input VAT calc:')}</span>
                <select
                  value={inputVatMode}
                  onChange={(e) => setInputVatMode(e.target.value as InputVatMode)}
                  className="px-2 py-1 bg-slate-50 border border-slate-200 rounded text-slate-800 outline-none focus:border-[#107c41]"
                >
                  <option value="none">{t('Non-VAT (०%)', 'Non-VAT / None (0%)')}</option>
                  <option value="inclusive">{t(`${effectiveVatPct}% VAT समावेश`, `${effectiveVatPct}% VAT Inclusive`)}</option>
                  <option value="exclusive">{t(`${effectiveVatPct}% VAT अतिरिक्त`, `${effectiveVatPct}% VAT Exclusive`)}</option>
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              <FileText className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('A4 प्रिन्ट', 'Print Register')}
            </button>
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        {mode === 'bikri' ? (
          <>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-500">{t('जम्मा बिक्री (Gross)', 'Gross Sales')}</div>
              <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(bikriTotals.grossTotal, currency)}</div>
              <div className="text-[10px] text-slate-400 font-mono">{bikriRows.length} {t('बिल', 'invoices')}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-500">{t('कर छुट / गैर-करयोग्य', 'Non-Taxable / Exempt')}</div>
              <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(bikriTotals.netExempt, currency)}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-500">{t('खुद करयोग्य बिक्री', 'Net Taxable Sales')}</div>
              <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(bikriTotals.netTaxable, currency)}</div>
              {bikriTotals.retTotal > 0 && (
                <div className="text-[10px] text-red-600 font-mono">−{formatMoney(bikriTotals.retTotal, currency)} {t('फिर्ता', 'returns')}</div>
              )}
            </div>
            <div className="bg-[#f6fbf8] border border-[#cde6d7] rounded-lg p-3">
              <div className="text-[11px] text-[#0d6835] font-medium">{t('खुद आउटपुट VAT', 'Net Output VAT')}</div>
              <div className="font-mono font-bold text-[#0d6835] mt-1 tabular-nums">{formatMoney(bikriTotals.netVat, currency)}</div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-500">{t('खुद खरिद', 'Net Purchases')}</div>
              <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(kharidTotals.netTotal, currency)}</div>
              <div className="text-[10px] text-slate-400 font-mono">
                {kharidRows.length} {t('बिल', 'bills')}
                {kharidTotals.retTotal > 0 && (
                  <span className="text-red-600"> · −{formatMoney(kharidTotals.retTotal, currency)}</span>
                )}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-500">{t('करयोग्य खरिद', 'Net Taxable Purchases')}</div>
              <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(kharidTotals.netTaxable, currency)}</div>
              {kharidTotals.netExempt > 0 && (
                <div className="text-[10px] text-slate-500 font-mono">{t('गैर-करयोग्य:', 'Exempt:')} {formatMoney(kharidTotals.netExempt, currency)}</div>
              )}
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-500">{t('इनपुट VAT (अनुमानित)', 'Input VAT Credit')}</div>
              <div className="font-mono font-bold text-blue-700 mt-1 tabular-nums">{formatMoney(vatReconciliation.inputVat, currency)}</div>
            </div>
            <div className={`border rounded-lg p-3 ${vatReconciliation.netPayable >= 0 ? 'bg-amber-50/70 border-amber-200' : 'bg-[#f6fbf8] border-[#cde6d7]'}`}>
              <div className="text-[11px] text-slate-700 font-medium">
                {vatReconciliation.netPayable >= 0
                  ? t('तिर्नु पर्ने खुद VAT', 'Net VAT Payable')
                  : t('VAT क्रेडिट बाँकी', 'VAT Credit Receivable')}
              </div>
              <div className={`font-mono font-bold mt-1 tabular-nums ${vatReconciliation.netPayable >= 0 ? 'text-amber-900' : 'text-[#0d6835]'}`}>
                {formatMoney(Math.abs(vatReconciliation.netPayable), currency)}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Main Annex Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto print:border-slate-400 print:rounded-none">
        {mode === 'bikri' ? (
          <table className="w-full text-[11.5px] border-collapse min-w-[900px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 print:bg-slate-100">
              <tr>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('मिति (वि.सं.)', 'Date (BS)')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('मिति (ई.सं.)', 'Date (AD)')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('बीजक नं.', 'Invoice No')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('खरिदकर्ताको नाम', 'Buyer Name')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('PAN नं.', 'Buyer PAN')}</th>
                <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">{t('जम्मा बिक्री', 'Total Sales')}</th>
                <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">{t('कर छुट / गैर-करयोग्य', 'Non-Taxable')}</th>
                <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">{t('करयोग्य बिक्री', 'Taxable')}</th>
                <th className="px-2.5 py-2 text-right font-semibold border-r border-slate-200">{t('दर %', 'Rate %')}</th>
                <th className="px-3 py-2 text-right font-semibold">{t('VAT (कर)', 'Output VAT')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
              {bikriRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center font-sans text-slate-400">
                    {t('छानिएको अवधिमा कुनै बिक्री बिल छैन।', 'No active sales invoices match the current filter.')}
                  </td>
                </tr>
              ) : (
                bikriRows.map((r) => (
                  <tr key={r.invoiceNo} className="hover:bg-slate-50">
                    <td className="px-3 py-2 border-r border-slate-100 whitespace-nowrap">{r.dateBs}</td>
                    <td className="px-3 py-2 border-r border-slate-100 whitespace-nowrap text-slate-500">{r.dateAd}</td>
                    <td className="px-3 py-2 border-r border-slate-100 font-semibold text-slate-900">{r.invoiceNo}</td>
                    <td className="px-3 py-2 border-r border-slate-100 font-sans text-slate-800">{r.buyerName}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-slate-500">{r.buyerPan || '—'}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-right font-semibold">{formatMoney(r.totalSales, currency)}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-right text-slate-600">{formatMoney(r.exemptSales, currency)}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-right">{formatMoney(r.taxableSales, currency)}</td>
                    <td className="px-2.5 py-2 border-r border-slate-100 text-right text-slate-500">{r.vatAmount > 0 ? `${r.vatRatePct.toFixed(1)}%` : '0%'}</td>
                    <td className="px-3 py-2 text-right font-semibold text-[#0d6835]">{formatMoney(r.vatAmount, currency)}</td>
                  </tr>
                ))
              )}

              {filteredReturns.length > 0 && (
                <>
                  <tr className="bg-red-50/60">
                    <td colSpan={10} className="px-3 py-1.5 font-sans text-[10.5px] font-bold uppercase tracking-wide text-red-800">
                      {t('घटाउने: बिक्री फिर्ता / क्रेडिट नोटहरू (Sales Returns)', 'Less: Sales Returns / Credit Notes')}
                    </td>
                  </tr>
                  {filteredReturns.map((ret) => {
                    const retTaxable = ret.taxAmount > 0 ? ret.subtotal : 0;
                    const retExempt = ret.taxAmount > 0 ? 0 : ret.subtotal;
                    const retRate = ret.taxAmount > 0 && ret.subtotal > 0 ? (ret.taxAmount / ret.subtotal) * 100 : 0;
                    return (
                      <tr key={ret.id} className="bg-red-50/30 text-red-900">
                        <td className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap">{formatBsShort(ret.date).replace(' BS', '')}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap">{ret.date}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 font-semibold">{ret.creditNoteNo} ({ret.invoiceNo})</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 font-sans">{ret.customerName}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100">{customerPanMap.get(ret.customerName.trim().toLowerCase()) || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-right">−{formatMoney(ret.totalRefund, currency)}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-right">−{formatMoney(retExempt, currency)}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-right">−{formatMoney(retTaxable, currency)}</td>
                        <td className="px-2.5 py-1.5 border-r border-slate-100 text-right">{ret.taxAmount > 0 ? `${retRate.toFixed(1)}%` : '0%'}</td>
                        <td className="px-3 py-1.5 text-right font-semibold">−{formatMoney(ret.taxAmount, currency)}</td>
                      </tr>
                    );
                  })}
                </>
              )}
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-mono font-bold tabular-nums text-slate-900">
              <tr>
                <td colSpan={5} className="px-3 py-2.5 text-right font-sans uppercase text-[11px]">
                  {t('खुद जम्मा (Net Total)', 'Net Total')}
                </td>
                <td className="px-3 py-2.5 text-right">{formatMoney(bikriTotals.netTotal, currency)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(bikriTotals.netExempt, currency)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(bikriTotals.netTaxable, currency)}</td>
                <td className="px-2.5 py-2.5 text-right text-slate-400">—</td>
                <td className="px-3 py-2.5 text-right text-[#0d6835]">{formatMoney(bikriTotals.netVat, currency)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <table className="w-full text-[11.5px] border-collapse min-w-[920px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 print:bg-slate-100">
              <tr>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('मिति (वि.सं.)', 'Date (BS)')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('मिति (ई.सं.)', 'Date (AD)')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('बिल / PO नं.', 'PO / Bill No')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('बिक्रेताको नाम', 'Supplier Name')}</th>
                <th className="px-3 py-2 text-left font-semibold border-r border-slate-200">{t('PAN नं.', 'Supplier PAN')}</th>
                <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">{t('जम्मा खरिद', 'Total Purchase')}</th>
                <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">{t('कर छुट / Non-VAT', 'Non-Taxable')}</th>
                <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">{t('करयोग्य खरिद', 'Taxable')}</th>
                <th className="px-2.5 py-2 text-right font-semibold border-r border-slate-200">{t('दर %', 'Rate %')}</th>
                <th className="px-3 py-2 text-right font-semibold border-r border-slate-200">{t('इनपुट VAT', 'Input VAT')}</th>
                <th className="px-3 py-2 text-left font-semibold">{t('भुक्तानी स्थिति', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
              {kharidRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center font-sans text-slate-400">
                    {t('छानिएको अवधिमा कुनै खरिद बिल छैन।', 'No active purchase bills match the current filter.')}
                  </td>
                </tr>
              ) : (
                kharidRows.map((r) => (
                  <tr key={r.poNo} className="hover:bg-slate-50">
                    <td className="px-3 py-2 border-r border-slate-100 whitespace-nowrap">{r.dateBs}</td>
                    <td className="px-3 py-2 border-r border-slate-100 whitespace-nowrap text-slate-500">{r.dateAd}</td>
                    <td className="px-3 py-2 border-r border-slate-100 font-semibold text-slate-900">{r.poNo}</td>
                    <td className="px-3 py-2 border-r border-slate-100 font-sans text-slate-800">{r.supplierName}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-slate-500">{r.supplierPan || '—'}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-right font-semibold">{formatMoney(r.totalPurchase, currency)}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-right text-slate-600">{formatMoney(r.exemptPurchase, currency)}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-right">{formatMoney(r.taxablePurchase, currency)}</td>
                    <td className="px-2.5 py-2 border-r border-slate-100 text-right text-slate-500">{r.vatRatePct > 0 ? `${r.vatRatePct.toFixed(1)}%` : '0%'}</td>
                    <td className="px-3 py-2 border-r border-slate-100 text-right font-semibold text-blue-700">{formatMoney(r.inputVat, currency)}</td>
                    <td className="px-3 py-2 font-sans text-[11px] text-slate-600 whitespace-nowrap">{r.paymentStatus}</td>
                  </tr>
                ))
              )}
              {filteredPurchaseReturns.length > 0 && (
                <>
                  <tr className="bg-red-50/60">
                    <td colSpan={11} className="px-3 py-1.5 font-sans text-[10.5px] font-bold uppercase tracking-wide text-red-800">
                      {t('घटाउने: खरिद फिर्ता / डेबिट नोटहरू (Purchase Returns)', 'Less: Purchase Returns / Debit Notes')}
                    </td>
                  </tr>
                  {filteredPurchaseReturns.map((ret) => {
                    const retTaxable = ret.taxAmount > 0 ? ret.subtotal : 0;
                    const retExempt = ret.taxAmount > 0 ? 0 : ret.subtotal;
                    const retRate = ret.taxAmount > 0 && ret.subtotal > 0 ? (ret.taxAmount / ret.subtotal) * 100 : 0;
                    return (
                      <tr key={ret.id} className="bg-red-50/30 text-red-900">
                        <td className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap">{formatBsShort(ret.date).replace(' BS', '')}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap">{ret.date}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 font-semibold">
                          {ret.debitNoteNo}{ret.poNo ? ` (${ret.poNo})` : ''}
                        </td>
                        <td className="px-3 py-1.5 border-r border-slate-100 font-sans">{ret.supplierName}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100">{supplierPanMap.get(ret.supplierName.trim().toLowerCase()) || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-right">−{formatMoney(ret.totalRefund, currency)}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-right">−{formatMoney(retExempt, currency)}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-right">−{formatMoney(retTaxable, currency)}</td>
                        <td className="px-2.5 py-1.5 border-r border-slate-100 text-right">{ret.taxAmount > 0 ? `${retRate.toFixed(1)}%` : '0%'}</td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-right font-semibold">−{formatMoney(ret.taxAmount, currency)}</td>
                        <td className="px-3 py-1.5 font-sans text-[11px] whitespace-nowrap">{ret.refundMethod}</td>
                      </tr>
                    );
                  })}
                </>
              )}
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-mono font-bold tabular-nums text-slate-900">
              <tr>
                <td colSpan={5} className="px-3 py-2.5 text-right font-sans uppercase text-[11px]">
                  {t('खुद जम्मा (Net Total)', 'Net Total')}
                </td>
                <td className="px-3 py-2.5 text-right">{formatMoney(kharidTotals.netTotal, currency)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(kharidTotals.netExempt, currency)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(kharidTotals.netTaxable, currency)}</td>
                <td className="px-2.5 py-2.5 text-right text-slate-400">—</td>
                <td className="px-3 py-2.5 text-right text-blue-700">{formatMoney(kharidTotals.netInputVat, currency)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      <p className="text-[10.5px] text-slate-500">
        {mode === 'bikri'
          ? t(
              'टिप: ग्राहकको नोटमा "PAN: 123456789" राख्नुभएमा ९-अंकको PAN नम्बर स्वतः यहाँ देखिनेछ।',
              'Tip: Include "PAN: 123456789" inside a customer record notes field to auto-populate their 9-digit PAN column.'
            )
          : t(
              'टिप: आपूर्तिकर्ताको नोटमा "PAN: 123456789" राख्नुभएमा ९-अंकको PAN नम्बर स्वतः यहाँ देखिनेछ। VAT दाखिला गर्नु अघि आफ्नो लेखापालसँग रुजु गर्नुहोस्।',
              'Tip: Include "PAN: 123456789" inside a supplier notes field to auto-populate their PAN. Verify tax totals with your accountant before IRD filing.'
            )}
      </p>
    </div>
  );
}
