import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { BarChart3, TrendingUp } from 'lucide-react';
import { CurrencyCode, Expense, Sale, formatMoney } from '../types/erp';
import { BS_MONTHS_NE, adToBs, formatBsCompactNe } from '../lib/nepaliDate';
import { useLanguage } from '../context/LanguageContext';

type Granularity = 'daily' | 'monthly';
type ChartKind = 'bar' | 'area';

interface RevenueTrendChartProps {
  currency: CurrencyCode;
  sales: Sale[];
  expenses: Expense[];
  showTable?: boolean;
}

interface TrendPoint {
  key: string;
  axisLabel: string;
  fullLabel: string;
  secondaryLabel: string;
  revenue: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  invoices: number;
}

function getMonthLabels(adYm: string): { axis: string; full: string; secondary: string } {
  const m = adYm.match(/^(\d{4})-(\d{2})$/);
  if (!m) return { axis: adYm, full: adYm, secondary: '' };
  const midIso = `${m[1]}-${m[2]}-15`;
  const bs = adToBs(midIso);
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const adLabel = `${monthNames[Math.max(0, Number(m[2]) - 1)]} ${m[1]}`;
  if (!bs) return { axis: adLabel, full: adLabel, secondary: '' };
  const bsName = BS_MONTHS_NE[bs.month - 1];
  return {
    axis: `${bsName} ${String(bs.year).slice(2)}`,
    full: `${bsName} ${bs.year} BS`,
    secondary: adLabel,
  };
}

