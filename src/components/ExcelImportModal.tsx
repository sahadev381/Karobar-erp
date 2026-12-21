import { useRef, useState } from 'react';
import { Upload, X, FileSpreadsheet, FileDown, Check } from 'lucide-react';
import {
  ExpenseCategory,
  ExpensePaymentMethod,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  PAYMENT_METHODS,
  PaymentMethod,
  SALE_STATUSES,
  SaleStatus,
  todayIso,
} from '../types/erp';
import { ExpenseInput, ProductInput, SaleInput } from '../lib/erpService';
import { ParsedWorkbook, autoMatchHeader, downloadTemplate, parseExcelFile } from '../lib/excelIO';

type ImportTarget = 'inventory' | 'sales' | 'expenses';

const TARGET_FIELDS: Record<ImportTarget, { key: string; label: string; required?: boolean; hints: string[] }[]> = {
  inventory: [
    { key: 'sku', label: 'SKU', required: true, hints: ['sku', 'code', 'itemcode', 'barcode'] },
    { key: 'name', label: 'Product Name', required: true, hints: ['productname', 'name', 'title', 'item', 'description'] },
    { key: 'category', label: 'Category', hints: ['category', 'group', 'department', 'type'] },
    { key: 'supplierName', label: 'Supplier', hints: ['supplier', 'vendor', 'brand'] },
    { key: 'unit', label: 'Unit', hints: ['unit', 'uom'] },
    { key: 'costPrice', label: 'Cost Price', required: true, hints: ['costprice', 'cost', 'buyprice', 'unitcost'] },
    { key: 'sellPrice', label: 'Sell Price', required: true, hints: ['sellprice', 'price', 'retailprice', 'mrp', 'saleprice'] },
    { key: 'stockQty', label: 'Stock Qty', required: true, hints: ['stockqty', 'stock', 'qty', 'quantity', 'onhand'] },
    { key: 'reorderLevel', label: 'Reorder Level', hints: ['reorderlevel', 'reorder', 'minstock'] },
  ],
  sales: [
    { key: 'invoiceNo', label: 'Invoice #', hints: ['invoiceno', 'invoice', 'receipt', 'orderno'] },
    { key: 'date', label: 'Date', hints: ['date', 'saledate'] },
    { key: 'customerName', label: 'Customer', hints: ['customer', 'buyer', 'client'] },
    { key: 'sku', label: 'SKU', hints: ['sku', 'code'] },
    { key: 'productName', label: 'Product Name', required: true, hints: ['productname', 'product', 'item', 'description'] },
    { key: 'qty', label: 'Qty', required: true, hints: ['qty', 'quantity', 'units'] },
    { key: 'unitPrice', label: 'Unit Price', required: true, hints: ['unitprice', 'price', 'rate'] },
    { key: 'discount', label: 'Discount', hints: ['discount', 'disc'] },
    { key: 'paymentMethod', label: 'Payment Method', hints: ['paymentmethod', 'payment', 'method'] },
    { key: 'status', label: 'Status', hints: ['status', 'state'] },
  ],
  expenses: [
    { key: 'refNo', label: 'Ref #', hints: ['refno', 'ref', 'voucher', 'id'] },
    { key: 'date', label: 'Date', hints: ['date'] },
    { key: 'category', label: 'Category', hints: ['category', 'type', 'head'] },
    { key: 'description', label: 'Description', required: true, hints: ['description', 'note', 'memo', 'details'] },
    { key: 'amount', label: 'Amount', required: true, hints: ['amount', 'total', 'cost', 'value'] },
    { key: 'paymentMethod', label: 'Payment Method', hints: ['paymentmethod', 'payment', 'method'] },
  ],
};

