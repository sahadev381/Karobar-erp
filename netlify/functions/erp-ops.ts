import { and, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import {
  accounts,
  billTemplates,
  customers,
  estimates,
  expenses,
  payments,
  products,
  purchases,
  sales,
  salesReturns,
  scratchCells,
  shopProfiles,
  staff,
  suppliers,
} from "../../db/schema.js";
import {
  ACCOUNT_TYPES,
  createDefaultBillTemplate,
  ESTIMATE_STATUSES,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  LIMITS,
  makeSafeId,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PURCHASE_STATUSES,
  REFUND_METHODS,
  SALE_STATUSES,
  STAFF_ROLES,
  todayIso,
  type Account,
  type AccountType,
  type BillPaperSize,
  type BillTemplate,
  type Customer,
  type Estimate,
  type EstimateItem,
  type EstimateStatus,
  type Expense,
  type ExpenseCategory,
  type ExpensePaymentMethod,
  type Payment,
  type PaymentDirection,
  type PaymentMethod,
  type PaymentStatus,
  type PartyType,
  type Product,
  type Purchase,
  type PurchaseStatus,
  type RefundMethod,
  type Sale,
  type SaleStatus,
  type SalesReturn,
  type SalesReturnItem,
  type ScratchCell,
  type ShopProfile,
  type StaffMember,
  type StaffRole,
  type Supplier,
} from "../../src/types/erp";

type AnyRecord = Record<string, unknown>;

function clampStr(val: unknown, max: number, fallback = ""): string {
  const s = String(val ?? fallback).trim();
  return s.slice(0, max);
}

function clampNum(val: unknown, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

function safeSku(val: unknown): string {
  const cleaned = String(val ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-.]/g, "-")
    .slice(0, LIMITS.sku);
  return cleaned || `SKU-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function safeDate(val: unknown): string {
  const trimmed = String(val ?? "").trim();
  return LIMITS.datePattern.test(trimmed) ? trimmed : todayIso();
}

function pickEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(val as T) ? (val as T) : fallback;
}

type ProductRow = typeof products.$inferSelect;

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

// ---- Shop profile ----

export async function ensureShopProfile(uid: string, displayName?: string | null) {
  const existing = await db.select().from(shopProfiles).where(eq(shopProfiles.id, uid)).limit(1);
  if (existing.length > 0) {
    const profile = existing[0];
    if (profile.currency !== "NPR") {
      await db
        .update(shopProfiles)
        .set({ currency: "NPR", updatedAt: new Date() })
        .where(eq(shopProfiles.id, uid));
      return { ...profile, currency: "NPR" };
    }
    return profile;
  }
  const defaultName = displayName ? `${clampStr(displayName, 40)}'s Shop` : "My Retail Shop";
  const [created] = await db
    .insert(shopProfiles)
    .values({
      id: uid,
      ownerId: uid,
      shopName: clampStr(defaultName, LIMITS.shopName, "My Retail Shop"),
      currency: "NPR",
      taxRate: 13,
      sampleSeeded: false,
    })
    .returning();
  return created;
}

export async function updateShopSettings(
  uid: string,
  updates: { shopName: string; currency: string; taxRate: number }
): Promise<void> {
  await db
    .update(shopProfiles)
    .set({
      shopName: clampStr(updates.shopName, LIMITS.shopName, "My Retail Shop"),
      currency: "NPR",
      taxRate: clampNum(updates.taxRate, 0, 50),
      updatedAt: new Date(),
    })
    .where(eq(shopProfiles.id, uid));
}

// ---- Fetch all ----

export async function fetchAllWorkbookData(uid: string) {
  const [productRows, saleRows, purchaseRows, expenseRows, customerRows, supplierRows, scratchRows, paymentRows, estimateRows, accountRows, staffRows, returnRows] =
    await Promise.all([
      db.select().from(products).where(eq(products.ownerId, uid)).limit(400),
      db.select().from(sales).where(eq(sales.ownerId, uid)).limit(400),
      db.select().from(purchases).where(eq(purchases.ownerId, uid)).limit(400),
      db.select().from(expenses).where(eq(expenses.ownerId, uid)).limit(400),
      db.select().from(customers).where(eq(customers.ownerId, uid)).limit(400),
      db.select().from(suppliers).where(eq(suppliers.ownerId, uid)).limit(400),
      db.select().from(scratchCells).where(eq(scratchCells.ownerId, uid)).limit(400),
      db.select().from(payments).where(eq(payments.ownerId, uid)).limit(400),
      db.select().from(estimates).where(eq(estimates.ownerId, uid)).limit(400),
      db.select().from(accounts).where(eq(accounts.ownerId, uid)).limit(400),
      db.select().from(staff).where(eq(staff.ownerId, uid)).limit(400),
      db.select().from(salesReturns).where(eq(salesReturns.ownerId, uid)).limit(400),
    ]);

  return {
    products: productRows.sort((a, b) => a.sku.localeCompare(b.sku)),
    sales: saleRows.sort((a, b) => b.date.localeCompare(a.date) || b.invoiceNo.localeCompare(a.invoiceNo)),
    purchases: purchaseRows.sort((a, b) => b.date.localeCompare(a.date) || b.poNo.localeCompare(a.poNo)),
    expenses: expenseRows.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    customers: customerRows.sort((a, b) => a.name.localeCompare(b.name)),
    suppliers: supplierRows.sort((a, b) => a.name.localeCompare(b.name)),
    scratchCells: scratchRows,
    payments: paymentRows.sort((a, b) => b.date.localeCompare(a.date) || b.refNo.localeCompare(a.refNo)),
    estimates: estimateRows.sort((a, b) => b.date.localeCompare(a.date) || b.estimateNo.localeCompare(a.estimateNo)),
    accounts: accountRows.sort((a, b) => a.name.localeCompare(b.name)),
    staff: staffRows.sort((a, b) => a.name.localeCompare(b.name)),
    salesReturns: returnRows.sort((a, b) => b.date.localeCompare(a.date) || b.creditNoteNo.localeCompare(a.creditNoteNo)),
  };
}

// ---- Products ----

export type ProductInput = Partial<Product> & Pick<Product, "sku" | "name">;

function cleanProductInput(input: AnyRecord, fallbackName: string): Partial<ProductRow> {
  const clean: Partial<ProductRow> = {
    sku: safeSku(input.sku),
    name: clampStr(input.name, LIMITS.productName, fallbackName),
    category: clampStr(input.category, LIMITS.category, "General"),
    supplierName: clampStr(input.supplierName, LIMITS.supplierName, ""),
    unit: clampStr(input.unit, LIMITS.unit, "pcs"),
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
  if (input.barcode !== undefined) {
    clean.barcode = clampStr(input.barcode, 60, "");
  }
  if (typeof input.imageDataUrl === "string" && input.imageDataUrl.length > 0 && input.imageDataUrl.length <= 40000 && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(input.imageDataUrl)) {
    clean.imageDataUrl = input.imageDataUrl;
  }
  if (input.batchNo !== undefined) {
    clean.batchNo = clampStr(input.batchNo, 40, "");
  }
  if (input.expiryDate !== undefined) {
    const trimmed = String(input.expiryDate).trim();
    clean.expiryDate = trimmed === "" ? "" : LIMITS.datePattern.test(trimmed) ? trimmed : "";
  }
  return clean;
}

export async function createProduct(uid: string, input: AnyRecord) {
  const id = makeSafeId("prd");
  const clean = cleanProductInput(input, "Untitled Product");
  const [created] = await db
    .insert(products)
    .values({ id, ownerId: uid, ...clean } as typeof products.$inferInsert)
    .returning();
  return created;
}

export async function updateProduct(uid: string, productId: string, patch: AnyRecord): Promise<void> {
  const sanitized: AnyRecord = { updatedAt: new Date() };
  if (patch.sku !== undefined) sanitized.sku = safeSku(patch.sku);
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, LIMITS.productName, "Untitled Product");
  if (patch.category !== undefined) sanitized.category = clampStr(patch.category, LIMITS.category, "General");
  if (patch.supplierName !== undefined) sanitized.supplierName = clampStr(patch.supplierName, LIMITS.supplierName, "");
  if (patch.unit !== undefined) sanitized.unit = clampStr(patch.unit, LIMITS.unit, "pcs");
  if (patch.costPrice !== undefined) sanitized.costPrice = clampNum(patch.costPrice, 0, 10000000);
  if (patch.sellPrice !== undefined) sanitized.sellPrice = clampNum(patch.sellPrice, 0, 10000000);
  if (patch.wholesalePrice !== undefined && Number.isFinite(Number(patch.wholesalePrice))) {
    sanitized.wholesalePrice = clampNum(Number(patch.wholesalePrice), 0, 10000000);
  }
  if (patch.mrpPrice !== undefined && Number.isFinite(Number(patch.mrpPrice))) {
    sanitized.mrpPrice = clampNum(Number(patch.mrpPrice), 0, 10000000);
  }
  if (patch.barcode !== undefined) sanitized.barcode = clampStr(patch.barcode, 60, "");
  if (patch.imageDataUrl !== undefined) {
    if (patch.imageDataUrl === "") {
      sanitized.imageDataUrl = "";
    } else if (
      typeof patch.imageDataUrl === "string" &&
      patch.imageDataUrl.length <= 40000 &&
      /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(patch.imageDataUrl)
    ) {
      sanitized.imageDataUrl = patch.imageDataUrl;
    }
  }
  if (patch.batchNo !== undefined) sanitized.batchNo = clampStr(patch.batchNo, 40, "");
  if (patch.expiryDate !== undefined) {
    const trimmed = String(patch.expiryDate).trim();
    sanitized.expiryDate = trimmed === "" ? "" : LIMITS.datePattern.test(trimmed) ? trimmed : "";
  }
  if (patch.stockQty !== undefined) sanitized.stockQty = clampNum(patch.stockQty, 0, 10000000);
  if (patch.reorderLevel !== undefined) sanitized.reorderLevel = clampNum(patch.reorderLevel, 0, 10000000);

  await db
    .update(products)
    .set(sanitized as Partial<typeof products.$inferInsert>)
    .where(and(eq(products.id, productId), eq(products.ownerId, uid)));
}

export async function deleteProduct(uid: string, productId: string): Promise<void> {
  await db.delete(products).where(and(eq(products.id, productId), eq(products.ownerId, uid)));
}

export async function batchImportProducts(uid: string, rows: AnyRecord[]) {
  const values = rows.map((input) => ({
    id: makeSafeId("prd"),
    ownerId: uid,
    ...cleanProductInput(input, "Imported Product"),
  })) as (typeof products.$inferInsert)[];
  if (values.length === 0) return [];
  return db.insert(products).values(values).returning();
}

// ---- Sales ----

function cleanSaleLine(input: AnyRecord, skuFallback: string, nameFallback: string) {
  const qty = clampNum(input.qty, 0.01, 1000000);
  const unitPrice = clampNum(input.unitPrice, 0, 10000000);
  const unitCost = clampNum(input.unitCost, 0, 10000000);
  const discount = clampNum(input.discount, 0, 10000000);
  const taxAmount = clampNum(input.taxAmount, 0, 10000000);
  const subtotal = qty * unitPrice - discount;
  const totalAmount = clampNum(Math.max(0, subtotal + taxAmount), 0, 100000000);
  const grossProfit = clampNum(subtotal - qty * unitCost, -100000000, 100000000);
  return {
    qty,
    unitPrice,
    unitCost,
    discount,
    taxAmount,
    subtotal,
    totalAmount,
    grossProfit,
    productId: clampStr(input.productId, 128, ""),
    sku: clampStr(input.sku, LIMITS.sku, skuFallback),
    productName: clampStr(input.productName, LIMITS.productName, nameFallback),
  };
}

export async function createSale(uid: string, input: AnyRecord) {
  const id = makeSafeId("sal");
  const line = cleanSaleLine(input, "MANUAL", "Retail Item");
  const paymentMethod = pickEnum(input.paymentMethod, PAYMENT_METHODS, "Cash");
  const status = pickEnum(input.status, SALE_STATUSES, "Paid");
  const clean = {
    invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, `INV-${Date.now().toString().slice(-5)}`),
    date: safeDate(input.date),
    customerName: clampStr(input.customerName, LIMITS.customerName, "Walk-in Customer"),
    ...line,
    paymentMethod,
    status,
  };

  return db.transaction(async (tx) => {
    if (clean.productId && status !== "Voided") {
      const [prod] = await tx.select().from(products).where(and(eq(products.id, clean.productId), eq(products.ownerId, uid))).limit(1).for("update");
      if (prod) {
        const nextStock = clampNum(Math.max(0, prod.stockQty - clean.qty), 0, 10000000);
        await tx.update(products).set({ stockQty: nextStock, updatedAt: new Date() }).where(eq(products.id, prod.id));
      }
    }
    const [created] = await tx
      .insert(sales)
      .values({ id, ownerId: uid, ...clean } as typeof sales.$inferInsert)
      .returning();
    return created;
  });
}

