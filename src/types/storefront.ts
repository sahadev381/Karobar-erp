import { Timestamp } from 'firebase/firestore';
import { BillTemplate, PriceTier } from './erp';

export type StorefrontThemePreset = 'minimal' | 'market' | 'boutique';
export type StorefrontFontStyle = 'sans' | 'editorial';
export type StorefrontBlockType =
  | 'announcement'
  | 'hero'
  | 'categories'
  | 'products'
  | 'story'
  | 'trust'
  | 'contact';

export type OnlineOrderPaymentMethod = 'COD' | 'Fonepay QR' | 'eSewa' | 'Khalti';
export type OnlineOrderStatus = 'New' | 'Confirmed' | 'Packed' | 'Delivered' | 'Cancelled';

export const STOREFRONT_ORDER_STATUSES: OnlineOrderStatus[] = [
  'New',
  'Confirmed',
  'Packed',
  'Delivered',
  'Cancelled',
];

export const STOREFRONT_PAYMENT_METHODS: OnlineOrderPaymentMethod[] = [
  'COD',
  'Fonepay QR',
  'eSewa',
  'Khalti',
];

export const STOREFRONT_LIMITS = {
  slugMin: 3,
  slugMax: 48,
  slugPattern: /^[a-z0-9][a-z0-9-]*[a-z0-9]$/,
  shopNameMax: 100,
  taglineMax: 160,
  textShortMax: 120,
  textMediumMax: 240,
  textLongMax: 800,
  phoneMax: 30,
  addressMax: 200,
  emailMax: 120,
  colorPattern: /^#[0-9a-fA-F]{6}$/,
  maxBlocks: 16,
  maxBannerChars: 120000,
  maxProductImageChars: 42000,
  maxOrderItems: 50,
  maxDeliveryAreas: 12,
  maxHiddenIds: 300,
  maxFeaturedIds: 60,
  maxPaymentRefLen: 80,
  maxOrderNotesLen: 300,
  maxOrderLandmarkLen: 240,
};

export interface StorefrontBlockContent {
  // Announcement
  message?: string;
  // Hero
  headline?: string;
  subtitle?: string;
  ctaLabel?: string;
  imageDataUrl?: string;
  heroLayout?: 'split' | 'centered';
  // Categories
  title?: string;
  // Products
  columns?: 2 | 3 | 4;
  showSearch?: boolean;
  showFeaturedOnly?: boolean;
  // Story
  body?: string;
  // Trust
  items?: string[];
  // Contact
  hours?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
}

export interface StorefrontBlock {
  id: string;
  type: StorefrontBlockType;
  visible: boolean;
  content: StorefrontBlockContent;
}

export interface StorefrontPaymentConfig {
  cod: boolean;
  fonepayQr: boolean;
  esewa: boolean;
  khalti: boolean;
  qrPaymentId: string;
  qrLabel: string;
}

