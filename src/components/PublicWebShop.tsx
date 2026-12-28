import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Languages,
  MessageCircle,
  Minus,
  Package,
  PackageSearch,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { formatMoney } from '../types/erp';
import {
  computeCouponDiscount,
  normalizeCouponCode,
  OnlineOrder,
  OnlineOrderPaymentMethod,
  OnlineOrderStatus,
  OrderTrackingInfo,
  PublicCatalogItem,
  PublicStorefrontConfig,
  STOREFRONT_LIMITS,
  StorefrontCartItem,
  StorefrontCoupon,
} from '../types/storefront';
import {
  createPublicOnlineOrder,
  fetchPublicOrderTracking,
  fetchPublicStorefront,
  lookupPublicCoupon,
} from '../lib/storefrontService';
import { buildOrderToShopWhatsAppHref } from '../lib/whatsapp';
import { StorefrontBlockRenderer } from './StorefrontBlockRenderer';
import { OfflineIndicator } from './OfflineIndicator';
import { useLanguage } from '../context/LanguageContext';

interface PublicWebShopProps {
  slug: string;
}

const TRACK_STEPS: OnlineOrderStatus[] = ['New', 'Confirmed', 'Packed', 'Delivered'];

const STATUS_LABELS: Record<OnlineOrderStatus, { ne: string; en: string }> = {
  New: { ne: 'नयाँ अर्डर', en: 'Order Placed' },
  Confirmed: { ne: 'पक्का भयो', en: 'Confirmed' },
  Packed: { ne: 'प्याक भयो', en: 'Packed' },
  Delivered: { ne: 'डेलिभरी सम्पन्न', en: 'Delivered' },
  Cancelled: { ne: 'रद्द भयो', en: 'Cancelled' },
};