export async function updateSaleStatus(
  uid: string,
  saleId: string,
  status: SaleStatus,
  paymentMethod: PaymentMethod
): Promise<void> {
  await db.transaction(async (tx) => {
    const [sale] = await tx.select().from(sales).where(and(eq(sales.id, saleId), eq(sales.ownerId, uid))).limit(1).for("update");
    if (!sale) return;
    await tx
      .update(sales)
      .set({ status: pickEnum(status, SALE_STATUSES, "Paid"), paymentMethod: pickEnum(paymentMethod, PAYMENT_METHODS, "Cash"), updatedAt: new Date() })
      .where(eq(sales.id, saleId));
    if (status === "Voided" && sale.status !== "Voided" && sale.productId) {
      const [prod] = await tx.select().from(products).where(and(eq(products.id, sale.productId), eq(products.ownerId, uid))).limit(1).for("update");
      if (prod) {
        const nextStock = clampNum(prod.stockQty + sale.qty, 0, 10000000);
        await tx.update(products).set({ stockQty: nextStock, updatedAt: new Date() }).where(eq(products.id, prod.id));
      }
    }
  });
}

export async function deleteSale(uid: string, saleId: string): Promise<void> {
  await db.delete(sales).where(and(eq(sales.id, saleId), eq(sales.ownerId, uid)));
}

