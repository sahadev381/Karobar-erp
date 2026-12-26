import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScanBarcode,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  X,
  ShoppingBag,
  AlertCircle,
  Package,
  Camera,
  AlertTriangle,
  PauseCircle,
  PlayCircle,
  UserPlus,
  Volume2,
  VolumeX,
  Keyboard,
} from 'lucide-react';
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
  makeSafeId,
  todayIso,
} from '../types/erp';
import { MultiSaleHeaderInput, MultiSaleLineInput } from '../lib/erpService';
import { SplitPaymentLeg, getHeldBillsStorageKey } from '../lib/offlineQueue';
import { playErrorBeep, playScanBeep } from '../lib/sound';
import { BillPreview } from './BillPreview';
import { CameraQrScannerModal } from './CameraQrScannerModal';
import { DualDatePicker } from './DualDatePicker';

interface CartItem {
  product: Product;
  qty: number;
  unitPrice: number;
  discount: number;
}

interface HeldBill {
  id: string;
  label: string;
  savedAt: string;
  customerName: string;
  tier: PriceTier;
  discount: number;
  applyTax: boolean;
  cart: {
    productId: string;
    sku: string;
    name: string;
    unit: string;
    costPrice: number;
    sellPrice: number;
    wholesalePrice?: number;
    mrpPrice?: number;
    qty: number;
    unitPrice: number;
    discount: number;
  }[];
}

const PAYMENT_METHOD_NE: Record<PaymentMethod, string> = {
  Cash: 'नगद (Cash)',
  Card: 'कार्ड (Card)',
  'Bank Transfer': 'बैंक ट्रान्सफर',
  'Digital Wallet': 'डिजिटल वालेट (eSewa/Khalti)',
  Credit: 'उधारो (Credit)',
};

const TIER_LABEL_NE: Record<PriceTier, string> = {
  retail: 'खुद्रा',
  wholesale: 'थोक',
  mrp: 'MRP',
};

interface PosViewProps {
  uid?: string;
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
    opts: {
      linkedCustomer?: Customer;
      linkedAccount?: Account;
      accountDeposits?: { account: Account; amount: number }[];
      splitLegs?: SplitPaymentLeg[];
    }
  ) => Promise<Sale[]>;
  onQuickAddCustomer?: (input: { name: string; phone: string; balanceDue?: number }) => Promise<Customer>;
}

const SOUND_KEY = 'ledgersheet_pos_sound_v1';

