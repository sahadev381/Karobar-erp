import {
  Account,
  Customer,
  Expense,
  JournalEntry,
  PayrollRun,
  Product,
  Purchase,
  PurchaseReturn,
  Sale,
  SalesReturn,
  Supplier,
  TaxPayment,
  TdsEntry,
  getExpiryStatus,
} from '../types/erp';

export interface MonthlyPnlRow {
  month: string; // YYYY-MM
  invoices: number;
  grossSales: number;
  outputVat: number;
  returns: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  payroll: number;
  netProfit: number;
  marginPct: number;
}

export interface PaymentModeRow {
  method: string;
  invoices: number;
  lines: number;
  discount: number;
  tax: number;
  total: number;
  sharePct: number;
}

export interface CustomerSalesRow {
  name: string;
  phone: string;
  invoices: number;
  grossSales: number;
  returns: number;
  netSales: number;
  grossProfit: number;
  marginPct: number;
  creditSales: number;
  balanceDue: number;
  creditLimit: number;
  lastDate: string;
}

export interface SupplierPurchaseRow {
  name: string;
  phone: string;
  pos: number;
  totalPurchased: number;
  returns: number;
  netPurchased: number;
  paidAmount: number;
  pendingAmount: number;
  vatAmount: number;
  balanceOwed: number;
  lastDate: string;
}

export interface StockValuationRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  stockQty: number;
  costPrice: number;
  sellPrice: number;
  costValue: number;
  retailValue: number;
  potentialProfit: number;
  expiryDate: string;
  expiryState: 'none' | 'expired' | 'near' | 'ok';
  daysLeft?: number;
}

export interface CategoryValuationRow {
  category: string;
  skus: number;
  units: number;
  costValue: number;
  retailValue: number;
  potentialProfit: number;
}

export interface ExpenseBreakdownResult {
  totalExpenses: number;
  totalPayroll: number;
  combinedOutflow: number;
  byCategory: { category: string; count: number; amount: number; sharePct: number }[];
  byMethod: { method: string; count: number; amount: number; sharePct: number }[];
  byMonth: { month: string; expenses: number; payroll: number; total: number }[];
}

export interface TrialBalanceRow {
  accountName: string;
  accountType: string;
  debit: number;
  credit: number;
  netDebit: number;
  netCredit: number;
  source: 'Ledger' | 'Journal';
}

export interface TaxReconciliationResult {
  taxableSales: number;
  outputVatGross: number;
  salesReturnVat: number;
  netOutputVat: number;
  purchaseTotal: number;
  inputVatGross: number;
  purchaseReturnVat: number;
  netInputVat: number;
  netVatPayable: number; // positive = owe IRD, negative = credit carry-forward
  vatDeposited: number;
  vatBalanceDue: number;
  tdsDeducted: number;
  tdsDeposited: number;
  tdsBalanceDue: number;
}

export function computeMonthlyPnl(
  activeSales: Sale[],
  rangeSalesReturns: SalesReturn[],
  rangeExpenses: Expense[],
  rangePayroll: PayrollRun[]
): MonthlyPnlRow[] {
  const map = new Map<
    string,
    {
      invSet: Set<string>;
      grossSales: number;
      outputVat: number;
      returns: number;
      cogs: number;
      grossProfit: number;
      expenses: number;
      payroll: number;
    }
  >();

  const ensure = (date: string) => {
    const month = (date || '').slice(0, 7) || 'Unknown';
    let row = map.get(month);
    if (!row) {
      row = {
        invSet: new Set<string>(),
        grossSales: 0,
        outputVat: 0,
        returns: 0,
        cogs: 0,
        grossProfit: 0,
        expenses: 0,
        payroll: 0,
      };
      map.set(month, row);
    }
    return row;
  };

  for (const s of activeSales) {
    const r = ensure(s.date);
    r.invSet.add(s.invoiceNo);
    r.grossSales += s.totalAmount;
    r.outputVat += s.taxAmount;
    r.cogs += s.unitCost * s.qty;
    r.grossProfit += s.grossProfit;
  }

  for (const sr of rangeSalesReturns) {
    const r = ensure(sr.date);
    r.returns += sr.totalRefund;
    const returnCost = sr.items.reduce((acc, it) => acc + it.unitCost * it.qty, 0);
    r.cogs -= returnCost;
    r.grossProfit -= sr.subtotal - returnCost;
  }

  for (const e of rangeExpenses) {
    const r = ensure(e.date);
    r.expenses += e.amount;
  }

  for (const p of rangePayroll) {
    if (p.status !== 'Paid') continue;
    const r = ensure(p.date);
    r.payroll += p.totalGross;
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, r]) => {
      const netSales = r.grossSales - r.outputVat - r.returns;
      const netProfit = r.grossProfit - r.expenses - r.payroll;
      const marginPct = netSales > 0 ? (netProfit / netSales) * 100 : 0;
      return {
        month,
        invoices: r.invSet.size,
        grossSales: r.grossSales,
        outputVat: r.outputVat,
        returns: r.returns,
        netSales,
        cogs: Math.max(0, r.cogs),
        grossProfit: r.grossProfit,
        expenses: r.expenses,
        payroll: r.payroll,
        netProfit,
        marginPct,
      };
    });
}