export async function batchImportSales(uid: string, rows: AnyRecord[]) {
  const values = rows.map((input) => {
    const id = makeSafeId("sal");
    const line = cleanSaleLine(input, "IMPORT", "Imported Sale");
    return {
      id,
      ownerId: uid,
      invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, `IMP-${id.slice(-4).toUpperCase()}`),
      date: safeDate(input.date),
      customerName: clampStr(input.customerName, LIMITS.customerName, "Walk-in Customer"),
      ...line,
      paymentMethod: pickEnum(input.paymentMethod, PAYMENT_METHODS, "Cash"),
      status: pickEnum(input.status, SALE_STATUSES, "Paid"),
    } as typeof sales.$inferInsert;
  });
  if (values.length === 0) return [];
  return db.insert(sales).values(values).returning();
}

export async function createMultiItemSale(
  uid: string,
  header: AnyRecord,
  lines: AnyRecord[],
  linkedCustomerId?: string,
  linkedAccountId?: string) {
  const invoiceNo = clampStr(header.invoiceNo, LIMITS.invoiceNo, `INV-${Date.now().toString().slice(-5)}`);
  const date = safeDate(header.date);
  const customerName = clampStr(header.customerName, LIMITS.customerName, "Walk-in Customer");
  const paymentMethod = pickEnum(header.paymentMethod, PAYMENT_METHODS, "Cash");
  const status = pickEnum(header.status, SALE_STATUSES, "Paid");

  return db.transaction(async (tx) => {
    const createdSales: unknown[] = [];
    const stockDeltas: Record<string, number> = {};
    let grandTotal = 0;

    for (const raw of lines) {
      const id = makeSafeId("sal");
      const line = cleanSaleLine(raw, "MANUAL", "Retail Item");
      grandTotal += line.totalAmount;
      const clean = { invoiceNo, date, customerName, ...line, paymentMethod, status };
      const [created] = await tx
        .insert(sales)
        .values({ id, ownerId: uid, ...clean } as typeof sales.$inferInsert)
        .returning();
      createdSales.push(created);
      if (clean.productId && status !== "Voided") {
        stockDeltas[clean.productId] = (stockDeltas[clean.productId] ?? 0) + clean.qty;
      }
    }

    for (const [productId, deducted] of Object.entries(stockDeltas)) {
      const [prod] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.ownerId, uid))).limit(1).for("update");
      if (!prod) continue;
      const nextStock = clampNum(Math.max(0, prod.stockQty - deducted), 0, 10000000);
      await tx.update(products).set({ stockQty: nextStock, updatedAt: new Date() }).where(eq(products.id, prod.id));
    }

    const paid =
      header.paidAmount !== undefined
        ? clampNum(header.paidAmount, 0, grandTotal)
        : status === "Paid"
        ? grandTotal
        : 0;
    const dueAdded = status === "Voided" ? 0 : Math.max(0, Math.round((grandTotal - paid) * 100) / 100);

    let customerNextBalance: number | undefined;
    if (linkedCustomerId && dueAdded > 0) {
      const [customer] = await tx.select().from(customers).where(and(eq(customers.id, linkedCustomerId), eq(customers.ownerId, uid))).limit(1).for("update");
      if (customer) {
        customerNextBalance = clampNum(customer.balanceDue + dueAdded, 0, 100000000);
        await tx.update(customers).set({ balanceDue: customerNextBalance, updatedAt: new Date() }).where(eq(customers.id, customer.id));
      }
    }

    let accountNextBalance: number | undefined;
    if (linkedAccountId && paid > 0 && status !== "Voided") {
      const [account] = await tx.select().from(accounts).where(and(eq(accounts.id, linkedAccountId), eq(accounts.ownerId, uid))).limit(1).for("update");
      if (account) {
        accountNextBalance = clampNum(account.balance + paid, -100000000, 1000000000);
        await tx.update(accounts).set({ balance: accountNextBalance, updatedAt: new Date() }).where(eq(accounts.id, account.id));
      }
    }

    return { sales: createdSales, stockDeltas, customerNextBalance, accountNextBalance };
  });
}

// ---- Purchases ----

export async function createPurchase(uid: string, input: AnyRecord) {
  const id = makeSafeId("pur");
  const qty = clampNum(input.qty, 0.01, 1000000);
  const unitCost = clampNum(input.unitCost, 0, 10000000);
  const totalCost = clampNum(qty * unitCost, 0, 100000000);
  const status = pickEnum(input.status, PURCHASE_STATUSES, "Ordered");
  const paymentStatus = pickEnum(input.paymentStatus, PAYMENT_STATUSES, "Unpaid");
  const clean = {
    poNo: clampStr(input.poNo, LIMITS.poNo, `PO-${Date.now().toString().slice(-5)}`),
    date: safeDate(input.date),
    supplierName: clampStr(input.supplierName, LIMITS.supplierName, "Supplier"),
    productId: clampStr(input.productId, 128, ""),
    sku: clampStr(input.sku, LIMITS.sku, "MANUAL"),
    productName: clampStr(input.productName, LIMITS.productName, "Restock Item"),
    qty,
    unitCost,
    totalCost,
    status,
    paymentStatus,
  };

  return db.transaction(async (tx) => {
    if (status === "Received" && clean.productId) {
      const [prod] = await tx.select().from(products).where(and(eq(products.id, clean.productId), eq(products.ownerId, uid))).limit(1).for("update");
      if (prod) {
        await tx
          .update(products)
          .set({
            stockQty: clampNum(prod.stockQty + qty, 0, 10000000),
            costPrice: unitCost,
            updatedAt: new Date(),
          })
          .where(eq(products.id, prod.id));
      }
    }
    const [created] = await tx
      .insert(purchases)
      .values({ id, ownerId: uid, ...clean } as typeof purchases.$inferInsert)
      .returning();
    return created;
  });
}

