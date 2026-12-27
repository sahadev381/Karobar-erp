import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { ArrowRight, Plus, Upload, Database, MessageCircle, MessageSquareText, FileCheck2, HandCoins, ClipboardList, Repeat } from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  Expense,
  Product,
  Purchase,
  Sale,
  SheetId,
  Supplier,
  computeMetrics,
  formatMoney,
  getExpiryStatus,
} from '../types/erp';
import { useLanguage } from '../context/LanguageContext';

interface DashboardViewProps {
  currency: CurrencyCode;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: Supplier[];
  sampleSeeded: boolean;
  seeding: boolean;
  restockDueCount?: number;
  overdueSmsDueCount?: number;
  chequesDueCount?: number;
  openDepositsCount?: number;
  unbilledChallansCount?: number;
  dueRecurringCount?: number;
  onOpenRestockReminders?: () => void;
  onOpenSmsReminders?: () => void;
  onSeedSample: () => void;
  onNavigate: (sheet: SheetId) => void;
  onOpenNewSale: () => void;
  onOpenImport: () => void;
}

const CHART_COLORS = ['#107c41', '#1f6feb', '#d97706', '#475569', '#0ea5e9', '#64748b'];

const SALE_STATUS_LABELS: Record<string, string> = {
  Paid: 'भुक्तानी',
  Pending: 'बाँकी',
  Partial: 'आंशिक',
  Voided: 'रद्द',
};

