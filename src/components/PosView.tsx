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
  Focus,
  CheckCircle2,
  QrCode,
  MessageCircle,
  PlusCircle,
  ShieldAlert,
} from 'lucide-react';
import QRCode from 'qrcode';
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
import { buildPosReceiptWhatsAppHref } from '../lib/whatsapp';
import { formatBsShort } from '../lib/nepaliDate';
import { BillPreview } from './BillPreview';
import { CameraQrScannerModal } from './CameraQrScannerModal';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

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
  onQuickAddCustomer?: (input: {
    name: string;
    phone: string;
    balanceDue?: number;
    creditLimit?: number;
  }) => Promise<Customer>;
  loyaltyEnabled?: boolean;
  loyaltyEarnPerAmount?: number;
  loyaltyPointValue?: number;
  onUpdateCustomerLoyalty?: (customerId: string, nextPoints: number) => Promise<void>;
}

interface SavedReceiptMeta {
  invoiceNo: string;
  dateAd: string;
  customerName: string;
  customerPhone?: string;
  items: { name: string; qty: number; unitPrice: number; total: number }[];
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: string;
  sales: Sale[];
  splitLegs: SplitPaymentLeg[] | null;
}

interface CreditWarningState {
  shouldPrint: boolean;
  reason: 'walkin' | 'limit';
  customerName: string;
  currentBalance: number;
  newDue: number;
  projectedBalance: number;
  creditLimit: number;
}

