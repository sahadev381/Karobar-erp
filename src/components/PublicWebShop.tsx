import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { formatMoney } from '../types/erp';
import {
  OnlineOrder,
  OnlineOrderPaymentMethod,
  PublicCatalogItem,
  PublicStorefrontConfig,
  STOREFRONT_LIMITS,
  StorefrontCartItem,
} from '../types/storefront';
import { createPublicOnlineOrder, fetchPublicStorefront } from '../lib/storefrontService';
import { buildOrderToShopWhatsAppHref } from '../lib/whatsapp';
import { StorefrontBlockRenderer } from './StorefrontBlockRenderer';
import { OfflineIndicator } from './OfflineIndicator';

interface PublicWebShopProps {
  slug: string;
}

export function PublicWebShop({ slug }: PublicWebShopProps) {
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

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const cartStorageKey = `ledgersheet_cart_${slug}`;

  const notify = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  };

  // Load persisted cart per shop slug
  useEffect(() => {
    try {
      const raw = localStorage.getItem(cartStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StorefrontCartItem[];
        if (Array.isArray(parsed)) setCart(parsed);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [cartStorageKey]);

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
  const effectiveDeliveryFee = useMemo(() => {
    if (!config || cart.length === 0) return 0;
    if (config.freeDeliveryAbove > 0 && subtotal >= config.freeDeliveryAbove) return 0;
    return config.deliveryFee;
  }, [config, cart.length, subtotal]);
  const grandTotal = subtotal + effectiveDeliveryFee;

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
    notify(`Added ${item.name} to bag`);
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
      setFormError('Please enter your full name.');
      return false;
    }
    if (phoneDigits.length < 7) {
      setFormError('Please enter a valid mobile number.');
      return false;
    }
    if (!landmark) {
      setFormError('Please enter your street address or landmark.');
      return false;
    }
    if (cart.length === 0) {
      setFormError('Your shopping bag is empty.');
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
        total: grandTotal,
      });
      setConfirmedOrder(order);
      setCart([]);
      setCheckoutStep('done');
    } catch {
      setFormError('Could not place your order right now. Please try again or order via WhatsApp.');
    } finally {
      setSubmitting(false);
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
          <h1 className="text-lg font-bold text-slate-900">Store not available</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            This online shop link is either unpublished or does not exist. Please check the URL or
            contact the shop owner directly.
          </p>
        </div>
      </div>
    );
  }

  const accent = config.accentColor || '#107c41';

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-5 h-14 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('All');
              setSearchQuery('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 truncate max-w-[180px] sm:max-w-none"
          >
            {config.shopName}
          </button>

          {/* Zone 2: Concise category nav links */}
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
              All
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

          {/* Zone 3: Single primary action (Shopping Bag) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Search products"
              onClick={scrollToProducts}
              className="p-2 text-slate-600 hover:text-slate-900 rounded-md md:hidden"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCheckoutStep('bag');
                setShowBag(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              style={{ backgroundColor: accent }}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">Bag ({cartCount})</span>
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
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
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
                    ? `In Stock${activeProduct.stockQty > 0 ? ` · ${activeProduct.stockQty} available` : ''}`
                    : 'Currently Out of Stock'}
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
                <span className="text-xs font-medium text-slate-600">Quantity</span>
                <div className="flex items-center border border-slate-200 rounded-md">
                  <button
                    type="button"
                    onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                    className="p-2 text-slate-600 hover:bg-slate-50"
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
                    className="p-2 text-slate-600 hover:bg-slate-50"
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
                className="w-full py-3 text-sm font-semibold text-white rounded-md disabled:opacity-40 transition-opacity hover:opacity-90"
                style={{ backgroundColor: accent }}
              >
                Add to Bag — {formatMoney(activeProduct.price * detailQty, 'NPR')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shopping Bag & Quick Checkout Drawer */}
      {showBag && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col shadow-xl overflow-hidden">
            {/* Drawer Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                {checkoutStep === 'checkout' && (
                  <button
                    type="button"
                    onClick={() => setCheckoutStep('bag')}
                    className="p-1 text-slate-600 hover:text-slate-900 rounded"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <h2 className="text-sm font-bold text-slate-900">
                  {checkoutStep === 'bag'
                    ? `Shopping Bag (${cartCount})`
                    : checkoutStep === 'checkout'
                      ? 'Quick Checkout'
                      : 'Order Confirmed'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowBag(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step 1: Bag */}
            {checkoutStep === 'bag' && (
              <>
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {cart.length === 0 ? (
                    <div className="p-12 text-center space-y-2">
                      <ShoppingBag className="w-9 h-9 text-slate-300 mx-auto" />
                      <p className="text-sm font-medium text-slate-700">Your bag is empty</p>
                      <p className="text-xs text-slate-500">
                        Tap any product to add it to your order.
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
                                className="p-1 text-slate-600 hover:bg-slate-50"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center text-xs font-mono tabular-nums">
                                {it.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(it.productId, 1)}
                                className="p-1 text-slate-600 hover:bg-slate-50"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeFromCart(it.productId)}
                              className="p-1 text-slate-400 hover:text-rose-600"
                              aria-label="Remove item"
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
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal</span>
                        <span className="font-mono tabular-nums">{formatMoney(subtotal, 'NPR')}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Delivery</span>
                        <span className="font-mono tabular-nums">
                          {effectiveDeliveryFee === 0 ? 'Free' : formatMoney(effectiveDeliveryFee, 'NPR')}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                        <span>Total</span>
                        <span className="font-mono tabular-nums">{formatMoney(grandTotal, 'NPR')}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setCheckoutStep('checkout');
                      }}
                      className="w-full py-3 text-sm font-semibold text-white rounded-md transition-opacity hover:opacity-90"
                      style={{ backgroundColor: accent }}
                    >
                      Proceed to Checkout
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Step 2: Checkout Form */}
            {checkoutStep === 'checkout' && (
              <form onSubmit={handlePlaceOrder} className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                  {formError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-rose-700 font-medium">
                      {formError}
                    </div>
                  )}

                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-900">Delivery Details</h3>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g., Sita Shrestha"
                        className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-md outline-none focus:border-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Mobile Number (+977)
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
                      <label className="block font-medium text-slate-700 mb-1">Delivery Area</label>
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
                        Street / Landmark
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={STOREFRONT_LIMITS.maxOrderLandmarkLen}
                        value={addressLandmark}
                        onChange={(e) => setAddressLandmark(e.target.value)}
                        placeholder="Tole, ward, or nearby landmark"
                        className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-md outline-none focus:border-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Order Note (optional)
                      </label>
                      <input
                        type="text"
                        maxLength={STOREFRONT_LIMITS.maxOrderNotesLen}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Preferred delivery time or instructions"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md outline-none focus:border-slate-500"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-900">Payment Method</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {enabledPayments.map((method) => {
                        const selected = paymentMethod === method;
                        return (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`px-3 py-2.5 text-xs font-semibold rounded-md border text-left transition-colors ${
                              selected
                                ? 'text-slate-900 bg-emerald-50/60'
                                : 'text-slate-600 bg-white border-slate-200 hover:border-slate-300'
                            }`}
                            style={selected ? { borderColor: accent } : undefined}
                          >
                            {method === 'COD' ? 'Cash on Delivery' : method}
                          </button>
                        );
                      })}
                    </div>

                    {paymentMethod !== 'COD' && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                        <p className="text-[11px] text-slate-600">
                          {config.paymentConfig.qrPaymentId
                            ? `Pay ${formatMoney(grandTotal, 'NPR')} to ID: `
                            : `Complete payment via ${paymentMethod} and enter your transaction code below (or pay on confirmation).`}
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
                          placeholder="Transaction / Ref code (optional)"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded font-mono outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatMoney(subtotal, 'NPR')}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery ({deliveryArea})</span>
                      <span className="font-mono tabular-nums">
                        {effectiveDeliveryFee === 0 ? 'Free' : formatMoney(effectiveDeliveryFee, 'NPR')}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                      <span>Total Payable</span>
                      <span className="font-mono tabular-nums">{formatMoney(grandTotal, 'NPR')}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 border-t border-slate-200 bg-white space-y-2 shrink-0">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 text-sm font-semibold text-white rounded-md disabled:opacity-60 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: accent }}
                  >
                    {submitting
                      ? 'Placing Order...'
                      : `Place Order — ${formatMoney(grandTotal, 'NPR')}`}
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
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Order on WhatsApp
                    </a>
                  )}
                </div>
              </form>
            )}

            {/* Step 3: Confirmation */}
            {checkoutStep === 'done' && confirmedOrder && (
              <div className="flex-1 overflow-y-auto p-6 flex flex-col justify-between">
                <div className="text-center space-y-4 py-6">
                  <CheckCircle2
                    className="w-12 h-12 mx-auto"
                    style={{ color: accent }}
                  />
                  <div>
                    <p className="text-xs font-medium text-slate-500">Order Confirmed</p>
                    <h3 className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                      {confirmedOrder.orderNo}
                    </h3>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                      Thank you, {confirmedOrder.customerName}. {config.shopName} has received your
                      order and will contact you on{' '}
                      <span className="font-mono font-medium">{confirmedOrder.customerPhone}</span>.
                    </p>
                  </div>

                  <div className="text-left border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Date</span>
                      <span className="font-mono tabular-nums">
                        {confirmedOrder.dateAd} ({confirmedOrder.dateBs})
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Payment</span>
                      <span className="font-medium text-slate-900">
                        {confirmedOrder.paymentMethod}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery</span>
                      <span className="text-right text-slate-900">
                        {confirmedOrder.deliveryArea}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(confirmedOrder.total, 'NPR')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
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
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold text-white rounded-md"
                      style={{ backgroundColor: accent }}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Send Order Summary on WhatsApp
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowBag(false);
                      setCheckoutStep('bag');
                    }}
                    className="w-full py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    Continue Shopping
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2 rounded-md text-xs font-medium shadow-lg">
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