export function computeSalesByMode(activeSales: Sale[]): {
  rows: PaymentModeRow[];
  totalRevenue: number;
  totalInvoices: number;
  totalDiscount: number;
  avgBasket: number;
} {
  const map = new Map<
    string,
    { invSet: Set<string>; lines: number; discount: number; tax: number; total: number }
  >();
  const allInv = new Set<string>();
  let totalRevenue = 0;
  let totalDiscount = 0;

  for (const s of activeSales) {
    const method = s.paymentMethod || 'Other';
    let cur = map.get(method);
    if (!cur) {
      cur = { invSet: new Set<string>(), lines: 0, discount: 0, tax: 0, total: 0 };
      map.set(method, cur);
    }
    cur.invSet.add(s.invoiceNo);
    cur.lines += 1;
    cur.discount += s.discount || 0;
    cur.tax += s.taxAmount || 0;
    cur.total += s.totalAmount;
    allInv.add(s.invoiceNo);
    totalRevenue += s.totalAmount;
    totalDiscount += s.discount || 0;
  }

  const rows = Array.from(map.entries())
    .map(([method, v]) => ({
      method,
      invoices: v.invSet.size,
      lines: v.lines,
      discount: v.discount,
      tax: v.tax,
      total: v.total,
      sharePct: totalRevenue > 0 ? (v.total / totalRevenue) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  return {
    rows,
    totalRevenue,
    totalInvoices: allInv.size,
    totalDiscount,
    avgBasket: allInv.size > 0 ? totalRevenue / allInv.size : 0,
  };
}

export function computeCustomerSales(
  activeSales: Sale[],
  rangeSalesReturns: SalesReturn[],
  customers: Customer[]
): CustomerSalesRow[] {
  const custByName = new Map<string, Customer>();
  for (const c of customers) {
    custByName.set(c.name.trim().toLowerCase(), c);
  }

  const map = new Map<
    string,
    {
      name: string;
      invSet: Set<string>;
      grossSales: number;
      returns: number;
      grossProfit: number;
      creditSales: number;
      lastDate: string;
    }
  >();

  const ensure = (rawName: string) => {
    const clean = (rawName || 'Walk-in Customer').trim();
    const key = clean.toLowerCase();
    let cur = map.get(key);
    if (!cur) {
      cur = {
        name: clean,
        invSet: new Set<string>(),
        grossSales: 0,
        returns: 0,
        grossProfit: 0,
        creditSales: 0,
        lastDate: '',
      };
      map.set(key, cur);
    }
    return cur;
  };

  for (const s of activeSales) {
    const r = ensure(s.customerName);
    r.invSet.add(s.invoiceNo);
    r.grossSales += s.totalAmount;
    r.grossProfit += s.grossProfit;
    if (s.paymentMethod === 'Credit' || s.status === 'Pending') {
      r.creditSales += s.totalAmount;
    }
    if (s.date > r.lastDate) r.lastDate = s.date;
  }

  for (const sr of rangeSalesReturns) {
    const r = ensure(sr.customerName);
    r.returns += sr.totalRefund;
    const retCost = sr.items.reduce((acc, it) => acc + it.unitCost * it.qty, 0);
    r.grossProfit -= sr.subtotal - retCost;
  }

  return Array.from(map.entries())
    .map(([key, r]) => {
      const matched = custByName.get(key);
      const netSales = r.grossSales - r.returns;
      const marginPct = netSales > 0 ? (r.grossProfit / netSales) * 100 : 0;
      return {
        name: matched?.name || r.name,
        phone: matched?.phone || '',
        invoices: r.invSet.size,
        grossSales: r.grossSales,
        returns: r.returns,
        netSales,
        grossProfit: r.grossProfit,
        marginPct,
        creditSales: r.creditSales,
        balanceDue: matched?.balanceDue ?? 0,
        creditLimit: matched?.creditLimit ?? 0,
        lastDate: r.lastDate,
      };
    })
    .sort((a, b) => b.netSales - a.netSales);
}

export function computeSupplierPurchases(
  rangePurchases: Purchase[],
  rangePurchaseReturns: PurchaseReturn[],
  suppliers: Supplier[]
): SupplierPurchaseRow[] {
  const supByName = new Map<string, Supplier>();
  for (const s of suppliers) {
    supByName.set(s.name.trim().toLowerCase(), s);
  }

  const map = new Map<
    string,
    {
      name: string;
      poSet: Set<string>;
      totalPurchased: number;
      returns: number;
      paidAmount: number;
      pendingAmount: number;
      vatAmount: number;
      lastDate: string;
    }
  >();

  const ensure = (rawName: string) => {
    const clean = (rawName || 'Unassigned Supplier').trim();
    const key = clean.toLowerCase();
    let cur = map.get(key);
    if (!cur) {
      cur = {
        name: clean,
        poSet: new Set<string>(),
        totalPurchased: 0,
        returns: 0,
        paidAmount: 0,
        pendingAmount: 0,
        vatAmount: 0,
        lastDate: '',
      };
      map.set(key, cur);
    }
    return cur;
  };

  for (const p of rangePurchases) {
    const r = ensure(p.supplierName);
    r.poSet.add(p.poNo);
    r.totalPurchased += p.totalCost;
    if (p.paymentStatus === 'Paid') r.paidAmount += p.totalCost;
    else r.pendingAmount += p.totalCost;
    r.vatAmount += p.vatAmount ?? 0;
    if (p.date > r.lastDate) r.lastDate = p.date;
  }

  for (const pr of rangePurchaseReturns) {
    const r = ensure(pr.supplierName);
    r.returns += pr.totalRefund;
    r.vatAmount -= pr.taxAmount ?? 0;
  }

  return Array.from(map.entries())
    .map(([key, r]) => {
      const matched = supByName.get(key);
      return {
        name: matched?.name || r.name,
        phone: matched?.phone || '',
        pos: r.poSet.size,
        totalPurchased: r.totalPurchased,
        returns: r.returns,
        netPurchased: r.totalPurchased - r.returns,
        paidAmount: r.paidAmount,
        pendingAmount: r.pendingAmount,
        vatAmount: Math.max(0, r.vatAmount),
        balanceOwed: matched?.balanceOwed ?? 0,
        lastDate: r.lastDate,
      };
    })
    .sort((a, b) => b.netPurchased - a.netPurchased);
}

export function computeStockValuation(products: Product[]): {
  rows: StockValuationRow[];
  categories: CategoryValuationRow[];
  totalCostValue: number;
  totalRetailValue: number;
  totalPotentialProfit: number;
  expiredCount: number;
  nearExpiryCount: number;
} {
  const catMap = new Map<
    string,
    { skus: number; units: number; costValue: number; retailValue: number }
  >();
  let totalCostValue = 0;
  let totalRetailValue = 0;
  let expiredCount = 0;
  let nearExpiryCount = 0;

  const rows: StockValuationRow[] = products.map((p) => {
    const qty = Math.max(0, p.stockQty);
    const costValue = qty * p.costPrice;
    const retailValue = qty * p.sellPrice;
    const exp = getExpiryStatus(p.expiryDate);
    if (exp.state === 'expired' && qty > 0) expiredCount += 1;
    if (exp.state === 'near' && qty > 0) nearExpiryCount += 1;

    totalCostValue += costValue;
    totalRetailValue += retailValue;

    const cat = p.category?.trim() || 'Uncategorized';
    const curCat = catMap.get(cat) ?? { skus: 0, units: 0, costValue: 0, retailValue: 0 };
    curCat.skus += 1;
    curCat.units += qty;
    curCat.costValue += costValue;
    curCat.retailValue += retailValue;
    catMap.set(cat, curCat);

    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: cat,
      unit: p.unit,
      stockQty: p.stockQty,
      costPrice: p.costPrice,
      sellPrice: p.sellPrice,
      costValue,
      retailValue,
      potentialProfit: retailValue - costValue,
      expiryDate: p.expiryDate ?? '',
      expiryState: exp.state,
      daysLeft: exp.daysLeft,
    };
  });

  rows.sort((a, b) => b.costValue - a.costValue);

  const categories = Array.from(catMap.entries())
    .map(([category, c]) => ({
      category,
      skus: c.skus,
      units: c.units,
      costValue: c.costValue,
      retailValue: c.retailValue,
      potentialProfit: c.retailValue - c.costValue,
    }))
    .sort((a, b) => b.costValue - a.costValue);

  return {
    rows,
    categories,
    totalCostValue,
    totalRetailValue,
    totalPotentialProfit: totalRetailValue - totalCostValue,
    expiredCount,
    nearExpiryCount,
  };
}

export function computeExpenseBreakdown(
  rangeExpenses: Expense[],
  rangePayroll: PayrollRun[]
): ExpenseBreakdownResult {
  const paidPayroll = rangePayroll.filter((p) => p.status === 'Paid');
  const totalExpenses = rangeExpenses.reduce((a, e) => a + e.amount, 0);
  const totalPayroll = paidPayroll.reduce((a, p) => a + p.totalGross, 0);
  const combinedOutflow = totalExpenses + totalPayroll;

  const catMap = new Map<string, { count: number; amount: number }>();
  const methodMap = new Map<string, { count: number; amount: number }>();
  const monthMap = new Map<string, { expenses: number; payroll: number }>();

  for (const e of rangeExpenses) {
    const c = catMap.get(e.category) ?? { count: 0, amount: 0 };
    c.count += 1;
    c.amount += e.amount;
    catMap.set(e.category, c);

    const m = methodMap.get(e.paymentMethod || 'Cash') ?? { count: 0, amount: 0 };
    m.count += 1;
    m.amount += e.amount;
    methodMap.set(e.paymentMethod || 'Cash', m);

    const mo = (e.date || '').slice(0, 7) || 'Unknown';
    const mc = monthMap.get(mo) ?? { expenses: 0, payroll: 0 };
    mc.expenses += e.amount;
    monthMap.set(mo, mc);
  }

  for (const p of paidPayroll) {
    const c = catMap.get('Payroll (Salaries)') ?? { count: 0, amount: 0 };
    c.count += 1;
    c.amount += p.totalGross;
    catMap.set('Payroll (Salaries)', c);

    const mo = (p.date || '').slice(0, 7) || 'Unknown';
    const mc = monthMap.get(mo) ?? { expenses: 0, payroll: 0 };
    mc.payroll += p.totalGross;
    monthMap.set(mo, mc);
  }

  const byCategory = Array.from(catMap.entries())
    .map(([category, v]) => ({
      category,
      count: v.count,
      amount: v.amount,
      sharePct: combinedOutflow > 0 ? (v.amount / combinedOutflow) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const byMethod = Array.from(methodMap.entries())
    .map(([method, v]) => ({
      method,
      count: v.count,
      amount: v.amount,
      sharePct: totalExpenses > 0 ? (v.amount / totalExpenses) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const byMonth = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({
      month,
      expenses: v.expenses,
      payroll: v.payroll,
      total: v.expenses + v.payroll,
    }));

  return { totalExpenses, totalPayroll, combinedOutflow, byCategory, byMethod, byMonth };
}

export function computeTrialBalance(
  accounts: Account[],
  products: Product[],
  customers: Customer[],
  suppliers: Supplier[],
  sales: Sale[],
  purchases: Purchase[],
  expenses: Expense[],
  payrollRuns: PayrollRun[],
  journals: JournalEntry[]
): { rows: TrialBalanceRow[]; totalDebit: number; totalCredit: number; diff: number } {
  const map = new Map<string, TrialBalanceRow>();
  const add = (
    accountName: string,
    accountType: string,
    debit: number,
    credit: number,
    source: 'Ledger' | 'Journal'
  ) => {
    const key = `${accountType}:${accountName.trim().toLowerCase()}`;
    const existing = map.get(key) ?? {
      accountName: accountName.trim(),
      accountType,
      debit: 0,
      credit: 0,
      netDebit: 0,
      netCredit: 0,
      source,
    };
    existing.debit += debit;
    existing.credit += credit;
    map.set(key, existing);
  };

  const cashBank = accounts.reduce((a, x) => a + x.balance, 0);
  if (cashBank >= 0) add('Cash & Bank Accounts', 'Asset', cashBank, 0, 'Ledger');
  else add('Cash & Bank Accounts', 'Asset', 0, Math.abs(cashBank), 'Ledger');

  const stockVal = products.reduce((a, p) => a + Math.max(0, p.stockQty) * p.costPrice, 0);
  if (stockVal > 0) add('Inventory / Stock', 'Asset', stockVal, 0, 'Ledger');

  const ar = customers.reduce((a, c) => a + Math.max(0, c.balanceDue), 0);
  if (ar > 0) add('Accounts Receivable', 'Asset', ar, 0, 'Ledger');

  const ap = suppliers.reduce((a, s) => a + Math.max(0, s.balanceOwed), 0);
  if (ap > 0) add('Accounts Payable', 'Liability', 0, ap, 'Ledger');

  const salesNet = sales
    .filter((s) => s.status !== 'Voided')
    .reduce((a, s) => a + (s.totalAmount - s.taxAmount), 0);
  if (salesNet > 0) add('Sales Revenue (excl. VAT)', 'Income', 0, salesNet, 'Ledger');

  const outputVat = sales
    .filter((s) => s.status !== 'Voided')
    .reduce((a, s) => a + Math.max(0, s.taxAmount), 0);
  if (outputVat > 0) add('Output VAT Payable', 'Liability', 0, outputVat, 'Ledger');

  const purchTotal = purchases
    .filter((p) => p.status !== 'Cancelled')
    .reduce((a, p) => a + p.totalCost, 0);
  if (purchTotal > 0) add('Purchases / Cost of Stock', 'Expense', purchTotal, 0, 'Ledger');

  const expTotal = expenses.reduce((a, e) => a + e.amount, 0);
  if (expTotal > 0) add('Operating Expenses', 'Expense', expTotal, 0, 'Ledger');

  const payTotal = payrollRuns
    .filter((r) => r.status === 'Paid')
    .reduce((a, r) => a + r.totalGross, 0);
  if (payTotal > 0) add('Payroll Expense', 'Expense', payTotal, 0, 'Ledger');

  for (const j of journals) {
    for (const ln of j.lines) {
      add(ln.accountName, ln.accountType, ln.debit, ln.credit, 'Journal');
    }
  }

  const rows = Array.from(map.values()).map((r) => {
    const net = r.debit - r.credit;
    return {
      ...r,
      netDebit: net > 0 ? net : 0,
      netCredit: net < 0 ? Math.abs(net) : 0,
    };
  });

  rows.sort((a, b) => a.accountType.localeCompare(b.accountType) || a.accountName.localeCompare(b.accountName));

  const totalDebit = rows.reduce((a, r) => a + r.netDebit, 0);
  const totalCredit = rows.reduce((a, r) => a + r.netCredit, 0);
  return { rows, totalDebit, totalCredit, diff: totalDebit - totalCredit };
}

export function computeTaxReconciliation(
  activeSales: Sale[],
  rangeSalesReturns: SalesReturn[],
  rangePurchases: Purchase[],
  rangePurchaseReturns: PurchaseReturn[],
  rangeTdsEntries: TdsEntry[],
  rangeTaxPayments: TaxPayment[]
): TaxReconciliationResult {
  const taxableSales = activeSales.reduce((a, s) => a + Math.max(0, s.totalAmount - s.taxAmount), 0);
  const outputVatGross = activeSales.reduce((a, s) => a + Math.max(0, s.taxAmount), 0);
  const salesReturnVat = rangeSalesReturns.reduce((a, r) => a + Math.max(0, r.taxAmount), 0);
  const netOutputVat = Math.max(0, outputVatGross - salesReturnVat);

  const purchaseTotal = rangePurchases.reduce((a, p) => a + p.totalCost, 0);
  const inputVatGross = rangePurchases.reduce((a, p) => a + Math.max(0, p.vatAmount ?? 0), 0);
  const purchaseReturnVat = rangePurchaseReturns.reduce((a, r) => a + Math.max(0, r.taxAmount), 0);
  const netInputVat = Math.max(0, inputVatGross - purchaseReturnVat);

  const netVatPayable = netOutputVat - netInputVat;
  const vatDeposited = rangeTaxPayments
    .filter((t) => t.kind === 'VAT')
    .reduce((a, t) => a + t.amount, 0);
  const vatBalanceDue = netVatPayable - vatDeposited;

  const tdsDeducted = rangeTdsEntries.reduce((a, t) => a + t.tdsAmount, 0);
  const tdsDeposited = rangeTaxPayments
    .filter((t) => t.kind === 'TDS')
    .reduce((a, t) => a + t.amount, 0);
  const tdsBalanceDue = tdsDeducted - tdsDeposited;

  return {
    taxableSales,
    outputVatGross,
    salesReturnVat,
    netOutputVat,
    purchaseTotal,
    inputVatGross,
    purchaseReturnVat,
    netInputVat,
    netVatPayable,
    vatDeposited,
    vatBalanceDue,
    tdsDeducted,
    tdsDeposited,
    tdsBalanceDue,
  };
}