const SOUND_KEY = 'ledgersheet_pos_sound_v1';
const SCAN_LOCK_KEY = 'ledgersheet_pos_scanlock_v1';
const USB_MAX_KEY_INTERVAL_MS = 55;
const USB_BUFFER_RESET_MS = 120;
const USB_MIN_LENGTH = 3;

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
  loyaltyEnabled = false,
  loyaltyEarnPerAmount = 100,
  loyaltyPointValue = 1,
  onUpdateCustomerLoyalty,
}: PosViewProps) {
  const { t } = useLanguage();
  const effectiveTemplate = billTemplate ?? createDefaultBillTemplate(shopName);
  const scanRef = useRef<HTMLInputElement>(null);
  const usbBufferRef = useRef<{ value: string; lastTs: number; fastCount: number }>({
    value: '',
    lastTs: 0,
    fastCount: 0,
  });
  const flashTimerRef = useRef<number | null>(null);
  const heldStorageKey = getHeldBillsStorageKey(uid);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [tier, setTier] = useState<PriceTier>(defaultPriceTier);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState('Walk-in Customer');
  const [billDate, setBillDate] = useState(todayIso());
  const [discount, setDiscount] = useState(0);
  const [redeemPointsInput, setRedeemPointsInput] = useState('');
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
  const [previewPaper, setPreviewPaper] = useState<'A4' | '80mm' | '58mm' | null>(null);
  const [compactThermal, setCompactThermal] = useState(false);

  // Sound toggle
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });

  // USB barcode scanner autofocus lock (keeps scanner input armed during rapid counter billing)
  const [scannerLock, setScannerLock] = useState(() => {
    try {
      return localStorage.getItem(SCAN_LOCK_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [scanFocused, setScanFocused] = useState(false);
  const [lastScanFlash, setLastScanFlash] = useState<{
    name: string;
    code: string;
    source: 'usb' | 'camera';
  } | null>(null);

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
  const [newCustCreditLimit, setNewCustCreditLimit] = useState('');
  const [addingCustomer, setAddingCustomer] = useState(false);

  // Quick Non-Inventory Custom Item modal
  const [showCustomItem, setShowCustomItem] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const [customItemQty, setCustomItemQty] = useState('1');
  const [customItemUnit, setCustomItemUnit] = useState('pcs');

  // Customer QR Pay modal
  const [showQrPay, setShowQrPay] = useState(false);
  const [qrPayDataUrl, setQrPayDataUrl] = useState<string | null>(null);

  // Credit Limit / Walk-in Udhaaro Warning modal
  const [creditWarning, setCreditWarning] = useState<CreditWarningState | null>(null);

  // Last saved receipt metadata for one-click WhatsApp receipt share
  const [lastReceipt, setLastReceipt] = useState<SavedReceiptMeta | null>(null);
  const [savedBannerReceipt, setSavedBannerReceipt] = useState<SavedReceiptMeta | null>(null);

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

  const focusScanInput = useCallback((selectAll = false) => {
    const el = scanRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (selectAll) el.select();
  }, []);

  const toggleScannerLock = () => {
    setScannerLock((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SCAN_LOCK_KEY, next ? 'on' : 'off');
      } catch {
        // Ignore storage errors
      }
      if (next) {
        window.setTimeout(() => focusScanInput(false), 0);
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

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

  const findProductByCode = useCallback(
    (rawCode: string): Product | undefined => {
      const q = rawCode.trim().toLowerCase();
      if (!q) return undefined;
      // 1. Exact barcode or SKU match
      const exact = products.find(
        (p) =>
          (p.barcode && p.barcode.trim().toLowerCase() === q) ||
          p.sku.trim().toLowerCase() === q
      );
      if (exact) return exact;
      // 2. Leading-zero tolerance for EAN-13 <-> UPC-A USB scanners
      if (/^[0-9]{8,14}$/.test(q)) {
        const stripped = q.replace(/^0+/, '');
        if (stripped.length >= 8) {
          return products.find((p) => {
            const b = (p.barcode ?? '').trim();
            return /^[0-9]{8,14}$/.test(b) && b.replace(/^0+/, '') === stripped;
          });
        }
      }
      return undefined;
    },
    [products]
  );

  const showScanFlash = useCallback((name: string, code: string, source: 'usb' | 'camera') => {
    setLastScanFlash({ name, code, source });
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setLastScanFlash(null);
    }, 2400);
  }, []);

  const processScannedCode = useCallback(
    (rawCode: string, source: 'usb' | 'camera', allowSinglePartial = false): boolean => {
      const clean = rawCode.trim();
      if (!clean) return false;
      const exact = findProductByCode(clean);
      const target =
        exact ?? (allowSinglePartial && filteredProducts.length === 1 ? filteredProducts[0] : undefined);
      if (target) {
        addToCart(target, true);
        showScanFlash(target.name, clean, source);
        return true;
      }
      if (soundEnabled) playErrorBeep();
      setNotice(
        t(
          `"${clean}" बारकोड / SKU भेटिएन।`,
          `No product matched barcode/SKU "${clean}".`
        )
      );
      return false;
    },
    [addToCart, filteredProducts, findProductByCode, showScanFlash, soundEnabled, t]
  );

  const handleCameraScanCode = (rawCode: string) => {
    processScannedCode(rawCode, 'camera', false);
  };

  const handleScanEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' && e.key !== 'Tab') return;
    const q = search.trim();
    if (!q) return;
    // Allow Tab to navigate normally unless a fast scan or exact match occurred
    if (e.key === 'Tab' && !findProductByCode(q)) return;
    e.preventDefault();
    processScannedCode(q, 'usb', e.key === 'Enter');
    setSearch('');
  };

  const anyModalOpen =
    showCameraScanner ||
    showHeldModal ||
    showAddCustomer ||
    showCustomItem ||
    showQrPay ||
    Boolean(creditWarning) ||
    Boolean(printedSales);

  // Global USB HID barcode scanner wedge listener:
  // Captures rapid scanner bursts (<55ms/key terminated by Enter/Tab) even if focus moved off scanRef.
  useEffect(() => {
    if (anyModalOpen) return;

    const isTypingField = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingField(e.target)) return;

      const now = Date.now();
      const buf = usbBufferRef.current;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const isFastBurst =
          buf.value.length >= USB_MIN_LENGTH &&
          buf.fastCount >= Math.max(1, buf.value.length - 2) &&
          now - buf.lastTs <= USB_BUFFER_RESET_MS;

        if (isFastBurst) {
          e.preventDefault();
          const scanned = buf.value;
          usbBufferRef.current = { value: '', lastTs: 0, fastCount: 0 };
          setMobilePane('products');
          processScannedCode(scanned, 'usb', false);
          if (scannerLock) focusScanInput(false);
        } else {
          usbBufferRef.current = { value: '', lastTs: 0, fastCount: 0 };
        }
        return;
      }

      if (e.key.length === 1) {
        const gap = buf.lastTs > 0 ? now - buf.lastTs : 9999;
        if (gap > USB_BUFFER_RESET_MS) {
          usbBufferRef.current = { value: e.key, lastTs: now, fastCount: 0 };
        } else {
          buf.value += e.key;
          if (gap <= USB_MAX_KEY_INTERVAL_MS) buf.fastCount += 1;
          buf.lastTs = now;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [anyModalOpen, processScannedCode, scannerLock, focusScanInput]);

  // Auto-restore focus to the USB barcode input after modals close or window regains focus
  useEffect(() => {
    if (!scannerLock || anyModalOpen || mobilePane !== 'products') return;

    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      const inFormField =
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable);
      if (!inFormField) {
        focusScanInput(false);
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [scannerLock, anyModalOpen, mobilePane, focusScanInput]);

  useEffect(() => {
    if (!scannerLock) return;
    const onWinFocus = () => {
      if (anyModalOpen || mobilePane !== 'products') return;
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      focusScanInput(false);
    };
    window.addEventListener('focus', onWinFocus);
    return () => window.removeEventListener('focus', onWinFocus);
  }, [scannerLock, anyModalOpen, mobilePane, focusScanInput]);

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
    const isCustom = item?.product.sku === 'CUSTOM' || item?.product.id.startsWith('custom_');
    if (item && !isCustom && preventOutOfStock && nextQty > item.product.stockQty) {
      if (soundEnabled) playErrorBeep();
      setNotice(`Only ${item.product.stockQty} ${item.product.unit} left in stock.`);
      return;
    }
    setNotice(null);
    setCart((prev) => prev.map((i) => (i.product.id === productId ? { ...i, qty: nextQty } : i)));
  };

  const linkedCustomer = useMemo(
    () => customers.find((c) => c.name === selectedCustomer),
    [customers, selectedCustomer]
  );

  const safeEarnPer = Math.max(1, loyaltyEarnPerAmount || 100);
  const safePointVal = Math.max(0.01, loyaltyPointValue || 1);
  const availableLoyaltyPts = linkedCustomer ? Math.max(0, Math.floor(linkedCustomer.loyaltyPoints ?? 0)) : 0;

  const cartCount = cart.reduce((acc, i) => acc + i.qty, 0);
  const subtotal = cart.reduce((acc, i) => acc + Math.max(0, i.qty * i.unitPrice - i.discount), 0);
  const baseDiscount = Math.min(subtotal, Math.max(0, discount));
  const maxRedeemablePts =
    loyaltyEnabled && linkedCustomer && availableLoyaltyPts > 0
      ? Math.min(availableLoyaltyPts, Math.floor(Math.max(0, subtotal - baseDiscount) / safePointVal))
      : 0;
  const redeemedPoints =
    loyaltyEnabled && linkedCustomer
      ? Math.min(maxRedeemablePts, Math.max(0, Math.floor(Number(redeemPointsInput) || 0)))
      : 0;
  const loyaltyDiscount = Number((redeemedPoints * safePointVal).toFixed(2));
  const safeDiscount = Math.min(subtotal, Number((baseDiscount + loyaltyDiscount).toFixed(2)));
  const taxable = Math.max(0, subtotal - safeDiscount);
  const taxAmount = applyTax ? Number(((taxable * defaultTaxRate) / 100).toFixed(2)) : 0;
  const total = Number((taxable + taxAmount).toFixed(2));
  const pointsToEarn =
    loyaltyEnabled && linkedCustomer && total > 0 ? Math.floor(total / safeEarnPer) : 0;

  // Generate QR data URL when QR Pay modal is opened
  useEffect(() => {
    if (!showQrPay) return;
    const payId = (effectiveTemplate.qrPaymentId ?? '').trim();
    const label = (effectiveTemplate.qrLabel ?? '').trim();
    const payload = payId
      ? `${label ? `${label} | ` : ''}${payId} | Shop: ${effectiveTemplate.shopName || shopName} | Amt: ${currency} ${total.toFixed(2)} | Inv: ${nextInvoiceNo}`
      : `PAY | ${effectiveTemplate.shopName || shopName} | Amt: ${currency} ${total.toFixed(2)} | Inv: ${nextInvoiceNo}`;
    let active = true;
    QRCode.toDataURL(payload, { width: 260, margin: 1 })
      .then((url) => {
        if (active) setQrPayDataUrl(url);
      })
      .catch(() => {
        if (active) setQrPayDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [showQrPay, effectiveTemplate.qrPaymentId, effectiveTemplate.qrLabel, effectiveTemplate.shopName, shopName, currency, nextInvoiceNo, total]);

  // Compute payment amounts for Single vs Split mode
  const isCredit = paymentMode === 'single' && paymentMethod === 'Credit';
  const numericSplit1 = Math.min(total, Math.max(0, Number(splitAmount1) || 0));
  const numericSplit2 = Math.max(0, Number((total - numericSplit1).toFixed(2)));

  const rawSingleTendered = isCredit
    ? 0
    : paidInput.trim() === ''
    ? total
    : Math.max(0, Number(paidInput) || 0);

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
      : Math.min(total, rawSingleTendered);

  const changeDue =
    paymentMode === 'single' && !isCredit && rawSingleTendered > total
      ? Number((rawSingleTendered - total).toFixed(2))
      : 0;

  const due = Math.max(0, Number((total - paidAmount).toFixed(2)));
  const status: SaleStatus = due <= 0.01 ? 'Paid' : paidAmount > 0.01 ? 'Partial' : 'Pending';

  const cashPresets = useMemo(() => {
    if (total <= 0) return [];
    const candidates = [
      Math.ceil(total / 100) * 100,
      Math.ceil(total / 500) * 500,
      500,
      1000,
      2000,
      5000,
    ];
    const unique: number[] = [];
    for (const val of candidates) {
      if (val > total && !unique.includes(val)) {
        unique.push(val);
      }
    }
    return unique.sort((a, b) => a - b).slice(0, 4);
  }, [total]);

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customItemName.trim();
    const price = Number(customItemPrice);
    const qty = Number(customItemQty);
    if (!name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0) {
      return;
    }
    const id = makeSafeId('custom');
    const customProduct: Product = {
      id,
      ownerId: uid,
      sku: 'CUSTOM',
      name,
      category: 'Custom',
      supplierName: '',
      unit: customItemUnit.trim() || 'pcs',
      costPrice: 0,
      sellPrice: price,
      wholesalePrice: price,
      mrpPrice: price,
      stockQty: 999999,
      reorderLevel: 0,
    };
    setCart((prev) => [...prev, { product: customProduct, qty, unitPrice: price, discount: 0 }]);
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty('1');
    setCustomItemUnit('pcs');
    setShowCustomItem(false);
    setMobilePane('cart');
    setNotice(null);
    if (soundEnabled) playScanBeep();
  };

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
    async (shouldPrint: boolean, allowCreditOverride = false) => {
      if (cart.length === 0 || saving) return;

      // Credit / Udhaaro warning check
      if (!allowCreditOverride && due > 0.01) {
        if (selectedCustomer === 'Walk-in Customer') {
          setCreditWarning({
            shouldPrint,
            reason: 'walkin',
            customerName: 'Walk-in Customer',
            currentBalance: 0,
            newDue: due,
            projectedBalance: due,
            creditLimit: 0,
          });
          return;
        }
        const limit = linkedCustomer?.creditLimit ?? 0;
        const currentBal = linkedCustomer?.balanceDue ?? 0;
        if (limit > 0 && currentBal + due > limit + 0.01) {
          setCreditWarning({
            shouldPrint,
            reason: 'limit',
            customerName: selectedCustomer,
            currentBalance: currentBal,
            newDue: due,
            projectedBalance: Number((currentBal + due).toFixed(2)),
            creditLimit: limit,
          });
          return;
        }
      }

      setSaving(true);
      setNotice(null);
      try {
        const cartSnapshot = cart.map((item) => ({
          name: item.product.name,
          qty: item.qty,
          unitPrice: item.unitPrice,
          total: Number(Math.max(0, item.qty * item.unitPrice - item.discount).toFixed(2)),
        }));
        const lines: MultiSaleLineInput[] = cart.map((item) => {
          const isCustom = item.product.sku === 'CUSTOM' || item.product.id.startsWith('custom_');
          const net = Math.max(0, item.qty * item.unitPrice - item.discount);
          const share = subtotal > 0 ? net / subtotal : 1 / cart.length;
          return {
            productId: isCustom ? '' : item.product.id,
            sku: isCustom ? 'CUSTOM' : item.product.sku,
            productName: item.product.name,
            qty: item.qty,
            unitPrice: item.unitPrice,
            unitCost: item.product.costPrice,
            discount: Number((item.discount + safeDiscount * share).toFixed(2)),
            taxAmount: Number((taxAmount * share).toFixed(2)),
          };
        });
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

        const paymentLabel =
          splitLegs && splitLegs.length > 1
            ? splitLegs.map((l) => `${l.method}: ${formatMoney(l.amount, currency)}`).join(' + ')
            : effectiveMethod;

        const receiptMeta: SavedReceiptMeta | null =
          created.length > 0
            ? {
                invoiceNo: created[0].invoiceNo,
                dateAd: billDate,
                customerName: selectedCustomer,
                customerPhone: linkedCustomer?.phone,
                items: cartSnapshot,
                subtotal,
                discount: safeDiscount,
                taxAmount,
                total,
                paidAmount,
                dueAmount: due,
                paymentMethod: paymentLabel,
                sales: created,
                splitLegs: splitLegs && splitLegs.length > 1 ? splitLegs : null,
              }
            : null;

        if (loyaltyEnabled && linkedCustomer && onUpdateCustomerLoyalty && (redeemedPoints > 0 || pointsToEarn > 0)) {
          const nextPts = Math.max(0, availableLoyaltyPts - redeemedPoints + pointsToEarn);
          await onUpdateCustomerLoyalty(linkedCustomer.id, nextPts).catch(() => {});
        }

        setCart([]);
        setDiscount(0);
        setRedeemPointsInput('');
        setPaidInput('');
        setSplitAmount1('');
        setCreditWarning(null);
        if (receiptMeta) {
          setLastReceipt(receiptMeta);
          if (shouldPrint) {
            setPrintedSales(created);
            setPrintedSplitLegs(receiptMeta.splitLegs);
            setSavedBannerReceipt(null);
          } else {
            setSavedBannerReceipt(receiptMeta);
          }
        }
        scanRef.current?.focus();
      } finally {
        setSaving(false);
      }
    },
    [
      cart,
      saving,
      due,
      selectedCustomer,
      linkedCustomer,
      subtotal,
      safeDiscount,
      taxAmount,
      total,
      currency,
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
      loyaltyEnabled,
      onUpdateCustomerLoyalty,
      redeemedPoints,
      pointsToEarn,
      availableLoyaltyPts,
    ]
  );

  const submitQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickAddCustomer || !newCustName.trim()) return;
    setAddingCustomer(true);
    try {
      const limitVal = newCustCreditLimit.trim() === '' ? undefined : Math.max(0, Number(newCustCreditLimit) || 0);
      const created = await onQuickAddCustomer({
        name: newCustName.trim(),
        phone: newCustPhone.trim(),
        balanceDue: Number(newCustOpening) || 0,
        creditLimit: limitVal,
      });
      setSelectedCustomer(created.name);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustOpening('');
      setNewCustCreditLimit('');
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
        if (cart.length > 0 && !saving && !anyModalOpen) handleCheckout(false);
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (cart.length > 0 && !saving && !anyModalOpen) handleCheckout(true);
      } else if (e.key === 'Escape') {
        if (showCameraScanner) setShowCameraScanner(false);
        else if (showCustomItem) setShowCustomItem(false);
        else if (showQrPay) setShowQrPay(false);
        else if (creditWarning) setCreditWarning(null);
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
    anyModalOpen,
    showCameraScanner,
    showCustomItem,
    showQrPay,
    creditWarning,
    showHeldModal,
    showAddCustomer,
    printedSales,
    handleHoldCurrentBill,
    handleCheckout,
  ]);

  const buildWhatsAppLink = useCallback(
    (meta: SavedReceiptMeta) =>
      buildPosReceiptWhatsAppHref({
        shopName: effectiveTemplate.shopName || shopName,
        shopPhone: effectiveTemplate.phone,
        panVatNo: effectiveTemplate.panVatNo,
        invoiceNo: meta.invoiceNo,
        dateAd: meta.dateAd,
        dateBs: formatBsShort(meta.dateAd) || undefined,
        customerName: meta.customerName,
        customerPhone: meta.customerPhone,
        items: meta.items,
        subtotal: meta.subtotal,
        discount: meta.discount,
        taxAmount: meta.taxAmount,
        total: meta.total,
        paidAmount: meta.paidAmount,
        dueAmount: meta.dueAmount,
        paymentMethod: meta.paymentMethod,
        footerNote: effectiveTemplate.footerNote,
      }),
    [effectiveTemplate.shopName, effectiveTemplate.phone, effectiveTemplate.panVatNo, effectiveTemplate.footerNote, shopName]
  );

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
          {t('सामानहरू', 'Products')}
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
          {t('कार्ट', 'Cart')} ({cartCount} · {formatMoney(total, currency)})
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
              <ScanBarcode
                className={`w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 transition-colors ${
                  scanFocused
                    ? 'text-[#107c41]'
                    : scannerLock
                    ? 'text-emerald-500/70'
                    : 'text-slate-400'
                }`}
              />
              <input
                ref={scanRef}
                type="text"
                autoFocus
                autoComplete="off"
                value={search}
                onFocus={() => setScanFocused(true)}
                onBlur={() => setScanFocused(false)}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleScanEnter}
                placeholder={t(
                  'बारकोड स्क्यान वा SKU / नाम खोज्नुहोस् (F2)...',
                  'Scan USB barcode or search SKU / name (F2)...'
                )}
                className={`w-full pl-9 pr-20 py-2 text-xs bg-white rounded-md outline-none transition-all border ${
                  scanFocused
                    ? 'border-[#107c41] ring-2 ring-[#107c41]/15'
                    : 'border-slate-200 focus:border-[#107c41]'
                }`}
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!scannerLock) {
                    toggleScannerLock();
                  } else if (!scanFocused) {
                    focusScanInput(false);
                  } else {
                    toggleScannerLock();
                  }
                }}
                title={
                  scannerLock
                    ? t(
                        'USB बारकोड स्वत: फोकस चालु छ (बन्द गर्न क्लिक गर्नुहोस्)',
                        'USB barcode autofocus is ON (click to focus or turn off)'
                      )
                    : t(
                        'USB बारकोड स्वत: फोकस चालु गर्नुहोस्',
                        'Enable USB barcode autofocus'
                      )
                }
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                  scannerLock && scanFocused
                    ? 'bg-[#e8f4ed] text-[#0d6835]'
                    : scannerLock
                    ? 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    scannerLock && scanFocused
                      ? 'bg-[#107c41] animate-pulse'
                      : scannerLock
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
                  }`}
                />
                <Focus className="w-3 h-3" />
                <span>{scannerLock ? 'USB' : t('बन्द', 'Off')}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowCameraScanner(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md whitespace-nowrap shrink-0"
              title={t(
                'क्यामेराबाट बारकोड / QR स्क्यान गर्नुहोस् (F4)',
                'Live camera barcode & QR scan (F4)'
              )}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{t('लाइभ स्क्यान', 'Cam Scan')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCustomItem(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
              title="Add non-inventory custom item to this bill"
            >
              <PlusCircle className="w-3.5 h-3.5 text-[#107c41]" />
              <span>Custom Item</span>
            </button>
            <button
              type="button"
              onClick={handleHoldCurrentBill}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
              title="Hold / Resume Bill (F6)"
            >
              <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
              <span>Hold ({heldBills.length})</span>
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

          {lastScanFlash && (
            <div className="px-2.5 py-1.5 bg-[#eef9f2] border border-[#b9dfc9] rounded text-xs text-[#0d6835] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#107c41]" />
                <span className="font-semibold truncate">{lastScanFlash.name}</span>
                <span className="font-mono text-[10.5px] opacity-75 shrink-0">
                  ({lastScanFlash.code})
                </span>
              </div>
              <span className="px-1.5 py-0.5 rounded bg-white/80 font-mono text-[10px] font-semibold uppercase shrink-0">
                {lastScanFlash.source === 'usb' ? 'USB +1' : 'CAM +1'}
              </span>
            </div>
          )}

          {savedBannerReceipt && (
            <div className="px-2.5 py-2 bg-[#eef9f2] border border-[#b9dfc9] rounded-md text-xs text-[#0d5a2e] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#107c41]" />
                <span className="font-semibold">Bill Saved: {savedBannerReceipt.invoiceNo}</span>
                <span className="font-mono tabular-nums text-[11px]">
                  ({formatMoney(savedBannerReceipt.total, currency)})
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={buildWhatsAppLink(savedBannerReceipt)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#16a34a] hover:bg-[#15803d] rounded"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp Receipt</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setPrintedSales(savedBannerReceipt.sales);
                    setPrintedSplitLegs(savedBannerReceipt.splitLegs);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded"
                >
                  <Printer className="w-3 h-3" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSavedBannerReceipt(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                  aria-label="Dismiss saved bill banner"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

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
                    onClick={() => {
                      addToCart(p, false);
                      if (scannerLock) focusScanInput(false);
                    }}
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

        {/* Sticky mobile checkout launch bar */}
        {cart.length > 0 && (
          <div className="lg:hidden shrink-0 px-3 py-2.5 bg-white border-t border-slate-200 shadow-lg flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500">
                {cartCount} {t('सामान', 'items')}
              </p>
              <p className="text-sm font-mono font-bold text-slate-900 tabular-nums truncate">
                {formatMoney(total, currency)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobilePane('cart')}
              className="min-h-[44px] px-5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] active:bg-[#0a542b] rounded-md whitespace-nowrap"
            >
              {t('बिल तिर्नुहोस् →', 'Checkout →')}
            </button>
          </div>
        )}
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
          <div className="flex items-center gap-2.5">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={handleHoldCurrentBill}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:text-amber-800 hover:underline"
                title={t('बिल होल्ड गर्नुहोस् (F6)', 'Hold bill (F6)')}
              >
                <PauseCircle className="w-3.5 h-3.5" />
                {t('होल्ड', 'Hold')}
              </button>
            )}
            {heldBills.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHeldModal(true)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 tabular-nums"
              >
                <PlayCircle className="w-3 h-3" />
                {t('होल्ड', 'Held')} ({heldBills.length})
              </button>
            )}
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-[11px] font-medium text-red-600 hover:underline"
              >
                {t('खाली', 'Clear')}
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
                title="Add new customer"
                aria-label="Add new customer"
              >
                <UserPlus className="w-4 h-4" />
              </button>
            )}
          </div>
          {linkedCustomer && ((linkedCustomer.balanceDue ?? 0) > 0 || (linkedCustomer.creditLimit ?? 0) > 0) && (
            <div className="mt-1 flex items-center justify-between text-[10.5px] font-mono tabular-nums text-slate-600">
              <span>
                {t('बाँकी:', 'Due:')} <strong className={linkedCustomer.balanceDue > 0 ? 'text-amber-700' : 'text-slate-700'}>{formatMoney(linkedCustomer.balanceDue || 0, currency)}</strong>
              </span>
              {(linkedCustomer.creditLimit ?? 0) > 0 && (
                <span>
                  {t('सीमा:', 'Limit:')} <strong>{formatMoney(linkedCustomer.creditLimit || 0, currency)}</strong>
                </span>
              )}
            </div>
          )}
          {loyaltyEnabled && linkedCustomer && (
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 bg-emerald-50/70 border border-emerald-200/80 rounded text-[11px]">
              <span className="font-mono tabular-nums text-[#0d6835] font-semibold">
                {t('पोइन्ट:', 'Points:')} {availableLoyaltyPts}
                {pointsToEarn > 0 && (
                  <span className="ml-1.5 font-normal text-emerald-700">
                    (+{pointsToEarn} {t('थपिने', 'earn')})
                  </span>
                )}
              </span>
              {maxRedeemablePts > 0 && (
                <div className="inline-flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={maxRedeemablePts}
                    value={redeemPointsInput}
                    onChange={(e) => setRedeemPointsInput(e.target.value)}
                    placeholder={t('प्रयोग', 'Redeem')}
                    className="w-16 px-1.5 py-0.5 text-[11px] font-mono bg-white border border-emerald-300 rounded outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setRedeemPointsInput(redeemedPoints > 0 ? '' : String(maxRedeemablePts))}
                    className="px-1.5 py-0.5 text-[10px] font-semibold text-[#0d6835] bg-white border border-emerald-300 rounded hover:bg-emerald-100"
                  >
                    {redeemedPoints > 0 ? t('हटाउ', 'Clear') : t('सबै', 'Max')}
                  </button>
                  {loyaltyDiscount > 0 && (
                    <span className="text-[10.5px] font-mono text-[#0d6835]">
                      -{formatMoney(loyaltyDiscount, currency)}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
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
                  <div className="font-medium text-slate-900 truncate flex items-center gap-1.5">
                    <span className="truncate">{item.product.name}</span>
                    {item.product.sku === 'CUSTOM' && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[9.5px] font-semibold uppercase shrink-0">
                        Custom
                      </span>
                    )}
                  </div>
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
                    className="min-w-[36px] min-h-[36px] lg:min-w-0 lg:min-h-0 flex items-center justify-center p-1 border border-slate-200 rounded hover:bg-slate-100"
                    aria-label="परिमाण घटाउनुहोस्"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center font-mono tabular-nums font-semibold">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, item.qty + 1)}
                    className="min-w-[36px] min-h-[36px] lg:min-w-0 lg:min-h-0 flex items-center justify-center p-1 border border-slate-200 rounded hover:bg-slate-100"
                    aria-label="परिमाण बढाउनुहोस्"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, 0)}
                    className="min-w-[36px] min-h-[36px] lg:min-w-0 lg:min-h-0 flex items-center justify-center p-1 text-slate-400 hover:text-red-600 ml-0.5"
                    aria-label="सामान हटाउनुहोस्"
                  >
                    <Trash2 className="w-4 h-4" />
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
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        {paymentMethod === 'Cash' ? 'Cash Tendered' : 'Amount Received'}
                      </label>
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
                      <div className="flex items-center gap-1">
                        <select
                          value={selectedAccountId}
                          onChange={(e) => setSelectedAccountId(e.target.value)}
                          disabled={accounts.length === 0}
                          className="flex-1 min-w-0 px-2 py-1.5 bg-white border border-slate-200 rounded focus:border-[#107c41] outline-none disabled:bg-slate-100"
                        >
                          {accounts.length === 0 ? (
                            <option value="">Default</option>
                          ) : (
                            accounts.map((a) => (
                              <option key={a.id} value={a.id}>{a.name}</option>
                            ))
                          )}
                        </select>
                        <button
                          type="button"
                          onClick={() => setShowQrPay(true)}
                          disabled={total <= 0}
                          title="Show customer QR payment code"
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded border text-[11px] font-semibold shrink-0 disabled:opacity-45 transition-colors ${
                            paymentMethod === 'Digital Wallet' || paymentMethod === 'Bank Transfer'
                              ? 'bg-[#107c41] text-white border-[#107c41] hover:bg-[#0d6835]'
                              : 'bg-white text-[#0d6835] border-[#cde6d7] hover:bg-[#e8f4ed]'
                          }`}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR</span>
                        </button>
                      </div>
                    </div>
                    {paymentMethod === 'Cash' && total > 0 && (
                      <div className="col-span-2 flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setPaidInput('')}
                          className={`px-2 py-1 rounded border text-[10.5px] font-mono tabular-nums font-semibold transition-colors ${
                            paidInput.trim() === ''
                              ? 'bg-[#107c41] text-white border-[#107c41]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Exact
                        </button>
                        {cashPresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setPaidInput(String(preset))}
                            className={`px-2 py-1 rounded border text-[10.5px] font-mono tabular-nums font-semibold transition-colors ${
                              Number(paidInput) === preset && paidInput.trim() !== ''
                                ? 'bg-[#107c41] text-white border-[#107c41]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {preset.toLocaleString('en-US')}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            ) : (
              <div className="flex items-end pb-1">
                <span className="text-[11px] text-slate-500">Split across 2 methods</span>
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
              <span className="font-sans">Grand Total</span>
              <span>{formatMoney(total, currency)}</span>
            </div>
            {changeDue > 0.01 && (
              <div className="flex justify-between items-center px-2 py-1.5 rounded bg-[#eef9f2] border border-[#b9dfc9] text-[#0d6835] font-bold">
                <span className="font-sans text-xs">Change Due</span>
                <span className="text-sm">{formatMoney(changeDue, currency)}</span>
              </div>
            )}
            {due > 0.01 && (
              <div className="flex justify-between text-[11px] text-amber-700 font-semibold">
                <span className="font-sans">Balance Due (Udhaaro)</span>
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
              className="min-h-[44px] py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-md"
            >
              {t('बिल सेभ (F8)', 'Save Bill (F8)')}
            </button>
            <button
              type="button"
              disabled={cart.length === 0 || saving}
              onClick={() => handleCheckout(true)}
              className="min-h-[44px] py-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('सेभ र प्रिन्ट (F9)', 'Save & Print (F9)')}
            </button>
          </div>
        </div>
      </div>

      {/* Held Bills Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-bold text-slate-900">
                {t('होल्ड गरिएका बिलहरू', 'Held Carts & Recall')} ({heldBills.length})
              </span>
              <button type="button" onClick={() => setShowHeldModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {heldBills.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  {t('अहिले कुनै होल्ड गरिएको बिल छैन। (F6 थिचेर बिल होल्ड गर्नुहोस्)', 'No held carts right now. Press F6 or Hold to park a cart.')}
                </div>
              ) : (
                heldBills.map((hb) => {
                  const hbTotal = hb.cart.reduce((s, c) => s + c.qty * c.unitPrice - c.discount, 0) - hb.discount;
                  return (
                    <div key={hb.id} className="p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{hb.label}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          {hb.savedAt} · {hb.cart.reduce((s, c) => s + c.qty, 0)} {t('सामान', 'items')} · {formatMoney(Math.max(0, hbTotal), currency)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleResumeHeldBill(hb)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          {t('खोल्नुहोस्', 'Recall')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDiscardHeldBill(hb.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          aria-label={t('हटाउनुहोस्', 'Discard')}
                          title={t('हटाउनुहोस्', 'Discard')}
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
                <label className="block font-medium text-slate-700 mb-1">Opening Balance Due (Optional)</label>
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
              <div>
                <label className="block font-medium text-slate-700 mb-1">Credit Limit (Optional)</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newCustCreditLimit}
                  onChange={(e) => setNewCustCreditLimit(e.target.value)}
                  placeholder="0 (No limit)"
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustomer(false)}
                  className="px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingCustomer || !newCustName.trim()}
                  className="px-4 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {addingCustomer ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Non-Inventory Custom Item Modal */}
      {showCustomItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-bold text-slate-900">Add Custom Item</span>
              <button
                type="button"
                onClick={() => setShowCustomItem(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCustomItem} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={100}
                  value={customItemName}
                  onChange={(e) => setCustomItemName(e.target.value)}
                  placeholder="e.g. Delivery charge, Gift wrap"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-1">
                  <label className="block font-medium text-slate-700 mb-1">Price ({currency})</label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="0.01"
                    value={customItemPrice}
                    onChange={(e) => setCustomItemPrice(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
                <div className="col-span-1">
                  <label className="block font-medium text-slate-700 mb-1">Qty</label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="0.01"
                    value={customItemQty}
                    onChange={(e) => setCustomItemQty(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
                <div className="col-span-1">
                  <label className="block font-medium text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    maxLength={16}
                    value={customItemUnit}
                    onChange={(e) => setCustomItemUnit(e.target.value)}
                    placeholder="pcs"
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Custom items are billed on the invoice without modifying inventory stock.
              </p>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomItem(false)}
                  className="px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!customItemName.trim() || !(Number(customItemPrice) > 0) || !(Number(customItemQty) > 0)}
                  className="px-4 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
                >
                  Add to Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer QR Pay Modal */}
      {showQrPay && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#107c41]" />
                <span className="text-xs font-bold text-slate-900">Customer QR Pay</span>
              </div>
              <button
                type="button"
                onClick={() => setShowQrPay(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col items-center text-center space-y-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {effectiveTemplate.shopName || shopName}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {effectiveTemplate.qrLabel || 'Scan to Pay (eSewa / Khalti / Fonepay)'}
                </div>
              </div>
              <div className="p-3 bg-white border border-slate-200 rounded-lg shadow-sm">
                {qrPayDataUrl ? (
                  <img
                    src={qrPayDataUrl}
                    alt="Customer Payment QR"
                    className="w-52 h-52 object-contain"
                  />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400">
                    Generating QR...
                  </div>
                )}
              </div>
              <div className="w-full px-3 py-2 bg-[#f4fbf7] border border-[#cde6d7] rounded-md">
                <div className="text-[11px] text-[#0d6835] font-medium">Amount to Pay · {nextInvoiceNo}</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#0d6835]">
                  {formatMoney(total, currency)}
                </div>
              </div>
              {effectiveTemplate.qrPaymentId ? (
                <div className="text-xs font-mono text-slate-700 bg-slate-100 px-3 py-1 rounded">
                  ID: {effectiveTemplate.qrPaymentId}
                </div>
              ) : (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                  Add your eSewa / Khalti / Fonepay ID in Bill Template settings to embed it in this QR code.
                </p>
              )}
              <div className="w-full grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowQrPay(false)}
                  className="py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (paymentMode === 'single') {
                      setPaidInput('');
                      if (paymentMethod === 'Credit') setPaymentMethod('Digital Wallet');
                    }
                    setShowQrPay(false);
                  }}
                  className="py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
                >
                  Mark Paid
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Credit Limit / Walk-in Udhaaro Warning Modal */}
      {creditWarning && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-amber-300 rounded-lg w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-amber-200 bg-amber-50 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
              <span className="text-xs font-bold text-amber-900">
                {creditWarning.reason === 'walkin'
                  ? 'Credit Bill on Walk-in Customer'
                  : 'Credit Limit Exceeded'}
              </span>
            </div>
            <div className="p-4 space-y-3 text-xs text-slate-700">
              {creditWarning.reason === 'walkin' ? (
                <p>
                  This bill has a balance due of{' '}
                  <strong className="font-mono tabular-nums text-amber-800">
                    {formatMoney(creditWarning.newDue, currency)}
                  </strong>
                  , but the customer is set to <strong>Walk-in Customer</strong>. Select a saved customer to track Udhaaro properly.
                </p>
              ) : (
                <>
                  <p>
                    <strong>{creditWarning.customerName}</strong> will exceed their configured credit limit with this bill.
                  </p>
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200 font-mono tabular-nums space-y-1 text-[11.5px]">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">Current Balance Due</span>
                      <span>{formatMoney(creditWarning.currentBalance, currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-500">New Bill Due</span>
                      <span className="text-amber-700 font-semibold">+{formatMoney(creditWarning.newDue, currency)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1 font-bold text-red-700">
                      <span className="font-sans">Projected Balance</span>
                      <span>{formatMoney(creditWarning.projectedBalance, currency)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span className="font-sans">Credit Limit</span>
                      <span>{formatMoney(creditWarning.creditLimit, currency)}</span>
                    </div>
                  </div>
                </>
              )}
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreditWarning(null)}
                  className="px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const shouldPrint = creditWarning.shouldPrint;
                    setCreditWarning(null);
                    handleCheckout(shouldPrint, true);
                  }}
                  className="px-3.5 py-1.5 font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-md"
                >
                  Allow Override & Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Print Bill Modal */}
      {printedSales && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-auto">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl shadow-xl overflow-hidden my-auto">
            <div className="no-print px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <span className="text-xs font-semibold text-slate-700">
                {t('बिल सेभ भयो', 'Bill Saved')} · {printedSales[0].invoiceNo}
              </span>
              <div className="flex items-center gap-2">
                <div className="inline-flex p-0.5 bg-slate-200/80 rounded text-[10.5px] font-semibold">
                  {(['A4', '80mm', '58mm'] as const).map((sz) => {
                    const active = (previewPaper ?? effectiveTemplate.paperSize) === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setPreviewPaper(sz)}
                        className={`px-2 py-0.5 rounded transition-colors ${
                          active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
                {(previewPaper ?? effectiveTemplate.paperSize) !== 'A4' && (
                  <label className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={compactThermal}
                      onChange={(e) => setCompactThermal(e.target.checked)}
                      className="accent-[#107c41]"
                    />
                    {t('कम्प्याक्ट', 'Compact')}
                  </label>
                )}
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
            </div>
            <div className="p-6 bg-slate-50 overflow-auto max-h-[75vh] print:p-0 print:bg-white print:max-h-none space-y-3">
              <BillPreview
                template={{
                  ...effectiveTemplate,
                  paperSize: previewPaper ?? effectiveTemplate.paperSize,
                }}
                sales={printedSales}
                customer={customers.find((c) => c.name === printedSales[0].customerName)}
                currency={currency}
                dateMode={dateMode}
                compactThermal={compactThermal}
              />
              {printedSplitLegs && printedSplitLegs.length > 1 && (
                <div className="max-w-md mx-auto p-3 bg-white border border-slate-200 rounded text-xs space-y-1">
                  <div className="font-semibold text-slate-800">Split Payment</div>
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
            <div className="no-print px-4 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              {lastReceipt && lastReceipt.invoiceNo === printedSales[0].invoiceNo ? (
                <a
                  href={buildWhatsAppLink(lastReceipt)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#16a34a] hover:bg-[#15803d] rounded-md"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp Receipt</span>
                </a>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPrintedSales(null);
                    setPrintedSplitLegs(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCameraScanner && (
        <CameraQrScannerModal
          title={t('लगातार बारकोड / QR स्क्यान (POS)', 'Live Barcode & QR Scan (POS)')}
          subtitle={t(
            'EAN-13, UPC, Code 128 वा QR प्रत्येक स्क्यानले कार्टमा +१ थप्छ।',
            'Each EAN-13, UPC, Code 128, or QR scan adds +1 to cart immediately.'
          )}
          continuous
          playBeep={false}
          resolvePreview={(rawCode) => {
            const match = findProductByCode(rawCode);
            if (!match) {
              return { found: false, label: t('सामान भेटिएन', 'Product not found'), meta: rawCode };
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
