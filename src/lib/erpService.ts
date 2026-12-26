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
  const totalCost = clampNum(qty * unitCost, 0, 100000000);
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

