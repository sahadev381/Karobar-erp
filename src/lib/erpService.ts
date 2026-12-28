import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ACCOUNT_TYPES,
  AUDIT_ACTIONS,
  Account,
  AccountType,
  AuditAction,
  AuditLog,
  BillPaperSize,
  BillTemplate,
  CHALLAN_STATUSES,
  CHEQUE_DIRECTIONS,
  CHEQUE_STATUSES,
  ChallanItem,
  ChallanStatus,
  Cheque,
  ChequeDirection,
  ChequeStatus,
  CurrencyCode,
  Customer,
  CustomerDeposit,
  DEPOSIT_KINDS,
  DeliveryChallan,
  DepositKind,
  DepositStatus,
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
  JOURNAL_ACCOUNT_TYPES,
  JournalAccountType,
  JournalEntry,
  JournalLine,
  LIMITS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYROLL_PAYMENT_METHODS,
  PAYROLL_STATUSES,
  PartyType,
  Payment,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  PayrollItem,
  PayrollPaymentMethod,
  PayrollRun,
  PayrollStatus,
  Product,
  Purchase,
  PurchaseReturn,
  PurchaseReturnItem,
  PurchaseReturnRefundMethod,
  PURCHASE_RETURN_REFUND_METHODS,
  PurchaseStatus,
  PURCHASE_STATUSES,
  RECURRING_DAY_MODES,
  REFUND_METHODS,
  RecurringDayMode,
  RecurringInvoice,
  RecurringItem,
  RefundMethod,
  STAFF_ADVANCE_STATUSES,
  STAFF_ROLES,
  STOCK_ADJUSTMENT_REASONS,
  Sale,
  SaleStatus,
  SALE_STATUSES,
  SalesReturn,
  SalesReturnItem,
  ScratchCell,
  ShopProfile,
  StaffAdvance,
  StaffAdvanceStatus,
  StaffMember,
  StaffRole,
  StockAdjustment,
  StockAdjustmentDirection,
  StockAdjustmentReason,
  Supplier,
  TAX_PAYMENT_KINDS,
  TDS_CATEGORY_NAMES,
  TaxPayment,
  TaxPaymentKind,
  TdsCategory,
  TdsEntry,
  makeSafeId,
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

