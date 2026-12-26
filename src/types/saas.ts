import { Timestamp } from 'firebase/firestore';

export type SaasPlan = 'Trial' | 'Starter' | 'Pro' | 'Enterprise';
export type SaasStatus = 'Active' | 'Trial' | 'Suspended' | 'Expired';
export type SaasPaymentMethod = 'eSewa' | 'Khalti' | 'Fonepay QR' | 'Bank Transfer' | 'Cash';
export type SaasPaymentStatus = 'Paid' | 'Pending' | 'Refunded';

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'nirsana3854@gmail.com';

export const SAAS_PLANS: {
  id: SaasPlan;
  labelNe: string;
  labelEn: string;
  defaultMonthlyFee: number;
  descNe: string;
  descEn: string;
}[] = [
  {
    id: 'Trial',
    labelNe: 'परीक्षण (Trial)',
    labelEn: 'Trial',
    defaultMonthlyFee: 0,
    descNe: '१४ दिन निःशुल्क सबै सुविधा',
    descEn: '14-day free trial with full features',
  },
  {
    id: 'Starter',
    labelNe: 'स्टार्टर (Starter)',
    labelEn: 'Starter',
    defaultMonthlyFee: 500,
    descNe: 'POS, स्टक, बिलिङ र डेबुक',
    descEn: 'POS, inventory, invoicing & daybook',
  },
  {
    id: 'Pro',
    labelNe: 'प्रो (Pro)',
    labelEn: 'Pro',
    defaultMonthlyFee: 1200,
    descNe: 'अनलाइन स्टोरफ्रन्ट, WhatsApp रिमाइन्डर र बारकोड',
    descEn: 'Web storefront, WhatsApp alerts & barcode labels',
  },
  {
    id: 'Enterprise',
    labelNe: 'इन्टरप्राइज',
    labelEn: 'Enterprise',
    defaultMonthlyFee: 2500,
    descNe: 'बहु-शाखा प्राथमिकता समर्थन र सबै सुविधा',
    descEn: 'Priority support & full multi-feature access',
  },
];

export const SAAS_STATUSES: SaasStatus[] = ['Active', 'Trial', 'Suspended', 'Expired'];

export const SAAS_PAYMENT_METHODS: SaasPaymentMethod[] = [
  'eSewa',
  'Khalti',
  'Fonepay QR',
  'Bank Transfer',
  'Cash',
];

export const SAAS_PAYMENT_STATUSES: SaasPaymentStatus[] = ['Paid', 'Pending', 'Refunded'];

export const SAAS_LIMITS = {
  shopName: 100,
  email: 120,
  phone: 30,
  slug: 48,
  notes: 300,
  refNo: 40,
  payNotes: 240,
  maxFee: 1000000,
  maxAmount: 10000000,
  maxMonths: 36,
} as const;

export interface SaasTenant {
  id: string;
  ownerId: string;
  shopName: string;
  ownerEmail: string;
  ownerPhone: string;
  storefrontSlug: string;
  plan: SaasPlan;
  status: SaasStatus;
  monthlyFee: number;
  expiresAt: string; // YYYY-MM-DD
  featureStorefront: boolean;
  featureWhatsapp: boolean;
  featureOfflinePos: boolean;
  featureBarcodePrint: boolean;
  skuCount: number;
  invoiceCount: number;
  lastActiveAt: string; // YYYY-MM-DD
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SaasPayment {
  id: string;
  tenantId: string;
  shopName: string;
  refNo: string;
  date: string; // YYYY-MM-DD
  plan: SaasPlan;
  months: number;
  amount: number;
  paymentMethod: SaasPaymentMethod;
  status: SaasPaymentStatus;
  notes: string;
  recordedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SaasAdminEntry {
  id: string;
  email: string;
  addedBy: string;
  createdAt?: Timestamp | null;
}

export function addDaysIso(baseIso: string, days: number): string {
  const parts = baseIso.split('-').map(Number);
  const d =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addMonthsIso(baseIso: string, months: number): string {
  const parts = baseIso.split('-').map(Number);
  const d =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  d.setMonth(d.getMonth() + Math.max(1, Math.round(months)));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function daysUntilIso(dateIso: string): number {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function getDefaultMonthlyFee(plan: SaasPlan): number {
  return SAAS_PLANS.find((p) => p.id === plan)?.defaultMonthlyFee ?? 0;
}
