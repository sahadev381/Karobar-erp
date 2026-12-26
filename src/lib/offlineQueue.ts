import { Account, BillTemplate, Customer, Product, ShopPrefs, ShopProfile } from '../types/erp';
import { MultiSaleHeaderInput, MultiSaleLineInput } from './erpService';

export interface SplitPaymentLeg {
  method: string;
  accountId?: string;
  accountName?: string;
  amount: number;
}

export interface OfflineQueuedSale {
  id: string;
  createdAt: string;
  header: MultiSaleHeaderInput;
  lines: MultiSaleLineInput[];
  linkedCustomerId?: string;
  linkedCustomerName?: string;
  linkedAccountId?: string;
  accountDeposits?: { accountId: string; amount: number }[];
  splitLegs?: SplitPaymentLeg[];
  lastError?: string;
}

export interface OfflineSnapshot {
  updatedAt: string;
  profile: ShopProfile | null;
  billTemplate: BillTemplate | null;
  products: Product[];
  customers: Customer[];
  accounts: Account[];
  prefs?: ShopPrefs;
}

function queueKey(uid: string): string {
  return `ledgersheet_offline_queue_v1_${uid}`;
}

function snapshotKey(uid: string): string {
  return `ledgersheet_offline_snapshot_v1_${uid}`;
}

function heldKey(uid: string): string {
  return `ledgersheet_pos_held_v1_${uid}`;
}

export function isLikelyOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '').toLowerCase();
  const message = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    code.includes('unavailable') ||
    code.includes('network') ||
    code.includes('deadline-exceeded') ||
    message.includes('offline') ||
    message.includes('network') ||
    message.includes('failed to fetch') ||
    message.includes('could not reach cloud firestore')
  );
}

export function loadOfflineQueue(uid: string): OfflineQueuedSale[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(queueKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueuedSale[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(uid: string, items: OfflineQueuedSale[]): void {
  if (!uid) return;
  try {
    localStorage.setItem(queueKey(uid), JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineSale(uid: string, item: OfflineQueuedSale): OfflineQueuedSale[] {
  const next = [...loadOfflineQueue(uid), item];
  saveOfflineQueue(uid, next);
  return next;
}

export function removeOfflineSale(uid: string, id: string): OfflineQueuedSale[] {
  const next = loadOfflineQueue(uid).filter((it) => it.id !== id);
  saveOfflineQueue(uid, next);
  return next;
}

export function saveOfflineSnapshot(uid: string, snapshot: Omit<OfflineSnapshot, 'updatedAt'>): void {
  if (!uid) return;
  try {
    const payload: OfflineSnapshot = {
      ...snapshot,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(snapshotKey(uid), JSON.stringify(payload));
  } catch {
    // If product photos push over quota, retry without inline imageDataUrl
    try {
      const slim: OfflineSnapshot = {
        ...snapshot,
        products: snapshot.products.map((p) => ({ ...p, imageDataUrl: undefined })),
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem(snapshotKey(uid), JSON.stringify(slim));
    } catch {
      // Ignore storage errors
    }
  }
}

export function loadOfflineSnapshot(uid: string): OfflineSnapshot | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(snapshotKey(uid));
    if (!raw) return null;
    return JSON.parse(raw) as OfflineSnapshot;
  } catch {
    return null;
  }
}

export function getHeldBillsStorageKey(uid: string): string {
  return heldKey(uid || 'default');
}
