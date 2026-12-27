import { useMemo, useState } from 'react';
import { Download, Landmark, Plus, Trash2, X } from 'lucide-react';
import {
  CurrencyCode,
  PAYROLL_PAYMENT_METHODS,
  PayrollPaymentMethod,
  TAX_PAYMENT_KINDS,
  TDS_CATEGORIES,
  TaxPayment,
  TaxPaymentKind,
  TdsCategory,
  TdsEntry,
  formatMoney,
  todayIso,
} from '../types/erp';
import { TaxPaymentInput, TdsEntryInput } from '../lib/erpService';
import { BS_MONTHS, formatBsShort } from '../lib/nepaliDate';
import { exportSheetFile } from '../lib/excelIO';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface TdsFilingsPanelProps {
  currency: CurrencyCode;
  selectedFy: string;
  netVatPayable: number;
  tdsEntries: TdsEntry[];
  taxPayments: TaxPayment[];
  onCreateTdsEntry: (input: TdsEntryInput) => Promise<void>;
  onDeleteTdsEntry: (id: string) => Promise<void>;
  onCreateTaxPayment: (input: TaxPaymentInput) => Promise<void>;
  onDeleteTaxPayment: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

function defaultPeriodLabel(dateAd: string): string {
  const bs = formatBsShort(dateAd); // e.g. "12 Poush 2083 BS"
  const parts = bs.replace(' BS', '').trim().split(' ');
  if (parts.length >= 3) {
    return `${parts[1]} ${parts[2]}`;
  }
  return `${BS_MONTHS[0]} 2083`;
}

export function TdsFilingsPanel({
  currency,
  selectedFy,
  netVatPayable,
  tdsEntries,
  taxPayments,
  onCreateTdsEntry,
  onDeleteTdsEntry,
  onCreateTaxPayment,
  onDeleteTaxPayment,
  onNotify,
}: TdsFilingsPanelProps) {
  const { t } = useLanguage();
  const [showAddTds, setShowAddTds] = useState(false);
  const [showAddTax, setShowAddTax] = useState(false);

  const summary = useMemo(() => {
    const totalTdsDeducted = tdsEntries.reduce((a, e) => a + e.tdsAmount, 0);
    const vatPaid = taxPayments
      .filter((p) => p.kind === 'VAT')
      .reduce((a, p) => a + p.amount, 0);
    const tdsPaid = taxPayments
      .filter((p) => p.kind === 'TDS')
      .reduce((a, p) => a + p.amount, 0);
    const incomeTaxPaid = taxPayments
      .filter((p) => p.kind === 'Income Tax')
      .reduce((a, p) => a + p.amount, 0);
    const byCat = new Map<TdsCategory, { base: number; tds: number; count: number }>();
    for (const e of tdsEntries) {
      const prev = byCat.get(e.category) ?? { base: 0, tds: 0, count: 0 };
      prev.base += e.baseAmount;
      prev.tds += e.tdsAmount;
      prev.count += 1;
      byCat.set(e.category, prev);
    }
    return {
      totalTdsDeducted,
      vatPaid,
      tdsPaid,
      incomeTaxPaid,
      tdsRemaining: totalTdsDeducted - tdsPaid,
      vatRemaining: netVatPayable - vatPaid,
      byCat: Array.from(byCat.entries()).sort((a, b) => b[1].tds - a[1].tds),
    };
  }, [tdsEntries, taxPayments, netVatPayable]);

  const handleExportTdsCsv = () => {
    const rows: (string | number)[][] = tdsEntries.map((e) => [
      e.refNo,
      e.date,
      e.periodBs,
      e.payeeName,
      e.payeePan,
      e.category,
      e.baseAmount,
      e.tdsRate,
      e.tdsAmount,
      e.notes,
    ]);
    rows.push(['TOTAL', '', '', '', '', '', '', '', summary.totalTdsDeducted, '']);
    exportSheetFile(
      `eTDS_Register_${selectedFy.replace('/', '-')}`,
      ['Ref No', 'Date (AD)', 'BS Period', 'Payee', 'PAN', 'Category', 'Base Amount', 'Rate (%)', 'TDS Amount', 'Notes'],
      rows,
      'csv'
    );
    onNotify(t('eTDS CSV डाउनलोड भयो।', 'eTDS register exported to CSV.'));
  };

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] text-slate-500 font-medium">
            {t('नेट VAT तिर्नुपर्ने (FY)', 'Net VAT Payable (FY)')}
          </div>
          <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
            {formatMoney(netVatPayable, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
            {t('बुझाएको:', 'Deposited:')} {formatMoney(summary.vatPaid, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] text-slate-500 font-medium">
            {t('बाँकी VAT दाखिला', 'VAT Due Balance')}
          </div>
          <div
            className={`text-base font-bold font-mono mt-0.5 ${
              summary.vatRemaining > 0.01 ? 'text-amber-700' : 'text-[#107c41]'
            }`}
          >
            {formatMoney(summary.vatRemaining, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] text-slate-500 font-medium">
            {t('जम्मा TDS कट्टी', 'Total TDS Deducted')}
          </div>
          <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
            {formatMoney(summary.totalTdsDeducted, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
            {t('दाखिला:', 'Deposited:')} {formatMoney(summary.tdsPaid, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] text-slate-500 font-medium">
            {t('बाँकी TDS / आयकर', 'TDS Due / Income Tax')}
          </div>
          <div
            className={`text-base font-bold font-mono mt-0.5 ${
              summary.tdsRemaining > 0.01 ? 'text-amber-700' : 'text-[#107c41]'
            }`}
          >
            {formatMoney(summary.tdsRemaining, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
            {t('आयकर दाखिला:', 'Inc. Tax Paid:')} {formatMoney(summary.incomeTaxPaid, currency)}
          </div>
        </div>
      </div>

      {/* eTDS Register */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              {t('eTDS कट्टी रजिस्टर (भाडा, सेवा, तलब, ठेक्का)', 'eTDS Deduction Register')}
            </h3>
            <p className="text-[11px] text-slate-500">
              {t(
                'पार्टी र श्रेणी अनुसार TDS कट्टी रेकर्ड राख्नुहोस् र CSV एक्सपोर्ट गर्नुहोस्।',
                'Track withholding tax deductions by payee, PAN, and Nepal tax category.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportTdsCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => setShowAddTds(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('TDS थप्नुहोस्', 'Log TDS')}
            </button>
          </div>
        </div>

        {summary.byCat.length > 0 && (
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap gap-4 text-[11px] bg-slate-50/40">
            {summary.byCat.map(([cat, stat]) => (
              <div key={cat} className="text-slate-700">
                <span className="font-semibold">{cat}</span> ({stat.count}):{' '}
                <span className="font-mono font-bold text-slate-900">
                  {formatMoney(stat.tds, currency)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[700px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">{t('रेफ नं.', 'Ref')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('मिति / महिना', 'Date / BS Period')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('भुक्तानी पाउने', 'Payee')}</th>
                <th className="px-4 py-2 text-left font-semibold">PAN</th>
                <th className="px-4 py-2 text-left font-semibold">{t('श्रेणी', 'Category')}</th>
                <th className="px-4 py-2 text-right font-semibold">{t('आधार रकम', 'Base')}</th>
                <th className="px-4 py-2 text-right font-semibold">%</th>
                <th className="px-4 py-2 text-right font-semibold">TDS</th>
                <th className="px-4 py-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tdsEntries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    {t(
                      'अहिलेसम्म कुनै TDS प्रविष्टि छैन। घर भाडा, सेवा शुल्क, वा तलबमा काटिएको TDS राख्नुहोस्।',
                      'No TDS entries logged yet. Add deductions for rent, services, contracts, or payroll.'
                    )}
                  </td>
                </tr>
              ) : (
                tdsEntries.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono font-semibold text-slate-700">{e.refNo}</td>
                    <td className="px-4 py-2 text-slate-600">
                      <span className="font-mono">{e.date}</span> · {e.periodBs}
                    </td>
                    <td className="px-4 py-2 font-medium text-slate-900">{e.payeeName}</td>
                    <td className="px-4 py-2 font-mono text-slate-600">{e.payeePan || '—'}</td>
                    <td className="px-4 py-2 text-slate-600">{e.category}</td>
                    <td className="px-4 py-2 text-right font-mono text-slate-700">
                      {formatMoney(e.baseAmount, currency)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-slate-600">{e.tdsRate}%</td>
                    <td className="px-4 py-2 text-right font-mono font-bold text-slate-900">
                      {formatMoney(e.tdsAmount, currency)}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => onDeleteTdsEntry(e.id)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title={t('हटाउनुहोस्', 'Delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tax Payments Log */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#107c41]" />
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                {t('कर दाखिला र भाउचर रेकर्ड (VAT / TDS / आयकर)', 'Tax Deposit & Filing Log')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {t(
                  'बैंक/सरकारी पोर्टलमा बुझाएको VAT, TDS वा आयकर भाउचर रेकर्ड राख्नुहोस्।',
                  'Log bank vouchers or digital tax deposits against BS filing periods.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAddTax(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('कर भुक्तानी थप्नुहोस्', 'Record Tax Payment')}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[640px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">{t('भाउचर नं.', 'Voucher No')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('मिति / अवधि', 'Date / BS Period')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('कर प्रकार', 'Tax Type')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('माध्यम', 'Method')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('कैफियत', 'Notes')}</th>
                <th className="px-4 py-2 text-right font-semibold">{t('रकम', 'Amount')}</th>
                <th className="px-4 py-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {taxPayments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    {t(
                      'कुनै कर दाखिला रेकर्ड छैन।',
                      'No tax payments recorded yet.'
                    )}
                  </td>
                </tr>
              ) : (
                taxPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono font-semibold text-slate-700">{p.voucherNo}</td>
                    <td className="px-4 py-2 text-slate-600">
                      <span className="font-mono">{p.date}</span> · {p.periodBs}
                    </td>
                    <td className="px-4 py-2 font-semibold text-slate-900">{p.kind}</td>
                    <td className="px-4 py-2 text-slate-600">{p.paymentMethod}</td>
                    <td className="px-4 py-2 text-slate-500">{p.notes || '—'}</td>
                    <td className="px-4 py-2 text-right font-mono font-bold text-slate-900">
                      {formatMoney(p.amount, currency)}
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => onDeleteTaxPayment(p.id)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title={t('हटाउनुहोस्', 'Delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAddTds && (
        <AddTdsModal
          defaultRefNo={`TDS-${String(tdsEntries.length + 1).padStart(3, '0')}`}
          onClose={() => setShowAddTds(false)}
          onSubmit={async (input) => {
            await onCreateTdsEntry(input);
            setShowAddTds(false);
          }}
        />
      )}

      {showAddTax && (
        <AddTaxPaymentModal
          defaultVoucherNo={`TAX-${String(taxPayments.length + 1).padStart(3, '0')}`}
          onClose={() => setShowAddTax(false)}
          onSubmit={async (input) => {
            await onCreateTaxPayment(input);
            setShowAddTax(false);
          }}
        />
      )}
    </div>
  );
}

function AddTdsModal({
  defaultRefNo,
  onClose,
  onSubmit,
}: {
  defaultRefNo: string;
  onClose: () => void;
  onSubmit: (input: TdsEntryInput) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [refNo, setRefNo] = useState(defaultRefNo);
  const [date, setDate] = useState(todayIso());
  const [periodBs, setPeriodBs] = useState(() => defaultPeriodLabel(todayIso()));
  const [payeeName, setPayeeName] = useState('');
  const [payeePan, setPayeePan] = useState('');
  const [category, setCategory] = useState<TdsCategory>('Rent');
  const [baseAmount, setBaseAmount] = useState('');
  const [tdsRate, setTdsRate] = useState('10');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const computedTds = useMemo(() => {
    const base = Number(baseAmount) || 0;
    const rate = Number(tdsRate) || 0;
    return Math.round(((base * rate) / 100) * 100) / 100;
  }, [baseAmount, tdsRate]);

  const handleCategoryChange = (next: TdsCategory) => {
    setCategory(next);
    const meta = TDS_CATEGORIES.find((c) => c.id === next);
    if (meta) setTdsRate(String(meta.defaultRate));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const base = Number(baseAmount);
    if (!payeeName.trim() || !Number.isFinite(base) || base <= 0) return;
    setSaving(true);
    try {
      await onSubmit({
        refNo: refNo.trim() || defaultRefNo,
        date,
        periodBs: periodBs.trim() || defaultPeriodLabel(date),
        payeeName: payeeName.trim(),
        payeePan: payeePan.trim(),
        category,
        baseAmount: base,
        tdsRate: Number(tdsRate) || 0,
        tdsAmount: computedTds,
        notes: notes.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">{t('TDS कट्टी थप्नुहोस्', 'Log TDS Deduction')}</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Ref No</label>
              <input
                type="text"
                required
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मिति', 'Date')}</label>
              <DualDatePicker
                value={date}
                onChange={(next) => {
                  setDate(next);
                  setPeriodBs(defaultPeriodLabel(next));
                }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('भुक्तानी पाउने', 'Payee Name')}</label>
              <input
                type="text"
                required
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                placeholder="Landlord / Vendor"
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">PAN (Optional)</label>
              <input
                type="text"
                maxLength={20}
                value={payeePan}
                onChange={(e) => setPayeePan(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('श्रेणी', 'Category')}</label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as TdsCategory)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                {TDS_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} ({c.defaultRate}%)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('महिना (BS)', 'BS Period')}</label>
              <input
                type="text"
                required
                value={periodBs}
                onChange={(e) => setPeriodBs(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('आधार रकम', 'Base Amt')}</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={baseAmount}
                onChange={(e) => setBaseAmount(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('दर %', 'Rate %')}</label>
              <input
                type="number"
                required
                min={0}
                max={50}
                step="0.1"
                value={tdsRate}
                onChange={(e) => setTdsRate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">TDS</label>
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-md font-mono font-bold text-slate-900">
                {computedTds.toFixed(2)}
              </div>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
            <input
              type="text"
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 rounded-md">
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-60"
            >
              {saving ? t('सेभ हुँदैछ...', 'Saving...') : t('सेभ गर्नुहोस्', 'Save TDS')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddTaxPaymentModal({
  defaultVoucherNo,
  onClose,
  onSubmit,
}: {
  defaultVoucherNo: string;
  onClose: () => void;
  onSubmit: (input: TaxPaymentInput) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [voucherNo, setVoucherNo] = useState(defaultVoucherNo);
  const [date, setDate] = useState(todayIso());
  const [periodBs, setPeriodBs] = useState(() => defaultPeriodLabel(todayIso()));
  const [kind, setKind] = useState<TaxPaymentKind>('VAT');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PayrollPaymentMethod>('Bank Transfer');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    try {
      await onSubmit({
        voucherNo: voucherNo.trim() || defaultVoucherNo,
        date,
        periodBs: periodBs.trim() || defaultPeriodLabel(date),
        kind,
        amount: amt,
        paymentMethod,
        notes: notes.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {t('कर दाखिला रेकर्ड गर्नुहोस्', 'Record Tax Payment')}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Voucher No</label>
              <input
                type="text"
                required
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मिति', 'Date')}</label>
              <DualDatePicker
                value={date}
                onChange={(next) => {
                  setDate(next);
                  setPeriodBs(defaultPeriodLabel(next));
                }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('कर प्रकार', 'Tax Type')}</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as TaxPaymentKind)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                {TAX_PAYMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('महिना (BS)', 'BS Period')}</label>
              <input
                type="text"
                required
                value={periodBs}
                onChange={(e) => setPeriodBs(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('रकम (NRS)', 'Amount (NRS)')}</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('माध्यम', 'Method')}</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PayrollPaymentMethod)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                {PAYROLL_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
            <input
              type="text"
              maxLength={240}
              placeholder="e.g., IRD E-payment / ConnectIPS Ref"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 rounded-md">
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-60"
            >
              {saving ? t('सेभ हुँदैछ...', 'Saving...') : t('सेभ गर्नुहोस्', 'Save Payment')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
