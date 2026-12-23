import { auth } from './firebase';
import {
  ACCOUNT_TYPES,
  Account,
  AccountType,
  BillPaperSize,
  BillTemplate,
  CurrencyCode,
  Customer,
  ESTIMATE_STATUSES,
  Estimate,
  EstimateItem,
  EstimateStatus,
  Expense,
  createDefaultBillTemplate,
  ExpenseCategory,
  ExpensePaymentMethod,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  LIMITS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PartyType,
  Payment,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  Product,
  Purchase,
  PurchaseStatus,
  PURCHASE_STATUSES,
  REFUND_METHODS,
  RefundMethod,
  STAFF_ROLES,
  Sale,
  SaleStatus,
  SALE_STATUSES,
  SalesReturn,
  SalesReturnItem,
  ScratchCell,
  ShopProfile,
  StaffMember,
  StaffRole,
  Supplier,
  todayIso,
} from '../types/erp';

function clampStr(val: string | undefined | null, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, max);
}

function clampNum(val: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

function safeSku(val: string): string {
  const cleaned = val.trim().replace(/[^a-zA-Z0-9_\-.]/g, '-').slice(0, LIMITS.sku);
  return cleaned || `SKU-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function safeDate(val: string): string {
  const trimmed = val.trim();
  return LIMITS.datePattern.test(trimmed) ? trimmed : todayIso();
}

async function apiCall<T>(op: string, args: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');
  const token = await user.getIdToken();
  const res = await fetch('/api/erp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ op, args }),
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function ensureShopProfile(uid: string, displayName?: string | null): Promise<ShopProfile> {
  return apiCall<ShopProfile>('shop.ensure', { displayName: displayName ?? null });
}

export async function updateShopSettings(
  uid: string,
  updates: { shopName: string; currency: CurrencyCode; taxRate: number }
): Promise<void> {
  await apiCall('shop.updateSettings', {
    shopName: clampStr(updates.shopName, LIMITS.shopName, 'My Retail Shop'),
    currency: 'NPR' as CurrencyCode,
    taxRate: clampNum(updates.taxRate, 0, 50),
  });
}

export async function fetchAllWorkbookData(uid: string) {
  return apiCall<{
    products: Product[];
    sales: Sale[];
    purchases: Purchase[];
    expenses: Expense[];
    customers: Customer[];
    suppliers: Supplier[];
    scratchCells: ScratchCell[];
    payments: Payment[];
    estimates: Estimate[];
    accounts: Account[];
    staff: StaffMember[];
    salesReturns: SalesReturn[];
  }>('data.fetchAll', {});
}

// ---- Products CRUD ----
export type ProductInput = Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

function cleanProductInput(input: ProductInput): ProductInput {
  const clean: ProductInput = {
    sku: safeSku(input.sku),
    name: clampStr(input.name, LIMITS.productName, 'Untitled Product'),
    category: clampStr(input.category, LIMITS.category, 'General'),
    supplierName: clampStr(input.supplierName, LIMITS.supplierName, ''),
    unit: clampStr(input.unit, LIMITS.unit, 'pcs'),
    costPrice: clampNum(input.costPrice, 0, 10000000),
    sellPrice: clampNum(input.sellPrice, 0, 10000000),
    stockQty: clampNum(input.stockQty, 0, 10000000),
    reorderLevel: clampNum(input.reorderLevel, 0, 10000000),
  };
  if (input.wholesalePrice !== undefined && Number.isFinite(Number(input.wholesalePrice))) {
    clean.wholesalePrice = clampNum(Number(input.wholesalePrice), 0, 10000000);
  }
  if (input.mrpPrice !== undefined && Number.isFinite(Number(input.mrpPrice))) {
    clean.mrpPrice = clampNum(Number(input.mrpPrice), 0, 10000000);
  }
  if (input.barcode !== undefined && input.barcode.trim()) {
    clean.barcode = clampStr(input.barcode, 60, '');
  }
  if (
    typeof input.imageDataUrl === 'string' &&
    input.imageDataUrl.length > 0 &&
    input.imageDataUrl.length <= 40000 &&
    /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(input.imageDataUrl)
  ) {
    clean.imageDataUrl = input.imageDataUrl;
  }
  if (input.batchNo !== undefined && input.batchNo.trim()) {
    clean.batchNo = clampStr(input.batchNo, 40, '');
  }
  if (input.expiryDate !== undefined && input.expiryDate.trim()) {
    const trimmed = input.expiryDate.trim();
    if (LIMITS.datePattern.test(trimmed)) {
      clean.expiryDate = trimmed;
    }
  }
  return clean;
}

export async function createProduct(uid: string, input: ProductInput): Promise<Product> {
  return apiCall<Product>('product.create', { input: cleanProductInput(input) });
}

export async function updateProduct(
  uid: string,
  productId: string,
  patch: Partial<ProductInput>
): Promise<void> {
  await apiCall('product.update', { productId, patch });
}

export async function deleteProduct(uid: string, productId: string): Promise<void> {
  await apiCall('product.delete', { productId });
}

// ---- Sales CRUD (stock deducted server-side) ----
export type SaleInput = {
  invoiceNo: string;
  date: string;
  customerName: string;
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
  taxAmount: number;
  paymentMethod: PaymentMethod;
  status: SaleStatus;
};

export async function createSale(
  uid: string,
  input: SaleInput,
  _currentStockQty?: number
): Promise<Sale> {
  const qty = clampNum(input.qty, 0.01, 1000000);
  const unitPrice = clampNum(input.unitPrice, 0, 10000000);
  const unitCost = clampNum(input.unitCost, 0, 10000000);
  const discount = clampNum(input.discount, 0, 10000000);
  const taxAmount = clampNum(input.taxAmount, 0, 10000000);
  const subtotal = qty * unitPrice - discount;
  const totalAmount = clampNum(Math.max(0, subtotal + taxAmount), 0, 100000000);
  const grossProfit = clampNum(subtotal - qty * unitCost, -100000000, 100000000);

  const clean = {
    invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, `INV-${Date.now().toString().slice(-5)}`),
    date: safeDate(input.date),
    customerName: clampStr(input.customerName, LIMITS.customerName, 'Walk-in Customer'),
    productId: clampStr(input.productId, 128, ''),
    sku: clampStr(input.sku, LIMITS.sku, 'MANUAL'),
    productName: clampStr(input.productName, LIMITS.productName, 'Retail Item'),
    qty,
    unitPrice,
    unitCost,
    discount,
    taxAmount,
    totalAmount,
    grossProfit,
    paymentMethod: PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'Cash',
    status: SALE_STATUSES.includes(input.status) ? input.status : 'Paid',
  };
  return apiCall<Sale>('sale.create', { input: clean });
}

export async function updateSaleStatus(
  uid: string,
  sale: Sale,
  status: SaleStatus,
  paymentMethod: PaymentMethod,
  _linkedProductStock?: number
): Promise<void> {
  await apiCall('sale.updateStatus', { saleId: sale.id, status, paymentMethod });
}

export async function deleteSale(uid: string, saleId: string): Promise<void> {
  await apiCall('sale.delete', { saleId });
}

// ---- Purchases CRUD (stock received server-side) ----
export type PurchaseInput = {
  poNo: string;
  date: string;
  supplierName: string;
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitCost: number;
  status: PurchaseStatus;
  paymentStatus: PaymentStatus;
};

export async function createPurchase(
  uid: string,
  input: PurchaseInput,
  _currentStockQty?: number
): Promise<Purchase> {
  const qty = clampNum(input.qty, 0.01, 1000000);
  const unitCost = clampNum(input.unitCost, 0, 10000000);
  const clean = {
    poNo: clampStr(input.poNo, LIMITS.poNo, `PO-${Date.now().toString().slice(-5)}`),
    date: safeDate(input.date),
    supplierName: clampStr(input.supplierName, LIMITS.supplierName, 'Supplier'),
    productId: clampStr(input.productId, 128, ''),
    sku: clampStr(input.sku, LIMITS.sku, 'MANUAL'),
    productName: clampStr(input.productName, LIMITS.productName, 'Restock Item'),
    qty,
    unitCost,
    totalCost: clampNum(qty * unitCost, 0, 100000000),
    status: PURCHASE_STATUSES.includes(input.status) ? input.status : 'Ordered',
    paymentStatus: PAYMENT_STATUSES.includes(input.paymentStatus) ? input.paymentStatus : 'Unpaid',
  };
  return apiCall<Purchase>('purchase.create', { input: clean });
}

export async function updatePurchaseStatus(
  uid: string,
  purchase: Purchase,
  nextStatus: PurchaseStatus,
  nextPaymentStatus: PaymentStatus,
  _linkedProductStock?: number
): Promise<void> {
  await apiCall('purchase.updateStatus', {
    purchaseId: purchase.id,
    nextStatus,
    nextPaymentStatus,
  });
}

export async function deletePurchase(uid: string, purchaseId: string): Promise<void> {
  await apiCall('purchase.delete', { purchaseId });
}

// ---- Expenses CRUD ----
export type ExpenseInput = Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createExpense(uid: string, input: ExpenseInput): Promise<Expense> {
  const clean: ExpenseInput = {
    refNo: clampStr(input.refNo, LIMITS.refNo, `EXP-${Date.now().toString().slice(-5)}`),
    date: safeDate(input.date),
    category: EXPENSE_CATEGORIES.includes(input.category) ? input.category : 'Other',
    description: clampStr(input.description, LIMITS.description, 'Shop Expense'),
    amount: clampNum(Math.max(0.01, input.amount), 0.01, 100000000),
    paymentMethod: EXPENSE_PAYMENT_METHODS.includes(input.paymentMethod)
      ? input.paymentMethod
      : 'Cash',
  };
  return apiCall<Expense>('expense.create', { input: clean });
}

export async function updateExpense(
  uid: string,
  expenseId: string,
  patch: Partial<ExpenseInput>
): Promise<void> {
  await apiCall('expense.update', { expenseId, patch });
}

export async function deleteExpense(uid: string, expenseId: string): Promise<void> {
  await apiCall('expense.delete', { expenseId });
}

// ---- Customers CRUD ----
export type CustomerInput = Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createCustomer(uid: string, input: CustomerInput): Promise<Customer> {
  const clean: CustomerInput = {
    name: clampStr(input.name, LIMITS.customerName, 'Customer'),
    phone: clampStr(input.phone, LIMITS.phone, ''),
    email: clampStr(input.email, LIMITS.email, ''),
    balanceDue: clampNum(input.balanceDue, 0, 100000000),
    notes: clampStr(input.notes, LIMITS.notes, ''),
  };
  return apiCall<Customer>('customer.create', { input: clean });
}

export async function updateCustomer(
  uid: string,
  customerId: string,
  patch: Partial<CustomerInput>
): Promise<void> {
  await apiCall('customer.update', { customerId, patch });
}

export async function deleteCustomer(uid: string, customerId: string): Promise<void> {
  await apiCall('customer.delete', { customerId });
}

// ---- Suppliers CRUD ----
export type SupplierInput = Omit<Supplier, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createSupplier(uid: string, input: SupplierInput): Promise<Supplier> {
  const clean: SupplierInput = {
    name: clampStr(input.name, LIMITS.supplierName, 'Supplier'),
    contactPerson: clampStr(input.contactPerson, LIMITS.customerName, ''),
    phone: clampStr(input.phone, LIMITS.phone, ''),
    email: clampStr(input.email, LIMITS.email, ''),
    leadTimeDays: clampNum(input.leadTimeDays, 0, 365),
    balanceOwed: clampNum(input.balanceOwed, 0, 100000000),
    notes: clampStr(input.notes, LIMITS.notes, ''),
  };
  return apiCall<Supplier>('supplier.create', { input: clean });
}

export async function updateSupplier(
  uid: string,
  supplierId: string,
  patch: Partial<SupplierInput>
): Promise<void> {
  await apiCall('supplier.update', { supplierId, patch });
}

export async function deleteSupplier(uid: string, supplierId: string): Promise<void> {
  await apiCall('supplier.delete', { supplierId });
}

// ---- Formula Scratchpad Cells ----
export async function saveScratchCell(
  uid: string,
  cellKey: string,
  row: number,
  col: number,
  raw: string,
  _existsAlready: boolean
): Promise<void> {
  await apiCall('scratchCell.save', { cellKey, row, col, raw });
}

// ---- Bill Designer Template ----
const VALID_PAPER_SIZES: BillPaperSize[] = ['A4', '80mm', '58mm'];

export async function fetchBillTemplate(uid: string, shopName: string): Promise<BillTemplate> {
  return apiCall<BillTemplate>('billTemplate.fetch', { shopName });
}

export async function saveBillTemplate(uid: string, template: BillTemplate): Promise<BillTemplate> {
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(template.accentColor) ? template.accentColor : '#107c41';
  const clean: BillTemplate = {
    paperSize: VALID_PAPER_SIZES.includes(template.paperSize) ? template.paperSize : 'A4',
    invoiceTitle: clampStr(template.invoiceTitle, 60, 'TAX INVOICE') || 'TAX INVOICE',
    shopName: clampStr(template.shopName, LIMITS.shopName, 'My Retail Shop') || 'My Retail Shop',
    tagline: clampStr(template.tagline, 120, ''),
    address: clampStr(template.address, 180, ''),
    phone: clampStr(template.phone, 40, ''),
    email: clampStr(template.email, 120, ''),
    panVatNo: clampStr(template.panVatNo, 40, ''),
    accentColor: safeAccent,
    footerNote: clampStr(template.footerNote, 180, ''),
    termsNote: clampStr(template.termsNote, 240, ''),
    showPanVat: Boolean(template.showPanVat),
    showCustomerPhone: Boolean(template.showCustomerPhone),
    showSku: Boolean(template.showSku),
    showDiscount: Boolean(template.showDiscount),
    showTax: Boolean(template.showTax),
    showPaymentMethod: Boolean(template.showPaymentMethod),
    showSignature: Boolean(template.showSignature),
    showTerms: Boolean(template.showTerms),
    qrLabel: clampStr(template.qrLabel, 80, ''),
    qrPaymentId: clampStr(template.qrPaymentId, 80, ''),
  };
  return apiCall<BillTemplate>('billTemplate.save', { template: clean });
}

// ---- Batch Excel Import ----
export async function batchImportProducts(uid: string, rows: ProductInput[]): Promise<Product[]> {
  return apiCall<Product[]>('product.batchImport', { rows: rows.map(cleanProductInput) });
}

export async function batchImportSales(uid: string, rows: SaleInput[]): Promise<Sale[]> {
  const cleanRows = rows.map((input) => {
    const qty = clampNum(input.qty, 0.01, 1000000);
    const unitPrice = clampNum(input.unitPrice, 0, 10000000);
    const unitCost = clampNum(input.unitCost, 0, 10000000);
    const discount = clampNum(input.discount, 0, 10000000);
    const taxAmount = clampNum(input.taxAmount, 0, 10000000);
    const subtotal = qty * unitPrice - discount;
    const totalAmount = clampNum(Math.max(0, subtotal + taxAmount), 0, 100000000);
    const grossProfit = clampNum(subtotal - qty * unitCost, -100000000, 100000000);
    return {
      invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, 'IMP'),
      date: safeDate(input.date),
      customerName: clampStr(input.customerName, LIMITS.customerName, 'Walk-in Customer'),
      productId: clampStr(input.productId, 128, ''),
      sku: clampStr(input.sku, LIMITS.sku, 'IMPORT'),
      productName: clampStr(input.productName, LIMITS.productName, 'Imported Sale'),
      qty,
      unitPrice,
      unitCost,
      discount,
      taxAmount,
      totalAmount,
      grossProfit,
      paymentMethod: PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'Cash',
      status: SALE_STATUSES.includes(input.status) ? input.status : 'Paid',
    };
  });
  return apiCall<Sale[]>('sale.batchImport', { rows: cleanRows });
}

export async function batchImportExpenses(uid: string, rows: ExpenseInput[]): Promise<Expense[]> {
  const cleanRows = rows.map((input) => ({
    refNo: clampStr(input.refNo, LIMITS.refNo, 'EXP'),
    date: safeDate(input.date),
    category: EXPENSE_CATEGORIES.includes(input.category) ? input.category : 'Other',
    description: clampStr(input.description, LIMITS.description, 'Imported Expense'),
    amount: clampNum(Math.max(0.01, input.amount), 0.01, 100000000),
    paymentMethod: EXPENSE_PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'Cash',
  }));
  return apiCall<Expense[]>('expense.batchImport', { rows: cleanRows });
}

// ---- Explicit One-Time Sample Retail Data Seed ----
export async function seedSampleRetailData(uid: string): Promise<void> {
  await apiCall('seedSample', {});
}

// ---- Multi-Item Sale (atomic, shared invoiceNo) ----
export interface MultiSaleLineInput {
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
  taxAmount: number;
}

export interface MultiSaleHeaderInput {
  invoiceNo: string;
  date: string;
  customerName: string;
  paymentMethod: PaymentMethod;
  status: SaleStatus;
  paidAmount?: number;
}

export async function createMultiItemSale(
  uid: string,
  header: MultiSaleHeaderInput,
  lines: MultiSaleLineInput[],
  opts: {
    productsById?: Map<string, Product>;
    linkedCustomer?: Customer;
    linkedAccount?: Account;
  }
): Promise<{ sales: Sale[]; stockDeltas: Record<string, number>; customerNextBalance?: number; accountNextBalance?: number }> {
  const invoiceNo = clampStr(header.invoiceNo, LIMITS.invoiceNo, `INV-${Date.now().toString().slice(-5)}`);
  const cleanHeader = {
    invoiceNo,
    date: safeDate(header.date),
    customerName: clampStr(header.customerName, LIMITS.customerName, 'Walk-in Customer'),
    paymentMethod: PAYMENT_METHODS.includes(header.paymentMethod) ? header.paymentMethod : 'Cash',
    status: SALE_STATUSES.includes(header.status) ? header.status : 'Paid',
    paidAmount:
      header.paidAmount !== undefined ? clampNum(header.paidAmount, 0, 100000000) : undefined,
  };
  const cleanLines = lines.map((line) => {
    const qty = clampNum(line.qty, 0.01, 1000000);
    const unitPrice = clampNum(line.unitPrice, 0, 10000000);
    const unitCost = clampNum(line.unitCost, 0, 10000000);
    const discount = clampNum(line.discount, 0, 10000000);
    const taxAmount = clampNum(line.taxAmount, 0, 10000000);
    const subtotal = qty * unitPrice - discount;
    const totalAmount = clampNum(Math.max(0, subtotal + taxAmount), 0, 100000000);
    const grossProfit = clampNum(subtotal - qty * unitCost, -100000000, 100000000);
    return {
      productId: clampStr(line.productId, 128, ''),
      sku: clampStr(line.sku, LIMITS.sku, 'MANUAL'),
      productName: clampStr(line.productName, LIMITS.productName, 'Retail Item'),
      qty,
      unitPrice,
      unitCost,
      discount,
      taxAmount,
      totalAmount,
      grossProfit,
    };
  });
  return apiCall('sale.multiCreate', {
    header: cleanHeader,
    lines: cleanLines,
    linkedCustomerId: opts.linkedCustomer?.id ?? null,
    linkedAccountId: opts.linkedAccount?.id ?? null,
  });
}

// ---- Payment In / Out CRUD ----
export interface PaymentInput {
  refNo: string;
  date: string;
  type: PaymentDirection;
  partyType: PartyType;
  partyId: string;
  partyName: string;
  amount: number;
  paymentMethod: ExpensePaymentMethod;
  accountName: string;
  notes: string;
}

export async function createPayment(
  uid: string,
  input: PaymentInput,
  opts?: {
    partyCurrentBalance?: number;
    linkedAccount?: Account;
  }
): Promise<{ payment: Payment; partyNextBalance?: number; accountNextBalance?: number }> {
  const type: PaymentDirection = input.type === 'out' ? 'out' : 'in';
  const clean: PaymentInput = {
    refNo: clampStr(input.refNo, LIMITS.refNo, `${type === 'in' ? 'PIN' : 'POUT'}-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    type,
    partyType: input.partyType === 'supplier' ? 'supplier' : 'customer',
    partyId: clampStr(input.partyId, 128, ''),
    partyName: clampStr(input.partyName, LIMITS.customerName, 'Party'),
    amount: clampNum(Math.max(0.01, input.amount), 0.01, 100000000),
    paymentMethod: EXPENSE_PAYMENT_METHODS.includes(input.paymentMethod)
      ? input.paymentMethod
      : 'Cash',
    accountName: clampStr(input.accountName, 80, ''),
    notes: clampStr(input.notes, 240, ''),
  };
  return apiCall('payment.create', {
    input: clean,
    accountId: opts?.linkedAccount?.id ?? null,
  });
}

