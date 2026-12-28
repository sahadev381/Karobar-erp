import { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'NPR';
export type PaymentMethod = 'Cash' | 'Card' | 'Bank Transfer' | 'Digital Wallet' | 'Credit';
export type ExpensePaymentMethod = 'Cash' | 'Card' | 'Bank Transfer' | 'Digital Wallet';
export type SaleStatus = 'Paid' | 'Pending' | 'Partial' | 'Voided';
export type PurchaseStatus = 'Ordered' | 'Received' | 'Cancelled';
export type PaymentStatus = 'Paid' | 'Unpaid' | 'Partial';
export type PurchaseVatMode = 'none' | 'inclusive' | 'exclusive';
export type ExpenseCategory =
  | 'Rent'
  | 'Utilities'
  | 'Payroll'
  | 'Logistics'
  | 'Marketing'
  | 'Supplies'
  | 'Maintenance'
  | 'Other';

export type SheetId =
  | 'dashboard'
  | 'daybook'
  | 'reports'
  | 'ird-register'
  | 'pos'
  | 'sales'
  | 'estimates'
  | 'challans'
  | 'recurring'
  | 'bill-designer'
  | 'storefront'
  | 'online-orders'
  | 'inventory'
  | 'purchases'
  | 'customers'
  | 'suppliers'
  | 'payments'
  | 'cheques'
  | 'deposits'
  | 'accounts'
  | 'journals'
  | 'expenses'
  | 'formulas'
  | 'staff'
  | 'saas-admin';

export type PriceTier = 'retail' | 'wholesale' | 'mrp';
export type DateDisplayMode = 'ad_bs' | 'bs' | 'ad';
export type PaymentDirection = 'in' | 'out';
export type PartyType = 'customer' | 'supplier';
export type EstimateStatus = 'Open' | 'Converted' | 'Expired';
export type AccountType = 'Cash' | 'Bank' | 'Digital Wallet';
export type StaffRole = 'Owner' | 'Manager' | 'Cashier' | 'Stock Keeper';

export const PRICE_TIERS: { id: PriceTier; label: string }[] = [
  { id: 'retail', label: 'Retail' },
  { id: 'wholesale', label: 'Wholesale' },
  { id: 'mrp', label: 'MRP' },
];

export const ESTIMATE_STATUSES: EstimateStatus[] = ['Open', 'Converted', 'Expired'];
export const ACCOUNT_TYPES: AccountType[] = ['Cash', 'Bank', 'Digital Wallet'];
export const STAFF_ROLES: StaffRole[] = ['Owner', 'Manager', 'Cashier', 'Stock Keeper'];

export const ROLE_ALLOWED_SHEETS: Record<StaffRole, SheetId[]> = {
  Owner: [
    'dashboard', 'daybook', 'reports', 'ird-register', 'pos', 'sales', 'estimates', 'challans', 'recurring', 'bill-designer',
    'storefront', 'online-orders',
    'inventory', 'purchases', 'customers', 'suppliers', 'payments', 'cheques', 'deposits', 'accounts', 'journals',
    'expenses', 'formulas', 'staff',
  ],
  Manager: [
    'dashboard', 'daybook', 'reports', 'ird-register', 'pos', 'sales', 'estimates', 'challans', 'recurring', 'bill-designer',
    'storefront', 'online-orders',
    'inventory', 'purchases', 'customers', 'suppliers', 'payments', 'cheques', 'deposits', 'accounts', 'journals', 'expenses',
  ],
  Cashier: ['pos', 'sales', 'estimates', 'challans', 'online-orders', 'customers', 'payments', 'deposits', 'daybook'],
  'Stock Keeper': ['dashboard', 'inventory', 'purchases', 'suppliers'],
};

export interface ShopPrefs {
  dateMode: DateDisplayMode;
  preventOutOfStock: boolean;
  defaultPriceTier: PriceTier;
  periodLockDate?: string;
  rolePinHash?: string;
  ownerWhatsapp?: string;
  loyaltyEnabled?: boolean;
  loyaltyEarnPerAmount?: number;
  loyaltyPointValue?: number;
}

export const DEFAULT_SHOP_PREFS: ShopPrefs = {
  dateMode: 'ad_bs',
  preventOutOfStock: false,
  defaultPriceTier: 'retail',
  loyaltyEnabled: true,
  loyaltyEarnPerAmount: 100,
  loyaltyPointValue: 1,
};

export const CURRENCIES: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: 'NPR', symbol: 'NRS ', label: 'Nepali Rupee (NRS)' },
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Card',
  'Bank Transfer',
  'Digital Wallet',
  'Credit',
];