export async function updatePurchaseStatus(
  uid: string,
  purchaseId: string,
  nextStatus: PurchaseStatus,
  nextPaymentStatus: PaymentStatus
): Promise<void> {
  await db.transaction(async (tx) => {
    const [purchase] = await tx.select().from(purchases).where(and(eq(purchases.id, purchaseId), eq(purchases.ownerId, uid))).limit(1).for("update");
    if (!purchase) return;
    await tx
      .update(purchases)
      .set({
        status: pickEnum(nextStatus, PURCHASE_STATUSES, "Ordered"),
        paymentStatus: pickEnum(nextPaymentStatus, PAYMENT_STATUSES, "Unpaid"),
        updatedAt: new Date(),
      })
      .where(eq(purchases.id, purchaseId));
    if (nextStatus === "Received" && purchase.status !== "Received" && purchase.productId) {
      const [prod] = await tx.select().from(products).where(and(eq(products.id, purchase.productId), eq(products.ownerId, uid))).limit(1).for("update");
      if (prod) {
        await tx
          .update(products)
          .set({
            stockQty: clampNum(prod.stockQty + purchase.qty, 0, 10000000),
            costPrice: purchase.unitCost,
            updatedAt: new Date(),
          })
          .where(eq(products.id, prod.id));
      }
    }
  });
}

export async function deletePurchase(uid: string, purchaseId: string): Promise<void> {
  await db.delete(purchases).where(and(eq(purchases.id, purchaseId), eq(purchases.ownerId, uid)));
}

// ---- Expenses ----

function cleanExpenseInput(input: AnyRecord, fallbackDesc: string) {
  return {
    refNo: clampStr(input.refNo, LIMITS.refNo, `EXP-${Date.now().toString().slice(-5)}`),
    date: safeDate(input.date),
    category: pickEnum<ExpenseCategory>(input.category, EXPENSE_CATEGORIES, "Other"),
    description: clampStr(input.description, LIMITS.description, fallbackDesc),
    amount: clampNum(Math.max(0.01, Number(input.amount ?? 0)), 0.01, 100000000),
    paymentMethod: pickEnum<ExpensePaymentMethod>(input.paymentMethod, EXPENSE_PAYMENT_METHODS, "Cash"),
  };
}

export async function createExpense(uid: string, input: AnyRecord) {
  const id = makeSafeId("exp");
  const [created] = await db
    .insert(expenses)
    .values({ id, ownerId: uid, ...cleanExpenseInput(input, "Shop Expense") } as typeof expenses.$inferInsert)
    .returning();
  return created;
}

export async function updateExpense(uid: string, expenseId: string, patch: AnyRecord): Promise<void> {
  const sanitized: AnyRecord = { updatedAt: new Date() };
  if (patch.refNo !== undefined) sanitized.refNo = clampStr(patch.refNo, LIMITS.refNo, "EXP");
  if (patch.date !== undefined) sanitized.date = safeDate(patch.date);
  if (patch.category !== undefined) sanitized.category = pickEnum<ExpenseCategory>(patch.category, EXPENSE_CATEGORIES, "Other");
  if (patch.description !== undefined) sanitized.description = clampStr(patch.description, LIMITS.description, "Shop Expense");
  if (patch.amount !== undefined) sanitized.amount = clampNum(Math.max(0.01, Number(patch.amount)), 0.01, 100000000);
  if (patch.paymentMethod !== undefined) {
    sanitized.paymentMethod = pickEnum<ExpensePaymentMethod>(patch.paymentMethod, EXPENSE_PAYMENT_METHODS, "Cash");
  }
  await db
    .update(expenses)
    .set(sanitized as Partial<typeof expenses.$inferInsert>)
    .where(and(eq(expenses.id, expenseId), eq(expenses.ownerId, uid)));
}

export async function deleteExpense(uid: string, expenseId: string): Promise<void> {
  await db.delete(expenses).where(and(eq(expenses.id, expenseId), eq(expenses.ownerId, uid)));
}

export async function batchImportExpenses(uid: string, rows: AnyRecord[]) {
  const values = rows.map((input) => {
    const id = makeSafeId("exp");
    const clean = cleanExpenseInput(input, "Imported Expense");
    return {
      id,
      ownerId: uid,
      ...clean,
      refNo: clampStr(clean.refNo, LIMITS.refNo, `EXP-${id.slice(-4).toUpperCase()}`),
    } as typeof expenses.$inferInsert;
  });
  if (values.length === 0) return [];
  return db.insert(expenses).values(values).returning();
}

// ---- Customers / Suppliers ----

export async function createCustomer(uid: string, input: AnyRecord) {
  const id = makeSafeId("cus");
  const [created] = await db
    .insert(customers)
    .values({
      id,
      ownerId: uid,
      name: clampStr(input.name, LIMITS.customerName, "Customer"),
      phone: clampStr(input.phone, LIMITS.phone, ""),
      email: clampStr(input.email, LIMITS.email, ""),
      balanceDue: clampNum(input.balanceDue, 0, 100000000),
      notes: clampStr(input.notes, LIMITS.notes, ""),
    } as typeof customers.$inferInsert)
    .returning();
  return created;
}

export async function updateCustomer(uid: string, customerId: string, patch: AnyRecord): Promise<void> {
  const sanitized: AnyRecord = { updatedAt: new Date() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, LIMITS.customerName, "Customer");
  if (patch.phone !== undefined) sanitized.phone = clampStr(patch.phone, LIMITS.phone, "");
  if (patch.email !== undefined) sanitized.email = clampStr(patch.email, LIMITS.email, "");
  if (patch.balanceDue !== undefined) sanitized.balanceDue = clampNum(patch.balanceDue, 0, 100000000);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, LIMITS.notes, "");
  await db
    .update(customers)
    .set(sanitized as Partial<typeof customers.$inferInsert>)
    .where(and(eq(customers.id, customerId), eq(customers.ownerId, uid)));
}

export async function deleteCustomer(uid: string, customerId: string): Promise<void> {
  await db.delete(customers).where(and(eq(customers.id, customerId), eq(customers.ownerId, uid)));
}

export async function createSupplier(uid: string, input: AnyRecord) {
  const id = makeSafeId("sup");
  const [created] = await db
    .insert(suppliers)
    .values({
      id,
      ownerId: uid,
      name: clampStr(input.name, LIMITS.supplierName, "Supplier"),
      contactPerson: clampStr(input.contactPerson, LIMITS.customerName, ""),
      phone: clampStr(input.phone, LIMITS.phone, ""),
      email: clampStr(input.email, LIMITS.email, ""),
      leadTimeDays: clampNum(input.leadTimeDays, 0, 365),
      balanceOwed: clampNum(input.balanceOwed, 0, 100000000),
      notes: clampStr(input.notes, LIMITS.notes, ""),
    } as typeof suppliers.$inferInsert)
    .returning();
  return created;
}

export async function updateSupplier(uid: string, supplierId: string, patch: AnyRecord): Promise<void> {
  const sanitized: AnyRecord = { updatedAt: new Date() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, LIMITS.supplierName, "Supplier");
  if (patch.contactPerson !== undefined) sanitized.contactPerson = clampStr(patch.contactPerson, LIMITS.customerName, "");
  if (patch.phone !== undefined) sanitized.phone = clampStr(patch.phone, LIMITS.phone, "");
  if (patch.email !== undefined) sanitized.email = clampStr(patch.email, LIMITS.email, "");
  if (patch.leadTimeDays !== undefined) sanitized.leadTimeDays = clampNum(patch.leadTimeDays, 0, 365);
  if (patch.balanceOwed !== undefined) sanitized.balanceOwed = clampNum(patch.balanceOwed, 0, 100000000);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, LIMITS.notes, "");
  await db
    .update(suppliers)
    .set(sanitized as Partial<typeof suppliers.$inferInsert>)
    .where(and(eq(suppliers.id, supplierId), eq(suppliers.ownerId, uid)));
}

