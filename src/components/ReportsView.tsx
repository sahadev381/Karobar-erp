import { useMemo, useState } from 'react';
import { Download, MessageCircle, Printer, Search } from 'lucide-react';
import {
  Account,
  BillTemplate,
  CurrencyCode,
  Customer,
  CustomerDeposit,
  Expense,
  JournalEntry,
  Payment,
  PayrollRun,
  Product,
  Purchase,
  PurchaseReturn,
  Sale,
  SalesReturn,
  StaffAdvance,
  Supplier,
  TaxPayment,
  TdsEntry,
  formatMoney,
  todayIso,
} from '../types/erp';
import { getFiscalYearAdRange, getNepaliFiscalYear } from '../lib/nepaliDate';
import { exportSheetFile } from '../lib/excelIO';
import { buildSupplierWhatsAppHref, buildUdhaaroReminderWhatsAppHref } from '../lib/whatsapp';
import {
  computeCustomerSales,
  computeExpenseBreakdown,
  computeMonthlyPnl,
  computeSalesByMode,
  computeStockValuation,
  computeSupplierPurchases,
  computeTaxReconciliation,
  computeTrialBalance,
} from '../lib/reportAnalytics';
import { DualDatePicker } from './DualDatePicker';
import { RevenueTrendChart } from './RevenueTrendChart';
import { IrdRegisterView } from './IrdRegisterView';
import {
  CustomerSalesPanel,
  ExpenseReportPanel,
  MonthlyPnlPanel,
  SalesSummaryPanel,
  StockValuationPanel,
  SupplierPurchasesPanel,
  TaxReconciliationPanel,
  TrialBalancePanel,
} from './ExtendedReportPanels';
import { useLanguage } from '../context/LanguageContext';

type ReportTab =
  | 'pnl'
  | 'monthly-pnl'
  | 'balance-sheet'
  | 'cash-flow'
  | 'trial-balance'
  | 'sales-summary'
  | 'trend'
  | 'customer-sales'
  | 'supplier-purchases'
  | 'aging'
  | 'item-profit'
  | 'stock-valuation'
  | 'item-flow'
  | 'low-stock'
  | 'expense-report'
  | 'vat'
  | 'bikri'
  | 'kharid';

interface ReportsViewProps {
  shopName?: string;
  currency: CurrencyCode;
  taxRate?: number;
  billTemplate?: BillTemplate;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  salesReturns?: SalesReturn[];
  purchaseReturns?: PurchaseReturn[];
  customers: Customer[];
  suppliers?: Supplier[];
  accounts?: Account[];
  payments?: Payment[];
  deposits?: CustomerDeposit[];
  journals?: JournalEntry[];
  payrollRuns?: PayrollRun[];
  staffAdvances?: StaffAdvance[];
  tdsEntries?: TdsEntry[];
  taxPayments?: TaxPayment[];
}

