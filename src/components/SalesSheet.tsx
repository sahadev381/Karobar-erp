import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Printer,
  X,
  Trash2,
  ScanBarcode,
  AlertCircle,
  Camera,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import {
  Account,
  BillTemplate,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  PAYMENT_METHODS,
  PRICE_TIERS,
  PaymentMethod,
  PriceTier,
  Product,
  REFUND_METHODS,
  RefundMethod,
  SALE_STATUSES,
  Sale,
  SalesReturn,
  SalesReturnItem,
  SaleStatus,
  createDefaultBillTemplate,
  formatMoney,
  getExpiryStatus,
  getProductPriceForTier,
  todayIso,
} from '../types/erp';
import { MultiSaleHeaderInput, MultiSaleLineInput, SalesReturnInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { formatDisplayDate } from '../lib/nepaliDate';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';
import { BillPreview } from './BillPreview';
import { CameraQrScannerModal } from './CameraQrScannerModal';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface SalesSheetProps {
  currency: CurrencyCode;
  shopName: string;
  dateMode?: DateDisplayMode;
  sales: Sale[];
  salesReturns?: SalesReturn[];
  products: Product[];
  customers: Customer[];
  accounts?: Account[];
  billTemplate?: BillTemplate;
  onUpdateSaleStatus: (sale: Sale, status: SaleStatus, paymentMethod: PaymentMethod) => Promise<void>;
  onDeleteSale: (sale: Sale) => Promise<void>;
  onCreateSalesReturn?: (
    input: SalesReturnInput,
    opts: { linkedCustomer?: Customer; linkedAccount?: Account }
  ) => Promise<void>;
  onDeleteSalesReturn?: (ret: SalesReturn) => Promise<void>;
  onOpenNewSale: () => void;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

export function SalesSheet({
  currency,
  shopName,
  dateMode = 'ad_bs',
  sales,
  salesReturns = [],
  customers,
  accounts = [],
  billTemplate,
  onUpdateSaleStatus,
  onDeleteSale,
  onCreateSalesReturn,
  onDeleteSalesReturn,
  onOpenNewSale,
  onActiveCellChange,
}: SalesSheetProps) {
  const { t } = useLanguage();
  const effectiveTemplate = billTemplate ?? createDefaultBillTemplate(shopName);
  const [activeTab, setActiveTab] = useState<'invoices' | 'returns'>('invoices');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SaleStatus>('all');
  const [receiptInvoiceNo, setReceiptInvoiceNo] = useState<string | null>(null);
  const [returnInvoiceNo, setReturnInvoiceNo] = useState<string | null>(null);
  const [previewPaper, setPreviewPaper] = useState<'A4' | '80mm' | '58mm' | null>(null);
  const [compactThermal, setCompactThermal] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.invoiceNo.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.sku.toLowerCase().includes(q) ||
        s.productName.toLowerCase().includes(q)
      );
    });
  }, [sales, search, statusFilter]);

  const receiptLines = useMemo(
    () => (receiptInvoiceNo ? sales.filter((s) => s.invoiceNo === receiptInvoiceNo) : []),
    [sales, receiptInvoiceNo]
  );

  const returnInvoiceLines = useMemo(
    () => (returnInvoiceNo ? sales.filter((s) => s.invoiceNo === returnInvoiceNo && s.status !== 'Voided') : []),
    [sales, returnInvoiceNo]
  );

  const filteredReturns = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return salesReturns;
    return salesReturns.filter(
      (r) =>
        r.creditNoteNo.toLowerCase().includes(q) ||
        r.invoiceNo.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
    );
  }, [salesReturns, search]);

  const labelSaleStatus = (s: SaleStatus) => {
    switch (s) {
      case 'Paid':
        return t('तिरेको', 'Paid');
      case 'Partial':
        return t('आंशिक', 'Partial');
      case 'Pending':
        return t('बाँकी', 'Pending');
      case 'Voided':
        return t('रद्द', 'Voided');
    }
  };

  const columns: GridColumn<Sale>[] = useMemo(
    () => [
      { key: 'invoiceNo', header: t('बिल #', 'Invoice #'), mono: true, getValue: (r) => r.invoiceNo },
      {
        key: 'date',
        header: dateMode === 'bs' ? t('मिति (BS)', 'Date (BS)') : t('मिति', 'Date'),
        mono: true,
        getValue: (r) => formatDisplayDate(r.date, dateMode),
      },
      {
        key: 'customerName',
        header: t('ग्राहक', 'Customer'),
        getValue: (r) => r.customerName,
        summary: (rows) => `${rows.filter((x) => x.status !== 'Voided').length} ${t('सक्रिय', 'active')}`,
      },
      { key: 'sku', header: 'SKU', mono: true, getValue: (r) => r.sku },
      { key: 'productName', header: t('सामान', 'Product'), getValue: (r) => r.productName },
      {
        key: 'qty',
        header: t('परिमाण', 'Qty'),
        mono: true,
        align: 'right',
        getValue: (r) => r.qty,
        summary: (rows) => rows.filter((x) => x.status !== 'Voided').reduce((a, x) => a + x.qty, 0),
      },
      {
        key: 'unitPrice',
        header: t('दर', 'Unit Price'),
        mono: true,
        align: 'right',
        getValue: (r) => r.unitPrice,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'discount',
        header: t('छुट', 'Discount'),
        mono: true,
        align: 'right',
        getValue: (r) => r.discount,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'taxAmount',
        header: t('भ्याट / कर', 'Tax'),
        mono: true,
        align: 'right',
        getValue: (r) => r.taxAmount,
        format: (v) => formatMoney(Number(v), currency),
      },
      {
        key: 'totalAmount',
        header: t('जम्मा', 'Total'),
        mono: true,
        align: 'right',
        getValue: (r) => r.totalAmount,
        format: (v, row) => (
          <span className={row.status === 'Voided' ? 'line-through text-slate-400' : 'font-semibold text-slate-900'}>
            {formatMoney(Number(v), currency)}
          </span>
        ),
        formulaHint: (r) => `=(F${r}*G${r})-H${r}+I${r}`,
        summary: (rows) =>
          formatMoney(
            rows.filter((x) => x.status !== 'Voided').reduce((a, x) => a + x.totalAmount, 0),
            currency
          ),
      },
      {
        key: 'grossProfit',
        header: t('कुल नाफा', 'Gross Profit'),
        mono: true,
        align: 'right',
        getValue: (r) => r.grossProfit,
        format: (v, row) => (
          <span className={row.status === 'Voided' ? 'text-slate-400' : Number(v) >= 0 ? 'text-[#107c41]' : 'text-red-700'}>
            {formatMoney(Number(v), currency)}
          </span>
        ),
        summary: (rows) =>
          formatMoney(
            rows.filter((x) => x.status !== 'Voided').reduce((a, x) => a + x.grossProfit, 0),
            currency
          ),
      },
      {
        key: 'paymentMethod',
        header: t('भुक्तानी', 'Payment'),
        editable: true,
        type: 'select',
        options: PAYMENT_METHODS,
        getValue: (r) => r.paymentMethod,
      },
      {
        key: 'status',
        header: t('अवस्था', 'Status'),
        editable: true,
        type: 'select',
        options: SALE_STATUSES,
        align: 'center',
        getValue: (r) => r.status,
        format: (v) => {
          const s = String(v) as SaleStatus;
          const cls =
            s === 'Paid'
              ? 'text-emerald-700 font-medium'
              : s === 'Voided'
              ? 'text-red-700 font-medium'
              : 'text-amber-700 font-medium';
          return <span className={`text-xs ${cls}`}>{labelSaleStatus(s)}</span>;
        },
      },
    ],
    [currency, dateMode, t]
  );

  const handleEditCell = async (row: Sale, key: string, nextValue: string) => {
    if (row.status === 'Voided') return;
    if (key === 'status') {
      await onUpdateSaleStatus(row, nextValue as SaleStatus, row.paymentMethod);
    } else if (key === 'paymentMethod') {
      await onUpdateSaleStatus(row, row.status, nextValue as PaymentMethod);
    }
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    exportSheetFile(
      'Sales',
      ['Invoice No', 'Date (AD)', 'Date (BS)', 'Customer', 'SKU', 'Product', 'Qty', 'Unit Price', 'Discount', 'Tax', 'Total', 'Gross Profit', 'Payment', 'Status'],
      filtered.map((s) => [
        s.invoiceNo,
        s.date,
        formatDisplayDate(s.date, 'bs'),
        s.customerName,
        s.sku,
        s.productName,
        s.qty,
        s.unitPrice,
        s.discount,
        s.taxAmount,
        s.totalAmount,
        s.grossProfit,
        s.paymentMethod,
        s.status,
      ]),
      format
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('invoices')}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'invoices' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('बिक्री बिलहरू', 'Sales Invoices')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('returns')}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'returns' ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('बिक्री फिर्ता / क्रेडिट नोट', 'Returns / Credit Notes')} ({salesReturns.length})
            </button>
          </div>
          <div className="relative flex-1 sm:flex-none min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'invoices'
                  ? t('बिल, ग्राहक, SKU खोज्नुहोस्...', 'Search invoice, customer, SKU...')
                  : t('क्रेडिट नोट, बिल खोज्नुहोस्...', 'Search credit note, invoice...')
              }
              className="pl-8 pr-3 py-1.5 w-full sm:w-56 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          {activeTab === 'invoices' && (
            <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs overflow-x-auto max-w-full">
              {(['all', ...SALE_STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? t('सबै', 'All') : labelSaleStatus(st)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'invoices' && (
            <>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onOpenNewSale}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('नयाँ बिक्री बिल', 'New Sale')}
          </button>
        </div>
      </div>

      {activeTab === 'invoices' ? (
        <SpreadsheetGrid
          rows={filtered}
          columns={columns}
          onEditCell={handleEditCell}
          onDeleteRow={(row) => {
            onDeleteSale(row);
          }}
          rowActions={(row) => (
            <div className="inline-flex items-center gap-0.5">
              {onCreateSalesReturn && row.status !== 'Voided' && (
                <button
                  type="button"
                  onClick={() => setReturnInvoiceNo(row.invoiceNo)}
                  title={t('बिक्री फिर्ता / क्रेडिट नोट', 'Sales return / Credit Note')}
                  aria-label={t('बिक्री फिर्ता', 'Sales return')}
                  className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setReceiptInvoiceNo(row.invoiceNo)}
                title={t('प्रिन्ट बिल हेर्नुहोस्', 'View printable multi-item bill')}
                aria-label={t('बिल हेर्नुहोस्', 'View bill')}
                className="p-1.5 text-slate-400 hover:text-[#107c41] hover:bg-[#e6f4ec] rounded transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          onActiveCellChange={onActiveCellChange}
          emptyTitle={t('कुनै बिक्री अभिलेख छैन', 'No sales recorded yet')}
          emptyDescription={t(
            'स्टक घटाउन, उधारो ट्र्याक गर्न, भ्याट र नाफा हिसाब गर्न नयाँ बिक्री बिल बनाउनुहोस्।',
            'Create a multi-item sale invoice to deduct stock, track Udhaaro dues, calculate VAT and gross profit, and update your Daybook.'
          )}
          emptyAction={
            <button
              type="button"
              onClick={onOpenNewSale}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              {t('पहिलो बिक्री दर्ता गर्नुहोस्', 'Record First Sale')}
            </button>
          }
        />
      ) : (
        <div className="flex-1 overflow-auto">
          {filteredReturns.length === 0 ? (
            <div className="h-full flex items-center justify-center p-10 text-center">
              <div className="max-w-sm">
                <RotateCcw className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900">
                  {t('कुनै बिक्री फिर्ता अभिलेख छैन', 'No sales returns recorded yet')}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {t(
                    'बिक्री बिलहरू ट्याबमा गएर बिल छेउको फिर्ता आइकन क्लिक गरी क्रेडिट नोट जारी गर्नुहोस्।',
                    'Switch to Sales Invoices and click the return icon next to any bill to issue a Credit Note, restore stock, and adjust Udhaaro or cash.'
                  )}
                </p>
              </div>
            </div>
          ) : (
            <table className="w-full min-w-[820px] border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">{t('क्रेडिट नोट #', 'Credit Note #')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('मिति', 'Date')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('मूल बिल #', 'Orig. Invoice')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('ग्राहक', 'Customer')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('फिर्ता सामान', 'Returned Items')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('फिर्ता माध्यम', 'Refund Method')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('कारण', 'Reason')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('जम्मा फिर्ता', 'Total Refund')}</th>
                  <th className="w-12 px-2 py-2 text-center font-semibold">{t('मेटाउने', 'Del')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredReturns.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono font-semibold text-rose-700 whitespace-nowrap">{r.creditNoteNo}</td>
                    <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(r.date, dateMode)}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">{r.invoiceNo}</td>
                    <td className="px-3 py-2 text-slate-900">{r.customerName}</td>
                    <td className="px-3 py-2 text-slate-600 max-w-[220px] truncate">
                      {r.items.map((it) => `${it.productName} ×${it.qty}`).join(', ')}
                    </td>
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                      {r.refundMethod}
                      {r.accountName ? ` · ${r.accountName}` : ''}
                    </td>
                    <td className="px-3 py-2 text-slate-500 max-w-[160px] truncate">{r.reason || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                      {formatMoney(r.totalRefund, currency)}
                    </td>
                    <td className="px-2 py-1 text-center">
                      {onDeleteSalesReturn && (
                        <button
                          type="button"
                          onClick={() => onDeleteSalesReturn(r)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                          title={t('क्रेडिट नोट मेटाउनुहोस्', 'Delete credit note record')}
                          aria-label={t('क्रेडिट नोट मेटाउनुहोस्', 'Delete credit note')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100 border-t border-slate-300 font-semibold">
                <tr>
                  <td colSpan={7} className="px-3 py-2 text-slate-700">
                    {filteredReturns.length} {t('क्रेडिट नोट', filteredReturns.length === 1 ? 'credit note' : 'credit notes')}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">
                    {formatMoney(filteredReturns.reduce((a, r) => a + r.totalRefund, 0), currency)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      )}

      {receiptInvoiceNo && receiptLines.length > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-auto">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl overflow-hidden my-auto">
            <div className="no-print px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <span className="text-xs font-semibold text-slate-700">
                {t('बिल पूर्वावलोकन', 'Bill Preview')} · {receiptInvoiceNo} ({receiptLines.length} {t('सामान', receiptLines.length === 1 ? 'item' : 'items')})
              </span>
              <div className="flex items-center gap-2">
                <div className="inline-flex p-0.5 bg-slate-200/80 rounded text-[10.5px] font-semibold">
                  {(['A4', '80mm', '58mm'] as const).map((sz) => {
                    const active = (previewPaper ?? effectiveTemplate.paperSize) === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setPreviewPaper(sz)}
                        className={`px-2 py-0.5 rounded transition-colors ${
                          active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
                {(previewPaper ?? effectiveTemplate.paperSize) !== 'A4' && (
                  <label className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={compactThermal}
                      onChange={(e) => setCompactThermal(e.target.checked)}
                      className="accent-[#107c41]"
                    />
                    {t('कम्प्याक्ट', 'Compact')}
                  </label>
                )}
                <button type="button" onClick={() => setReceiptInvoiceNo(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-6 bg-slate-50 overflow-auto max-h-[75vh] print:p-0 print:bg-white print:max-h-none">
              <BillPreview
                template={{
                  ...effectiveTemplate,
                  paperSize: previewPaper ?? effectiveTemplate.paperSize,
                }}
                sales={receiptLines}
                customer={customers.find((c) => c.name === receiptLines[0].customerName)}
                currency={currency}
                dateMode={dateMode}
                compactThermal={compactThermal}
              />
            </div>
            <div className="no-print px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiptInvoiceNo(null)}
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
                {t('बिल प्रिन्ट गर्नुहोस्', 'Print Bill')}
              </button>
            </div>
          </div>
        </div>
      )}
      {returnInvoiceNo && returnInvoiceLines.length > 0 && onCreateSalesReturn && (
        <SalesReturnModal
          currency={currency}
          invoiceNo={returnInvoiceNo}
          lines={returnInvoiceLines}
          customers={customers}
          accounts={accounts}
          nextCreditNoteNo={`CN-${1001 + salesReturns.length}`}
          onSubmit={async (input, opts) => {
            await onCreateSalesReturn(input, opts);
            setReturnInvoiceNo(null);
            setActiveTab('returns');
          }}
          onClose={() => setReturnInvoiceNo(null)}
        />
      )}
    </div>
  );
}

interface SalesReturnModalProps {
  currency: CurrencyCode;
  invoiceNo: string;
  lines: Sale[];
  customers: Customer[];
  accounts: Account[];
  nextCreditNoteNo: string;
  onSubmit: (
    input: SalesReturnInput,
    opts: { linkedCustomer?: Customer; linkedAccount?: Account }
  ) => Promise<void>;
  onClose: () => void;
}

function SalesReturnModal({
  currency,
  invoiceNo,
  lines,
  customers,
  accounts,
  nextCreditNoteNo,
  onSubmit,
  onClose,
}: SalesReturnModalProps) {
  const { t } = useLanguage();
  const customerName = lines[0]?.customerName ?? 'Walk-in Customer';
  const linkedCustomer = customers.find((c) => c.name === customerName);

  const [creditNoteNo, setCreditNoteNo] = useState(nextCreditNoteNo);
  const [date, setDate] = useState(todayIso());
  const [refundMethod, setRefundMethod] = useState<RefundMethod>(
    linkedCustomer && linkedCustomer.balanceDue > 0 ? 'Adjust Udhaaro' : 'Cash'
  );
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const l of lines) initial[l.id] = l.qty;
    return initial;
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const computed = useMemo(() => {
    let subtotal = 0;
    let taxAmount = 0;
    const items: SalesReturnItem[] = [];
    for (const l of lines) {
      const rq = Math.min(l.qty, Math.max(0, Number(returnQtys[l.id]) || 0));
      if (rq <= 0) continue;
      const ratio = l.qty > 0 ? rq / l.qty : 0;
      const lineNetWithoutTax = Math.max(0, l.totalAmount - l.taxAmount);
      const retSub = Number((lineNetWithoutTax * ratio).toFixed(2));
      const retTax = Number((l.taxAmount * ratio).toFixed(2));
      subtotal += retSub;
      taxAmount += retTax;
      items.push({
        productId: l.productId,
        sku: l.sku,
        productName: l.productName,
        qty: rq,
        unitPrice: l.unitPrice,
        unitCost: l.unitCost,
        refundSubtotal: retSub,
      });
    }
    return {
      items,
      subtotal: Number(subtotal.toFixed(2)),
      taxAmount: Number(taxAmount.toFixed(2)),
      totalRefund: Number((subtotal + taxAmount).toFixed(2)),
    };
  }, [lines, returnQtys]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (computed.items.length === 0 || computed.totalRefund <= 0) {
      setErrorMsg('Enter return quantity for at least one item.');
      return;
    }
    const linkedAccount =
      refundMethod !== 'Adjust Udhaaro' ? accounts.find((a) => a.id === selectedAccountId) : undefined;
    setSaving(true);
    try {
      await onSubmit(
        {
          creditNoteNo: creditNoteNo.trim() || nextCreditNoteNo,
          invoiceNo,
          date,
          customerId: linkedCustomer?.id ?? '',
          customerName,
          items: computed.items,
          subtotal: computed.subtotal,
          taxAmount: computed.taxAmount,
          totalRefund: computed.totalRefund,
          refundMethod,
          accountName: linkedAccount?.name ?? '',
          reason: reason.trim(),
        },
        { linkedCustomer, linkedAccount }
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-3 sm:p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl overflow-hidden my-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-rose-50/70 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4 text-rose-700" />
              {t('बिक्री फिर्ता / क्रेडिट नोट', 'Sales Return / Credit Note')} · {invoiceNo}
            </h2>
            <p className="text-[11px] text-slate-600">
              {t(
                `स्टक स्वतः थपिन्छ र ${customerName} को उधारो समायोजन वा नगद/वालेट फिर्ता हुन्छ।`,
                `Restores stock automatically and adjusts ${customerName}'s Udhaaro or refunds cash/wallet.`
              )}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
          {errorMsg && (
            <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-md text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('क्रेडिट नोट #', 'Credit Note #')}</label>
              <input
                type="text"
                required
                value={creditNoteNo}
                onChange={(e) => setCreditNoteNo(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-rose-600 outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('फिर्ता मिति (BS / AD)', 'Return Date (BS / AD)')}</label>
              <DualDatePicker
                value={date}
                onChange={setDate}
                accent="rose"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('ग्राहक', 'Customer')}</label>
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-slate-800 truncate">
                {customerName}
                {linkedCustomer && linkedCustomer.balanceDue > 0
                  ? ` (Due ${formatMoney(linkedCustomer.balanceDue, currency)})`
                  : ''}
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">{t('सामान', 'Product')}</th>
                  <th className="px-2 py-2 text-right font-semibold w-20">{t('बिक्री परिमाण', 'Sold Qty')}</th>
                  <th className="px-2 py-2 text-right font-semibold w-24">{t('फिर्ता परिमाण', 'Return Qty')}</th>
                  <th className="px-3 py-2 text-right font-semibold w-28">{t('फिर्ता रकम', 'Refund')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {lines.map((l) => {
                  const rq = Math.min(l.qty, Math.max(0, Number(returnQtys[l.id]) || 0));
                  const ratio = l.qty > 0 ? rq / l.qty : 0;
                  return (
                    <tr key={l.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{l.productName}</div>
                        <div className="text-[11px] font-mono text-slate-400">{l.sku}</div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">{l.qty}</td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max={l.qty}
                          value={returnQtys[l.id] ?? 0}
                          onChange={(e) =>
                            setReturnQtys((prev) => ({
                              ...prev,
                              [l.id]: Math.min(l.qty, Math.max(0, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-full px-2 py-1 text-right font-mono tabular-nums border border-slate-200 rounded focus:border-rose-600 outline-none"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-rose-700">
                        {formatMoney(l.totalAmount * ratio, currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('फिर्ता माध्यम', 'Refund Method')}</label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as RefundMethod)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white focus:border-rose-600 outline-none"
              >
                {REFUND_METHODS.map((rm) => (
                  <option key={rm} value={rm}>{rm}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('फिर्ता गर्ने खाता', 'Refund From Account')}</label>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                disabled={refundMethod === 'Adjust Udhaaro' || accounts.length === 0}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white disabled:bg-slate-100 focus:border-rose-600 outline-none"
              >
                {refundMethod === 'Adjust Udhaaro' ? (
                  <option value="">{t('ग्राहकको बाँकी उधारो घटाउनेछ', 'Reduces customer due balance')}</option>
                ) : accounts.length === 0 ? (
                  <option value="">{t('कुनै खाता जोडिएको छैन', 'No account linked')}</option>
                ) : (
                  accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.balance, currency)})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">{t('फिर्ता कारण / कैफियत', 'Return Reason / Notes')}</label>
              <input
                type="text"
                maxLength={240}
                placeholder={t('जस्तै: टुटफुट सामान, म्याद सकिएको ब्याच, साइज साट्ने...', 'e.g. Damaged item, expired batch, size exchange...')}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-rose-600 outline-none"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-1 font-mono tabular-nums text-xs">
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">{t('सामान उप-जम्मा', 'Items Subtotal')}</span>
              <span>{formatMoney(computed.subtotal, currency)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">{t('भ्याट फिर्ता', 'VAT Reversed')}</span>
              <span>{formatMoney(computed.taxAmount, currency)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-rose-700 pt-1.5 border-t border-slate-200">
              <span className="font-sans">{t('जम्मा क्रेडिट नोट फिर्ता', 'Total Credit Note Refund')}</span>
              <span>{formatMoney(computed.totalRefund, currency)}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
            >
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || computed.totalRefund <= 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-60 rounded-md"
            >
              {saving ? t('प्रक्रिया हुँदै...', 'Processing Return...') : t('फिर्ता पुष्टि र स्टक थप्नुहोस्', 'Confirm Return & Restore Stock')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DraftLine {
  uid: string;
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
  tier: PriceTier;
}

interface NewSaleModalProps {
  currency: CurrencyCode;
  defaultTaxRate: number;
  defaultPriceTier?: PriceTier;
  preventOutOfStock?: boolean;
  products: Product[];
  customers: Customer[];
  accounts?: Account[];
  nextInvoiceNo: string;
  onCreateMultiSale: (
    header: MultiSaleHeaderInput,
    lines: MultiSaleLineInput[],
    opts: { linkedCustomer?: Customer; linkedAccount?: Account }
  ) => Promise<void>;
  onClose: () => void;
}

function makeDraftLine(product: Product | undefined, tier: PriceTier): DraftLine {
  return {
    uid: Math.random().toString(36).slice(2, 9),
    productId: product?.id ?? '',
    sku: product?.sku ?? 'MANUAL',
    productName: product?.name ?? '',
    qty: 1,
    unitPrice: product ? getProductPriceForTier(product, tier) : 0,
    unitCost: product?.costPrice ?? 0,
    discount: 0,
    tier,
  };
}

export function NewSaleModal({
  currency,
  defaultTaxRate,
  defaultPriceTier = 'retail',
  preventOutOfStock = false,
  products,
  customers,
  accounts = [],
  nextInvoiceNo,
  onCreateMultiSale,
  onClose,
}: NewSaleModalProps) {
  const { t } = useLanguage();
  const [invoiceNo, setInvoiceNo] = useState(nextInvoiceNo);
  const [date, setDate] = useState(todayIso());
  const [selectedCustomer, setSelectedCustomer] = useState('Walk-in Customer');
  const [customCustomerName, setCustomCustomerName] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([makeDraftLine(products[0], defaultPriceTier)]);
  const [billDiscount, setBillDiscount] = useState(0);
  const [applyTax, setApplyTax] = useState(defaultTaxRate > 0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id ?? '');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [saving, setSaving] = useState(false);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const belowCostSummary = useMemo(() => {
    let count = 0;
    let totalLoss = 0;
    for (const l of lines) {
      if (l.unitCost <= 0 || l.qty <= 0) continue;
      const lineNet = Math.max(0, l.qty * l.unitPrice - l.discount);
      const effectiveRate = lineNet / l.qty;
      if (effectiveRate < l.unitCost) {
        count += 1;
        totalLoss += (l.unitCost - effectiveRate) * l.qty;
      }
    }
    return { count, totalLoss: Number(totalLoss.toFixed(2)) };
  }, [lines]);

  const grossSubtotal = lines.reduce((acc, l) => acc + Math.max(0, l.qty * l.unitPrice - l.discount), 0);
  const safeBillDiscount = Math.min(grossSubtotal, Math.max(0, billDiscount));
  const taxableBase = Math.max(0, grossSubtotal - safeBillDiscount);
  const totalTax = applyTax ? Number(((taxableBase * defaultTaxRate) / 100).toFixed(2)) : 0;
  const grandTotal = Number((taxableBase + totalTax).toFixed(2));
  const totalCost = lines.reduce((acc, l) => acc + l.qty * l.unitCost, 0);
  const estProfit = taxableBase - totalCost;

  const isCreditMode = paymentMethod === 'Credit';
  const effectivePaid = isCreditMode
    ? 0
    : paidAmountInput.trim() === ''
    ? grandTotal
    : Math.min(grandTotal, Math.max(0, Number(paidAmountInput) || 0));
  const dueAmount = Math.max(0, Number((grandTotal - effectivePaid).toFixed(2)));
  const computedStatus: SaleStatus =
    dueAmount <= 0.01 ? 'Paid' : effectivePaid > 0.01 ? 'Partial' : 'Pending';

  const addProductByCode = (raw: string) => {
    const q = raw.trim().toLowerCase();
    if (!q) return false;
    const match = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === q) ||
        p.sku.toLowerCase() === q ||
        p.name.toLowerCase().includes(q)
    );
    if (!match) {
      setErrorMsg(`No product found matching "${raw.trim()}".`);
      return false;
    }
    setErrorMsg(null);
    const exp = getExpiryStatus(match.expiryDate);
    if (exp.state === 'expired') {
      setNoticeMsg(`Warning: "${match.name}" expired (${match.expiryDate}). Check batch before billing!`);
    } else if (exp.state === 'near') {
      setNoticeMsg(`Heads up: "${match.name}" expires in ${exp.daysLeft}d (${match.expiryDate}).`);
    } else {
      setNoticeMsg(null);
    }
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === match.id);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1 } : l));
      }
      return [...prev, makeDraftLine(match, defaultPriceTier)];
    });
    return true;
  };

  const handleScanAdd = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (addProductByCode(scanInput)) {
      setScanInput('');
    }
  };

  const updateLine = (uid: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));
  };

  const handleLineProductChange = (uid: string, pid: string, tier: PriceTier) => {
    const prod = productsById.get(pid);
    if (prod) {
      updateLine(uid, {
        productId: prod.id,
        sku: prod.sku,
        productName: prod.name,
        unitPrice: getProductPriceForTier(prod, tier),
        unitCost: prod.costPrice,
        tier,
      });
    } else {
      updateLine(uid, { productId: '', sku: 'MANUAL', productName: '', unitPrice: 0, unitCost: 0 });
    }
  };

  const handleLineTierChange = (uid: string, tier: PriceTier) => {
    const line = lines.find((l) => l.uid === uid);
    if (!line) return;
    const prod = productsById.get(line.productId);
    updateLine(uid, {
      tier,
      unitPrice: prod ? getProductPriceForTier(prod, tier) : line.unitPrice,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (lines.length === 0) {
      setErrorMsg('Add at least one item to the invoice.');
      return;
    }

    if (preventOutOfStock) {
      const totalsByPid = new Map<string, number>();
      for (const l of lines) {
        if (!l.productId) continue;
        totalsByPid.set(l.productId, (totalsByPid.get(l.productId) ?? 0) + l.qty);
      }
      for (const [pid, needQty] of totalsByPid.entries()) {
        const prod = productsById.get(pid);
        if (prod && needQty > prod.stockQty) {
          setErrorMsg(`Insufficient stock for ${prod.name}: available ${prod.stockQty} ${prod.unit}, requested ${needQty}.`);
          return;
        }
      }
    }

    const customerName =
      selectedCustomer === '__custom__'
        ? customCustomerName.trim() || 'Walk-in Customer'
        : selectedCustomer;
    const linkedCustomer = customers.find((c) => c.name === customerName);
    const linkedAccount = accounts.find((a) => a.id === selectedAccountId);

    // Pro-rate bill-level discount and tax across line items so Excel rows sum accurately
    const saleLines: MultiSaleLineInput[] = lines.map((l) => {
      const lineNet = Math.max(0, l.qty * l.unitPrice - l.discount);
      const share = grossSubtotal > 0 ? lineNet / grossSubtotal : 1 / lines.length;
      const lineExtraDisc = safeBillDiscount * share;
      const lineTax = totalTax * share;
      return {
        productId: l.productId,
        sku: l.sku.trim() || 'MANUAL',
        productName: l.productName.trim() || 'Retail Item',
        qty: l.qty,
        unitPrice: l.unitPrice,
        unitCost: l.unitCost,
        discount: Number((l.discount + lineExtraDisc).toFixed(2)),
        taxAmount: Number(lineTax.toFixed(2)),
      };
    });

    setSaving(true);
    try {
      await onCreateMultiSale(
        {
          invoiceNo,
          date,
          customerName,
          paymentMethod,
          status: computedStatus,
          paidAmount: effectivePaid,
        },
        saleLines,
        { linkedCustomer, linkedAccount }
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-3 sm:p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl shadow-xl overflow-hidden my-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t('नयाँ बहु-सामान बिक्री बिल', 'New Multi-Item Sale Invoice')}</h2>
            <p className="text-[11px] text-slate-500">
              {t('धेरै सामान थप्नुहोस्, खुद्रा/थोक दर, भ्याट र उधारो बाँकी लागू गर्नुहोस्।', 'Add multiple products, apply wholesale/retail rates, VAT & Udhaaro balance.')}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {errorMsg && (
            <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-md text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {noticeMsg && (
            <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-amber-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{noticeMsg}</span>
            </div>
          )}

          {/* Header fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('बिल #', 'Invoice #')}</label>
              <input
                type="text"
                required
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('बिल मिति (BS / AD)', 'Bill Date (BS / AD)')}</label>
              <DualDatePicker
                value={date}
                onChange={setDate}
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('ग्राहक', 'Customer')}</label>
              <select
                value={selectedCustomer}
                onChange={(e) => setSelectedCustomer(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
              >
                <option value="Walk-in Customer">{t('सामान्य ग्राहक (Walk-in)', 'Walk-in Customer')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                    {c.phone ? ` · ${c.phone}` : ''}
                    {c.balanceDue > 0 ? ` (${t('बाँकी', 'Due')} ${formatMoney(c.balanceDue, currency)})` : ''}
                  </option>
                ))}
                <option value="__custom__">{t('अन्य / नाम लेख्नुहोस्...', 'Other / Type Customer Name...')}</option>
              </select>
              {selectedCustomer === '__custom__' && (
                <input
                  type="text"
                  required
                  maxLength={100}
                  placeholder={t('ग्राहकको नाम लेख्नुहोस्', 'Enter customer name')}
                  value={customCustomerName}
                  onChange={(e) => setCustomCustomerName(e.target.value)}
                  className="mt-2 w-full px-3 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              )}
            </div>
          </div>

          {/* Barcode / SKU quick add */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-md p-2">
            <ScanBarcode className="w-4 h-4 text-slate-500 shrink-0 ml-1" />
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleScanAdd();
                }
              }}
              placeholder={t('बारकोड स्क्यान गर्नुहोस् वा SKU / नाम लेख्नुहोस्...', 'Scan barcode or type SKU / product name & press Enter to add...')}
              className="flex-1 min-w-[160px] bg-transparent text-xs outline-none text-slate-900 placeholder:text-slate-400"
            />
            <button
              type="button"
              onClick={() => handleScanAdd()}
              className="px-2.5 py-1 text-xs font-medium text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] rounded whitespace-nowrap"
            >
              {t('सामान थप्नुहोस्', 'Add Item')}
            </button>
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              {t('QR स्क्यान', 'Scan QR')}
            </button>
          </div>

          {/* Line items table */}
          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full min-w-[680px] text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2 text-left font-semibold">{t('सामान', 'Product')}</th>
                  <th className="px-2 py-2 text-left font-semibold w-24">{t('मूल्य प्रकार', 'Tier')}</th>
                  <th className="px-2 py-2 text-right font-semibold w-20">{t('परिमाण', 'Qty')}</th>
                  <th className="px-2 py-2 text-right font-semibold w-28">{t(`दर (${currency})`, `Rate (${currency})`)}</th>
                  <th className="px-2 py-2 text-right font-semibold w-24">{t('छुट', 'Disc')}</th>
                  <th className="px-2.5 py-2 text-right font-semibold w-28">{t('रकम', 'Amount')}</th>
                  <th className="px-2 py-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {lines.map((line) => {
                  const prod = productsById.get(line.productId);
                  const lineAmt = Math.max(0, line.qty * line.unitPrice - line.discount);
                  const effectiveUnitRate = line.qty > 0 ? lineAmt / line.qty : line.unitPrice;
                  const isBelowCost = line.unitCost > 0 && effectiveUnitRate < line.unitCost;
                  const exp = prod ? getExpiryStatus(prod.expiryDate) : { state: 'none' as const };
                  return (
                    <tr key={line.uid} className={`align-top ${isBelowCost ? 'bg-red-50/40' : ''}`}>
                      <td className="px-2 py-2 space-y-1">
                        <select
                          value={line.productId}
                          onChange={(e) => handleLineProductChange(line.uid, e.target.value, line.tier)}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white outline-none focus:border-[#107c41]"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {p.name} ({p.stockQty} {p.unit})
                            </option>
                          ))}
                          <option value="">Manual / Custom Item</option>
                        </select>
                        {!prod && (
                          <input
                            type="text"
                            required
                            placeholder="Custom item name"
                            value={line.productName}
                            onChange={(e) => updateLine(line.uid, { productName: e.target.value })}
                            className="w-full px-2 py-1 border border-slate-200 rounded outline-none focus:border-[#107c41]"
                          />
                        )}
                        {(isBelowCost || exp.state === 'expired' || exp.state === 'near') && (
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium pt-0.5">
                            {isBelowCost && (
                              <span className="text-red-700 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Below cost ({formatMoney(line.unitCost, currency)})
                              </span>
                            )}
                            {exp.state === 'expired' && (
                              <span className="text-red-700">Expired {prod?.expiryDate}</span>
                            )}
                            {exp.state === 'near' && (
                              <span className="text-amber-700">Exp in {exp.daysLeft}d</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={line.tier}
                          onChange={(e) => handleLineTierChange(line.uid, e.target.value as PriceTier)}
                          className="w-full px-1.5 py-1.5 border border-slate-200 rounded bg-white outline-none focus:border-[#107c41]"
                        >
                          {PRICE_TIERS.map((tierItem) => (
                            <option key={tierItem.id} value={tierItem.id}>{tierItem.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          required
                          value={line.qty}
                          onChange={(e) => updateLine(line.uid, { qty: Math.max(0.01, Number(e.target.value) || 0) })}
                          className="w-full px-2 py-1.5 text-right font-mono tabular-nums border border-slate-200 rounded outline-none focus:border-[#107c41]"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          required
                          value={line.unitPrice}
                          onChange={(e) => updateLine(line.uid, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-full px-2 py-1.5 text-right font-mono tabular-nums border border-slate-200 rounded outline-none focus:border-[#107c41]"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={line.discount}
                          onChange={(e) => updateLine(line.uid, { discount: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-full px-2 py-1.5 text-right font-mono tabular-nums border border-slate-200 rounded outline-none focus:border-[#107c41]"
                        />
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(lineAmt, currency)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          disabled={lines.length === 1}
                          onClick={() => setLines((prev) => prev.filter((x) => x.uid !== line.uid))}
                          className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 rounded"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="px-3 py-2 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, makeDraftLine(products[0], defaultPriceTier)])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#107c41] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('अर्को सामान थप्नुहोस्', 'Add another item row')}
              </button>
            </div>
          </div>

          {/* Payment & Totals */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('भुक्तानी माध्यम', 'Payment Method')}</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => {
                    const next = e.target.value as PaymentMethod;
                    setPaymentMethod(next);
                    if (next === 'Credit') setPaidAmountInput('0');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>{pm}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('जम्मा हुने खाता', 'Receive Into Account')}</label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  disabled={accounts.length === 0 || isCreditMode}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none bg-white disabled:bg-slate-100"
                >
                  {accounts.length === 0 ? (
                    <option value="">{t('जोडिएको छैन', 'Not linked')}</option>
                  ) : (
                    accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.type})</option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('अतिरिक्त बिल छुट', 'Extra Bill Discount')}</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={billDiscount}
                  onChange={(e) => setBillDiscount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('अहिले तिरेको रकम', 'Amount Paid Now')}</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder={String(grandTotal)}
                  disabled={isCreditMode}
                  value={isCreditMode ? '0' : paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none disabled:bg-slate-100"
                />
              </div>
              <label className="col-span-2 inline-flex items-center gap-2 text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={applyTax}
                  onChange={(e) => setApplyTax(e.target.checked)}
                  className="accent-[#107c41]"
                />
                <span>{t(`भ्याट / बिक्री कर लागू गर्नुहोस् (${defaultTaxRate}%)`, `Apply VAT / Sales Tax (${defaultTaxRate}%)`)}</span>
              </label>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-1.5 font-mono tabular-nums text-xs">
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">{t('सामान उप-जम्मा', 'Items Subtotal')}</span>
                <span>{formatMoney(grossSubtotal, currency)}</span>
              </div>
              {safeBillDiscount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span className="font-sans">{t('बिल छुट', 'Bill Discount')}</span>
                  <span>−{formatMoney(safeBillDiscount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">{t('भ्याट', 'VAT')} ({applyTax ? defaultTaxRate : 0}%)</span>
                <span>{formatMoney(totalTax, currency)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span className="font-sans">{t('कुल जम्मा', 'Grand Total')}</span>
                <span>{formatMoney(grandTotal, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600 pt-1">
                <span className="font-sans">{t('तिरेको / बाँकी', 'Paid / Due')} ({computedStatus})</span>
                <span>
                  {formatMoney(effectivePaid, currency)} /{' '}
                  <span className={dueAmount > 0 ? 'text-amber-700 font-semibold' : 'text-[#107c41]'}>
                    {formatMoney(dueAmount, currency)}
                  </span>
                </span>
              </div>
              <div className="flex justify-between text-[11px] pt-1 border-t border-slate-200/80">
                <span className="font-sans text-slate-500">{t('अनुमानित कुल नाफा', 'Est. Gross Profit')}</span>
                <span className={estProfit >= 0 ? 'text-[#107c41] font-semibold' : 'text-red-700 font-semibold'}>
                  {formatMoney(estProfit, currency)}
                </span>
              </div>
            </div>
          </div>

          {belowCostSummary.count > 0 && (
            <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-red-800 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <div className="text-xs">
                <span className="font-semibold">{t('लागतभन्दा कम चेतावनी:', 'Below-Cost Warning:')}</span>{' '}
                {belowCostSummary.count} {t('सामान खरिद मूल्यभन्दा कममा राखिएको छ। अनुमानित नोक्सानी:', 'item(s) priced below purchase cost. Estimated loss:')}{' '}
                <span className="font-mono font-bold">{formatMoney(belowCostSummary.totalLoss, currency)}</span>.
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
            >
              {saving
                ? t('बिल बचत हुँदै...', 'Saving Invoice...')
                : t(`बिल बचत गर्नुहोस् (${lines.length} सामान)`, `Save Invoice (${lines.length} item${lines.length === 1 ? '' : 's'})`)}
            </button>
          </div>
        </form>
      </div>

      {showScanner && (
        <CameraQrScannerModal
          title={t('स्टक QR स्क्यान गरी थप्नुहोस्', 'Scan Stock QR to Add')}
          subtitle={t('स्क्यान गरिएको प्रत्येक सामान यो बिलमा थपिनेछ।', 'Each scanned product is added to this invoice.')}
          continuous
          onScan={(code) => {
            addProductByCode(code);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
