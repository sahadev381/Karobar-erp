import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Search, Trash2, Download, X } from 'lucide-react';
import {
  Account,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  EXPENSE_PAYMENT_METHODS,
  ExpensePaymentMethod,
  PartyType,
  Payment,
  PaymentDirection,
  Supplier,
  formatMoney,
  todayIso,
} from '../types/erp';
import { PaymentInput } from '../lib/erpService';
import { formatDisplayDate } from '../lib/nepaliDate';
import { exportSheetFile } from '../lib/excelIO';
import { useLanguage } from '../context/LanguageContext';

interface PaymentsSheetProps {
  currency: CurrencyCode;
  dateMode: DateDisplayMode;
  payments: Payment[];
  onOpenRecordPayment: (type: PaymentDirection) => void;
  onDeletePayment: (payment: Payment) => Promise<void>;
}

export function PaymentsSheet({
  currency,
  dateMode,
  payments,
  onOpenRecordPayment,
  onDeletePayment,
}: PaymentsSheetProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | PaymentDirection>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (filterType !== 'all' && p.type !== filterType) return false;
      if (!q) return true;
      return (
        p.refNo.toLowerCase().includes(q) ||
        p.partyName.toLowerCase().includes(q) ||
        p.paymentMethod.toLowerCase().includes(q) ||
        p.accountName.toLowerCase().includes(q)
      );
    });
  }, [payments, search, filterType]);

  const totalIn = filtered.filter((p) => p.type === 'in').reduce((a, p) => a + p.amount, 0);
  const totalOut = filtered.filter((p) => p.type === 'out').reduce((a, p) => a + p.amount, 0);

  const handleExport = () => {
    exportSheetFile(
      'Payments',
      ['Ref No', 'Date (AD)', 'Date (BS)', 'Type', 'Party Type', 'Party Name', 'Amount', 'Method', 'Account', 'Notes'],
      filtered.map((p) => [
        p.refNo,
        p.date,
        formatDisplayDate(p.date, 'bs'),
        p.type === 'in' ? 'Payment In' : 'Payment Out',
        p.partyType,
        p.partyName,
        p.amount,
        p.paymentMethod,
        p.accountName,
        p.notes,
      ]),
      'xlsx'
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('सन्दर्भ #, पार्टी, खाता खोज्नुहोस्...', 'Search ref, party, account...')}
              className="pl-8 pr-3 py-1.5 w-full sm:w-56 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md text-xs">
            {(
              [
                ['all', t('सबै', 'All')],
                ['in', t('आएको', 'Payment In')],
                ['out', t('गएको', 'Payment Out')],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterType(id)}
                className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
                  filterType === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => onOpenRecordPayment('out')}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md whitespace-nowrap"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            {t('भुक्तानी गएको', 'Payment Out')}
          </button>
          <button
            type="button"
            onClick={() => onOpenRecordPayment('in')}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            {t('भुक्तानी आएको', 'Payment In')}
          </button>
        </div>
      </div>

      {/* Totals strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-white text-xs">
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500">{t('जम्मा प्राप्त भुक्तानी', 'Total Payment In')}</div>
          <div className="font-mono tabular-nums font-bold text-[#107c41] text-sm">
            {formatMoney(totalIn, currency)}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500">{t('जम्मा गरेको भुक्तानी', 'Total Payment Out')}</div>
          <div className="font-mono tabular-nums font-bold text-red-700 text-sm">
            {formatMoney(totalOut, currency)}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-slate-500">{t('खुद भुक्तानी प्रवाह', 'Net Payment Flow')}</div>
          <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
            {formatMoney(totalIn - totalOut, currency)}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs border-collapse min-w-[740px]">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">{t('सन्दर्भ #', 'Ref #')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('मिति', 'Date')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('प्रकार', 'Direction')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('पार्टी', 'Party')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('माध्यम / खाता', 'Method / Account')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('कैफियत', 'Notes')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('रकम', 'Amount')}</th>
              <th className="px-3 py-2 w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-14 text-center">
                  <div className="max-w-sm mx-auto space-y-2">
                    <ArrowDownLeft className="w-7 h-7 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">
                      {t('कुनै भुक्तानी अभिलेख छैन', 'No payments recorded yet')}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t(
                        'उधारो प्राप्त (भुक्तानी आएको) वा आपूर्तिकर्तालाई तिरेको (भुक्तानी गएको) यहाँ दर्ता गर्नुहोस्।',
                        'Record Udhaaro received (Payment In) or supplier payouts (Payment Out).'
                      )}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono font-medium text-slate-900">{p.refNo}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                    {formatDisplayDate(p.date, dateMode)}
                  </td>
                  <td className="px-3 py-2.5 font-medium whitespace-nowrap">
                    <span className={p.type === 'in' ? 'text-[#107c41]' : 'text-red-700'}>
                      {p.type === 'in' ? t('भुक्तानी आएको', 'Payment In') : t('भुक्तानी गएको', 'Payment Out')}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-900">
                    {p.partyName}{' '}
                    <span className="text-[11px] text-slate-400">
                      ({p.partyType === 'customer' ? t('ग्राहक', 'customer') : t('आपूर्तिकर्ता', 'supplier')})
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {p.paymentMethod}
                    {p.accountName ? ` · ${p.accountName}` : ''}
                  </td>
                  <td className="px-3 py-2.5 text-slate-500 max-w-[200px] truncate">{p.notes || '—'}</td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold ${
                      p.type === 'in' ? 'text-[#107c41]' : 'text-red-700'
                    }`}
                  >
                    {p.type === 'in' ? '+' : '−'}
                    {formatMoney(p.amount, currency)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => onDeletePayment(p)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded"
                      aria-label={t('भुक्तानी मेटाउनुहोस्', 'Delete payment')}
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
  );
}

interface RecordPaymentModalProps {
  initialType: PaymentDirection;
  initialPartyType?: PartyType;
  initialPartyId?: string;
  initialPartyName?: string;
  currency: CurrencyCode;
  customers: Customer[];
  suppliers: Supplier[];
  accounts: Account[];
  onSavePayment: (
    input: PaymentInput,
    opts?: { partyCurrentBalance?: number; linkedAccount?: Account }
  ) => Promise<void>;
  onClose: () => void;
}

export function RecordPaymentModal({
  initialType,
  initialPartyType,
  initialPartyId,
  initialPartyName,
  currency,
  customers,
  suppliers,
  accounts,
  onSavePayment,
  onClose,
}: RecordPaymentModalProps) {
  const { t } = useLanguage();
  const [type, setType] = useState<PaymentDirection>(initialType);
  const [partyType, setPartyType] = useState<PartyType>(
    initialPartyType ?? (initialType === 'in' ? 'customer' : 'supplier')
  );
  const [selectedPartyId, setSelectedPartyId] = useState(initialPartyId ?? '');
  const [customPartyName, setCustomPartyName] = useState(initialPartyName ?? '');
  const [date, setDate] = useState(todayIso());
  const [refNo, setRefNo] = useState(`${initialType === 'in' ? 'PIN' : 'POUT'}-${Date.now().toString().slice(-4)}`);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Cash');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const partyOptions = partyType === 'customer' ? customers : suppliers;
  const matchedCustomer = partyType === 'customer' ? customers.find((c) => c.id === selectedPartyId) : undefined;
  const matchedSupplier = partyType === 'supplier' ? suppliers.find((s) => s.id === selectedPartyId) : undefined;
  const currentBalance =
    partyType === 'customer' ? matchedCustomer?.balanceDue : matchedSupplier?.balanceOwed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = Number(amount);
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) return;

    const partyName =
      matchedCustomer?.name ?? matchedSupplier?.name ?? (customPartyName.trim() || 'Party');
    const linkedAccount = accounts.find((a) => a.id === accountId);

    setSaving(true);
    try {
      await onSavePayment(
        {
          refNo,
          date,
          type,
          partyType,
          partyId: selectedPartyId,
          partyName,
          amount: numericAmt,
          paymentMethod,
          accountName: linkedAccount?.name ?? paymentMethod,
          notes,
        },
        { partyCurrentBalance: currentBalance, linkedAccount }
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {type === 'in'
              ? t('भुक्तानी आएको दर्ता (उधारो असुली)', 'Record Payment In (Udhaaro Received)')
              : t('भुक्तानी गएको दर्ता (आपूर्तिकर्तालाई तिरेको)', 'Record Payment Out (Supplier Paid)')}
          </h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-2 p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => {
                setType('in');
                setPartyType('customer');
                setSelectedPartyId('');
              }}
              className={`py-1.5 rounded font-semibold ${
                type === 'in' ? 'bg-white text-[#107c41] shadow-sm' : 'text-slate-600'
              }`}
            >
              {t('भुक्तानी आएको', 'Payment In')}
            </button>
            <button
              type="button"
              onClick={() => {
                setType('out');
                setPartyType('supplier');
                setSelectedPartyId('');
              }}
              className={`py-1.5 rounded font-semibold ${
                type === 'out' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t('भुक्तानी गएको', 'Payment Out')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('सन्दर्भ #', 'Ref #')}</label>
              <input
                type="text"
                required
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('मिति', 'Date')}</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              {partyType === 'customer' ? t('ग्राहक', 'Customer') : t('आपूर्तिकर्ता', 'Supplier')}
            </label>
            <select
              value={selectedPartyId}
              onChange={(e) => setSelectedPartyId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
            >
              <option value="">{t('अन्य / म्यानुअल नाम...', 'Other / Manual Name...')}</option>
              {partyOptions.map((opt) => {
                const bal = partyType === 'customer' ? (opt as Customer).balanceDue : (opt as Supplier).balanceOwed;
                return (
                  <option key={opt.id} value={opt.id}>
                    {opt.name} ({t('बाँकी', 'Due')}: {formatMoney(bal, currency)})
                  </option>
                );
              })}
            </select>
            {!selectedPartyId && (
              <input
                type="text"
                required
                placeholder={t('पार्टीको नाम लेख्नुहोस्', 'Enter party name')}
                value={customPartyName}
                onChange={(e) => setCustomPartyName(e.target.value)}
                className="mt-2 w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            )}
            {currentBalance !== undefined && (
              <p className="mt-1 text-[11px] text-amber-700 font-mono">
                {t('हालको बाँकी', 'Current balance')}: {formatMoney(currentBalance, currency)} ({t('बचत गर्दा स्वतः घट्नेछ', 'will auto-reduce on save')})
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t(`रकम (${currency})`, `Amount (${currency})`)}</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">{t('माध्यम', 'Method')}</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as ExpensePaymentMethod)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
              >
                {EXPENSE_PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>{pm}</option>
                ))}
              </select>
            </div>
          </div>

          {accounts.length > 0 && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {type === 'in' ? t('जम्मा हुने खाता', 'Deposit To Account') : t('भुक्तानी गर्ने खाता', 'Pay From Account')}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatMoney(a.balance, currency)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
            <input
              type="text"
              maxLength={240}
              placeholder={t('जस्तै: eSewa txn ref, आंशिक भुक्तानी...', 'e.g. eSewa txn ref, partial settlement...')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`px-4 py-2 text-xs font-semibold text-white rounded-md disabled:opacity-60 ${
                type === 'in' ? 'bg-[#107c41] hover:bg-[#0d6835]' : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              {saving
                ? t('बचत हुँदै...', 'Saving...')
                : type === 'in'
                ? t('भुक्तानी आएको बचत गर्नुहोस्', 'Save Payment In')
                : t('भुक्तानी गएको बचत गर्नुहोस्', 'Save Payment Out')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
