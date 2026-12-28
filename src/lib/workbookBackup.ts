import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import {
  Account,
  AuditLog,
  BillTemplate,
  Cheque,
  Customer,
  CustomerDeposit,
  DeliveryChallan,
  Estimate,
  Expense,
  JournalEntry,
  Payment,
  PayrollRun,
  Product,
  Purchase,
  PurchaseReturn,
  RecurringInvoice,
  Sale,
  SalesReturn,
  ShopPrefs,
  ShopProfile,
  StaffAdvance,
  StaffMember,
  StockAdjustment,
  Supplier,
  TaxPayment,
  TdsEntry,
  makeSafeId,
  todayIso,
} from '../types/erp';

export const BACKUP_FORMAT_VERSION = 1;

export const BACKUP_COLLECTIONS = [
  'products',
  'sales',
  'salesReturns',
  'purchases',
  'purchaseReturns',
  'expenses',
  'customers',
  'suppliers',
  'payments',
  'cheques',
  'deposits',
  'challans',
  'recurring',
  'estimates',
  'accounts',
  'stockAdjustments',
  'journals',
  'staff',
  'staffAdvances',
  'payrollRuns',
  'tdsEntries',
  'taxPayments',
] as const;

export type BackupCollectionKey = (typeof BACKUP_COLLECTIONS)[number];

export interface WorkbookBackupPayload {
  format: 'ledgersheet-backup';
  version: number;
  exportedAt: string;
  shopName: string;
  profile?: Partial<ShopProfile> | null;
  prefs?: ShopPrefs;
  billTemplate?: BillTemplate;
  collections: Partial<Record<BackupCollectionKey, Record<string, unknown>[]>>;
  auditLogsCount?: number;
}

function stripTimestamps<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'createdAt' || k === 'updatedAt') continue;
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

export function buildWorkbookBackupPayload(input: {
  shopName: string;
  profile: ShopProfile | null;
  prefs: ShopPrefs;
  billTemplate: BillTemplate;
  products: Product[];
  sales: Sale[];
  salesReturns: SalesReturn[];
  purchases: Purchase[];
  purchaseReturns: PurchaseReturn[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: Supplier[];
  payments: Payment[];
  cheques: Cheque[];
  deposits: CustomerDeposit[];
  challans: DeliveryChallan[];
  recurring: RecurringInvoice[];
  estimates: Estimate[];
  accounts: Account[];
  stockAdjustments: StockAdjustment[];
  journals: JournalEntry[];
  staff: StaffMember[];
  staffAdvances: StaffAdvance[];
  payrollRuns: PayrollRun[];
  tdsEntries: TdsEntry[];
  taxPayments: TaxPayment[];
  auditLogs: AuditLog[];
}): WorkbookBackupPayload {
  const collections: WorkbookBackupPayload['collections'] = {};
  for (const key of BACKUP_COLLECTIONS) {
    const arr = input[key] as unknown as Record<string, unknown>[];
    collections[key] = arr.map((item) => stripTimestamps(item));
  }
  return {
    format: 'ledgersheet-backup',
    version: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    shopName: input.shopName,
    profile: input.profile
      ? {
          shopName: input.profile.shopName,
          currency: input.profile.currency,
          taxRate: input.profile.taxRate,
        }
      : null,
    prefs: input.prefs,
    billTemplate: input.billTemplate,
    collections,
    auditLogsCount: input.auditLogs.length,
  };
}

export function downloadWorkbookBackupJson(payload: WorkbookBackupPayload) {
  const safeShop = (payload.shopName || 'LedgerSheet').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeShop}_Backup_${todayIso()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseWorkbookBackupJson(text: string): WorkbookBackupPayload {
  const parsed = JSON.parse(text) as Partial<WorkbookBackupPayload>;
  if (!parsed || parsed.format !== 'ledgersheet-backup' || !parsed.collections || typeof parsed.collections !== 'object') {
    throw new Error('Invalid LedgerSheet backup file format.');
  }
  return parsed as WorkbookBackupPayload;
}

export function summarizeBackupCounts(payload: WorkbookBackupPayload): {
  totalRecords: number;
  byCollection: { key: BackupCollectionKey; count: number }[];
} {
  const byCollection = BACKUP_COLLECTIONS.map((key) => ({
    key,
    count: Array.isArray(payload.collections[key]) ? payload.collections[key]!.length : 0,
  })).filter((c) => c.count > 0);
  const totalRecords = byCollection.reduce((a, c) => a + c.count, 0);
  return { totalRecords, byCollection };
}

/**
 * Restores backup records into the authenticated owner's Firestore namespace.
 * Uses chunked writeBatch (<= 400 ops/batch) and stamps ownerId + server timestamps.
 */
export async function restoreWorkbookBackupToFirestore(
  uid: string,
  payload: WorkbookBackupPayload,
  onProgress?: (done: number, total: number) => void
): Promise<{ restoredCount: number; skippedCollections: string[] }> {
  const ops: { col: BackupCollectionKey; id: string; data: Record<string, unknown> }[] = [];
  const skippedCollections: string[] = [];

  for (const col of BACKUP_COLLECTIONS) {
    const rawRows = payload.collections[col];
    if (!Array.isArray(rawRows) || rawRows.length === 0) continue;
    for (const raw of rawRows.slice(0, 400)) {
      if (!raw || typeof raw !== 'object') continue;
      const copy = stripTimestamps(raw);
      const rawId = typeof copy.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(copy.id)
        ? copy.id
        : makeSafeId(col.slice(0, 4));
      delete copy.id;
      const data: Record<string, unknown> = {
        ...copy,
        ownerId: uid,
        createdAt: serverTimestamp(),
      };
      if (col !== 'stockAdjustments') {
        data.updatedAt = serverTimestamp();
      }
      ops.push({ col, id: rawId, data });
    }
  }

  let restoredCount = 0;
  for (let i = 0; i < ops.length; i += 350) {
    const chunk = ops.slice(i, i + 350);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(doc(db, 'users', uid, op.col, op.id), op.data, { merge: false });
    }
    try {
      await batch.commit();
      restoredCount += chunk.length;
      onProgress?.(restoredCount, ops.length);
    } catch {
      // Track collection names if a strict rule blocks a legacy doc
      for (const op of chunk) {
        if (!skippedCollections.includes(op.col)) skippedCollections.push(op.col);
      }
    }
  }

  return { restoredCount, skippedCollections };
}
