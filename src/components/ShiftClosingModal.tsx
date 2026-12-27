import { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  AlertTriangle,
  History,
  Printer,
  Save,
  Trash2,
  X,
  Wallet,
  Banknote,
  Smartphone,
  CreditCard,
  Landmark,
  Clock,
} from 'lucide-react';
import {
  BillTemplate,
  CurrencyCode,
  Expense,
  Payment,
  Sale,
  SalesReturn,
  ShiftClosing,
  formatMoney,
  todayIso,
} from '../types/erp';
import { formatBsShort, formatBsCompactNe } from '../lib/nepaliDate';
import {
  createShiftClosing,
  deleteShiftClosing,
  fetchShiftClosings,
} from '../lib/shiftService';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface ShiftClosingModalProps {
  uid: string;
  shopName: string;
  currency: CurrencyCode;
  billTemplate: BillTemplate;
  sales: Sale[];
  payments: Payment[];
  expenses: Expense[];
  salesReturns: SalesReturn[];
  defaultDate?: string;
  onClose: () => void;
  onSaved?: (closing: ShiftClosing) => void;
}

const DENOMINATIONS = [1000, 500, 100, 50, 20, 10, 5, 2, 1] as const;
type PrintFormat = '80mm' | 'A4';

interface ComputedShiftTotals {
  cashSales: number;
  esewaSales: number;
  khaltiSales: number;
  bankSales: number;
  cardSales: number;
  creditSales: number;
  totalSales: number;
  invoiceCount: number;
  cashPaymentsIn: number;
  cashPaymentsOut: number;
  cashExpenses: number;
  cashRefunds: number;
}

function classifyDigitalWallet(s: Sale): 'esewa' | 'khalti' | 'bank' {
  // Check sale invoice / customer note hint if present; fallback splits digital wallets cleanly
  const blob = `${s.invoiceNo} ${s.customerName}`.toLowerCase();
  if (blob.includes('khalti')) return 'khalti';
  if (blob.includes('fonepay') || blob.includes('bank')) return 'bank';
  return 'esewa';
}