export interface StorefrontDraft {
  ownerId: string;
  slug: string;
  isPublished: boolean;
  shopName: string;
  tagline: string;
  themePreset: StorefrontThemePreset;
  fontStyle: StorefrontFontStyle;
  accentColor: string;
  priceTier: PriceTier;
  showOutOfStock: boolean;
  allowWhatsappOrder: boolean;
  whatsappNumber: string;
  deliveryFee: number;
  freeDeliveryAbove: number;
  deliveryAreas: string[];
  paymentConfig: StorefrontPaymentConfig;
  blocks: StorefrontBlock[];
  hiddenProductIds: string[];
  featuredProductIds: string[];
  productDescriptions: Record<string, string>;
  lastSyncedCount?: number;
  publishedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PublicStorefrontConfig {
  ownerId: string;
  slug: string;
  isPublished: boolean;
  shopName: string;
  tagline: string;
  themePreset: StorefrontThemePreset;
  fontStyle: StorefrontFontStyle;
  accentColor: string;
  showOutOfStock: boolean;
  allowWhatsappOrder: boolean;
  whatsappNumber: string;
  deliveryFee: number;
  freeDeliveryAbove: number;
  deliveryAreas: string[];
  paymentConfig: StorefrontPaymentConfig;
  blocks: StorefrontBlock[];
  publishedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PublicCatalogItem {
  id: string;
  productId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  compareAtPrice: number;
  inStock: boolean;
  stockQty: number;
  imageDataUrl: string;
  shortDescription: string;
  featured: boolean;
  updatedAt?: Timestamp | null;
}

export interface OnlineOrderItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OnlineOrder {
  id: string;
  ownerId: string;
  orderNo: string;
  dateAd: string;
  dateBs: string;
  status: OnlineOrderStatus;
  customerName: string;
  customerPhone: string;
  deliveryArea: string;
  addressLandmark: string;
  notes: string;
  paymentMethod: OnlineOrderPaymentMethod;
  paymentRef: string;
  items: OnlineOrderItem[];
  subtotal: number;
  deliveryFee: number;
  discount?: number;
  couponCode?: string;
  total: number;
  linkedSaleId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StorefrontCartItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  unitPrice: number;
  imageDataUrl: string;
  maxQty: number;
  qty: number;
}

export const BLOCK_CATALOG: {
  type: StorefrontBlockType;
  label: string;
  description: string;
}[] = [
  { type: 'announcement', label: 'Announcement Bar', description: 'Slim top strip for delivery or shop notice' },
  { type: 'hero', label: 'Hero Banner', description: 'Main headline, banner photo, and Shop Now CTA' },
  { type: 'categories', label: 'Category Strip', description: 'Quick filter tabs built from your product categories' },
  { type: 'products', label: 'Featured Products', description: 'Live product grid synced from Inventory' },
  { type: 'story', label: 'Shop Story', description: 'Short note about your store and quality promise' },
  { type: 'trust', label: 'Trust & Payments', description: 'Delivery speed, COD, and Nepal wallet badges' },
  { type: 'contact', label: 'Contact & Hours', description: 'Address, opening hours, phone, and WhatsApp link' },
];

export const ACCENT_SWATCHES = [
  { hex: '#107c41', name: 'Emerald' },
  { hex: '#0f172a', name: 'Slate' },
  { hex: '#1d4ed8', name: 'Cobalt' },
  { hex: '#9f1239', name: 'Crimson' },
  { hex: '#b45309', name: 'Amber' },
  { hex: '#0f766e', name: 'Teal' },
];

export function slugifyShopName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, STOREFRONT_LIMITS.slugMax);
  if (cleaned.length >= STOREFRONT_LIMITS.slugMin) return cleaned;
  return 'my-retail-shop';
}

