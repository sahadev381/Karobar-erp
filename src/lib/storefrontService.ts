import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BillTemplate,
  getProductPriceForTier,
  Product,
  todayIso,
} from '../types/erp';
import { formatBsShort } from './nepaliDate';
import {
  CouponType,
  createDefaultStorefrontDraft,
  makeTrackingId,
  normalizeCouponCode,
  normalizePhoneLast4,
  OnlineOrder,
  OnlineOrderItem,
  OnlineOrderPaymentMethod,
  OnlineOrderStatus,
  OrderTrackingInfo,
  PublicCatalogItem,
  PublicStorefrontConfig,
  STOREFRONT_LIMITS,
  StorefrontBlock,
  StorefrontCoupon,
  StorefrontDraft,
} from '../types/storefront';

function trimStr(val: string | undefined | null, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function clampNum(val: number | undefined | null, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

function sanitizeBlocks(blocks: StorefrontBlock[]): StorefrontBlock[] {
  return blocks.slice(0, STOREFRONT_LIMITS.maxBlocks).map((b) => ({
    id: trimStr(b.id, 64).replace(/[^a-zA-Z0-9_-]/g, '') || `${b.type}-1`,
    type: b.type,
    visible: Boolean(b.visible),
    content: {
      ...(b.content.message !== undefined
        ? { message: trimStr(b.content.message, STOREFRONT_LIMITS.textMediumMax) }
        : {}),
      ...(b.content.headline !== undefined
        ? { headline: trimStr(b.content.headline, STOREFRONT_LIMITS.textShortMax) }
        : {}),
      ...(b.content.subtitle !== undefined
        ? { subtitle: trimStr(b.content.subtitle, STOREFRONT_LIMITS.textMediumMax) }
        : {}),
      ...(b.content.ctaLabel !== undefined
        ? { ctaLabel: trimStr(b.content.ctaLabel, 40) }
        : {}),
      ...(b.content.imageDataUrl !== undefined
        ? {
            imageDataUrl: /^data:image\/(webp|jpeg|png);base64,/.test(b.content.imageDataUrl)
              ? b.content.imageDataUrl.slice(0, STOREFRONT_LIMITS.maxBannerChars)
              : trimStr(b.content.imageDataUrl, 500),
          }
        : {}),
      ...(b.content.heroLayout !== undefined
        ? { heroLayout: b.content.heroLayout === 'centered' ? 'centered' : 'split' }
        : {}),
      ...(b.content.title !== undefined
        ? { title: trimStr(b.content.title, STOREFRONT_LIMITS.textShortMax) }
        : {}),
      ...(b.content.columns !== undefined
        ? {
            columns:
              b.content.columns === 2 || b.content.columns === 4 ? b.content.columns : 3,
          }
        : {}),
      ...(b.content.showSearch !== undefined
        ? { showSearch: Boolean(b.content.showSearch) }
        : {}),
      ...(b.content.showFeaturedOnly !== undefined
        ? { showFeaturedOnly: Boolean(b.content.showFeaturedOnly) }
        : {}),
      ...(b.content.body !== undefined
        ? { body: trimStr(b.content.body, STOREFRONT_LIMITS.textLongMax) }
        : {}),
      ...(b.content.items !== undefined
        ? {
            items: b.content.items
              .slice(0, 6)
              .map((it) => trimStr(it, 60))
              .filter(Boolean),
          }
        : {}),
      ...(b.content.hours !== undefined
        ? { hours: trimStr(b.content.hours, STOREFRONT_LIMITS.textShortMax) }
        : {}),
      ...(b.content.address !== undefined
        ? { address: trimStr(b.content.address, STOREFRONT_LIMITS.addressMax) }
        : {}),
      ...(b.content.phone !== undefined
        ? { phone: trimStr(b.content.phone, STOREFRONT_LIMITS.phoneMax) }
        : {}),
      ...(b.content.whatsapp !== undefined
        ? { whatsapp: trimStr(b.content.whatsapp, STOREFRONT_LIMITS.phoneMax) }
        : {}),
      ...(b.content.email !== undefined
        ? { email: trimStr(b.content.email, STOREFRONT_LIMITS.emailMax) }
        : {}),
    },
  }));
}

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, STOREFRONT_LIMITS.slugMax);
}

