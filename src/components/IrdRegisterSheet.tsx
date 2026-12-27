import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Scale,
  Search,
  Settings,
  X,
} from 'lucide-react';
import {
  BillTemplate,
  CurrencyCode,
  Customer,
  Purchase,
  PurchaseReturn,
  Sale,
  SalesReturn,
  Supplier,
  TaxPayment,
  TdsEntry,
  formatMoney,
  todayIso,
} from '../types/erp';
import { TaxPaymentInput, TdsEntryInput } from '../lib/erpService';
import {
  BS_MONTHS,
  BS_MONTHS_NE,
  bsToAd,
  formatBsShort,
  getBsMonthDays,
  getFiscalYearAdRange,
  getNepaliFiscalYear,
} from '../lib/nepaliDate';
import { exportIrdComplianceWorkbook, exportSheetFile } from '../lib/excelIO';
import { DualDatePicker } from './DualDatePicker';
import {
  BikriVatFilter,
  InputVatMode,
  IrdRegisterView,
  buildPartyPanMap,
  computeBikriData,
  computeKharidData,
} from './IrdRegisterView';
import { TdsFilingsPanel } from './TdsFilingsPanel';
import { useLanguage } from '../context/LanguageContext';

type IrdTab = 'bikri' | 'kharid' | 'reconcile' | 'tds';

interface IrdRegisterSheetProps {
  shopName: string;
  currency: CurrencyCode;
  taxRate: number;
  billTemplate: BillTemplate;
  sales: Sale[];
  purchases: Purchase[];
  salesReturns: SalesReturn[];
  purchaseReturns?: PurchaseReturn[];
  customers: Customer[];
  suppliers: Supplier[];
  tdsEntries?: TdsEntry[];
  taxPayments?: TaxPayment[];
  onCreateTdsEntry?: (input: TdsEntryInput) => Promise<void>;
  onDeleteTdsEntry?: (id: string) => Promise<void>;
  onCreateTaxPayment?: (input: TaxPaymentInput) => Promise<void>;
  onDeleteTaxPayment?: (id: string) => Promise<void>;
  onOpenBillDesigner: () => void;
  onNotify: (msg: string) => void;
}

// Ordered in Nepali Fiscal Year sequence (Shrawan = 4 .. Ashadh = 3)
const FY_MONTH_ORDER = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];

