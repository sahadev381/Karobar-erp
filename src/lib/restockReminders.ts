import { Product, Supplier, formatMoney, todayIso } from '../types/erp';
import { addDaysIso, formatBsCompactNe } from './nepaliDate';
import { normalizeNepalPhone } from './whatsapp';

export interface RestockReminderSettings {
  enabled: boolean;
  frequency: 'daily' | 'weekly' | 'manual';
  preferredTime: string; // HH:mm
  includeOutOfStockOnly: boolean;
  multiplier: number; // default 2 => target = reorderLevel * 2
  autoPromptOnOpen: boolean;
  customNote: string;
  language: 'ne' | 'en';
}

export const DEFAULT_RESTOCK_SETTINGS: RestockReminderSettings = {
  enabled: true,
  frequency: 'daily',
  preferredTime: '09:00',
  includeOutOfStockOnly: false,
  multiplier: 2,
  autoPromptOnOpen: true,
  customNote: '',
  language: 'ne',
};

export interface RestockReminderLog {
  id: string;
  sentAt: string; // ISO datetime
  sentDateAd: string; // YYYY-MM-DD
  supplierName: string;
  phone: string;
  itemCount: number;
  totalEstCost: number;
  poRef: string;
  itemsSummary: string;
}

export interface SupplierLowStockGroup {
  key: string;
  supplierName: string;
  supplier?: Supplier;
  phone: string;
  hasPhone: boolean;
  leadTimeDays: number;
  items: Product[];
  outOfStockCount: number;
}

export function getSuggestedOrderQty(product: Product, multiplier = 2): number {
  const safeMult = Math.max(1, multiplier);
  if (product.reorderLevel > 0) {
    return Math.max(1, Math.round(product.reorderLevel * safeMult - product.stockQty));
  }
  return product.stockQty <= 0 ? 10 : Math.max(1, 10 - Math.round(product.stockQty));
}

export function groupLowStockBySupplier(
  products: Product[],
  suppliers: Supplier[],
  includeOutOfStockOnly = false
): SupplierLowStockGroup[] {
  const supplierByLower = new Map<string, Supplier>();
  for (const s of suppliers) {
    supplierByLower.set(s.name.trim().toLowerCase(), s);
  }

  const groups = new Map<string, SupplierLowStockGroup>();
  for (const p of products) {
    const isLow = includeOutOfStockOnly ? p.stockQty <= 0 : p.stockQty <= p.reorderLevel;
    if (!isLow) continue;

    const rawSupName = p.supplierName.trim() || 'तोकिएको छैन (Unassigned)';
    const key = rawSupName.toLowerCase();
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(p);
      if (p.stockQty <= 0) existing.outOfStockCount += 1;
    } else {
      const matched = supplierByLower.get(key);
      const phone = matched?.phone?.trim() ?? '';
      groups.set(key, {
        key,
        supplierName: matched?.name || rawSupName,
        supplier: matched,
        phone,
        hasPhone: Boolean(normalizeNepalPhone(phone)),
        leadTimeDays: matched?.leadTimeDays ?? 3,
        items: [p],
        outOfStockCount: p.stockQty <= 0 ? 1 : 0,
      });
    }
  }

  return Array.from(groups.values()).sort((a, b) => {
    if (b.outOfStockCount !== a.outOfStockCount) return b.outOfStockCount - a.outOfStockCount;
    return b.items.length - a.items.length;
  });
}