function sanitizeDraftPayload(ownerId: string, draft: StorefrontDraft) {
  const safeAccent = STOREFRONT_LIMITS.colorPattern.test(draft.accentColor)
    ? draft.accentColor
    : '#107c41';
  const safeAreas = (draft.deliveryAreas || [])
    .slice(0, STOREFRONT_LIMITS.maxDeliveryAreas)
    .map((a) => trimStr(a, 60))
    .filter(Boolean);
  const safeDescriptions: Record<string, string> = {};
  Object.entries(draft.productDescriptions || {})
    .slice(0, 200)
    .forEach(([k, v]) => {
      const cleaned = trimStr(v, 300);
      if (cleaned) safeDescriptions[trimStr(k, 80)] = cleaned;
    });

  return {
    ownerId,
    slug: sanitizeSlug(draft.slug) || `shop-${ownerId.slice(0, 6).toLowerCase()}`,
    isPublished: Boolean(draft.isPublished),
    shopName: trimStr(draft.shopName, STOREFRONT_LIMITS.shopNameMax) || 'My Retail Shop',
    tagline: trimStr(draft.tagline, STOREFRONT_LIMITS.taglineMax),
    themePreset: draft.themePreset,
    fontStyle: draft.fontStyle,
    accentColor: safeAccent,
    priceTier: draft.priceTier,
    showOutOfStock: Boolean(draft.showOutOfStock),
    allowWhatsappOrder: Boolean(draft.allowWhatsappOrder),
    whatsappNumber: trimStr(draft.whatsappNumber, STOREFRONT_LIMITS.phoneMax),
    deliveryFee: clampNum(draft.deliveryFee, 0, 50000),
    freeDeliveryAbove: clampNum(draft.freeDeliveryAbove, 0, 1000000),
    deliveryAreas: safeAreas.length > 0 ? safeAreas : ['Kathmandu', 'Lalitpur', 'Bhaktapur'],
    paymentConfig: {
      cod: Boolean(draft.paymentConfig.cod),
      fonepayQr: Boolean(draft.paymentConfig.fonepayQr),
      esewa: Boolean(draft.paymentConfig.esewa),
      khalti: Boolean(draft.paymentConfig.khalti),
      qrPaymentId: trimStr(draft.paymentConfig.qrPaymentId, 120),
      qrLabel: trimStr(draft.paymentConfig.qrLabel, 80),
    },
    blocks: sanitizeBlocks(draft.blocks),
    hiddenProductIds: (draft.hiddenProductIds || []).slice(0, STOREFRONT_LIMITS.maxHiddenIds),
    featuredProductIds: (draft.featuredProductIds || []).slice(0, STOREFRONT_LIMITS.maxFeaturedIds),
    productDescriptions: safeDescriptions,
    lastSyncedCount: clampNum(draft.lastSyncedCount ?? 0, 0, 5000),
  };
}