export function DashboardView({
  currency,
  products,
  sales,
  purchases,
  expenses,
  customers,
  suppliers,
  sampleSeeded,
  seeding,
  restockDueCount = 0,
  overdueSmsDueCount = 0,
  chequesDueCount = 0,
  openDepositsCount = 0,
  unbilledChallansCount = 0,
  dueRecurringCount = 0,
  onOpenRestockReminders,
  onOpenSmsReminders,
  onSeedSample,
  onNavigate,
  onOpenNewSale,
  onOpenImport,
}: DashboardViewProps) {
  const { t } = useLanguage();
  const metrics = useMemo(
    () => computeMetrics(products, sales, purchases, expenses, customers, suppliers),
    [products, sales, purchases, expenses, customers, suppliers]
  );
  const totalAlertCount = metrics.lowStockCount + metrics.outOfStockCount;

  const isEmpty =
    products.length === 0 && sales.length === 0 && purchases.length === 0 && expenses.length === 0;

  const dailySeries = useMemo(() => {
    const map = new Map<string, { date: string; revenue: number; profit: number; expenses: number }>();
    for (const s of sales) {
      if (s.status === 'Voided') continue;
      const cur = map.get(s.date) ?? { date: s.date, revenue: 0, profit: 0, expenses: 0 };
      cur.revenue += s.totalAmount;
      cur.profit += s.grossProfit;
      map.set(s.date, cur);
    }
    for (const e of expenses) {
      const cur = map.get(e.date) ?? { date: e.date, revenue: 0, profit: 0, expenses: 0 };
      cur.expenses += e.amount;
      map.set(e.date, cur);
    }
    return [...map.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-10)
      .map((d) => ({
        ...d,
        label: d.date.slice(5),
        revenue: Number(d.revenue.toFixed(2)),
        profit: Number(d.profit.toFixed(2)),
        expenses: Number(d.expenses.toFixed(2)),
      }));
  }, [sales, expenses]);

  const categoryStock = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const val = p.costPrice * p.stockQty;
      map.set(p.category, (map.get(p.category) ?? 0) + val);
    }
    return [...map.entries()]
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [products]);

  const lowStockItems = useMemo(
    () =>
      products
        .filter((p) => p.stockQty <= p.reorderLevel)
        .sort((a, b) => a.stockQty - b.stockQty)
        .slice(0, 6),
    [products]
  );

  const expiryAlerts = useMemo(() => {
    const expired = products.filter((p) => getExpiryStatus(p.expiryDate).state === 'expired');
    const near = products.filter((p) => getExpiryStatus(p.expiryDate).state === 'near');
    return { expired, near };
  }, [products]);

  const recentSales = useMemo(() => sales.slice(0, 6), [sales]);

  if (isEmpty) {
    return (
      <div className="flex-1 overflow-auto p-6 lg:p-10 bg-slate-50">
        <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-lg p-8 lg:p-10 mt-6">
          <p className="text-xs font-medium text-[#107c41] mb-2">
            {t('नयाँ खातापुस्तिका तयार छ', 'New workbook ready')}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('तपाईंको पसलको खाता सुरु गर्नुहोस्', 'Start your shop ledger')}
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
            {t(
              'स्टक (Inventory) पानामा सामान थप्नुहोस्, तपाईंको पुरानो Excel (.xlsx वा .csv) फाइल आयात गर्नुहोस्, वा रिपोर्ट र सूत्र बुझ्न नमुना डेटा लोड गर्नुहोस्।',
              'Add items in Inventory, import an existing Excel (.xlsx or .csv) sheet, or load sample shop data to explore reports and live formulas.'
            )}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {!sampleSeeded && (
              <button
                type="button"
                onClick={onSeedSample}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md transition-colors"
              >
                <Database className="w-4 h-4" />
                <span>
                  {seeding
                    ? t('नमुना डेटा लोड हुँदै...', 'Loading sample data...')
                    : t('नमुना पसल डेटा लोड गर्नुहोस्', 'Load sample shop data')}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>{t('Excel आयात (.xlsx / .csv)', 'Import Excel (.xlsx / .csv)')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors"
            >
              <span>{t('स्टक पानामा जानुहोस्', 'Go to Inventory')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto bg-slate-50 p-5 lg:p-6">
      <div className="max-w-[1400px] mx-auto space-y-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <p className="text-xs font-medium text-slate-500">{t('कुल बिक्री', 'Total Sales')}</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {formatMoney(metrics.totalRevenue, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.activeSalesCount} {t('सक्रिय बिल', 'active bills')} · {t('मार्जिन', 'Margin')}{' '}
              <span className="font-mono tabular-nums text-slate-700">{metrics.grossMarginPct.toFixed(1)}%</span>
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <p className="text-xs font-medium text-slate-500">{t('खुद नाफा', 'Net Profit')}</p>
            <p
              className={`mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono tabular-nums ${
                metrics.netProfit >= 0 ? 'text-[#107c41]' : 'text-red-700'
              }`}
            >
              {formatMoney(metrics.netProfit, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t('कुल नाफा', 'Gross')} {formatMoney(metrics.totalGrossProfit, currency)} − {t('खर्च', 'Exp')}{' '}
              {formatMoney(metrics.totalExpenses, currency)}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <p className="text-xs font-medium text-slate-500">{t('स्टक लागत मूल्य', 'Stock Cost Value')}</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
              {formatMoney(metrics.inventoryCostValue, currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.skuCount} SKU · {metrics.totalUnits.toLocaleString()} {t('थान मौज्दात', 'units on hand')}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="p-5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#107c41]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">{t('स्टक अलर्ट', 'Stock Alerts')}</p>
              {totalAlertCount > 0 && (
                <span
                  className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold tabular-nums ${
                    metrics.outOfStockCount > 0
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full motion-safe:animate-pulse ${
                      metrics.outOfStockCount > 0 ? 'bg-red-500' : 'bg-amber-500'
                    }`}
                  />
                  {totalAlertCount}
                </span>
              )}
            </div>
            <p
              className={`mt-1.5 text-xl sm:text-2xl font-bold tracking-tight font-mono tabular-nums ${
                metrics.outOfStockCount > 0
                  ? 'text-red-700'
                  : metrics.lowStockCount > 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
              }`}
            >
              {totalAlertCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.outOfStockCount} {t('सकिएको', 'out')} · {metrics.lowStockCount} {t('कम स्टक', 'low')}
            </p>
          </button>
        </section>

        {/* Secondary Financial Row */}
        <section className="grid grid-cols-1 md:grid-cols-3 bg-white border border-slate-200 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200 text-sm overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors text-left"
          >
            <span className="text-slate-500">{t('खुद्रा स्टक मूल्य', 'Retail Stock Value')}</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatMoney(metrics.inventoryRetailValue, currency)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors text-left"
          >
            <span className="text-slate-500">{t('ग्राहकबाट लिनुपर्ने', 'Receivables')}</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatMoney(metrics.receivables, currency)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('suppliers')}
            className="px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors text-left"
          >
            <span className="text-slate-500">{t('आपूर्तिकर्तालाई दिनुपर्ने', 'Payables')}</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatMoney(metrics.payables, currency)}
            </span>
          </button>
        </section>

        {(chequesDueCount > 0 || openDepositsCount > 0 || unbilledChallansCount > 0 || dueRecurringCount > 0) && (
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                {t('ध्यान दिनुपर्ने कामहरू', 'Needs Attention')}
              </p>
              <span className="text-[11px] font-mono text-slate-400">
                {chequesDueCount + openDepositsCount + unbilledChallansCount + dueRecurringCount}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 text-xs">
              {chequesDueCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('cheques')}
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 text-left transition-colors"
                >
                  <span className="flex items-center gap-2 text-slate-700 font-medium">
                    <FileCheck2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{t('PDC चेक बाँकी', 'PDC Cheques Due')}</span>
                  </span>
                  <span className="font-mono font-bold tabular-nums text-amber-800">{chequesDueCount}</span>
                </button>
              )}
              {openDepositsCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('deposits')}
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 text-left transition-colors"
                >
                  <span className="flex items-center gap-2 text-slate-700 font-medium">
                    <HandCoins className="w-4 h-4 text-sky-600 shrink-0" />
                    <span>{t('खुला अग्रिम/धरौटी', 'Open Deposits')}</span>
                  </span>
                  <span className="font-mono font-bold tabular-nums text-sky-800">{openDepositsCount}</span>
                </button>
              )}
              {unbilledChallansCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('challans')}
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 text-left transition-colors"
                >
                  <span className="flex items-center gap-2 text-slate-700 font-medium">
                    <ClipboardList className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{t('चालान (बिल बाँकी)', 'Unbilled Challans')}</span>
                  </span>
                  <span className="font-mono font-bold tabular-nums text-amber-800">{unbilledChallansCount}</span>
                </button>
              )}
              {dueRecurringCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('recurring')}
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 text-left transition-colors"
                >
                  <span className="flex items-center gap-2 text-slate-700 font-medium">
                    <Repeat className="w-4 h-4 text-[#107c41] shrink-0" />
                    <span>{t('दोहोरिने बिल बाँकी', 'Recurring Due')}</span>
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#0d6835]">{dueRecurringCount}</span>
                </button>
              )}
            </div>
          </section>
        )}

        {(expiryAlerts.expired.length > 0 || expiryAlerts.near.length > 0) && (
          <section className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-amber-900 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500 motion-safe:animate-pulse shrink-0" />
              <span>
                <span className="font-semibold">{t('ब्याच / म्याद अलर्ट:', 'Batch / Expiry Alert:')}</span>{' '}
                {expiryAlerts.expired.length > 0 && (
                  <span className="text-red-700 font-semibold">
                    {expiryAlerts.expired.length} {t('म्याद सकिएको', 'expired')}
                  </span>
                )}
                {expiryAlerts.expired.length > 0 && expiryAlerts.near.length > 0 && ' · '}
                {expiryAlerts.near.length > 0 && (
                  <span className="font-semibold">
                    {expiryAlerts.near.length} {t('वटा ३० दिनभित्र सकिँदै', 'expiring within 30 days')}
                  </span>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap"
            >
              {t('स्टक हेर्नुहोस् →', 'View Inventory →')}
            </button>
          </section>
        )}

        {restockDueCount > 0 && onOpenRestockReminders && (
          <section className="px-4 py-3 bg-[#e8f4ed] border border-[#b7dcc6] rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#0d5a2e]">
              <MessageCircle className="w-4 h-4 text-[#107c41] shrink-0" />
              <span>
                <span className="font-semibold">{t('WhatsApp PO रिमाइन्डर बाँकी:', 'WhatsApp PO reminders ready:')}</span>{' '}
                <span className="font-mono font-bold tabular-nums">{restockDueCount}</span>{' '}
                {t(
                  'आपूर्तिकर्तालाई कम स्टक सामानको अटो-अलर्ट पठाउन तयार छ।',
                  'suppliers due for automated low-stock restock alerts.'
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenRestockReminders}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {t('रिमाइन्डर खोल्नुहोस्', 'Open Reminders')}
            </button>
          </section>
        )}

        {overdueSmsDueCount > 0 && onOpenSmsReminders && (
          <section className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-900">
              <span className="w-2 h-2 rounded-full bg-amber-500 motion-safe:animate-pulse shrink-0" />
              <MessageSquareText className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <span className="font-semibold">
                  {t('उधारो SMS रिमाइन्डर तयार:', 'Overdue Khata SMS ready:')}
                </span>{' '}
                <span className="font-mono font-bold tabular-nums">{overdueSmsDueCount}</span>{' '}
                {t(
                  'ग्राहकलाई SparrowSMS / Twilio बाट भुक्तानी रिमाइन्डर पठाउन तयार छ।',
                  'customers qualify for automated SparrowSMS / Twilio payment reminders.'
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenSmsReminders}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md whitespace-nowrap"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              {t('SMS पठाउनुहोस्', 'Open SMS Triggers')}
            </button>
          </section>
        )}

        {/* Charts Row */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{t('बिक्री, कुल नाफा र खर्च', 'Sales, Gross Profit & Expenses')}</h2>
                <p className="text-xs text-slate-500">{t('दैनिक नगद प्रवाहको संक्षिप्त विवरण', 'Recent daily cashflow snapshot')}</p>
              </div>
              <button
                type="button"
                onClick={onOpenNewSale}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#107c41] hover:underline whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('नयाँ बिक्री', 'New Sale')}
              </button>
            </div>
            {dailySeries.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                {t('चार्ट हेर्न बिक्री वा खर्च प्रविष्ट गर्नुहोस्', 'Record sales or expenses to populate chart')}
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={58} />
                    <Tooltip
                      formatter={(value) => formatMoney(Number(value ?? 0), currency)}
                      contentStyle={{
                        fontSize: 12,
                        borderColor: '#cbd5e1',
                        borderRadius: 6,
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                    <Bar dataKey="revenue" name={t('बिक्री', 'Revenue')} fill="#107c41" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="profit" name={t('कुल नाफा', 'Gross Profit')} fill="#1f6feb" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="expenses" name={t('खर्च', 'Expenses')} fill="#d97706" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{t('श्रेणी अनुसार स्टक मूल्य', 'Stock Value by Category')}</h2>
                <p className="text-xs text-slate-500">{t('मुख्य समूहहरूको लागत मूल्य विवरण', 'Cost value across top categories')}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-[#107c41] hover:underline whitespace-nowrap shrink-0"
              >
                {t('पाना हेर्नुहोस्', 'View Sheet')}
              </button>
            </div>
            {categoryStock.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                {t('श्रेणी मूल्य हेर्न सामान थप्नुहोस्', 'Add items to view category valuation')}
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryStock} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} width={92} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(value) => formatMoney(Number(value ?? 0), currency)}
                      contentStyle={{
                        fontSize: 12,
                        borderColor: '#cbd5e1',
                        borderRadius: 6,
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                    <Bar dataKey="value" name={t('स्टक मूल्य', 'Stock Value')} radius={[0, 3, 3, 0]}>
                      {categoryStock.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Tables Row */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  {t('थप्नुपर्ने सामान (Restock)', 'Restock Watchlist')}
                </h2>
                {totalAlertCount > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold tabular-nums shrink-0 ${
                      metrics.outOfStockCount > 0
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full motion-safe:animate-pulse ${
                        metrics.outOfStockCount > 0 ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                    />
                    {totalAlertCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {onOpenRestockReminders && lowStockItems.length > 0 && (
                  <button
                    type="button"
                    onClick={onOpenRestockReminders}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#107c41] hover:underline whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp PO
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('purchases')}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
                >
                  {t('खरिद आदेश', 'Purchases')}
                </button>
              </div>
            </div>
            {lowStockItems.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                {t('सबै सामान पर्याप्त मौज्दातमा छन्।', 'All items are well stocked.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-2 text-left font-medium">{t('SKU / सामान', 'SKU / Item')}</th>
                      <th className="px-4 py-2 text-right font-medium">{t('मौज्दात', 'On Hand')}</th>
                      <th className="px-4 py-2 text-right font-medium">{t('सीमा', 'Reorder')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {lowStockItems.map((item) => {
                      const isOut = item.stockQty <= 0;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900 flex items-center gap-2 max-w-[190px]">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 motion-safe:animate-pulse ${
                                  isOut ? 'bg-red-500' : 'bg-amber-500'
                                }`}
                              />
                              <span className="truncate">{item.name}</span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 pl-4">{item.sku}</div>
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              isOut ? 'text-red-700' : 'text-amber-700'
                            }`}
                          >
                            {item.stockQty} {item.unit}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                            {item.reorderLevel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{t('पछिल्ला बिक्री बिलहरू', 'Recent Sales')}</h2>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="text-xs font-medium text-[#107c41] hover:underline whitespace-nowrap shrink-0"
              >
                {t('बिक्री पाना खोल्नुहोस्', 'Open Sales Sheet')}
              </button>
            </div>
            {recentSales.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                {t('अहिलेसम्म कुनै बिक्री बिल छैन।', 'No sales invoices yet.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-2 text-left font-medium">{t('बिल नं.', 'Invoice')}</th>
                      <th className="px-4 py-2 text-left font-medium">{t('ग्राहक', 'Customer')}</th>
                      <th className="px-4 py-2 text-left font-medium">{t('सामान', 'Item')}</th>
                      <th className="px-4 py-2 text-right font-medium">{t('जम्मा', 'Total')}</th>
                      <th className="px-4 py-2 text-right font-medium">{t('स्थिति', 'Status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {recentSales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-slate-800 whitespace-nowrap">
                          {s.invoiceNo}
                          <div className="text-[11px] text-slate-400">{s.date}</div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[130px]">{s.customerName}</td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[160px]">
                          {s.productName} <span className="text-slate-400">×{s.qty}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatMoney(s.totalAmount, currency)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-medium whitespace-nowrap ${
                            s.status === 'Paid'
                              ? 'text-emerald-700'
                              : s.status === 'Voided'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {t(SALE_STATUS_LABELS[s.status] ?? s.status, s.status)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
