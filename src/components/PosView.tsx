import { useMemo, useRef, useState } from 'react';
import { ScanBarcode, Search, Plus, Minus, Trash2, Printer, X, ShoppingBag, AlertCircle, Package, Camera, AlertTriangle } from 'lucide-react';
import {
  Account,
  BillTemplate,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  PAYMENT_METHODS,
  PRICE_TIERS,
  PaymentMethod,
  PriceTier,
  Product,
  Sale,
  SaleStatus,
  createDefaultBillTemplate,
  formatMoney,
  getExpiryStatus,
  getProductPriceForTier,
  todayIso,
} from '../types/erp';
import { MultiSaleHeaderInput, MultiSaleLineInput } from '../lib/erpService';
import { BillPreview } from './BillPreview';
import { CameraQrScannerModal } from './CameraQrScannerModal';

interface CartItem {
  product: Product;
  qty: number;
  unitPrice: number;
  discount: number;
}

interface PosViewProps {
  currency: CurrencyCode;
  shopName: string;
  defaultTaxRate: number;
  defaultPriceTier: PriceTier;
  preventOutOfStock: boolean;
  dateMode: DateDisplayMode;
  products: Product[];
  customers: Customer[];
  accounts: Account[];
  billTemplate?: BillTemplate;
  nextInvoiceNo: string;
  onCreateMultiSale: (
    header: MultiSaleHeaderInput,
    lines: MultiSaleLineInput[],
    opts: { linkedCustomer?: Customer; linkedAccount?: Account }
  ) => Promise<Sale[]>;
}