export function buildItemizedPoReminderText(params: {
  shopName: string;
  supplierName: string;
  poRef: string;
  orderDateAd?: string;
  leadTimeDays?: number;
  items: { product: Product; orderQty: number }[];
  language?: 'ne' | 'en';
  customNote?: string;
}): string {
  const orderDate = params.orderDateAd || todayIso();
  const bsOrder = formatBsCompactNe(orderDate);
  const expectedAd =
    params.leadTimeDays && params.leadTimeDays > 0
      ? addDaysIso(orderDate, params.leadTimeDays)
      : null;
  const expectedBs = expectedAd ? formatBsCompactNe(expectedAd) : null;

  const lines = params.items.map((entry, idx) => {
    const { product: p, orderQty } = entry;
    const est = orderQty * p.costPrice;
    const urgency = p.stockQty <= 0 ? (params.language === 'en' ? ' [OUT OF STOCK]' : ' [स्टक सकियो]') : '';
    return `${idx + 1}. *${p.name}* (${p.sku})${urgency}\n   ${
      params.language === 'en' ? 'Current' : 'बाँकी'
    }: ${p.stockQty} ${p.unit} | ${
      params.language === 'en' ? 'Order Qty' : 'अर्डर परिमाण'
    }: *${orderQty} ${p.unit}*${p.costPrice > 0 ? ` (~${formatMoney(est, 'NPR')})` : ''}`;
  });

  const totalEst = params.items.reduce((sum, it) => sum + it.orderQty * it.product.costPrice, 0);

  if (params.language === 'en') {
    return [
      `Namaste *${params.supplierName}*,`,
      `Purchase Order Reminder from *${params.shopName}*`,
      `PO Ref: ${params.poRef}`,
      `Date: ${bsOrder} (${orderDate})`,
      expectedAd ? `Expected Delivery: ${expectedBs} (${expectedAd})` : '',
      '',
      '*Itemized Restock List:*',
      ...lines,
      '',
      totalEst > 0 ? `*Approx. Total: ${formatMoney(totalEst, 'NPR')}*` : '',
      params.customNote?.trim() ? `Note: ${params.customNote.trim()}` : '',
      'Please confirm current rates, availability, and dispatch time. Thank you!',
    ]
      .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
      .join('\n');
  }

  return [
    `नमस्ते *${params.supplierName}* ज्यू,`,
    `*${params.shopName}* बाट खरिद अर्डर रिमाइन्डर (Restock Alert)`,
    `PO नं.: ${params.poRef}`,
    `मिति: ${bsOrder} (${orderDate})`,
    expectedAd ? `अपेक्षित डेलिभरी: ${expectedBs} (${expectedAd})` : '',
    '',
    '*आवश्यक सामानहरूको विवरण:*',
    ...lines,
    '',
    totalEst > 0 ? `*अनुमानित जम्मा: ${formatMoney(totalEst, 'NPR')}*` : '',
    params.customNote?.trim() ? `नोट: ${params.customNote.trim()}` : '',
    'कृपया हालको दर, उपलब्धता र डेलिभरी समय पुष्टि गरिदिनुहोस्। धन्यवाद!',
  ]
    .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
    .join('\n');
}

export function buildItemizedPoWhatsAppHref(params: {
  phone?: string;
  text: string;
}): string {
  const digits = normalizeNepalPhone(params.phone);
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(params.text)}`
    : `https://wa.me/?text=${encodeURIComponent(params.text)}`;
}

export function getLastReminderForSupplier(
  supplierName: string,
  logs: RestockReminderLog[]
): RestockReminderLog | undefined {
  const key = supplierName.trim().toLowerCase();
  return logs.find((l) => l.supplierName.trim().toLowerCase() === key);
}

export function isSupplierReminderDue(
  supplierName: string,
  settings: RestockReminderSettings,
  logs: RestockReminderLog[],
  today = todayIso()
): boolean {
  if (!settings.enabled) return false;
  if (settings.frequency === 'manual') return false;
  const last = getLastReminderForSupplier(supplierName, logs);
  if (!last) return true;
  if (settings.frequency === 'daily') {
    return last.sentDateAd !== today;
  }
  // weekly: 7+ days since last reminder
  const lastMs = Date.parse(`${last.sentDateAd}T00:00:00Z`);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(lastMs) || Number.isNaN(todayMs)) return true;
  const diffDays = Math.floor((todayMs - lastMs) / 86400000);
  return diffDays >= 7;
}

const SETTINGS_KEY = (uid: string) => `ledgersheet_restock_settings_v1_${uid}`;
const LOGS_KEY = (uid: string) => `ledgersheet_restock_logs_v1_${uid}`;

export function loadRestockSettings(uid: string): RestockReminderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY(uid));
    if (!raw) return DEFAULT_RESTOCK_SETTINGS;
    return { ...DEFAULT_RESTOCK_SETTINGS, ...(JSON.parse(raw) as Partial<RestockReminderSettings>) };
  } catch {
    return DEFAULT_RESTOCK_SETTINGS;
  }
}

export function saveRestockSettings(uid: string, settings: RestockReminderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY(uid), JSON.stringify(settings));
  } catch {
    // Ignore quota issues
  }
}

export function loadRestockLogs(uid: string): RestockReminderLog[] {
  try {
    const raw = localStorage.getItem(LOGS_KEY(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RestockReminderLog[]) : [];
  } catch {
    return [];
  }
}

export function saveRestockLogs(uid: string, logs: RestockReminderLog[]): void {
  try {
    localStorage.setItem(LOGS_KEY(uid), JSON.stringify(logs.slice(0, 100)));
  } catch {
    // Ignore quota issues
  }
}
