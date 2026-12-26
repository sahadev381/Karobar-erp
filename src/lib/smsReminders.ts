import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Customer, Sale, formatMoney, makeSafeId, todayIso } from '../types/erp';
import { OperationType, auth, db, handleFirestoreError } from './firebase';
import { formatBsCompactNe } from './nepaliDate';

export type SmsProviderPref = 'auto' | 'sparrow' | 'twilio';
export type SmsLogProvider = 'sparrow' | 'twilio' | 'manual_sms' | 'whatsapp' | 'none';
export type SmsLogStatus = 'sent' | 'failed' | 'unconfigured' | 'manual';
export type SmsMessageLang = 'roman_ne' | 'ne' | 'en';

export interface SmsReminderSettings {
  enabled: boolean;
  provider: SmsProviderPref;
  overdueThresholdDays: number;
  minBalanceDue: number;
  cooldownDays: number;
  autoPromptOnOpen: boolean;
  language: SmsMessageLang;
  paymentNote: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_SMS_SETTINGS: SmsReminderSettings = {
  enabled: true,
  provider: 'auto',
  overdueThresholdDays: 7,
  minBalanceDue: 500,
  cooldownDays: 7,
  autoPromptOnOpen: true,
  language: 'roman_ne',
  paymentNote: '',
};

export interface SmsReminderLog {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  phone: string;
  amountDue: number;
  daysOverdue: number;
  sentDateAd: string;
  provider: SmsLogProvider;
  status: SmsLogStatus;
  providerRef: string;
  error: string;
  messagePreview: string;
  createdAt?: Timestamp | null;
}

export interface SmsGatewayStatus {
  sparrowConfigured: boolean;
  twilioConfigured: boolean;
  sparrowIdentity: string;
  twilioFrom: string;
  defaultProvider: 'sparrow' | 'twilio' | 'none';
}

export interface SmsSendRecipientResult {
  customerId: string;
  phone: string;
  provider: 'sparrow' | 'twilio' | 'none';
  status: 'sent' | 'failed' | 'unconfigured';
  providerRef: string;
  error: string;
}

export interface SmsSendBatchResponse {
  provider: 'sparrow' | 'twilio' | 'none';
  configured: boolean;
  sentCount: number;
  failedCount: number;
  unconfiguredCount: number;
  results: SmsSendRecipientResult[];
}

export interface OverdueCustomerItem {
  customer: Customer;
  phone: string;
  hasValidPhone: boolean;
  balanceDue: number;
  oldestDueDateAd: string;
  oldestInvoiceNo: string;
  daysOverdue: number;
  lastSentLog?: SmsReminderLog;
  daysSinceLastSent: number | null;
  inCooldown: boolean;
  meetsThreshold: boolean;
  isEligibleNow: boolean;
  urgency: 'critical' | 'overdue' | 'upcoming';
}

export function isValidSmsPhone(phone?: string): boolean {
  if (!phone) return false;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^9[678]\d{8}$/.test(digits)) return true;
  if (digits.length === 13 && digits.startsWith('977') && /^9[678]\d{8}$/.test(digits.slice(3))) {
    return true;
  }
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) return true;
  return false;
}