export function PosView({
  currency,
  shopName,
  defaultTaxRate,
  defaultPriceTier,
  preventOutOfStock,
  dateMode,
  products,
  customers,
  accounts,
  billTemplate,
  nextInvoiceNo,
  onCreateMultiSale,
}: PosViewProps) {
  const effectiveTemplate = billTemplate ?? createDefaultBillTemplate(shopName);
  const scanRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [tier, setTier] = useState<PriceTier>(defaultPriceTier);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState('Walk-in Customer');
  const [discount, setDiscount] = useState(0);
  const [applyTax, setApplyTax] = useState(defaultTaxRate > 0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id ?? '');
  const [paidInput, setPaidInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [printedSales, setPrintedSales] = useState<Sale[] | null>(null);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [mobilePane, setMobilePane] = useState<'products' | 'cart'>('products');

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, search, category]);

  const addToCart = (product: Product) => {
    setNotice(null);
    if (preventOutOfStock && product.stockQty <= 0) {
      setNotice(`${product.name} is out of stock.`);
      return;
    }
    const exp = getExpiryStatus(product.expiryDate);
    if (exp.state === 'expired') {
      setNotice(`Warning: ${product.name} expired on ${product.expiryDate}!`);
    } else if (exp.state === 'near') {
      setNotice(`Near expiry: ${product.name} expires in ${exp.daysLeft} day${exp.daysLeft === 1 ? '' : 's'} (${product.expiryDate}).`);
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (preventOutOfStock && existing.qty + 1 > product.stockQty) {
          setNotice(`Only ${product.stockQty} ${product.unit} available for ${product.name}.`);
          return prev;
        }
        return prev.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { product, qty: 1, unitPrice: getProductPriceForTier(product, tier), discount: 0 }];
    });
  };

  const handleCameraScanCode = (rawCode: string) => {
    const q = rawCode.trim().toLowerCase();
    if (!q) return;
    const match = products.find(
      (p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q
    );
    if (match) {
      addToCart(match);
    } else {
      setNotice(`No product found for QR code "${rawCode.trim()}".`);
    }
  };

  const handleScanEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = products.find(
      (p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q
    );
    const target = exact ?? (filteredProducts.length === 1 ? filteredProducts[0] : undefined);
    if (target) {
      addToCart(target);
      setSearch('');
    } else {
      setNotice(`No single barcode/SKU match for "${search.trim()}".`);
    }
  };

  const handleTierSwitch = (nextTier: PriceTier) => {
    setTier(nextTier);
    setCart((prev) =>
      prev.map((item) => ({
        ...item,
        unitPrice: getProductPriceForTier(item.product, nextTier),
      }))
    );
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    const item = cart.find((i) => i.product.id === productId);
    if (item && preventOutOfStock && nextQty > item.product.stockQty) {
      setNotice(`Only ${item.product.stockQty} ${item.product.unit} in stock.`);
      return;
    }
    setNotice(null);
    setCart((prev) => prev.map((i) => (i.product.id === productId ? { ...i, qty: nextQty } : i)));
  };

  const cartCount = cart.reduce((acc, i) => acc + i.qty, 0);
  const subtotal = cart.reduce((acc, i) => acc + Math.max(0, i.qty * i.unitPrice - i.discount), 0);
  const safeDiscount = Math.min(subtotal, Math.max(0, discount));
  const taxable = Math.max(0, subtotal - safeDiscount);
  const taxAmount = applyTax ? Number(((taxable * defaultTaxRate) / 100).toFixed(2)) : 0;
  const total = Number((taxable + taxAmount).toFixed(2));
  const isCredit = paymentMethod === 'Credit';
  const paidAmount = isCredit
    ? 0
    : paidInput.trim() === ''
    ? total
    : Math.min(total, Math.max(0, Number(paidInput) || 0));
  const due = Math.max(0, Number((total - paidAmount).toFixed(2)));
  const status: SaleStatus = due <= 0.01 ? 'Paid' : paidAmount > 0.01 ? 'Partial' : 'Pending';

  const belowCostItems = useMemo(() => {
    return cart
      .map((item) => {
        const net = Math.max(0, item.qty * item.unitPrice - item.discount);
        const share = subtotal > 0 ? net / subtotal : 1 / Math.max(1, cart.length);
        const effectiveRevenue = net - safeDiscount * share;
        const effectiveUnitRate = item.qty > 0 ? effectiveRevenue / item.qty : 0;
        const costTotal = item.qty * item.product.costPrice;
        const loss = costTotal - effectiveRevenue;
        return {
          productId: item.product.id,
          name: item.product.name,
          costPrice: item.product.costPrice,
          effectiveUnitRate,
          loss,
          isBelowCost: item.product.costPrice > 0 && effectiveRevenue + 0.001 < costTotal,
        };
      })
      .filter((x) => x.isBelowCost);
  }, [cart, subtotal, safeDiscount]);
  const belowCostTotalLoss = belowCostItems.reduce((acc, x) => acc + x.loss, 0);

  const handleCheckout = async (shouldPrint: boolean) => {
    if (cart.length === 0) return;
    setSaving(true);
    setNotice(null);
    try {
      const lines: MultiSaleLineInput[] = cart.map((item) => {
        const net = Math.max(0, item.qty * item.unitPrice - item.discount);
        const share = subtotal > 0 ? net / subtotal : 1 / cart.length;
        return {
          productId: item.product.id,
          sku: item.product.sku,
          productName: item.product.name,
          qty: item.qty,
          unitPrice: item.unitPrice,
          unitCost: item.product.costPrice,
          discount: Number((item.discount + safeDiscount * share).toFixed(2)),
          taxAmount: Number((taxAmount * share).toFixed(2)),
        };
      });
      const linkedCustomer = customers.find((c) => c.name === selectedCustomer);
      const linkedAccount = accounts.find((a) => a.id === selectedAccountId);
      const created = await onCreateMultiSale(
        {
          invoiceNo: nextInvoiceNo,
          date: todayIso(),
          customerName: selectedCustomer,
          paymentMethod,
          status,
          paidAmount,
        },
        lines,
        { linkedCustomer, linkedAccount }
      );
      setCart([]);
      setDiscount(0);
      setPaidInput('');
      if (shouldPrint && created.length > 0) {
        setPrintedSales(created);
      }
      scanRef.current?.focus();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-slate-50 overflow-hidden">
      {/* Mobile segmented switcher */}
      <div className="lg:hidden shrink-0 grid grid-cols-2 bg-white border-b border-slate-200">
        <button
          type="button"
          onClick={() => setMobilePane('products')}
          className={`min-h-[44px] px-3 text-xs font-semibold border-b-2 transition-colors ${
            mobilePane === 'products'
              ? 'border-[#107c41] text-[#0d6835] bg-[#f4fbf7]'
              : 'border-transparent text-slate-600'
          }`}
        >
          Products
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('cart')}
          className={`min-h-[44px] px-3 text-xs font-semibold border-b-2 transition-colors tabular-nums ${
            mobilePane === 'cart'
              ? 'border-[#107c41] text-[#0d6835] bg-[#f4fbf7]'
              : 'border-transparent text-slate-600'
          }`}
        >
          Cart ({cartCount} · {formatMoney(total, currency)})
        </button>
      </div>

      {/* Left: Catalog & Barcode Search */}
      <div
        className={`flex-1 min-w-0 min-h-0 flex-col overflow-hidden border-r border-slate-200 bg-white ${
          mobilePane === 'products' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        <div className="p-3 border-b border-slate-200 bg-slate-50 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <ScanBarcode className="w-4 h-4 text-[#107c41] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={scanRef}
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleScanEnter}
                placeholder="Scan barcode, type SKU or search product (Enter to add)..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCameraScanner(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md whitespace-nowrap shrink-0"
              title="Scan product QR code with phone camera"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Scan QR</span>
            </button>
            <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs shrink-0">
              {PRICE_TIERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTierSwitch(t.id)}
                  className={`px-2.5 py-1 rounded font-medium transition-colors ${
                    tier === t.id ? 'bg-white text-[#0d6835] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? 'bg-[#107c41] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {notice && (
            <div className="px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {filteredProducts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-2 py-12">
              <Search className="w-6 h-6" />
              <p>No products match your search.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {filteredProducts.map((p) => {
                const price = getProductPriceForTier(p, tier);
                const out = p.stockQty <= 0;
                const low = !out && p.stockQty <= p.reorderLevel;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    disabled={preventOutOfStock && out}
                    className={`text-left p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2 ${
                      out && preventOutOfStock
                        ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                        : 'bg-white border-slate-200 hover:border-[#107c41] hover:bg-[#f6fbf8]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-12 h-12 rounded-md shrink-0 bg-slate-100 border border-slate-200/80 overflow-hidden flex items-center justify-center">
                        {p.imageDataUrl ? (
                          <img
                            src={p.imageDataUrl}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Package className="w-4 h-4 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono text-slate-500">
                          <span className="truncate">{p.sku}</span>
                          <span
                            className={
                              out ? 'text-red-600 font-semibold shrink-0' : low ? 'text-amber-700 font-semibold shrink-0' : 'text-slate-500 shrink-0'
                            }
                          >
                            {p.stockQty} {p.unit}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-900 line-clamp-2 leading-snug">
                          {p.name}
                        </div>
                        {(() => {
                          const exp = getExpiryStatus(p.expiryDate);
                          if (exp.state === 'expired') {
                            return <div className="mt-0.5 text-[10px] font-semibold text-red-600">Expired</div>;
                          }
                          if (exp.state === 'near') {
                            return <div className="mt-0.5 text-[10px] font-semibold text-amber-700">Exp {exp.daysLeft}d</div>;
                          }
                          return null;
                        })()}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-xs font-bold text-[#107c41]">
                      {formatMoney(price, currency)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Cart & Checkout */}
      <div
        className={`w-full lg:w-[370px] xl:w-[400px] shrink-0 bg-white flex-col min-h-0 ${
          mobilePane === 'cart' ? 'flex flex-1 lg:flex-initial' : 'hidden lg:flex'
        }`}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#107c41]" />
            <span className="text-xs font-semibold text-slate-900">
              Current Bill · <span className="font-mono">{nextInvoiceNo}</span>
            </span>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-[11px] font-medium text-red-600 hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        <div className="px-4 py-2.5 border-b border-slate-200">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Customer</label>
          <select
            value={selectedCustomer}
            onChange={(e) => setSelectedCustomer(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
          >
            <option value="Walk-in Customer">Walk-in Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
                {c.phone ? ` · ${c.phone}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Cart lines */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs py-10 gap-1">
              <ScanBarcode className="w-6 h-6 text-slate-300" />
              <p>Click a product or scan a barcode to start billing.</p>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.product.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-900 truncate">{item.product.name}</div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                    <span>{formatMoney(item.unitPrice, currency)} / {item.product.unit}</span>
                    {item.product.costPrice > 0 && item.unitPrice < item.product.costPrice && (
                      <span className="text-red-600 font-semibold font-sans">
                        Below cost ({formatMoney(item.product.costPrice, currency)})
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, item.qty - 1)}
                    className="p-1 border border-slate-200 rounded hover:bg-slate-100"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-7 text-center font-mono tabular-nums font-semibold">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, item.qty + 1)}
                    className="p-1 border border-slate-200 rounded hover:bg-slate-100"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, 0)}
                    className="p-1 text-slate-400 hover:text-red-600 ml-0.5"
                    aria-label="Remove item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Summary & checkout buttons */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Discount (NRS)</label>
              <input
                type="number"
                step="any"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2 py-1.5 font-mono tabular-nums bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>{pm}</option>
                ))}
              </select>
            </div>
            {!isCredit && (
              <>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Paid Now</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder={String(total)}
                    value={paidInput}
                    onChange={(e) => setPaidInput(e.target.value)}
                    className="w-full px-2 py-1.5 font-mono tabular-nums bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Account</label>
                  <select
                    value={selectedAccountId}
                    onChange={(e) => setSelectedAccountId(e.target.value)}
                    disabled={accounts.length === 0}
                    className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none disabled:bg-slate-100"
                  >
                    {accounts.length === 0 ? (
                      <option value="">Default</option>
                    ) : (
                      accounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))
                    )}
                  </select>
                </div>
              </>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={applyTax}
              onChange={(e) => setApplyTax(e.target.checked)}
              className="accent-[#107c41]"
            />
            <span>VAT / Tax ({defaultTaxRate}%)</span>
          </label>

          <div className="pt-2 border-t border-slate-200 font-mono tabular-nums space-y-1">
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">Subtotal</span>
              <span>{formatMoney(subtotal, currency)}</span>
            </div>
            {applyTax && (
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">VAT</span>
                <span>{formatMoney(taxAmount, currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
              <span className="font-sans">Total</span>
              <span>{formatMoney(total, currency)}</span>
            </div>
            {due > 0 && (
              <div className="flex justify-between text-[11px] text-amber-700 font-semibold">
                <span className="font-sans">Udhaaro / Due</span>
                <span>{formatMoney(due, currency)}</span>
              </div>
            )}
          </div>

          {belowCostItems.length > 0 && (
            <div className="px-2.5 py-2 bg-red-50 border border-red-200 rounded-md text-[11px] text-red-700 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Below-Cost Alert!</span> {belowCostItems.length} item
                {belowCostItems.length === 1 ? '' : 's'} priced below purchase cost (loss{' '}
                <span className="font-mono font-semibold">{formatMoney(belowCostTotalLoss, currency)}</span>).
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={cart.length === 0 || saving}
              onClick={() => handleCheckout(false)}
              className="py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-md"
            >
              Save Bill
            </button>
            <button
              type="button"
              disabled={cart.length === 0 || saving}
              onClick={() => handleCheckout(true)}
              className="py-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              Save &amp; Print
            </button>
          </div>
        </div>
      </div>

      {/* Print Bill Modal */}
      {printedSales && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-auto">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl overflow-hidden my-auto">
            <div className="no-print px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-semibold text-slate-700">
                Bill Saved · {printedSales[0].invoiceNo}
              </span>
              <button type="button" onClick={() => setPrintedSales(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-slate-50 overflow-auto max-h-[75vh] print:p-0 print:bg-white print:max-h-none">
              <BillPreview
                template={effectiveTemplate}
                sales={printedSales}
                customer={customers.find((c) => c.name === printedSales[0].customerName)}
                currency={currency}
                dateMode={dateMode}
              />
            </div>
            <div className="no-print px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrintedSales(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {showCameraScanner && (
        <CameraQrScannerModal
          title="Scan Stock QR to Cart"
          subtitle="Keep scanning items — each QR adds +1 to your POS bill."
          continuous
          onScan={handleCameraScanCode}
          onClose={() => setShowCameraScanner(false)}
        />
      )}
    </div>
  );
}
