CREATE TABLE "accounts" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"name" text NOT NULL,
	"type" text DEFAULT 'Cash' NOT NULL,
	"accountNo" text DEFAULT '' NOT NULL,
	"balance" double precision DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "bill_templates" (
	"ownerId" text PRIMARY KEY,
	"paperSize" text DEFAULT 'A4' NOT NULL,
	"invoiceTitle" text DEFAULT 'TAX INVOICE' NOT NULL,
	"shopName" text DEFAULT 'My Retail Shop' NOT NULL,
	"tagline" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"panVatNo" text DEFAULT '' NOT NULL,
	"accentColor" text DEFAULT '#107c41' NOT NULL,
	"footerNote" text DEFAULT '' NOT NULL,
	"termsNote" text DEFAULT '' NOT NULL,
	"showPanVat" boolean DEFAULT true NOT NULL,
	"showCustomerPhone" boolean DEFAULT true NOT NULL,
	"showSku" boolean DEFAULT true NOT NULL,
	"showDiscount" boolean DEFAULT true NOT NULL,
	"showTax" boolean DEFAULT true NOT NULL,
	"showPaymentMethod" boolean DEFAULT true NOT NULL,
	"showSignature" boolean DEFAULT true NOT NULL,
	"showTerms" boolean DEFAULT true NOT NULL,
	"qrLabel" text DEFAULT '' NOT NULL,
	"qrPaymentId" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"name" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"balanceDue" double precision DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "estimates" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"estimateNo" text NOT NULL,
	"date" text NOT NULL,
	"validUntil" text NOT NULL,
	"customerName" text NOT NULL,
	"items" jsonb DEFAULT '[]' NOT NULL,
	"discount" double precision DEFAULT 0 NOT NULL,
	"taxAmount" double precision DEFAULT 0 NOT NULL,
	"totalAmount" double precision NOT NULL,
	"status" text DEFAULT 'Open' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"refNo" text NOT NULL,
	"date" text NOT NULL,
	"category" text DEFAULT 'Other' NOT NULL,
	"description" text NOT NULL,
	"amount" double precision NOT NULL,
	"paymentMethod" text DEFAULT 'Cash' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"refNo" text NOT NULL,
	"date" text NOT NULL,
	"type" text NOT NULL,
	"partyType" text NOT NULL,
	"partyId" text DEFAULT '' NOT NULL,
	"partyName" text NOT NULL,
	"amount" double precision NOT NULL,
	"paymentMethod" text DEFAULT 'Cash' NOT NULL,
	"accountName" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'General' NOT NULL,
	"supplierName" text DEFAULT '' NOT NULL,
	"unit" text DEFAULT 'pcs' NOT NULL,
	"costPrice" double precision DEFAULT 0 NOT NULL,
	"sellPrice" double precision DEFAULT 0 NOT NULL,
	"wholesalePrice" double precision,
	"mrpPrice" double precision,
	"barcode" text,
	"imageDataUrl" text,
	"batchNo" text,
	"expiryDate" text,
	"stockQty" double precision DEFAULT 0 NOT NULL,
	"reorderLevel" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"poNo" text NOT NULL,
	"date" text NOT NULL,
	"supplierName" text NOT NULL,
	"productId" text DEFAULT '' NOT NULL,
	"sku" text NOT NULL,
	"productName" text NOT NULL,
	"qty" double precision NOT NULL,
	"unitCost" double precision NOT NULL,
	"totalCost" double precision NOT NULL,
	"status" text DEFAULT 'Ordered' NOT NULL,
	"paymentStatus" text DEFAULT 'Unpaid' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"invoiceNo" text NOT NULL,
	"date" text NOT NULL,
	"customerName" text NOT NULL,
	"productId" text DEFAULT '' NOT NULL,
	"sku" text NOT NULL,
	"productName" text NOT NULL,
	"qty" double precision NOT NULL,
	"unitPrice" double precision NOT NULL,
	"unitCost" double precision NOT NULL,
	"discount" double precision DEFAULT 0 NOT NULL,
	"taxAmount" double precision DEFAULT 0 NOT NULL,
	"totalAmount" double precision NOT NULL,
	"grossProfit" double precision NOT NULL,
	"paymentMethod" text DEFAULT 'Cash' NOT NULL,
	"status" text DEFAULT 'Paid' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "sales_returns" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"creditNoteNo" text NOT NULL,
	"invoiceNo" text NOT NULL,
	"date" text NOT NULL,
	"customerId" text DEFAULT '' NOT NULL,
	"customerName" text NOT NULL,
	"items" jsonb DEFAULT '[]' NOT NULL,
	"subtotal" double precision NOT NULL,
	"taxAmount" double precision DEFAULT 0 NOT NULL,
	"totalRefund" double precision NOT NULL,
	"refundMethod" text DEFAULT 'Adjust Udhaaro' NOT NULL,
	"accountName" text DEFAULT '' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "scratch_cells" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"row" integer NOT NULL,
	"col" integer NOT NULL,
	"raw" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "shop_profiles" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"shopName" text DEFAULT 'My Retail Shop' NOT NULL,
	"currency" text DEFAULT 'NPR' NOT NULL,
	"taxRate" double precision DEFAULT 13 NOT NULL,
	"sampleSeeded" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "staff" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"name" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'Cashier' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" text PRIMARY KEY,
	"ownerId" text NOT NULL,
	"name" text NOT NULL,
	"contactPerson" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"leadTimeDays" double precision DEFAULT 0 NOT NULL,
	"balanceOwed" double precision DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "accounts_owner_idx" ON "accounts" ("ownerId");--> statement-breakpoint
CREATE INDEX "customers_owner_idx" ON "customers" ("ownerId");--> statement-breakpoint
CREATE INDEX "estimates_owner_idx" ON "estimates" ("ownerId");--> statement-breakpoint
CREATE INDEX "expenses_owner_idx" ON "expenses" ("ownerId");--> statement-breakpoint
CREATE INDEX "payments_owner_idx" ON "payments" ("ownerId");--> statement-breakpoint
CREATE INDEX "products_owner_idx" ON "products" ("ownerId");--> statement-breakpoint
CREATE INDEX "purchases_owner_idx" ON "purchases" ("ownerId");--> statement-breakpoint
CREATE INDEX "sales_owner_idx" ON "sales" ("ownerId");--> statement-breakpoint
CREATE INDEX "sales_returns_owner_idx" ON "sales_returns" ("ownerId");--> statement-breakpoint
CREATE INDEX "scratch_cells_owner_idx" ON "scratch_cells" ("ownerId");--> statement-breakpoint
CREATE INDEX "staff_owner_idx" ON "staff" ("ownerId");--> statement-breakpoint
CREATE INDEX "suppliers_owner_idx" ON "suppliers" ("ownerId");