export function ShiftClosingModal({
  uid,
  shopName,
  currency,
  billTemplate,
  sales,
  payments,
  expenses,
  salesReturns,
  defaultDate,
  onClose,
  onSaved,
}: ShiftClosingModalProps) {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'close' | 'history'>('close');
  const [shiftDate, setShiftDate] = useState(defaultDate || todayIso());
  const [cashierName, setCashierName] = useState('');
  const [openingFloatInput, setOpeningFloatInput] = useState('0');
  const [manualCountInput, setManualCountInput] = useState('');
  const [useDenominations, setUseDenominations] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState('');
  const [printFormat, setPrintFormat] = useState<PrintFormat>('80mm');
  const [manualEsewaSplit, setManualEsewaSplit] = useState('');
  const [manualKhaltiSplit, setManualKhaltiSplit] = useState('');

  const [history, setHistory] = useState<ShiftClosing[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedPrintShift, setSelectedPrintShift] = useState<ShiftClosing | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingHistory(true);
    fetchShiftClosings(uid)
      .then((rows) => {
        if (!cancelled) setHistory(rows);
      })
      .catch(() => {
        // Error handler already logs context; keep modal responsive
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // Dynamic @page size for 80mm thermal slip vs A4 summary
  useEffect(() => {
    const styleId = 'shift-zreport-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    if (printFormat === '80mm') {
      styleEl.textContent = `@media print {
        @page { size: 80mm auto; margin: 2mm; }
        body { margin: 0 !important; background: #fff !important; }
      }`;
    } else {
      styleEl.textContent = `@media print {
        @page { size: A4 portrait; margin: 10mm; }
        body { margin: 0 !important; background: #fff !important; }
      }`;
    }
    return () => {
      styleEl?.remove();
    };
  }, [printFormat]);

  const computed = useMemo<ComputedShiftTotals>(() => {
    const daySales = sales.filter((s) => s.status !== 'Voided' && s.date === shiftDate);
    const invoiceSet = new Set<string>();
    let cashSales = 0;
    let esewaSales = 0;
    let khaltiSales = 0;
    let bankSales = 0;
    let cardSales = 0;
    let creditSales = 0;
    let totalSales = 0;

    for (const s of daySales) {
      invoiceSet.add(s.invoiceNo);
      totalSales += s.totalAmount;
      if (s.paymentMethod === 'Cash') {
        cashSales += s.totalAmount;
      } else if (s.paymentMethod === 'Digital Wallet') {
        const w = classifyDigitalWallet(s);
        if (w === 'khalti') khaltiSales += s.totalAmount;
        else if (w === 'bank') bankSales += s.totalAmount;
        else esewaSales += s.totalAmount;
      } else if (s.paymentMethod === 'Bank Transfer') {
        bankSales += s.totalAmount;
      } else if (s.paymentMethod === 'Card') {
        cardSales += s.totalAmount;
      } else if (s.paymentMethod === 'Credit') {
        creditSales += s.totalAmount;
      }
    }

    const dayPayments = payments.filter((p) => p.date === shiftDate);
    const cashPaymentsIn = dayPayments
      .filter((p) => p.type === 'in' && p.paymentMethod === 'Cash')
      .reduce((acc, p) => acc + p.amount, 0);
    const cashPaymentsOut = dayPayments
      .filter((p) => p.type === 'out' && p.paymentMethod === 'Cash')
      .reduce((acc, p) => acc + p.amount, 0);

    const cashExpenses = expenses
      .filter((e) => e.date === shiftDate && e.paymentMethod === 'Cash')
      .reduce((acc, e) => acc + e.amount, 0);

    const cashRefunds = salesReturns
      .filter((r) => r.date === shiftDate && r.refundMethod === 'Cash')
      .reduce((acc, r) => acc + r.totalRefund, 0);

    return {
      cashSales,
      esewaSales,
      khaltiSales,
      bankSales,
      cardSales,
      creditSales,
      totalSales,
      invoiceCount: invoiceSet.size,
      cashPaymentsIn,
      cashPaymentsOut,
      cashExpenses,
      cashRefunds,
    };
  }, [sales, payments, expenses, salesReturns, shiftDate]);

  // Allow cashier to split total digital wallet receipts cleanly between eSewa & Khalti
  const walletTotal = computed.esewaSales + computed.khaltiSales;
  const effectiveEsewa = useMemo(() => {
    if (manualEsewaSplit.trim() !== '') {
      const val = Number(manualEsewaSplit);
      if (Number.isFinite(val) && val >= 0) return Math.min(walletTotal, val);
    }
    return computed.esewaSales;
  }, [manualEsewaSplit, computed.esewaSales, walletTotal]);

  const effectiveKhalti = useMemo(() => {
    if (manualKhaltiSplit.trim() !== '') {
      const val = Number(manualKhaltiSplit);
      if (Number.isFinite(val) && val >= 0) return Math.min(walletTotal, val);
    }
    if (manualEsewaSplit.trim() !== '') {
      return Math.max(0, walletTotal - effectiveEsewa);
    }
    return computed.khaltiSales;
  }, [manualKhaltiSplit, manualEsewaSplit, computed.khaltiSales, walletTotal, effectiveEsewa]);

  const openingFloat = Math.max(0, Number(openingFloatInput) || 0);
  const denominationTotal = useMemo(
    () =>
      DENOMINATIONS.reduce((sum, d) => {
        const qty = Math.max(0, Math.floor(Number(denomCounts[d]) || 0));
        return sum + d * qty;
      }, 0),
    [denomCounts]
  );

  const expectedCash = useMemo(
    () =>
      openingFloat +
      computed.cashSales +
      computed.cashPaymentsIn -
      computed.cashExpenses -
      computed.cashRefunds -
      computed.cashPaymentsOut,
    [openingFloat, computed]
  );

  const countedCash = useDenominations
    ? denominationTotal
    : manualCountInput.trim() === ''
    ? expectedCash
    : Math.max(0, Number(manualCountInput) || 0);

  const variance = countedCash - expectedCash;
  const dateBs = formatBsShort(shiftDate);
  const shiftNoPreview = useMemo(() => {
    const dayCount = history.filter((h) => h.date === shiftDate).length + 1;
    const compact = shiftDate.replace(/-/g, '');
    return `Z-${compact}-${String(dayCount).padStart(2, '0')}`;
  }, [history, shiftDate]);

  const previewShift: ShiftClosing = selectedPrintShift ?? {
    id: 'preview',
    ownerId: uid,
    shiftNo: shiftNoPreview,
    date: shiftDate,
    dateBs,
    cashierName: cashierName.trim() || t('मुख्य काउन्टर', 'Main Counter'),
    openingFloat,
    cashSales: computed.cashSales,
    esewaSales: effectiveEsewa,
    khaltiSales: effectiveKhalti,
    bankSales: computed.bankSales,
    cardSales: computed.cardSales,
    creditSales: computed.creditSales,
    totalSales: computed.totalSales,
    invoiceCount: computed.invoiceCount,
    cashPaymentsIn: computed.cashPaymentsIn,
    cashPaymentsOut: computed.cashPaymentsOut,
    cashExpenses: computed.cashExpenses,
    cashRefunds: computed.cashRefunds,
    expectedCash,
    countedCash,
    variance,
    notes: notes.trim(),
    createdAt: null,
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const saved = await createShiftClosing(uid, {
        shiftNo: shiftNoPreview,
        date: shiftDate,
        dateBs,
        cashierName: cashierName.trim() || t('मुख्य काउन्टर', 'Main Counter'),
        openingFloat,
        cashSales: computed.cashSales,
        esewaSales: effectiveEsewa,
        khaltiSales: effectiveKhalti,
        bankSales: computed.bankSales,
        cardSales: computed.cardSales,
        creditSales: computed.creditSales,
        totalSales: computed.totalSales,
        invoiceCount: computed.invoiceCount,
        cashPaymentsIn: computed.cashPaymentsIn,
        cashPaymentsOut: computed.cashPaymentsOut,
        cashExpenses: computed.cashExpenses,
        cashRefunds: computed.cashRefunds,
        expectedCash,
        countedCash,
        variance,
        notes: notes.trim(),
      });
      setHistory((prev) => [saved, ...prev]);
      setSelectedPrintShift(saved);
      setStatusMsg({
        type: 'ok',
        text: t(
          `सिफ्ट ${saved.shiftNo} सुरक्षित रूपमा सेभ भयो।`,
          `Shift ${saved.shiftNo} saved to Firestore history.`
        ),
      });
      onSaved?.(saved);
    } catch {
      setStatusMsg({
        type: 'err',
        text: t(
          'सिफ्ट सेभ गर्न सकिएन। कृपया पुनः प्रयास गर्नुहोस्।',
          'Could not save shift closing. Please try again.'
        ),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteShiftClosing(uid, id);
      setHistory((prev) => prev.filter((h) => h.id !== id));
      if (selectedPrintShift?.id === id) setSelectedPrintShift(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handlePrint = (target?: ShiftClosing) => {
    if (target) setSelectedPrintShift(target);
    window.setTimeout(() => window.print(), 60);
  };

  const varianceColor = (v: number) =>
    Math.abs(v) < 0.01
      ? 'text-[#0d6835] bg-[#e8f4ed] border-[#cde6d7]'
      : v > 0
      ? 'text-blue-800 bg-blue-50 border-blue-200'
      : 'text-red-800 bg-red-50 border-red-200';

  const varianceLabel = (v: number) =>
    Math.abs(v) < 0.01
      ? t('बराबर (Balanced)', 'Balanced')
      : v > 0
      ? t(`बढी (+${formatMoney(v, currency)})`, `Over (+${formatMoney(v, currency)})`)
      : t(`कम (${formatMoney(v, currency)})`, `Short (${formatMoney(v, currency)})`);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-2 sm:p-5 print:static print:bg-white print:p-0 print:block">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[94vh] shadow-2xl flex flex-col overflow-hidden print:border-0 print:shadow-none print:max-h-none print:max-w-none print:rounded-none">
        {/* Header */}
        <div className="no-print px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#e8f4ed] text-[#107c41] flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                {t('दैनिक नगद गल्ला / सिफ्ट बन्द (Z-रिपोर्ट)', 'Daily Cash Drawer & Shift Closing (Z-Report)')}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {t(
                  'सुरुको नगद, पेमेन्ट विभाजन, गल्ला मिलान र प्रिन्ट गर्न मिल्ने Z-रिपोर्ट।',
                  'Opening float, payment channel tally, variance check, and printable Z-report saved to Firestore.'
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex bg-slate-200/70 p-0.5 rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('close');
                  setSelectedPrintShift(null);
                }}
                className={`px-2.5 py-1 rounded font-medium inline-flex items-center gap-1 ${
                  activeTab === 'close' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Wallet className="w-3 h-3" />
                {t('सिफ्ट बन्द', 'Close Shift')}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`px-2.5 py-1 rounded font-medium inline-flex items-center gap-1 ${
                  activeTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <History className="w-3 h-3" />
                {t(`इतिहास (${history.length})`, `History (${history.length})`)}
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('बन्द गर्नुहोस्', 'Close')}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Screen Body */}
        <div className="no-print flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-slate-50/60">
          {activeTab === 'close' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Form & Reconciliation */}
              <div className="lg:col-span-7 space-y-4">
                {statusMsg && (
                  <div
                    className={`px-3 py-2 rounded-md border text-xs font-medium flex items-center gap-2 ${
                      statusMsg.type === 'ok'
                        ? 'bg-[#e8f4ed] border-[#cde6d7] text-[#0d6835]'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {statusMsg.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{statusMsg.text}</span>
                  </div>
                )}

                {/* Shift Info Row */}
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('सिफ्ट मिति (AD / BS)', 'Shift Date (AD / BS)')}
                    </span>
                    <DualDatePicker
                      value={shiftDate}
                      onChange={(d) => {
                        setShiftDate(d);
                        setSelectedPrintShift(null);
                      }}
                      compact
                    />
                  </div>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('क्यासियर / कर्मचारी', 'Cashier / Staff')}
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={cashierName}
                      onChange={(e) => setCashierName(e.target.value)}
                      placeholder={t('मुख्य काउन्टर', 'Main Counter')}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('सुरुको नगद (Opening Float)', 'Opening Float (NRS)')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={openingFloatInput}
                      onChange={(e) => setOpeningFloatInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                    />
                  </label>
                </div>

                {/* Payment Channel Breakdown */}
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {t('बिक्री भुक्तानी विभाजन', 'Sales Payment Breakdown')}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {computed.invoiceCount} {t('बिल', 'invoices')} · {formatMoney(computed.totalSales, currency)}
                    </span>
                  </div>
                  <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Banknote className="w-3.5 h-3.5 text-[#107c41]" />
                        {t('नगद (Cash)', 'Cash')}
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                        {formatMoney(computed.cashSales, currency)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                        eSewa
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                        {formatMoney(effectiveEsewa, currency)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Smartphone className="w-3.5 h-3.5 text-purple-600" />
                        Khalti
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                        {formatMoney(effectiveKhalti, currency)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Landmark className="w-3.5 h-3.5 text-blue-600" />
                        {t('बैंक / QR', 'Bank / QR')}
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                        {formatMoney(computed.bankSales, currency)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <CreditCard className="w-3.5 h-3.5 text-slate-600" />
                        {t('कार्ड (Card)', 'Card')}
                      </div>
                      <div className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
                        {formatMoney(computed.cardSales, currency)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-md border border-amber-200 bg-amber-50/60">
                      <div className="flex items-center gap-1.5 text-[11px] text-amber-800">
                        <Clock className="w-3.5 h-3.5" />
                        {t('उधारो (Credit)', 'Udhaaro')}
                      </div>
                      <div className="font-mono font-bold text-amber-900 mt-1 tabular-nums">
                        {formatMoney(computed.creditSales, currency)}
                      </div>
                    </div>
                  </div>
                  {walletTotal > 0 && (
                    <div className="px-3.5 pb-3 pt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      <span>{t('डिजिटल वालेट विभाजन मिलाउनुहोस्:', 'Adjust wallet split:')}</span>
                      <label className="inline-flex items-center gap-1">
                        <span>eSewa</span>
                        <input
                          type="number"
                          min={0}
                          max={walletTotal}
                          value={manualEsewaSplit}
                          onChange={(e) => {
                            setManualEsewaSplit(e.target.value);
                            setManualKhaltiSplit('');
                          }}
                          placeholder={String(computed.esewaSales)}
                          className="w-24 px-1.5 py-0.5 font-mono bg-slate-50 border border-slate-200 rounded outline-none focus:border-[#107c41]"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <span>Khalti</span>
                        <input
                          type="number"
                          min={0}
                          max={walletTotal}
                          value={manualKhaltiSplit}
                          onChange={(e) => setManualKhaltiSplit(e.target.value)}
                          placeholder={String(effectiveKhalti)}
                          className="w-24 px-1.5 py-0.5 font-mono bg-slate-50 border border-slate-200 rounded outline-none focus:border-[#107c41]"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Cash Drawer Count & Denomination Counter */}
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {t('भौतिक नगद गणना (Counted Cash)', 'Physical Cash Count')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setUseDenominations((v) => !v)}
                      className="text-[11px] font-medium text-[#107c41] hover:underline"
                    >
                      {useDenominations
                        ? t('सिधै कुल रकम लेख्नुहोस्', 'Enter total directly')
                        : t('नोट गन्ने क्याल्कुलेटर खोल्नुहोस्', 'Use NPR note counter')}
                    </button>
                  </div>

                  {useDenominations ? (
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {DENOMINATIONS.map((denom) => {
                        const qty = Math.max(0, Math.floor(Number(denomCounts[denom]) || 0));
                        return (
                          <label
                            key={denom}
                            className="p-1.5 bg-slate-50 border border-slate-200 rounded flex flex-col gap-1"
                          >
                            <span className="font-mono text-[10.5px] font-semibold text-slate-700">
                              Rs {denom}
                            </span>
                            <input
                              type="number"
                              min={0}
                              value={denomCounts[denom] ?? ''}
                              onChange={(e) =>
                                setDenomCounts((prev) => ({ ...prev, [denom]: e.target.value }))
                              }
                              placeholder="0"
                              className="w-full px-1.5 py-0.5 font-mono bg-white border border-slate-200 rounded outline-none focus:border-[#107c41]"
                            />
                            <span className="font-mono text-[10px] text-slate-400 text-right tabular-nums">
                              = {qty * denom}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={manualCountInput}
                        onChange={(e) => setManualCountInput(e.target.value)}
                        placeholder={String(expectedCash)}
                        className="flex-1 px-3 py-2 font-mono text-sm font-bold bg-slate-50 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setManualCountInput(String(expectedCash))}
                        className="px-3 py-2 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md whitespace-nowrap"
                      >
                        {t('अपेक्षित राख्नुहोस्', 'Match Expected')}
                      </button>
                    </div>
                  )}

                  <label className="block">
                    <span className="block text-[11px] text-slate-500 mb-1">
                      {t('कैफियत / नोट (वैकल्पिक)', 'Closing Notes (optional)')}
                    </span>
                    <input
                      type="text"
                      maxLength={300}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t(
                        'जस्तै: बैंकमा जम्मा गरिएको, फरकको कारण...',
                        'e.g. Deposited to bank, reason for cash variance...'
                      )}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Right Live Z-Report Summary Card */}
              <div className="lg:col-span-5 space-y-3">
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold tracking-wide">
                        {t('गल्ला मिलान सारांश', 'Z-Report Drawer Summary')}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-300">
                        {shiftNoPreview} · {lang === 'ne' ? formatBsCompactNe(shiftDate) : dateBs}
                      </div>
                    </div>
                    <div className="inline-flex bg-slate-800 p-0.5 rounded text-[10px]">
                      {(['80mm', 'A4'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setPrintFormat(fmt)}
                          className={`px-2 py-0.5 rounded font-mono ${
                            printFormat === fmt ? 'bg-white text-slate-900 font-semibold' : 'text-slate-300'
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                    <div className="px-4 py-2 flex justify-between">
                      <span className="font-sans text-slate-600">{t('सुरुको नगद', 'Opening Float')}</span>
                      <span>{formatMoney(openingFloat, currency)}</span>
                    </div>
                    <div className="px-4 py-2 flex justify-between">
                      <span className="font-sans text-slate-600">+ {t('नगद बिक्री', 'Cash Sales')}</span>
                      <span className="text-[#107c41]">{formatMoney(computed.cashSales, currency)}</span>
                    </div>
                    <div className="px-4 py-2 flex justify-between">
                      <span className="font-sans text-slate-600">+ {t('उधारो नगद असुली', 'Cash Payments In')}</span>
                      <span className="text-[#107c41]">{formatMoney(computed.cashPaymentsIn, currency)}</span>
                    </div>
                    <div className="px-4 py-2 flex justify-between">
                      <span className="font-sans text-slate-600">− {t('नगद खर्च', 'Cash Expenses')}</span>
                      <span className="text-red-700">{formatMoney(computed.cashExpenses, currency)}</span>
                    </div>
                    <div className="px-4 py-2 flex justify-between">
                      <span className="font-sans text-slate-600">− {t('नगद फिर्ता (Refund)', 'Cash Refunds')}</span>
                      <span className="text-red-700">{formatMoney(computed.cashRefunds, currency)}</span>
                    </div>
                    <div className="px-4 py-2 flex justify-between">
                      <span className="font-sans text-slate-600">− {t('आपूर्तिकर्ता नगद भुक्तानी', 'Cash Payments Out')}</span>
                      <span className="text-red-700">{formatMoney(computed.cashPaymentsOut, currency)}</span>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between bg-slate-50 font-bold text-slate-900">
                      <span className="font-sans">{t('अपेक्षित गल्ला नगद', 'Expected Drawer Cash')}</span>
                      <span>{formatMoney(expectedCash, currency)}</span>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between font-bold text-slate-900">
                      <span className="font-sans">{t('गणना गरिएको नगद', 'Counted Cash')}</span>
                      <span>{formatMoney(countedCash, currency)}</span>
                    </div>
                  </div>
                  <div className={`px-4 py-3 border-t flex items-center justify-between text-xs font-semibold ${varianceColor(variance)}`}>
                    <span>{t('फरक (Variance)', 'Variance')}</span>
                    <span className="font-mono tabular-nums">{varianceLabel(variance)}</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving
                      ? t('सेभ हुँदैछ...', 'Saving...')
                      : t('सिफ्ट बन्द गरी सेभ गर्नुहोस्', 'Save Shift Closing')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrint()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {t(`प्रिन्ट (${printFormat})`, `Print ${printFormat}`)}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* History Tab */
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              {loadingHistory ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  {t('सिफ्ट इतिहास लोड हुँदैछ...', 'Loading saved shift closings...')}
                </div>
              ) : history.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  {t(
                    'अहिलेसम्म कुनै सिफ्ट बन्द रेकर्ड सेभ गरिएको छैन।',
                    'No shift closing records saved yet. Close your first shift to build a history.'
                  )}
                </div>
              ) : (
                <table className="w-full text-xs border-collapse min-w-[760px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 text-left font-semibold">{t('सिफ्ट #', 'Shift #')}</th>
                      <th className="px-3 py-2.5 text-left font-semibold">{t('मिति (AD / BS)', 'Date (AD / BS)')}</th>
                      <th className="px-3 py-2.5 text-left font-semibold">{t('क्यासियर', 'Cashier')}</th>
                      <th className="px-3 py-2.5 text-right font-semibold">{t('कुल बिक्री', 'Total Sales')}</th>
                      <th className="px-3 py-2.5 text-right font-semibold">{t('अपेक्षित नगद', 'Expected')}</th>
                      <th className="px-3 py-2.5 text-right font-semibold">{t('गणना नगद', 'Counted')}</th>
                      <th className="px-3 py-2.5 text-right font-semibold">{t('फरक', 'Variance')}</th>
                      <th className="px-3 py-2.5 text-center font-semibold">{t('कार्य', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    {history.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-semibold text-slate-900">{h.shiftNo}</td>
                        <td className="px-3 py-2 text-slate-600">
                          <div>{h.date}</div>
                          <div className="text-[10px] text-slate-400">{h.dateBs}</div>
                        </td>
                        <td className="px-3 py-2 font-sans text-slate-700">{h.cashierName}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {formatMoney(h.totalSales, currency)}
                        </td>
                        <td className="px-3 py-2 text-right">{formatMoney(h.expectedCash, currency)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatMoney(h.countedCash, currency)}</td>
                        <td className={`px-3 py-2 text-right font-bold ${Math.abs(h.variance) < 0.01 ? 'text-[#0d6835]' : h.variance > 0 ? 'text-blue-700' : 'text-red-700'}`}>
                          {h.variance > 0 ? '+' : ''}
                          {formatMoney(h.variance, currency)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handlePrint(h)}
                              className="p-1.5 text-slate-500 hover:text-[#107c41] hover:bg-[#e8f4ed] rounded"
                              title={t('Z-रिपोर्ट प्रिन्ट गर्नुहोस्', 'Print Z-Report')}
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === h.id}
                              onClick={() => handleDelete(h.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded disabled:opacity-50"
                              title={t('हटाउनुहोस्', 'Delete record')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>

        {/* Printable Z-Report Slip (hidden on screen, shown cleanly on print) */}
        <div
          className={`hidden print:block bg-white text-slate-900 ${
            printFormat === '80mm' ? 'w-[76mm] mx-auto text-[11px] p-1' : 'p-6 text-xs max-w-xl mx-auto'
          }`}
        >
          <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
            <div className={printFormat === '80mm' ? 'text-sm font-bold' : 'text-lg font-bold'}>
              {shopName}
            </div>
            {billTemplate.address && <div className="text-[10px]">{billTemplate.address}</div>}
            {billTemplate.panVatNo && (
              <div className="font-mono text-[10px]">PAN/VAT: {billTemplate.panVatNo}</div>
            )}
            <div className="mt-1 font-bold uppercase tracking-wide">
              {t('सिफ्ट बन्द / Z-रिपोर्ट', 'END-OF-DAY Z-REPORT')}
            </div>
            <div className="font-mono text-[10px]">
              {previewShift.shiftNo} · {previewShift.date} ({previewShift.dateBs})
            </div>
            <div className="text-[10px]">
              {t('क्यासियर:', 'Cashier:')} {previewShift.cashierName}
            </div>
          </div>

          <div className="border-b border-dashed border-slate-400 pb-2 mb-2 space-y-0.5 font-mono tabular-nums">
            <div className="font-sans font-bold text-[10px] uppercase mb-1">
              {t('बिक्री विवरण', 'Sales by Payment Method')}
            </div>
            <div className="flex justify-between"><span>Cash ({previewShift.invoiceCount} bills)</span><span>{formatMoney(previewShift.cashSales, currency)}</span></div>
            <div className="flex justify-between"><span>eSewa</span><span>{formatMoney(previewShift.esewaSales, currency)}</span></div>
            <div className="flex justify-between"><span>Khalti</span><span>{formatMoney(previewShift.khaltiSales, currency)}</span></div>
            <div className="flex justify-between"><span>Bank / QR</span><span>{formatMoney(previewShift.bankSales, currency)}</span></div>
            <div className="flex justify-between"><span>Card</span><span>{formatMoney(previewShift.cardSales, currency)}</span></div>
            <div className="flex justify-between"><span>Udhaaro (Credit)</span><span>{formatMoney(previewShift.creditSales, currency)}</span></div>
            <div className="flex justify-between font-bold border-t border-slate-300 pt-1 mt-1">
              <span>TOTAL SALES</span>
              <span>{formatMoney(previewShift.totalSales, currency)}</span>
            </div>
          </div>

          <div className="border-b border-dashed border-slate-400 pb-2 mb-2 space-y-0.5 font-mono tabular-nums">
            <div className="font-sans font-bold text-[10px] uppercase mb-1">
              {t('गल्ला मिलान', 'Cash Drawer Reconciliation')}
            </div>
            <div className="flex justify-between"><span>Opening Float</span><span>{formatMoney(previewShift.openingFloat, currency)}</span></div>
            <div className="flex justify-between"><span>+ Cash Sales</span><span>{formatMoney(previewShift.cashSales, currency)}</span></div>
            <div className="flex justify-between"><span>+ Cash Payments In</span><span>{formatMoney(previewShift.cashPaymentsIn, currency)}</span></div>
            <div className="flex justify-between"><span>- Cash Expenses</span><span>{formatMoney(previewShift.cashExpenses, currency)}</span></div>
            <div className="flex justify-between"><span>- Cash Refunds</span><span>{formatMoney(previewShift.cashRefunds, currency)}</span></div>
            <div className="flex justify-between"><span>- Cash Payments Out</span><span>{formatMoney(previewShift.cashPaymentsOut, currency)}</span></div>
            <div className="flex justify-between font-bold border-t border-slate-300 pt-1 mt-1">
              <span>Expected Cash</span>
              <span>{formatMoney(previewShift.expectedCash, currency)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>Counted Cash</span>
              <span>{formatMoney(previewShift.countedCash, currency)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>Variance</span>
              <span>{previewShift.variance > 0 ? '+' : ''}{formatMoney(previewShift.variance, currency)}</span>
            </div>
          </div>

          {previewShift.notes && (
            <div className="text-[10px] mb-3">
              <span className="font-semibold">{t('कैफियत:', 'Notes:')} </span>
              {previewShift.notes}
            </div>
          )}

          <div className="mt-6 flex justify-between text-[10px]">
            <span className="border-t border-slate-500 pt-1">{t('क्यासियर हस्ताक्षर', 'Cashier Sign')}</span>
            <span className="border-t border-slate-500 pt-1">{t('मालिक / म्यानेजर', 'Owner / Manager')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