export function daysBetweenIso(fromAd: string, toAd: string): number {
  const fromMs = Date.parse(`${fromAd}T00:00:00Z`);
  const toMs = Date.parse(`${toAd}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.max(0, Math.floor((toMs - fromMs) / 86_400_000));
}

function getCustomerCreatedDateAd(customer: Customer): string {
  try {
    if (customer.createdAt && typeof customer.createdAt.toDate === 'function') {
      const d = customer.createdAt.toDate();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  } catch {
    // Fallback below
  }
  return todayIso();
}

export function computeOverdueCustomers(
  customers: Customer[],
  sales: Sale[],
  logs: SmsReminderLog[],
  settings: SmsReminderSettings,
  today = todayIso()
): OverdueCustomerItem[] {
  // Oldest pending/partial sale per customer name (case-insensitive)
  const oldestPendingByCustomer = new Map<string, { date: string; invoiceNo: string }>();
  const oldestAnyByCustomer = new Map<string, { date: string; invoiceNo: string }>();

  for (const s of sales) {
    if (s.status === 'Voided') continue;
    const key = s.customerName.trim().toLowerCase();
    if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) continue;

    const prevAny = oldestAnyByCustomer.get(key);
    if (!prevAny || s.date < prevAny.date) {
      oldestAnyByCustomer.set(key, { date: s.date, invoiceNo: s.invoiceNo });
    }

    if (s.status === 'Pending' || s.status === 'Partial') {
      const prevPend = oldestPendingByCustomer.get(key);
      if (!prevPend || s.date < prevPend.date) {
        oldestPendingByCustomer.set(key, { date: s.date, invoiceNo: s.invoiceNo });
      }
    }
  }

  // Latest successfully sent/manual reminder log per customer
  const lastLogById = new Map<string, SmsReminderLog>();
  const lastLogByName = new Map<string, SmsReminderLog>();
  for (const l of logs) {
    if (l.status !== 'sent' && l.status !== 'manual') continue;
    if (l.customerId && !lastLogById.has(l.customerId)) {
      lastLogById.set(l.customerId, l);
    }
    const nameKey = l.customerName.trim().toLowerCase();
    if (nameKey && !lastLogByName.has(nameKey)) {
      lastLogByName.set(nameKey, l);
    }
  }

  const items: OverdueCustomerItem[] = [];
  for (const c of customers) {
    if (c.balanceDue <= 0) continue;
    const nameKey = c.name.trim().toLowerCase();
    const pendingInfo = oldestPendingByCustomer.get(nameKey);
    const fallbackSale = oldestAnyByCustomer.get(nameKey);
    const oldestDueDateAd =
      pendingInfo?.date || fallbackSale?.date || getCustomerCreatedDateAd(c);
    const oldestInvoiceNo = pendingInfo?.invoiceNo || fallbackSale?.invoiceNo || '';
    const daysOverdue = daysBetweenIso(oldestDueDateAd, today);

    const lastSentLog = lastLogById.get(c.id) || lastLogByName.get(nameKey);
    const daysSinceLastSent = lastSentLog
      ? daysBetweenIso(lastSentLog.sentDateAd, today)
      : null;
    const inCooldown =
      daysSinceLastSent !== null && daysSinceLastSent < Math.max(1, settings.cooldownDays);

    const meetsThreshold =
      daysOverdue >= Math.max(0, settings.overdueThresholdDays) &&
      c.balanceDue >= Math.max(0, settings.minBalanceDue);

    const phone = c.phone?.trim() || '';
    const hasValidPhone = isValidSmsPhone(phone);
    const isEligibleNow = settings.enabled && meetsThreshold && hasValidPhone && !inCooldown;

    const urgency: OverdueCustomerItem['urgency'] =
      daysOverdue >= 30 ? 'critical' : meetsThreshold ? 'overdue' : 'upcoming';

    items.push({
      customer: c,
      phone,
      hasValidPhone,
      balanceDue: c.balanceDue,
      oldestDueDateAd,
      oldestInvoiceNo,
      daysOverdue,
      lastSentLog,
      daysSinceLastSent,
      inCooldown,
      meetsThreshold,
      isEligibleNow,
      urgency,
    });
  }

  return items.sort((a, b) => {
    if (a.isEligibleNow !== b.isEligibleNow) return a.isEligibleNow ? -1 : 1;
    if (b.daysOverdue !== a.daysOverdue) return b.daysOverdue - a.daysOverdue;
    return b.balanceDue - a.balanceDue;
  });
}

export function buildKhataSmsMessage(params: {
  shopName: string;
  customerName: string;
  amountDue: number;
  daysOverdue: number;
  oldestDueDateAd?: string;
  language: SmsMessageLang;
  paymentNote?: string;
}): string {
  const amt = formatMoney(params.amountDue, 'NPR').replace(/\.00$/, '');
  const note = params.paymentNote?.trim();
  const bsDate = params.oldestDueDateAd ? formatBsCompactNe(params.oldestDueDateAd) : '';

  if (params.language === 'en') {
    const parts = [
      `Dear ${params.customerName}, reminder from ${params.shopName}: your overdue khata balance is ${amt}`,
    ];
    if (params.daysOverdue > 0) {
      parts[0] += ` (${params.daysOverdue}d overdue).`;
    } else {
      parts[0] += '.';
    }
    if (note) parts.push(`Pay via: ${note}`);
    parts.push('Please settle soon. Thank you!');
    return parts.join(' ').slice(0, 480);
  }

  if (params.language === 'ne') {
    const age = params.daysOverdue > 0 ? ` (${params.daysOverdue} दिन बाँकी${bsDate ? `, ${bsDate}` : ''})` : '';
    const parts = [
      `नमस्ते ${params.customerName} ज्यू, ${params.shopName} बाट सम्झना: तपाईंको बाँकी उधारो ${amt}${age} छ।`,
    ];
    if (note) parts.push(`भुक्तानी: ${note}`);
    parts.push('कृपया छिटो भुक्तानी गरिदिनुहोस्। धन्यवाद!');
    return parts.join(' ').slice(0, 480);
  }

  // roman_ne (GSM-7 friendly -> fits in 1 single SMS segment for lowest cost on SparrowSMS/Twilio)
  const age = params.daysOverdue > 0 ? ` (${params.daysOverdue} din baki)` : '';
  const parts = [
    `Namaste ${params.customerName} ji, ${params.shopName} bata samjhana: Tapai ko baki udhaaro ${amt}${age} cha.`,
  ];
  if (note) parts.push(`Pay: ${note}.`);
  parts.push('Kripaya chhito bhuktani garnuhola. Dhanyabad!');
  return parts.join(' ').slice(0, 480);
}

export function estimateSmsSegments(text: string): {
  chars: number;
  isUnicode: boolean;
  segments: number;
  perSegment: number;
} {
  const chars = text.length;
  // Detect non-ASCII / Devanagari characters that force UCS-2 (70 chars/segment)
  const isUnicode = /[^\u0000-\u007F]/.test(text);
  const perSegment = isUnicode ? 70 : 160;
  const multiSegment = isUnicode ? 67 : 153;
  if (chars === 0) return { chars: 0, isUnicode, segments: 0, perSegment };
  if (chars <= perSegment) return { chars, isUnicode, segments: 1, perSegment };
  return {
    chars,
    isUnicode,
    segments: Math.ceil(chars / multiSegment),
    perSegment,
  };
}

// ---- Firestore Persistence ----

function smsSettingsDocRef(uid: string) {
  return doc(db, 'users', uid, 'settings', 'smsReminderSettings');
}

function smsLogsCol(uid: string) {
  return collection(db, 'users', uid, 'smsLogs');
}

export async function fetchSmsSettings(uid: string): Promise<SmsReminderSettings> {
  const ref = smsSettingsDocRef(uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return DEFAULT_SMS_SETTINGS;
    const d = snap.data() as Partial<SmsReminderSettings>;
    return {
      enabled: typeof d.enabled === 'boolean' ? d.enabled : DEFAULT_SMS_SETTINGS.enabled,
      provider:
        d.provider === 'sparrow' || d.provider === 'twilio' || d.provider === 'auto'
          ? d.provider
          : DEFAULT_SMS_SETTINGS.provider,
      overdueThresholdDays:
        typeof d.overdueThresholdDays === 'number' && d.overdueThresholdDays >= 0
          ? Math.min(365, Math.round(d.overdueThresholdDays))
          : DEFAULT_SMS_SETTINGS.overdueThresholdDays,
      minBalanceDue:
        typeof d.minBalanceDue === 'number' && d.minBalanceDue >= 0
          ? Math.min(10_000_000, d.minBalanceDue)
          : DEFAULT_SMS_SETTINGS.minBalanceDue,
      cooldownDays:
        typeof d.cooldownDays === 'number' && d.cooldownDays >= 1
          ? Math.min(90, Math.round(d.cooldownDays))
          : DEFAULT_SMS_SETTINGS.cooldownDays,
      autoPromptOnOpen:
        typeof d.autoPromptOnOpen === 'boolean'
          ? d.autoPromptOnOpen
          : DEFAULT_SMS_SETTINGS.autoPromptOnOpen,
      language:
        d.language === 'ne' || d.language === 'en' || d.language === 'roman_ne'
          ? d.language
          : DEFAULT_SMS_SETTINGS.language,
      paymentNote:
        typeof d.paymentNote === 'string' ? d.paymentNote.slice(0, 120) : '',
      updatedAt: d.updatedAt ?? null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, ref.path);
  }
}

export async function saveSmsSettings(
  uid: string,
  next: SmsReminderSettings
): Promise<SmsReminderSettings> {
  const ref = smsSettingsDocRef(uid);
  const payload = {
    ownerId: uid,
    enabled: Boolean(next.enabled),
    provider: next.provider,
    overdueThresholdDays: Math.max(0, Math.min(365, Math.round(next.overdueThresholdDays || 0))),
    minBalanceDue: Math.max(0, Math.min(10_000_000, Number(next.minBalanceDue) || 0)),
    cooldownDays: Math.max(1, Math.min(90, Math.round(next.cooldownDays || 7))),
    autoPromptOnOpen: Boolean(next.autoPromptOnOpen),
    language: next.language,
    paymentNote: (next.paymentNote || '').trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(ref, payload);
    return {
      ...next,
      overdueThresholdDays: payload.overdueThresholdDays,
      minBalanceDue: payload.minBalanceDue,
      cooldownDays: payload.cooldownDays,
      paymentNote: payload.paymentNote,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ref.path);
  }
}

export async function fetchSmsLogs(uid: string): Promise<SmsReminderLog[]> {
  const colRef = smsLogsCol(uid);
  try {
    const q = query(colRef, where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SmsReminderLog, 'id'>),
    }));
    return items.sort((a, b) => {
      const aMs =
        a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const bMs =
        b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      if (bMs !== aMs) return bMs - aMs;
      return b.sentDateAd.localeCompare(a.sentDateAd);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colRef.path);
  }
}

export interface CreateSmsLogInput {
  customerId: string;
  customerName: string;
  phone: string;
  amountDue: number;
  daysOverdue: number;
  sentDateAd?: string;
  provider: SmsLogProvider;
  status: SmsLogStatus;
  providerRef?: string;
  error?: string;
  messagePreview: string;
}

export async function recordSmsLogs(
  uid: string,
  entries: CreateSmsLogInput[]
): Promise<SmsReminderLog[]> {
  if (entries.length === 0) return [];
  const colRef = smsLogsCol(uid);
  try {
    const batch = writeBatch(db);
    const created: SmsReminderLog[] = [];
    const today = todayIso();

    for (const entry of entries.slice(0, 50)) {
      const id = makeSafeId('sms');
      const ref = doc(colRef, id);
      const docData = {
        ownerId: uid,
        customerId: (entry.customerId || '').slice(0, 128),
        customerName: (entry.customerName || 'Customer').trim().slice(0, 100),
        phone: (entry.phone || '').slice(0, 30),
        amountDue: Math.max(0, Math.min(100_000_000, Number(entry.amountDue) || 0)),
        daysOverdue: Math.max(0, Math.min(3650, Math.round(entry.daysOverdue || 0))),
        sentDateAd:
          entry.sentDateAd && /^\d{4}-\d{2}-\d{2}$/.test(entry.sentDateAd)
            ? entry.sentDateAd
            : today,
        provider: entry.provider,
        status: entry.status,
        providerRef: (entry.providerRef || '').slice(0, 80),
        error: (entry.error || '').slice(0, 200),
        messagePreview: (entry.messagePreview || '-').trim().slice(0, 480) || '-',
        createdAt: serverTimestamp(),
      };
      batch.set(ref, docData);
      created.push({
        id,
        ...docData,
        createdAt: Timestamp.now(),
      });
    }

    await batch.commit();
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, colRef.path);
  }
}

export async function deleteSmsLog(uid: string, logId: string): Promise<void> {
  const ref = doc(db, 'users', uid, 'smsLogs', logId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, ref.path);
  }
}

export async function clearAllSmsLogs(uid: string, logIds: string[]): Promise<void> {
  if (logIds.length === 0) return;
  const colRef = smsLogsCol(uid);
  try {
    // Delete in batches of 100 to stay well within Firestore batch limits
    for (let i = 0; i < logIds.length; i += 100) {
      const batch = writeBatch(db);
      for (const id of logIds.slice(i, i + 100)) {
        batch.delete(doc(colRef, id));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, colRef.path);
  }
}

// ---- Authenticated Backend SMS API Client ----

async function getBearerHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchSmsGatewayStatus(): Promise<SmsGatewayStatus> {
  try {
    const headers = await getBearerHeader();
    const res = await fetch('/api/sms/status', {
      method: 'GET',
      headers,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as SmsGatewayStatus;
  } catch {
    return {
      sparrowConfigured: false,
      twilioConfigured: false,
      sparrowIdentity: '',
      twilioFrom: '',
      defaultProvider: 'none',
    };
  }
}

export async function dispatchSmsReminders(params: {
  provider: SmsProviderPref;
  recipients: {
    customerId: string;
    customerName: string;
    phone: string;
    message: string;
    amountDue: number;
  }[];
}): Promise<SmsSendBatchResponse> {
  const headers = await getBearerHeader();
  const res = await fetch('/api/sms/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      provider: params.provider,
      recipients: params.recipients.slice(0, 25),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      typeof data.error === 'string' ? data.error : `SMS request failed (${res.status}).`
    );
  }
  return data as unknown as SmsSendBatchResponse;
}