export function PublicWebShop({ slug }: PublicWebShopProps) {
  const { lang, toggleLang, t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<PublicStorefrontConfig | null>(null);
  const [items, setItems] = useState<PublicCatalogItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeProduct, setActiveProduct] = useState<PublicCatalogItem | null>(null);
  const [detailQty, setDetailQty] = useState(1);

  const [cart, setCart] = useState<StorefrontCartItem[]>([]);
  const [showBag, setShowBag] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'bag' | 'checkout' | 'done'>('bag');

  // Checkout form state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryArea, setDeliveryArea] = useState('Kathmandu');
  const [addressLandmark, setAddressLandmark] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<OnlineOrderPaymentMethod>('COD');
  const [paymentRef, setPaymentRef] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<OnlineOrder | null>(null);

  // Order tracking drawer state
  const [showTracker, setShowTracker] = useState(false);
  const [trackOrderNo, setTrackOrderNo] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<OrderTrackingInfo | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const cartStorageKey = `ledgersheet_cart_${slug}`;
  const lastOrderStorageKey = `ledgersheet_last_order_${slug}`;

  const notify = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  };

  useEffect(() => {
    try {
      const raw = localStorage.getItem(cartStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StorefrontCartItem[];
        if (Array.isArray(parsed)) setCart(parsed);
      }
      const last = localStorage.getItem(lastOrderStorageKey);
      if (last) {
        const parsed = JSON.parse(last) as { orderNo?: string; phone?: string };
        if (parsed.orderNo) setTrackOrderNo(parsed.orderNo);
        if (parsed.phone) setTrackPhone(parsed.phone);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [cartStorageKey, lastOrderStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
      // Ignore storage restrictions
    }
  }, [cart, cartStorageKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicStorefront(slug)
      .then((res) => {
        if (!active) return;
        if (res) {
          setConfig(res.config);
          setItems(res.items);
          setDeliveryArea(res.config.deliveryAreas[0] || 'Kathmandu');
          const enabled = getEnabledPayments(res.config);
          if (enabled.length > 0) setPaymentMethod(enabled[0]);
          document.title = `${res.config.shopName} — Online Shop`;
        } else {
          setConfig(null);
          setItems([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const enabledPayments = useMemo<OnlineOrderPaymentMethod[]>(() => {
    if (!config) return ['COD'];
    return getEnabledPayments(config);
  }, [config]);

  const topCategories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if ((config?.showOutOfStock || it.inStock) && it.category) set.add(it.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b)).slice(0, 4);
  }, [items, config?.showOutOfStock]);

  const cartCount = useMemo(() => cart.reduce((s, it) => s + it.qty, 0), [cart]);
  const subtotal = useMemo(
    () => cart.reduce((s, it) => s + it.unitPrice * it.qty, 0),
    [cart]
  );
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<StorefrontCoupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const effectiveDeliveryFee = useMemo(() => {
    if (!config || cart.length === 0) return 0;
    if (config.freeDeliveryAbove > 0 && subtotal >= config.freeDeliveryAbove) return 0;
    return config.deliveryFee;
  }, [config, cart.length, subtotal]);
  const couponDiscount = useMemo(
    () => (appliedCoupon ? computeCouponDiscount(appliedCoupon, subtotal) : 0),
    [appliedCoupon, subtotal]
  );
  const grandTotal = Math.max(0, subtotal - couponDiscount + effectiveDeliveryFee);

  const handleApplyCoupon = async () => {
    if (!config) return;
    const code = normalizeCouponCode(couponInput);
    if (code.length < 3) {
      setCouponError(t('मान्य कुपन कोड लेख्नुहोस्।', 'Enter a valid promo code.'));
      return;
    }
    setCheckingCoupon(true);
    setCouponError(null);
    try {
      const found = await lookupPublicCoupon(config.slug, code);
      if (!found) {
        setAppliedCoupon(null);
        setCouponError(t('कुपन कोड अमान्य वा म्याद सकिएको छ।', 'Coupon code is invalid or expired.'));
      } else if (subtotal < found.minOrder) {
        setAppliedCoupon(null);
        setCouponError(
          t(
            `न्यूनतम अर्डर ${formatMoney(found.minOrder, 'NPR')} चाहिन्छ।`,
            `Minimum order of ${formatMoney(found.minOrder, 'NPR')} required.`
          )
        );
      } else {
        setAppliedCoupon(found);
        setCouponInput(found.code);
        notify(t(`कुपन ${found.code} लागू भयो!`, `Coupon ${found.code} applied!`));
      }
    } finally {
      setCheckingCoupon(false);
    }
  };

  const addToBag = (item: PublicCatalogItem, qty = 1) => {
    if (!item.inStock) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === item.productId);
      const maxQty = item.stockQty > 0 ? item.stockQty : 99;
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          qty: Math.min(maxQty, next[idx].qty + qty),
          unitPrice: item.price,
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: item.productId,
          sku: item.sku,
          name: item.name,
          unit: item.unit,
          unitPrice: item.price,
          imageDataUrl: item.imageDataUrl,
          maxQty,
          qty: Math.min(maxQty, Math.max(1, qty)),
        },
      ];
    });
    notify(t(`${item.name} झोलामा थपियो`, `Added ${item.name} to bag`));
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.productId !== productId) return it;
          const nextQty = Math.min(it.maxQty || 99, it.qty + delta);
          return { ...it, qty: nextQty };
        })
        .filter((it) => it.qty > 0)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((it) => it.productId !== productId));
  };

  const scrollToProducts = () => {
    const el = document.querySelector('[id^="store-products-"]');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const validateCheckout = (): boolean => {
    const name = customerName.trim();
    const phoneDigits = customerPhone.replace(/[^\d]/g, '');
    const landmark = addressLandmark.trim();
    if (!name) {
      setFormError(t('कृपया पूरा नाम लेख्नुहोस्।', 'Please enter your full name.'));
      return false;
    }
    if (phoneDigits.length < 7) {
      setFormError(t('कृपया मान्य मोबाइल नम्बर लेख्नुहोस्।', 'Please enter a valid mobile number.'));
      return false;
    }
    if (!landmark) {
      setFormError(
        t('कृपया ठेगाना वा नजिकको ल्यान्डमार्क लेख्नुहोस्।', 'Please enter your street address or landmark.')
      );
      return false;
    }
    if (cart.length === 0) {
      setFormError(t('तपाईंको झोला खाली छ।', 'Your shopping bag is empty.'));
      return false;
    }
    setFormError(null);
    return true;
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !validateCheckout()) return;
    setSubmitting(true);
    try {
      const order = await createPublicOnlineOrder({
        slug: config.slug,
        ownerId: config.ownerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryArea,
        addressLandmark: addressLandmark.trim(),
        notes: notes.trim(),
        paymentMethod,
        paymentRef: paymentRef.trim(),
        items: cart.map((it) => ({
          productId: it.productId,
          sku: it.sku,
          name: it.name,
          unit: it.unit,
          qty: it.qty,
          unitPrice: it.unitPrice,
          lineTotal: it.unitPrice * it.qty,
        })),
        subtotal,
        deliveryFee: effectiveDeliveryFee,
        ...(appliedCoupon && couponDiscount > 0
          ? { couponCode: appliedCoupon.code, discount: couponDiscount }
          : {}),
        total: grandTotal,
      });
      setConfirmedOrder(order);
      setTrackOrderNo(order.orderNo);
      setTrackPhone(order.customerPhone);
      setAppliedCoupon(null);
      setCouponInput('');
      setCouponError(null);
      try {
        localStorage.setItem(
          lastOrderStorageKey,
          JSON.stringify({ orderNo: order.orderNo, phone: order.customerPhone })
        );
      } catch {
        // Ignore storage restrictions
      }
      setCart([]);
      setCheckoutStep('done');
    } catch {
      setFormError(
        t(
          'अहिले अर्डर गर्न सकिएन। फेरि प्रयास गर्नुहोस् वा WhatsApp बाट अर्डर गर्नुहोस्।',
          'Could not place your order right now. Please try again or order via WhatsApp.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const runOrderLookup = async (orderNoRaw: string, phoneRaw: string) => {
    const cleanOrder = orderNoRaw.trim().toUpperCase();
    const digits = phoneRaw.replace(/[^\d]/g, '');
    if (!cleanOrder || digits.length < 4) {
      setTrackError(
        t(
          'कृपया अर्डर नम्बर र मोबाइल नम्बरका अन्तिम ४ अंक राख्नुहोस्।',
          'Enter your Order No and the last 4 digits of your mobile number.'
        )
      );
      setTrackedOrder(null);
      return;
    }
    setTrackLoading(true);
    setTrackError(null);
    try {
      const result = await fetchPublicOrderTracking(slug, cleanOrder, digits);
      if (!result) {
        setTrackedOrder(null);
        setTrackError(
          t(
            'अर्डर फेला परेन। अर्डर नम्बर र फोनका अन्तिम ४ अंक जाँच्नुहोस्।',
            'Order not found. Please check your Order No and last 4 phone digits.'
          )
        );
      } else {
        setTrackedOrder(result);
      }
    } finally {
      setTrackLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white">
        <div className="h-14 border-b border-slate-200 px-6 flex items-center justify-between max-w-6xl mx-auto">
          <div className="w-36 h-5 bg-slate-200 rounded animate-pulse" />
          <div className="w-24 h-8 bg-slate-100 rounded animate-pulse" />
        </div>
        <div className="max-w-6xl mx-auto px-5 py-10 space-y-8">
          <div className="h-64 bg-slate-100 rounded-lg animate-pulse" />
          <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-64 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
          <ShoppingBag className="w-9 h-9 text-slate-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">
            {t('पसल उपलब्ध छैन', 'Store not available')}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {t(
              'यो अनलाइन पसलको लिंक प्रकाशित छैन वा उपलब्ध छैन। कृपया URL जाँच्नुहोस् वा पसल सञ्चालकलाई सम्पर्क गर्नुहोस्।',
              'This online shop link is either unpublished or does not exist. Please check the URL or contact the shop owner directly.'
            )}
          </p>
        </div>
      </div>
    );
  }

  const accent = config.accentColor || '#107c41';

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2 sm:gap-6">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('All');
              setSearchQuery('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 truncate max-w-[140px] sm:max-w-none"
          >
            {config.shopName}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 overflow-hidden">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                scrollToProducts();
              }}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === 'All' ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              {t('सबै', 'All')}
            </button>
            {topCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  scrollToProducts();
                }}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat ? 'text-slate-900 underline underline-offset-4' : ''
                }`}
              >
                {cat}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md min-h-[36px]"
              title={t('Switch to English', 'नेपाली भाषामा बदल्नुहोस्')}
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{lang === 'ne' ? 'EN' : 'ने'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTrackError(null);
                setShowTracker(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 border border-slate-200 rounded-md whitespace-nowrap min-h-[36px]"
            >
              <PackageSearch className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('अर्डर ट्र्याक', 'Track Order')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCheckoutStep('bag');
                setShowBag(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 min-h-[36px]"
              style={{ backgroundColor: accent }}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                {t('झोला', 'Bag')} ({cartCount})
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Storefront Content */}
      <main className="flex-1">
        <StorefrontBlockRenderer
          shopName={config.shopName}
          tagline={config.tagline}
          themePreset={config.themePreset}
          fontStyle={config.fontStyle}
          accentColor={accent}
          showOutOfStock={config.showOutOfStock}
          deliveryFee={config.deliveryFee}
          freeDeliveryAbove={config.freeDeliveryAbove}
          blocks={config.blocks}
          items={items}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onProductClick={(it) => {
            setActiveProduct(it);
            setDetailQty(1);
          }}
          onAddToBag={(it) => addToBag(it, 1)}
          onShopNowClick={scrollToProducts}
        />
      </main>

      {/* Sticky Mobile Bag Bar when cart has items */}
      {cartCount > 0 && !showBag && !activeProduct && !showTracker && (
        <div className="sm:hidden fixed bottom-3 inset-x-3 z-30">
          <button
            type="button"
            onClick={() => {
              setCheckoutStep('bag');
              setShowBag(true);
            }}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-lg text-white text-sm font-semibold shadow-lg flex items-center justify-between"
            style={{ backgroundColor: accent }}
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              {cartCount} {t('सामान', cartCount === 1 ? 'item' : 'items')}
            </span>
            <span className="font-mono tabular-nums">
              {formatMoney(grandTotal, 'NPR')} →
            </span>
          </button>
        </div>
      )}

      {/* Product Detail Drawer */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {activeProduct.category} · {activeProduct.unit}
              </span>
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="aspect-[4/3] w-full bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                {activeProduct.imageDataUrl ? (
                  <img
                    src={activeProduct.imageDataUrl}
                    alt={activeProduct.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <Package className="w-12 h-12 opacity-60" />
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900 leading-snug">
                  {activeProduct.name}
                </h2>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                    {formatMoney(activeProduct.price, 'NPR')}
                  </span>
                  {activeProduct.compareAtPrice > activeProduct.price && (
                    <span className="text-sm font-mono tabular-nums text-slate-400 line-through">
                      {formatMoney(activeProduct.compareAtPrice, 'NPR')}
                    </span>
                  )}
                </div>
                <p
                  className={`text-xs font-medium ${
                    activeProduct.inStock ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {activeProduct.inStock
                    ? `${t('स्टकमा उपलब्ध', 'In Stock')}${
                        activeProduct.stockQty > 0
                          ? ` · ${activeProduct.stockQty} ${t('बाँकी', 'available')}`
                          : ''
                      }`
                    : t('स्टक सकियो', 'Currently Out of Stock')}
                </p>
                {activeProduct.sku && (
                  <p className="text-xs text-slate-500 font-mono">SKU: {activeProduct.sku}</p>
                )}
              </div>
              {activeProduct.shortDescription && (
                <p className="text-sm text-slate-600 leading-relaxed pt-2 border-t border-slate-100">
                  {activeProduct.shortDescription}
                </p>
              )}
            </div>
            <div className="p-5 border-t border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  {t('परिमाण', 'Quantity')}
                </span>
                <div className="flex items-center border border-slate-200 rounded-md">
                  <button
                    type="button"
                    onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-600 hover:bg-slate-50"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-10 text-center text-sm font-mono tabular-nums font-semibold">
                    {detailQty}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDetailQty((q) =>
                        Math.min(activeProduct.stockQty > 0 ? activeProduct.stockQty : 99, q + 1)
                      )
                    }
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-600 hover:bg-slate-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <button
                type="button"
                disabled={!activeProduct.inStock}
                onClick={() => {
                  addToBag(activeProduct, detailQty);
                  setActiveProduct(null);
                  setCheckoutStep('bag');
                  setShowBag(true);
                }}
                className="w-full min-h-[46px] py-3 text-sm font-semibold text-white rounded-md disabled:opacity-40 transition-opacity hover:opacity-90"
                style={{ backgroundColor: accent }}
              >
                {t('झोलामा राख्नुहोस्', 'Add to Bag')} —{' '}
                {formatMoney(activeProduct.price * detailQty, 'NPR')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shopping Bag & Quick Checkout Drawer */}
      {showBag && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                {checkoutStep === 'checkout' && (
                  <button
                    type="button"
                    onClick={() => setCheckoutStep('bag')}
                    className="p-1.5 text-slate-600 hover:text-slate-900 rounded"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <h2 className="text-sm font-bold text-slate-900">
                  {checkoutStep === 'bag'
                    ? `${t('किनमेल झोला', 'Shopping Bag')} (${cartCount})`
                    : checkoutStep === 'checkout'
                      ? t('छिटो चेकआउट', 'Quick Checkout')
                      : t('अर्डर प्राप्त भयो', 'Order Confirmed')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowBag(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {checkoutStep === 'bag' && (
              <>
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {cart.length === 0 ? (
                    <div className="p-12 text-center space-y-2">
                      <ShoppingBag className="w-9 h-9 text-slate-300 mx-auto" />
                      <p className="text-sm font-medium text-slate-700">
                        {t('तपाईंको झोला खाली छ', 'Your bag is empty')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t(
                          'अर्डर गर्न कुनै पनि सामान छान्नुहोस्।',
                          'Tap any product to add it to your order.'
                        )}
                      </p>
                    </div>
                  ) : (
                    cart.map((it) => (
                      <div key={it.productId} className="p-4 flex items-center gap-3">
                        <div className="w-14 h-14 rounded-md bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                          {it.imageDataUrl ? (
                            <img
                              src={it.imageDataUrl}
                              alt={it.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400">
                              <Package className="w-5 h-5" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">{it.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            {formatMoney(it.unitPrice, 'NPR')} / {it.unit}
                          </p>
                          <div className="flex items-center gap-2 mt-2">
                            <div className="inline-flex items-center border border-slate-200 rounded">
                              <button
                                type="button"
                                onClick={() => updateCartQty(it.productId, -1)}
                                className="min-w-[34px] min-h-[34px] flex items-center justify-center text-slate-600 hover:bg-slate-50"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center text-xs font-mono tabular-nums">
                                {it.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(it.productId, 1)}
                                className="min-w-[34px] min-h-[34px] flex items-center justify-center text-slate-600 hover:bg-slate-50"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFromCart(it.productId)}
                              className="p-2 text-slate-400 hover:text-rose-600"
                              aria-label={t('हटाउनुहोस्', 'Remove item')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="text-xs font-bold font-mono tabular-nums text-slate-900 shrink-0">
                          {formatMoney(it.unitPrice * it.qty, 'NPR')}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="p-5 border-t border-slate-200 bg-slate-50/70 space-y-3 shrink-0">
                    {/* Promo Coupon */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={24}
                          value={couponInput}
                          onChange={(e) => {
                            setCouponInput(e.target.value.toUpperCase());
                            setCouponError(null);
                          }}
                          placeholder={t('कुपन कोड (जस्तै SAVE10)', 'Promo code (e.g. SAVE10)')}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono uppercase bg-white border border-slate-200 rounded outline-none focus:border-slate-500"
                        />
                        {appliedCoupon ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedCoupon(null);
                              setCouponInput('');
                              setCouponError(null);
                            }}
                            className="px-2.5 py-1.5 text-xs font-semibold text-rose-600 border border-rose-200 bg-white rounded hover:bg-rose-50"
                          >
                            {t('हटाउनुहोस्', 'Remove')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={checkingCoupon || !couponInput.trim()}
                            onClick={handleApplyCoupon}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded"
                          >
                            {checkingCoupon ? '...' : t('लागू', 'Apply')}
                          </button>
                        )}
                      </div>
                      {couponError && <p className="text-[11px] text-rose-600">{couponError}</p>}
                      {appliedCoupon && couponDiscount > 0 && (
                        <p className="text-[11px] font-medium text-emerald-700">
                          {t('कुपन लागू भयो:', 'Applied:')} <span className="font-mono font-bold">{appliedCoupon.code}</span>{' '}
                          (−{formatMoney(couponDiscount, 'NPR')})
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>{t('उप-जम्मा', 'Subtotal')}</span>
                        <span className="font-mono tabular-nums">{formatMoney(subtotal, 'NPR')}</span>
                      </div>
                      {couponDiscount > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>
                            {t('कुपन छुट', 'Promo Discount')} ({appliedCoupon?.code})
                          </span>
                          <span className="font-mono tabular-nums">−{formatMoney(couponDiscount, 'NPR')}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>{t('डेलिभरी', 'Delivery')}</span>
                        <span className="font-mono tabular-nums">
                          {effectiveDeliveryFee === 0
                            ? t('निःशुल्क', 'Free')
                            : formatMoney(effectiveDeliveryFee, 'NPR')}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                        <span>{t('जम्मा', 'Total')}</span>
                        <span className="font-mono tabular-nums">{formatMoney(grandTotal, 'NPR')}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setCheckoutStep('checkout');
                      }}
                      className="w-full min-h-[46px] py-3 text-sm font-semibold text-white rounded-md transition-opacity hover:opacity-90"
                      style={{ backgroundColor: accent }}
                    >
                      {t('चेकआउट गर्नुहोस्', 'Proceed to Checkout')}
                    </button>
                  </div>
                )}
              </>
            )}

            {checkoutStep === 'checkout' && (
              <form onSubmit={handlePlaceOrder} className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                  {formError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-rose-700 font-medium">
                      {formError}
                    </div>
                  )}

                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-900">
                      {t('डेलिभरी विवरण', 'Delivery Details')}
                    </h3>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {t('पूरा नाम', 'Full Name')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder={t('उदा: सीता श्रेष्ठ', 'e.g., Sita Shrestha')}
                        className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-md outline-none focus:border-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {t('मोबाइल नम्बर (+977)', 'Mobile Number (+977)')}
                      </label>
                      <input
                        type="tel"
                        required
                        maxLength={30}
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="98XXXXXXXX"
                        className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-md outline-none focus:border-slate-500 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {t('डेलिभरी क्षेत्र', 'Delivery Area')}
                      </label>
                      <select
                        value={deliveryArea}
                        onChange={(e) => setDeliveryArea(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-md bg-white outline-none focus:border-slate-500"
                      >
                        {(config.deliveryAreas || ['Kathmandu']).map((area) => (
                          <option key={area} value={area}>
                            {area}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {t('टोल / ल्यान्डमार्क', 'Street / Landmark')}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={STOREFRONT_LIMITS.maxOrderLandmarkLen}
                        value={addressLandmark}
                        onChange={(e) => setAddressLandmark(e.target.value)}
                        placeholder={t('टोल, वडा वा नजिकको चिन्ह', 'Tole, ward, or nearby landmark')}
                        className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-md outline-none focus:border-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        {t('अर्डर नोट (ऐच्छिक)', 'Order Note (optional)')}
                      </label>
                      <input
                        type="text"
                        maxLength={STOREFRONT_LIMITS.maxOrderNotesLen}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={t('डेलिभरी समय वा निर्देशन', 'Preferred delivery time or instructions')}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md outline-none focus:border-slate-500"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-900">
                      {t('भुक्तानी माध्यम', 'Payment Method')}
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {enabledPayments.map((method) => {
                        const selected = paymentMethod === method;
                        return (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`px-3 py-2.5 text-xs font-semibold rounded-md border text-left transition-colors min-h-[42px] ${
                              selected
                                ? 'text-slate-900 bg-emerald-50/60'
                                : 'text-slate-600 bg-white border-slate-200 hover:border-slate-300'
                            }`}
                            style={selected ? { borderColor: accent } : undefined}
                          >
                            {method === 'COD'
                              ? t('डेलिभरीमा नगद (COD)', 'Cash on Delivery')
                              : method}
                          </button>
                        );
                      })}
                    </div>

                    {paymentMethod !== 'COD' && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                        <p className="text-[11px] text-slate-600">
                          {config.paymentConfig.qrPaymentId
                            ? `${t('भुक्तानी पठाउने ID:', 'Pay')} ${formatMoney(grandTotal, 'NPR')} → `
                            : t(
                                `${paymentMethod} बाट भुक्तानी पूरा गरी तल ट्रान्जेक्सन कोड राख्नुहोस्।`,
                                `Complete payment via ${paymentMethod} and enter your transaction code below (or pay on confirmation).`
                              )}
                          {config.paymentConfig.qrPaymentId && (
                            <span className="font-mono font-semibold text-slate-900">
                              {config.paymentConfig.qrPaymentId}
                            </span>
                          )}
                        </p>
                        <input
                          type="text"
                          maxLength={STOREFRONT_LIMITS.maxPaymentRefLen}
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          placeholder={t('ट्रान्जेक्सन / रेफ कोड (ऐच्छिक)', 'Transaction / Ref code (optional)')}
                          className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded font-mono outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>{t('उप-जम्मा', 'Subtotal')}</span>
                      <span className="font-mono tabular-nums">{formatMoney(subtotal, 'NPR')}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>
                        {t('डेलिभरी', 'Delivery')} ({deliveryArea})
                      </span>
                      <span className="font-mono tabular-nums">
                        {effectiveDeliveryFee === 0
                          ? t('निःशुल्क', 'Free')
                          : formatMoney(effectiveDeliveryFee, 'NPR')}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                      <span>{t('तिर्नुपर्ने जम्मा', 'Total Payable')}</span>
                      <span className="font-mono tabular-nums">{formatMoney(grandTotal, 'NPR')}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 border-t border-slate-200 bg-white space-y-2 shrink-0">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] py-3 text-sm font-semibold text-white rounded-md disabled:opacity-60 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: accent }}
                  >
                    {submitting
                      ? t('अर्डर हुँदैछ...', 'Placing Order...')
                      : `${t('अर्डर पक्का गर्नुहोस्', 'Place Order')} — ${formatMoney(grandTotal, 'NPR')}`}
                  </button>
                  {config.allowWhatsappOrder && (
                    <a
                      href={buildOrderToShopWhatsAppHref({
                        shopName: config.shopName,
                        shopWhatsapp: config.whatsappNumber,
                        orderNo: 'DRAFT',
                        customerName: customerName || 'Customer',
                        customerPhone: customerPhone || '-',
                        deliveryArea,
                        addressLandmark: addressLandmark || '-',
                        paymentMethod,
                        paymentRef,
                        items: cart.map((c) => ({
                          name: c.name,
                          qty: c.qty,
                          unit: c.unit,
                          lineTotal: c.unitPrice * c.qty,
                        })),
                        subtotal,
                        deliveryFee: effectiveDeliveryFee,
                        total: grandTotal,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      {t('WhatsApp मा अर्डर गर्नुहोस्', 'Order on WhatsApp')}
                    </a>
                  )}
                </div>
              </form>
            )}

            {checkoutStep === 'done' && confirmedOrder && (
              <div className="flex-1 overflow-y-auto p-6 flex flex-col justify-between">
                <div className="text-center space-y-4 py-6">
                  <CheckCircle2 className="w-12 h-12 mx-auto" style={{ color: accent }} />
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {t('अर्डर पक्का भयो', 'Order Confirmed')}
                    </p>
                    <h3 className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                      {confirmedOrder.orderNo}
                    </h3>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                      {t(
                        `धन्यवाद ${confirmedOrder.customerName}। ${config.shopName} ले तपाईंको अर्डर प्राप्त गर्यो र छिट्टै `,
                        `Thank you, ${confirmedOrder.customerName}. ${config.shopName} has received your order and will contact you on `
                      )}
                      <span className="font-mono font-medium">{confirmedOrder.customerPhone}</span>
                      {t(' मा सम्पर्क गर्नेछ।', '.')}
                    </p>
                  </div>

                  <div className="text-left border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>{t('मिति', 'Date')}</span>
                      <span className="font-mono tabular-nums">
                        {confirmedOrder.dateAd} ({confirmedOrder.dateBs})
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>{t('भुक्तानी', 'Payment')}</span>
                      <span className="font-medium text-slate-900">
                        {confirmedOrder.paymentMethod}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>{t('डेलिभरी', 'Delivery')}</span>
                      <span className="text-right text-slate-900">
                        {confirmedOrder.deliveryArea}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                      <span>{t('जम्मा', 'Total')}</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(confirmedOrder.total, 'NPR')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowBag(false);
                      setShowTracker(true);
                      void runOrderLookup(confirmedOrder.orderNo, confirmedOrder.customerPhone);
                    }}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-white rounded-md"
                    style={{ backgroundColor: accent }}
                  >
                    <PackageSearch className="w-3.5 h-3.5" />
                    {t('यो अर्डर ट्र्याक गर्नुहोस्', 'Track This Order')}
                  </button>
                  {config.allowWhatsappOrder && (
                    <a
                      href={buildOrderToShopWhatsAppHref({
                        shopName: config.shopName,
                        shopWhatsapp: config.whatsappNumber,
                        orderNo: confirmedOrder.orderNo,
                        customerName: confirmedOrder.customerName,
                        customerPhone: confirmedOrder.customerPhone,
                        deliveryArea: confirmedOrder.deliveryArea,
                        addressLandmark: confirmedOrder.addressLandmark,
                        paymentMethod: confirmedOrder.paymentMethod,
                        paymentRef: confirmedOrder.paymentRef,
                        items: confirmedOrder.items,
                        subtotal: confirmedOrder.subtotal,
                        deliveryFee: confirmedOrder.deliveryFee,
                        total: confirmedOrder.total,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      {t('WhatsApp मा सारांश पठाउनुहोस्', 'Send Order Summary on WhatsApp')}
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowBag(false);
                      setCheckoutStep('bag');
                    }}
                    className="w-full min-h-[42px] py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    {t('किनमेल जारी राख्नुहोस्', 'Continue Shopping')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer Order Tracking Drawer */}
      {showTracker && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <PackageSearch className="w-4 h-4" style={{ color: accent }} />
                <h2 className="text-sm font-bold text-slate-900">
                  {t('अर्डर स्थिति ट्र्याक गर्नुहोस्', 'Track Your Order')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowTracker(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runOrderLookup(trackOrderNo, trackPhone);
                }}
                className="space-y-3 text-xs"
              >
                <p className="text-slate-600 leading-relaxed">
                  {t(
                    'अर्डर नम्बर र मोबाइल नम्बरका अन्तिम ४ अंक राखेर प्रत्यक्ष स्थिति हेर्नुहोस्।',
                    'Enter your Order No and the last 4 digits of your phone number to check live delivery progress.'
                  )}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {t('अर्डर नम्बर', 'Order No')}
                    </label>
                    <input
                      type="text"
                      value={trackOrderNo}
                      onChange={(e) => setTrackOrderNo(e.target.value.toUpperCase())}
                      placeholder="ORD-1234"
                      className="w-full px-3 py-2.5 text-sm font-mono border border-slate-200 rounded-md outline-none focus:border-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {t('फोन (अन्तिम ४ अंक)', 'Phone (last 4 digits)')}
                    </label>
                    <input
                      type="tel"
                      value={trackPhone}
                      onChange={(e) => setTrackPhone(e.target.value)}
                      placeholder="98XX..1234"
                      className="w-full px-3 py-2.5 text-sm font-mono border border-slate-200 rounded-md outline-none focus:border-slate-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={trackLoading}
                  className="w-full min-h-[44px] py-2.5 text-xs font-semibold text-white rounded-md disabled:opacity-60"
                  style={{ backgroundColor: accent }}
                >
                  {trackLoading
                    ? t('खोजिँदैछ...', 'Checking status...')
                    : t('स्थिति हेर्नुहोस्', 'Check Order Status')}
                </button>
              </form>

              {trackError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">
                  {trackError}
                </div>
              )}

              {trackedOrder && (
                <div className="border border-slate-200 rounded-lg p-4 space-y-4 bg-slate-50/70 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-slate-500">{t('अर्डर', 'Order')}</p>
                      <p className="text-base font-bold font-mono text-slate-900">
                        {trackedOrder.orderNo}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {trackedOrder.dateAd} ({trackedOrder.dateBs})
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        trackedOrder.status === 'Cancelled'
                          ? 'text-rose-600'
                          : trackedOrder.status === 'Delivered'
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {t(STATUS_LABELS[trackedOrder.status].ne, STATUS_LABELS[trackedOrder.status].en)}
                    </span>
                  </div>

                  {trackedOrder.status === 'Cancelled' ? (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-700">
                      {t(
                        'यो अर्डर रद्द गरिएको छ। थप जानकारीका लागि पसलमा सम्पर्क गर्नुहोस्।',
                        'This order was cancelled. Please contact the shop if you have any questions.'
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      {TRACK_STEPS.map((step, idx) => {
                        const currentIdx = TRACK_STEPS.indexOf(trackedOrder.status);
                        const done = idx <= currentIdx;
                        return (
                          <div key={step} className="flex items-center gap-3">
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                done ? 'text-white' : 'bg-slate-200 text-slate-500'
                              }`}
                              style={done ? { backgroundColor: accent } : undefined}
                            >
                              {done ? '✓' : idx + 1}
                            </span>
                            <span className={done ? 'font-semibold text-slate-900' : 'text-slate-400'}>
                              {t(STATUS_LABELS[step].ne, STATUS_LABELS[step].en)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="border-t border-slate-200 pt-3 space-y-1.5">
                    <p className="font-semibold text-slate-800">
                      {t('अर्डर गरिएका सामानहरू', 'Items')} ({trackedOrder.itemCount})
                    </p>
                    <ul className="space-y-1 text-slate-600">
                      {trackedOrder.itemsSummary.map((line, i) => (
                        <li key={i} className="truncate">
                          · {line}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-t border-slate-200 pt-3 space-y-1">
                    <div className="flex justify-between text-slate-600">
                      <span>{t('क्षेत्र', 'Area')}</span>
                      <span>{trackedOrder.deliveryArea}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>{t('भुक्तानी', 'Payment')}</span>
                      <span>{trackedOrder.paymentMethod}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 pt-1">
                      <span>{t('जम्मा', 'Total')}</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(trackedOrder.total, 'NPR')}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-16 sm:bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2 rounded-md text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

function getEnabledPayments(cfg: PublicStorefrontConfig): OnlineOrderPaymentMethod[] {
  const list: OnlineOrderPaymentMethod[] = [];
  if (cfg.paymentConfig.cod) list.push('COD');
  if (cfg.paymentConfig.fonepayQr) list.push('Fonepay QR');
  if (cfg.paymentConfig.esewa) list.push('eSewa');
  if (cfg.paymentConfig.khalti) list.push('Khalti');
  return list.length > 0 ? list : ['COD'];
}
