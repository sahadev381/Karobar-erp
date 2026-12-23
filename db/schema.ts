import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { EstimateItem, SalesReturnItem } from "../src/types/erp";

export const shopProfiles = pgTable("shop_profiles", {
  id: text().primaryKey(),
  ownerId: text().notNull(),
  shopName: text().notNull().default("My Retail Shop"),
  currency: text().notNull().default("NPR"),
  taxRate: doublePrecision().notNull().default(13),
  sampleSeeded: boolean().notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const products = pgTable(
  "products",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    sku: text().notNull(),
    name: text().notNull(),
    category: text().notNull().default("General"),
    supplierName: text().notNull().default(""),
    unit: text().notNull().default("pcs"),
    costPrice: doublePrecision().notNull().default(0),
    sellPrice: doublePrecision().notNull().default(0),
    wholesalePrice: doublePrecision(),
    mrpPrice: doublePrecision(),
    barcode: text(),
    imageDataUrl: text(),
    batchNo: text(),
    expiryDate: text(),
    stockQty: doublePrecision().notNull().default(0),
    reorderLevel: doublePrecision().notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("products_owner_idx").on(t.ownerId)]
);

export const sales = pgTable(
  "sales",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    invoiceNo: text().notNull(),
    date: text().notNull(),
    customerName: text().notNull(),
    productId: text().notNull().default(""),
    sku: text().notNull(),
    productName: text().notNull(),
    qty: doublePrecision().notNull(),
    unitPrice: doublePrecision().notNull(),
    unitCost: doublePrecision().notNull(),
    discount: doublePrecision().notNull().default(0),
    taxAmount: doublePrecision().notNull().default(0),
    totalAmount: doublePrecision().notNull(),
    grossProfit: doublePrecision().notNull(),
    paymentMethod: text().notNull().default("Cash"),
    status: text().notNull().default("Paid"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("sales_owner_idx").on(t.ownerId)]
);

export const purchases = pgTable(
  "purchases",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    poNo: text().notNull(),
    date: text().notNull(),
    supplierName: text().notNull(),
    productId: text().notNull().default(""),
    sku: text().notNull(),
    productName: text().notNull(),
    qty: doublePrecision().notNull(),
    unitCost: doublePrecision().notNull(),
    totalCost: doublePrecision().notNull(),
    status: text().notNull().default("Ordered"),
    paymentStatus: text().notNull().default("Unpaid"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("purchases_owner_idx").on(t.ownerId)]
);

export const expenses = pgTable(
  "expenses",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    refNo: text().notNull(),
    date: text().notNull(),
    category: text().notNull().default("Other"),
    description: text().notNull(),
    amount: doublePrecision().notNull(),
    paymentMethod: text().notNull().default("Cash"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("expenses_owner_idx").on(t.ownerId)]
);

export const customers = pgTable(
  "customers",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    name: text().notNull(),
    phone: text().notNull().default(""),
    email: text().notNull().default(""),
    balanceDue: doublePrecision().notNull().default(0),
    notes: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("customers_owner_idx").on(t.ownerId)]
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    name: text().notNull(),
    contactPerson: text().notNull().default(""),
    phone: text().notNull().default(""),
    email: text().notNull().default(""),
    leadTimeDays: doublePrecision().notNull().default(0),
    balanceOwed: doublePrecision().notNull().default(0),
    notes: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("suppliers_owner_idx").on(t.ownerId)]
);

export const scratchCells = pgTable(
  "scratch_cells",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    row: integer().notNull(),
    col: integer().notNull(),
    raw: text().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("scratch_cells_owner_idx").on(t.ownerId)]
);

export const billTemplates = pgTable("bill_templates", {
  ownerId: text().primaryKey(),
  paperSize: text().notNull().default("A4"),
  invoiceTitle: text().notNull().default("TAX INVOICE"),
  shopName: text().notNull().default("My Retail Shop"),
  tagline: text().notNull().default(""),
  address: text().notNull().default(""),
  phone: text().notNull().default(""),
  email: text().notNull().default(""),
  panVatNo: text().notNull().default(""),
  accentColor: text().notNull().default("#107c41"),
  footerNote: text().notNull().default(""),
  termsNote: text().notNull().default(""),
  showPanVat: boolean().notNull().default(true),
  showCustomerPhone: boolean().notNull().default(true),
  showSku: boolean().notNull().default(true),
  showDiscount: boolean().notNull().default(true),
  showTax: boolean().notNull().default(true),
  showPaymentMethod: boolean().notNull().default(true),
  showSignature: boolean().notNull().default(true),
  showTerms: boolean().notNull().default(true),
  qrLabel: text().notNull().default(""),
  qrPaymentId: text().notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const payments = pgTable(
  "payments",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    refNo: text().notNull(),
    date: text().notNull(),
    type: text().notNull(),
    partyType: text().notNull(),
    partyId: text().notNull().default(""),
    partyName: text().notNull(),
    amount: doublePrecision().notNull(),
    paymentMethod: text().notNull().default("Cash"),
    accountName: text().notNull().default(""),
    notes: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("payments_owner_idx").on(t.ownerId)]
);

export const estimates = pgTable(
  "estimates",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    estimateNo: text().notNull(),
    date: text().notNull(),
    validUntil: text().notNull(),
    customerName: text().notNull(),
    items: jsonb().$type<EstimateItem[]>().notNull().default([]),
    discount: doublePrecision().notNull().default(0),
    taxAmount: doublePrecision().notNull().default(0),
    totalAmount: doublePrecision().notNull(),
    status: text().notNull().default("Open"),
    notes: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("estimates_owner_idx").on(t.ownerId)]
);

export const accounts = pgTable(
  "accounts",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    name: text().notNull(),
    type: text().notNull().default("Cash"),
    accountNo: text().notNull().default(""),
    balance: doublePrecision().notNull().default(0),
    notes: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("accounts_owner_idx").on(t.ownerId)]
);

export const staff = pgTable(
  "staff",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    name: text().notNull(),
    phone: text().notNull().default(""),
    email: text().notNull().default(""),
    role: text().notNull().default("Cashier"),
    active: boolean().notNull().default(true),
    notes: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("staff_owner_idx").on(t.ownerId)]
);

export const salesReturns = pgTable(
  "sales_returns",
  {
    id: text().primaryKey(),
    ownerId: text().notNull(),
    creditNoteNo: text().notNull(),
    invoiceNo: text().notNull(),
    date: text().notNull(),
    customerId: text().notNull().default(""),
    customerName: text().notNull(),
    items: jsonb().$type<SalesReturnItem[]>().notNull().default([]),
    subtotal: doublePrecision().notNull(),
    taxAmount: doublePrecision().notNull().default(0),
    totalRefund: doublePrecision().notNull(),
    refundMethod: text().notNull().default("Adjust Udhaaro"),
    accountName: text().notNull().default(""),
    reason: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("sales_returns_owner_idx").on(t.ownerId)]
);