export async function deleteSupplier(uid: string, supplierId: string): Promise<void> {
  await db.delete(suppliers).where(and(eq(suppliers.id, supplierId), eq(suppliers.ownerId, uid)));
}

// ---- Scratch cells ----

export async function saveScratchCell(
  uid: string,
  cellKey: string,
  row: number,
  col: number,
  raw: string
): Promise<void> {
  const id = String(cellKey).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!id) return;
  const trimmed = String(raw ?? "").slice(0, LIMITS.cellRaw);
  if (!trimmed.trim()) {
    await db.delete(scratchCells).where(and(eq(scratchCells.id, id), eq(scratchCells.ownerId, uid)));
    return;
  }
  await db
    .insert(scratchCells)
    .values({
      id,
      ownerId: uid,
      row: Math.max(1, Math.min(200, Math.round(Number(row) || 1))),
      col: Math.max(0, Math.min(25, Math.round(Number(col) || 0))),
      raw: trimmed,
    })
    .onConflictDoUpdate({
      target: scratchCells.id,
      set: { raw: trimmed, updatedAt: new Date() },
    });
}

// ---- Bill template ----

const VALID_PAPER_SIZES: BillPaperSize[] = ["A4", "80mm", "58mm"];

export async function fetchBillTemplate(uid: string, shopName: string): Promise<BillTemplate> {
  const rows = await db.select().from(billTemplates).where(eq(billTemplates.ownerId, uid)).limit(1);
  if (rows.length > 0) {
    const { ownerId: _ownerId, updatedAt: _updatedAt, ...template } = rows[0];
    return template as unknown as BillTemplate;
  }
  return createDefaultBillTemplate(shopName);
}

export async function saveBillTemplate(uid: string, template: AnyRecord): Promise<BillTemplate> {
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(String(template.accentColor ?? "")) ? String(template.accentColor) : "#107c41";
  const clean = {
    paperSize: pickEnum<BillPaperSize>(template.paperSize, VALID_PAPER_SIZES, "A4"),
    invoiceTitle: clampStr(template.invoiceTitle, 60, "TAX INVOICE") || "TAX INVOICE",
    shopName: clampStr(template.shopName, LIMITS.shopName, "My Retail Shop") || "My Retail Shop",
    tagline: clampStr(template.tagline, 120, ""),
    address: clampStr(template.address, 180, ""),
    phone: clampStr(template.phone, 40, ""),
    email: clampStr(template.email, 120, ""),
    panVatNo: clampStr(template.panVatNo, 40, ""),
    accentColor: safeAccent,
    footerNote: clampStr(template.footerNote, 180, ""),
    termsNote: clampStr(template.termsNote, 240, ""),
    showPanVat: Boolean(template.showPanVat),
    showCustomerPhone: Boolean(template.showCustomerPhone),
    showSku: Boolean(template.showSku),
    showDiscount: Boolean(template.showDiscount),
    showTax: Boolean(template.showTax),
    showPaymentMethod: Boolean(template.showPaymentMethod),
    showSignature: Boolean(template.showSignature),
    showTerms: Boolean(template.showTerms),
    qrLabel: clampStr(template.qrLabel, 80, ""),
    qrPaymentId: clampStr(template.qrPaymentId, 80, ""),
  };
  await db
    .insert(billTemplates)
    .values({ ownerId: uid, ...clean })
    .onConflictDoUpdate({
      target: billTemplates.ownerId,
      set: { ...clean, updatedAt: new Date() },
    });
  return { ownerId: uid, ...clean };
}

// ---- Payments ----

export async function createPayment(
  uid: string,
  input: AnyRecord,
  accountId?: string
) {
  const id = makeSafeId("pay");
  const type: PaymentDirection = input.type === "out" ? "out" : "in";
  const partyType: PartyType = input.partyType === "supplier" ? "supplier" : "customer";
  const amount = clampNum(Math.max(0.01, Number(input.amount ?? 0)), 0.01, 100000000);
  const clean = {
    refNo: clampStr(input.refNo, LIMITS.refNo, `${type === "in" ? "PIN" : "POUT"}-${Date.now().toString().slice(-4)}`),
    date: safeDate(input.date),
    type,
    partyType,
    partyId: clampStr(input.partyId, 128, ""),
    partyName: clampStr(input.partyName, LIMITS.customerName, "Party"),
    amount,
    paymentMethod: pickEnum<ExpensePaymentMethod>(input.paymentMethod, EXPENSE_PAYMENT_METHODS, "Cash"),
    accountName: clampStr(input.accountName, 80, ""),
    notes: clampStr(input.notes, 240, ""),
  };

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(payments)
      .values({ id, ownerId: uid, ...clean } as typeof payments.$inferInsert)
      .returning();

    let partyNextBalance: number | undefined;
    if (clean.partyId) {
      if (partyType === "customer") {
        const [party] = await tx.select().from(customers).where(and(eq(customers.id, clean.partyId), eq(customers.ownerId, uid))).limit(1).for("update");
        if (party) {
          partyNextBalance = clampNum(Math.max(0, party.balanceDue - amount), 0, 100000000);
          await tx.update(customers).set({ balanceDue: partyNextBalance, updatedAt: new Date() }).where(eq(customers.id, party.id));
        }
      } else {
        const [party] = await tx.select().from(suppliers).where(and(eq(suppliers.id, clean.partyId), eq(suppliers.ownerId, uid))).limit(1).for("update");
        if (party) {
          partyNextBalance = clampNum(Math.max(0, party.balanceOwed - amount), 0, 100000000);
          await tx.update(suppliers).set({ balanceOwed: partyNextBalance, updatedAt: new Date() }).where(eq(suppliers.id, party.id));
        }
      }
    }

    let accountNextBalance: number | undefined;
    const accountIdArg = clampStr(accountId ?? "", 128, "");
    if (accountIdArg) {
      const [account] = await tx.select().from(accounts).where(and(eq(accounts.id, accountIdArg), eq(accounts.ownerId, uid))).limit(1).for("update");
      if (account) {
        const delta = type === "in" ? amount : -amount;
        accountNextBalance = clampNum(account.balance + delta, -100000000, 1000000000);
        await tx.update(accounts).set({ balance: accountNextBalance, updatedAt: new Date() }).where(eq(accounts.id, account.id));
      }
    }

    return { payment: created, partyNextBalance, accountNextBalance };
  });
}

export async function deletePayment(uid: string, paymentId: string): Promise<void> {
  await db.delete(payments).where(and(eq(payments.id, paymentId), eq(payments.ownerId, uid)));
}

// ---- Estimates ----