export function createBlockId(type: StorefrontBlockType): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${type}-${rand}`;
}

export function createDefaultBlock(
  type: StorefrontBlockType,
  shopName: string,
  billTemplate?: BillTemplate
): StorefrontBlock {
  switch (type) {
    case 'announcement':
      return {
        id: createBlockId(type),
        type,
        visible: true,
        content: {
          message: 'Same-day delivery available inside valley · Free delivery above NRS 2,000',
        },
      };
    case 'hero':
      return {
        id: createBlockId(type),
        type,
        visible: true,
        content: {
          headline: `Quality essentials from ${shopName}`,
          subtitle: 'Browse live store stock, order online in seconds, and pay via COD or QR.',
          ctaLabel: 'Shop Now',
          imageDataUrl: '',
          heroLayout: 'split',
        },
      };
    case 'categories':
      return {
        id: createBlockId(type),
        type,
        visible: true,
        content: {
          title: 'Shop by Category',
        },
      };
    case 'products':
      return {
        id: createBlockId(type),
        type,
        visible: true,
        content: {
          title: 'Featured Products',
          columns: 3,
          showSearch: true,
          showFeaturedOnly: false,
        },
      };
    case 'story':
      return {
        id: createBlockId(type),
        type,
        visible: true,
        content: {
          title: 'About Our Shop',
          body: 'We source fresh, reliable everyday products directly from trusted suppliers and verify every order before dispatch.',
        },
      };
    case 'trust':
      return {
        id: createBlockId(type),
        type,
        visible: true,
        content: {
          items: ['Same-Day Dispatch', 'eSewa & Khalti', 'Fonepay QR', 'Cash on Delivery'],
        },
      };
    case 'contact':
      return {
        id: createBlockId(type),
        type,
        visible: true,
        content: {
          title: 'Visit or Contact Us',
          hours: 'Sun – Fri: 7:30 AM – 8:30 PM',
          address: billTemplate?.address || 'Kathmandu, Nepal',
          phone: billTemplate?.phone || '',
          whatsapp: billTemplate?.phone || '',
          email: billTemplate?.email || '',
        },
      };
  }
}

export function createDefaultStorefrontDraft(
  ownerId: string,
  shopName: string,
  billTemplate?: BillTemplate
): StorefrontDraft {
  const safeName = shopName.trim() || 'My Retail Shop';
  return {
    ownerId,
    slug: `${slugifyShopName(safeName)}-${ownerId.slice(0, 4).toLowerCase()}`,
    isPublished: false,
    shopName: safeName,
    tagline: billTemplate?.tagline || 'Fresh essentials delivered to your doorstep',
    themePreset: 'minimal',
    fontStyle: 'sans',
    accentColor: STOREFRONT_LIMITS.colorPattern.test(billTemplate?.accentColor || '')
      ? billTemplate!.accentColor
      : '#107c41',
    priceTier: 'retail',
    showOutOfStock: false,
    allowWhatsappOrder: true,
    whatsappNumber: billTemplate?.phone || '',
    deliveryFee: 100,
    freeDeliveryAbove: 2000,
    deliveryAreas: ['Kathmandu', 'Lalitpur', 'Bhaktapur', 'Outside Valley'],
    paymentConfig: {
      cod: true,
      fonepayQr: true,
      esewa: true,
      khalti: true,
      qrPaymentId: billTemplate?.qrPaymentId || '',
      qrLabel: billTemplate?.qrLabel || 'Scan to Pay (Fonepay / eSewa / Khalti)',
    },
    blocks: [
      createDefaultBlock('announcement', safeName, billTemplate),
      createDefaultBlock('hero', safeName, billTemplate),
      createDefaultBlock('categories', safeName, billTemplate),
      createDefaultBlock('products', safeName, billTemplate),
      createDefaultBlock('trust', safeName, billTemplate),
      createDefaultBlock('contact', safeName, billTemplate),
    ],
    hiddenProductIds: [],
    featuredProductIds: [],
    productDescriptions: {},
    lastSyncedCount: 0,
    publishedAt: null,
    updatedAt: null,
  };
}

export function getShareableStorefrontUrl(slug: string): string {
  if (typeof window === 'undefined') return `/?shop=${encodeURIComponent(slug)}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('shop', slug);
  return url.toString();
}

export interface OrderTrackingInfo {
  id: string;
  ownerId: string;
  orderNo: string;
  phoneLast4: string;
  status: OnlineOrderStatus;
  dateAd: string;
  dateBs: string;
  deliveryArea: string;
  paymentMethod: OnlineOrderPaymentMethod;
  subtotal: number;
  deliveryFee: number;
  total: number;
  itemCount: number;
  itemsSummary: string[];
  linkedSaleId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function normalizePhoneLast4(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '');
  return digits.slice(-4);
}

export function makeTrackingId(rawOrderNo: string, rawPhone: string): string {
  const cleanOrder = String(rawOrderNo || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '');
  const last4 = normalizePhoneLast4(rawPhone);
  if (!cleanOrder || last4.length !== 4) return '';
  return `${cleanOrder}_${last4}`;
}

export type CouponType = 'percent' | 'fixed';

export interface StorefrontCoupon {
  id: string;
  ownerId: string;
  code: string;
  type: CouponType;
  value: number;
  minOrder: number;
  active: boolean;
  expiresAt: string;
  updatedAt?: Timestamp | null;
}

export function normalizeCouponCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .slice(0, 24);
}

export function computeCouponDiscount(coupon: StorefrontCoupon, subtotal: number): number {
  if (!coupon.active || subtotal <= 0) return 0;
  if (subtotal < coupon.minOrder) return 0;
  const raw = coupon.type === 'percent' ? (subtotal * coupon.value) / 100 : coupon.value;
  return Math.max(0, Math.min(subtotal, Math.round(raw * 100) / 100));
}