export function IrdRegisterSheet({
  shopName,
  currency,
  taxRate,
  billTemplate,
  sales,
  purchases,
  salesReturns,
  purchaseReturns = [],
  customers,
  suppliers,
  tdsEntries = [],
  taxPayments = [],
  onCreateTdsEntry,
  onDeleteTdsEntry,
  onCreateTaxPayment,
  onDeleteTaxPayment,
  onOpenBillDesigner,
  onNotify,
}: IrdRegisterSheetProps) {
  const { lang, t } = useLanguage();
  const today = todayIso();
  const currentFy = getNepaliFiscalYear(today) || '2083/84';
  const prevFyStartYear = Number(currentFy.split('/')[0]) - 1;
  const previousFy = `${prevFyStartYear}/${String((prevFyStartYear + 1) % 100).padStart(2, '0')}`;
  const currentFyRange = getFiscalYearAdRange(currentFy);

  const [tab, setTab] = useState<IrdTab>('bikri');
  const [selectedFy, setSelectedFy] = useState<string>(currentFy);
  const [selectedBsMonth, setSelectedBsMonth] = useState<number>(0); // 0 = full FY
  const [startDate, setStartDate] = useState<string>(currentFyRange?.start ?? '');
  const [endDate, setEndDate] = useState<string>(today);
  const [inputVatMode, setInputVatMode] = useState<InputVatMode>('none');
  const [vatFilter, setVatFilter] = useState<BikriVatFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const effectiveVatPct = taxRate > 0 ? taxRate : 13;

  // Keep A4 landscape print rule active on the reconciliation tab too
  useEffect(() => {
    if (tab !== 'reconcile') return;
    const styleId = 'ird-reconcile-page-style';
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
  }, [tab]);

  const fyOptions = useMemo(() => {
    const startYr = Number(currentFy.split('/')[0]);
    const list: string[] = [];
    for (let y = startYr; y >= Math.max(2075, startYr - 4); y--) {
      list.push(`${y}/${String((y + 1) % 100).padStart(2, '0')}`);
    }
    return list;
  }, [currentFy]);

  const applyFiscalPeriod = (fy: string, bsMonth: number) => {
    setSelectedFy(fy);
    setSelectedBsMonth(bsMonth);
    if (!fy) {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (bsMonth === 0) {
      const range = getFiscalYearAdRange(fy);
      if (range) {
        setStartDate(range.start);
        setEndDate(fy === currentFy ? today : range.end);
      }
      return;
    }
    const fyStartYear = Number(fy.split('/')[0]);
    const targetBsYear = bsMonth >= 4 ? fyStartYear : fyStartYear + 1;
    const days = getBsMonthDays(targetBsYear, bsMonth);
    const s = bsToAd(targetBsYear, bsMonth, 1);
    const e = bsToAd(targetBsYear, bsMonth, days);
    if (s && e) {
      setStartDate(s);
      setEndDate(e);
    }
  };

  const inRange = (d: string) => {
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const rangeSales = useMemo(
    () => sales.filter((s) => inRange(s.date)),
    [sales, startDate, endDate]
  );
  const rangePurchases = useMemo(
    () => purchases.filter((p) => inRange(p.date)),
    [purchases, startDate, endDate]
  );
  const rangeSalesReturns = useMemo(
    () => salesReturns.filter((r) => inRange(r.date)),
    [salesReturns, startDate, endDate]
  );
  const rangePurchaseReturns = useMemo(
    () => purchaseReturns.filter((r) => inRange(r.date)),
    [purchaseReturns, startDate, endDate]
  );

  const customerPanMap = useMemo(() => buildPartyPanMap(customers), [customers]);
  const supplierPanMap = useMemo(() => buildPartyPanMap(suppliers), [suppliers]);

  // Unfiltered period totals for compliance pack export & reconciliation audit
  const fullBikri = useMemo(
    () => computeBikriData(rangeSales, rangeSalesReturns, customerPanMap, 'all', ''),
    [rangeSales, rangeSalesReturns, customerPanMap]
  );
  const fullKharid = useMemo(
    () =>
      computeKharidData(
        rangePurchases,
        supplierPanMap,
        inputVatMode,
        effectiveVatPct,
        '',
        rangePurchaseReturns
      ),
    [rangePurchases, supplierPanMap, inputVatMode, effectiveVatPct, rangePurchaseReturns]
  );

  const voidedSalesStats = useMemo(() => {
    const voided = rangeSales.filter((s) => s.status === 'Voided');
    const invoiceSet = new Set(voided.map((s) => s.invoiceNo));
    return {
      count: invoiceSet.size,
      total: voided.reduce((a, s) => a + s.totalAmount, 0),
    };
  }, [rangeSales]);

  const cancelledPurchaseCount = useMemo(() => {
    const set = new Set(
      rangePurchases.filter((p) => p.status === 'Cancelled').map((p) => p.poNo)
    );
    return set.size;
  }, [rangePurchases]);

  const panCoverage = useMemo(() => {
    const buyerWithPan = fullBikri.rows.filter((r) => r.buyerPan.length === 9).length;
    const supplierWithPan = fullKharid.rows.filter((r) => r.supplierPan.length === 9).length;
    return {
      buyerWithPan,
      buyerTotal: fullBikri.rows.length,
      supplierWithPan,
      supplierTotal: fullKharid.rows.length,
    };
  }, [fullBikri.rows, fullKharid.rows]);

  const activeFyLabel = selectedFy || currentFy;
  const periodLabel =
    startDate || endDate
      ? `${startDate ? formatBsShort(startDate) : '—'} – ${endDate ? formatBsShort(endDate) : '—'}`
      : t('सम्पूर्ण अवधि', 'All Time');

  const inputVatModeLabel =
    inputVatMode === 'none'
      ? 'Non-VAT / None (0%)'
      : inputVatMode === 'inclusive'
      ? `${effectiveVatPct}% VAT Inclusive`
      : `${effectiveVatPct}% VAT Exclusive`;

  const netVatPayable = fullBikri.totals.netVat - fullKharid.totals.inputVat;

  const handleExportCompliancePack = () => {
    const bikriExportRows = [
      ...fullBikri.rows.map((r) => ({
        dateBs: r.dateBs,
        dateAd: r.dateAd,
        invoiceNo: r.invoiceNo,
        buyerName: r.buyerName,
        buyerPan: r.buyerPan,
        totalSales: r.totalSales,
        exemptSales: r.exemptSales,
        taxableSales: r.taxableSales,
        vatRatePct: r.vatRatePct,
        vatAmount: r.vatAmount,
        isReturn: false,
      })),
      ...fullBikri.filteredReturns.map((ret) => ({
        dateBs: formatBsShort(ret.date).replace(' BS', ''),
        dateAd: ret.date,
        invoiceNo: `${ret.creditNoteNo} (Return: ${ret.invoiceNo})`,
        buyerName: ret.customerName,
        buyerPan: customerPanMap.get(ret.customerName.trim().toLowerCase()) || '',
        totalSales: -ret.totalRefund,
        exemptSales: ret.taxAmount > 0 ? 0 : -ret.subtotal,
        taxableSales: ret.taxAmount > 0 ? -ret.subtotal : 0,
        vatRatePct:
          ret.taxAmount > 0 && ret.subtotal > 0 ? (ret.taxAmount / ret.subtotal) * 100 : 0,
        vatAmount: -ret.taxAmount,
        isReturn: true,
      })),
    ];

    const kharidExportRows = [
      ...fullKharid.rows.map((r) => ({ ...r, isReturn: false })),
      ...fullKharid.filteredPurchaseReturns.map((ret) => ({
        dateBs: formatBsShort(ret.date).replace(' BS', ''),
        dateAd: ret.date,
        poNo: ret.poNo ? `${ret.debitNoteNo} (Return: ${ret.poNo})` : ret.debitNoteNo,
        supplierName: ret.supplierName,
        supplierPan: supplierPanMap.get(ret.supplierName.trim().toLowerCase()) || '',
        totalPurchase: -ret.totalRefund,
        exemptPurchase: ret.taxAmount > 0 ? 0 : -ret.subtotal,
        taxablePurchase: ret.taxAmount > 0 ? -ret.subtotal : 0,
        vatRatePct:
          ret.taxAmount > 0 && ret.subtotal > 0 ? (ret.taxAmount / ret.subtotal) * 100 : 0,
        inputVat: -ret.taxAmount,
        paymentStatus: `Debit Note (${ret.refundMethod})`,
        isReturn: true,
      })),
    ];

    exportIrdComplianceWorkbook({
      shopName,
      panVatNo: billTemplate.panVatNo || '',
      fiscalYear: activeFyLabel,
      periodLabel,
      inputVatModeLabel,
      bikriRows: bikriExportRows,
      kharidRows: kharidExportRows,
    });
    onNotify(
      t(
        'IRD कम्पलायन्स प्याक (.xlsx) डाउनलोड भयो (VAT Summary, Bikri Khata, Kharid Khata)।',
        'Downloaded IRD Compliance Pack (.xlsx) with VAT Summary, Bikri Khata & Kharid Khata.'
      )
    );
  };

  const handleExportActiveCsv = () => {
    const safeFy = activeFyLabel.replace('/', '-');
    if (tab === 'kharid') {
      const kharidFiltered = computeKharidData(
        rangePurchases,
        supplierPanMap,
        inputVatMode,
        effectiveVatPct,
        searchQuery,
        rangePurchaseReturns
      );
      exportSheetFile(
        `IRD_Kharid_Khata_${safeFy}`,
        [
          'Date (BS)',
          'Date (AD)',
          'PO / Bill / DN No',
          'Supplier Name',
          'Supplier PAN',
          'Total Purchase (NRS)',
          'Non-Taxable / Non-VAT (NRS)',
          'Taxable Purchase (NRS)',
          'VAT Rate (%)',
          'Input VAT (NRS)',
          'Payment Status',
        ],
        [
          ...kharidFiltered.rows.map((r) => [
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
          ]),
          ...kharidFiltered.filteredPurchaseReturns.map((ret) => [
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
          ]),
          [
            'NET TOTAL',
            '',
            '',
            '',
            '',
            Number(kharidFiltered.totals.netTotal.toFixed(2)),
            Number(kharidFiltered.totals.netExempt.toFixed(2)),
            Number(kharidFiltered.totals.netTaxable.toFixed(2)),
            '',
            Number(kharidFiltered.totals.netInputVat.toFixed(2)),
            '',
          ],
        ],
        'csv'
      );
    } else if (tab === 'reconcile') {
      exportSheetFile(
        `IRD_VAT_Reconciliation_${safeFy}`,
        ['Line Item', 'Amount (NRS)', 'Note'],
        [
          ['Gross Sales Total', Number(fullBikri.totals.grossTotal.toFixed(2)), `${fullBikri.rows.length} invoices`],
          ['Less: Sales Returns / Credit Notes', Number((-fullBikri.totals.retTotal).toFixed(2)), `${fullBikri.filteredReturns.length} credit notes`],
          ['Net Non-Taxable / Exempt Sales', Number(fullBikri.totals.netExempt.toFixed(2)), '0% VAT'],
          ['Net Taxable Sales', Number(fullBikri.totals.netTaxable.toFixed(2)), 'Taxable base'],
          ['Net Output VAT', Number(fullBikri.totals.netVat.toFixed(2)), 'Collected VAT'],
          ['Gross Purchases Total', Number(fullKharid.totals.grossTotal.toFixed(2)), `${fullKharid.rows.length} bills`],
          ['Less: Purchase Returns / Debit Notes', Number((-fullKharid.totals.retTotal).toFixed(2)), `${fullKharid.filteredPurchaseReturns.length} debit notes`],
          ['Net Non-Taxable / Non-VAT Purchases', Number(fullKharid.totals.netExempt.toFixed(2)), 'No VAT claimable'],
          ['Net Taxable Purchases', Number(fullKharid.totals.netTaxable.toFixed(2)), 'Taxable base'],
          ['Net Input VAT Credit', Number(fullKharid.totals.netInputVat.toFixed(2)), inputVatModeLabel],
          [
            netVatPayable >= 0 ? 'Net VAT Payable' : 'Net VAT Credit Receivable',
            Number(netVatPayable.toFixed(2)),
            'Output VAT - Input VAT',
          ],
        ],
        'csv'
      );
    } else {
      const bikriFiltered = computeBikriData(
        rangeSales,
        rangeSalesReturns,
        customerPanMap,
        vatFilter,
        searchQuery
      );
      const rows: (string | number)[][] = bikriFiltered.rows.map((r) => [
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
      for (const ret of bikriFiltered.filteredReturns) {
        rows.push([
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
      rows.push([
        'NET TOTAL',
        '',
        '',
        '',
        '',
        Number(bikriFiltered.totals.netTotal.toFixed(2)),
        Number(bikriFiltered.totals.netExempt.toFixed(2)),
        Number(bikriFiltered.totals.netTaxable.toFixed(2)),
        '',
        Number(bikriFiltered.totals.netVat.toFixed(2)),
      ]);
      exportSheetFile(
        `IRD_Bikri_Khata_${safeFy}`,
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
        rows,
        'csv'
      );
    }
    onNotify(t('CSV फाइल डाउनलोड भयो।', 'CSV file exported.'));
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50 print:bg-white print:overflow-visible">
      <div className="max-w-[1440px] mx-auto p-3 sm:p-5 space-y-4 print:p-0">
        {/* Missing PAN/VAT Banner */}
        {!billTemplate.panVatNo?.trim() && (
          <div className="no-print bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {t(
                  'आधिकारिक बिक्री/खरिद खाता प्रिन्ट र Excel एक्सपोर्टका लागि पसलको ९-अंकको PAN/VAT नम्बर सेट गर्नुहोस्।',
                  'Set your shop’s 9-digit PAN/VAT number in Bill Designer for official IRD Annex headers and exports.'
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenBillDesigner}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-amber-300 hover:bg-amber-100 rounded text-[11px] font-semibold text-amber-900 shrink-0"
            >
              <Settings className="w-3 h-3" />
              {t('बिल डिजाइनर खोल्नुहोस्', 'Open Bill Designer')}
            </button>
          </div>
        )}

        {/* Primary Header & Compliance Action Bar */}
        <div className="no-print bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-md bg-[#e8f4ed] text-[#107c41] flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  {t(
                    'IRD नेपाल बिक्री तथा खरिद खाता (Bikri / Kharid Khata)',
                    'IRD Nepal Sales & Purchase Register (Bikri / Kharid Khata)'
                  )}
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  {t('पसल:', 'Shop:')} <span className="font-medium text-slate-700">{shopName}</span>
                  {' · '}
                  PAN/VAT:{' '}
                  <span className="font-mono font-medium text-slate-700">
                    {billTemplate.panVatNo || '—'}
                  </span>
                  {' · '}
                  {t('VAT दर:', 'VAT Rate:')}{' '}
                  <span className="font-mono font-medium text-slate-700">{effectiveVatPct}%</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={handleExportActiveCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
              >
                <FileText className="w-3.5 h-3.5" />
                {t('CSV निर्यात', 'Export CSV')}
              </button>
              <button
                type="button"
                onClick={handleExportCompliancePack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#0d6835] bg-[#e8f4ed] border border-[#b9dfc9] hover:bg-[#d7ebdf] rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                {t('कम्पलायन्स प्याक (.xlsx)', 'Compliance Pack (.xlsx)')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('A4 प्रिन्ट', 'Print A4')}
              </button>
            </div>
          </div>

          {/* Register Tabs + Search + Mode Controls */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-md">
              <button
                type="button"
                onClick={() => setTab('bikri')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                  tab === 'bikri'
                    ? 'bg-white text-[#0d6835] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {t('बिक्री खाता', 'Bikri Khata')}
                <span className="font-mono text-[10.5px] opacity-75">({fullBikri.rows.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('kharid')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                  tab === 'kharid'
                    ? 'bg-white text-[#0d6835] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {t('खरिद खाता', 'Kharid Khata')}
                <span className="font-mono text-[10.5px] opacity-75">({fullKharid.rows.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('reconcile')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                  tab === 'reconcile'
                    ? 'bg-white text-[#0d6835] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
                {t('VAT मिलान', 'VAT Summary')}
              </button>
              <button
                type="button"
                onClick={() => setTab('tds')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                  tab === 'tds'
                    ? 'bg-white text-[#0d6835] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('TDS र दाखिला', 'TDS & Filings')}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {tab === 'bikri' && (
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
              )}

              {(tab === 'kharid' || tab === 'reconcile') && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                  <span>{t('इनपुट VAT:', 'Input VAT:')}</span>
                  <select
                    value={inputVatMode}
                    onChange={(e) => setInputVatMode(e.target.value as InputVatMode)}
                    className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-slate-800 outline-none focus:border-[#107c41]"
                  >
                    <option value="none">{t('Non-VAT (०%)', 'Non-VAT / None (0%)')}</option>
                    <option value="inclusive">
                      {t(`${effectiveVatPct}% समावेश (Inclusive)`, `${effectiveVatPct}% VAT Inclusive`)}
                    </option>
                    <option value="exclusive">
                      {t(`${effectiveVatPct}% अतिरिक्त (Exclusive)`, `${effectiveVatPct}% VAT Exclusive`)}
                    </option>
                  </select>
                </label>
              )}

              {tab !== 'reconcile' && tab !== 'tds' && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('बिल, नाम वा PAN खोज्नुहोस्...', 'Search bill, party, PAN...')}
                    className="pl-8 pr-7 py-1.5 w-48 sm:w-56 bg-slate-50 border border-slate-200 rounded-md text-xs outline-none focus:bg-white focus:border-[#107c41]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t('खोज हटाउनुहोस्', 'Clear search')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Fiscal Year, BS Month & Dual Date Picker Row */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => applyFiscalPeriod(currentFy, 0)}
                className={`px-2.5 py-1.5 rounded-md border font-medium transition-colors ${
                  selectedFy === currentFy && selectedBsMonth === 0
                    ? 'bg-[#e8f4ed] border-[#b9dfc9] text-[#0d6835]'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t(`चालु आ.व. ${currentFy}`, `FY ${currentFy}`)}
              </button>
              <button
                type="button"
                onClick={() => applyFiscalPeriod(previousFy, 0)}
                className={`px-2.5 py-1.5 rounded-md border font-medium transition-colors ${
                  selectedFy === previousFy && selectedBsMonth === 0
                    ? 'bg-[#e8f4ed] border-[#b9dfc9] text-[#0d6835]'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t(`गत आ.व. ${previousFy}`, `FY ${previousFy}`)}
              </button>
              <button
                type="button"
                onClick={() => applyFiscalPeriod('', 0)}
                className={`px-2.5 py-1.5 rounded-md border font-medium transition-colors ${
                  !startDate && !endDate
                    ? 'bg-[#e8f4ed] border-[#b9dfc9] text-[#0d6835]'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t('सम्पूर्ण', 'All Time')}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={selectedFy}
                onChange={(e) => applyFiscalPeriod(e.target.value, e.target.value ? selectedBsMonth : 0)}
                aria-label={t('आर्थिक वर्ष', 'Fiscal Year')}
                className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md font-mono text-slate-700 outline-none focus:border-[#107c41]"
              >
                <option value="">{t('आ.व. छान्नुहोस्', 'Select FY')}</option>
                {fyOptions.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </select>

              <select
                value={selectedBsMonth}
                disabled={!selectedFy}
                onChange={(e) => applyFiscalPeriod(selectedFy || currentFy, Number(e.target.value))}
                aria-label={t('नेपाली महिना', 'BS Month')}
                className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-slate-700 outline-none focus:border-[#107c41] disabled:opacity-50"
              >
                <option value={0}>{t('पुरा वर्ष (साउन–असार)', 'Full FY (Shrawan–Ashadh)')}</option>
                {FY_MONTH_ORDER.map((m) => (
                  <option key={m} value={m}>
                    {lang === 'ne' ? `${BS_MONTHS_NE[m - 1]} (${BS_MONTHS[m - 1]})` : `${BS_MONTHS[m - 1]} (${BS_MONTHS_NE[m - 1]})`}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              <span className="text-[11px] text-slate-500">{t('देखि:', 'From:')}</span>
              <DualDatePicker
                value={startDate}
                onChange={(v) => {
                  setStartDate(v);
                  setSelectedBsMonth(0);
                }}
                compact
              />
              <span className="text-[11px] text-slate-500">{t('सम्म:', 'To:')}</span>
              <DualDatePicker
                value={endDate}
                onChange={(v) => {
                  setEndDate(v);
                  setSelectedBsMonth(0);
                }}
                compact
              />
            </div>
          </div>
        </div>

        {/* Active Content */}
        {tab === 'bikri' || tab === 'kharid' ? (
          <IrdRegisterView
            mode={tab}
            shopName={shopName}
            currency={currency}
            taxRate={taxRate}
            fiscalYear={activeFyLabel}
            startDate={startDate}
            endDate={endDate}
            billTemplate={billTemplate}
            sales={rangeSales}
            purchases={rangePurchases}
            salesReturns={rangeSalesReturns}
            purchaseReturns={rangePurchaseReturns}
            customers={customers}
            suppliers={suppliers}
            hideControls
            inputVatMode={inputVatMode}
            onInputVatModeChange={setInputVatMode}
            vatFilter={vatFilter}
            onVatFilterChange={setVatFilter}
            searchQuery={searchQuery}
          />
        ) : (
          <div className="space-y-4">
            {/* Print header for Reconciliation tab */}
            <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-4 text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                {t('नेपाल सरकार · आन्तरिक राजस्व विभाग (सारांश)', 'Government of Nepal · Inland Revenue Department Summary')}
              </div>
              <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                {t('VAT मिलान तथा अनुपालन सारांश', 'VAT Reconciliation & Compliance Summary')}
              </h2>
              <div className="text-xs text-slate-700 mt-1 flex flex-wrap justify-center gap-x-5 gap-y-0.5 font-medium">
                <span>{t('करदाता / पसल:', 'Taxpayer / Shop:')} {shopName}</span>
                <span>PAN/VAT: {billTemplate.panVatNo || '—'}</span>
                <span>{t('आर्थिक वर्ष:', 'Fiscal Year:')} {activeFyLabel}</span>
                <span>{t('अवधि:', 'Period:')} {periodLabel}</span>
              </div>
            </div>

            {/* Highlight cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] text-slate-500 font-medium">
                  {t('खुद आउटपुट VAT (बिक्री खाता)', 'Net Output VAT (Bikri Khata)')}
                </div>
                <div className="text-xl font-mono font-bold text-[#0d6835] mt-1 tabular-nums">
                  {formatMoney(fullBikri.totals.netVat, currency)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                  {t('करयोग्य:', 'Taxable:')} {formatMoney(fullBikri.totals.netTaxable, currency)}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-[11px] text-slate-500 font-medium">
                  {t('इनपुट VAT क्रेडिट (खरिद खाता)', 'Input VAT Credit (Kharid Khata)')}
                </div>
                <div className="text-xl font-mono font-bold text-blue-700 mt-1 tabular-nums">
                  {formatMoney(fullKharid.totals.inputVat, currency)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {inputVatModeLabel}
                </div>
              </div>

              <div
                className={`border rounded-lg p-4 ${
                  netVatPayable >= 0
                    ? 'bg-amber-50/80 border-amber-200'
                    : 'bg-[#f6fbf8] border-[#cde6d7]'
                }`}
              >
                <div className="text-[11px] font-semibold text-slate-700">
                  {netVatPayable >= 0
                    ? t('तिर्नु पर्ने खुद VAT (Payable)', 'Net VAT Payable to IRD')
                    : t('VAT क्रेडिट बाँकी (Carry Forward)', 'Net VAT Credit Receivable')}
                </div>
                <div
                  className={`text-xl font-mono font-bold mt-1 tabular-nums ${
                    netVatPayable >= 0 ? 'text-amber-900' : 'text-[#0d6835]'
                  }`}
                >
                  {formatMoney(Math.abs(netVatPayable), currency)}
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  {t('आउटपुट VAT − इनपुट VAT क्रेडिट', 'Output VAT minus Input VAT Credit')}
                </div>
              </div>
            </div>

            {/* Side-by-side Annex Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800 flex items-center justify-between">
                  <span>{t('बिक्री खाता सारांश (Output Tax)', 'Bikri Khata Summary (Output Tax)')}</span>
                  <span className="font-mono font-normal text-slate-500">{fullBikri.rows.length} {t('बिल', 'invoices')}</span>
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">{t('जम्मा बिक्री (Gross)', 'Gross Sales')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">{formatMoney(fullBikri.totals.grossTotal, currency)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-red-700">{t('घटाउने: बिक्री फिर्ता / क्रेडिट नोट', 'Less: Sales Returns / Credit Notes')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700">−{formatMoney(fullBikri.totals.retTotal, currency)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">{t('कर छुट / गैर-करयोग्य बिक्री', 'Net Non-Taxable / Exempt Sales')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(fullBikri.totals.netExempt, currency)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">{t('खुद करयोग्य बिक्री (Base Value)', 'Net Taxable Sales (Base Value)')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(fullBikri.totals.netTaxable, currency)}</td>
                    </tr>
                    <tr className="bg-[#f6fbf8] font-bold">
                      <td className="px-4 py-2.5 text-[#0d6835]">{t('खुद आउटपुट VAT', 'Net Output VAT')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#0d6835]">{formatMoney(fullBikri.totals.netVat, currency)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800 flex items-center justify-between">
                  <span>{t('खरिद खाता सारांश (Input Tax)', 'Kharid Khata Summary (Input Tax)')}</span>
                  <span className="font-mono font-normal text-slate-500">{fullKharid.rows.length} {t('बिल', 'bills')}</span>
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">{t('जम्मा खरिद (Gross)', 'Gross Purchases')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">{formatMoney(fullKharid.totals.grossTotal, currency)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-red-700">{t('घटाउने: खरिद फिर्ता / डेबिट नोट', 'Less: Purchase Returns / Debit Notes')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700">−{formatMoney(fullKharid.totals.retTotal, currency)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">{t('खुद गैर-करयोग्य / Non-VAT खरिद', 'Net Non-Taxable / Non-VAT Purchases')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(fullKharid.totals.netExempt, currency)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">{t('खुद करयोग्य खरिद (Base Value)', 'Net Taxable Purchases (Base Value)')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatMoney(fullKharid.totals.netTaxable, currency)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 text-slate-600">{t('इनपुट VAT गणना विधि', 'Input VAT Calculation Mode')}</td>
                      <td className="px-4 py-2.5 text-right text-slate-700 font-medium">{inputVatModeLabel}</td>
                    </tr>
                    <tr className="bg-blue-50/70 font-bold">
                      <td className="px-4 py-2.5 text-blue-800">{t('खुद इनपुट VAT क्रेडिट', 'Net Input VAT Credit')}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-blue-800">{formatMoney(fullKharid.totals.netInputVat, currency)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Audit Checks */}
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-3">
                {t('दाखिला पूर्व लेखा परीक्षण (Compliance Readiness)', 'Pre-Filing Audit Checks')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">{t('रद्द बिक्री / खरिद बिलहरू', 'Excluded Voided / Cancelled')}</div>
                  <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                    {voidedSalesStats.count} {t('बिक्री', 'sales')} · {cancelledPurchaseCount} {t('खरिद', 'POs')}
                  </div>
                  {voidedSalesStats.total > 0 && (
                    <div className="text-[10.5px] text-slate-500 mt-0.5 font-mono">
                      {formatMoney(voidedSalesStats.total, currency)} {t('छोडिएको', 'excluded')}
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">{t('ग्राहक PAN विवरण', 'Buyer 9-Digit PAN Coverage')}</div>
                  <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                    {panCoverage.buyerWithPan} / {panCoverage.buyerTotal} {t('बिल', 'invoices')}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">{t('आपूर्तिकर्ता PAN विवरण', 'Supplier 9-Digit PAN Coverage')}</div>
                  <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                    {panCoverage.supplierWithPan} / {panCoverage.supplierTotal} {t('बिल', 'bills')}
                  </div>
                </div>
              </div>
              <p className="text-[10.5px] text-slate-500 mt-3">
                {t(
                  'आन्तरिक राजस्व विभाग (ird.gov.np) मा VAT विवरण दाखिला गर्नु अघि कृपया आफ्ना कर बीजकहरू र इनपुट VAT दाबीहरू दर्तावाल लेखापालसँग रुजु गर्नुहोस्।',
                  'Before filing VAT returns at ird.gov.np, verify all tax invoices, credit notes, and supplier VAT claims with your registered accountant or auditor.'
                )}
              </p>
            </div>
          </div>
        )}

        {tab === 'tds' && onCreateTdsEntry && onDeleteTdsEntry && onCreateTaxPayment && onDeleteTaxPayment && (
          <TdsFilingsPanel
            currency={currency}
            selectedFy={selectedFy}
            netVatPayable={netVatPayable}
            tdsEntries={tdsEntries}
            taxPayments={taxPayments}
            onCreateTdsEntry={onCreateTdsEntry}
            onDeleteTdsEntry={onDeleteTdsEntry}
            onCreateTaxPayment={onCreateTaxPayment}
            onDeleteTaxPayment={onDeleteTaxPayment}
            onNotify={onNotify}
          />
        )}
      </div>
    </div>
  );
}