export async function fetchStorefrontDraft(
  ownerId: string,
  shopName: string,
  billTemplate?: BillTemplate
): Promise<StorefrontDraft> {
  const path = `users/${ownerId}/settings/storefrontDraft`;
  try {
    const snap = await getDoc(doc(db, 'users', ownerId, 'settings', 'storefrontDraft'));
    if (!snap.exists()) {
      return createDefaultStorefrontDraft(ownerId, shopName, billTemplate);
    }
    const base = createDefaultStorefrontDraft(ownerId, shopName, billTemplate);
    const data = snap.data() as Partial<StorefrontDraft>;
    return {
      ...base,
      ...data,
      ownerId,
      paymentConfig: {
        ...base.paymentConfig,
        ...(data.paymentConfig || {}),
      },
      blocks: Array.isArray(data.blocks) && data.blocks.length > 0 ? data.blocks : base.blocks,
      hiddenProductIds: Array.isArray(data.hiddenProductIds) ? data.hiddenProductIds : [],
      featuredProductIds: Array.isArray(data.featuredProductIds) ? data.featuredProductIds : [],
      productDescriptions: data.productDescriptions || {},
      deliveryAreas:
        Array.isArray(data.deliveryAreas) && data.deliveryAreas.length > 0
          ? data.deliveryAreas
          : base.deliveryAreas,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveStorefrontDraft(
  ownerId: string,
  draft: StorefrontDraft
): Promise<StorefrontDraft> {
  const path = `users/${ownerId}/settings/storefrontDraft`;
  const payload = sanitizeDraftPayload(ownerId, draft);
  try {
    await setDoc(doc(db, 'users', ownerId, 'settings', 'storefrontDraft'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return {
      ...draft,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function publishStorefront(
  ownerId: string,
  draft: StorefrontDraft,
  products: Product[]
): Promise<{ draft: StorefrontDraft; syncedCount: number }> {
  const slug = sanitizeSlug(draft.slug);
  if (!STOREFRONT_LIMITS.slugPattern.test(slug) || slug.length < STOREFRONT_LIMITS.slugMin) {
    throw new Error(
      'Shop URL slug must be 3–48 characters using lowercase letters, numbers, and hyphens only.'
    );
  }

  const sfRef = doc(db, 'storefronts', slug);
  try {
    const existingSf = await getDoc(sfRef);
    if (existingSf.exists() && existingSf.data().ownerId !== ownerId) {
      throw new Error(
        `The shop link "${slug}" is already taken by another store. Please choose a different slug.`
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already taken')) throw err;
    handleFirestoreError(err, OperationType.GET, `storefronts/${slug}`);
  }

  const cleanDraft = sanitizeDraftPayload(ownerId, { ...draft, slug, isPublished: true });
  const hiddenSet = new Set(cleanDraft.hiddenProductIds);
  const featuredSet = new Set(cleanDraft.featuredProductIds);

  const visibleProducts = products.filter((p) => !hiddenSet.has(p.id));
  const publicItemsPayload = visibleProducts.map((p) => {
    const price = getProductPriceForTier(p, cleanDraft.priceTier);
    const compareAt =
      typeof p.mrpPrice === 'number' && p.mrpPrice > price ? p.mrpPrice : 0;
    const safeImg =
      p.imageDataUrl && /^data:image\/(webp|jpeg|png);base64,/.test(p.imageDataUrl)
        ? p.imageDataUrl.slice(0, STOREFRONT_LIMITS.maxProductImageChars)
        : '';
    return {
      productId: p.id,
      sku: trimStr(p.sku, 40),
      name: trimStr(p.name, 120),
      category: trimStr(p.category || 'General', 60),
      unit: trimStr(p.unit || 'pcs', 20),
      price: clampNum(price, 0, 10000000),
      compareAtPrice: clampNum(compareAt, 0, 10000000),
      inStock: p.stockQty > 0,
      stockQty: Math.max(0, Math.min(100000, Math.floor(p.stockQty))),
      imageDataUrl: safeImg,
      shortDescription: trimStr(cleanDraft.productDescriptions[p.id] || '', 300),
      featured: featuredSet.has(p.id),
    };
  });

  // Step 1: Write public storefront config (never leaks costPrice/suppliers/private info)
  const publicConfigData = {
    ownerId,
    slug,
    isPublished: true,
    shopName: cleanDraft.shopName,
    tagline: cleanDraft.tagline,
    themePreset: cleanDraft.themePreset,
    fontStyle: cleanDraft.fontStyle,
    accentColor: cleanDraft.accentColor,
    showOutOfStock: cleanDraft.showOutOfStock,
    allowWhatsappOrder: cleanDraft.allowWhatsappOrder,
    whatsappNumber: cleanDraft.whatsappNumber,
    deliveryFee: cleanDraft.deliveryFee,
    freeDeliveryAbove: cleanDraft.freeDeliveryAbove,
    deliveryAreas: cleanDraft.deliveryAreas,
    paymentConfig: cleanDraft.paymentConfig,
    blocks: cleanDraft.blocks,
    publishedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(sfRef, publicConfigData);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `storefronts/${slug}`);
  }

  // Step 2: Diff & sync sanitized catalog subcollection in safe batches
  try {
    const itemsCol = collection(db, 'storefronts', slug, 'items');
    const existingItemsSnap = await getDocs(query(itemsCol, limit(500)));
    const nextIds = new Set(publicItemsPayload.map((it) => it.productId));

    const ops: (() => void)[] = [];
    let batch = writeBatch(db);
    let opCount = 0;
    const commitIfFull = async () => {
      if (opCount >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    };

    for (const item of publicItemsPayload) {
      batch.set(doc(db, 'storefronts', slug, 'items', item.productId), {
        ...item,
        ownerId,
        updatedAt: serverTimestamp(),
      });
      opCount++;
      await commitIfFull();
    }

    for (const existingDoc of existingItemsSnap.docs) {
      if (!nextIds.has(existingDoc.id)) {
        batch.delete(existingDoc.ref);
        opCount++;
        await commitIfFull();
      }
    }
    if (opCount > 0) {
      await batch.commit();
    }
    void ops;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `storefronts/${slug}/items`);
  }

  // Step 3: Persist updated published metadata on owner draft
  const nextDraft: StorefrontDraft = {
    ...draft,
    ...cleanDraft,
    isPublished: true,
    lastSyncedCount: publicItemsPayload.length,
  };
  await saveStorefrontDraft(ownerId, nextDraft);

  return { draft: nextDraft, syncedCount: publicItemsPayload.length };
}

export async function unpublishStorefront(
  ownerId: string,
  draft: StorefrontDraft
): Promise<StorefrontDraft> {
  const slug = sanitizeSlug(draft.slug);
  if (slug) {
    try {
      const sfRef = doc(db, 'storefronts', slug);
      const snap = await getDoc(sfRef);
      if (snap.exists() && snap.data().ownerId === ownerId) {
        await updateDoc(sfRef, {
          isPublished: false,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `storefronts/${slug}`);
    }
  }
  const nextDraft: StorefrontDraft = { ...draft, isPublished: false };
  return saveStorefrontDraft(ownerId, nextDraft);
}

export async function fetchPublicStorefront(
  rawSlug: string
): Promise<{ config: PublicStorefrontConfig; items: PublicCatalogItem[] } | null> {
  const slug = sanitizeSlug(rawSlug);
  if (!slug || !STOREFRONT_LIMITS.slugPattern.test(slug)) return null;

  try {
    const sfSnap = await getDoc(doc(db, 'storefronts', slug));
    if (!sfSnap.exists()) return null;
    const config = sfSnap.data() as PublicStorefrontConfig;
    if (!config.isPublished) return null;

    const itemsSnap = await getDocs(
      query(collection(db, 'storefronts', slug, 'items'), limit(250))
    );
    const items: PublicCatalogItem[] = itemsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        productId: String(data.productId || d.id),
        sku: String(data.sku || ''),
        name: String(data.name || ''),
        category: String(data.category || 'General'),
        unit: String(data.unit || 'pcs'),
        price: Number(data.price) || 0,
        compareAtPrice: Number(data.compareAtPrice) || 0,
        inStock: Boolean(data.inStock),
        stockQty: Number(data.stockQty) || 0,
        imageDataUrl: String(data.imageDataUrl || ''),
        shortDescription: String(data.shortDescription || ''),
        featured: Boolean(data.featured),
        updatedAt: data.updatedAt as Timestamp | null,
      };
    });

    items.sort((a, b) => Number(b.featured) - Number(a.featured) || a.name.localeCompare(b.name));
    return { config, items };
  } catch (err) {
    console.warn('Public storefront load error:', err);
    return null;
  }
}

export interface CreatePublicOrderInput {
  slug: string;
  ownerId: string;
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
}

export async function createPublicOnlineOrder(
  input: CreatePublicOrderInput
): Promise<OnlineOrder> {
  const slug = sanitizeSlug(input.slug);
  const randCode = Math.floor(1000 + Math.random() * 9000);
  const orderNo = `ORD-${randCode}`;
  const orderId = `ord-${Date.now()}-${randCode}`;
  const dateAd = todayIso();
  const dateBs = formatBsShort(dateAd);

  const safeItems: OnlineOrderItem[] = input.items
    .slice(0, STOREFRONT_LIMITS.maxOrderItems)
    .map((it) => ({
      productId: trimStr(it.productId, 80),
      sku: trimStr(it.sku, 40),
      name: trimStr(it.name, 120),
      unit: trimStr(it.unit, 20),
      qty: Math.max(1, Math.min(9999, Math.floor(Number(it.qty) || 1))),
      unitPrice: clampNum(it.unitPrice, 0, 10000000),
      lineTotal: clampNum(it.lineTotal, 0, 50000000),
    }));

  const payload = {
    ownerId: input.ownerId,
    orderNo,
    dateAd,
    dateBs,
    status: 'New' as OnlineOrderStatus,
    customerName: trimStr(input.customerName, 100),
    customerPhone: trimStr(input.customerPhone, 30),
    deliveryArea: trimStr(input.deliveryArea, 60),
    addressLandmark: trimStr(input.addressLandmark, STOREFRONT_LIMITS.maxOrderLandmarkLen),
    notes: trimStr(input.notes, STOREFRONT_LIMITS.maxOrderNotesLen),
    paymentMethod: input.paymentMethod,
    paymentRef: trimStr(input.paymentRef, STOREFRONT_LIMITS.maxPaymentRefLen),
    items: safeItems,
    subtotal: clampNum(input.subtotal, 0, 50000000),
    deliveryFee: clampNum(input.deliveryFee, 0, 50000),
    ...(input.couponCode && (input.discount ?? 0) > 0
      ? {
          couponCode: normalizeCouponCode(input.couponCode),
          discount: clampNum(input.discount, 0, 50000000),
        }
      : {}),
    total: clampNum(input.total, 0, 50050000),
    linkedSaleId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `storefronts/${slug}/orders/${orderId}`;
  const phoneLast4 = normalizePhoneLast4(payload.customerPhone);
  const trackId = makeTrackingId(orderNo, payload.customerPhone);
  const itemsSummary = safeItems
    .slice(0, STOREFRONT_LIMITS.maxOrderItems)
    .map((it) => `${trimStr(it.name, 100)} × ${it.qty}`);
  const itemCount = safeItems.reduce((sum, it) => sum + it.qty, 0);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'storefronts', slug, 'orders', orderId), payload);
    if (trackId && phoneLast4.length === 4 && itemCount >= 1 && itemsSummary.length >= 1) {
      batch.set(doc(db, 'storefronts', slug, 'tracking', trackId), {
        ownerId: input.ownerId,
        orderNo,
        phoneLast4,
        status: 'New' as OnlineOrderStatus,
        dateAd,
        dateBs,
        deliveryArea: payload.deliveryArea,
        paymentMethod: payload.paymentMethod,
        subtotal: payload.subtotal,
        deliveryFee: payload.deliveryFee,
        total: payload.total,
        itemCount,
        itemsSummary,
        linkedSaleId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return {
      id: orderId,
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchPublicOrderTracking(
  rawSlug: string,
  rawOrderNo: string,
  rawPhone: string
): Promise<OrderTrackingInfo | null> {
  const slug = sanitizeSlug(rawSlug);
  const trackId = makeTrackingId(rawOrderNo, rawPhone);
  if (!slug || !trackId) return null;
  try {
    const snap = await getDoc(doc(db, 'storefronts', slug, 'tracking', trackId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      ownerId: String(data.ownerId || ''),
      orderNo: String(data.orderNo || ''),
      phoneLast4: String(data.phoneLast4 || ''),
      status: (data.status as OnlineOrderStatus) || 'New',
      dateAd: String(data.dateAd || todayIso()),
      dateBs: String(data.dateBs || ''),
      deliveryArea: String(data.deliveryArea || ''),
      paymentMethod: (data.paymentMethod as OnlineOrderPaymentMethod) || 'COD',
      subtotal: Number(data.subtotal) || 0,
      deliveryFee: Number(data.deliveryFee) || 0,
      total: Number(data.total) || 0,
      itemCount: Number(data.itemCount) || 0,
      itemsSummary: Array.isArray(data.itemsSummary) ? (data.itemsSummary as string[]) : [],
      linkedSaleId: data.linkedSaleId ? String(data.linkedSaleId) : '',
      createdAt: data.createdAt as Timestamp | null,
      updatedAt: data.updatedAt as Timestamp | null,
    };
  } catch {
    return null;
  }
}

export function subscribeOwnerOnlineOrders(
  slug: string,
  ownerId: string,
  onOrders: (orders: OnlineOrder[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeSlug = sanitizeSlug(slug);
  if (!safeSlug || !ownerId) {
    onOrders([]);
    return () => {};
  }
  const path = `storefronts/${safeSlug}/orders`;
  const q = query(
    collection(db, 'storefronts', safeSlug, 'orders'),
    where('ownerId', '==', ownerId),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: OnlineOrder[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          orderNo: String(data.orderNo || d.id),
          dateAd: String(data.dateAd || todayIso()),
          dateBs: String(data.dateBs || ''),
          status: (data.status as OnlineOrderStatus) || 'New',
          customerName: String(data.customerName || ''),
          customerPhone: String(data.customerPhone || ''),
          deliveryArea: String(data.deliveryArea || ''),
          addressLandmark: String(data.addressLandmark || ''),
          notes: String(data.notes || ''),
          paymentMethod: (data.paymentMethod as OnlineOrderPaymentMethod) || 'COD',
          paymentRef: String(data.paymentRef || ''),
          items: Array.isArray(data.items) ? (data.items as OnlineOrderItem[]) : [],
          subtotal: Number(data.subtotal) || 0,
          deliveryFee: Number(data.deliveryFee) || 0,
          total: Number(data.total) || 0,
          linkedSaleId: data.linkedSaleId ? String(data.linkedSaleId) : '',
          createdAt: data.createdAt as Timestamp | null,
          updatedAt: data.updatedAt as Timestamp | null,
        };
      });
      list.sort((a, b) => {
        const at = a.createdAt?.toMillis?.() ?? 0;
        const bt = b.createdAt?.toMillis?.() ?? 0;
        return bt - at;
      });
      onOrders(list);
    },
    (err) => {
      console.warn('Online orders listener error:', err);
      onError?.(err);
    }
  );
}

export async function updateOnlineOrderStatus(
  slug: string,
  orderId: string,
  status: OnlineOrderStatus,
  linkedSaleId?: string,
  orderSnapshot?: Pick<
    OnlineOrder,
    | 'ownerId'
    | 'orderNo'
    | 'customerPhone'
    | 'dateAd'
    | 'dateBs'
    | 'deliveryArea'
    | 'paymentMethod'
    | 'subtotal'
    | 'deliveryFee'
    | 'total'
    | 'items'
  >
): Promise<void> {
  const safeSlug = sanitizeSlug(slug);
  const path = `storefronts/${safeSlug}/orders/${orderId}`;
  try {
    const patch: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (linkedSaleId !== undefined) {
      patch.linkedSaleId = trimStr(linkedSaleId, 80);
    }
    await updateDoc(doc(db, 'storefronts', safeSlug, 'orders', orderId), patch);

    if (orderSnapshot) {
      const trackId = makeTrackingId(orderSnapshot.orderNo, orderSnapshot.customerPhone);
      if (trackId) {
        const trackRef = doc(db, 'storefronts', safeSlug, 'tracking', trackId);
        const existingTrack = await getDoc(trackRef).catch(() => null);
        if (existingTrack && existingTrack.exists()) {
          await updateDoc(trackRef, patch).catch(() => {});
        } else {
          const phoneLast4 = normalizePhoneLast4(orderSnapshot.customerPhone);
          const itemsSummary = (orderSnapshot.items || [])
            .slice(0, STOREFRONT_LIMITS.maxOrderItems)
            .map((it) => `${trimStr(it.name, 100)} × ${it.qty}`);
          const itemCount = (orderSnapshot.items || []).reduce((s, it) => s + Math.max(1, it.qty), 0);
          if (phoneLast4.length === 4 && itemCount >= 1 && itemsSummary.length >= 1) {
            await setDoc(trackRef, {
              ownerId: orderSnapshot.ownerId,
              orderNo: orderSnapshot.orderNo,
              phoneLast4,
              status,
              dateAd: orderSnapshot.dateAd,
              dateBs: orderSnapshot.dateBs,
              deliveryArea: orderSnapshot.deliveryArea,
              paymentMethod: orderSnapshot.paymentMethod,
              subtotal: orderSnapshot.subtotal,
              deliveryFee: orderSnapshot.deliveryFee,
              total: orderSnapshot.total,
              itemCount,
              itemsSummary,
              linkedSaleId: trimStr(linkedSaleId ?? '', 80),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteOnlineOrder(
  slug: string,
  orderId: string,
  orderNo?: string,
  customerPhone?: string
): Promise<void> {
  const safeSlug = sanitizeSlug(slug);
  const path = `storefronts/${safeSlug}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'storefronts', safeSlug, 'orders', orderId));
    if (orderNo && customerPhone) {
      const trackId = makeTrackingId(orderNo, customerPhone);
      if (trackId) {
        await deleteDoc(doc(db, 'storefronts', safeSlug, 'tracking', trackId)).catch(() => {});
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listOwnerCoupons(rawSlug: string): Promise<StorefrontCoupon[]> {
  const slug = sanitizeSlug(rawSlug);
  if (!slug) return [];
  const path = `storefronts/${slug}/coupons`;
  try {
    const snap = await getDocs(query(collection(db, 'storefronts', slug, 'coupons'), limit(100)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          code: String(data.code || d.id),
          type: (data.type === 'fixed' ? 'fixed' : 'percent') as CouponType,
          value: Number(data.value) || 0,
          minOrder: Number(data.minOrder) || 0,
          active: Boolean(data.active),
          expiresAt: String(data.expiresAt || ''),
          updatedAt: data.updatedAt as Timestamp | null,
        };
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  } catch (err) {
    console.warn('Coupons load error:', err);
    return [];
  }
}

export async function saveStorefrontCoupon(
  rawSlug: string,
  ownerId: string,
  input: {
    code: string;
    type: CouponType;
    value: number;
    minOrder: number;
    active: boolean;
    expiresAt: string;
  }
): Promise<StorefrontCoupon> {
  const slug = sanitizeSlug(rawSlug);
  const code = normalizeCouponCode(input.code);
  if (!slug || code.length < 3) {
    throw new Error('Coupon code must be 3–24 letters, numbers, or hyphens.');
  }
  const type: CouponType = input.type === 'fixed' ? 'fixed' : 'percent';
  const value = clampNum(input.value, 0.01, type === 'percent' ? 100 : 100000);
  const minOrder = clampNum(input.minOrder, 0, 1000000);
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt.trim()) ? input.expiresAt.trim() : '';
  const path = `storefronts/${slug}/coupons/${code}`;
  try {
    await setDoc(doc(db, 'storefronts', slug, 'coupons', code), {
      ownerId,
      code,
      type,
      value,
      minOrder,
      active: Boolean(input.active),
      expiresAt,
      updatedAt: serverTimestamp(),
    });
    return {
      id: code,
      ownerId,
      code,
      type,
      value,
      minOrder,
      active: Boolean(input.active),
      expiresAt,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteStorefrontCoupon(rawSlug: string, rawCode: string): Promise<void> {
  const slug = sanitizeSlug(rawSlug);
  const code = normalizeCouponCode(rawCode);
  if (!slug || !code) return;
  const path = `storefronts/${slug}/coupons/${code}`;
  try {
    await deleteDoc(doc(db, 'storefronts', slug, 'coupons', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function lookupPublicCoupon(
  rawSlug: string,
  rawCode: string
): Promise<StorefrontCoupon | null> {
  const slug = sanitizeSlug(rawSlug);
  const code = normalizeCouponCode(rawCode);
  if (!slug || code.length < 3) return null;
  try {
    const snap = await getDoc(doc(db, 'storefronts', slug, 'coupons', code));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data.active) return null;
    const expiresAt = String(data.expiresAt || '');
    if (expiresAt && expiresAt < todayIso()) return null;
    return {
      id: snap.id,
      ownerId: String(data.ownerId || ''),
      code: String(data.code || snap.id),
      type: (data.type === 'fixed' ? 'fixed' : 'percent') as CouponType,
      value: Number(data.value) || 0,
      minOrder: Number(data.minOrder) || 0,
      active: Boolean(data.active),
      expiresAt,
      updatedAt: data.updatedAt as Timestamp | null,
    };
  } catch {
    return null;
  }
}