export async function createEstimate(uid: string, input: AnyRecord) {
  const id = makeSafeId("est");
  const items: EstimateItem[] = (Array.isArray(input.items) ? input.items : []).slice(0, 40).map((it: AnyRecord) => ({
    productId: clampStr(it.productId, 128, ""),
    sku: clampStr(it.sku, LIMITS.sku, "ITEM"),
    productName: clampStr(it.productName, LIMITS.productName, "Item"),
    qty: clampNum(it.qty, 0.01, 1000000),
    unitPrice: clampNum(it.unitPrice, 0, 10000000),
    unitCost: clampNum(it.unitCost, 0, 10000000),
    discount: clampNum(it.discount, 0, 10000000),
  }));
  const [created] = await db
    .insert(estimates)
    .values({
      id,
      ownerId: uid,
      estimateNo: clampStr(input.estimateNo, LIMITS.invoiceNo, `EST-${Date.now().toString().slice(-4)}`),
      date: safeDate(input.date),
      validUntil: safeDate(input.validUntil),
      customerName: clampStr(input.customerName, LIMITS.customerName, "Walk-in Customer"),
      items,
      discount: clampNum(input.discount, 0, 100000000),
      taxAmount: clampNum(input.taxAmount, 0, 100000000),
      totalAmount: clampNum(input.totalAmount, 0, 100000000),
      status: pickEnum<EstimateStatus>(input.status, ESTIMATE_STATUSES, "Open"),
      notes: clampStr(input.notes, 240, ""),
    } as typeof estimates.$inferInsert)
    .returning();
  return created;
}

export async function updateEstimateStatus(
  uid: string,
  estimateId: string,
  patch: AnyRecord
): Promise<void> {
  const sanitized: AnyRecord = {
    status: pickEnum<EstimateStatus>(patch.status, ESTIMATE_STATUSES, "Open"),
    updatedAt: new Date(),
  };
  if (patch.validUntil !== undefined) sanitized.validUntil = safeDate(patch.validUntil);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, 240, "");
  await db
    .update(estimates)
    .set(sanitized as Partial<typeof estimates.$inferInsert>)
    .where(and(eq(estimates.id, estimateId), eq(estimates.ownerId, uid)));
}

export async function deleteEstimate(uid: string, estimateId: string): Promise<void> {
  await db.delete(estimates).where(and(eq(estimates.id, estimateId), eq(estimates.ownerId, uid)));
}

// ---- Accounts ----

export async function createAccount(uid: string, input: AnyRecord) {
  const id = makeSafeId("acc");
  const [created] = await db
    .insert(accounts)
    .values({
      id,
      ownerId: uid,
      name: clampStr(input.name, 80, "Cash in Hand"),
      type: pickEnum<AccountType>(input.type, ACCOUNT_TYPES, "Cash"),
      accountNo: clampStr(input.accountNo, 60, ""),
      balance: clampNum(input.balance, -100000000, 1000000000),
      notes: clampStr(input.notes, 200, ""),
    } as typeof accounts.$inferInsert)
    .returning();
  return created;
}

export async function updateAccount(uid: string, accountId: string, patch: AnyRecord): Promise<void> {
  const sanitized: AnyRecord = { updatedAt: new Date() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, 80, "Account");
  if (patch.type !== undefined) sanitized.type = pickEnum<AccountType>(patch.type, ACCOUNT_TYPES, "Cash");
  if (patch.accountNo !== undefined) sanitized.accountNo = clampStr(patch.accountNo, 60, "");
  if (patch.balance !== undefined) sanitized.balance = clampNum(patch.balance, -100000000, 1000000000);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, 200, "");
  await db
    .update(accounts)
    .set(sanitized as Partial<typeof accounts.$inferInsert>)
    .where(and(eq(accounts.id, accountId), eq(accounts.ownerId, uid)));
}

export async function deleteAccount(uid: string, accountId: string): Promise<void> {
  await db.delete(accounts).where(and(eq(accounts.id, accountId), eq(accounts.ownerId, uid)));
}

export async function transferBetweenAccounts(
  uid: string,
  fromAccountId: string,
  toAccountId: string,
  amount: number
): Promise<{ fromBalance: number; toBalance: number }> {
  const safeAmt = clampNum(Math.max(0.01, amount), 0.01, 100000000);
  return db.transaction(async (tx) => {
    const [from] = await tx.select().from(accounts).where(and(eq(accounts.id, fromAccountId), eq(accounts.ownerId, uid))).limit(1).for("update");
    const [to] = await tx.select().from(accounts).where(and(eq(accounts.id, toAccountId), eq(accounts.ownerId, uid))).limit(1).for("update");
    if (!from || !to) throw new Error("Account not found");
    const fromBalance = clampNum(from.balance - safeAmt, -100000000, 1000000000);
    const toBalance = clampNum(to.balance + safeAmt, -100000000, 1000000000);
    await tx.update(accounts).set({ balance: fromBalance, updatedAt: new Date() }).where(eq(accounts.id, from.id));
    await tx.update(accounts).set({ balance: toBalance, updatedAt: new Date() }).where(eq(accounts.id, to.id));
    return { fromBalance, toBalance };
  });
}

// ---- Staff ----

export async function createStaffMember(uid: string, input: AnyRecord) {
  const id = makeSafeId("stf");
  const [created] = await db
    .insert(staff)
    .values({
      id,
      ownerId: uid,
      name: clampStr(input.name, 80, "Staff Member"),
      phone: clampStr(input.phone, LIMITS.phone, ""),
      email: clampStr(input.email, LIMITS.email, ""),
      role: pickEnum<StaffRole>(input.role, STAFF_ROLES, "Cashier"),
      active: Boolean(input.active),
      notes: clampStr(input.notes, 200, ""),
    } as typeof staff.$inferInsert)
    .returning();
  return created;
}

export async function updateStaffMember(uid: string, staffId: string, patch: AnyRecord): Promise<void> {
  const sanitized: AnyRecord = { updatedAt: new Date() };
  if (patch.name !== undefined) sanitized.name = clampStr(patch.name, 80, "Staff Member");
  if (patch.phone !== undefined) sanitized.phone = clampStr(patch.phone, LIMITS.phone, "");
  if (patch.email !== undefined) sanitized.email = clampStr(patch.email, LIMITS.email, "");
  if (patch.role !== undefined) sanitized.role = pickEnum<StaffRole>(patch.role, STAFF_ROLES, "Cashier");
  if (patch.active !== undefined) sanitized.active = Boolean(patch.active);
  if (patch.notes !== undefined) sanitized.notes = clampStr(patch.notes, 200, "");
  await db
    .update(staff)
    .set(sanitized as Partial<typeof staff.$inferInsert>)
    .where(and(eq(staff.id, staffId), eq(staff.ownerId, uid)));
}

export async function deleteStaffMember(uid: string, staffId: string): Promise<void> {
  await db.delete(staff).where(and(eq(staff.id, staffId), eq(staff.ownerId, uid)));
}