export const EXPENSE_PAYMENT_METHODS: ExpensePaymentMethod[] = [
  'Cash',
  'Card',
  'Bank Transfer',
  'Digital Wallet',
];

export const SALE_STATUSES: SaleStatus[] = ['Paid', 'Pending', 'Partial', 'Voided'];
export const PURCHASE_STATUSES: PurchaseStatus[] = ['Ordered', 'Received', 'Cancelled'];
export const PAYMENT_STATUSES: PaymentStatus[] = ['Paid', 'Unpaid', 'Partial'];
export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Utilities',
  'Payroll',
  'Logistics',
  'Marketing',
  'Supplies',
  'Maintenance',
  'Other',
];

export const LIMITS = {
  shopName: 100,
  sku: 40,
  productName: 120,
  category: 60,
  supplierName: 100,
  customerName: 100,
  unit: 20,
  invoiceNo: 40,
  poNo: 40,
  refNo: 40,
  description: 200,
  phone: 30,
  email: 120,
  notes: 300,
  cellRaw: 240,
  skuPattern: /^[a-zA-Z0-9_\-.]+$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
} as const;

export interface ShopProfile {
  ownerId: string;
  shopName: string;
  currency: CurrencyCode;
  taxRate: number;
  sampleSeeded: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Product {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  supplierName: string;
  unit: string;
  packUnit?: string;
  packSize?: number;
  costPrice: number;
  sellPrice: number;
  wholesalePrice?: number;
  mrpPrice?: number;
  barcode?: string;
  imageDataUrl?: string;
  batchNo?: string;
  expiryDate?: string;
  stockQty: number;
  reorderLevel: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ExpiryState = 'none' | 'expired' | 'near' | 'ok';

export function getExpiryStatus(expiryDate?: string): { state: ExpiryState; daysLeft?: number } {
  if (!expiryDate || !LIMITS.datePattern.test(expiryDate.trim())) {
    return { state: 'none' };
  }
  const [y, m, d] = expiryDate.trim().split('-').map(Number);
  const exp = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((exp.getTime() - today.getTime()) / 86400000);
  if (daysLeft < 0) return { state: 'expired', daysLeft };
  if (daysLeft <= 30) return { state: 'near', daysLeft };
  return { state: 'ok', daysLeft };
}

export function getProductPriceForTier(product: Product, tier: PriceTier): number {
  if (tier === 'wholesale' && typeof product.wholesalePrice === 'number' && product.wholesalePrice > 0) {
    return product.wholesalePrice;
  }
  if (tier === 'mrp' && typeof product.mrpPrice === 'number' && product.mrpPrice > 0) {
    return product.mrpPrice;
  }
  return product.sellPrice;
}

export interface Sale {
  id: string;
  ownerId: string;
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
  totalAmount: number;
  grossProfit: number;
  paymentMethod: PaymentMethod;
  status: SaleStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Purchase {
  id: string;
  ownerId: string;
  poNo: string;
  date: string;
  supplierName: string;
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitCost: number;
  totalCost: number;
  status: PurchaseStatus;
  paymentStatus: PaymentStatus;
  vatMode?: PurchaseVatMode;
  vatRate?: number;
  vatAmount?: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Expense {
  id: string;
  ownerId: string;
  refNo: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: ExpensePaymentMethod;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email: string;
  balanceDue: number;
  creditLimit?: number;
  loyaltyPoints?: number;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Supplier {
  id: string;
  ownerId: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  leadTimeDays: number;
  balanceOwed: number;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ScratchCell {
  id: string;
  ownerId: string;
  row: number;
  col: number;
  raw: string;
  updatedAt?: Timestamp | null;
}

export interface ErpMetrics {
  totalRevenue: number;
  totalCogs: number;
  totalGrossProfit: number;
  grossMarginPct: number;
  totalExpenses: number;
  netProfit: number;
  inventoryCostValue: number;
  inventoryRetailValue: number;
  totalUnits: number;
  skuCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalPurchases: number;
  receivables: number;
  payables: number;
  activeSalesCount: number;
}

export type BillPaperSize = 'A4' | '80mm' | '58mm';

export interface BillTemplate {
  ownerId?: string;
  paperSize: BillPaperSize;
  invoiceTitle: string;
  shopName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  panVatNo: string;
  accentColor: string;
  footerNote: string;
  termsNote: string;
  showPanVat: boolean;
  showCustomerPhone: boolean;
  showSku: boolean;
  showDiscount: boolean;
  showTax: boolean;
  showPaymentMethod: boolean;
  showSignature: boolean;
  showTerms: boolean;
  qrLabel?: string;
  qrPaymentId?: string;
}

export interface Payment {
  id: string;
  ownerId: string;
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
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EstimateItem {
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
}

export interface Estimate {
  id: string;
  ownerId: string;
  estimateNo: string;
  date: string;
  validUntil: string;
  customerName: string;
  items: EstimateItem[];
  discount: number;
  taxAmount: number;
  totalAmount: number;
  notes: string;
  status: EstimateStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Account {
  id: string;
  ownerId: string;
  name: string;
  type: AccountType;
  accountNo: string;
  balance: number;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StaffMember {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email: string;
  role: StaffRole;
  active: boolean;
  monthlySalary?: number;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type RefundMethod = 'Cash' | 'Digital Wallet' | 'Bank Transfer' | 'Adjust Udhaaro';
export const REFUND_METHODS: RefundMethod[] = [
  'Adjust Udhaaro',
  'Cash',
  'Digital Wallet',
  'Bank Transfer',
];

export interface SalesReturnItem {
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  refundSubtotal: number;
}

export interface SalesReturn {
  id: string;
  ownerId: string;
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
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ShiftClosing {
  id: string;
  ownerId: string;
  shiftNo: string;
  date: string;
  dateBs: string;
  cashierName: string;
  openingFloat: number;
  cashSales: number;
  esewaSales: number;
  khaltiSales: number;
  bankSales: number;
  cardSales: number;
  creditSales: number;
  totalSales: number;
  invoiceCount: number;
  cashPaymentsIn: number;
  cashPaymentsOut: number;
  cashExpenses: number;
  cashRefunds: number;
  expectedCash: number;
  countedCash: number;
  variance: number;
  notes: string;
  createdAt?: Timestamp | null;
}

export type PurchaseReturnRefundMethod = 'Adjust Payable' | 'Cash' | 'Digital Wallet' | 'Bank Transfer';
export const PURCHASE_RETURN_REFUND_METHODS: PurchaseReturnRefundMethod[] = [
  'Adjust Payable',
  'Cash',
  'Digital Wallet',
  'Bank Transfer',
];

export interface PurchaseReturnItem {
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitCost: number;
  refundSubtotal: number;
}

export interface PurchaseReturn {
  id: string;
  ownerId: string;
  debitNoteNo: string;
  poNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseReturnItem[];
  subtotal: number;
  taxAmount: number;
  totalRefund: number;
  refundMethod: PurchaseReturnRefundMethod;
  accountName: string;
  reason: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ChequeDirection = 'Received' | 'Issued';
export type ChequeStatus = 'Pending' | 'Deposited' | 'Cleared' | 'Bounced' | 'Void';
export const CHEQUE_DIRECTIONS: ChequeDirection[] = ['Received', 'Issued'];
export const CHEQUE_STATUSES: ChequeStatus[] = ['Pending', 'Deposited', 'Cleared', 'Bounced', 'Void'];

export interface Cheque {
  id: string;
  ownerId: string;
  chequeNo: string;
  direction: ChequeDirection;
  bankName: string;
  issueDate: string;
  chequeDate: string;
  partyType: PartyType;
  partyId: string;
  partyName: string;
  amount: number;
  status: ChequeStatus;
  accountId: string;
  accountName: string;
  refNo: string;
  clearedDate: string;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type DepositKind = 'Advance' | 'Security';
export type DepositStatus = 'Open' | 'Partially Applied' | 'Applied' | 'Refunded';
export const DEPOSIT_KINDS: DepositKind[] = ['Advance', 'Security'];
export const DEPOSIT_STATUSES: DepositStatus[] = ['Open', 'Partially Applied', 'Applied', 'Refunded'];

export interface CustomerDeposit {
  id: string;
  ownerId: string;
  refNo: string;
  date: string;
  customerId: string;
  customerName: string;
  kind: DepositKind;
  amount: number;
  appliedAmount: number;
  paymentMethod: ExpensePaymentMethod;
  accountId: string;
  accountName: string;
  status: DepositStatus;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ChallanStatus = 'Draft' | 'Delivered' | 'Invoiced' | 'Cancelled';
export const CHALLAN_STATUSES: ChallanStatus[] = ['Draft', 'Delivered', 'Invoiced', 'Cancelled'];

export interface ChallanItem {
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  unitCost: number;
  discount: number;
}

export interface DeliveryChallan {
  id: string;
  ownerId: string;
  challanNo: string;
  date: string;
  customerId: string;
  customerName: string;
  deliveryAddress: string;
  items: ChallanItem[];
  discount: number;
  taxAmount: number;
  totalAmount: number;
  status: ChallanStatus;
  invoicedNo: string;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type RecurringDayMode = 'number' | 'last_day';
export const RECURRING_DAY_MODES: RecurringDayMode[] = ['number', 'last_day'];

export interface RecurringItem {
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
}

export interface RecurringInvoice {
  id: string;
  ownerId: string;
  templateName: string;
  customerId: string;
  customerName: string;
  items: RecurringItem[];
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  dayMode: RecurringDayMode;
  dayOfMonth: number;
  nextRunDate: string;
  lastRunDate: string;
  active: boolean;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type StockAdjustmentDirection = 'in' | 'out';
export type StockAdjustmentReason =
  | 'Damaged'
  | 'Lost'
  | 'Expired'
  | 'Count Correction'
  | 'Internal Use'
  | 'Found';

export const STOCK_ADJUSTMENT_REASONS: StockAdjustmentReason[] = [
  'Damaged',
  'Lost',
  'Expired',
  'Count Correction',
  'Internal Use',
  'Found',
];

export interface StockAdjustment {
  id: string;
  ownerId: string;
  refNo: string;
  date: string;
  productId: string;
  sku: string;
  productName: string;
  direction: StockAdjustmentDirection;
  reason: StockAdjustmentReason;
  qty: number;
  unit: string;
  prevStock: number;
  newStock: number;
  notes: string;
  createdAt?: Timestamp | null;
}

// ---- Option D: Double-Entry Journals, Payroll, Advances, TDS & Tax Payments ----
export type JournalAccountType = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
export const JOURNAL_ACCOUNT_TYPES: JournalAccountType[] = [
  'Asset',
  'Liability',
  'Equity',
  'Income',
  'Expense',
];

export interface JournalLine {
  accountName: string;
  accountType: JournalAccountType;
  debit: number;
  credit: number;
  partyName: string;
}

export interface JournalEntry {
  id: string;
  ownerId: string;
  voucherNo: string;
  date: string;
  narration: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type StaffAdvanceStatus = 'Pending' | 'Recovered';
export const STAFF_ADVANCE_STATUSES: StaffAdvanceStatus[] = ['Pending', 'Recovered'];

export interface StaffAdvance {
  id: string;
  ownerId: string;
  refNo: string;
  date: string;
  staffId: string;
  staffName: string;
  amount: number;
  paymentMethod: ExpensePaymentMethod;
  accountName: string;
  status: StaffAdvanceStatus;
  recoveredInRunId: string;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type PayrollStatus = 'Draft' | 'Paid';
export const PAYROLL_STATUSES: PayrollStatus[] = ['Draft', 'Paid'];
export type PayrollPaymentMethod = 'Cash' | 'Bank Transfer' | 'Digital Wallet';
export const PAYROLL_PAYMENT_METHODS: PayrollPaymentMethod[] = [
  'Bank Transfer',
  'Cash',
  'Digital Wallet',
];

export interface PayrollItem {
  staffId: string;
  staffName: string;
  role: StaffRole;
  grossSalary: number;
  advanceDeduction: number;
  tdsDeduction: number;
  netPayable: number;
}

export interface PayrollRun {
  id: string;
  ownerId: string;
  runNo: string;
  periodBs: string;
  date: string;
  items: PayrollItem[];
  totalGross: number;
  totalAdvances: number;
  totalTds: number;
  totalNet: number;
  status: PayrollStatus;
  paymentMethod: PayrollPaymentMethod;
  accountName: string;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type TdsCategory =
  | 'Rent'
  | 'Service / Consultancy'
  | 'Salary'
  | 'Contract'
  | 'Commission'
  | 'Interest / Dividend'
  | 'Other';

export const TDS_CATEGORIES: { id: TdsCategory; defaultRate: number }[] = [
  { id: 'Rent', defaultRate: 10 },
  { id: 'Service / Consultancy', defaultRate: 1.5 },
  { id: 'Salary', defaultRate: 1 },
  { id: 'Contract', defaultRate: 1.5 },
  { id: 'Commission', defaultRate: 15 },
  { id: 'Interest / Dividend', defaultRate: 5 },
  { id: 'Other', defaultRate: 1.5 },
];
export const TDS_CATEGORY_NAMES: TdsCategory[] = TDS_CATEGORIES.map((c) => c.id);

export interface TdsEntry {
  id: string;
  ownerId: string;
  refNo: string;
  date: string;
  periodBs: string;
  payeeName: string;
  payeePan: string;
  category: TdsCategory;
  baseAmount: number;
  tdsRate: number;
  tdsAmount: number;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type TaxPaymentKind = 'VAT' | 'TDS' | 'Income Tax';
export const TAX_PAYMENT_KINDS: TaxPaymentKind[] = ['VAT', 'TDS', 'Income Tax'];

export interface TaxPayment {
  id: string;
  ownerId: string;
  voucherNo: string;
  date: string;
  periodBs: string;
  kind: TaxPaymentKind;
  amount: number;
  paymentMethod: PayrollPaymentMethod;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AuditAction =
  | 'VOID_SALE'
  | 'DELETE_RECORD'
  | 'STOCK_ADJUST'
  | 'JOURNAL_POST'
  | 'PAYROLL_PAID'
  | 'BACKUP_RESTORE'
  | 'BULK_IMPORT'
  | 'SETTINGS_UPDATE'
  | 'ROLE_UNLOCK';

export const AUDIT_ACTIONS: AuditAction[] = [
  'VOID_SALE',
  'DELETE_RECORD',
  'STOCK_ADJUST',
  'JOURNAL_POST',
  'PAYROLL_PAID',
  'BACKUP_RESTORE',
  'BULK_IMPORT',
  'SETTINGS_UPDATE',
  'ROLE_UNLOCK',
];

export interface AuditLog {
  id: string;
  ownerId: string;
  action: AuditAction;
  entityType: string;
  refNo: string;
  summary: string;
  actorRole: StaffRole;
  amount: number;
  date: string;
  createdAt?: Timestamp | null;
}

export function createDefaultBillTemplate(shopName = 'My Retail Shop'): BillTemplate {
  return {
    paperSize: 'A4',
    invoiceTitle: 'TAX INVOICE',
    shopName,
    tagline: 'Quality Retail Goods & Daily Essentials',
    address: 'New Road, Kathmandu, Nepal',
    phone: '+977 980-0000000',
    email: '',
    panVatNo: '',
    accentColor: '#107c41',
    footerNote: 'Thank you for shopping with us! Please visit again.',
    termsNote: 'Goods once sold can be exchanged within 7 days with original bill.',
    showPanVat: true,
    showCustomerPhone: true,
    showSku: true,
    showDiscount: true,
    showTax: true,
    showPaymentMethod: true,
    showSignature: true,
    showTerms: true,
    qrLabel: '',
    qrPaymentId: '',
  };
}

export function formatMoney(value: number, _currency: CurrencyCode = 'NPR'): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}NRS ${formatted}`;
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function computeMetrics(
  products: Product[],
  sales: Sale[],
  purchases: Purchase[],
  expenses: Expense[],
  customers: Customer[],
  suppliers: Supplier[]
): ErpMetrics {
  const activeSales = sales.filter((s) => s.status !== 'Voided');
  const totalRevenue = activeSales.reduce((acc, s) => acc + s.totalAmount, 0);
  const totalCogs = activeSales.reduce((acc, s) => acc + s.unitCost * s.qty, 0);
  const totalGrossProfit = activeSales.reduce((acc, s) => acc + s.grossProfit, 0);
  const grossMarginPct = totalRevenue > 0 ? (totalGrossProfit / totalRevenue) * 100 : 0;
  const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
  const netProfit = totalGrossProfit - totalExpenses;

  const inventoryCostValue = products.reduce((acc, p) => acc + p.costPrice * p.stockQty, 0);
  const inventoryRetailValue = products.reduce((acc, p) => acc + p.sellPrice * p.stockQty, 0);
  const totalUnits = products.reduce((acc, p) => acc + p.stockQty, 0);
  const outOfStockCount = products.filter((p) => p.stockQty <= 0).length;
  const lowStockCount = products.filter((p) => p.stockQty > 0 && p.stockQty <= p.reorderLevel).length;

  const totalPurchases = purchases
    .filter((p) => p.status !== 'Cancelled')
    .reduce((acc, p) => acc + p.totalCost, 0);

  const pendingSales = activeSales
    .filter((s) => s.status === 'Pending' || s.status === 'Partial')
    .reduce((acc, s) => acc + s.totalAmount, 0);
  const customerBalances = customers.reduce((acc, c) => acc + c.balanceDue, 0);
  const receivables = Math.max(customerBalances, pendingSales);

  const unpaidPurchases = purchases
    .filter((p) => p.status !== 'Cancelled' && (p.paymentStatus === 'Unpaid' || p.paymentStatus === 'Partial'))
    .reduce((acc, p) => acc + p.totalCost, 0);
  const supplierBalances = suppliers.reduce((acc, s) => acc + s.balanceOwed, 0);
  const payables = Math.max(supplierBalances, unpaidPurchases);

  return {
    totalRevenue,
    totalCogs,
    totalGrossProfit,
    grossMarginPct,
    totalExpenses,
    netProfit,
    inventoryCostValue,
    inventoryRetailValue,
    totalUnits,
    skuCount: products.length,
    lowStockCount,
    outOfStockCount,
    totalPurchases,
    receivables,
    payables,
    activeSalesCount: activeSales.length,
  };
}