export async function ensureShopProfile(uid: string, displayName?: string | null): Promise<ShopProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as ShopProfile;
      if (existing.currency !== 'NPR') {
        await updateDoc(ref, {
          currency: 'NPR' as CurrencyCode,
          updatedAt: serverTimestamp(),
        });
        return { ...existing, currency: 'NPR' };
      }
      return existing;
    }
    const defaultName = displayName ? `${clampStr(displayName, 40)}'s Shop` : 'My Retail Shop';
    const payload = {
      ownerId: uid,
      shopName: clampStr(defaultName, LIMITS.shopName, 'My Retail Shop'),
      currency: 'NPR' as CurrencyCode,
      taxRate: 13,
      sampleSeeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ownerId: uid,
      shopName: payload.shopName,
      currency: payload.currency,
      taxRate: payload.taxRate,
      sampleSeeded: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateShopSettings(
  uid: string,
  updates: { shopName: string; currency: CurrencyCode; taxRate: number }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      shopName: clampStr(updates.shopName, LIMITS.shopName, 'My Retail Shop'),
      currency: 'NPR' as CurrencyCode,
      taxRate: clampNum(updates.taxRate, 0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchAllWorkbookData(uid: string) {
  const col = <T,>(name: string) => {
    const path = `users/${uid}/${name}`;
    const q = query(
      collection(db, 'users', uid, name),
      where('ownerId', '==', uid),
      limit(400)
    );
    return getDocs(q)
      .then((snap) => snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T))
      .catch((err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      });
  };

  const [
    products,
    sales,
    purchases,
    expenses,
    customers,
    suppliers,
    scratchCells,
    payments,
    estimates,
    accounts,
    staff,
    salesReturns,
    purchaseReturns,
    cheques,
    deposits,
    challans,
    recurring,
    stockAdjustments,
    journals,
    staffAdvances,
    payrollRuns,
    tdsEntries,
    taxPayments,
    auditLogs,
  ] = await Promise.all([
    col<Product>('products'),
    col<Sale>('sales'),
    col<Purchase>('purchases'),
    col<Expense>('expenses'),
    col<Customer>('customers'),
    col<Supplier>('suppliers'),
    col<ScratchCell>('scratchCells'),
    col<Payment>('payments'),
    col<Estimate>('estimates'),
    col<Account>('accounts'),
    col<StaffMember>('staff'),
    col<SalesReturn>('salesReturns'),
    col<PurchaseReturn>('purchaseReturns'),
    col<Cheque>('cheques'),
    col<CustomerDeposit>('deposits'),
    col<DeliveryChallan>('challans'),
    col<RecurringInvoice>('recurring'),
    col<StockAdjustment>('stockAdjustments'),
    col<JournalEntry>('journals'),
    col<StaffAdvance>('staffAdvances'),
    col<PayrollRun>('payrollRuns'),
    col<TdsEntry>('tdsEntries'),
    col<TaxPayment>('taxPayments'),
    col<AuditLog>('auditLogs'),
  ]);

  return {
    products: products.sort((a, b) => a.sku.localeCompare(b.sku)),
    sales: sales.sort((a, b) => b.date.localeCompare(a.date) || b.invoiceNo.localeCompare(a.invoiceNo)),
    purchases: purchases.sort((a, b) => b.date.localeCompare(a.date) || b.poNo.localeCompare(a.poNo)),
    expenses: expenses.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    customers: customers.sort((a, b) => a.name.localeCompare(b.name)),
    suppliers: suppliers.sort((a, b) => a.name.localeCompare(b.name)),
    scratchCells,
    payments: payments.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    estimates: estimates.sort((a, b) => b.date.localeCompare(a.date) || b.estimateNo.localeCompare(a.estimateNo)),
    accounts: accounts.sort((a, b) => a.name.localeCompare(b.name)),
    staff: staff.sort((a, b) => a.name.localeCompare(b.name)),
    salesReturns: salesReturns.sort((a, b) => b.date.localeCompare(a.date) || b.creditNoteNo.localeCompare(a.creditNoteNo)),
    purchaseReturns: purchaseReturns.sort((a, b) => b.date.localeCompare(a.date) || b.debitNoteNo.localeCompare(a.debitNoteNo)),
    cheques: cheques.sort((a, b) => a.chequeDate.localeCompare(b.chequeDate) || b.chequeNo.localeCompare(a.chequeNo)),
    deposits: deposits.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    challans: challans.sort((a, b) => b.date.localeCompare(a.date) || b.challanNo.localeCompare(a.challanNo)),
    recurring: recurring.sort((a, b) => a.nextRunDate.localeCompare(b.nextRunDate) || a.templateName.localeCompare(b.templateName)),
    stockAdjustments: stockAdjustments.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    journals: journals.sort((a, b) => b.date.localeCompare(a.date) || b.voucherNo.localeCompare(a.voucherNo)),
    staffAdvances: staffAdvances.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    payrollRuns: payrollRuns.sort((a, b) => b.date.localeCompare(a.date) || b.runNo.localeCompare(a.runNo)),
    tdsEntries: tdsEntries.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    taxPayments: taxPayments.sort((a, b) => b.date.localeCompare(a.date) || b.voucherNo.localeCompare(a.voucherNo)),
    auditLogs: auditLogs.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
  };
}

// ---- Products CRUD ----
export type ProductInput = Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createProduct(uid: string, input: ProductInput): Promise<Product> {
  const id = makeSafeId('prd');
  const path = `users/${uid}/products/${id}`;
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
  if (input.packUnit !== undefined && input.packUnit.trim()) {
    clean.packUnit = clampStr(input.packUnit, LIMITS.unit, '');
  }
  if (input.packSize !== undefined && Number.isFinite(Number(input.packSize)) && Number(input.packSize) > 0) {
    clean.packSize = clampNum(Number(input.packSize), 0, 100000);
  }
  try {
    await setDoc(doc(db, 'users', uid, 'products', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  uid: string,
  productId: string,
  patch: Partial<ProductInput>
): Promise<void> {
  const path = `users/${uid}/products/${productId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.sku !== undefined) sanitized.sku = safeSku(patch.sku);
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, LIMITS.productName, 'Untitled Product');
  if (patch.category !== undefined) sanitized.category = clampStr(patch.category, LIMITS.category, 'General');
  if (patch.supplierName !== undefined) sanitized.supplierName = clampStr(patch.supplierName, LIMITS.supplierName, '');
  if (patch.unit !== undefined) sanitized.unit = clampStr(patch.unit, LIMITS.unit, 'pcs');
  if (patch.costPrice !== undefined) sanitized.costPrice = clampNum(patch.costPrice, 0, 10000000);
  if (patch.sellPrice !== undefined) sanitized.sellPrice = clampNum(patch.sellPrice, 0, 10000000);
  if (patch.wholesalePrice !== undefined && Number.isFinite(Number(patch.wholesalePrice))) {
    sanitized.wholesalePrice = clampNum(Number(patch.wholesalePrice), 0, 10000000);
  }
  if (patch.mrpPrice !== undefined && Number.isFinite(Number(patch.mrpPrice))) {
    sanitized.mrpPrice = clampNum(Number(patch.mrpPrice), 0, 10000000);
  }
  if (patch.barcode !== undefined) {
    sanitized.barcode = clampStr(patch.barcode, 60, '');
  }
  if (patch.imageDataUrl !== undefined) {
    if (patch.imageDataUrl === '') {
      sanitized.imageDataUrl = '';
    } else if (
      typeof patch.imageDataUrl === 'string' &&
      patch.imageDataUrl.length <= 40000 &&
      /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(patch.imageDataUrl)
    ) {
      sanitized.imageDataUrl = patch.imageDataUrl;
    }
  }
  if (patch.batchNo !== undefined) {
    sanitized.batchNo = clampStr(patch.batchNo, 40, '');
  }
  if (patch.expiryDate !== undefined) {
    const trimmed = patch.expiryDate.trim();
    sanitized.expiryDate = trimmed === '' ? '' : LIMITS.datePattern.test(trimmed) ? trimmed : '';
  }
  if (patch.stockQty !== undefined) sanitized.stockQty = clampNum(patch.stockQty, 0, 10000000);
  if (patch.reorderLevel !== undefined) sanitized.reorderLevel = clampNum(patch.reorderLevel, 0, 10000000);
  if (patch.packUnit !== undefined) sanitized.packUnit = clampStr(patch.packUnit, LIMITS.unit, '');
  if (patch.packSize !== undefined && Number.isFinite(Number(patch.packSize))) {
    sanitized.packSize = clampNum(Number(patch.packSize), 0, 100000);
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'products', productId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(uid: string, productId: string): Promise<void> {
  const path = `users/${uid}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Sales CRUD (with atomic stock deduction) ----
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
  currentStockQty?: number
): Promise<Sale> {
  const id = makeSafeId('sal');
  const path = `users/${uid}/sales/${id}`;
  const qty = clampNum(input.qty, 0.01, 1000000);
  const unitPrice = clampNum(input.unitPrice, 0, 10000000);
  const unitCost = clampNum(input.unitCost, 0, 10000000);
  const discount = clampNum(input.discount, 0, 10000000);
  const taxAmount = clampNum(input.taxAmount, 0, 10000000);
  const subtotal = qty * unitPrice - discount;
  const totalAmount = clampNum(Math.max(0, subtotal + taxAmount), 0, 100000000);
  const grossProfit = clampNum(subtotal - qty * unitCost, -100000000, 100000000);
  const paymentMethod: PaymentMethod = PAYMENT_METHODS.includes(input.paymentMethod)
    ? input.paymentMethod
    : 'Cash';
  const status: SaleStatus = SALE_STATUSES.includes(input.status) ? input.status : 'Paid';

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
    paymentMethod,
    status,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'sales', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (clean.productId && currentStockQty !== undefined && status !== 'Voided') {
      const nextStock = clampNum(Math.max(0, currentStockQty - qty), 0, 10000000);
      batch.update(doc(db, 'users', uid, 'products', clean.productId), {
        stockQty: nextStock,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateSaleStatus(
  uid: string,
  sale: Sale,
  status: SaleStatus,
  paymentMethod: PaymentMethod,
  linkedProductStock?: number
): Promise<void> {
  const path = `users/${uid}/sales/${sale.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'sales', sale.id), {
      status,
      paymentMethod,
      updatedAt: serverTimestamp(),
    });
    // Restock product once when voiding an active sale
    if (status === 'Voided' && sale.status !== 'Voided' && sale.productId && linkedProductStock !== undefined) {
      batch.update(doc(db, 'users', uid, 'products', sale.productId), {
        stockQty: clampNum(linkedProductStock + sale.qty, 0, 10000000),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSale(uid: string, saleId: string): Promise<void> {
  const path = `users/${uid}/sales/${saleId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'sales', saleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Purchases CRUD (with atomic stock receive) ----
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
  vatMode?: 'none' | 'inclusive' | 'exclusive';
  vatRate?: number;
};

export async function createPurchase(
  uid: string,
  input: PurchaseInput,
  currentStockQty?: number
): Promise<Purchase> {
  const id = makeSafeId('pur');
  const path = `users/${uid}/purchases/${id}`;
  const qty = clampNum(input.qty, 0.01, 1000000);
  const unitCost = clampNum(input.unitCost, 0, 10000000);
  const baseTotal = qty * unitCost;
  const vatMode: 'none' | 'inclusive' | 'exclusive' =
    input.vatMode === 'inclusive' || input.vatMode === 'exclusive' ? input.vatMode : 'none';
  const vatRate = vatMode === 'none' ? 0 : clampNum(input.vatRate ?? 13, 0, 50);

  let vatAmount = 0;
  let totalCost = baseTotal;
  if (vatMode === 'inclusive' && vatRate > 0) {
    const taxableBase = baseTotal / (1 + vatRate / 100);
    vatAmount = clampNum(Math.round((baseTotal - taxableBase) * 100) / 100, 0, 100000000);
    totalCost = clampNum(Math.round(baseTotal * 100) / 100, 0, 100000000);
  } else if (vatMode === 'exclusive' && vatRate > 0) {
    vatAmount = clampNum(Math.round(((baseTotal * vatRate) / 100) * 100) / 100, 0, 100000000);
    totalCost = clampNum(Math.round((baseTotal + vatAmount) * 100) / 100, 0, 100000000);
  } else {
    totalCost = clampNum(Math.round(baseTotal * 100) / 100, 0, 100000000);
  }

  const status: PurchaseStatus = PURCHASE_STATUSES.includes(input.status) ? input.status : 'Ordered';
  const paymentStatus: PaymentStatus = PAYMENT_STATUSES.includes(input.paymentStatus)
    ? input.paymentStatus
    : 'Unpaid';

  const clean = {
    poNo: clampStr(input.poNo, LIMITS.poNo, `PO-${Date.now().toString().slice(-5)}`),
    date: safeDate(input.date),
    supplierName: clampStr(input.supplierName, LIMITS.supplierName, 'Supplier'),
    productId: clampStr(input.productId, 128, ''),
    sku: clampStr(input.sku, LIMITS.sku, 'MANUAL'),
    productName: clampStr(input.productName, LIMITS.productName, 'Restock Item'),
    qty,
    unitCost,
    totalCost,
    status,
    paymentStatus,
    vatMode,
    vatRate,
    vatAmount,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'purchases', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (status === 'Received' && clean.productId && currentStockQty !== undefined) {
      batch.update(doc(db, 'users', uid, 'products', clean.productId), {
        stockQty: clampNum(currentStockQty + qty, 0, 10000000),
        costPrice: unitCost,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updatePurchaseStatus(
  uid: string,
  purchase: Purchase,
  nextStatus: PurchaseStatus,
  nextPaymentStatus: PaymentStatus,
  linkedProductStock?: number
): Promise<void> {
  const path = `users/${uid}/purchases/${purchase.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'purchases', purchase.id), {
      status: nextStatus,
      paymentStatus: nextPaymentStatus,
      updatedAt: serverTimestamp(),
    });
    if (
      nextStatus === 'Received' &&
      purchase.status !== 'Received' &&
      purchase.productId &&
      linkedProductStock !== undefined
    ) {
      batch.update(doc(db, 'users', uid, 'products', purchase.productId), {
        stockQty: clampNum(linkedProductStock + purchase.qty, 0, 10000000),
        costPrice: purchase.unitCost,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePurchase(uid: string, purchaseId: string): Promise<void> {
  const path = `users/${uid}/purchases/${purchaseId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'purchases', purchaseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Expenses CRUD ----
export type ExpenseInput = Omit<Expense, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createExpense(uid: string, input: ExpenseInput): Promise<Expense> {
  const id = makeSafeId('exp');
  const path = `users/${uid}/expenses/${id}`;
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
  try {
    await setDoc(doc(db, 'users', uid, 'expenses', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateExpense(
  uid: string,
  expenseId: string,
  patch: Partial<ExpenseInput>
): Promise<void> {
  const path = `users/${uid}/expenses/${expenseId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.refNo !== undefined) sanitized.refNo = clampStr(patch.refNo, LIMITS.refNo, 'EXP');
  if (patch.date !== undefined) sanitized.date = safeDate(patch.date);
  if (patch.category !== undefined) {
    sanitized.category = EXPENSE_CATEGORIES.includes(patch.category as ExpenseCategory)
      ? patch.category
      : 'Other';
  }
  if (patch.description !== undefined) {
    sanitized.description = clampStr(patch.description, LIMITS.description, 'Shop Expense');
  }
  if (patch.amount !== undefined) sanitized.amount = clampNum(Math.max(0.01, patch.amount), 0.01, 100000000);
  if (patch.paymentMethod !== undefined) {
    sanitized.paymentMethod = EXPENSE_PAYMENT_METHODS.includes(patch.paymentMethod as ExpensePaymentMethod)
      ? patch.paymentMethod
      : 'Cash';
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'expenses', expenseId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(uid: string, expenseId: string): Promise<void> {
  const path = `users/${uid}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Customers CRUD ----
export type CustomerInput = Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createCustomer(uid: string, input: CustomerInput): Promise<Customer> {
  const id = makeSafeId('cus');
  const path = `users/${uid}/customers/${id}`;
  const clean: CustomerInput = {
    name: clampStr(input.name, LIMITS.customerName, 'Customer'),
    phone: clampStr(input.phone, LIMITS.phone, ''),
    email: clampStr(input.email, LIMITS.email, ''),
    balanceDue: clampNum(input.balanceDue, 0, 100000000),
    notes: clampStr(input.notes, LIMITS.notes, ''),
  };
  if (input.creditLimit !== undefined && Number.isFinite(Number(input.creditLimit)) && Number(input.creditLimit) > 0) {
    clean.creditLimit = clampNum(Number(input.creditLimit), 0, 100000000);
  }
  try {
    await setDoc(doc(db, 'users', uid, 'customers', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCustomer(
  uid: string,
  customerId: string,
  patch: Partial<CustomerInput>
): Promise<void> {
  const path = `users/${uid}/customers/${customerId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, LIMITS.customerName, 'Customer');
  if (patch.phone !== undefined) sanitized.phone = clampStr(patch.phone, LIMITS.phone, '');
  if (patch.email !== undefined) sanitized.email = clampStr(patch.email, LIMITS.email, '');
  if (patch.balanceDue !== undefined) sanitized.balanceDue = clampNum(patch.balanceDue, 0, 100000000);
  if (patch.creditLimit !== undefined && Number.isFinite(Number(patch.creditLimit))) {
    sanitized.creditLimit = clampNum(Math.max(0, Number(patch.creditLimit)), 0, 100000000);
  }
  if (patch.loyaltyPoints !== undefined && Number.isFinite(Number(patch.loyaltyPoints))) {
    sanitized.loyaltyPoints = clampNum(Math.max(0, Number(patch.loyaltyPoints)), 0, 10000000);
  }
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, LIMITS.notes, '');
  try {
    await updateDoc(doc(db, 'users', uid, 'customers', customerId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCustomer(uid: string, customerId: string): Promise<void> {
  const path = `users/${uid}/customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customers', customerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Suppliers CRUD ----
export type SupplierInput = Omit<Supplier, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createSupplier(uid: string, input: SupplierInput): Promise<Supplier> {
  const id = makeSafeId('sup');
  const path = `users/${uid}/suppliers/${id}`;
  const clean: SupplierInput = {
    name: clampStr(input.name, LIMITS.supplierName, 'Supplier'),
    contactPerson: clampStr(input.contactPerson, LIMITS.customerName, ''),
    phone: clampStr(input.phone, LIMITS.phone, ''),
    email: clampStr(input.email, LIMITS.email, ''),
    leadTimeDays: clampNum(input.leadTimeDays, 0, 365),
    balanceOwed: clampNum(input.balanceOwed, 0, 100000000),
    notes: clampStr(input.notes, LIMITS.notes, ''),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'suppliers', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSupplier(
  uid: string,
  supplierId: string,
  patch: Partial<SupplierInput>
): Promise<void> {
  const path = `users/${uid}/suppliers/${supplierId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, LIMITS.supplierName, 'Supplier');
  if (patch.contactPerson !== undefined) sanitized.contactPerson = clampStr(patch.contactPerson, LIMITS.customerName, '');
  if (patch.phone !== undefined) sanitized.phone = clampStr(patch.phone, LIMITS.phone, '');
  if (patch.email !== undefined) sanitized.email = clampStr(patch.email, LIMITS.email, '');
  if (patch.leadTimeDays !== undefined) sanitized.leadTimeDays = clampNum(patch.leadTimeDays, 0, 365);
  if (patch.balanceOwed !== undefined) sanitized.balanceOwed = clampNum(patch.balanceOwed, 0, 100000000);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, LIMITS.notes, '');
  try {
    await updateDoc(doc(db, 'users', uid, 'suppliers', supplierId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSupplier(uid: string, supplierId: string): Promise<void> {
  const path = `users/${uid}/suppliers/${supplierId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'suppliers', supplierId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Formula Scratchpad Cells ----
export async function saveScratchCell(
  uid: string,
  cellKey: string,
  row: number,
  col: number,
  raw: string,
  existsAlready: boolean
): Promise<void> {
  const id = cellKey.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const path = `users/${uid}/scratchCells/${id}`;
  const trimmed = raw.slice(0, LIMITS.cellRaw);
  try {
    if (!trimmed.trim()) {
      if (existsAlready) {
        await deleteDoc(doc(db, 'users', uid, 'scratchCells', id));
      }
      return;
    }
    if (existsAlready) {
      await updateDoc(doc(db, 'users', uid, 'scratchCells', id), {
        raw: trimmed,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'scratchCells', id), {
        ownerId: uid,
        row: Math.max(1, Math.min(200, Math.round(row))),
        col: Math.max(0, Math.min(25, Math.round(col))),
        raw: trimmed,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---- Bill Designer Template ----
const VALID_PAPER_SIZES: BillPaperSize[] = ['A4', '80mm', '58mm'];

export async function fetchBillTemplate(uid: string, shopName: string): Promise<BillTemplate> {
  const path = `users/${uid}/settings/billTemplate`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'billTemplate'));
    if (snap.exists()) {
      return snap.data() as BillTemplate;
    }
    return createDefaultBillTemplate(shopName);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveBillTemplate(uid: string, template: BillTemplate): Promise<BillTemplate> {
  const path = `users/${uid}/settings/billTemplate`;
  const ref = doc(db, 'users', uid, 'settings', 'billTemplate');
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

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...clean,
        updatedAt: serverTimestamp(),
      });
    }
    return { ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---- Batch Excel Import ----
export async function batchImportProducts(uid: string, rows: ProductInput[]): Promise<Product[]> {
  const created: Product[] = [];
  const chunks: ProductInput[][] = [];
  for (let i = 0; i < rows.length; i += 400) {
    chunks.push(rows.slice(i, i + 400));
  }
  for (const chunk of chunks) {
    const batch = writeBatch(db);
    for (const input of chunk) {
      const id = makeSafeId('prd');
      const clean: ProductInput = {
        sku: safeSku(input.sku),
        name: clampStr(input.name, LIMITS.productName, 'Imported Product'),
        category: clampStr(input.category, LIMITS.category, 'General'),
        supplierName: clampStr(input.supplierName, LIMITS.supplierName, ''),
        unit: clampStr(input.unit, LIMITS.unit, 'pcs'),
        costPrice: clampNum(input.costPrice, 0, 10000000),
        sellPrice: clampNum(input.sellPrice, 0, 10000000),
        stockQty: clampNum(input.stockQty, 0, 10000000),
        reorderLevel: clampNum(input.reorderLevel, 0, 10000000),
      };
      batch.set(doc(db, 'users', uid, 'products', id), {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ownerId: uid, ...clean });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/products`);
    }
  }
  return created;
}

export async function batchImportSales(uid: string, rows: SaleInput[]): Promise<Sale[]> {
  const created: Sale[] = [];
  const chunks: SaleInput[][] = [];
  for (let i = 0; i < rows.length; i += 400) {
    chunks.push(rows.slice(i, i + 400));
  }
  for (const chunk of chunks) {
    const batch = writeBatch(db);
    for (const input of chunk) {
      const id = makeSafeId('sal');
      const qty = clampNum(input.qty, 0.01, 1000000);
      const unitPrice = clampNum(input.unitPrice, 0, 10000000);
      const unitCost = clampNum(input.unitCost, 0, 10000000);
      const discount = clampNum(input.discount, 0, 10000000);
      const taxAmount = clampNum(input.taxAmount, 0, 10000000);
      const subtotal = qty * unitPrice - discount;
      const totalAmount = clampNum(Math.max(0, subtotal + taxAmount), 0, 100000000);
      const grossProfit = clampNum(subtotal - qty * unitCost, -100000000, 100000000);
      const clean = {
        invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, `IMP-${id.slice(-4).toUpperCase()}`),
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
      batch.set(doc(db, 'users', uid, 'sales', id), {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ownerId: uid, ...clean });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/sales`);
    }
  }
  return created;
}

export async function batchImportExpenses(uid: string, rows: ExpenseInput[]): Promise<Expense[]> {
  const created: Expense[] = [];
  const chunks: ExpenseInput[][] = [];
  for (let i = 0; i < rows.length; i += 400) {
    chunks.push(rows.slice(i, i + 400));
  }
  for (const chunk of chunks) {
    const batch = writeBatch(db);
    for (const input of chunk) {
      const id = makeSafeId('exp');
      const clean: ExpenseInput = {
        refNo: clampStr(input.refNo, LIMITS.refNo, `EXP-${id.slice(-4).toUpperCase()}`),
        date: safeDate(input.date),
        category: EXPENSE_CATEGORIES.includes(input.category) ? input.category : 'Other',
        description: clampStr(input.description, LIMITS.description, 'Imported Expense'),
        amount: clampNum(Math.max(0.01, input.amount), 0.01, 100000000),
        paymentMethod: EXPENSE_PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'Cash',
      };
      batch.set(doc(db, 'users', uid, 'expenses', id), {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ownerId: uid, ...clean });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/expenses`);
    }
  }
  return created;
}

// ---- Explicit One-Time Sample Retail Data Seed (10 docs total) ----
export async function seedSampleRetailData(uid: string): Promise<void> {
  const today = todayIso();
  const dMinus = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  try {
    const batch = writeBatch(db);

    // 4 Products
    const products: [string, ProductInput][] = [
      ['prd_demo_1', { sku: 'BEV-101', name: 'Organic Arabica Coffee 500g', category: 'Beverages', supplierName: 'Highland Roasters', unit: 'bag', costPrice: 7.2, sellPrice: 14.5, stockQty: 42, reorderLevel: 15 }],
      ['prd_demo_2', { sku: 'KIT-204', name: 'Stoneware Mug Set (2 pcs)', category: 'Kitchenware', supplierName: 'CraftHome Goods', unit: 'set', costPrice: 11.0, sellPrice: 24.0, stockQty: 8, reorderLevel: 12 }],
      ['prd_demo_3', { sku: 'PAN-308', name: 'Extra Virgin Olive Oil 750ml', category: 'Pantry', supplierName: 'Verde Imports', unit: 'btl', costPrice: 8.5, sellPrice: 17.9, stockQty: 26, reorderLevel: 10 }],
      ['prd_demo_4', { sku: 'SNK-412', name: 'Dark Chocolate Sea Salt Bar', category: 'Snacks', supplierName: 'Highland Roasters', unit: 'bar', costPrice: 1.85, sellPrice: 4.5, stockQty: 0, reorderLevel: 20 }],
    ];
    for (const [id, p] of products) {
      batch.set(doc(db, 'users', uid, 'products', id), {
        ownerId: uid,
        ...p,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2 Sales
    const sales: [string, Record<string, unknown>][] = [
      ['sal_demo_1', {
        ownerId: uid,
        invoiceNo: 'INV-1001',
        date: dMinus(1),
        customerName: 'Maya Patel',
        productId: 'prd_demo_1',
        sku: 'BEV-101',
        productName: 'Organic Arabica Coffee 500g',
        qty: 6,
        unitPrice: 14.5,
        unitCost: 7.2,
        discount: 0,
        taxAmount: 6.96,
        totalAmount: 93.96,
        grossProfit: 43.8,
        paymentMethod: 'Card',
        status: 'Paid',
      }],
      ['sal_demo_2', {
        ownerId: uid,
        invoiceNo: 'INV-1002',
        date: today,
        customerName: 'Walk-in Customer',
        productId: 'prd_demo_3',
        sku: 'PAN-308',
        productName: 'Extra Virgin Olive Oil 750ml',
        qty: 4,
        unitPrice: 17.9,
        unitCost: 8.5,
        discount: 2,
        taxAmount: 5.57,
        totalAmount: 75.17,
        grossProfit: 35.6,
        paymentMethod: 'Cash',
        status: 'Paid',
      }],
    ];
    for (const [id, s] of sales) {
      batch.set(doc(db, 'users', uid, 'sales', id), {
        ...s,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 1 Purchase Order
    batch.set(doc(db, 'users', uid, 'purchases', 'pur_demo_1'), {
      ownerId: uid,
      poNo: 'PO-2001',
      date: today,
      supplierName: 'CraftHome Goods',
      productId: 'prd_demo_2',
      sku: 'KIT-204',
      productName: 'Stoneware Mug Set (2 pcs)',
      qty: 20,
      unitCost: 11.0,
      totalCost: 220.0,
      status: 'Ordered',
      paymentStatus: 'Unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 1 Expense
    batch.set(doc(db, 'users', uid, 'expenses', 'exp_demo_1'), {
      ownerId: uid,
      refNo: 'EXP-301',
      date: dMinus(2),
      category: 'Utilities',
      description: 'Store electricity and internet bill',
      amount: 145.0,
      paymentMethod: 'Bank Transfer',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 1 Customer
    batch.set(doc(db, 'users', uid, 'customers', 'cus_demo_1'), {
      ownerId: uid,
      name: 'Maya Patel',
      phone: '+1 555-0142',
      email: 'maya.patel@example.com',
      balanceDue: 0,
      notes: 'Regular coffee subscriber, prefers morning pickup.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 1 Supplier
    batch.set(doc(db, 'users', uid, 'suppliers', 'sup_demo_1'), {
      ownerId: uid,
      name: 'Highland Roasters',
      contactPerson: 'Daniel Cho',
      phone: '+1 555-0199',
      email: 'orders@highlandroasters.example',
      leadTimeDays: 4,
      balanceOwed: 0,
      notes: 'Net-15 terms on wholesale coffee beans.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Mark seeded flag on parent shop profile
    batch.update(doc(db, 'users', uid), {
      sampleSeeded: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

// ---- Multi-Item Sale (atomic batch sharing invoiceNo) ----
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
    productsById: Map<string, Product>;
    linkedCustomer?: Customer;
    linkedAccount?: Account;
    accountDeposits?: { account: Account; amount: number }[];
  }
): Promise<{
  sales: Sale[];
  stockDeltas: Record<string, number>;
  customerNextBalance?: number;
  accountNextBalance?: number;
  accountNextBalances?: Record<string, number>;
}> {
  const invoiceNo = clampStr(header.invoiceNo, LIMITS.invoiceNo, `INV-${Date.now().toString().slice(-5)}`);
  const date = safeDate(header.date);
  const customerName = clampStr(header.customerName, LIMITS.customerName, 'Walk-in Customer');
  const paymentMethod: PaymentMethod = PAYMENT_METHODS.includes(header.paymentMethod)
    ? header.paymentMethod
    : 'Cash';
  const status: SaleStatus = SALE_STATUSES.includes(header.status) ? header.status : 'Paid';

  const batch = writeBatch(db);
  const createdSales: Sale[] = [];
  const stockDeltas: Record<string, number> = {};
  let grandTotal = 0;

  for (const line of lines) {
    const id = makeSafeId('sal');
    const qty = clampNum(line.qty, 0.01, 1000000);
    const unitPrice = clampNum(line.unitPrice, 0, 10000000);
    const unitCost = clampNum(line.unitCost, 0, 10000000);
    const discount = clampNum(line.discount, 0, 10000000);
    const taxAmount = clampNum(line.taxAmount, 0, 10000000);
    const subtotal = qty * unitPrice - discount;
    const totalAmount = clampNum(Math.max(0, subtotal + taxAmount), 0, 100000000);
    const grossProfit = clampNum(subtotal - qty * unitCost, -100000000, 100000000);
    grandTotal += totalAmount;

    const clean = {
      invoiceNo,
      date,
      customerName,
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
      paymentMethod,
      status,
    };

    batch.set(doc(db, 'users', uid, 'sales', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createdSales.push({ id, ownerId: uid, ...clean });

    if (clean.productId && status !== 'Voided') {
      stockDeltas[clean.productId] = (stockDeltas[clean.productId] ?? 0) + qty;
    }
  }

  for (const [productId, deducted] of Object.entries(stockDeltas)) {
    const prod = opts.productsById.get(productId);
    if (!prod) continue;
    const nextStock = clampNum(Math.max(0, prod.stockQty - deducted), 0, 10000000);
    batch.update(doc(db, 'users', uid, 'products', productId), {
      stockQty: nextStock,
      updatedAt: serverTimestamp(),
    });
  }

  const paid =
    header.paidAmount !== undefined
      ? clampNum(header.paidAmount, 0, grandTotal)
      : status === 'Paid'
      ? grandTotal
      : 0;
  const dueAdded = status === 'Voided' ? 0 : Math.max(0, Math.round((grandTotal - paid) * 100) / 100);

  let customerNextBalance: number | undefined;
  if (opts.linkedCustomer && dueAdded > 0) {
    customerNextBalance = clampNum(opts.linkedCustomer.balanceDue + dueAdded, 0, 100000000);
    batch.update(doc(db, 'users', uid, 'customers', opts.linkedCustomer.id), {
      balanceDue: customerNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  let accountNextBalance: number | undefined;
  const accountNextBalances: Record<string, number> = {};
  if (status !== 'Voided') {
    if (opts.accountDeposits && opts.accountDeposits.length > 0) {
      const grouped = new Map<string, { account: Account; amount: number }>();
      for (const dep of opts.accountDeposits) {
        if (!dep.account || dep.amount <= 0) continue;
        const existing = grouped.get(dep.account.id);
        if (existing) existing.amount += dep.amount;
        else grouped.set(dep.account.id, { account: dep.account, amount: dep.amount });
      }
      for (const [accId, entry] of grouped.entries()) {
        const nextBal = clampNum(entry.account.balance + entry.amount, -100000000, 1000000000);
        accountNextBalances[accId] = nextBal;
        batch.update(doc(db, 'users', uid, 'accounts', accId), {
          balance: nextBal,
          updatedAt: serverTimestamp(),
        });
      }
      if (opts.linkedAccount && accountNextBalances[opts.linkedAccount.id] !== undefined) {
        accountNextBalance = accountNextBalances[opts.linkedAccount.id];
      }
    } else if (opts.linkedAccount && paid > 0) {
      accountNextBalance = clampNum(opts.linkedAccount.balance + paid, -100000000, 1000000000);
      accountNextBalances[opts.linkedAccount.id] = accountNextBalance;
      batch.update(doc(db, 'users', uid, 'accounts', opts.linkedAccount.id), {
        balance: accountNextBalance,
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    return { sales: createdSales, stockDeltas, customerNextBalance, accountNextBalance, accountNextBalances };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/sales`);
  }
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
  const id = makeSafeId('pay');
  const path = `users/${uid}/payments/${id}`;
  const type: PaymentDirection = input.type === 'out' ? 'out' : 'in';
  const partyType: PartyType = input.partyType === 'supplier' ? 'supplier' : 'customer';
  const amount = clampNum(Math.max(0.01, input.amount), 0.01, 100000000);
  const paymentMethod: ExpensePaymentMethod = EXPENSE_PAYMENT_METHODS.includes(input.paymentMethod)
    ? input.paymentMethod
    : 'Cash';

  const clean: PaymentInput = {
    refNo: clampStr(input.refNo, LIMITS.refNo, `${type === 'in' ? 'PIN' : 'POUT'}-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    type,
    partyType,
    partyId: clampStr(input.partyId, 128, ''),
    partyName: clampStr(input.partyName, LIMITS.customerName, 'Party'),
    amount,
    paymentMethod,
    accountName: clampStr(input.accountName, 80, ''),
    notes: clampStr(input.notes, 240, ''),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'payments', id), {
    ownerId: uid,
    ...clean,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let partyNextBalance: number | undefined;
  if (clean.partyId && opts?.partyCurrentBalance !== undefined) {
    partyNextBalance = clampNum(Math.max(0, opts.partyCurrentBalance - amount), 0, 100000000);
    if (partyType === 'customer') {
      batch.update(doc(db, 'users', uid, 'customers', clean.partyId), {
        balanceDue: partyNextBalance,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'users', uid, 'suppliers', clean.partyId), {
        balanceOwed: partyNextBalance,
        updatedAt: serverTimestamp(),
      });
    }
  }

  let accountNextBalance: number | undefined;
  if (opts?.linkedAccount) {
    const delta = type === 'in' ? amount : -amount;
    accountNextBalance = clampNum(opts.linkedAccount.balance + delta, -100000000, 1000000000);
    batch.update(doc(db, 'users', uid, 'accounts', opts.linkedAccount.id), {
      balance: accountNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { payment: { id, ownerId: uid, ...clean }, partyNextBalance, accountNextBalance };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePayment(uid: string, paymentId: string): Promise<void> {
  const path = `users/${uid}/payments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'payments', paymentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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
  const id = makeSafeId('est');
  const path = `users/${uid}/estimates/${id}`;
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

  try {
    await setDoc(doc(db, 'users', uid, 'estimates', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateEstimateStatus(
  uid: string,
  estimateId: string,
  patch: { status: EstimateStatus; validUntil?: string; notes?: string }
): Promise<void> {
  const path = `users/${uid}/estimates/${estimateId}`;
  const sanitized: Record<string, unknown> = {
    status: ESTIMATE_STATUSES.includes(patch.status) ? patch.status : 'Open',
    updatedAt: serverTimestamp(),
  };
  if (patch.validUntil !== undefined) sanitized.validUntil = safeDate(patch.validUntil);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, 240, '');
  try {
    await updateDoc(doc(db, 'users', uid, 'estimates', estimateId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteEstimate(uid: string, estimateId: string): Promise<void> {
  const path = `users/${uid}/estimates/${estimateId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'estimates', estimateId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Cash / Bank / Digital Wallet Accounts ----
export type AccountInput = Omit<Account, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createAccount(uid: string, input: AccountInput): Promise<Account> {
  const id = makeSafeId('acc');
  const path = `users/${uid}/accounts/${id}`;
  const clean: AccountInput = {
    name: clampStr(input.name, 80, 'Cash in Hand'),
    type: ACCOUNT_TYPES.includes(input.type) ? input.type : 'Cash',
    accountNo: clampStr(input.accountNo, 60, ''),
    balance: clampNum(input.balance, -100000000, 1000000000),
    notes: clampStr(input.notes, 200, ''),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'accounts', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAccount(
  uid: string,
  accountId: string,
  patch: Partial<AccountInput>
): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, 80, 'Account');
  if (patch.type !== undefined) sanitized.type = ACCOUNT_TYPES.includes(patch.type as AccountType) ? patch.type : 'Cash';
  if (patch.accountNo !== undefined) sanitized.accountNo = clampStr(patch.accountNo, 60, '');
  if (patch.balance !== undefined) sanitized.balance = clampNum(patch.balance, -100000000, 1000000000);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, 200, '');
  try {
    await updateDoc(doc(db, 'users', uid, 'accounts', accountId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAccount(uid: string, accountId: string): Promise<void> {
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'accounts', accountId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function transferBetweenAccounts(
  uid: string,
  fromAccount: Account,
  toAccount: Account,
  amount: number
): Promise<{ fromBalance: number; toBalance: number }> {
  const safeAmt = clampNum(Math.max(0.01, amount), 0.01, 100000000);
  const fromBalance = clampNum(fromAccount.balance - safeAmt, -100000000, 1000000000);
  const toBalance = clampNum(toAccount.balance + safeAmt, -100000000, 1000000000);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid, 'accounts', fromAccount.id), {
    balance: fromBalance,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid, 'accounts', toAccount.id), {
    balance: toBalance,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    return { fromBalance, toBalance };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/accounts`);
  }
}

// ---- Staff Members ----
export type StaffInput = Omit<StaffMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createStaffMember(uid: string, input: StaffInput): Promise<StaffMember> {
  const id = makeSafeId('stf');
  const path = `users/${uid}/staff/${id}`;
  const clean: StaffInput = {
    name: clampStr(input.name, 80, 'Staff Member'),
    phone: clampStr(input.phone, LIMITS.phone, ''),
    email: clampStr(input.email, LIMITS.email, ''),
    role: STAFF_ROLES.includes(input.role) ? input.role : 'Cashier',
    active: Boolean(input.active),
    notes: clampStr(input.notes, 200, ''),
  };
  if (input.monthlySalary !== undefined && Number.isFinite(Number(input.monthlySalary))) {
    clean.monthlySalary = clampNum(Number(input.monthlySalary), 0, 10000000);
  }
  try {
    await setDoc(doc(db, 'users', uid, 'staff', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStaffMember(
  uid: string,
  staffId: string,
  patch: Partial<StaffInput>
): Promise<void> {
  const path = `users/${uid}/staff/${staffId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, 80, 'Staff Member');
  if (patch.phone !== undefined) sanitized.phone = clampStr(patch.phone, LIMITS.phone, '');
  if (patch.email !== undefined) sanitized.email = clampStr(patch.email, LIMITS.email, '');
  if (patch.role !== undefined) sanitized.role = STAFF_ROLES.includes(patch.role as StaffRole) ? patch.role : 'Cashier';
  if (patch.active !== undefined) sanitized.active = Boolean(patch.active);
  if (patch.monthlySalary !== undefined && Number.isFinite(Number(patch.monthlySalary))) {
    sanitized.monthlySalary = clampNum(Number(patch.monthlySalary), 0, 10000000);
  }
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, 200, '');
  try {
    await updateDoc(doc(db, 'users', uid, 'staff', staffId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStaffMember(uid: string, staffId: string): Promise<void> {
  const path = `users/${uid}/staff/${staffId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'staff', staffId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Sales Returns / Credit Notes (atomic stock return + balance/account adjustment) ----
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
    productsById: Map<string, Product>;
    linkedCustomer?: Customer;
    linkedAccount?: Account;
  }
): Promise<{
  salesReturn: SalesReturn;
  stockRestored: Record<string, number>;
  customerNextBalance?: number;
  accountNextBalance?: number;
}> {
  const id = makeSafeId('ret');
  const path = `users/${uid}/salesReturns/${id}`;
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

  const refundMethod: RefundMethod = REFUND_METHODS.includes(input.refundMethod)
    ? input.refundMethod
    : 'Adjust Udhaaro';
  const subtotal = clampNum(Math.max(0, input.subtotal), 0, 100000000);
  const taxAmount = clampNum(Math.max(0, input.taxAmount), 0, 100000000);
  const totalRefund = clampNum(Math.max(0.01, input.totalRefund), 0.01, 100000000);

  const clean: SalesReturnInput = {
    creditNoteNo: clampStr(input.creditNoteNo, LIMITS.invoiceNo, `CN-${Date.now().toString().slice(-4)}`),
    invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, 'INV'),
    date: safeDate(input.date),
    customerId: clampStr(input.customerId, 128, ''),
    customerName: clampStr(input.customerName, LIMITS.customerName, 'Walk-in Customer'),
    items: cleanItems,
    subtotal,
    taxAmount,
    totalRefund,
    refundMethod,
    accountName: clampStr(input.accountName, 80, ''),
    reason: clampStr(input.reason, 240, ''),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'salesReturns', id), {
    ownerId: uid,
    ...clean,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const stockRestored: Record<string, number> = {};
  for (const item of cleanItems) {
    if (!item.productId) continue;
    stockRestored[item.productId] = (stockRestored[item.productId] ?? 0) + item.qty;
  }
  for (const [productId, addQty] of Object.entries(stockRestored)) {
    const prod = opts.productsById.get(productId);
    if (!prod) continue;
    batch.update(doc(db, 'users', uid, 'products', productId), {
      stockQty: clampNum(prod.stockQty + addQty, 0, 10000000),
      updatedAt: serverTimestamp(),
    });
  }

  let customerNextBalance: number | undefined;
  if (refundMethod === 'Adjust Udhaaro' && opts.linkedCustomer) {
    customerNextBalance = clampNum(Math.max(0, opts.linkedCustomer.balanceDue - totalRefund), 0, 100000000);
    batch.update(doc(db, 'users', uid, 'customers', opts.linkedCustomer.id), {
      balanceDue: customerNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  let accountNextBalance: number | undefined;
  if (refundMethod !== 'Adjust Udhaaro' && opts.linkedAccount) {
    accountNextBalance = clampNum(opts.linkedAccount.balance - totalRefund, -100000000, 1000000000);
    batch.update(doc(db, 'users', uid, 'accounts', opts.linkedAccount.id), {
      balance: accountNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      salesReturn: { id, ownerId: uid, ...clean },
      stockRestored,
      customerNextBalance,
      accountNextBalance,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteSalesReturn(uid: string, returnId: string): Promise<void> {
  const path = `users/${uid}/salesReturns/${returnId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'salesReturns', returnId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Purchase Returns / Debit Notes (atomic stock deduction + supplier payable / account refund) ----
export interface PurchaseReturnInput {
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
}

export async function createPurchaseReturn(
  uid: string,
  input: PurchaseReturnInput,
  opts: {
    productsById: Map<string, Product>;
    linkedSupplier?: Supplier;
    linkedAccount?: Account;
  }
): Promise<{
  purchaseReturn: PurchaseReturn;
  stockDeducted: Record<string, number>;
  supplierNextBalance?: number;
  accountNextBalance?: number;
}> {
  const id = makeSafeId('dn');
  const path = `users/${uid}/purchaseReturns/${id}`;
  const cleanItems: PurchaseReturnItem[] = input.items
    .filter((it) => it.qty > 0)
    .slice(0, 40)
    .map((it) => ({
      productId: clampStr(it.productId, 128, ''),
      sku: clampStr(it.sku, LIMITS.sku, 'MANUAL'),
      productName: clampStr(it.productName, LIMITS.productName, 'Returned Item'),
      qty: clampNum(it.qty, 0.01, 1000000),
      unitCost: clampNum(it.unitCost, 0, 10000000),
      refundSubtotal: clampNum(Math.max(0, it.refundSubtotal), 0, 100000000),
    }));

  const refundMethod: PurchaseReturnRefundMethod = PURCHASE_RETURN_REFUND_METHODS.includes(input.refundMethod)
    ? input.refundMethod
    : 'Adjust Payable';
  const subtotal = clampNum(Math.max(0, input.subtotal), 0, 100000000);
  const taxAmount = clampNum(Math.max(0, input.taxAmount), 0, 100000000);
  const totalRefund = clampNum(Math.max(0.01, input.totalRefund), 0.01, 100000000);

  const clean: PurchaseReturnInput = {
    debitNoteNo: clampStr(input.debitNoteNo, LIMITS.invoiceNo, `DN-${Date.now().toString().slice(-4)}`),
    poNo: clampStr(input.poNo, LIMITS.poNo, ''),
    date: safeDate(input.date),
    supplierId: clampStr(input.supplierId, 128, ''),
    supplierName: clampStr(input.supplierName, LIMITS.supplierName, 'Supplier'),
    items: cleanItems,
    subtotal,
    taxAmount,
    totalRefund,
    refundMethod,
    accountName: clampStr(input.accountName, 80, ''),
    reason: clampStr(input.reason, 240, ''),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'purchaseReturns', id), {
    ownerId: uid,
    ...clean,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const stockDeducted: Record<string, number> = {};
  for (const item of cleanItems) {
    if (!item.productId) continue;
    stockDeducted[item.productId] = (stockDeducted[item.productId] ?? 0) + item.qty;
  }
  for (const [productId, subQty] of Object.entries(stockDeducted)) {
    const prod = opts.productsById.get(productId);
    if (!prod) continue;
    batch.update(doc(db, 'users', uid, 'products', productId), {
      stockQty: clampNum(Math.max(0, prod.stockQty - subQty), 0, 10000000),
      updatedAt: serverTimestamp(),
    });
  }

  let supplierNextBalance: number | undefined;
  if (refundMethod === 'Adjust Payable' && opts.linkedSupplier) {
    supplierNextBalance = clampNum(Math.max(0, opts.linkedSupplier.balanceOwed - totalRefund), 0, 100000000);
    batch.update(doc(db, 'users', uid, 'suppliers', opts.linkedSupplier.id), {
      balanceOwed: supplierNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  let accountNextBalance: number | undefined;
  if (refundMethod !== 'Adjust Payable' && opts.linkedAccount) {
    accountNextBalance = clampNum(opts.linkedAccount.balance + totalRefund, -100000000, 1000000000);
    batch.update(doc(db, 'users', uid, 'accounts', opts.linkedAccount.id), {
      balance: accountNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      purchaseReturn: { id, ownerId: uid, ...clean },
      stockDeducted,
      supplierNextBalance,
      accountNextBalance,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePurchaseReturn(uid: string, returnId: string): Promise<void> {
  const path = `users/${uid}/purchaseReturns/${returnId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'purchaseReturns', returnId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- PDC Cheque Tracker ----
export interface ChequeInput {
  chequeNo: string;
  direction: ChequeDirection;
  bankName: string;
  issueDate: string;
  chequeDate: string;
  partyType: PartyType;
  partyId: string;
  partyName: string;
  amount: number;
  status?: ChequeStatus;
  accountId: string;
  accountName: string;
  refNo: string;
  notes: string;
}

export async function createCheque(uid: string, input: ChequeInput): Promise<Cheque> {
  const id = makeSafeId('chq');
  const path = `users/${uid}/cheques/${id}`;
  const direction: ChequeDirection = CHEQUE_DIRECTIONS.includes(input.direction) ? input.direction : 'Received';
  const partyType: PartyType = direction === 'Received' ? 'customer' : 'supplier';
  const status: ChequeStatus =
    input.status && CHEQUE_STATUSES.includes(input.status) ? input.status : 'Pending';
  const clean = {
    chequeNo: clampStr(input.chequeNo, 40, `CHQ-${Date.now().toString().slice(-4)}`),
    direction,
    bankName: clampStr(input.bankName, 100, 'Bank'),
    issueDate: safeDate(input.issueDate),
    chequeDate: safeDate(input.chequeDate),
    partyType,
    partyId: clampStr(input.partyId, 128, ''),
    partyName: clampStr(input.partyName, 100, 'Party'),
    amount: clampNum(Math.max(0.01, input.amount), 0.01, 100000000),
    status,
    accountId: clampStr(input.accountId, 128, ''),
    accountName: clampStr(input.accountName, 80, ''),
    refNo: clampStr(input.refNo, 40, ''),
    clearedDate: '',
    notes: clampStr(input.notes, 240, ''),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'cheques', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateChequeStatus(
  uid: string,
  cheque: Cheque,
  nextStatus: ChequeStatus,
  opts: {
    clearedDate?: string;
    notes?: string;
    linkedAccount?: Account;
    linkedCustomer?: Customer;
    linkedSupplier?: Supplier;
    postBalances?: boolean;
  } = {}
): Promise<{
  accountNextBalance?: number;
  customerNextBalance?: number;
  supplierNextBalance?: number;
  clearedDate: string;
}> {
  const path = `users/${uid}/cheques/${cheque.id}`;
  const batch = writeBatch(db);
  const clearedDate =
    nextStatus === 'Cleared' ? safeDate(opts.clearedDate || todayIso()) : cheque.clearedDate || '';
  const patch: Record<string, unknown> = {
    status: nextStatus,
    clearedDate,
    notes: clampStr(opts.notes ?? cheque.notes, 240, ''),
    updatedAt: serverTimestamp(),
  };
  if (opts.linkedAccount) {
    patch.accountId = opts.linkedAccount.id;
    patch.accountName = clampStr(opts.linkedAccount.name, 80, '');
  }
  batch.update(doc(db, 'users', uid, 'cheques', cheque.id), patch);

  let accountNextBalance: number | undefined;
  let customerNextBalance: number | undefined;
  let supplierNextBalance: number | undefined;

  if (nextStatus === 'Cleared' && opts.postBalances) {
    if (cheque.direction === 'Received') {
      if (opts.linkedAccount) {
        accountNextBalance = clampNum(opts.linkedAccount.balance + cheque.amount, -100000000, 1000000000);
        batch.update(doc(db, 'users', uid, 'accounts', opts.linkedAccount.id), {
          balance: accountNextBalance,
          updatedAt: serverTimestamp(),
        });
      }
      if (opts.linkedCustomer) {
        customerNextBalance = clampNum(Math.max(0, opts.linkedCustomer.balanceDue - cheque.amount), 0, 100000000);
        batch.update(doc(db, 'users', uid, 'customers', opts.linkedCustomer.id), {
          balanceDue: customerNextBalance,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      if (opts.linkedAccount) {
        accountNextBalance = clampNum(opts.linkedAccount.balance - cheque.amount, -100000000, 1000000000);
        batch.update(doc(db, 'users', uid, 'accounts', opts.linkedAccount.id), {
          balance: accountNextBalance,
          updatedAt: serverTimestamp(),
        });
      }
      if (opts.linkedSupplier) {
        supplierNextBalance = clampNum(Math.max(0, opts.linkedSupplier.balanceOwed - cheque.amount), 0, 100000000);
        batch.update(doc(db, 'users', uid, 'suppliers', opts.linkedSupplier.id), {
          balanceOwed: supplierNextBalance,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
    return { accountNextBalance, customerNextBalance, supplierNextBalance, clearedDate };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCheque(uid: string, chequeId: string): Promise<void> {
  const path = `users/${uid}/cheques/${chequeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'cheques', chequeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Customer Advance & Security Deposits ----
export interface CustomerDepositInput {
  refNo: string;
  date: string;
  customerId: string;
  customerName: string;
  kind: DepositKind;
  amount: number;
  paymentMethod: ExpensePaymentMethod;
  accountId: string;
  accountName: string;
  notes: string;
}

export async function createCustomerDeposit(
  uid: string,
  input: CustomerDepositInput,
  linkedAccount?: Account
): Promise<{ deposit: CustomerDeposit; accountNextBalance?: number }> {
  const id = makeSafeId('dep');
  const path = `users/${uid}/deposits/${id}`;
  const kind: DepositKind = DEPOSIT_KINDS.includes(input.kind) ? input.kind : 'Advance';
  const paymentMethod: ExpensePaymentMethod = EXPENSE_PAYMENT_METHODS.includes(input.paymentMethod)
    ? input.paymentMethod
    : 'Cash';
  const amount = clampNum(Math.max(0.01, input.amount), 0.01, 100000000);
  const clean = {
    refNo: clampStr(input.refNo, 40, `DEP-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    customerId: clampStr(input.customerId, 128, ''),
    customerName: clampStr(input.customerName, 100, 'Customer'),
    kind,
    amount,
    appliedAmount: 0,
    paymentMethod,
    accountId: clampStr(input.accountId, 128, ''),
    accountName: clampStr(input.accountName, 80, ''),
    status: 'Open' as DepositStatus,
    notes: clampStr(input.notes, 240, ''),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'deposits', id), {
    ownerId: uid,
    ...clean,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let accountNextBalance: number | undefined;
  if (linkedAccount) {
    accountNextBalance = clampNum(linkedAccount.balance + amount, -100000000, 1000000000);
    batch.update(doc(db, 'users', uid, 'accounts', linkedAccount.id), {
      balance: accountNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { deposit: { id, ownerId: uid, ...clean }, accountNextBalance };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function applyCustomerDeposit(
  uid: string,
  deposit: CustomerDeposit,
  applyAmount: number,
  linkedCustomer?: Customer,
  notes?: string
): Promise<{
  appliedAmount: number;
  status: DepositStatus;
  customerNextBalance?: number;
}> {
  const path = `users/${uid}/deposits/${deposit.id}`;
  const remaining = Math.max(0, deposit.amount - deposit.appliedAmount);
  const safeApply = clampNum(Math.min(remaining, Math.max(0.01, applyAmount)), 0.01, Math.max(0.01, remaining));
  const nextApplied = clampNum(Math.min(deposit.amount, deposit.appliedAmount + safeApply), 0, deposit.amount);
  const nextStatus: DepositStatus = nextApplied + 0.01 >= deposit.amount ? 'Applied' : 'Partially Applied';

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid, 'deposits', deposit.id), {
    appliedAmount: nextApplied,
    status: nextStatus,
    notes: clampStr(notes ?? deposit.notes, 240, ''),
    updatedAt: serverTimestamp(),
  });

  let customerNextBalance: number | undefined;
  if (linkedCustomer) {
    customerNextBalance = clampNum(Math.max(0, linkedCustomer.balanceDue - safeApply), 0, 100000000);
    batch.update(doc(db, 'users', uid, 'customers', linkedCustomer.id), {
      balanceDue: customerNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { appliedAmount: nextApplied, status: nextStatus, customerNextBalance };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function refundCustomerDeposit(
  uid: string,
  deposit: CustomerDeposit,
  linkedAccount?: Account,
  notes?: string
): Promise<{ accountNextBalance?: number }> {
  const path = `users/${uid}/deposits/${deposit.id}`;
  const remaining = Math.max(0, deposit.amount - deposit.appliedAmount);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid, 'deposits', deposit.id), {
    status: 'Refunded',
    notes: clampStr(notes ?? deposit.notes, 240, ''),
    updatedAt: serverTimestamp(),
  });

  let accountNextBalance: number | undefined;
  if (linkedAccount && remaining > 0) {
    accountNextBalance = clampNum(linkedAccount.balance - remaining, -100000000, 1000000000);
    batch.update(doc(db, 'users', uid, 'accounts', linkedAccount.id), {
      balance: accountNextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { accountNextBalance };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCustomerDeposit(uid: string, depositId: string): Promise<void> {
  const path = `users/${uid}/deposits/${depositId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'deposits', depositId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Delivery Challans CRUD ----
export interface ChallanInput {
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
}

export async function createChallan(uid: string, input: ChallanInput): Promise<DeliveryChallan> {
  const id = makeSafeId('chl');
  const path = `users/${uid}/challans/${id}`;
  const cleanItems: ChallanItem[] = input.items.slice(0, 40).map((it) => ({
    productId: clampStr(it.productId, 128, ''),
    sku: clampStr(it.sku, 40, ''),
    productName: clampStr(it.productName, LIMITS.productName, 'Item'),
    qty: clampNum(Math.max(0.01, it.qty), 0.01, 1000000),
    unit: clampStr(it.unit, LIMITS.unit, 'pcs'),
    unitPrice: clampNum(it.unitPrice, 0, 10000000),
    unitCost: clampNum(it.unitCost, 0, 10000000),
    discount: clampNum(it.discount, 0, 10000000),
  }));
  const status: ChallanStatus = CHALLAN_STATUSES.includes(input.status) ? input.status : 'Draft';
  const clean: ChallanInput = {
    challanNo: clampStr(input.challanNo, 40, `CH-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    customerId: clampStr(input.customerId, 128, ''),
    customerName: clampStr(input.customerName, 100, 'Customer'),
    deliveryAddress: clampStr(input.deliveryAddress, 200, ''),
    items: cleanItems,
    discount: clampNum(input.discount, 0, 100000000),
    taxAmount: clampNum(input.taxAmount, 0, 100000000),
    totalAmount: clampNum(input.totalAmount, 0, 100000000),
    status,
    invoicedNo: clampStr(input.invoicedNo, 40, ''),
    notes: clampStr(input.notes, 240, ''),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'challans', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateChallanStatus(
  uid: string,
  challanId: string,
  patch: { status: ChallanStatus; invoicedNo?: string; deliveryAddress?: string; notes?: string }
): Promise<void> {
  const path = `users/${uid}/challans/${challanId}`;
  const clean: Record<string, unknown> = {
    status: CHALLAN_STATUSES.includes(patch.status) ? patch.status : 'Draft',
    updatedAt: serverTimestamp(),
  };
  if (patch.invoicedNo !== undefined) clean.invoicedNo = clampStr(patch.invoicedNo, 40, '');
  if (patch.deliveryAddress !== undefined) clean.deliveryAddress = clampStr(patch.deliveryAddress, 200, '');
  if (patch.notes !== undefined) clean.notes = clampStr(patch.notes, 240, '');
  try {
    await updateDoc(doc(db, 'users', uid, 'challans', challanId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteChallan(uid: string, challanId: string): Promise<void> {
  const path = `users/${uid}/challans/${challanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'challans', challanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Recurring Invoice Templates CRUD ----
export interface RecurringInvoiceInput {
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
}

export async function createRecurringInvoice(
  uid: string,
  input: RecurringInvoiceInput
): Promise<RecurringInvoice> {
  const id = makeSafeId('rec');
  const path = `users/${uid}/recurring/${id}`;
  const cleanItems: RecurringItem[] = input.items.slice(0, 40).map((it) => ({
    productId: clampStr(it.productId, 128, ''),
    sku: clampStr(it.sku, 40, ''),
    productName: clampStr(it.productName, LIMITS.productName, 'Item'),
    qty: clampNum(Math.max(0.01, it.qty), 0.01, 1000000),
    unitPrice: clampNum(it.unitPrice, 0, 10000000),
    unitCost: clampNum(it.unitCost, 0, 10000000),
    discount: clampNum(it.discount, 0, 10000000),
  }));
  const dayMode: RecurringDayMode = RECURRING_DAY_MODES.includes(input.dayMode) ? input.dayMode : 'number';
  const clean: RecurringInvoiceInput = {
    templateName: clampStr(input.templateName, 100, 'Monthly Bill'),
    customerId: clampStr(input.customerId, 128, ''),
    customerName: clampStr(input.customerName, 100, 'Customer'),
    items: cleanItems,
    discount: clampNum(input.discount, 0, 100000000),
    taxRate: clampNum(input.taxRate, 0, 50),
    taxAmount: clampNum(input.taxAmount, 0, 100000000),
    totalAmount: clampNum(input.totalAmount, 0, 100000000),
    dayMode,
    dayOfMonth: Math.round(clampNum(input.dayOfMonth, 1, 32)),
    nextRunDate: safeDate(input.nextRunDate),
    lastRunDate: input.lastRunDate && LIMITS.datePattern.test(input.lastRunDate.trim()) ? input.lastRunDate.trim() : '',
    active: Boolean(input.active),
    notes: clampStr(input.notes, 240, ''),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'recurring', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRecurringInvoice(
  uid: string,
  recurringId: string,
  patch: Partial<Pick<RecurringInvoiceInput, 'templateName' | 'dayMode' | 'dayOfMonth' | 'nextRunDate' | 'lastRunDate' | 'active' | 'notes'>>
): Promise<void> {
  const path = `users/${uid}/recurring/${recurringId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.templateName !== undefined) clean.templateName = clampStr(patch.templateName, 100, 'Monthly Bill');
  if (patch.dayMode !== undefined) clean.dayMode = RECURRING_DAY_MODES.includes(patch.dayMode) ? patch.dayMode : 'number';
  if (patch.dayOfMonth !== undefined) clean.dayOfMonth = Math.round(clampNum(patch.dayOfMonth, 1, 32));
  if (patch.nextRunDate !== undefined) clean.nextRunDate = safeDate(patch.nextRunDate);
  if (patch.lastRunDate !== undefined) {
    const trimmed = patch.lastRunDate.trim();
    clean.lastRunDate = trimmed === '' ? '' : LIMITS.datePattern.test(trimmed) ? trimmed : '';
  }
  if (patch.active !== undefined) clean.active = Boolean(patch.active);
  if (patch.notes !== undefined) clean.notes = clampStr(patch.notes, 240, '');
  try {
    await updateDoc(doc(db, 'users', uid, 'recurring', recurringId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringInvoice(uid: string, recurringId: string): Promise<void> {
  const path = `users/${uid}/recurring/${recurringId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'recurring', recurringId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Stock Adjustment Logs (Atomic Stock Sync) ----
export interface StockAdjustmentInput {
  refNo: string;
  date: string;
  product: Product;
  direction: StockAdjustmentDirection;
  reason: StockAdjustmentReason;
  qty: number;
  notes: string;
}

export async function createStockAdjustment(
  uid: string,
  input: StockAdjustmentInput
): Promise<{ adjustment: StockAdjustment; nextStock: number }> {
  const id = makeSafeId('adj');
  const path = `users/${uid}/stockAdjustments/${id}`;
  const direction: StockAdjustmentDirection = input.direction === 'in' ? 'in' : 'out';
  const reason: StockAdjustmentReason = STOCK_ADJUSTMENT_REASONS.includes(input.reason)
    ? input.reason
    : 'Count Correction';
  const qty = clampNum(Math.max(0.01, input.qty), 0.01, 1000000);
  const prevStock = clampNum(input.product.stockQty, 0, 10000000);
  const rawNext = direction === 'in' ? prevStock + qty : Math.max(0, prevStock - qty);
  const newStock = clampNum(Math.round(rawNext * 100) / 100, 0, 10000000);

  const clean = {
    refNo: clampStr(input.refNo, 40, `ADJ-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    productId: clampStr(input.product.id, 128, ''),
    sku: clampStr(input.product.sku, 40, ''),
    productName: clampStr(input.product.name, LIMITS.productName, 'Product'),
    direction,
    reason,
    qty,
    unit: clampStr(input.product.unit, LIMITS.unit, 'pcs'),
    prevStock,
    newStock,
    notes: clampStr(input.notes, 240, ''),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'stockAdjustments', id), {
    ownerId: uid,
    ...clean,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid, 'products', input.product.id), {
    stockQty: newStock,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { adjustment: { id, ownerId: uid, ...clean }, nextStock: newStock };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteStockAdjustment(uid: string, adjustmentId: string): Promise<void> {
  const path = `users/${uid}/stockAdjustments/${adjustmentId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'stockAdjustments', adjustmentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Double-Entry Journal Vouchers ----
export type JournalEntryInput = {
  voucherNo: string;
  date: string;
  narration: string;
  lines: JournalLine[];
};

export async function createJournalEntry(uid: string, input: JournalEntryInput): Promise<JournalEntry> {
  const id = makeSafeId('jv');
  const path = `users/${uid}/journals/${id}`;
  const cleanLines: JournalLine[] = input.lines
    .slice(0, 20)
    .map((ln) => ({
      accountName: clampStr(ln.accountName, 80, 'General Account'),
      accountType: JOURNAL_ACCOUNT_TYPES.includes(ln.accountType) ? ln.accountType : 'Expense',
      debit: clampNum(ln.debit, 0, 100000000),
      credit: clampNum(ln.credit, 0, 100000000),
      partyName: clampStr(ln.partyName, 100, ''),
    }))
    .filter((ln) => ln.debit > 0 || ln.credit > 0);

  if (cleanLines.length < 2) {
    throw new Error('A journal voucher needs at least 2 lines with amounts.');
  }
  const totalDebit = clampNum(cleanLines.reduce((acc, l) => acc + l.debit, 0), 0.01, 100000000);
  const totalCredit = clampNum(cleanLines.reduce((acc, l) => acc + l.credit, 0), 0.01, 100000000);
  if (Math.abs(totalDebit - totalCredit) > 0.009) {
    throw new Error('Total Debit must equal Total Credit.');
  }

  const clean = {
    voucherNo: clampStr(input.voucherNo, 40, `JV-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    narration: clampStr(input.narration, 240, 'Journal adjustment'),
    lines: cleanLines,
    totalDebit,
    totalCredit: totalDebit,
  };

  try {
    await setDoc(doc(db, 'users', uid, 'journals', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteJournalEntry(uid: string, journalId: string): Promise<void> {
  const path = `users/${uid}/journals/${journalId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'journals', journalId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Staff Salary Advances ----
export type StaffAdvanceInput = Omit<StaffAdvance, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createStaffAdvance(uid: string, input: StaffAdvanceInput): Promise<StaffAdvance> {
  const id = makeSafeId('adv');
  const path = `users/${uid}/staffAdvances/${id}`;
  const clean: StaffAdvanceInput = {
    refNo: clampStr(input.refNo, 40, `ADV-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    staffId: clampStr(input.staffId, 128, ''),
    staffName: clampStr(input.staffName, 80, 'Staff'),
    amount: clampNum(Math.max(1, input.amount), 0.01, 10000000),
    paymentMethod: EXPENSE_PAYMENT_METHODS.includes(input.paymentMethod) ? input.paymentMethod : 'Cash',
    accountName: clampStr(input.accountName, 80, ''),
    status: STAFF_ADVANCE_STATUSES.includes(input.status) ? input.status : 'Pending',
    recoveredInRunId: clampStr(input.recoveredInRunId, 128, ''),
    notes: clampStr(input.notes, 240, ''),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'staffAdvances', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStaffAdvanceStatus(
  uid: string,
  advanceId: string,
  status: StaffAdvanceStatus,
  recoveredInRunId = ''
): Promise<void> {
  const path = `users/${uid}/staffAdvances/${advanceId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'staffAdvances', advanceId), {
      status: STAFF_ADVANCE_STATUSES.includes(status) ? status : 'Pending',
      recoveredInRunId: clampStr(recoveredInRunId, 128, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStaffAdvance(uid: string, advanceId: string): Promise<void> {
  const path = `users/${uid}/staffAdvances/${advanceId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'staffAdvances', advanceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Monthly Payroll Runs ----
export type PayrollRunInput = Omit<PayrollRun, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createPayrollRun(
  uid: string,
  input: PayrollRunInput,
  advanceIdsToRecover: string[] = []
): Promise<PayrollRun> {
  const id = makeSafeId('payrun');
  const path = `users/${uid}/payrollRuns/${id}`;
  const cleanItems: PayrollItem[] = input.items.slice(0, 50).map((it) => {
    const grossSalary = clampNum(it.grossSalary, 0, 10000000);
    const advanceDeduction = clampNum(it.advanceDeduction, 0, grossSalary);
    const tdsDeduction = clampNum(it.tdsDeduction, 0, grossSalary);
    const netPayable = clampNum(Math.max(0, grossSalary - advanceDeduction - tdsDeduction), 0, 10000000);
    return {
      staffId: clampStr(it.staffId, 128, ''),
      staffName: clampStr(it.staffName, 80, 'Staff'),
      role: STAFF_ROLES.includes(it.role) ? it.role : 'Cashier',
      grossSalary,
      advanceDeduction,
      tdsDeduction,
      netPayable,
    };
  });
  const totalGross = clampNum(cleanItems.reduce((a, it) => a + it.grossSalary, 0), 0, 100000000);
  const totalAdvances = clampNum(cleanItems.reduce((a, it) => a + it.advanceDeduction, 0), 0, 100000000);
  const totalTds = clampNum(cleanItems.reduce((a, it) => a + it.tdsDeduction, 0), 0, 100000000);
  const totalNet = clampNum(cleanItems.reduce((a, it) => a + it.netPayable, 0), 0, 100000000);
  const status: PayrollStatus = PAYROLL_STATUSES.includes(input.status) ? input.status : 'Draft';
  const paymentMethod: PayrollPaymentMethod = PAYROLL_PAYMENT_METHODS.includes(input.paymentMethod)
    ? input.paymentMethod
    : 'Bank Transfer';

  const clean: PayrollRunInput = {
    runNo: clampStr(input.runNo, 40, `PR-${Date.now().toString().slice(-4)}`),
    periodBs: clampStr(input.periodBs, 40, 'Current Month'),
    date: safeDate(input.date),
    items: cleanItems,
    totalGross,
    totalAdvances,
    totalTds,
    totalNet,
    status,
    paymentMethod,
    accountName: clampStr(input.accountName, 80, ''),
    notes: clampStr(input.notes, 240, ''),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'payrollRuns', id), {
    ownerId: uid,
    ...clean,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  if (status === 'Paid' && advanceIdsToRecover.length > 0) {
    for (const advId of advanceIdsToRecover.slice(0, 40)) {
      batch.update(doc(db, 'users', uid, 'staffAdvances', advId), {
        status: 'Recovered',
        recoveredInRunId: id,
        updatedAt: serverTimestamp(),
      });
    }
  }
  try {
    await batch.commit();
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updatePayrollRunStatus(
  uid: string,
  runId: string,
  status: PayrollStatus,
  paymentMethod?: PayrollPaymentMethod,
  accountName?: string
): Promise<void> {
  const path = `users/${uid}/payrollRuns/${runId}`;
  const clean: Record<string, unknown> = {
    status: PAYROLL_STATUSES.includes(status) ? status : 'Draft',
    updatedAt: serverTimestamp(),
  };
  if (paymentMethod && PAYROLL_PAYMENT_METHODS.includes(paymentMethod)) {
    clean.paymentMethod = paymentMethod;
  }
  if (accountName !== undefined) {
    clean.accountName = clampStr(accountName, 80, '');
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'payrollRuns', runId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePayrollRun(uid: string, runId: string): Promise<void> {
  const path = `users/${uid}/payrollRuns/${runId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'payrollRuns', runId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- TDS Deduction Register ----
export type TdsEntryInput = Omit<TdsEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createTdsEntry(uid: string, input: TdsEntryInput): Promise<TdsEntry> {
  const id = makeSafeId('tds');
  const path = `users/${uid}/tdsEntries/${id}`;
  const category: TdsCategory = TDS_CATEGORY_NAMES.includes(input.category) ? input.category : 'Other';
  const baseAmount = clampNum(Math.max(0.01, input.baseAmount), 0.01, 100000000);
  const tdsRate = clampNum(input.tdsRate, 0, 50);
  const tdsAmount = clampNum((baseAmount * tdsRate) / 100, 0, 50000000);
  const clean: TdsEntryInput = {
    refNo: clampStr(input.refNo, 40, `TDS-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    periodBs: clampStr(input.periodBs, 40, 'Current Month'),
    payeeName: clampStr(input.payeeName, 100, 'Payee'),
    payeePan: clampStr(input.payeePan, 20, ''),
    category,
    baseAmount,
    tdsRate,
    tdsAmount: Number.isFinite(input.tdsAmount) && input.tdsAmount >= 0 ? clampNum(input.tdsAmount, 0, 50000000) : tdsAmount,
    notes: clampStr(input.notes, 240, ''),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'tdsEntries', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteTdsEntry(uid: string, entryId: string): Promise<void> {
  const path = `users/${uid}/tdsEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tdsEntries', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Tax Deposit / Filing Payment Logs ----
export type TaxPaymentInput = Omit<TaxPayment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createTaxPayment(uid: string, input: TaxPaymentInput): Promise<TaxPayment> {
  const id = makeSafeId('taxp');
  const path = `users/${uid}/taxPayments/${id}`;
  const kind: TaxPaymentKind = TAX_PAYMENT_KINDS.includes(input.kind) ? input.kind : 'VAT';
  const paymentMethod: PayrollPaymentMethod = PAYROLL_PAYMENT_METHODS.includes(input.paymentMethod)
    ? input.paymentMethod
    : 'Bank Transfer';
  const clean: TaxPaymentInput = {
    voucherNo: clampStr(input.voucherNo, 40, `TAX-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    periodBs: clampStr(input.periodBs, 40, 'Current Month'),
    kind,
    amount: clampNum(Math.max(0.01, input.amount), 0.01, 100000000),
    paymentMethod,
    notes: clampStr(input.notes, 240, ''),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'taxPayments', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteTaxPayment(uid: string, paymentId: string): Promise<void> {
  const path = `users/${uid}/taxPayments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'taxPayments', paymentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---- Activity Audit Log (Append-Only) ----
export type AuditLogInput = {
  action: AuditAction;
  entityType: string;
  refNo?: string;
  summary: string;
  actorRole: StaffRole;
  amount?: number;
  date?: string;
};

export async function createAuditLog(uid: string, input: AuditLogInput): Promise<AuditLog> {
  const id = makeSafeId('aud');
  const path = `users/${uid}/auditLogs/${id}`;
  const action: AuditAction = AUDIT_ACTIONS.includes(input.action) ? input.action : 'SETTINGS_UPDATE';
  const actorRole: StaffRole = STAFF_ROLES.includes(input.actorRole) ? input.actorRole : 'Owner';
  const clean = {
    action,
    entityType: clampStr(input.entityType, 40, 'Record'),
    refNo: clampStr(input.refNo, 60, ''),
    summary: clampStr(input.summary, 240, 'Activity recorded'),
    actorRole,
    amount: clampNum(Math.max(0, input.amount ?? 0), 0, 1000000000),
    date: safeDate(input.date || todayIso()),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'auditLogs', id), {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
    });
    return { id, ownerId: uid, ...clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ---- Additional Batch Excel Imports (Customers, Suppliers, Purchases) ----
export async function batchImportCustomers(uid: string, rows: CustomerInput[]): Promise<Customer[]> {
  const created: Customer[] = [];
  for (let i = 0; i < rows.length; i += 400) {
    const chunk = rows.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const input of chunk) {
      const id = makeSafeId('cus');
      const clean: CustomerInput = {
        name: clampStr(input.name, LIMITS.customerName, 'Customer'),
        phone: clampStr(input.phone, LIMITS.phone, ''),
        email: clampStr(input.email, LIMITS.email, ''),
        balanceDue: clampNum(Math.max(0, input.balanceDue), 0, 100000000),
        notes: clampStr(input.notes, LIMITS.notes, ''),
      };
      if (input.creditLimit !== undefined && Number.isFinite(Number(input.creditLimit)) && Number(input.creditLimit) > 0) {
        clean.creditLimit = clampNum(Number(input.creditLimit), 0, 100000000);
      }
      batch.set(doc(db, 'users', uid, 'customers', id), {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ownerId: uid, ...clean });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/customers`);
    }
  }
  return created;
}

export async function batchImportSuppliers(uid: string, rows: SupplierInput[]): Promise<Supplier[]> {
  const created: Supplier[] = [];
  for (let i = 0; i < rows.length; i += 400) {
    const chunk = rows.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const input of chunk) {
      const id = makeSafeId('sup');
      const clean: SupplierInput = {
        name: clampStr(input.name, LIMITS.supplierName, 'Supplier'),
        contactPerson: clampStr(input.contactPerson, LIMITS.customerName, ''),
        phone: clampStr(input.phone, LIMITS.phone, ''),
        email: clampStr(input.email, LIMITS.email, ''),
        leadTimeDays: clampNum(Math.max(0, input.leadTimeDays), 0, 365),
        balanceOwed: clampNum(Math.max(0, input.balanceOwed), 0, 100000000),
        notes: clampStr(input.notes, LIMITS.notes, ''),
      };
      batch.set(doc(db, 'users', uid, 'suppliers', id), {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ownerId: uid, ...clean });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/suppliers`);
    }
  }
  return created;
}

export async function batchImportPurchases(uid: string, rows: PurchaseInput[]): Promise<Purchase[]> {
  const created: Purchase[] = [];
  for (let i = 0; i < rows.length; i += 400) {
    const chunk = rows.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const input of chunk) {
      const id = makeSafeId('pur');
      const qty = clampNum(Math.max(0.01, input.qty), 0.01, 1000000);
      const unitCost = clampNum(Math.max(0, input.unitCost), 0, 10000000);
      const baseTotal = qty * unitCost;
      const vatMode: 'none' | 'inclusive' | 'exclusive' =
        input.vatMode === 'inclusive' || input.vatMode === 'exclusive' ? input.vatMode : 'none';
      const vatRate = vatMode === 'none' ? 0 : clampNum(input.vatRate ?? 13, 0, 50);
      let vatAmount = 0;
      let totalCost = baseTotal;
      if (vatMode === 'inclusive' && vatRate > 0) {
        const taxableBase = baseTotal / (1 + vatRate / 100);
        vatAmount = clampNum(Math.round((baseTotal - taxableBase) * 100) / 100, 0, 100000000);
        totalCost = clampNum(Math.round(baseTotal * 100) / 100, 0, 100000000);
      } else if (vatMode === 'exclusive' && vatRate > 0) {
        vatAmount = clampNum(Math.round(((baseTotal * vatRate) / 100) * 100) / 100, 0, 100000000);
        totalCost = clampNum(Math.round((baseTotal + vatAmount) * 100) / 100, 0, 100000000);
      } else {
        totalCost = clampNum(Math.round(baseTotal * 100) / 100, 0, 100000000);
      }
      const status: PurchaseStatus = PURCHASE_STATUSES.includes(input.status) ? input.status : 'Received';
      const paymentStatus: PaymentStatus = PAYMENT_STATUSES.includes(input.paymentStatus)
        ? input.paymentStatus
        : 'Paid';
      const clean = {
        poNo: clampStr(input.poNo, LIMITS.poNo, `PO-${id.slice(-4).toUpperCase()}`),
        date: safeDate(input.date),
        supplierName: clampStr(input.supplierName, LIMITS.supplierName, 'Supplier'),
        productId: clampStr(input.productId, 128, ''),
        sku: clampStr(input.sku, LIMITS.sku, 'IMPORT'),
        productName: clampStr(input.productName, LIMITS.productName, 'Imported Item'),
        qty,
        unitCost,
        totalCost,
        status,
        paymentStatus,
        vatMode,
        vatRate,
        vatAmount,
      };
      batch.set(doc(db, 'users', uid, 'purchases', id), {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ownerId: uid, ...clean });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/purchases`);
    }
  }
  return created;
}