// ---- Sales returns ----

export async function createSalesReturn(
  uid: string,
  input: AnyRecord,
  linkedCustomerId?: string,
  linkedAccountId?: string) {
  const id = makeSafeId("ret");
  const cleanItems: SalesReturnItem[] = (Array.isArray(input.items) ? input.items : [])
    .filter((it: AnyRecord) => Number(it.qty) > 0)
    .slice(0, 40)
    .map((it: AnyRecord) => ({
      productId: clampStr(it.productId, 128, ""),
      sku: clampStr(it.sku, LIMITS.sku, "MANUAL"),
      productName: clampStr(it.productName, LIMITS.productName, "Returned Item"),
      qty: clampNum(it.qty, 0.01, 1000000),
      unitPrice: clampNum(it.unitPrice, 0, 10000000),
      unitCost: clampNum(it.unitCost, 0, 10000000),
      refundSubtotal: clampNum(Math.max(0, Number(it.refundSubtotal ?? 0)), 0, 100000000),
    }));

  const refundMethod = pickEnum<RefundMethod>(input.refundMethod, REFUND_METHODS, "Adjust Udhaaro");
  const subtotal = clampNum(Math.max(0, Number(input.subtotal ?? 0)), 0, 100000000);
  const taxAmount = clampNum(Math.max(0, Number(input.taxAmount ?? 0)), 0, 100000000);
  const totalRefund = clampNum(Math.max(0.01, Number(input.totalRefund ?? 0)), 0.01, 100000000);

  const clean = {
    creditNoteNo: clampStr(input.creditNoteNo, LIMITS.invoiceNo, `CN-${Date.now().toString().slice(-4)}`),
    invoiceNo: clampStr(input.invoiceNo, LIMITS.invoiceNo, "INV"),
    date: safeDate(input.date),
    customerId: clampStr(input.customerId, 128, ""),
    customerName: clampStr(input.customerName, LIMITS.customerName, "Walk-in Customer"),
    items: cleanItems,
    subtotal,
    taxAmount,
    totalRefund,
    refundMethod,
    accountName: clampStr(input.accountName, 80, ""),
    reason: clampStr(input.reason, 240, ""),
  };

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(salesReturns)
      .values({ id, ownerId: uid, ...clean } as typeof salesReturns.$inferInsert)
      .returning();

    const stockRestored: Record<string, number> = {};
    for (const item of cleanItems) {
      if (!item.productId) continue;
      stockRestored[item.productId] = (stockRestored[item.productId] ?? 0) + item.qty;
    }
    for (const [productId, addQty] of Object.entries(stockRestored)) {
      const [prod] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.ownerId, uid))).limit(1).for("update");
      if (!prod) continue;
      await tx
        .update(products)
        .set({ stockQty: clampNum(prod.stockQty + addQty, 0, 10000000), updatedAt: new Date() })
        .where(eq(products.id, prod.id));
    }

    let customerNextBalance: number | undefined;
    if (refundMethod === "Adjust Udhaaro" && linkedCustomerId) {
      const [customer] = await tx.select().from(customers).where(and(eq(customers.id, linkedCustomerId), eq(customers.ownerId, uid))).limit(1).for("update");
      if (customer) {
        customerNextBalance = clampNum(Math.max(0, customer.balanceDue - totalRefund), 0, 100000000);
        await tx.update(customers).set({ balanceDue: customerNextBalance, updatedAt: new Date() }).where(eq(customers.id, customer.id));
      }
    }

    let accountNextBalance: number | undefined;
    if (refundMethod !== "Adjust Udhaaro" && linkedAccountId) {
      const [account] = await tx.select().from(accounts).where(and(eq(accounts.id, linkedAccountId), eq(accounts.ownerId, uid))).limit(1).for("update");
      if (account) {
        accountNextBalance = clampNum(account.balance - totalRefund, -100000000, 1000000000);
        await tx.update(accounts).set({ balance: accountNextBalance, updatedAt: new Date() }).where(eq(accounts.id, account.id));
      }
    }

    return { salesReturn: created, stockRestored, customerNextBalance, accountNextBalance };
  });
}

export async function deleteSalesReturn(uid: string, returnId: string): Promise<void> {
  await db.delete(salesReturns).where(and(eq(salesReturns.id, returnId), eq(salesReturns.ownerId, uid)));
}

// ---- Sample seed ----

export async function seedSampleRetailData(uid: string): Promise<void> {
  const today = todayIso();
  const dMinus = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(products)
      .values([
        { id: "prd_demo_1", ownerId: uid, sku: "BEV-101", name: "Organic Arabica Coffee 500g", category: "Beverages", supplierName: "Highland Roasters", unit: "bag", costPrice: 7.2, sellPrice: 14.5, stockQty: 42, reorderLevel: 15 },
        { id: "prd_demo_2", ownerId: uid, sku: "KIT-204", name: "Stoneware Mug Set (2 pcs)", category: "Kitchenware", supplierName: "CraftHome Goods", unit: "set", costPrice: 11.0, sellPrice: 24.0, stockQty: 8, reorderLevel: 12 },
        { id: "prd_demo_3", ownerId: uid, sku: "PAN-308", name: "Extra Virgin Olive Oil 750ml", category: "Pantry", supplierName: "Verde Imports", unit: "btl", costPrice: 8.5, sellPrice: 17.9, stockQty: 26, reorderLevel: 10 },
        { id: "prd_demo_4", ownerId: uid, sku: "SNK-412", name: "Dark Chocolate Sea Salt Bar", category: "Snacks", supplierName: "Highland Roasters", unit: "bar", costPrice: 1.85, sellPrice: 4.5, stockQty: 0, reorderLevel: 20 },
      ])
      .onConflictDoNothing();

    await tx
      .insert(sales)
      .values([
        { id: "sal_demo_1", ownerId: uid, invoiceNo: "INV-1001", date: dMinus(1), customerName: "Maya Patel", productId: "prd_demo_1", sku: "BEV-101", productName: "Organic Arabica Coffee 500g", qty: 6, unitPrice: 14.5, unitCost: 7.2, discount: 0, taxAmount: 6.96, totalAmount: 93.96, grossProfit: 43.8, paymentMethod: "Card", status: "Paid" },
        { id: "sal_demo_2", ownerId: uid, invoiceNo: "INV-1002", date: today, customerName: "Walk-in Customer", productId: "prd_demo_3", sku: "PAN-308", productName: "Extra Virgin Olive Oil 750ml", qty: 4, unitPrice: 17.9, unitCost: 8.5, discount: 2, taxAmount: 5.57, totalAmount: 75.17, grossProfit: 35.6, paymentMethod: "Cash", status: "Paid" },
      ])
      .onConflictDoNothing();

    await tx
      .insert(purchases)
      .values({ id: "pur_demo_1", ownerId: uid, poNo: "PO-2001", date: today, supplierName: "CraftHome Goods", productId: "prd_demo_2", sku: "KIT-204", productName: "Stoneware Mug Set (2 pcs)", qty: 20, unitCost: 11.0, totalCost: 220.0, status: "Ordered", paymentStatus: "Unpaid" })
      .onConflictDoNothing();

    await tx
      .insert(expenses)
      .values({ id: "exp_demo_1", ownerId: uid, refNo: "EXP-301", date: dMinus(2), category: "Utilities", description: "Store electricity and internet bill", amount: 145.0, paymentMethod: "Bank Transfer" })
      .onConflictDoNothing();

    await tx
      .insert(customers)
      .values({ id: "cus_demo_1", ownerId: uid, name: "Maya Patel", phone: "+1 555-0142", email: "maya.patel@example.com", balanceDue: 0, notes: "Regular coffee subscriber, prefers morning pickup." })
      .onConflictDoNothing();

    await tx
      .insert(suppliers)
      .values({ id: "sup_demo_1", ownerId: uid, name: "Highland Roasters", contactPerson: "Daniel Cho", phone: "+1 555-0199", email: "orders@highlandroasters.example", leadTimeDays: 4, balanceOwed: 0, notes: "Net-15 terms on wholesale coffee beans." })
      .onConflictDoNothing();

    await tx.update(shopProfiles).set({ sampleSeeded: true, updatedAt: new Date() }).where(eq(shopProfiles.id, uid));
  });
}