function formatCompactYAxis(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 100000) return `${(val / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  return String(val);
}

export function RevenueTrendChart({
  currency,
  sales,
  expenses,
  showTable = false,
}: RevenueTrendChartProps) {
  const { t } = useLanguage();
  const [granularity, setGranularity] = useState<Granularity>('daily');
  const [chartKind, setChartKind] = useState<ChartKind>('bar');

  const series: TrendPoint[] = useMemo(() => {
    const map = new Map<
      string,
      { revenue: number; grossProfit: number; expenses: number; invoiceSet: Set<string> }
    >();

    for (const s of sales) {
      if (s.status === 'Voided' || !s.date) continue;
      const bucketKey = granularity === 'daily' ? s.date : s.date.slice(0, 7);
      const cur = map.get(bucketKey) ?? {
        revenue: 0,
        grossProfit: 0,
        expenses: 0,
        invoiceSet: new Set<string>(),
      };
      cur.revenue += s.totalAmount;
      cur.grossProfit += s.grossProfit;
      if (s.invoiceNo) cur.invoiceSet.add(s.invoiceNo);
      map.set(bucketKey, cur);
    }

    for (const e of expenses) {
      if (!e.date) continue;
      const bucketKey = granularity === 'daily' ? e.date : e.date.slice(0, 7);
      const cur = map.get(bucketKey) ?? {
        revenue: 0,
        grossProfit: 0,
        expenses: 0,
        invoiceSet: new Set<string>(),
      };
      cur.expenses += e.amount;
      map.set(bucketKey, cur);
    }

    const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    const sliced = granularity === 'daily' ? sortedKeys.slice(-30) : sortedKeys.slice(-12);

    return sliced.map((key) => {
      const d = map.get(key)!;
      const revenue = Number(d.revenue.toFixed(2));
      const grossProfit = Number(d.grossProfit.toFixed(2));
      const exp = Number(d.expenses.toFixed(2));
      const netProfit = Number((grossProfit - exp).toFixed(2));

      if (granularity === 'monthly') {
        const labels = getMonthLabels(key);
        return {
          key,
          axisLabel: labels.axis,
          fullLabel: labels.full,
          secondaryLabel: labels.secondary,
          revenue,
          grossProfit,
          expenses: exp,
          netProfit,
          invoices: d.invoiceSet.size,
        };
      }

      const bs = adToBs(key);
      return {
        key,
        axisLabel: bs ? `${bs.month}/${bs.day}` : key.slice(5),
        fullLabel: formatBsCompactNe(key),
        secondaryLabel: `${key} AD`,
        revenue,
        grossProfit,
        expenses: exp,
        netProfit,
        invoices: d.invoiceSet.size,
      };
    });
  }, [sales, expenses, granularity]);

  const stats = useMemo(() => {
    const totalRevenue = series.reduce((a, p) => a + p.revenue, 0);
    const totalProfit = series.reduce((a, p) => a + p.grossProfit, 0);
    const totalInvoices = series.reduce((a, p) => a + p.invoices, 0);
    const revenueBuckets = series.filter((p) => p.revenue > 0);
    const avgRevenue =
      revenueBuckets.length > 0 ? totalRevenue / revenueBuckets.length : 0;
    const peak = series.reduce<TrendPoint | null>(
      (best, p) => (!best || p.revenue > best.revenue ? p : best),
      null
    );
    return { totalRevenue, totalProfit, totalInvoices, avgRevenue, peak };
  }, [series]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header + controls */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {granularity === 'daily'
              ? t('दैनिक बिक्री आम्दानी ट्रेन्ड', 'Daily Revenue Trend')
              : t('मासिक बिक्री आम्दानी ट्रेन्ड', 'Monthly Revenue Trend')}
          </h3>
          <p className="text-[11px] text-slate-500">
            {granularity === 'daily'
              ? t(
                  'पछिल्ला ३० सक्रिय दिनको बिक्री, कुल नाफा र खर्च विवरण',
                  'Sales, gross profit, and expenses across the last 30 active days'
                )
              : t(
                  'पछिल्ला १२ महिनाको बिक्री, कुल नाफा र खर्च विश्लेषण (BS / AD)',
                  'Sales, gross profit, and expenses across the last 12 months (BS / AD)'
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 bg-slate-100 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setGranularity('daily')}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                granularity === 'daily'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('दैनिक', 'Daily')}
            </button>
            <button
              type="button"
              onClick={() => setGranularity('monthly')}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                granularity === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('मासिक', 'Monthly')}
            </button>
          </div>

          <div className="inline-flex p-0.5 bg-slate-100 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setChartKind('bar')}
              title={t('बार चार्ट', 'Bar chart')}
              aria-label={t('बार चार्ट', 'Bar chart')}
              className={`p-1.5 rounded transition-colors ${
                chartKind === 'bar'
                  ? 'bg-white text-[#107c41] shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartKind('area')}
              title={t('ट्रेन्ड एरिया चार्ट', 'Trend area chart')}
              aria-label={t('ट्रेन्ड एरिया चार्ट', 'Trend area chart')}
              className={`p-1.5 rounded transition-colors ${
                chartKind === 'area'
                  ? 'bg-white text-[#107c41] shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/70 text-xs">
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500">{t('अवधि बिक्री', 'Period Revenue')}</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-0.5">
            {formatMoney(stats.totalRevenue, currency)}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500">
            {t('औसत', 'Average')} ({granularity === 'daily' ? t('प्रति दिन', 'per day') : t('प्रति महिना', 'per month')})
          </div>
          <div className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-0.5">
            {formatMoney(stats.avgRevenue, currency)}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500">{t('उच्चतम बिक्री', 'Peak Sales')}</div>
          <div className="font-mono tabular-nums font-bold text-[#107c41] text-sm mt-0.5">
            {stats.peak ? formatMoney(stats.peak.revenue, currency) : formatMoney(0, currency)}
          </div>
          {stats.peak && (
            <div className="text-[10.5px] text-slate-400 truncate">{stats.peak.fullLabel}</div>
          )}
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500">{t('सक्रिय बिल / कुल नाफा', 'Bills / Gross Profit')}</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-0.5">
            {stats.totalInvoices} {t('बिल', 'bills')}
          </div>
          <div className="text-[10.5px] font-mono tabular-nums text-[#1f6feb]">
            {t('नाफा:', 'Profit:')} {formatMoney(stats.totalProfit, currency)}
          </div>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="p-4 sm:p-5">
        {series.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-xs text-slate-400">
            <TrendingUp className="w-7 h-7 text-slate-300 mb-2" />
            <span>{t('छानिएको अवधिमा बिक्री वा खर्चको डेटा भेटिएन।', 'No sales or expense data found for this period.')}</span>
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartKind === 'bar' ? (
                <BarChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="axisLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactYAxis}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    labelFormatter={(_label, payload) => {
                      const pt = payload?.[0]?.payload as TrendPoint | undefined;
                      if (!pt) return '';
                      return pt.secondaryLabel
                        ? `${pt.fullLabel} (${pt.secondaryLabel}) · ${pt.invoices} ${t('बिल', 'bills')}`
                        : pt.fullLabel;
                    }}
                    formatter={(value, name) => [formatMoney(Number(value ?? 0), currency), name]}
                    contentStyle={{
                      fontSize: 12,
                      borderColor: '#cbd5e1',
                      borderRadius: 8,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="revenue"
                    name={t('बिक्री आम्दानी', 'Revenue')}
                    fill="#107c41"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="grossProfit"
                    name={t('कुल नाफा', 'Gross Profit')}
                    fill="#1f6feb"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="expenses"
                    name={t('खर्च', 'Expenses')}
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              ) : (
                <AreaChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <defs>
                    <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#107c41" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#107c41" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="profFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1f6feb" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1f6feb" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="axisLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactYAxis}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    labelFormatter={(_label, payload) => {
                      const pt = payload?.[0]?.payload as TrendPoint | undefined;
                      if (!pt) return '';
                      return pt.secondaryLabel
                        ? `${pt.fullLabel} (${pt.secondaryLabel}) · ${pt.invoices} ${t('बिल', 'bills')}`
                        : pt.fullLabel;
                    }}
                    formatter={(value, name) => [formatMoney(Number(value ?? 0), currency), name]}
                    contentStyle={{
                      fontSize: 12,
                      borderColor: '#cbd5e1',
                      borderRadius: 8,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name={t('बिक्री आम्दानी', 'Revenue')}
                    stroke="#107c41"
                    strokeWidth={2.2}
                    fill="url(#revFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="grossProfit"
                    name={t('कुल नाफा', 'Gross Profit')}
                    stroke="#1f6feb"
                    strokeWidth={1.8}
                    fill="url(#profFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name={t('खर्च', 'Expenses')}
                    stroke="#d97706"
                    strokeWidth={1.6}
                    fill="transparent"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Optional breakdown table */}
      {showTable && series.length > 0 && (
        <div className="border-t border-slate-200 overflow-x-auto">
          <table className="w-full min-w-[600px] text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">
                  {granularity === 'daily' ? t('मिति (BS / AD)', 'Date (BS / AD)') : t('महिना (BS / AD)', 'Month (BS / AD)')}
                </th>
                <th className="px-4 py-2 text-right font-semibold">{t('बिल संख्या', 'Bills')}</th>
                <th className="px-4 py-2 text-right font-semibold">{t('बिक्री आम्दानी', 'Revenue')}</th>
                <th className="px-4 py-2 text-right font-semibold">{t('कुल नाफा', 'Gross Profit')}</th>
                <th className="px-4 py-2 text-right font-semibold">{t('खर्च', 'Expenses')}</th>
                <th className="px-4 py-2 text-right font-semibold">{t('खुद नाफा', 'Net Profit')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {[...series].reverse().map((row) => (
                <tr key={row.key} className="hover:bg-slate-50">
                  <td className="px-4 py-2 whitespace-nowrap">
                    <div className="font-medium text-slate-900">{row.fullLabel}</div>
                    {row.secondaryLabel && (
                      <div className="font-mono text-[10.5px] text-slate-400">
                        {row.secondaryLabel}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">
                    {row.invoices}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatMoney(row.revenue, currency)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-[#1f6feb]">
                    {formatMoney(row.grossProfit, currency)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-amber-700">
                    {formatMoney(row.expenses, currency)}
                  </td>
                  <td
                    className={`px-4 py-2 text-right font-mono tabular-nums font-bold ${
                      row.netProfit >= 0 ? 'text-[#107c41]' : 'text-red-700'
                    }`}
                  >
                    {formatMoney(row.netProfit, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