export async function deletePayment(uid: string, paymentId: string): Promise<void> {
  await apiCall('payment.delete', { paymentId });
}

// ---- Estimates / Quotations CRUD ----
export interface EstimateInput {
  estimateNo: string;
  date: string;
  validUntil: string;
  customerName: string;
  items: EstimateItem[];
  discount: number;
  taxAmount: number;
  totalAmount: number;
  status: EstimateStatus;
  notes: string;
}

export async function createEstimate(uid: string, input: EstimateInput): Promise<Estimate> {
  const cleanItems: EstimateItem[] = input.items.slice(0, 40).map((it) => ({
    productId: clampStr(it.productId, 128, ''),
    sku: clampStr(it.sku, LIMITS.sku, 'ITEM'),
    productName: clampStr(it.productName, LIMITS.productName, 'Item'),
    qty: clampNum(it.qty, 0.01, 1000000),
    unitPrice: clampNum(it.unitPrice, 0, 10000000),
    unitCost: clampNum(it.unitCost, 0, 10000000),
    discount: clampNum(it.discount, 0, 10000000),
  }));
  const clean: EstimateInput = {
    estimateNo: clampStr(input.estimateNo, LIMITS.invoiceNo, `EST-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    validUntil: safeDate(input.validUntil),
    customerName: clampStr(input.customerName, LIMITS.customerName, 'Walk-in Customer'),
    items: cleanItems,
    discount: clampNum(input.discount, 0, 100000000),
    taxAmount: clampNum(input.taxAmount, 0, 100000000),
    totalAmount: clampNum(input.totalAmount, 0, 100000000),
    status: ESTIMATE_STATUSES.includes(input.status) ? input.status : 'Open',
    notes: clampStr(input.notes, 240, ''),
  };
  return apiCall<Estimate>('estimate.create', { input: clean });
}

export async function updateEstimateStatus(
  uid: string,
  estimateId: string,
  patch: { status: EstimateStatus; validUntil?: string; notes?: string }
): Promise<void> {
  await apiCall('estimate.updateStatus', { estimateId, patch });
}

export async function deleteEstimate(uid: string, estimateId: string): Promise<void> {
  await apiCall('estimate.delete', { estimateId });
}

// ---- Cash / Bank / Digital Wallet Accounts ----
export type AccountInput = Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createAccount(uid: string, input: AccountInput): Promise<Account> {
  const clean: AccountInput = {
    name: clampStr(input.name, 80, 'Cash in Hand'),
    type: ACCOUNT_TYPES.includes(input.type) ? input.type : 'Cash',
    accountNo: clampStr(input.accountNo, 60, ''),
    balance: clampNum(input.balance, -100000000, 1000000000),
    notes: clampStr(input.notes, 200, ''),
  };
  return apiCall<Account>('account.create', { input: clean });
}

export async function updateAccount(
  uid: string,
  accountId: string,
  patch: Partial<AccountInput>
): Promise<void> {
  await apiCall('account.update', { accountId, patch });
}

export async function deleteAccount(uid: string, accountId: string): Promise<void> {
  await apiCall('account.delete', { accountId });
}

export async function transferBetweenAccounts(
  uid: string,
  fromAccount: Account,
  toAccount: Account,
  amount: number
): Promise<{ fromBalance: number; toBalance: number }> {
  return apiCall('account.transfer', {
    fromAccountId: fromAccount.id,
    toAccountId: toAccount.id,
    amount: clampNum(Math.max(0.01, amount), 0.01, 100000000),
  });
}

// ---- Staff Members ----
export type StaffInput = Omit<StaffMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createStaffMember(uid: string, input: StaffInput): Promise<StaffMember> {
  const clean: StaffInput = {
    name: clampStr(input.name, 80, 'Staff Member'),
    phone: clampStr(input.phone, LIMITS.phone, ''),
    email: clampStr(input.email, LIMITS.email, ''),
    role: STAFF_ROLES.includes(input.role) ? input.role : 'Cashier',
    active: Boolean(input.active),
    notes: clampStr(input.notes, 200, ''),
  };
  return apiCall<StaffMember>('staff.create', { input: clean });
}

export async function updateStaffMember(
  uid: string,
  staffId: string,
  patch: Partial<StaffInput>
): Promise<void> {
  await apiCall('staff.update', { staffId, patch });
}

export async function deleteStaffMember(uid: string, staffId: string): Promise<void> {
  await apiCall('staff.delete', { staffId });
}

// ---- Sales Returns / Credit Notes ----
export interface SalesReturnInput {
  creditNoteNo: string;
  invoiceNo: string;
  date: string;
  customerId: string;
  customerName: string;
  items: SalesReturnItem[];
  subtotal: number;
  taxAmount: number;
  totalRefund: number;
  refundMethod: RefundMethod;
  accountName: string;
  reason: string;
}

export async function createSalesReturn(
  uid: string,
  input: SalesReturnInput,
  opts: {
    productsById?: Map<string, Product>;
    linkedCustomer?: Customer;
    linkedAccount?: Account;
  }
): Promise<{
  salesReturn: SalesReturn;
  stockRestored: Record<string, number>;
  customerNextBalance?: number;
  accountNextBalance?: number;
}> {
  const cleanItems: SalesReturnItem[] = input.items
    .filter((it) => it.qty > 0)
    .slice(0, 40)
    .map((it) => ({
      productId: clampStr(it.productId, 128, ''),
      sku: clampStr(it.sku, LIMITS.sku, 'MANUAL'),
      productName: clampStr(it.productName, LIMITS.productName, 'Returned Item'),
      qty: clampNum(it.qty, 0.01, 1000000),
      unitPrice: clampNum(it.unitPrice, 0, 10000000),
      unitCost: clampNum(it.unitCost, 0, 10000000),
      refundSubtotal: clampNum(Math.max(0, it.refundSubtotal), 0, 100000000),
    }));

  const clean: SalesReturnInput = {
    creditNoteNo: clampStr(input.creditNoteNo, LIMITS.invoiceNo, `CN-${Date.now().toString().slice(-4)}`),
    invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, 'INV'),
    date: safeDate(input.date),
    customerId: clampStr(input.customerId, 128, ''),
    customerName: clampStr(input.customerName, LIMITS.customerName, 'Walk-in Customer'),
    items: cleanItems,
    subtotal: clampNum(Math.max(0, input.subtotal), 0, 100000000),
    taxAmount: clampNum(Math.max(0, input.taxAmount), 0, 100000000),
    totalRefund: clampNum(Math.max(0.01, input.totalRefund), 0.01, 100000000),
    refundMethod: REFUND_METHODS.includes(input.refundMethod) ? input.refundMethod : 'Adjust Udhaaro',
    accountName: clampStr(input.accountName, 80, ''),
    reason: clampStr(input.reason, 240, ''),
  };

  return apiCall('salesReturn.create', {
    input: clean,
    linkedCustomerId: opts.linkedCustomer?.id ?? null,
    linkedAccountId: opts.linkedAccount?.id ?? null,
  });
}

export async function deleteSalesReturn(uid: string, returnId: string): Promise<void> {
  await apiCall('salesReturn.delete', { returnId });
}