// ---- Dispatch ----

function normalizeRow(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeRow);
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val === null || val === undefined) continue;
      out[key] = val instanceof Date ? val.toISOString() : normalizeRow(val);
    }
    return out;
  }
  return value;
}

export async function bootstrap(uid: string, displayName?: string | null) {
  const profile = await ensureShopProfile(uid, displayName);
  const [data, billTemplate] = await Promise.all([
    fetchAllWorkbookData(uid),
    fetchBillTemplate(uid, profile.shopName),
  ]);
  return { profile, data, billTemplate };
}

async function dispatchOp(uid: string, op: string, args: AnyRecord): Promise<unknown> {
  switch (op) {
    case "bootstrap":
      return bootstrap(uid, args.displayName as string | null | undefined);
    case "shop.ensure":
      return ensureShopProfile(uid, args.displayName as string | null | undefined);
    case "shop.updateSettings":
      return updateShopSettings(uid, args as { shopName: string; currency: string; taxRate: number });
    case "product.create":
      return createProduct(uid, args.input as AnyRecord);
    case "product.update":
      return updateProduct(uid, String(args.productId), args.patch as AnyRecord);
    case "product.delete":
      return deleteProduct(uid, String(args.productId));
    case "product.batchImport":
      return batchImportProducts(uid, (args.rows as AnyRecord[]) ?? []);
    case "sale.create":
      return createSale(uid, args.input as AnyRecord);
    case "sale.updateStatus":
      return updateSaleStatus(uid, String(args.saleId), args.status as SaleStatus, args.paymentMethod as PaymentMethod);
    case "sale.delete":
      return deleteSale(uid, String(args.saleId));
    case "sale.batchImport":
      return batchImportSales(uid, (args.rows as AnyRecord[]) ?? []);
    case "sale.multiCreate":
      return createMultiItemSale(
        uid,
        args.header as AnyRecord,
        (args.lines as AnyRecord[]) ?? [],
        args.linkedCustomerId ? String(args.linkedCustomerId) : undefined,
        args.linkedAccountId ? String(args.linkedAccountId) : undefined
      );
    case "purchase.create":
      return createPurchase(uid, args.input as AnyRecord);
    case "purchase.updateStatus":
      return updatePurchaseStatus(uid, String(args.purchaseId), args.nextStatus as PurchaseStatus, args.nextPaymentStatus as PaymentStatus);
    case "purchase.delete":
      return deletePurchase(uid, String(args.purchaseId));
    case "expense.create":
      return createExpense(uid, args.input as AnyRecord);
    case "expense.update":
      return updateExpense(uid, String(args.expenseId), args.patch as AnyRecord);
    case "expense.delete":
      return deleteExpense(uid, String(args.expenseId));
    case "expense.batchImport":
      return batchImportExpenses(uid, (args.rows as AnyRecord[]) ?? []);
    case "customer.create":
      return createCustomer(uid, args.input as AnyRecord);
    case "customer.update":
      return updateCustomer(uid, String(args.customerId), args.patch as AnyRecord);
    case "customer.delete":
      return deleteCustomer(uid, String(args.customerId));
    case "supplier.create":
      return createSupplier(uid, args.input as AnyRecord);
    case "supplier.update":
      return updateSupplier(uid, String(args.supplierId), args.patch as AnyRecord);
    case "supplier.delete":
      return deleteSupplier(uid, String(args.supplierId));
    case "scratchCell.save":
      return saveScratchCell(uid, String(args.cellKey), Number(args.row), Number(args.col), String(args.raw ?? ""));
    case "data.fetchAll":
      return fetchAllWorkbookData(uid);
    case "billTemplate.fetch":
      return fetchBillTemplate(uid, String(args.shopName ?? "My Retail Shop"));
    case "billTemplate.save":
      return saveBillTemplate(uid, args.template as AnyRecord);
    case "payment.create":
      return createPayment(uid, args.input as AnyRecord, args.accountId ? String(args.accountId) : undefined);
    case "payment.delete":
      return deletePayment(uid, String(args.paymentId));
    case "estimate.create":
      return createEstimate(uid, args.input as AnyRecord);
    case "estimate.updateStatus":
      return updateEstimateStatus(uid, String(args.estimateId), args.patch as AnyRecord);
    case "estimate.delete":
      return deleteEstimate(uid, String(args.estimateId));
    case "account.create":
      return createAccount(uid, args.input as AnyRecord);
    case "account.update":
      return updateAccount(uid, String(args.accountId), args.patch as AnyRecord);
    case "account.delete":
      return deleteAccount(uid, String(args.accountId));
    case "account.transfer":
      return transferBetweenAccounts(uid, String(args.fromAccountId), String(args.toAccountId), Number(args.amount));
    case "staff.create":
      return createStaffMember(uid, args.input as AnyRecord);
    case "staff.update":
      return updateStaffMember(uid, String(args.staffId), args.patch as AnyRecord);
    case "staff.delete":
      return deleteStaffMember(uid, String(args.staffId));
    case "salesReturn.create":
      return createSalesReturn(
        uid,
        args.input as AnyRecord,
        args.linkedCustomerId ? String(args.linkedCustomerId) : undefined,
        args.linkedAccountId ? String(args.linkedAccountId) : undefined
      );
    case "salesReturn.delete":
      return deleteSalesReturn(uid, String(args.returnId));
    case "seedSample":
      return seedSampleRetailData(uid);
    default:
      throw new Error(`Unknown operation: ${op}`);
  }
}

export async function runOp(uid: string, op: string, args: AnyRecord): Promise<unknown> {
  const result = await dispatchOp(uid, op, args);
  return normalizeRow(result);
}