function parseNum(v: string | undefined, fallback = 0): number {
  if (!v) return fallback;
  const cleaned = v.replace(/(NRS|NPR|Rs\.?)/gi, '').replace(/[,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

interface ExcelImportModalProps {
  onImportProducts: (rows: ProductInput[]) => Promise<void>;
  onImportSales: (rows: SaleInput[]) => Promise<void>;
  onImportExpenses: (rows: ExpenseInput[]) => Promise<void>;
  onClose: () => void;
}

export function ExcelImportModal({
  onImportProducts,
  onImportSales,
  onImportExpenses,
  onClose,
}: ExcelImportModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [target, setTarget] = useState<ImportTarget>('inventory');
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null);
  const [activeSheetName, setActiveSheetName] = useState('');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  const buildAutoMapping = (headers: string[], tgt: ImportTarget) => {
    const next: Record<string, string> = {};
    for (const f of TARGET_FIELDS[tgt]) {
      next[f.key] = autoMatchHeader(headers, f.hints);
    }
    return next;
  };

  const handleFile = async (file: File) => {
    setError('');
    try {
      const wb = await parseExcelFile(file);
      if (wb.sheetNames.length === 0) {
        setError('This file contains no readable sheets.');
        return;
      }
      const first = wb.sheetNames[0];
      setParsed(wb);
      setActiveSheetName(first);
      setMapping(buildAutoMapping(wb.sheets[first].headers, target));
    } catch {
      setError('Could not read the uploaded spreadsheet. Please use a valid .xlsx, .xls, or .csv file.');
    }
  };

  const currentSheet = parsed && activeSheetName ? parsed.sheets[activeSheetName] : null;

  const handleTargetChange = (nextTarget: ImportTarget) => {
    setTarget(nextTarget);
    if (currentSheet) {
      setMapping(buildAutoMapping(currentSheet.headers, nextTarget));
    }
  };

  const handleSheetChange = (sheetName: string) => {
    setActiveSheetName(sheetName);
    if (parsed) {
      setMapping(buildAutoMapping(parsed.sheets[sheetName].headers, target));
    }
  };

  const handleImport = async () => {
    if (!currentSheet || currentSheet.rows.length === 0) return;
    setError('');
    const missingReq = TARGET_FIELDS[target].filter((f) => f.required && !mapping[f.key]);
    if (missingReq.length > 0) {
      setError(`Please map required column(s): ${missingReq.map((f) => f.label).join(', ')}`);
      return;
    }

    setImporting(true);
    try {
      const rows = currentSheet.rows.slice(0, 400);
      if (target === 'inventory') {
        const payload: ProductInput[] = rows.map((r, i) => ({
          sku: r[mapping.sku] || `IMP-${i + 1}`,
          name: r[mapping.name] || `Item ${i + 1}`,
          category: r[mapping.category] || 'General',
          supplierName: r[mapping.supplierName] || '',
          unit: r[mapping.unit] || 'pcs',
          costPrice: Math.max(0, parseNum(r[mapping.costPrice], 0)),
          sellPrice: Math.max(0, parseNum(r[mapping.sellPrice], 0)),
          stockQty: Math.max(0, parseNum(r[mapping.stockQty], 0)),
          reorderLevel: Math.max(0, parseNum(r[mapping.reorderLevel], 10)),
        }));
        await onImportProducts(payload);
      } else if (target === 'sales') {
        const payload: SaleInput[] = rows.map((r, i) => {
          const pmRaw = r[mapping.paymentMethod] ?? 'Cash';
          const stRaw = r[mapping.status] ?? 'Paid';
          const paymentMethod = PAYMENT_METHODS.find((m) => m.toLowerCase() === pmRaw.toLowerCase()) ?? ('Cash' as PaymentMethod);
          const status = SALE_STATUSES.find((s) => s.toLowerCase() === stRaw.toLowerCase()) ?? ('Paid' as SaleStatus);
          return {
            invoiceNo: r[mapping.invoiceNo] || `IMP-${Date.now().toString().slice(-4)}-${i + 1}`,
            date: r[mapping.date] || todayIso(),
            customerName: r[mapping.customerName] || 'Walk-in Customer',
            productId: '',
            sku: r[mapping.sku] || 'IMPORT',
            productName: r[mapping.productName] || 'Imported Item',
            qty: Math.max(0.01, parseNum(r[mapping.qty], 1)),
            unitPrice: Math.max(0, parseNum(r[mapping.unitPrice], 0)),
            unitCost: 0,
            discount: Math.max(0, parseNum(r[mapping.discount], 0)),
            taxAmount: 0,
            paymentMethod,
            status,
          };
        });
        await onImportSales(payload);
      } else {
        const payload: ExpenseInput[] = rows.map((r, i) => {
          const catRaw = r[mapping.category] ?? 'Other';
          const pmRaw = r[mapping.paymentMethod] ?? 'Cash';
          const category = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === catRaw.toLowerCase()) ?? ('Other' as ExpenseCategory);
          const paymentMethod =
            EXPENSE_PAYMENT_METHODS.find((m) => m.toLowerCase() === pmRaw.toLowerCase()) ?? ('Cash' as ExpensePaymentMethod);
          return {
            refNo: r[mapping.refNo] || `EXP-I${i + 1}`,
            date: r[mapping.date] || todayIso(),
            category,
            description: r[mapping.description] || 'Imported Expense',
            amount: Math.max(0.01, parseNum(r[mapping.amount], 0.01)),
            paymentMethod,
          };
        });
        await onImportExpenses(payload);
      }
      onClose();
    } catch {
      setError('Failed to import rows. Please check the data format and try again.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#107c41]" />
            <h2 className="text-sm font-semibold text-slate-900">Import Excel / CSV Spreadsheet</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5 space-y-5 text-xs">
          {/* Destination selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md">
              {(['inventory', 'sales', 'expenses'] as ImportTarget[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTargetChange(t)}
                  className={`px-3 py-1.5 rounded text-xs font-medium capitalize transition-colors ${
                    target === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => downloadTemplate(target)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#107c41] hover:underline"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download {target} template (.xlsx)
            </button>
          </div>

          {/* Dropzone */}
          {!parsed ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files[0];
                if (file) handleFile(file);
              }}
              onClick={() => fileRef.current?.click()}
              className="border-2 border-dashed border-slate-300 hover:border-[#107c41] bg-slate-50 rounded-lg p-10 text-center cursor-pointer transition-colors"
            >
              <Upload className="w-7 h-7 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-800">Drop your Excel or CSV file here</p>
              <p className="text-xs text-slate-500 mt-1">Supports .xlsx, .xls, and .csv up to 400 rows per batch</p>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Check className="w-4 h-4 text-[#107c41] shrink-0" />
                  <span className="font-medium text-slate-900 truncate">{parsed.fileName}</span>
                  <span className="text-slate-500 font-mono shrink-0">
                    ({currentSheet?.rows.length ?? 0} rows)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {parsed.sheetNames.length > 1 && (
                    <select
                      value={activeSheetName}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      className="px-2 py-1 bg-white border border-slate-200 rounded text-xs"
                    >
                      {parsed.sheetNames.map((n) => (
                        <option key={n} value={n}>
                          Sheet: {n}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => setParsed(null)}
                    className="text-xs text-slate-500 hover:text-slate-900 underline"
                  >
                    Change file
                  </button>
                </div>
              </div>

              {/* Column mapping */}
              <div>
                <p className="font-semibold text-slate-800 mb-2">Map spreadsheet columns</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TARGET_FIELDS[target].map((f) => (
                    <div key={f.key} className="flex items-center justify-between gap-2">
                      <label className="text-slate-700 whitespace-nowrap">
                        {f.label}
                        {f.required && <span className="text-red-600 ml-0.5">*</span>}
                      </label>
                      <select
                        value={mapping[f.key] ?? ''}
                        onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                        className="w-44 px-2 py-1.5 bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none"
                      >
                        <option value="">— Skip —</option>
                        {(currentSheet?.headers ?? []).map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Row preview */}
              {currentSheet && currentSheet.rows.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-800 mb-1.5">Preview (first 4 rows)</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          {TARGET_FIELDS[target]
                            .filter((f) => mapping[f.key])
                            .map((f) => (
                              <th key={f.key} className="px-2.5 py-1.5 text-left font-medium whitespace-nowrap border-r border-slate-200 last:border-r-0">
                                {f.label}
                              </th>
                            ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {currentSheet.rows.slice(0, 4).map((r, i) => (
                          <tr key={i}>
                            {TARGET_FIELDS[target]
                              .filter((f) => mapping[f.key])
                              .map((f) => (
                                <td key={f.key} className="px-2.5 py-1.5 whitespace-nowrap max-w-[160px] truncate border-r border-slate-200 last:border-r-0">
                                  {r[mapping[f.key]]}
                                </td>
                              ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200 rounded-md"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parsed || importing || (currentSheet?.rows.length ?? 0) === 0}
            onClick={handleImport}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
          >
            {importing ? 'Importing...' : `Import ${Math.min(400, currentSheet?.rows.length ?? 0)} Rows`}
          </button>
        </div>
      </div>
    </div>
  );
}