export function PosView({
  uid = 'default',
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
  onQuickAddCustomer,
}: PosViewProps) {
  const effectiveTemplate = billTemplate ?? createDefaultBillTemplate(shopName);
  const scanRef = useRef<HTMLInputElement>(null);
  const heldStorageKey = getHeldBillsStorageKey(uid);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [tier, setTier] = useState<PriceTier>(defaultPriceTier);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState('Walk-in Customer');
  const [billDate, setBillDate] = useState(todayIso());
  const [discount, setDiscount] = useState(0);
  const [applyTax, setApplyTax] = useState(defaultTaxRate > 0);
  const [paymentMode, setPaymentMode] = useState<'single' | 'split'>('single');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id ?? '');
  const [paidInput, setPaidInput] = useState('');

  // Split payment legs (e.g., Cash + eSewa)
  const [splitMethod1, setSplitMethod1] = useState<PaymentMethod>('Cash');
  const [splitAccount1, setSplitAccount1] = useState(accounts[0]?.id ?? '');
  const [splitAmount1, setSplitAmount1] = useState('');
  const [splitMethod2, setSplitMethod2] = useState<PaymentMethod>('Digital Wallet');
  const [splitAccount2, setSplitAccount2] = useState(accounts[1]?.id ?? accounts[0]?.id ?? '');

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [printedSales, setPrintedSales] = useState<Sale[] | null>(null);
  const [printedSplitLegs, setPrintedSplitLegs] = useState<SplitPaymentLeg[] | null>(null);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [mobilePane, setMobilePane] = useState<'products' | 'cart'>('products');

  // Sound toggle
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });

  // Held bills
  const [heldBills, setHeldBills] = useState<HeldBill[]>(() => {
    try {
      const raw = localStorage.getItem(heldStorageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as HeldBill[]) : [];
    } catch {
      return [];
    }
  });
  const [showHeldModal, setShowHeldModal] = useState(false);

  // Quick Add Customer modal
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustOpening, setNewCustOpening] = useState('');
  const [addingCustomer, setAddingCustomer] = useState(false);

  // Keep default accounts synced if accounts load after initial render
  useEffect(() => {
    if (!selectedAccountId && accounts[0]?.id) setSelectedAccountId(accounts[0].id);
    if (!splitAccount1 && accounts[0]?.id) setSplitAccount1(accounts[0].id);
    if (!splitAccount2 && (accounts[1]?.id ?? accounts[0]?.id)) {
      setSplitAccount2(accounts[1]?.id ?? accounts[0]?.id ?? '');
    }
  }, [accounts, selectedAccountId, splitAccount1, splitAccount2]);

  // Persist held bills per user
  useEffect(() => {
    try {
      localStorage.setItem(heldStorageKey, JSON.stringify(heldBills));
    } catch {
      // Ignore quota errors
    }
  }, [heldBills, heldStorageKey]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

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

  const addToCart = useCallback(
    (product: Product, fromScanner = false) => {
      setNotice(null);
      if (preventOutOfStock && product.stockQty <= 0) {
        if (soundEnabled) playErrorBeep();
        setNotice(`${product.name} स्टक सकिएको छ।`);
        return;
      }
      const exp = getExpiryStatus(product.expiryDate);
      if (exp.state === 'expired') {
        setNotice(`चेतावनी: ${product.name} को म्याद ${product.expiryDate} मा सकियो!`);
      } else if (exp.state === 'near') {
        setNotice(`म्याद नजिक: ${product.name} (${exp.daysLeft} दिन बाँकी · ${product.expiryDate})`);
      }
      setCart((prev) => {
        const existing = prev.find((i) => i.product.id === product.id);
        if (existing) {
          if (preventOutOfStock && existing.qty + 1 > product.stockQty) {
            if (soundEnabled) playErrorBeep();
            setNotice(`${product.name} को केवल ${product.stockQty} ${product.unit} स्टक बाँकी छ।`);
            return prev;
          }
          if (fromScanner && soundEnabled) playScanBeep();
          return prev.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
        }
        if (fromScanner && soundEnabled) playScanBeep();
        return [...prev, { product, qty: 1, unitPrice: getProductPriceForTier(product, tier), discount: 0 }];
      });
    },
    [preventOutOfStock, soundEnabled, tier]
  );

  const handleCameraScanCode = (rawCode: string) => {
    const q = rawCode.trim().toLowerCase();
    if (!q) return;
    const match = products.find(
      (p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q
    );
    if (match) {
      addToCart(match, true);
    } else {
      if (soundEnabled) playErrorBeep();
      setNotice(`"${rawCode.trim()}" को लागि कुनै सामान भेटिएन।`);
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
      addToCart(target, true);
      setSearch('');
    } else {
      if (soundEnabled) playErrorBeep();
      setNotice(`"${search.trim()}" बारकोड/SKU भेटिएन।`);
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
      if (soundEnabled) playErrorBeep();
      setNotice(`स्टकमा केवल ${item.product.stockQty} ${item.product.unit} छ।`);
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

  // Compute payment amounts for Single vs Split mode
  const isCredit = paymentMode === 'single' && paymentMethod === 'Credit';
  const numericSplit1 = Math.min(total, Math.max(0, Number(splitAmount1) || 0));
  const numericSplit2 = Math.max(0, Number((total - numericSplit1).toFixed(2)));

  const paidAmount =
    paymentMode === 'split'
      ? Number(
          (
            (splitMethod1 === 'Credit' ? 0 : numericSplit1) +
            (splitMethod2 === 'Credit' ? 0 : numericSplit2)
          ).toFixed(2)
        )
      : isCredit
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

  // Hold & Resume Bill handlers
  const handleHoldCurrentBill = useCallback(() => {
    if (cart.length === 0) {
      setShowHeldModal(true);
      return;
    }
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const held: HeldBill = {
      id: makeSafeId('hold'),
      label: selectedCustomer === 'Walk-in Customer' ? `ग्राहक #${heldBills.length + 1}` : selectedCustomer,
      savedAt: timeStr,
      customerName: selectedCustomer,
      tier,
      discount,
      applyTax,
      cart: cart.map((i) => ({
        productId: i.product.id,
        sku: i.product.sku,
        name: i.product.name,
        unit: i.product.unit,
        costPrice: i.product.costPrice,
        sellPrice: i.product.sellPrice,
        wholesalePrice: i.product.wholesalePrice,
        mrpPrice: i.product.mrpPrice,
        qty: i.qty,
        unitPrice: i.unitPrice,
        discount: i.discount,
      })),
    };
    setHeldBills((prev) => [held, ...prev]);
    setCart([]);
    setDiscount(0);
    setPaidInput('');
    setSplitAmount1('');
    setSelectedCustomer('Walk-in Customer');
    setNotice(`बिल "${held.label}" होल्डमा राखियो।`);
  }, [cart, selectedCustomer, heldBills.length, tier, discount, applyTax]);

  const handleResumeHeldBill = (held: HeldBill) => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const restored: CartItem[] = held.cart.map((c) => {
      const liveProd = prodMap.get(c.productId);
      const product: Product = liveProd ?? {
        id: c.productId,
        ownerId: uid,
        sku: c.sku,
        name: c.name,
        category: 'General',
        supplierName: '',
        unit: c.unit,
        costPrice: c.costPrice,
        sellPrice: c.sellPrice,
        wholesalePrice: c.wholesalePrice,
        mrpPrice: c.mrpPrice,
        stockQty: 9999,
        reorderLevel: 0,
      };
      return { product, qty: c.qty, unitPrice: c.unitPrice, discount: c.discount };
    });
    setCart(restored);
    setSelectedCustomer(held.customerName);
    setTier(held.tier);
    setDiscount(held.discount);
    setApplyTax(held.applyTax);
    setHeldBills((prev) => prev.filter((b) => b.id !== held.id));
    setShowHeldModal(false);
    setMobilePane('cart');
    setNotice(`होल्ड गरिएको बिल "${held.label}" फेरि खोलियो।`);
  };

  const handleDiscardHeldBill = (id: string) => {
    setHeldBills((prev) => prev.filter((b) => b.id !== id));
  };

  const handleCheckout = useCallback(
    async (shouldPrint: boolean) => {
      if (cart.length === 0 || saving) return;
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

        let effectiveMethod: PaymentMethod = paymentMethod;
        let accountDeposits: { account: Account; amount: number }[] | undefined;
        let splitLegs: SplitPaymentLeg[] | undefined;

        if (paymentMode === 'split') {
          const acc1 = accounts.find((a) => a.id === splitAccount1);
          const acc2 = accounts.find((a) => a.id === splitAccount2);
          splitLegs = [];
          accountDeposits = [];
          if (numericSplit1 > 0) {
            splitLegs.push({
              method: splitMethod1,
              accountId: splitMethod1 === 'Credit' ? undefined : acc1?.id,
              accountName: splitMethod1 === 'Credit' ? undefined : acc1?.name,
              amount: numericSplit1,
            });
            if (splitMethod1 !== 'Credit' && acc1) {
              accountDeposits.push({ account: acc1, amount: numericSplit1 });
            }
          }
          if (numericSplit2 > 0) {
            splitLegs.push({
              method: splitMethod2,
              accountId: splitMethod2 === 'Credit' ? undefined : acc2?.id,
              accountName: splitMethod2 === 'Credit' ? undefined : acc2?.name,
              amount: numericSplit2,
            });
            if (splitMethod2 !== 'Credit' && acc2) {
              accountDeposits.push({ account: acc2, amount: numericSplit2 });
            }
          }
          effectiveMethod = numericSplit1 >= numericSplit2 ? splitMethod1 : splitMethod2;
        }

        const created = await onCreateMultiSale(
          {
            invoiceNo: nextInvoiceNo,
            date: billDate,
            customerName: selectedCustomer,
            paymentMethod: effectiveMethod,
            status,
            paidAmount,
          },
          lines,
          { linkedCustomer, linkedAccount, accountDeposits, splitLegs }
        );
        setCart([]);
        setDiscount(0);
        setPaidInput('');
        setSplitAmount1('');
        if (shouldPrint && created.length > 0) {
          setPrintedSales(created);
          setPrintedSplitLegs(splitLegs && splitLegs.length > 1 ? splitLegs : null);
        }
        scanRef.current?.focus();
      } finally {
        setSaving(false);
      }
    },
    [
      cart,
      saving,
      subtotal,
      safeDiscount,
      taxAmount,
      customers,
      selectedCustomer,
      accounts,
      selectedAccountId,
      paymentMode,
      paymentMethod,
      splitAccount1,
      splitAccount2,
      splitMethod1,
      splitMethod2,
      numericSplit1,
      numericSplit2,
      nextInvoiceNo,
      billDate,
      status,
      paidAmount,
      onCreateMultiSale,
    ]
  );

  const submitQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickAddCustomer || !newCustName.trim()) return;
    setAddingCustomer(true);
    try {
      const created = await onQuickAddCustomer({
        name: newCustName.trim(),
        phone: newCustPhone.trim(),
        balanceDue: Number(newCustOpening) || 0,
      });
      setSelectedCustomer(created.name);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustOpening('');
      setShowAddCustomer(false);
    } finally {
      setAddingCustomer(false);
    }
  };

  // Desktop keyboard shortcuts (F2 search, F4 QR, F6 hold, F8 save, F9 save & print, Esc close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        setMobilePane('products');
        scanRef.current?.focus();
        scanRef.current?.select();
      } else if (e.key === 'F4') {
        e.preventDefault();
        setShowCameraScanner(true);
      } else if (e.key === 'F6') {
        e.preventDefault();
        handleHoldCurrentBill();
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (cart.length > 0 && !saving) handleCheckout(false);
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (cart.length > 0 && !saving) handleCheckout(true);
      } else if (e.key === 'Escape') {
        if (showCameraScanner) setShowCameraScanner(false);
        else if (showHeldModal) setShowHeldModal(false);
        else if (showAddCustomer) setShowAddCustomer(false);
        else if (printedSales) setPrintedSales(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cart.length,
    saving,
    showCameraScanner,
    showHeldModal,
    showAddCustomer,
    printedSales,
    handleHoldCurrentBill,
    handleCheckout,
  ]);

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
          सामानहरू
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
          कार्ट ({cartCount} · {formatMoney(total, currency)})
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
            <div className="relative flex-1 min-w-[180px]">
              <ScanBarcode className="w-4 h-4 text-[#107c41] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={scanRef}
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleScanEnter}
                placeholder="बारकोड स्क्यान वा SKU / नाम खोज्नुहोस् (F2)..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCameraScanner(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md whitespace-nowrap shrink-0"
              title="लगातार वेबक्याम QR / बारकोड स्क्यान (F4)"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>लाइभ स्क्यान</span>
            </button>
            <button
              type="button"
              onClick={handleHoldCurrentBill}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
              title="बिल होल्ड / पुन: सुरु गर्नुहोस् (F6)"
            >
              <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
              <span>होल्ड ({heldBills.length})</span>
            </button>
            <button
              type="button"
              onClick={toggleSound}
              className={`p-2 rounded-md border shrink-0 transition-colors ${
                soundEnabled
                  ? 'bg-white border-slate-200 text-[#107c41] hover:bg-emerald-50'
                  : 'bg-slate-100 border-slate-200 text-slate-400 hover:bg-slate-200'
              }`}
              title={soundEnabled ? 'स्क्यान बिप आवाज बन्द गर्नुहोस्' : 'स्क्यान बिप आवाज खोल्नुहोस्'}
              aria-label={soundEnabled ? 'स्क्यान आवाज बन्द' : 'स्क्यान आवाज खुला'}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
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
                  {TIER_LABEL_NE[t.id]}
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
                {cat === 'All' ? 'सबै' : cat}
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
              <p>खोजिएको सामान भेटिएन।</p>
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
                    onClick={() => addToCart(p, false)}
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
                            return <div className="mt-0.5 text-[10px] font-semibold text-red-600">म्याद सकियो</div>;
                          }
                          if (exp.state === 'near') {
                            return <div className="mt-0.5 text-[10px] font-semibold text-amber-700">{exp.daysLeft} दिन बाँकी</div>;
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

        {/* Subtle desktop keyboard shortcut bar */}
        <div className="hidden xl:flex items-center gap-4 px-3 py-1.5 border-t border-slate-200 bg-slate-50 text-[10.5px] text-slate-500 shrink-0">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <Keyboard className="w-3 h-3" />
            सर्टकट:
          </span>
          <span><kbd className="font-mono px-1 py-0.5 bg-white border border-slate-200 rounded text-[10px]">F2</kbd> खोज/बारकोड</span>
          <span><kbd className="font-mono px-1 py-0.5 bg-white border border-slate-200 rounded text-[10px]">F4</kbd> QR स्क्यान</span>
          <span><kbd className="font-mono px-1 py-0.5 bg-white border border-slate-200 rounded text-[10px]">F6</kbd> बिल होल्ड</span>
          <span><kbd className="font-mono px-1 py-0.5 bg-white border border-slate-200 rounded text-[10px]">F8</kbd> सेभ बिल</span>
          <span><kbd className="font-mono px-1 py-0.5 bg-white border border-slate-200 rounded text-[10px]">F9</kbd> सेभ र प्रिन्ट</span>
        </div>
      </div>

      {/* Right: Cart & Checkout */}
      <div
        className={`w-full lg:w-[380px] xl:w-[410px] shrink-0 bg-white flex-col min-h-0 ${
          mobilePane === 'cart' ? 'flex flex-1 lg:flex-initial' : 'hidden lg:flex'
        }`}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#107c41]" />
            <span className="text-xs font-semibold text-slate-900">
              हालको बिल · <span className="font-mono">{nextInvoiceNo}</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            {heldBills.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHeldModal(true)}
                className="text-[11px] font-medium text-amber-700 hover:underline tabular-nums"
              >
                होल्ड ({heldBills.length})
              </button>
            )}
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-[11px] font-medium text-red-600 hover:underline"
              >
                खाली गर्नुहोस्
              </button>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 border-b border-slate-200 space-y-2">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">बिल मिति (BS / AD)</label>
            <DualDatePicker
              value={billDate}
              onChange={setBillDate}
              compact
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">ग्राहक</label>
          <div className="flex items-center gap-1.5">
            <select
              value={selectedCustomer}
              onChange={(e) => setSelectedCustomer(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
            >
              <option value="Walk-in Customer">सामान्य ग्राहक (Walk-in)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                  {c.phone ? ` · ${c.phone}` : ''}
                </option>
              ))}
            </select>
            {onQuickAddCustomer && (
              <button
                type="button"
                onClick={() => setShowAddCustomer(true)}
                className="p-1.5 text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md shrink-0"
                title="नयाँ ग्राहक छिटो थप्नुहोस्"
                aria-label="नयाँ ग्राहक थप्नुहोस्"
              >
                <UserPlus className="w-4 h-4" />
              </button>
            )}
          </div>
          </div>
        </div>

        {/* Cart lines */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs py-10 gap-1">
              <ScanBarcode className="w-6 h-6 text-slate-300" />
              <p>बिल बनाउन सामानमा क्लिक वा QR स्क्यान गर्नुहोस्।</p>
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
                        लागत भन्दा कम ({formatMoney(item.product.costPrice, currency)})
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, item.qty - 1)}
                    className="p-1 border border-slate-200 rounded hover:bg-slate-100"
                    aria-label="परिमाण घटाउनुहोस्"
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
                    aria-label="परिमाण बढाउनुहोस्"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, 0)}
                    className="p-1 text-slate-400 hover:text-red-600 ml-0.5"
                    aria-label="सामान हटाउनुहोस्"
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
          {/* Payment mode toggle: Single vs Split */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600">भुक्तानी प्रकार</span>
            <div className="inline-flex p-0.5 bg-slate-200/70 rounded text-[11px]">
              <button
                type="button"
                onClick={() => setPaymentMode('single')}
                className={`px-2.5 py-0.5 rounded font-medium ${
                  paymentMode === 'single' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                एकल
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentMode('split');
                  if (!splitAmount1 && total > 0) {
                    setSplitAmount1(String(Math.round(total / 2)));
                  }
                }}
                className={`px-2.5 py-0.5 rounded font-medium ${
                  paymentMode === 'split' ? 'bg-white text-[#0d6835] shadow-sm' : 'text-slate-600'
                }`}
              >
                स्प्लिट (नगद + eSewa)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">छुट (NRS)</label>
              <input
                type="number"
                step="any"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2 py-1.5 font-mono tabular-nums bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none"
              />
            </div>

            {paymentMode === 'single' ? (
              <>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">माध्यम</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>{PAYMENT_METHOD_NE[pm]}</option>
                    ))}
                  </select>
                </div>
                {!isCredit && (
                  <>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">अहिले प्राप्त</label>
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
                      <label className="block text-[11px] text-slate-500 mb-0.5">खाता</label>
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
              </>
            ) : (
              <div className="flex items-end pb-1">
                <span className="text-[11px] text-slate-500">२ वटा माध्यममा बाँड्नुहोस्</span>
              </div>
            )}
          </div>

          {paymentMode === 'split' && (
            <div className="p-2.5 bg-white border border-slate-200 rounded-md space-y-2">
              <div className="grid grid-cols-12 gap-1.5 items-center">
                <select
                  value={splitMethod1}
                  onChange={(e) => setSplitMethod1(e.target.value as PaymentMethod)}
                  className="col-span-5 px-1.5 py-1 text-[11px] border border-slate-200 rounded bg-white outline-none"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>{PAYMENT_METHOD_NE[pm]}</option>
                  ))}
                </select>
                <select
                  value={splitAccount1}
                  onChange={(e) => setSplitAccount1(e.target.value)}
                  disabled={splitMethod1 === 'Credit' || accounts.length === 0}
                  className="col-span-4 px-1.5 py-1 text-[11px] border border-slate-200 rounded bg-white outline-none disabled:bg-slate-100"
                >
                  {accounts.length === 0 ? (
                    <option value="">खाता</option>
                  ) : (
                    accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)
                  )}
                </select>
                <input
                  type="number"
                  step="any"
                  min="0"
                  max={total}
                  value={splitAmount1}
                  onChange={(e) => setSplitAmount1(e.target.value)}
                  placeholder="रकम १"
                  className="col-span-3 px-1.5 py-1 text-[11px] font-mono tabular-nums border border-slate-200 rounded outline-none focus:border-[#107c41]"
                />
              </div>
              <div className="grid grid-cols-12 gap-1.5 items-center">
                <select
                  value={splitMethod2}
                  onChange={(e) => setSplitMethod2(e.target.value as PaymentMethod)}
                  className="col-span-5 px-1.5 py-1 text-[11px] border border-slate-200 rounded bg-white outline-none"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>{PAYMENT_METHOD_NE[pm]}</option>
                  ))}
                </select>
                <select
                  value={splitAccount2}
                  onChange={(e) => setSplitAccount2(e.target.value)}
                  disabled={splitMethod2 === 'Credit' || accounts.length === 0}
                  className="col-span-4 px-1.5 py-1 text-[11px] border border-slate-200 rounded bg-white outline-none disabled:bg-slate-100"
                >
                  {accounts.length === 0 ? (
                    <option value="">खाता</option>
                  ) : (
                    accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)
                  )}
                </select>
                <div className="col-span-3 px-1.5 py-1 text-[11px] font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-right font-semibold text-slate-800">
                  {numericSplit2.toFixed(0)}
                </div>
              </div>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={applyTax}
              onChange={(e) => setApplyTax(e.target.checked)}
              className="accent-[#107c41]"
            />
            <span>VAT / कर ({defaultTaxRate}%)</span>
          </label>

          <div className="pt-2 border-t border-slate-200 font-mono tabular-nums space-y-1">
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">जम्मा (Subtotal)</span>
              <span>{formatMoney(subtotal, currency)}</span>
            </div>
            {applyTax && (
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">VAT</span>
                <span>{formatMoney(taxAmount, currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
              <span className="font-sans">कुल रकम</span>
              <span>{formatMoney(total, currency)}</span>
            </div>
            {due > 0 && (
              <div className="flex justify-between text-[11px] text-amber-700 font-semibold">
                <span className="font-sans">उधारो / बाँकी</span>
                <span>{formatMoney(due, currency)}</span>
              </div>
            )}
          </div>

          {belowCostItems.length > 0 && (
            <div className="px-2.5 py-2 bg-red-50 border border-red-200 rounded-md text-[11px] text-red-700 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">खरिद मूल्य भन्दा कम!</span> {belowCostItems.length} सामान
                लागत भन्दा कममा बिक्री हुँदैछ (नोक्सान{' '}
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
              बिल सेभ (F8)
            </button>
            <button
              type="button"
              disabled={cart.length === 0 || saving}
              onClick={() => handleCheckout(true)}
              className="py-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              सेभ र प्रिन्ट (F9)
            </button>
          </div>
        </div>
      </div>

      {/* Held Bills Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-bold text-slate-900">होल्ड गरिएका बिलहरू ({heldBills.length})</span>
              <button type="button" onClick={() => setShowHeldModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {heldBills.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  अहिले कुनै होल्ड गरिएको बिल छैन।
                </div>
              ) : (
                heldBills.map((hb) => {
                  const hbTotal = hb.cart.reduce((s, c) => s + c.qty * c.unitPrice - c.discount, 0) - hb.discount;
                  return (
                    <div key={hb.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{hb.label}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          {hb.savedAt} · {hb.cart.reduce((s, c) => s + c.qty, 0)} सामान · {formatMoney(Math.max(0, hbTotal), currency)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleResumeHeldBill(hb)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          खोल्नुहोस्
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDiscardHeldBill(hb.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          aria-label="हटाउनुहोस्"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      {showAddCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-bold text-slate-900">नयाँ ग्राहक थप्नुहोस्</span>
              <button type="button" onClick={() => setShowAddCustomer(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submitQuickCustomer} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">नाम</label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={100}
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="जस्तै: राम बहादुर श्रेष्ठ"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">फोन नम्बर</label>
                <input
                  type="tel"
                  maxLength={30}
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="98XXXXXXXX"
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">पुरानो बाँकी / उधारो (ऐच्छिक)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newCustOpening}
                  onChange={(e) => setNewCustOpening(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustomer(false)}
                  className="px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  रद्द
                </button>
                <button
                  type="submit"
                  disabled={addingCustomer || !newCustName.trim()}
                  className="px-4 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {addingCustomer ? 'थपिँदै...' : 'ग्राहक सेभ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Bill Modal */}
      {printedSales && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-auto">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl overflow-hidden my-auto">
            <div className="no-print px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-semibold text-slate-700">
                बिल सेभ भयो · {printedSales[0].invoiceNo}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPrintedSales(null);
                  setPrintedSplitLegs(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-slate-50 overflow-auto max-h-[75vh] print:p-0 print:bg-white print:max-h-none space-y-3">
              <BillPreview
                template={effectiveTemplate}
                sales={printedSales}
                customer={customers.find((c) => c.name === printedSales[0].customerName)}
                currency={currency}
                dateMode={dateMode}
              />
              {printedSplitLegs && printedSplitLegs.length > 1 && (
                <div className="max-w-md mx-auto p-3 bg-white border border-slate-200 rounded text-xs space-y-1">
                  <div className="font-semibold text-slate-800">भुक्तानी विभाजन (Split Payment)</div>
                  {printedSplitLegs.map((leg, i) => (
                    <div key={`${leg.method}-${i}`} className="flex justify-between font-mono tabular-nums text-slate-600">
                      <span className="font-sans">
                        {PAYMENT_METHOD_NE[leg.method as PaymentMethod] ?? leg.method}
                        {leg.accountName ? ` (${leg.accountName})` : ''}
                      </span>
                      <span>{formatMoney(leg.amount, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="no-print px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPrintedSales(null);
                  setPrintedSplitLegs(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
              >
                बन्द गर्नुहोस्
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
              >
                <Printer className="w-3.5 h-3.5" />
                प्रिन्ट गर्नुहोस्
              </button>
            </div>
          </div>
        </div>
      )}

      {showCameraScanner && (
        <CameraQrScannerModal
          title="लगातार QR / बारकोड स्क्यान (POS)"
          subtitle="प्रत्येक स्क्यानले कार्टमा तुरुन्त +१ थप्छ।"
          continuous
          playBeep={false}
          resolvePreview={(rawCode) => {
            const q = rawCode.trim().toLowerCase();
            const match = products.find(
              (p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q
            );
            if (!match) {
              return { found: false, label: 'सामान भेटिएन', meta: rawCode };
            }
            const price = getProductPriceForTier(match, tier);
            return {
              found: true,
              label: match.name,
              meta: `${formatMoney(price, currency)} · स्टक ${match.stockQty} ${match.unit}`,
            };
          }}
          footerExtra={
            cart.length > 0 ? (
              <div className="px-3 py-2 bg-[#f4fbf7] border border-[#cde6d7] rounded-lg flex items-center justify-between gap-2 text-xs">
                <span className="text-[#0d5a2e] font-semibold tabular-nums">
                  कार्ट: {cartCount} सामान · {formatMoney(total, currency)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowCameraScanner(false);
                    setMobilePane('cart');
                  }}
                  className="px-2.5 py-1 bg-[#107c41] hover:bg-[#0d6835] text-white font-semibold rounded text-[11px]"
                >
                  बिलमा जानुहोस्
                </button>
              </div>
            ) : undefined
          }
          onScan={handleCameraScanCode}
          onClose={() => setShowCameraScanner(false)}
        />
      )}
    </div>
  );
}