export function ReportsView({
  shopName = 'My Retail Shop',
  currency,
  taxRate = 13,
  billTemplate,
  products,
  sales,
  purchases,
  expenses,
  salesReturns = [],
  purchaseReturns = [],
  customers,
  suppliers = [],
  accounts = [],
  payments = [],
  deposits = [],
  journals = [],
  payrollRuns = [],
  staffAdvances = [],
  tdsEntries = [],
  taxPayments = [],
}: ReportsViewProps) {
  const { t, lang } = useLanguage();
  const today = todayIso();
  const currentFy = getNepaliFiscalYear(today) || '2083/84';
  const fyRange = getFiscalYearAdRange(currentFy);

  const [tab, setTab] = useState<ReportTab>('pnl');
  const [startDate, setStartDate] = useState(fyRange?.start ?? '');
  const [endDate, setEndDate] = useState(today);
  const [agingSearch, setAgingSearch] = useState('');
  const [itemProfitSearch, setItemProfitSearch] = useState('');
  const [flowFilter, setFlowFilter] = useState<'all' | 'slow' | 'never' | 'oos'>('all');
  const [flowIdleDays, setFlowIdleDays] = useState<30 | 60 | 90>(60);
  const [flowSearch, setFlowSearch] = useState('');

  const applyFy = (fy: string) => {
    const r = getFiscalYearAdRange(fy);
    if (r) {
      setStartDate(r.start);
      setEndDate(r.end);
    }
  };

  const applyMonthPreset = () => {
    setStartDate(`${today.slice(0, 7)}-01`);
    setEndDate(today);
  };

  const applyLast30Preset = () => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - 29);
    setStartDate(d.toISOString().slice(0, 10));
    setEndDate(today);
  };

  const inRange = (d: string) => {
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const activeSales = useMemo(
    () => sales.filter((s) => s.status !== 'Voided' && inRange(s.date)),
    [sales, startDate, endDate]
  );
  const voidedSales = useMemo(
    () => sales.filter((s) => s.status === 'Voided' && inRange(s.date)),
    [sales, startDate, endDate]
  );
  const rangeExpenses = useMemo(
    () => expenses.filter((e) => inRange(e.date)),
    [expenses, startDate, endDate]
  );
  const rangePurchases = useMemo(
    () => purchases.filter((p) => p.status !== 'Cancelled' && inRange(p.date)),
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
  const rangePayroll = useMemo(
    () => payrollRuns.filter((r) => inRange(r.date)),
    [payrollRuns, startDate, endDate]
  );
  const rangeTdsEntries = useMemo(
    () => tdsEntries.filter((e) => inRange(e.date)),
    [tdsEntries, startDate, endDate]
  );
  const rangeTaxPayments = useMemo(
    () => taxPayments.filter((p) => inRange(p.date)),
    [taxPayments, startDate, endDate]
  );

  // P&L summary (includes returns & paid payroll)
  const pnl = useMemo(() => {
    const revenue = activeSales.reduce((a, s) => a + s.totalAmount, 0);
    const discounts = activeSales.reduce((a, s) => a + (s.discount || 0), 0);
    const tax = activeSales.reduce((a, s) => a + s.taxAmount, 0);
    const returnsTotal = rangeSalesReturns.reduce((a, r) => a + r.totalRefund, 0);
    const returnVat = rangeSalesReturns.reduce((a, r) => a + r.taxAmount, 0);
    const returnCost = rangeSalesReturns.reduce(
      (a, r) => a + r.items.reduce((s, it) => s + it.unitCost * it.qty, 0),
      0
    );
    const returnSubtotal = rangeSalesReturns.reduce((a, r) => a + r.subtotal, 0);

    const netSales = revenue - tax - (returnsTotal - returnVat);
    const cogs = Math.max(0, activeSales.reduce((a, s) => a + s.unitCost * s.qty, 0) - returnCost);
    const grossProfit = activeSales.reduce((a, s) => a + s.grossProfit, 0) - (returnSubtotal - returnCost);
    const opExpenses = rangeExpenses.reduce((a, e) => a + e.amount, 0);
    const payrollPaid = rangePayroll
      .filter((r) => r.status === 'Paid')
      .reduce((a, r) => a + r.totalGross, 0);
    const totalExpenses = opExpenses + payrollPaid;
    const netProfit = grossProfit - totalExpenses;
    const grossMarginPct = netSales > 0 ? (grossProfit / netSales) * 100 : 0;
    const netMarginPct = netSales > 0 ? (netProfit / netSales) * 100 : 0;

    const expByCat = new Map<string, number>();
    for (const e of rangeExpenses) {
      expByCat.set(e.category, (expByCat.get(e.category) ?? 0) + e.amount);
    }
    return {
      revenue,
      discounts,
      tax,
      returnsTotal,
      netSales,
      cogs,
      grossProfit,
      opExpenses,
      payrollPaid,
      totalExpenses,
      netProfit,
      grossMarginPct,
      netMarginPct,
      expByCat: Array.from(expByCat.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [activeSales, rangeSalesReturns, rangeExpenses, rangePayroll]);

  // Extended Analytics
  const monthlyPnl = useMemo(
    () => computeMonthlyPnl(activeSales, rangeSalesReturns, rangeExpenses, rangePayroll),
    [activeSales, rangeSalesReturns, rangeExpenses, rangePayroll]
  );
  const salesModeData = useMemo(() => computeSalesByMode(activeSales), [activeSales]);
  const customerSalesRows = useMemo(
    () => computeCustomerSales(activeSales, rangeSalesReturns, customers),
    [activeSales, rangeSalesReturns, customers]
  );
  const supplierPurchaseRows = useMemo(
    () => computeSupplierPurchases(rangePurchases, rangePurchaseReturns, suppliers),
    [rangePurchases, rangePurchaseReturns, suppliers]
  );
  const stockValuation = useMemo(() => computeStockValuation(products), [products]);
  const expenseBreakdown = useMemo(
    () => computeExpenseBreakdown(rangeExpenses, rangePayroll),
    [rangeExpenses, rangePayroll]
  );
  const trialBalance = useMemo(
    () =>
      computeTrialBalance(
        accounts,
        products,
        customers,
        suppliers,
        sales,
        purchases,
        expenses,
        payrollRuns,
        journals
      ),
    [accounts, products, customers, suppliers, sales, purchases, expenses, payrollRuns, journals]
  );
  const taxReconciliation = useMemo(
    () =>
      computeTaxReconciliation(
        activeSales,
        rangeSalesReturns,
        rangePurchases,
        rangePurchaseReturns,
        rangeTdsEntries,
        rangeTaxPayments
      ),
    [activeSales, rangeSalesReturns, rangePurchases, rangePurchaseReturns, rangeTdsEntries, rangeTaxPayments]
  );

  // Udhaaro Aging (AR)
  const agingRows = useMemo(() => {
    const nowMs = Date.now();
    return customers
      .filter((c) => c.balanceDue > 0)
      .map((c) => {
        const lastSale = sales
          .filter((s) => s.customerName === c.name && s.status !== 'Voided')
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        const ageDays = lastSale
          ? Math.max(0, Math.floor((nowMs - new Date(lastSale.date).getTime()) / 86400000))
          : 0;
        const bucket =
          ageDays <= 7 ? '0–7 days' : ageDays <= 30 ? '8–30 days' : ageDays <= 60 ? '31–60 days' : '60+ days';
        return {
          name: c.name,
          phone: c.phone,
          lastDate: lastSale?.date ?? '—',
          ageDays,
          bucket,
          balanceDue: c.balanceDue,
        };
      })
      .sort((a, b) => b.balanceDue - a.balanceDue);
  }, [customers, sales]);

  // Supplier Payables (AP) Aging
  const apAgingRows = useMemo(() => {
    const nowMs = Date.now();
    return suppliers
      .filter((s) => s.balanceOwed > 0)
      .map((s) => {
        const lastPo = purchases
          .filter((p) => p.supplierName === s.name && p.status !== 'Cancelled')
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        const ageDays = lastPo
          ? Math.max(0, Math.floor((nowMs - new Date(lastPo.date).getTime()) / 86400000))
          : 0;
        const bucket =
          ageDays <= 7 ? '0–7 days' : ageDays <= 30 ? '8–30 days' : ageDays <= 60 ? '31–60 days' : '60+ days';
        return {
          name: s.name,
          phone: s.phone,
          lastDate: lastPo?.date ?? '—',
          ageDays,
          bucket,
          balanceOwed: s.balanceOwed,
        };
      })
      .sort((a, b) => b.balanceOwed - a.balanceOwed);
  }, [suppliers, purchases]);

  const arBuckets = useMemo(() => {
    const b = { '0–7 days': 0, '8–30 days': 0, '31–60 days': 0, '60+ days': 0 };
    for (const r of agingRows) b[r.bucket as keyof typeof b] += r.balanceDue;
    return b;
  }, [agingRows]);

  const filteredArAging = useMemo(() => {
    const q = agingSearch.trim().toLowerCase();
    if (!q) return agingRows;
    return agingRows.filter((r) => r.name.toLowerCase().includes(q) || r.phone.toLowerCase().includes(q));
  }, [agingRows, agingSearch]);

  const filteredApAging = useMemo(() => {
    const q = agingSearch.trim().toLowerCase();
    if (!q) return apAgingRows;
    return apAgingRows.filter((r) => r.name.toLowerCase().includes(q) || r.phone.toLowerCase().includes(q));
  }, [apAgingRows, agingSearch]);

  // Item-wise Profit
  const itemProfitRows = useMemo(() => {
    const map = new Map<
      string,
      { sku: string; name: string; qty: number; revenue: number; cost: number; profit: number }
    >();
    for (const s of activeSales) {
      const key = s.sku || s.productName;
      const prev = map.get(key) ?? { sku: s.sku, name: s.productName, qty: 0, revenue: 0, cost: 0, profit: 0 };
      prev.qty += s.qty;
      prev.revenue += s.totalAmount;
      prev.cost += s.unitCost * s.qty;
      prev.profit += s.grossProfit;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .map((r) => ({ ...r, marginPct: r.revenue > 0 ? (r.profit / r.revenue) * 100 : 0 }))
      .sort((a, b) => b.profit - a.profit);
  }, [activeSales]);

  const filteredItemProfit = useMemo(() => {
    const q = itemProfitSearch.trim().toLowerCase();
    if (!q) return itemProfitRows;
    return itemProfitRows.filter((r) => r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q));
  }, [itemProfitRows, itemProfitSearch]);

  // Low-Stock Reorder
  const lowStockRows = useMemo(
    () =>
      products
        .filter((p) => p.stockQty <= p.reorderLevel)
        .map((p) => ({
          ...p,
          suggestedQty: Math.max(1, p.reorderLevel * 2 - p.stockQty),
          estCost: Math.max(1, p.reorderLevel * 2 - p.stockQty) * p.costPrice,
        }))
        .sort((a, b) => a.stockQty - b.stockQty),
    [products]
  );

  const reorderGroups = useMemo(() => {
    const bySup = new Map<string, { name: string; supplier?: Supplier; items: Product[] }>();
    for (const item of lowStockRows) {
      const name = item.supplierName?.trim() || 'Unassigned Supplier';
      const key = name.toLowerCase();
      const existing = bySup.get(key);
      if (existing) existing.items.push(item);
      else {
        const matched = suppliers.find((s) => s.name.trim().toLowerCase() === key);
        bySup.set(key, { name, supplier: matched, items: [item] });
      }
    }
    return Array.from(bySup.values()).sort((a, b) => b.items.length - a.items.length);
  }, [lowStockRows, suppliers]);

  // Balance Sheet (Snapshot + Returns + Journals)
  const balanceSheet = useMemo(() => {
    const cashBank = accounts.reduce((a, acc) => a + acc.balance, 0);
    const inventoryCost = products.reduce((a, p) => a + Math.max(0, p.stockQty) * p.costPrice, 0);
    const ar = customers.reduce((a, c) => a + Math.max(0, c.balanceDue), 0);
    const inputVatGross = purchases
      .filter((p) => p.status !== 'Cancelled')
      .reduce((a, p) => a + Math.max(0, p.vatAmount ?? 0), 0);
    const prVat = purchaseReturns.reduce((a, r) => a + Math.max(0, r.taxAmount), 0);
    const inputVat = Math.max(0, inputVatGross - prVat);
    const pendingAdvAsset = staffAdvances
      .filter((a) => a.status === 'Pending')
      .reduce((s, a) => s + a.amount, 0);

    let jvAssets = 0;
    let jvLiab = 0;
    let jvEquity = 0;
    for (const j of journals) {
      for (const ln of j.lines) {
        if (ln.accountType === 'Asset') jvAssets += ln.debit - ln.credit;
        else if (ln.accountType === 'Liability') jvLiab += ln.credit - ln.debit;
        else if (ln.accountType === 'Equity') jvEquity += ln.credit - ln.debit;
      }
    }

    const ap = suppliers.reduce((a, s) => a + Math.max(0, s.balanceOwed), 0);
    const outputVatGross = sales
      .filter((s) => s.status !== 'Voided')
      .reduce((a, s) => a + Math.max(0, s.taxAmount), 0);
    const srVat = salesReturns.reduce((a, r) => a + Math.max(0, r.taxAmount), 0);
    const outputVat = Math.max(0, outputVatGross - srVat);
    const openDeposits = deposits.reduce(
      (a, d) => a + Math.max(0, d.status === 'Refunded' ? 0 : d.amount - d.appliedAmount),
      0
    );
    const tdsDeducted = tdsEntries.reduce((a, te) => a + te.tdsAmount, 0);
    const tdsPaid = taxPayments.filter((p) => p.kind === 'TDS').reduce((a, p) => a + p.amount, 0);
    const vatPaid = taxPayments.filter((p) => p.kind === 'VAT').reduce((a, p) => a + p.amount, 0);
    const tdsPayable = Math.max(0, tdsDeducted - tdsPaid);
    const netVatLiab = Math.max(0, outputVat - vatPaid);

    const allTimeGross = sales
      .filter((s) => s.status !== 'Voided')
      .reduce((a, s) => a + s.grossProfit, 0);
    const allTimeRetProfit = salesReturns.reduce(
      (a, r) => a + (r.subtotal - r.items.reduce((s, it) => s + it.unitCost * it.qty, 0)),
      0
    );
    const allTimeExp =
      expenses.reduce((a, e) => a + e.amount, 0) +
      payrollRuns.filter((r) => r.status === 'Paid').reduce((a, r) => a + r.totalGross, 0);
    const retainedEarnings = allTimeGross - allTimeRetProfit - allTimeExp;

    const assets = [
      { label: 'Cash & Bank Balances', amount: cashBank },
      { label: 'Inventory / Stock (at Cost)', amount: inventoryCost },
      { label: 'Accounts Receivable (AR)', amount: ar },
      { label: 'Input VAT Credit (net of returns)', amount: inputVat },
      { label: 'Staff Advances Receivable', amount: pendingAdvAsset },
      ...(Math.abs(jvAssets) > 0.01 ? [{ label: 'Journal Adjustments (Assets)', amount: jvAssets }] : []),
    ];
    const totalAssets = assets.reduce((a, r) => a + r.amount, 0);

    const liabilities = [
      { label: 'Accounts Payable (AP)', amount: ap },
      { label: 'Output VAT Payable (net of returns & deposits)', amount: netVatLiab },
      { label: 'Customer Advances & Deposits', amount: openDeposits },
      { label: 'TDS Payable (net of deposits)', amount: tdsPayable },
      ...(Math.abs(jvLiab) > 0.01 ? [{ label: 'Journal Adjustments (Liabilities)', amount: jvLiab }] : []),
    ];
    const totalLiabilities = liabilities.reduce((a, r) => a + r.amount, 0);

    const equity = [
      { label: 'Retained Earnings / Cumulative Net Profit', amount: retainedEarnings },
      ...(Math.abs(jvEquity) > 0.01 ? [{ label: 'Owner Capital & Journal Equity', amount: jvEquity }] : []),
      {
        label: 'Opening Equity / Balancing Figure',
        amount: totalAssets - totalLiabilities - (retainedEarnings + jvEquity),
      },
    ];
    const totalEquity = equity.reduce((a, r) => a + r.amount, 0);

    return { assets, totalAssets, liabilities, totalLiabilities, equity, totalEquity };
  }, [
    accounts,
    products,
    customers,
    suppliers,
    sales,
    salesReturns,
    purchases,
    purchaseReturns,
    expenses,
    deposits,
    journals,
    payrollRuns,
    staffAdvances,
    tdsEntries,
    taxPayments,
  ]);

  // Cash Flow (Period)
  const cashFlow = useMemo(() => {
    const cashSales = activeSales
      .filter((s) => s.paymentMethod !== 'Credit' && s.status !== 'Pending')
      .reduce((a, s) => a + s.totalAmount, 0);
    const paymentsIn = payments
      .filter((p) => p.type === 'in' && inRange(p.date))
      .reduce((a, p) => a + p.amount, 0);
    const supplierRefundsIn = rangePurchaseReturns
      .filter((r) => r.refundMethod !== 'Adjust Payable')
      .reduce((a, r) => a + r.totalRefund, 0);

    const purchasesPaid = rangePurchases
      .filter((p) => p.paymentStatus === 'Paid')
      .reduce((a, p) => a + p.totalCost, 0);
    const salesRefundsOut = rangeSalesReturns
      .filter((r) => r.refundMethod !== 'Adjust Udhaaro')
      .reduce((a, r) => a + r.totalRefund, 0);
    const expOut = rangeExpenses.reduce((a, e) => a + e.amount, 0);
    const paymentsOut = payments
      .filter((p) => p.type === 'out' && inRange(p.date))
      .reduce((a, p) => a + p.amount, 0);
    const payrollOut = payrollRuns
      .filter((r) => r.status === 'Paid' && inRange(r.date))
      .reduce((a, r) => a + r.totalNet, 0);
    const taxOut = taxPayments
      .filter((tItem) => inRange(tItem.date))
      .reduce((a, tItem) => a + tItem.amount, 0);

    const operatingIn = cashSales + paymentsIn + supplierRefundsIn;
    const operatingOut = purchasesPaid + salesRefundsOut + expOut + paymentsOut + payrollOut + taxOut;
    const netOperating = operatingIn - operatingOut;

    const depositsIn = deposits
      .filter((d) => inRange(d.date))
      .reduce((a, d) => a + d.amount, 0);
    const staffAdvOut = staffAdvances
      .filter((a) => inRange(a.date))
      .reduce((s, a) => s + a.amount, 0);
    const netFinancing = depositsIn - staffAdvOut;

    return {
      cashSales,
      paymentsIn,
      supplierRefundsIn,
      purchasesPaid,
      salesRefundsOut,
      expOut,
      paymentsOut,
      payrollOut,
      taxOut,
      operatingIn,
      operatingOut,
      netOperating,
      depositsIn,
      staffAdvOut,
      netFinancing,
      netCashFlow: netOperating + netFinancing,
    };
  }, [
    activeSales,
    rangePurchases,
    rangeSalesReturns,
    rangePurchaseReturns,
    rangeExpenses,
    payments,
    deposits,
    payrollRuns,
    staffAdvances,
    taxPayments,
    startDate,
    endDate,
  ]);

  // Item Flow & Slow-Moving Stock
  const itemFlowRows = useMemo(() => {
    const todayMs = new Date(`${today}T00:00:00`).getTime();
    const purchasedMap = new Map<string, number>();
    for (const p of purchases) {
      if (p.status === 'Cancelled' || !p.productId) continue;
      purchasedMap.set(p.productId, (purchasedMap.get(p.productId) ?? 0) + p.qty);
    }
    const soldMap = new Map<string, { qty: number; lastDate: string }>();
    for (const s of sales) {
      if (s.status === 'Voided' || !s.productId) continue;
      const cur = soldMap.get(s.productId) ?? { qty: 0, lastDate: '' };
      cur.qty += s.qty;
      if (s.date > cur.lastDate) cur.lastDate = s.date;
      soldMap.set(s.productId, cur);
    }
    return products
      .map((p) => {
        const bought = purchasedMap.get(p.id) ?? 0;
        const sold = soldMap.get(p.id)?.qty ?? 0;
        const lastSaleDate = soldMap.get(p.id)?.lastDate ?? '';
        const daysIdle = lastSaleDate
          ? Math.max(0, Math.round((todayMs - new Date(`${lastSaleDate}T00:00:00`).getTime()) / 86400000))
          : 999;
        const stockValue = Math.round(Math.max(0, p.stockQty) * p.costPrice * 100) / 100;
        const isSlow = p.stockQty > 0 && (sold === 0 || daysIdle >= flowIdleDays);
        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          bought,
          sold,
          stockQty: p.stockQty,
          stockValue,
          lastSaleDate,
          daysIdle,
          isSlow,
        };
      })
      .sort((a, b) => Number(b.isSlow) - Number(a.isSlow) || b.stockValue - a.stockValue);
  }, [products, purchases, sales, today, flowIdleDays]);

  const filteredItemFlow = useMemo(() => {
    const q = flowSearch.trim().toLowerCase();
    return itemFlowRows.filter((r) => {
      if (flowFilter === 'slow' && !r.isSlow) return false;
      if (flowFilter === 'never' && r.sold > 0) return false;
      if (flowFilter === 'oos' && r.stockQty > 0) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q);
    });
  }, [itemFlowRows, flowFilter, flowSearch]);

  const REPORT_GROUPS: { title: string; items: { id: ReportTab; label: string }[] }[] = [
    {
      title: t('वित्तीय विवरण', 'Financial Statements'),
      items: [
        { id: 'pnl', label: t('नाफा-नोक्सान (P&L)', 'Profit & Loss') },
        { id: 'monthly-pnl', label: t('मासिक तुलनात्मक P&L', 'Monthly P&L') },
        { id: 'balance-sheet', label: t('वासलात (Balance Sheet)', 'Balance Sheet') },
        { id: 'cash-flow', label: t('नगद प्रवाह', 'Cash Flow') },
        { id: 'trial-balance', label: t('सन्तुलन परीक्षण', 'Trial Balance') },
      ],
    },
    {
      title: t('बिक्री र पार्टी', 'Sales & Parties'),
      items: [
        { id: 'sales-summary', label: t('भुक्तानी माध्यम बिक्री', 'Sales by Mode') },
        { id: 'trend', label: t('बिक्री ट्रेन्ड', 'Sales Trend') },
        { id: 'customer-sales', label: t('ग्राहक अनुसार बिक्री', 'Customer Sales') },
        { id: 'supplier-purchases', label: t('आपूर्तिकर्ता खरिद', 'Supplier Purchases') },
        { id: 'aging', label: t('उधारो अवधि (AR/AP)', 'Aging (AR / AP)') },
      ],
    },
    {
      title: t('स्टक र नाफा', 'Inventory & Margin'),
      items: [
        { id: 'item-profit', label: t('सामान अनुसार नाफा', 'Item-wise Profit') },
        { id: 'stock-valuation', label: t('स्टक मूल्याङ्कन / म्याद', 'Stock Valuation') },
        { id: 'item-flow', label: t('सुस्त स्टक / प्रवाह', 'Item Flow') },
        { id: 'low-stock', label: t('कम स्टक अर्डर', 'Low-Stock Reorder') },
      ],
    },
    {
      title: t('खर्च र तलब', 'Expenses & Payroll'),
      items: [{ id: 'expense-report', label: t('खर्च र तलब सारांश', 'Expenses & Payroll') }],
    },
    {
      title: t('कर र IRD खाता', 'Tax & IRD Compliance'),
      items: [
        { id: 'vat', label: t('VAT र TDS मिलान', 'VAT & TDS Summary') },
        { id: 'bikri', label: t('बिक्री खाता (IRD)', 'Bikri Khata (IRD)') },
        { id: 'kharid', label: t('खरिद खाता (IRD)', 'Kharid Khata (IRD)') },
      ],
    },
  ];

  const allReportItems = REPORT_GROUPS.flatMap((g) => g.items);
  const activeTabLabel = allReportItems.find((i) => i.id === tab)?.label ?? 'Report';

  const handleExportCurrent = () => {
    if (tab === 'pnl') {
      exportSheetFile(
        'Profit_Loss',
        ['Line Item', 'Amount (NRS)'],
        [
          ['Gross Revenue (incl. VAT)', pnl.revenue],
          ['Discounts Given (memo)', pnl.discounts],
          ['Less: Output VAT / Tax', -pnl.tax],
          ['Less: Sales Returns', -pnl.returnsTotal],
          ['Net Sales', pnl.netSales],
          ['Less: Cost of Goods Sold (COGS)', -pnl.cogs],
          ['Gross Profit', pnl.grossProfit],
          ['Gross Margin %', Number(pnl.grossMarginPct.toFixed(2))],
          ...pnl.expByCat.map(([cat, amt]) => [`Expense: ${cat}`, -amt]),
          ['Paid Staff Payroll', -pnl.payrollPaid],
          ['Total Operating Outflow', -pnl.totalExpenses],
          ['Net Profit', pnl.netProfit],
          ['Net Margin %', Number(pnl.netMarginPct.toFixed(2))],
        ],
        'xlsx'
      );
    } else if (tab === 'monthly-pnl') {
      exportSheetFile(
        'Monthly_Comparative_PnL',
        ['Month', 'Bills', 'Gross Sales', 'Returns', 'Net Sales', 'COGS', 'Gross Profit', 'Expenses', 'Payroll', 'Net Profit', 'Margin %'],
        monthlyPnl.map((r) => [
          r.month,
          r.invoices,
          Number(r.grossSales.toFixed(2)),
          Number(r.returns.toFixed(2)),
          Number(r.netSales.toFixed(2)),
          Number(r.cogs.toFixed(2)),
          Number(r.grossProfit.toFixed(2)),
          Number(r.expenses.toFixed(2)),
          Number(r.payroll.toFixed(2)),
          Number(r.netProfit.toFixed(2)),
          Number(r.marginPct.toFixed(2)),
        ]),
        'xlsx'
      );
    } else if (tab === 'balance-sheet') {
      exportSheetFile(
        'Balance_Sheet',
        ['Section', 'Line Item', 'Amount (NRS)'],
        [
          ...balanceSheet.assets.map((r) => ['Asset', r.label, Number(r.amount.toFixed(2))]),
          ['Asset', 'TOTAL ASSETS', Number(balanceSheet.totalAssets.toFixed(2))],
          ...balanceSheet.liabilities.map((r) => ['Liability', r.label, Number(r.amount.toFixed(2))]),
          ['Liability', 'TOTAL LIABILITIES', Number(balanceSheet.totalLiabilities.toFixed(2))],
          ...balanceSheet.equity.map((r) => ['Equity', r.label, Number(r.amount.toFixed(2))]),
          ['Equity', 'TOTAL EQUITY', Number(balanceSheet.totalEquity.toFixed(2))],
        ],
        'xlsx'
      );
    } else if (tab === 'cash-flow') {
      exportSheetFile(
        'Cash_Flow_Statement',
        ['Section', 'Line Item', 'Amount (NRS)'],
        [
          ['Operating Inflow', 'Cash / Bank Sales', cashFlow.cashSales],
          ['Operating Inflow', 'Customer Payments Received', cashFlow.paymentsIn],
          ['Operating Inflow', 'Supplier Refunds Received', cashFlow.supplierRefundsIn],
          ['Operating Outflow', 'Paid Purchases', -cashFlow.purchasesPaid],
          ['Operating Outflow', 'Sales Return Refunds Paid', -cashFlow.salesRefundsOut],
          ['Operating Outflow', 'Operating Expenses', -cashFlow.expOut],
          ['Operating Outflow', 'Supplier Payments Out', -cashFlow.paymentsOut],
          ['Operating Outflow', 'Payroll Paid', -cashFlow.payrollOut],
          ['Operating Outflow', 'Tax Deposited', -cashFlow.taxOut],
          ['Net Operating Cash Flow', 'Operating Total', cashFlow.netOperating],
          ['Financing Inflow', 'Customer Deposits Received', cashFlow.depositsIn],
          ['Financing Outflow', 'Staff Advances Paid', -cashFlow.staffAdvOut],
          ['Net Cash Flow', 'TOTAL NET CASH FLOW', cashFlow.netCashFlow],
        ],
        'xlsx'
      );
    } else if (tab === 'trial-balance') {
      exportSheetFile(
        'Trial_Balance',
        ['Account', 'Type', 'Source', 'Debit (Dr)', 'Credit (Cr)'],
        trialBalance.rows.map((r) => [
          r.accountName,
          r.accountType,
          r.source,
          Number(r.netDebit.toFixed(2)),
          Number(r.netCredit.toFixed(2)),
        ]),
        'xlsx'
      );
    } else if (tab === 'sales-summary') {
      exportSheetFile(
        'Sales_By_Payment_Mode',
        ['Payment Mode', 'Invoices', 'Lines', 'Discounts', 'VAT', 'Total Sales', 'Share %'],
        salesModeData.rows.map((r) => [
          r.method,
          r.invoices,
          r.lines,
          Number(r.discount.toFixed(2)),
          Number(r.tax.toFixed(2)),
          Number(r.total.toFixed(2)),
          Number(r.sharePct.toFixed(2)),
        ]),
        'xlsx'
      );
    } else if (tab === 'customer-sales') {
      exportSheetFile(
        'Customer_Sales',
        ['Customer', 'Phone', 'Bills', 'Net Sales', 'Returns', 'Gross Profit', 'Margin %', 'Open Due', 'Last Bill'],
        customerSalesRows.map((r) => [
          r.name,
          r.phone,
          r.invoices,
          Number(r.netSales.toFixed(2)),
          Number(r.returns.toFixed(2)),
          Number(r.grossProfit.toFixed(2)),
          Number(r.marginPct.toFixed(2)),
          Number(r.balanceDue.toFixed(2)),
          r.lastDate,
        ]),
        'xlsx'
      );
    } else if (tab === 'supplier-purchases') {
      exportSheetFile(
        'Supplier_Purchases',
        ['Supplier', 'POs', 'Total Purchased', 'Returns', 'Paid', 'Pending', 'Input VAT', 'Balance Owed', 'Last PO'],
        supplierPurchaseRows.map((r) => [
          r.name,
          r.pos,
          Number(r.totalPurchased.toFixed(2)),
          Number(r.returns.toFixed(2)),
          Number(r.paidAmount.toFixed(2)),
          Number(r.pendingAmount.toFixed(2)),
          Number(r.vatAmount.toFixed(2)),
          Number(r.balanceOwed.toFixed(2)),
          r.lastDate,
        ]),
        'xlsx'
      );
    } else if (tab === 'aging') {
      exportSheetFile(
        'AR_AP_Aging',
        ['Type', 'Party', 'Phone', 'Last Doc Date', 'Age (Days)', 'Bucket', 'Balance (NRS)'],
        [
          ...agingRows.map((r) => ['Receivable (AR)', r.name, r.phone, r.lastDate, r.ageDays, r.bucket, r.balanceDue]),
          ...apAgingRows.map((r) => ['Payable (AP)', r.name, r.phone, r.lastDate, r.ageDays, r.bucket, r.balanceOwed]),
        ],
        'xlsx'
      );
    } else if (tab === 'item-profit') {
      exportSheetFile(
        'Item_Wise_Profit',
        ['SKU', 'Product', 'Qty Sold', 'Revenue (NRS)', 'COGS (NRS)', 'Gross Profit (NRS)', 'Margin %'],
        itemProfitRows.map((r) => [
          r.sku,
          r.name,
          r.qty,
          Number(r.revenue.toFixed(2)),
          Number(r.cost.toFixed(2)),
          Number(r.profit.toFixed(2)),
          Number(r.marginPct.toFixed(2)),
        ]),
        'xlsx'
      );
    } else if (tab === 'stock-valuation') {
      exportSheetFile(
        'Stock_Valuation',
        ['SKU', 'Product', 'Category', 'Qty', 'Cost Price', 'Sell Price', 'Cost Value', 'Retail Value', 'Est. Profit', 'Expiry'],
        stockValuation.rows.map((r) => [
          r.sku,
          r.name,
          r.category,
          r.stockQty,
          r.costPrice,
          r.sellPrice,
          Number(r.costValue.toFixed(2)),
          Number(r.retailValue.toFixed(2)),
          Number(r.potentialProfit.toFixed(2)),
          r.expiryDate,
        ]),
        'xlsx'
      );
    } else if (tab === 'item-flow') {
      exportSheetFile(
        'Item_Flow_Slow_Moving',
        ['SKU', 'Product', 'Purchased Qty', 'Sold Qty', 'On Hand', 'Stock Cost Value', 'Last Sale Date', 'Days Idle', 'Status'],
        filteredItemFlow.map((r) => [
          r.sku,
          r.name,
          r.bought,
          r.sold,
          r.stockQty,
          r.stockValue,
          r.lastSaleDate || 'Never',
          r.daysIdle === 999 ? 'N/A' : r.daysIdle,
          r.isSlow ? 'Slow-Moving' : 'Active',
        ]),
        'xlsx'
      );
    } else if (tab === 'low-stock') {
      exportSheetFile(
        'Low_Stock_Reorder',
        ['SKU', 'Product', 'Supplier', 'Current Stock', 'Reorder Level', 'Suggested Order Qty', 'Est. Reorder Cost'],
        lowStockRows.map((r) => [r.sku, r.name, r.supplierName, r.stockQty, r.reorderLevel, r.suggestedQty, r.estCost]),
        'xlsx'
      );
    } else if (tab === 'expense-report') {
      exportSheetFile(
        'Expenses_And_Payroll',
        ['Category', 'Entries', 'Amount (NRS)', 'Share %'],
        expenseBreakdown.byCategory.map((c) => [c.category, c.count, Number(c.amount.toFixed(2)), Number(c.sharePct.toFixed(2))]),
        'xlsx'
      );
    } else if (tab === 'trend') {
      const map = new Map<string, { rev: number; profit: number; exp: number }>();
      for (const s of activeSales) {
        const cur = map.get(s.date) ?? { rev: 0, profit: 0, exp: 0 };
        cur.rev += s.totalAmount;
        cur.profit += s.grossProfit;
        map.set(s.date, cur);
      }
      for (const e of rangeExpenses) {
        const cur = map.get(e.date) ?? { rev: 0, profit: 0, exp: 0 };
        cur.exp += e.amount;
        map.set(e.date, cur);
      }
      const rows = Array.from(map.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([d, v]) => [d, Number(v.rev.toFixed(2)), Number(v.profit.toFixed(2)), Number(v.exp.toFixed(2)), Number((v.profit - v.exp).toFixed(2))]);
      exportSheetFile(
        'Sales_Revenue_Trend',
        ['Date (AD)', 'Revenue (NRS)', 'Gross Profit (NRS)', 'Expenses (NRS)', 'Net Profit (NRS)'],
        rows,
        'xlsx'
      );
    } else {
      exportSheetFile(
        'VAT_TDS_Reconciliation',
        ['Metric', 'Amount (NRS)'],
        [
          ['Taxable Sales (excl. VAT)', taxReconciliation.taxableSales],
          ['Output VAT Gross', taxReconciliation.outputVatGross],
          ['Less: Sales Return VAT', -taxReconciliation.salesReturnVat],
          ['Net Output VAT', taxReconciliation.netOutputVat],
          ['Input VAT Gross', -taxReconciliation.inputVatGross],
          ['Purchase Return VAT', taxReconciliation.purchaseReturnVat],
          ['Net Input VAT Credit', -taxReconciliation.netInputVat],
          ['Net VAT Payable', taxReconciliation.netVatPayable],
          ['VAT Deposited', -taxReconciliation.vatDeposited],
          ['VAT Balance Due / (Credit)', taxReconciliation.vatBalanceDue],
          ['TDS Deducted', taxReconciliation.tdsDeducted],
          ['TDS Deposited', -taxReconciliation.tdsDeposited],
          ['TDS Balance Due', taxReconciliation.tdsBalanceDue],
        ],
        'xlsx'
      );
    }
  };

  const prevFy = (() => {
    const startYear = Number(currentFy.split('/')[0]);
    if (!Number.isFinite(startYear)) return '';
    return `${startYear - 1}/${String(startYear % 100).padStart(2, '0')}`;
  })();

  const isIrdTab = tab === 'bikri' || tab === 'kharid';

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 bg-slate-50 print:bg-white">
      {/* Desktop Grouped Report Rail */}
      <aside className="no-print hidden lg:flex lg:w-60 shrink-0 flex-col bg-white border-r border-slate-200 overflow-y-auto py-3 px-2.5 gap-4">
        {REPORT_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                    tab === item.id
                      ? 'bg-[#e8f4ed] text-[#0d6835] font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top bar */}
        <div className="no-print px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="hidden lg:block text-sm font-bold text-slate-900 truncate">
              {activeTabLabel}
            </h2>
            <select
              value={tab}
              onChange={(e) => setTab(e.target.value as ReportTab)}
              aria-label="Select report"
              className="lg:hidden text-xs font-semibold border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-900"
            >
              {REPORT_GROUPS.map((g) => (
                <optgroup key={g.title} label={g.title}>
                  {g.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <span className="hidden sm:inline text-[11px] text-slate-400 font-mono">
              18 live reports
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {!isIrdTab && (
              <>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('प्रिन्ट / PDF', 'Print / PDF')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCurrent}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('निर्यात .xlsx', 'Export .xlsx')}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Date / Fiscal Year bar */}
        <div className="no-print px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 text-xs">
          <DualDatePicker
            value={startDate}
            onChange={setStartDate}
            compact
            placeholder={t('सुरु मिति', 'Start Date')}
            className="w-[195px]"
          />
          <span className="text-slate-400">{t('देखि', 'to')}</span>
          <DualDatePicker
            value={endDate}
            onChange={setEndDate}
            compact
            placeholder={t('अन्तिम मिति', 'End Date')}
            className="w-[195px]"
          />
          <button
            type="button"
            onClick={() => {
              setStartDate(today);
              setEndDate(today);
            }}
            className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
          >
            {t('आज', 'Today')}
          </button>
          <button
            type="button"
            onClick={applyMonthPreset}
            className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
          >
            {t('यो महिना', 'This Month')}
          </button>
          <button
            type="button"
            onClick={applyLast30Preset}
            className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
          >
            30d
          </button>
          <button
            type="button"
            onClick={() => applyFy(currentFy)}
            className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700 font-medium"
          >
            FY {currentFy}
          </button>
          {prevFy && (
            <button
              type="button"
              onClick={() => applyFy(prevFy)}
              className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
            >
              FY {prevFy}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setStartDate('');
              setEndDate('');
            }}
            className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-600"
          >
            {t('सबै समय', 'All Time')}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 print:p-0 print:overflow-visible">
          {/* Print letterhead */}
          {!isIrdTab && (
            <div className="hidden print:block mb-4 pb-3 border-b border-slate-300">
              <div className="flex items-end justify-between">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">{shopName}</h1>
                  <p className="text-sm font-semibold text-slate-700">{activeTabLabel}</p>
                </div>
                <div className="text-right text-xs text-slate-600 font-mono">
                  <p>
                    Period: {startDate || 'Beginning'} to {endDate || 'Present'}
                  </p>
                  <p>Printed: {today}</p>
                </div>
              </div>
            </div>
          )}

          {(tab === 'bikri' || tab === 'kharid') && (
            <IrdRegisterView
              mode={tab}
              shopName={shopName}
              currency={currency}
              taxRate={taxRate}
              fiscalYear={currentFy}
              startDate={startDate}
              endDate={endDate}
              billTemplate={billTemplate}
              sales={activeSales}
              purchases={rangePurchases}
              salesReturns={rangeSalesReturns}
              customers={customers}
              suppliers={suppliers}
            />
          )}

          {tab === 'pnl' && (
            <div className="space-y-5 max-w-5xl">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
                  <p className="text-[11px] text-slate-500 font-medium">Net Sales (excl. VAT &amp; Ret.)</p>
                  <p className="text-lg font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                    {formatMoney(pnl.netSales, currency)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
                  <p className="text-[11px] text-slate-500 font-medium">Gross Profit ({pnl.grossMarginPct.toFixed(1)}%)</p>
                  <p className="text-lg font-mono font-bold text-[#107c41] mt-0.5 tabular-nums">
                    {formatMoney(pnl.grossProfit, currency)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
                  <p className="text-[11px] text-slate-500 font-medium">Expenses + Payroll</p>
                  <p className="text-lg font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                    {formatMoney(pnl.totalExpenses, currency)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
                  <p className="text-[11px] text-slate-500 font-medium">Net Profit ({pnl.netMarginPct.toFixed(1)}%)</p>
                  <p
                    className={`text-lg font-mono font-bold mt-0.5 tabular-nums ${
                      pnl.netProfit >= 0 ? 'text-[#0d6835]' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(pnl.netProfit, currency)}
                  </p>
                </div>
              </div>

              <RevenueTrendChart
                currency={currency}
                sales={activeSales}
                expenses={rangeExpenses}
              />

              <div className="max-w-3xl bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Profit &amp; Loss Statement</h3>
                  <span className="text-xs font-mono text-slate-500">
                    {activeSales.length} lines · {rangeSalesReturns.length} returns
                  </span>
                </div>
                <div className="divide-y divide-slate-200 text-xs font-mono tabular-nums">
                  <div className="px-5 py-2.5 flex justify-between">
                    <span className="font-sans text-slate-700">Gross Revenue (incl. VAT)</span>
                    <span className="font-semibold text-slate-900">{formatMoney(pnl.revenue, currency)}</span>
                  </div>
                  {pnl.discounts > 0 && (
                    <div className="px-5 py-2 flex justify-between text-slate-500">
                      <span className="font-sans italic">Memo: Discounts Given on Bills</span>
                      <span>{formatMoney(pnl.discounts, currency)}</span>
                    </div>
                  )}
                  <div className="px-5 py-2.5 flex justify-between">
                    <span className="font-sans text-slate-600">Less: Output VAT / Tax</span>
                    <span className="text-slate-600">−{formatMoney(pnl.tax, currency)}</span>
                  </div>
                  {pnl.returnsTotal > 0 && (
                    <div className="px-5 py-2.5 flex justify-between">
                      <span className="font-sans text-slate-600">Less: Sales Returns (Credit Notes)</span>
                      <span className="text-red-600">−{formatMoney(pnl.returnsTotal, currency)}</span>
                    </div>
                  )}
                  <div className="px-5 py-2.5 flex justify-between">
                    <span className="font-sans text-slate-600">Less: Cost of Goods Sold (net of returns)</span>
                    <span className="text-slate-600">−{formatMoney(pnl.cogs, currency)}</span>
                  </div>
                  <div className="px-5 py-3 flex justify-between bg-slate-50">
                    <span className="font-sans font-semibold text-slate-900">
                      Gross Profit ({pnl.grossMarginPct.toFixed(1)}% margin)
                    </span>
                    <span className="font-bold text-[#107c41]">{formatMoney(pnl.grossProfit, currency)}</span>
                  </div>
                  {pnl.expByCat.map(([cat, amt]) => (
                    <div key={cat} className="px-5 py-2 flex justify-between">
                      <span className="font-sans text-slate-600 pl-3">Expense · {cat}</span>
                      <span className="text-slate-700">−{formatMoney(amt, currency)}</span>
                    </div>
                  ))}
                  {pnl.payrollPaid > 0 && (
                    <div className="px-5 py-2 flex justify-between">
                      <span className="font-sans text-slate-600 pl-3">Staff Payroll (Paid Runs)</span>
                      <span className="text-slate-700">−{formatMoney(pnl.payrollPaid, currency)}</span>
                    </div>
                  )}
                  <div className="px-5 py-2.5 flex justify-between">
                    <span className="font-sans font-medium text-slate-700">Total Operating Expenses &amp; Payroll</span>
                    <span className="font-semibold text-slate-900">−{formatMoney(pnl.totalExpenses, currency)}</span>
                  </div>
                  <div className="px-5 py-3.5 flex justify-between bg-[#e8f4ed] text-[#0d6835]">
                    <span className="font-sans font-bold text-sm">
                      Net Profit ({pnl.netMarginPct.toFixed(1)}% margin)
                    </span>
                    <span className={`font-bold text-sm ${pnl.netProfit < 0 ? 'text-red-700' : ''}`}>
                      {formatMoney(pnl.netProfit, currency)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'monthly-pnl' && <MonthlyPnlPanel rows={monthlyPnl} currency={currency} />}

          {tab === 'balance-sheet' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                  <h3 className="text-sm font-bold text-slate-900">{t('सम्पत्ति (Assets)', 'Assets')}</h3>
                  <span className="text-xs font-mono font-bold text-[#107c41]">
                    {formatMoney(balanceSheet.totalAssets, currency)}
                  </span>
                </div>
                <div className="divide-y divide-slate-200 text-xs">
                  {balanceSheet.assets.map((r) => (
                    <div key={r.label} className="px-5 py-2.5 flex justify-between">
                      <span className="text-slate-700">{r.label}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMoney(r.amount, currency)}
                      </span>
                    </div>
                  ))}
                  <div className="px-5 py-3 bg-slate-50 font-bold flex justify-between">
                    <span>{t('कुल सम्पत्ति', 'Total Assets')}</span>
                    <span className="font-mono tabular-nums">{formatMoney(balanceSheet.totalAssets, currency)}</span>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                  <h3 className="text-sm font-bold text-slate-900">
                    {t('दायित्व र पूँजी (Liabilities & Equity)', 'Liabilities & Equity')}
                  </h3>
                  <span className="text-xs font-mono font-bold text-slate-900">
                    {formatMoney(balanceSheet.totalLiabilities + balanceSheet.totalEquity, currency)}
                  </span>
                </div>
                <div className="divide-y divide-slate-200 text-xs">
                  {balanceSheet.liabilities.map((r) => (
                    <div key={r.label} className="px-5 py-2.5 flex justify-between">
                      <span className="text-slate-700">{r.label}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMoney(r.amount, currency)}
                      </span>
                    </div>
                  ))}
                  <div className="px-5 py-2 bg-slate-50 font-semibold text-slate-700 flex justify-between">
                    <span>Total Liabilities</span>
                    <span className="font-mono tabular-nums">{formatMoney(balanceSheet.totalLiabilities, currency)}</span>
                  </div>
                  {balanceSheet.equity.map((r) => (
                    <div key={r.label} className="px-5 py-2.5 flex justify-between">
                      <span className="text-slate-700">{r.label}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMoney(r.amount, currency)}
                      </span>
                    </div>
                  ))}
                  <div className="px-5 py-3 bg-slate-50 font-bold flex justify-between">
                    <span>{t('कुल दायित्व र पूँजी', 'Total Liabilities & Equity')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(balanceSheet.totalLiabilities + balanceSheet.totalEquity, currency)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'cash-flow' && (
            <div className="max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">{t('नगद प्रवाह विवरण', 'Cash Flow Statement (Period)')}</h3>
                <span
                  className={`text-sm font-mono font-bold ${
                    cashFlow.netCashFlow >= 0 ? 'text-[#107c41]' : 'text-red-700'
                  }`}
                >
                  Net: {formatMoney(cashFlow.netCashFlow, currency)}
                </span>
              </div>
              <div className="divide-y divide-slate-200 text-xs">
                <div className="px-5 py-2 bg-slate-50/70 font-semibold text-slate-700">Operating Activities</div>
                <div className="px-5 py-2.5 flex justify-between"><span>Cash / Bank Sales Collected</span><span className="font-mono text-[#107c41]">+{formatMoney(cashFlow.cashSales, currency)}</span></div>
                <div className="px-5 py-2.5 flex justify-between"><span>Customer Payments Received</span><span className="font-mono text-[#107c41]">+{formatMoney(cashFlow.paymentsIn, currency)}</span></div>
                {cashFlow.supplierRefundsIn > 0 && (
                  <div className="px-5 py-2.5 flex justify-between"><span>Supplier Refunds Received</span><span className="font-mono text-[#107c41]">+{formatMoney(cashFlow.supplierRefundsIn, currency)}</span></div>
                )}
                <div className="px-5 py-2.5 flex justify-between"><span>Purchases Paid</span><span className="font-mono text-red-700">−{formatMoney(cashFlow.purchasesPaid, currency)}</span></div>
                {cashFlow.salesRefundsOut > 0 && (
                  <div className="px-5 py-2.5 flex justify-between"><span>Sales Return Refunds Paid</span><span className="font-mono text-red-700">−{formatMoney(cashFlow.salesRefundsOut, currency)}</span></div>
                )}
                <div className="px-5 py-2.5 flex justify-between"><span>Operating Expenses</span><span className="font-mono text-red-700">−{formatMoney(cashFlow.expOut, currency)}</span></div>
                <div className="px-5 py-2.5 flex justify-between"><span>Supplier Payments Out</span><span className="font-mono text-red-700">−{formatMoney(cashFlow.paymentsOut, currency)}</span></div>
                <div className="px-5 py-2.5 flex justify-between"><span>Payroll Paid</span><span className="font-mono text-red-700">−{formatMoney(cashFlow.payrollOut, currency)}</span></div>
                <div className="px-5 py-2.5 flex justify-between"><span>Tax Payments Deposited</span><span className="font-mono text-red-700">−{formatMoney(cashFlow.taxOut, currency)}</span></div>
                <div className="px-5 py-2.5 bg-slate-50 font-bold flex justify-between"><span>Net Operating Cash Flow</span><span className="font-mono">{formatMoney(cashFlow.netOperating, currency)}</span></div>

                <div className="px-5 py-2 bg-slate-50/70 font-semibold text-slate-700">Deposits &amp; Staff Advances</div>
                <div className="px-5 py-2.5 flex justify-between"><span>Customer Advances / Deposits In</span><span className="font-mono text-[#107c41]">+{formatMoney(cashFlow.depositsIn, currency)}</span></div>
                <div className="px-5 py-2.5 flex justify-between"><span>Staff Salary Advances Out</span><span className="font-mono text-red-700">−{formatMoney(cashFlow.staffAdvOut, currency)}</span></div>
                <div className="px-5 py-3 bg-[#e8f4ed] font-bold flex justify-between text-[#0d6835]">
                  <span>Net Cash Change (Period)</span>
                  <span className="font-mono">{formatMoney(cashFlow.netCashFlow, currency)}</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'trial-balance' && (
            <TrialBalancePanel
              rows={trialBalance.rows}
              totalDebit={trialBalance.totalDebit}
              totalCredit={trialBalance.totalCredit}
              diff={trialBalance.diff}
              currency={currency}
            />
          )}

          {tab === 'sales-summary' && (
            <SalesSummaryPanel
              modeData={salesModeData}
              voidedSales={voidedSales}
              currency={currency}
            />
          )}

          {tab === 'trend' && (
            <div className="space-y-4 max-w-5xl">
              <RevenueTrendChart
                currency={currency}
                sales={activeSales}
                expenses={rangeExpenses}
              />
            </div>
          )}

          {tab === 'customer-sales' && (
            <CustomerSalesPanel rows={customerSalesRows} currency={currency} />
          )}

          {tab === 'supplier-purchases' && (
            <SupplierPurchasesPanel rows={supplierPurchaseRows} currency={currency} />
          )}

          {tab === 'aging' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {Object.entries(arBuckets).map(([bucket, amt]) => {
                  const isSevere = bucket === '60+ days' && amt > 0;
                  const isWarn = bucket === '31–60 days' && amt > 0;
                  const bucketLabel =
                    bucket === '0–7 days'
                      ? t('०–७ दिन', '0–7 days')
                      : bucket === '8–30 days'
                        ? t('८–३० दिन', '8–30 days')
                        : bucket === '31–60 days'
                          ? t('३१–६० दिन', '31–60 days')
                          : t('६०+ दिन', '60+ days');
                  return (
                    <div
                      key={bucket}
                      className={`border rounded-lg px-4 py-3 ${
                        isSevere
                          ? 'bg-red-50/70 border-red-200'
                          : isWarn
                            ? 'bg-amber-50/70 border-amber-200'
                            : 'bg-white border-slate-200'
                      }`}
                    >
                      <p className="text-[11px] text-slate-500 font-medium">
                        {t('असुल्न बाँकी (AR)', 'AR')} · {bucketLabel}
                      </p>
                      <p
                        className={`text-base font-mono font-bold mt-0.5 tabular-nums ${
                          isSevere ? 'text-red-700' : isWarn ? 'text-amber-700' : 'text-slate-900'
                        }`}
                      >
                        {formatMoney(amt, currency)}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="relative max-w-xs no-print">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={agingSearch}
                  onChange={(e) => setAgingSearch(e.target.value)}
                  placeholder={t('ग्राहक वा आपूर्तिकर्ता खोज्नुहोस्...', 'Filter customer or supplier...')}
                  className="w-full pl-7 pr-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex justify-between text-xs font-bold text-slate-900">
                    <span>
                      {t('असुल्न बाँकी (ग्राहक उधारो)', 'Receivables (AR)')} · {filteredArAging.length}
                    </span>
                    <span className="font-mono text-amber-700">
                      {formatMoney(filteredArAging.reduce((a, r) => a + r.balanceDue, 0), currency)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold">{t('ग्राहक', 'Customer')}</th>
                          <th className="px-3 py-2 text-left font-semibold">{t('अन्तिम बिल', 'Last Bill')}</th>
                          <th className="px-3 py-2 text-center font-semibold">{t('अवधि', 'Bucket')}</th>
                          <th className="px-3 py-2 text-right font-semibold">{t('बाँकी रकम', 'Due')}</th>
                          <th className="px-3 py-2 text-right font-semibold no-print">{t('स्मरण', 'Remind')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredArAging.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              {t('असुल्न बाँकी ग्राहक उधारो छैन।', 'No open customer receivables.')}
                            </td>
                          </tr>
                        ) : (
                          filteredArAging.map((r) => {
                            const isSevere = r.bucket === '60+ days';
                            const isWarn = r.bucket === '31–60 days';
                            const bucketLabel =
                              r.bucket === '0–7 days'
                                ? t('०–७ दिन', '0–7d')
                                : r.bucket === '8–30 days'
                                  ? t('८–३० दिन', '8–30d')
                                  : r.bucket === '31–60 days'
                                    ? t('३१–६० दिन', '31–60d')
                                    : t('६०+ दिन', '60+d');
                            const waHref = buildUdhaaroReminderWhatsAppHref({
                              shopName,
                              customerName: r.name,
                              customerPhone: r.phone,
                              balanceDue: r.balanceDue,
                              ageDays: r.ageDays,
                              bucket: r.bucket,
                              lang,
                            });
                            return (
                              <tr
                                key={r.name}
                                className={
                                  isSevere
                                    ? 'bg-red-50/40 hover:bg-red-50/70'
                                    : isWarn
                                      ? 'bg-amber-50/30 hover:bg-amber-50/60'
                                      : 'hover:bg-slate-50'
                                }
                              >
                                <td className="px-3 py-2">
                                  <div className="font-medium text-slate-900">{r.name}</div>
                                  {r.phone && (
                                    <div className="text-[10px] font-mono text-slate-500">{r.phone}</div>
                                  )}
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-500">
                                  <div>{r.lastDate}</div>
                                  {r.ageDays > 0 && (
                                    <div className="text-[10px] text-slate-400">
                                      {t(`${r.ageDays} दिन`, `${r.ageDays}d ago`)}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center font-mono text-[11px]">
                                  <span
                                    className={
                                      isSevere
                                        ? 'text-red-700 font-bold'
                                        : isWarn
                                          ? 'text-amber-700 font-semibold'
                                          : 'text-slate-600'
                                    }
                                  >
                                    {bucketLabel}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-semibold text-amber-700 tabular-nums">
                                  {formatMoney(r.balanceDue, currency)}
                                </td>
                                <td className="px-3 py-2 text-right no-print">
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={t('व्हाट्सएपबाट भुक्तानी स्मरण पठाउनुहोस्', 'Send WhatsApp payment reminder')}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 whitespace-nowrap"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    {t('पठाउनुहोस्', 'WhatsApp')}
                                  </a>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex justify-between text-xs font-bold text-slate-900">
                    <span>
                      {t('तिर्न बाँकी (आपूर्तिकर्ता)', 'Payables (AP)')} · {filteredApAging.length}
                    </span>
                    <span className="font-mono text-red-700">
                      {formatMoney(filteredApAging.reduce((a, r) => a + r.balanceOwed, 0), currency)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold">{t('आपूर्तिकर्ता', 'Supplier')}</th>
                          <th className="px-3 py-2 text-left font-semibold">{t('अन्तिम खरिद', 'Last PO')}</th>
                          <th className="px-3 py-2 text-center font-semibold">{t('अवधि', 'Bucket')}</th>
                          <th className="px-3 py-2 text-right font-semibold">{t('तिर्न बाँकी', 'Owed')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredApAging.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                              {t('तिर्न बाँकी आपूर्तिकर्ता हिसाब छैन।', 'No open supplier payables.')}
                            </td>
                          </tr>
                        ) : (
                          filteredApAging.map((r) => {
                            const isSevere = r.bucket === '60+ days';
                            const isWarn = r.bucket === '31–60 days';
                            const bucketLabel =
                              r.bucket === '0–7 days'
                                ? t('०–७ दिन', '0–7d')
                                : r.bucket === '8–30 days'
                                  ? t('८–३० दिन', '8–30d')
                                  : r.bucket === '31–60 days'
                                    ? t('३१–६० दिन', '31–60d')
                                    : t('६०+ दिन', '60+d');
                            return (
                              <tr
                                key={r.name}
                                className={
                                  isSevere
                                    ? 'bg-red-50/40 hover:bg-red-50/70'
                                    : isWarn
                                      ? 'bg-amber-50/30 hover:bg-amber-50/60'
                                      : 'hover:bg-slate-50'
                                }
                              >
                                <td className="px-3 py-2">
                                  <div className="font-medium text-slate-900">{r.name}</div>
                                  {r.phone && (
                                    <div className="text-[10px] font-mono text-slate-500">{r.phone}</div>
                                  )}
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-500">
                                  <div>{r.lastDate}</div>
                                  {r.ageDays > 0 && (
                                    <div className="text-[10px] text-slate-400">
                                      {t(`${r.ageDays} दिन`, `${r.ageDays}d ago`)}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center font-mono text-[11px]">
                                  <span
                                    className={
                                      isSevere
                                        ? 'text-red-700 font-bold'
                                        : isWarn
                                          ? 'text-amber-700 font-semibold'
                                          : 'text-slate-600'
                                    }
                                  >
                                    {bucketLabel}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-semibold text-red-700 tabular-nums">
                                  {formatMoney(r.balanceOwed, currency)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'item-profit' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {t('सामान अनुसार नाफा', 'Item-wise Profit & Margin')} ({filteredItemProfit.length})
                </h3>
                <div className="relative no-print">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={itemProfitSearch}
                    onChange={(e) => setItemProfitSearch(e.target.value)}
                    placeholder="Search SKU or product..."
                    className="pl-7 pr-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2 text-left font-semibold">SKU</th>
                      <th className="px-4 py-2 text-left font-semibold">Product</th>
                      <th className="px-4 py-2 text-right font-semibold">Qty Sold</th>
                      <th className="px-4 py-2 text-right font-semibold">Revenue</th>
                      <th className="px-4 py-2 text-right font-semibold">COGS</th>
                      <th className="px-4 py-2 text-right font-semibold">Gross Profit</th>
                      <th className="px-4 py-2 text-right font-semibold">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredItemProfit.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          No sales in this period.
                        </td>
                      </tr>
                    ) : (
                      filteredItemProfit.map((r) => (
                        <tr key={`${r.sku}-${r.name}`} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-mono text-slate-600">{r.sku}</td>
                          <td className="px-4 py-2 font-medium text-slate-900">{r.name}</td>
                          <td className="px-4 py-2 text-right font-mono">{r.qty}</td>
                          <td className="px-4 py-2 text-right font-mono">{formatMoney(r.revenue, currency)}</td>
                          <td className="px-4 py-2 text-right font-mono text-slate-600">{formatMoney(r.cost, currency)}</td>
                          <td className="px-4 py-2 text-right font-mono font-bold text-[#107c41]">
                            {formatMoney(r.profit, currency)}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-slate-600">{r.marginPct.toFixed(1)}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'stock-valuation' && (
            <StockValuationPanel data={stockValuation} currency={currency} />
          )}

          {tab === 'item-flow' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', 'slow', 'never', 'oos'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFlowFilter(f)}
                      className={`px-2.5 py-1 rounded font-medium ${
                        flowFilter === f
                          ? 'bg-[#e8f4ed] text-[#0d6835] font-semibold'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {f === 'all'
                        ? 'All'
                        : f === 'slow'
                        ? `Slow (${itemFlowRows.filter((r) => r.isSlow).length})`
                        : f === 'never'
                        ? 'Never Sold'
                        : 'Out of Stock'}
                    </button>
                  ))}
                  <select
                    value={flowIdleDays}
                    onChange={(e) => setFlowIdleDays(Number(e.target.value) as 30 | 60 | 90)}
                    aria-label="Idle day threshold"
                    className="ml-1 px-2 py-1 border border-slate-200 rounded bg-white text-slate-700"
                  >
                    <option value={30}>Idle ≥ 30d</option>
                    <option value={60}>Idle ≥ 60d</option>
                    <option value={90}>Idle ≥ 90d</option>
                  </select>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-slate-600">
                    Slow capital:{' '}
                    <strong className="text-amber-700">
                      {formatMoney(
                        itemFlowRows.filter((r) => r.isSlow).reduce((a, r) => a + r.stockValue, 0),
                        currency
                      )}
                    </strong>
                  </span>
                  <div className="relative no-print">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={flowSearch}
                      onChange={(e) => setFlowSearch(e.target.value)}
                      placeholder="Search..."
                      className="pl-7 pr-2.5 py-1 border border-slate-200 rounded bg-white w-36"
                    />
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2 text-left font-semibold">SKU</th>
                      <th className="px-4 py-2 text-left font-semibold">Product</th>
                      <th className="px-4 py-2 text-right font-semibold">Purchased</th>
                      <th className="px-4 py-2 text-right font-semibold">Sold</th>
                      <th className="px-4 py-2 text-right font-semibold">On Hand</th>
                      <th className="px-4 py-2 text-right font-semibold">Cost Value</th>
                      <th className="px-4 py-2 text-left font-semibold">Last Sale</th>
                      <th className="px-4 py-2 text-center font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredItemFlow.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                          No matching items.
                        </td>
                      </tr>
                    ) : (
                      filteredItemFlow.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-mono text-slate-600">{r.sku}</td>
                          <td className="px-4 py-2 font-medium text-slate-900">{r.name}</td>
                          <td className="px-4 py-2 text-right font-mono">{r.bought}</td>
                          <td className="px-4 py-2 text-right font-mono">{r.sold}</td>
                          <td className="px-4 py-2 text-right font-mono font-semibold">{r.stockQty} {r.unit}</td>
                          <td className="px-4 py-2 text-right font-mono">{formatMoney(r.stockValue, currency)}</td>
                          <td className="px-4 py-2 font-mono text-slate-500">
                            {r.lastSaleDate ? `${r.lastSaleDate} (${r.daysIdle}d)` : 'Never'}
                          </td>
                          <td className="px-4 py-2 text-center">
                            <span
                              className={`font-semibold ${
                                r.stockQty <= 0
                                  ? 'text-red-700'
                                  : r.isSlow
                                  ? 'text-amber-700'
                                  : 'text-[#107c41]'
                              }`}
                            >
                              {r.stockQty <= 0 ? 'Out of Stock' : r.isSlow ? 'Slow-Moving' : 'Active'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'low-stock' && (
            <div className="space-y-4">
              {reorderGroups.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-400">
                  All products are above their reorder level.
                </div>
              ) : (
                reorderGroups.map((g) => {
                  const waHref = g.supplier?.phone
                    ? buildSupplierWhatsAppHref(shopName, g.supplier, g.items, g.name)
                    : null;
                  return (
                    <div key={g.name} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {g.name} ({g.items.length} low SKU{g.items.length === 1 ? '' : 's'})
                        </span>
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="no-print inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WhatsApp PO
                          </a>
                        )}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <tr>
                              <th className="px-4 py-2 text-left font-semibold">SKU</th>
                              <th className="px-4 py-2 text-left font-semibold">Product</th>
                              <th className="px-4 py-2 text-right font-semibold">On Hand</th>
                              <th className="px-4 py-2 text-right font-semibold">Reorder Level</th>
                              <th className="px-4 py-2 text-right font-semibold">Suggested Qty</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {g.items.map((it) => (
                              <tr key={it.id} className="hover:bg-slate-50">
                                <td className="px-4 py-2 font-mono text-slate-600">{it.sku}</td>
                                <td className="px-4 py-2 font-medium text-slate-900">{it.name}</td>
                                <td className={`px-4 py-2 text-right font-mono font-bold ${it.stockQty <= 0 ? 'text-red-700' : 'text-amber-700'}`}>
                                  {it.stockQty} {it.unit}
                                </td>
                                <td className="px-4 py-2 text-right font-mono text-slate-500">{it.reorderLevel}</td>
                                <td className="px-4 py-2 text-right font-mono font-semibold text-slate-900">
                                  {Math.max(1, it.reorderLevel * 2 - it.stockQty)} {it.unit}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'expense-report' && (
            <ExpenseReportPanel
              data={expenseBreakdown}
              rangePayroll={rangePayroll}
              currency={currency}
            />
          )}

          {tab === 'vat' && (
            <TaxReconciliationPanel
              tax={taxReconciliation}
              taxRate={taxRate}
              currency={currency}
            />
          )}
        </div>
      </div>
    </div>
  );
}
