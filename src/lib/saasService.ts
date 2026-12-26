import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { LIMITS, makeSafeId, todayIso } from '../types/erp';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  SAAS_LIMITS,
  SaasAdminEntry,
  SaasPayment,
  SaasPaymentMethod,
  SaasPaymentStatus,
  SaasPlan,
  SaasStatus,
  SaasTenant,
  addDaysIso,
  addMonthsIso,
} from '../types/saas';

function clampStr(val: string | undefined | null, max: number, fallback = ''): string {
  return (val ?? fallback).trim().slice(0, max);
}

function clampNum(val: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

function safeDate(val: string | undefined | null, fallback?: string): string {
  const trimmed = (val ?? '').trim();
  if (LIMITS.datePattern.test(trimmed)) return trimmed;
  return fallback ?? todayIso();
}

export function isBootstrappedAdmin(email?: string | null, emailVerified?: boolean): boolean {
  if (!email || !emailVerified) return false;
  return email.trim().toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();
}

export async function checkIsSuperAdmin(
  uid: string,
  email?: string | null,
  emailVerified?: boolean
): Promise<boolean> {
  if (isBootstrappedAdmin(email, emailVerified)) return true;
  if (!uid || !emailVerified) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchOwnTenant(uid: string): Promise<SaasTenant | null> {
  const path = `saasTenants/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'saasTenants', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<SaasTenant, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

/**
 * Registers the current shop as a Trial tenant if missing, or syncs lightweight
 * usage counts (shopName, storefrontSlug, skuCount, invoiceCount, lastActiveAt).
 * Regular owners can never escalate plan, status, expiry, or feature flags.
 */
export async function syncOwnTenantTelemetry(input: {
  uid: string;
  shopName: string;
  ownerEmail: string;
  storefrontSlug: string;
  skuCount: number;
  invoiceCount: number;
}): Promise<SaasTenant | null> {
  const path = `saasTenants/${input.uid}`;
  const ref = doc(db, 'saasTenants', input.uid);
  const today = todayIso();
  const cleanShop = clampStr(input.shopName, SAAS_LIMITS.shopName, 'My Retail Shop');
  const cleanSlug = clampStr(input.storefrontSlug, SAAS_LIMITS.slug, '');
  const safeSku = Math.max(0, Math.min(1000000, Math.round(input.skuCount) || 0));
  const safeInv = Math.max(0, Math.min(10000000, Math.round(input.invoiceCount) || 0));

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const expiresAt = addDaysIso(today, 14);
      const payload = {
        ownerId: input.uid,
        shopName: cleanShop,
        ownerEmail: clampStr(input.ownerEmail, SAAS_LIMITS.email, ''),
        ownerPhone: '',
        storefrontSlug: cleanSlug,
        plan: 'Trial' as SaasPlan,
        status: 'Trial' as SaasStatus,
        monthlyFee: 0,
        expiresAt,
        featureStorefront: true,
        featureWhatsapp: true,
        featureOfflinePos: true,
        featureBarcodePrint: true,
        skuCount: safeSku,
        invoiceCount: safeInv,
        lastActiveAt: today,
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return { id: input.uid, ...payload, createdAt: null, updatedAt: null };
    }

    const existing = snap.data() as Omit<SaasTenant, 'id'>;
    const changed =
      existing.shopName !== cleanShop ||
      existing.storefrontSlug !== cleanSlug ||
      existing.skuCount !== safeSku ||
      existing.invoiceCount !== safeInv ||
      existing.lastActiveAt !== today;

    if (changed) {
      await updateDoc(ref, {
        shopName: cleanShop,
        storefrontSlug: cleanSlug,
        skuCount: safeSku,
        invoiceCount: safeInv,
        lastActiveAt: today,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: snap.id,
      ...existing,
      shopName: cleanShop,
      storefrontSlug: cleanSlug,
      skuCount: safeSku,
      invoiceCount: safeInv,
      lastActiveAt: today,
    };
  } catch {
    // Non-blocking telemetry sync: never crash shop workspace if offline
    return null;
  }
}

export async function fetchAllSaasData(): Promise<{
  tenants: SaasTenant[];
  payments: SaasPayment[];
  admins: SaasAdminEntry[];
}> {
  try {
    const [tenantSnap, paySnap, adminSnap] = await Promise.all([
      getDocs(query(collection(db, 'saasTenants'), limit(200))),
      getDocs(query(collection(db, 'saasPayments'), orderBy('date', 'desc'), limit(200))),
      getDocs(query(collection(db, 'admins'), limit(50))),
    ]);

    const tenants = tenantSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SaasTenant, 'id'>) }))
      .sort((a, b) => a.shopName.localeCompare(b.shopName));

    const payments = paySnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SaasPayment, 'id'>),
    }));

    const admins = adminSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SaasAdminEntry, 'id'>),
    }));

    return { tenants, payments, admins };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'saasTenants / saasPayments / admins');
  }
}

export interface UpsertTenantInput {
  id: string;
  shopName: string;
  ownerEmail: string;
  ownerPhone: string;
  storefrontSlug: string;
  plan: SaasPlan;
  status: SaasStatus;
  monthlyFee: number;
  expiresAt: string;
  featureStorefront: boolean;
  featureWhatsapp: boolean;
  featureOfflinePos: boolean;
  featureBarcodePrint: boolean;
  notes: string;
}

export async function createSaasTenantAdmin(input: UpsertTenantInput): Promise<SaasTenant> {
  const safeId = input.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || makeSafeId('shop');
  const path = `saasTenants/${safeId}`;
  const today = todayIso();
  const payload = {
    ownerId: safeId,
    shopName: clampStr(input.shopName, SAAS_LIMITS.shopName, 'Retail Shop'),
    ownerEmail: clampStr(input.ownerEmail, SAAS_LIMITS.email, ''),
    ownerPhone: clampStr(input.ownerPhone, SAAS_LIMITS.phone, ''),
    storefrontSlug: clampStr(input.storefrontSlug, SAAS_LIMITS.slug, ''),
    plan: input.plan,
    status: input.status,
    monthlyFee: clampNum(input.monthlyFee, 0, SAAS_LIMITS.maxFee),
    expiresAt: safeDate(input.expiresAt, addDaysIso(today, 30)),
    featureStorefront: Boolean(input.featureStorefront),
    featureWhatsapp: Boolean(input.featureWhatsapp),
    featureOfflinePos: Boolean(input.featureOfflinePos),
    featureBarcodePrint: Boolean(input.featureBarcodePrint),
    skuCount: 0,
    invoiceCount: 0,
    lastActiveAt: today,
    notes: clampStr(input.notes, SAAS_LIMITS.notes, ''),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'saasTenants', safeId), payload);
    return { id: safeId, ...payload, createdAt: null, updatedAt: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSaasTenantAdmin(
  tenantId: string,
  patch: Partial<Omit<UpsertTenantInput, 'id'>>
): Promise<void> {
  const path = `saasTenants/${tenantId}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.shopName !== undefined) cleanPatch.shopName = clampStr(patch.shopName, SAAS_LIMITS.shopName, 'Retail Shop');
  if (patch.ownerEmail !== undefined) cleanPatch.ownerEmail = clampStr(patch.ownerEmail, SAAS_LIMITS.email, '');
  if (patch.ownerPhone !== undefined) cleanPatch.ownerPhone = clampStr(patch.ownerPhone, SAAS_LIMITS.phone, '');
  if (patch.storefrontSlug !== undefined) cleanPatch.storefrontSlug = clampStr(patch.storefrontSlug, SAAS_LIMITS.slug, '');
  if (patch.plan !== undefined) cleanPatch.plan = patch.plan;
  if (patch.status !== undefined) cleanPatch.status = patch.status;
  if (patch.monthlyFee !== undefined) cleanPatch.monthlyFee = clampNum(patch.monthlyFee, 0, SAAS_LIMITS.maxFee);
  if (patch.expiresAt !== undefined) cleanPatch.expiresAt = safeDate(patch.expiresAt);
  if (patch.featureStorefront !== undefined) cleanPatch.featureStorefront = Boolean(patch.featureStorefront);
  if (patch.featureWhatsapp !== undefined) cleanPatch.featureWhatsapp = Boolean(patch.featureWhatsapp);
  if (patch.featureOfflinePos !== undefined) cleanPatch.featureOfflinePos = Boolean(patch.featureOfflinePos);
  if (patch.featureBarcodePrint !== undefined) cleanPatch.featureBarcodePrint = Boolean(patch.featureBarcodePrint);
  if (patch.notes !== undefined) cleanPatch.notes = clampStr(patch.notes, SAAS_LIMITS.notes, '');

  try {
    await updateDoc(doc(db, 'saasTenants', tenantId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSaasTenantAdmin(tenantId: string): Promise<void> {
  const path = `saasTenants/${tenantId}`;
  try {
    await deleteDoc(doc(db, 'saasTenants', tenantId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface RecordSaasPaymentInput {
  tenant: SaasTenant;
  refNo: string;
  date: string;
  plan: SaasPlan;
  months: number;
  amount: number;
  paymentMethod: SaasPaymentMethod;
  status: SaasPaymentStatus;
  notes: string;
  recordedByUid: string;
  extendSubscription: boolean;
}

/**
 * Records a SaaS subscription payment and optionally renews/activates the tenant
 * atomically inside a single Firestore batch.
 */
export async function recordSaasPaymentAdmin(input: RecordSaasPaymentInput): Promise<{
  payment: SaasPayment;
  nextExpiresAt: string;
  nextStatus: SaasStatus;
  nextPlan: SaasPlan;
}> {
  const payId = makeSafeId('spay');
  const safeMonths = Math.max(1, Math.min(SAAS_LIMITS.maxMonths, Math.round(input.months) || 1));
  const safeAmount = clampNum(input.amount, 0.01, SAAS_LIMITS.maxAmount);
  const safeRef = clampStr(input.refNo, SAAS_LIMITS.refNo, `SUB-${Date.now().toString().slice(-5)}`);
  const payDate = safeDate(input.date);

  const paymentPayload = {
    tenantId: input.tenant.id,
    shopName: clampStr(input.tenant.shopName, SAAS_LIMITS.shopName, 'Retail Shop'),
    refNo: safeRef,
    date: payDate,
    plan: input.plan,
    months: safeMonths,
    amount: safeAmount,
    paymentMethod: input.paymentMethod,
    status: input.status,
    notes: clampStr(input.notes, SAAS_LIMITS.payNotes, ''),
    recordedBy: input.recordedByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Compute new expiry from whichever is later: today or current expiry
  const today = todayIso();
  const baseDate = input.tenant.expiresAt > today ? input.tenant.expiresAt : today;
  const nextExpiresAt =
    input.extendSubscription && input.status === 'Paid'
      ? addMonthsIso(baseDate, safeMonths)
      : input.tenant.expiresAt;
  const nextStatus: SaasStatus =
    input.extendSubscription && input.status === 'Paid' ? 'Active' : input.tenant.status;
  const nextPlan: SaasPlan =
    input.extendSubscription && input.status === 'Paid' ? input.plan : input.tenant.plan;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'saasPayments', payId), paymentPayload);
    if (input.extendSubscription && input.status === 'Paid') {
      batch.update(doc(db, 'saasTenants', input.tenant.id), {
        plan: nextPlan,
        status: nextStatus,
        expiresAt: nextExpiresAt,
        monthlyFee: clampNum(safeAmount / safeMonths, 0, SAAS_LIMITS.maxFee),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return {
      payment: { id: payId, ...paymentPayload, createdAt: null, updatedAt: null },
      nextExpiresAt,
      nextStatus,
      nextPlan,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `saasPayments/${payId}`);
  }
}

export async function deleteSaasPaymentAdmin(paymentId: string): Promise<void> {
  const path = `saasPayments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'saasPayments', paymentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addSuperAdminEntry(
  uid: string,
  email: string,
  addedByUid: string
): Promise<SaasAdminEntry> {
  const safeUid = uid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `admins/${safeUid}`;
  const payload = {
    email: clampStr(email, SAAS_LIMITS.email, '').toLowerCase(),
    addedBy: addedByUid,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'admins', safeUid), payload);
    return { id: safeUid, ...payload, createdAt: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeSuperAdminEntry(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
