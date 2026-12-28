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

export interface IrdBikriExportRow {
  dateBs: string;
  dateAd: string;
  invoiceNo: string;
  buyerName: string;
  buyerPan: string;
  totalSales: number;
  exemptSales: number;
  taxableSales: number;
  vatRatePct: number;
  vatAmount: number;
  isReturn?: boolean;
}

export interface IrdKharidExportRow {
  dateBs: string;
  dateAd: string;
  poNo: string;
  supplierName: string;
  supplierPan: string;
  totalPurchase: number;
  exemptPurchase: number;
  taxablePurchase: number;
  vatRatePct: number;
  inputVat: number;
  paymentStatus: string;
  isReturn?: boolean;
}

export interface IrdComplianceExportData {
  shopName: string;
  panVatNo: string;
  fiscalYear: string;
  periodLabel: string;
  inputVatModeLabel: string;
  bikriRows: IrdBikriExportRow[];
  kharidRows: IrdKharidExportRow[];
}

export function exportIrdComplianceWorkbook(data: IrdComplianceExportData) {
  const wb = XLSX.utils.book_new();
  const safeFy = (data.fiscalYear || 'ALL').replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeShop = data.shopName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 26) || 'Shop';

  // Compute reference totals
  const bikriGrossRows = data.bikriRows.filter((r) => !r.isReturn);
  const bikriReturnRows = data.bikriRows.filter((r) => r.isReturn);

  const grossSalesTotal = bikriGrossRows.reduce((a, r) => a + r.totalSales, 0);
  const grossExemptTotal = bikriGrossRows.reduce((a, r) => a + r.exemptSales, 0);
  const grossTaxableTotal = bikriGrossRows.reduce((a, r) => a + r.taxableSales, 0);
  const grossOutputVat = bikriGrossRows.reduce((a, r) => a + r.vatAmount, 0);

  const returnSalesTotal = bikriReturnRows.reduce((a, r) => a + r.totalSales, 0); // negative values
  const returnExemptTotal = bikriReturnRows.reduce((a, r) => a + r.exemptSales, 0);
  const returnTaxableTotal = bikriReturnRows.reduce((a, r) => a + r.taxableSales, 0);
  const returnOutputVat = bikriReturnRows.reduce((a, r) => a + r.vatAmount, 0);

  const netSalesTotal = grossSalesTotal + returnSalesTotal;
  const netExemptTotal = grossExemptTotal + returnExemptTotal;
  const netTaxableTotal = grossTaxableTotal + returnTaxableTotal;
  const netOutputVat = grossOutputVat + returnOutputVat;

  const kharidGrossRows = data.kharidRows.filter((r) => !r.isReturn);
  const kharidReturnRows = data.kharidRows.filter((r) => r.isReturn);

  const grossPurchases = kharidGrossRows.reduce((a, r) => a + r.totalPurchase, 0);
  const returnPurchases = kharidReturnRows.reduce((a, r) => a + r.totalPurchase, 0); // negative values
  const totalPurchases = data.kharidRows.reduce((a, r) => a + r.totalPurchase, 0);
  const exemptPurchases = data.kharidRows.reduce((a, r) => a + r.exemptPurchase, 0);
  const taxablePurchases = data.kharidRows.reduce((a, r) => a + r.taxablePurchase, 0);
  const inputVatCredit = data.kharidRows.reduce((a, r) => a + r.inputVat, 0);
  const netVatPayable = netOutputVat - inputVatCredit;

  // Row index boundaries for Excel formulas (header occupies row 4)
  const bikriDataStart = 5;
  const bikriDataEnd = Math.max(bikriDataStart, bikriDataStart + data.bikriRows.length - 1);
  const bikriTotalRow = data.bikriRows.length > 0 ? bikriDataEnd + 1 : bikriDataStart + 1;

  const kharidDataStart = 5;
  const kharidDataEnd = Math.max(kharidDataStart, kharidDataStart + data.kharidRows.length - 1);
  const kharidTotalRow = data.kharidRows.length > 0 ? kharidDataEnd + 1 : kharidDataStart + 1;

  // 1. VAT Reconciliation Summary Sheet
  const summaryAoA: (string | number | XLSX.CellObject)[][] = [
    ['GOVERNMENT OF NEPAL — IRD VAT COMPLIANCE SUMMARY (बिक्री तथा खरिद खाता सारांश)'],
    ['Taxpayer / Shop Name', data.shopName, 'PAN / VAT No.', data.panVatNo || 'NOT SET'],
    ['Fiscal Year (BS)', data.fiscalYear, 'Period', data.periodLabel],
    ['Input VAT Mode', data.inputVatModeLabel, 'Generated On', todayIso()],
    [],
    ['Description', 'Amount (NRS)', 'Source / Note'],
    ['Gross Sales Total (Inclusive of VAT)', Number(grossSalesTotal.toFixed(2)), `${bikriGrossRows.length} active invoices`],
    ['Less: Sales Returns / Credit Notes', Number(returnSalesTotal.toFixed(2)), `${bikriReturnRows.length} credit notes`],
    ['Net Sales Total', { t: 'n', f: `Bikri_Khata!F${bikriTotalRow}`, v: Number(netSalesTotal.toFixed(2)) }, 'Net of returns'],
    ['Net Non-Taxable / Exempt Sales', { t: 'n', f: `Bikri_Khata!G${bikriTotalRow}`, v: Number(netExemptTotal.toFixed(2)) }, '0% VAT / Exempt supply'],
    ['Net Taxable Sales (Base Value)', { t: 'n', f: `Bikri_Khata!H${bikriTotalRow}`, v: Number(netTaxableTotal.toFixed(2)) }, 'Subject to VAT'],
    ['Net Output VAT Collected', { t: 'n', f: `Bikri_Khata!J${bikriTotalRow}`, v: Number(netOutputVat.toFixed(2)) }, 'From Bikri Khata'],
    [],
    ['Gross Purchases (Kharid Khata)', Number(grossPurchases.toFixed(2)), `${kharidGrossRows.length} purchase bills`],
    ['Less: Purchase Returns / Debit Notes', Number(returnPurchases.toFixed(2)), `${kharidReturnRows.length} debit notes`],
    ['Net Purchases Total', { t: 'n', f: `Kharid_Khata!F${kharidTotalRow}`, v: Number(totalPurchases.toFixed(2)) }, 'Net of debit notes'],
    ['Net Non-Taxable / Non-VAT Purchases', { t: 'n', f: `Kharid_Khata!G${kharidTotalRow}`, v: Number(exemptPurchases.toFixed(2)) }, 'No VAT claimable'],
    ['Net Taxable Purchases (Base Value)', { t: 'n', f: `Kharid_Khata!H${kharidTotalRow}`, v: Number(taxablePurchases.toFixed(2)) }, 'Eligible base value'],
    ['Net Input VAT Credit', { t: 'n', f: `Kharid_Khata!J${kharidTotalRow}`, v: Number(inputVatCredit.toFixed(2)) }, data.inputVatModeLabel],
    [],
    [
      netVatPayable >= 0 ? 'NET VAT PAYABLE TO IRD' : 'NET VAT CREDIT CARRY-FORWARD',
      { t: 'n', f: 'B12-B19', v: Number(netVatPayable.toFixed(2)) },
      'Output VAT minus Input VAT Credit',
    ],
    [],
    ['Note: Verify all figures, supplier VAT invoices, debit notes, and credit notes with a registered auditor before filing at ird.gov.np.'],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoA);
  wsSummary['!cols'] = [{ wch: 38 }, { wch: 20 }, { wch: 34 }, { wch: 18 }];
  wsSummary['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
    { s: { r: 22, c: 0 }, e: { r: 22, c: 3 } },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'VAT_Summary');

  // 2. Bikri Khata (Sales Register)
  const bikriAoA: (string | number | XLSX.CellObject)[][] = [
    ['बिक्री खाता — IRD Nepal Sales Register (Bikri Khata)'],
    [`Taxpayer: ${data.shopName}`, `PAN/VAT: ${data.panVatNo || '—'}`, `FY: ${data.fiscalYear}`, `Period: ${data.periodLabel}`],
    [],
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
    ...data.bikriRows.map((r) => [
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
    ]),
  ];
  if (data.bikriRows.length === 0) {
    bikriAoA.push(['', '', 'No records', '', '', 0, 0, 0, 0, 0]);
  }
  bikriAoA.push([
    'NET TOTAL',
    '',
    '',
    '',
    '',
    { t: 'n', f: `SUM(F${bikriDataStart}:F${bikriDataEnd})`, v: Number(netSalesTotal.toFixed(2)) },
    { t: 'n', f: `SUM(G${bikriDataStart}:G${bikriDataEnd})`, v: Number(netExemptTotal.toFixed(2)) },
    { t: 'n', f: `SUM(H${bikriDataStart}:H${bikriDataEnd})`, v: Number(netTaxableTotal.toFixed(2)) },
    '',
    { t: 'n', f: `SUM(J${bikriDataStart}:J${bikriDataEnd})`, v: Number(netOutputVat.toFixed(2)) },
  ]);
  const wsBikri = XLSX.utils.aoa_to_sheet(bikriAoA);
  wsBikri['!cols'] = [
    { wch: 13 }, { wch: 12 }, { wch: 24 }, { wch: 24 }, { wch: 13 },
    { wch: 16 }, { wch: 20 }, { wch: 17 }, { wch: 11 }, { wch: 16 },
  ];
  wsBikri['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }];
  XLSX.utils.book_append_sheet(wb, wsBikri, 'Bikri_Khata');

  // 3. Kharid Khata (Purchase Register)
  const kharidAoA: (string | number | XLSX.CellObject)[][] = [
    ['खरिद खाता — IRD Nepal Purchase Register (Kharid Khata)'],
    [`Taxpayer: ${data.shopName}`, `PAN/VAT: ${data.panVatNo || '—'}`, `FY: ${data.fiscalYear}`, `Period: ${data.periodLabel}`],
    [],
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
    ...data.kharidRows.map((r) => [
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
  ];
  if (data.kharidRows.length === 0) {
    kharidAoA.push(['', '', 'No records', '', '', 0, 0, 0, 0, 0, '']);
  }
  kharidAoA.push([
    'NET TOTAL',
    '',
    '',
    '',
    '',
    { t: 'n', f: `SUM(F${kharidDataStart}:F${kharidDataEnd})`, v: Number(totalPurchases.toFixed(2)) },
    { t: 'n', f: `SUM(G${kharidDataStart}:G${kharidDataEnd})`, v: Number(exemptPurchases.toFixed(2)) },
    { t: 'n', f: `SUM(H${kharidDataStart}:H${kharidDataEnd})`, v: Number(taxablePurchases.toFixed(2)) },
    '',
    { t: 'n', f: `SUM(J${kharidDataStart}:J${kharidDataEnd})`, v: Number(inputVatCredit.toFixed(2)) },
    '',
  ]);
  const wsKharid = XLSX.utils.aoa_to_sheet(kharidAoA);
  wsKharid['!cols'] = [
    { wch: 13 }, { wch: 12 }, { wch: 18 }, { wch: 24 }, { wch: 13 },
    { wch: 17 }, { wch: 22 }, { wch: 18 }, { wch: 11 }, { wch: 16 }, { wch: 14 },
  ];
  wsKharid['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 10 } }];
  XLSX.utils.book_append_sheet(wb, wsKharid, 'Kharid_Khata');

  XLSX.writeFile(wb, `${safeShop}_IRD_Compliance_Pack_${safeFy}_${todayIso()}.xlsx`);
}

export function downloadTemplate(
  target: 'inventory' | 'sales' | 'expenses' | 'customers' | 'suppliers' | 'purchases'
) {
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
  } else if (target === 'expenses') {
    exportSheetFile(
      'Expenses_Template',
      ['Ref No', 'Date', 'Category', 'Description', 'Amount', 'Payment Method'],
      [['EXP-201', todayIso(), 'Utilities', 'Monthly electricity bill', 185.0, 'Bank Transfer']],
      'xlsx'
    );
  } else if (target === 'customers') {
    exportSheetFile(
      'Customers_Template',
      ['Name', 'Phone', 'Email', 'Balance Due', 'Credit Limit', 'Notes'],
      [['Ram Bahadur Shrestha', '9841000000', '', 0, 25000, 'Regular credit buyer']],
      'xlsx'
    );
  } else if (target === 'suppliers') {
    exportSheetFile(
      'Suppliers_Template',
      ['Name', 'Contact Person', 'Phone', 'Email', 'Lead Time Days', 'Balance Owed', 'Notes'],
      [['Kathmandu Traders Pvt Ltd', 'Sita Gurung', '9851000000', '', 3, 0, 'Weekly delivery']],
      'xlsx'
    );
  } else {
    exportSheetFile(
      'Purchases_Template',
      ['PO No', 'Date', 'Supplier', 'SKU', 'Product Name', 'Qty', 'Unit Cost', 'VAT Mode', 'Status', 'Payment Status'],
      [['PO-1001', todayIso(), 'Kathmandu Traders Pvt Ltd', 'SKU-101', 'Wai Wai Noodles Box', 10, 480, 'exclusive', 'Received', 'Paid']],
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
