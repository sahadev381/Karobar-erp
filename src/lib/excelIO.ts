import * as XLSX from 'xlsx';
import {
  Customer,
  Expense,
  Product,
  Purchase,
  Sale,
  Supplier,
  computeMetrics,
  todayIso,
} from '../types/erp';

export interface WorkbookData {
  shopName: string;
  currency: string;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: Supplier[];
}

export function exportFullWorkbook(data: WorkbookData) {
  const wb = XLSX.utils.book_new();
  const metrics = computeMetrics(
    data.products,
    data.sales,
    data.purchases,
    data.expenses,
    data.customers,
    data.suppliers
  );

  // 1. Summary Sheet with embedded Excel formulas
  const invEnd = Math.max(2, data.products.length + 1);
  const salesEnd = Math.max(2, data.sales.length + 1);
  const purEnd = Math.max(2, data.purchases.length + 1);
  const expEnd = Math.max(2, data.expenses.length + 1);

  const summaryRows: (string | number | XLSX.CellObject)[][] = [
    [`${data.shopName} — Retail ERP Workbook Summary`],
    ['Generated Date', todayIso(), 'Currency', data.currency],
    [],
    ['Key Metric', 'Value', 'Formula / Source'],
    ['Total Revenue', { t: 'n', f: `SUMIF(Sales!M2:M${salesEnd},"<>Voided",Sales!J2:J${salesEnd})`, v: Number(metrics.totalRevenue.toFixed(2)) }, 'Active sales invoices total'],
    ['Gross Profit', { t: 'n', f: `SUMIF(Sales!M2:M${salesEnd},"<>Voided",Sales!K2:K${salesEnd})`, v: Number(metrics.totalGrossProfit.toFixed(2)) }, 'Revenue minus COGS'],
    ['Operating Expenses', { t: 'n', f: `SUM(Expenses!E2:E${expEnd})`, v: Number(metrics.totalExpenses.toFixed(2)) }, 'Expenses sheet total'],
    ['Net Profit', { t: 'n', f: 'B6-B7', v: Number(metrics.netProfit.toFixed(2)) }, 'Gross Profit - Operating Expenses'],
    ['Inventory Cost Value', { t: 'n', f: `SUM(Inventory!J2:J${invEnd})`, v: Number(metrics.inventoryCostValue.toFixed(2)) }, 'Sum of Cost Price x Stock Qty'],
    ['Total Purchases', { t: 'n', f: `SUMIF(Purchases!H2:H${purEnd},"<>Cancelled",Purchases!G2:G${purEnd})`, v: Number(metrics.totalPurchases.toFixed(2)) }, 'Active purchase orders'],
    ['Active SKUs', { t: 'n', f: `COUNTA(Inventory!A2:A${invEnd})`, v: metrics.skuCount }, 'Inventory SKU count'],
    ['Low / Out of Stock SKUs', metrics.lowStockCount + metrics.outOfStockCount, 'Stock Qty <= Reorder Level'],
    ['Receivables', Number(metrics.receivables.toFixed(2)), 'Pending customer balances'],
    ['Payables', Number(metrics.payables.toFixed(2)), 'Pending supplier balances'],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 32 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // 2. Inventory Sheet
  const invAoA: (string | number | XLSX.CellObject)[][] = [
    ['SKU', 'Product Name', 'Category', 'Supplier', 'Unit', 'Cost Price', 'Sell Price', 'Stock Qty', 'Reorder Level', 'Stock Value', 'Margin %'],
    ...data.products.map((p, idx): (string | number | XLSX.CellObject)[] => {
      const r = idx + 2;
      return [
        p.sku,
        p.name,
        p.category,
        p.supplierName,
        p.unit,
        p.costPrice,
        p.sellPrice,
        p.stockQty,
        p.reorderLevel,
        { t: 'n' as const, f: `F${r}*H${r}`, v: Number((p.costPrice * p.stockQty).toFixed(2)) },
        { t: 'n' as const, f: `IF(G${r}>0,ROUND(((G${r}-F${r})/G${r})*100,1),0)`, v: p.sellPrice > 0 ? Number((((p.sellPrice - p.costPrice) / p.sellPrice) * 100).toFixed(1)) : 0 },
      ];
    }),
  ];
  const wsInv = XLSX.utils.aoa_to_sheet(invAoA);
  wsInv['!cols'] = [{ wch: 14 }, { wch: 26 }, { wch: 16 }, { wch: 20 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 13 }, { wch: 14 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, wsInv, 'Inventory');

  // 3. Sales Sheet
  const salesAoA: (string | number)[][] = [
    ['Invoice No', 'Date', 'Customer', 'SKU', 'Product Name', 'Qty', 'Unit Price', 'Discount', 'Tax', 'Total Amount', 'Gross Profit', 'Payment Method', 'Status'],
    ...data.sales.map((s) => [
      s.invoiceNo,
      s.date,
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
  ];
  const wsSales = XLSX.utils.aoa_to_sheet(salesAoA);
  wsSales['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 20 }, { wch: 13 }, { wch: 24 }, { wch: 8 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 13 }, { wch: 15 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, wsSales, 'Sales');

  // 4. Purchases Sheet
  const purAoA: (string | number)[][] = [
    ['PO No', 'Date', 'Supplier', 'SKU', 'Product Name', 'Qty', 'Unit Cost', 'Total Cost', 'Status', 'Payment Status'],
    ...data.purchases.map((p) => [
      p.poNo,
      p.date,
      p.supplierName,
      p.sku,
      p.productName,
      p.qty,
      p.unitCost,
      p.totalCost,
      p.status,
      p.paymentStatus,
    ]),
  ];
  const wsPur = XLSX.utils.aoa_to_sheet(purAoA);
  wsPur['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 22 }, { wch: 13 }, { wch: 24 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsPur, 'Purchases');

  // 5. Expenses Sheet
  const expAoA: (string | number)[][] = [
    ['Ref No', 'Date', 'Category', 'Description', 'Amount', 'Payment Method'],
    ...data.expenses.map((e) => [e.refNo, e.date, e.category, e.description, e.amount, e.paymentMethod]),
  ];
  const wsExp = XLSX.utils.aoa_to_sheet(expAoA);
  wsExp['!cols'] = [{ wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 30 }, { wch: 12 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsExp, 'Expenses');

  // 6. Customers Sheet
  const custAoA: (string | number)[][] = [
    ['Customer Name', 'Phone', 'Email', 'Balance Due', 'Notes'],
    ...data.customers.map((c) => [c.name, c.phone, c.email, c.balanceDue, c.notes]),
  ];
  const wsCust = XLSX.utils.aoa_to_sheet(custAoA);
  wsCust['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 24 }, { wch: 14 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, wsCust, 'Customers');

  // 7. Suppliers Sheet
  const supAoA: (string | number)[][] = [
    ['Supplier Name', 'Contact Person', 'Phone', 'Email', 'Lead Time (Days)', 'Balance Owed', 'Notes'],
    ...data.suppliers.map((s) => [s.name, s.contactPerson, s.phone, s.email, s.leadTimeDays, s.balanceOwed, s.notes]),
  ];
  const wsSup = XLSX.utils.aoa_to_sheet(supAoA);
  wsSup['!cols'] = [{ wch: 22 }, { wch: 18 }, { wch: 16 }, { wch: 24 }, { wch: 16 }, { wch: 14 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, wsSup, 'Suppliers');

  const safeShop = data.shopName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30) || 'RetailERP';
  XLSX.writeFile(wb, `${safeShop}_Workbook_${todayIso()}.xlsx`);
}

export function exportSheetFile(
  sheetName: string,
  headers: string[],
  rows: (string | number)[][],
  format: 'xlsx' | 'csv' = 'xlsx'
) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(12, Math.min(28, h.length + 6)) }));
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const filename = `${sheetName.replace(/\s+/g, '_')}_${todayIso()}.${format}`;
  XLSX.writeFile(wb, filename, format === 'csv' ? { bookType: 'csv' } : undefined);
}

export function downloadTemplate(target: 'inventory' | 'sales' | 'expenses') {
  if (target === 'inventory') {
    exportSheetFile(
      'Inventory_Template',
      ['SKU', 'Product Name', 'Category', 'Supplier', 'Unit', 'Cost Price', 'Sell Price', 'Stock Qty', 'Reorder Level'],
      [
        ['SKU-101', 'Arabica Coffee Beans 500g', 'Beverages', 'Highland Roasters', 'bag', 6.5, 12.99, 45, 15],
        ['SKU-102', 'Ceramic Pour-Over Dripper', 'Kitchenware', 'CraftHome Supply', 'pcs', 9.0, 22.0, 18, 8],
      ],
      'xlsx'
    );
  } else if (target === 'sales') {
    exportSheetFile(
      'Sales_Template',
      ['Invoice No', 'Date', 'Customer', 'SKU', 'Product Name', 'Qty', 'Unit Price', 'Discount', 'Payment Method', 'Status'],
      [
        ['INV-1001', todayIso(), 'Walk-in Customer', 'SKU-101', 'Arabica Coffee Beans 500g', 2, 12.99, 0, 'Card', 'Paid'],
      ],
      'xlsx'
    );
  } else {
    exportSheetFile(
      'Expenses_Template',
      ['Ref No', 'Date', 'Category', 'Description', 'Amount', 'Payment Method'],
      [['EXP-201', todayIso(), 'Utilities', 'Monthly electricity bill', 185.0, 'Bank Transfer']],
      'xlsx'
    );
  }
}

export interface ParsedWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, { headers: string[]; rows: Record<string, string>[] }>;
}

export async function parseExcelFile(file: File): Promise<ParsedWorkbook> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheets: Record<string, { headers: string[]; rows: Record<string, string>[] }> = {};

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (matrix.length === 0) {
      sheets[name] = { headers: [], rows: [] };
      continue;
    }
    const rawHeaders = matrix[0].map((cell, i) => {
      const s = String(cell ?? '').trim();
      return s || `Column ${i + 1}`;
    });
    const rows = matrix.slice(1).map((r) => {
      const obj: Record<string, string> = {};
      rawHeaders.forEach((h, i) => {
        obj[h] = String(r[i] ?? '').trim();
      });
      return obj;
    });
    sheets[name] = { headers: rawHeaders, rows };
  }

  return { fileName: file.name, sheetNames: wb.SheetNames, sheets };
}

export function autoMatchHeader(headers: string[], candidates: string[]): string {
  const lowerHeaders = headers.map((h) => ({ orig: h, norm: h.toLowerCase().replace(/[^a-z0-9]/g, '') }));
  for (const cand of candidates) {
    const nc = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = lowerHeaders.find((h) => h.norm === nc);
    if (exact) return exact.orig;
  }
  for (const cand of candidates) {
    const nc = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partial = lowerHeaders.find((h) => h.norm.includes(nc) || nc.includes(h.norm));
    if (partial) return partial.orig;
  }
  return '';
}
