import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  X,
  Wallet,
  CheckCircle2,
  RotateCcw,
  Trash2,
  ArrowRight,
} from 'lucide-react';
import {
  Account,
  CurrencyCode,
  Customer,
  CustomerDeposit,
  DEPOSIT_KINDS,
  DateDisplayMode,
  DepositKind,
  DepositStatus,
  EXPENSE_PAYMENT_METHODS,
  ExpensePaymentMethod,
  formatMoney,
  todayIso,
} from '../types/erp';
import { CustomerDepositInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { formatDisplayDate } from '../lib/nepaliDate';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface DepositsSheetProps {
  currency: CurrencyCode;
  dateMode?: DateDisplayMode;
  deposits: CustomerDeposit[];
  customers: Customer[];
  accounts: Account[];
  onCreateDeposit: (input: CustomerDepositInput, linkedAccount?: Account) => Promise<void>;
  onApplyDeposit: (
    deposit: CustomerDeposit,
    applyAmount: number,
    linkedCustomer?: Customer,
    notes?: string
  ) => Promise<void>;
  onRefundDeposit: (
    deposit: CustomerDeposit,
    linkedAccount?: Account,
    notes?: string
  ) => Promise<void>;
  onDeleteDeposit: (deposit: CustomerDeposit) => Promise<void>;
}

const STATUS_BADGE: Record<DepositStatus, string> = {
  Open: 'bg-[#e8f4ed] text-[#0d6835] border-[#b9dfc9]',
  'Partially Applied': 'bg-blue-50 text-blue-700 border-blue-200',
  Applied: 'bg-slate-100 text-slate-600 border-slate-200',
  Refunded: 'bg-amber-50 text-amber-800 border-amber-200',
};

export function DepositsSheet({
  currency,
  dateMode = 'ad_bs',
  deposits,
  customers,
  accounts,
  onCreateDeposit,
  onApplyDeposit,
  onRefundDeposit,
  onDeleteDeposit,
}: DepositsSheetProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DepositStatus>('all');
  const [showAdd, setShowAdd] = useState(false);

  // Add deposit form
  const [refNo, setRefNo] = useState('');
  const [date, setDate] = useState(todayIso());
  const [customerName, setCustomerName] = useState('');
  const [kind, setKind] = useState<DepositKind>('Advance');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Cash');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Apply modal
  const [applyingDeposit, setApplyingDeposit] = useState<CustomerDeposit | null>(null);
  const [applyAmount, setApplyAmount] = useState('');
  const [applyNotes, setApplyNotes] = useState('');

  // Refund modal
  const [refundingDeposit, setRefundingDeposit] = useState<CustomerDeposit | null>(null);
  const [refundAccountId, setRefundAccountId] = useState('');
  const [refundNotes, setRefundNotes] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const labelStatus = (s: DepositStatus) => {
    switch (s) {
      case 'Open':
        return t('खुला', 'Open');
      case 'Partially Applied':
        return t('आंशिक लागू', 'Partially Applied');
      case 'Applied':
        return t('लागू भयो', 'Applied');
      case 'Refunded':
        return t('फिर्ता भयो', 'Refunded');
    }
  };
  const labelKind = (k: DepositKind) =>
    k === 'Advance' ? t('अग्रिम', 'Advance') : t('धरौटी', 'Deposit');

  const summary = useMemo(() => {
    let availableBalance = 0;
    let totalApplied = 0;
    let totalRefunded = 0;
    let openCount = 0;

    for (const d of deposits) {
      totalApplied += d.appliedAmount;
      if (d.status === 'Refunded') {
        totalRefunded += Math.max(0, d.amount - d.appliedAmount);
      } else if (d.status === 'Open' || d.status === 'Partially Applied') {
        availableBalance += Math.max(0, d.amount - d.appliedAmount);
        openCount += 1;
      }
    }
    return { availableBalance, totalApplied, totalRefunded, openCount };
  }, [deposits]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deposits.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.refNo.toLowerCase().includes(q) ||
        d.customerName.toLowerCase().includes(q) ||
        d.kind.toLowerCase().includes(q) ||
        d.notes.toLowerCase().includes(q)
      );
    });
  }, [deposits, search, statusFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!customerName.trim() || !(numAmt > 0)) return;
    setSaving(true);
    try {
      const cust = customers.find((c) => c.name === customerName.trim());
      const acc = accounts.find((a) => a.id === accountId);
      await onCreateDeposit(
        {
          refNo: refNo.trim() || `DEP-${Date.now().toString().slice(-4)}`,
          date,
          customerId: cust?.id ?? '',
          customerName: customerName.trim(),
          kind,
          amount: numAmt,
          paymentMethod,
          accountId: acc?.id ?? '',
          accountName: acc?.name ?? '',
          notes: notes.trim(),
        },
        acc
      );
      setRefNo('');
      setCustomerName('');
      setAmount('');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  const openApplyModal = (d: CustomerDeposit) => {
    const remaining = Math.max(0, d.amount - d.appliedAmount);
    const linked = customers.find((c) => c.id === d.customerId || c.name === d.customerName);
    const suggested =
      linked && linked.balanceDue > 0 ? Math.min(remaining, linked.balanceDue) : remaining;
    setApplyingDeposit(d);
    setApplyAmount(String(Number(suggested.toFixed(2))));
    setApplyNotes(d.notes || '');
  };

  const confirmApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyingDeposit) return;
    const num = Number(applyAmount);
    if (!(num > 0)) return;
    setBusyId(applyingDeposit.id);
    try {
      const linked = customers.find(
        (c) => c.id === applyingDeposit.customerId || c.name === applyingDeposit.customerName
      );
      await onApplyDeposit(applyingDeposit, num, linked, applyNotes);
      setApplyingDeposit(null);
    } finally {
      setBusyId(null);
    }
  };

  const openRefundModal = (d: CustomerDeposit) => {
    setRefundingDeposit(d);
    setRefundAccountId(d.accountId || accounts[0]?.id || '');
    setRefundNotes(d.notes || '');
  };

  const confirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundingDeposit) return;
    setBusyId(refundingDeposit.id);
    try {
      const acc = accounts.find((a) => a.id === refundAccountId);
      await onRefundDeposit(refundingDeposit, acc, refundNotes);
      setRefundingDeposit(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleExport = () => {
    exportSheetFile(
      'Customer_Advances_Deposits',
      [
        'Ref #',
        'Date',
        'Customer',
        'Kind',
        'Amount (NRS)',
        'Applied (NRS)',
        'Remaining (NRS)',
        'Method',
        'Account',
        'Status',
        'Notes',
      ],
      filtered.map((d) => [
        d.refNo,
        d.date,
        d.customerName,
        d.kind,
        Number(d.amount.toFixed(2)),
        Number(d.appliedAmount.toFixed(2)),
        Number(Math.max(0, d.amount - d.appliedAmount).toFixed(2)),
        d.paymentMethod,
        d.accountName,
        d.status,
        d.notes,
      ]),
      'xlsx'
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-50 overflow-hidden">
      {/* KPI strip */}
      <div className="shrink-0 p-3 sm:p-4 border-b border-slate-200 bg-white space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-lg border border-[#cde6d7] bg-[#f4fbf7]">
            <div className="flex items-center justify-between text-[11px] text-[#0d6835]">
              <span>{t('उपलब्ध क्रेडिट', 'Available Credit')}</span>
              <Wallet className="w-3.5 h-3.5 text-[#107c41]" />
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-[#0d6835]">
              {formatMoney(summary.availableBalance, currency)}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
            <div className="text-[11px] text-slate-500">{t('खुला जम्मा', 'Open Deposits')}</div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">
              {summary.openCount}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/60">
            <div className="flex items-center justify-between text-[11px] text-blue-700">
              <span>{t('जम्मा लागू भएको', 'Total Applied')}</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-blue-800">
              {formatMoney(summary.totalApplied, currency)}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70">
            <div className="flex items-center justify-between text-[11px] text-amber-800">
              <span>{t('फिर्ता गरिएको', 'Refunded')}</span>
              <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-amber-900">
              {formatMoney(summary.totalRefunded, currency)}
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('सन्दर्भ #, ग्राहक खोज्नुहोस्...', 'Search ref #, customer...')}
                className="pl-8 pr-3 py-1.5 w-full sm:w-52 bg-slate-50 border border-slate-200 rounded-md outline-none focus:bg-white focus:border-[#107c41]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | DepositStatus)}
              className="px-2 py-1.5 bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
            >
              <option value="all">{t('सबै अवस्था', 'All Statuses')}</option>
              <option value="Open">{labelStatus('Open')}</option>
              <option value="Partially Applied">{labelStatus('Partially Applied')}</option>
              <option value="Applied">{labelStatus('Applied')}</option>
              <option value="Refunded">{labelStatus('Refunded')}</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              {t('एक्सपोर्ट', 'Export')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!accountId && accounts[0]?.id) setAccountId(accounts[0].id);
                setShowAdd(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('जम्मा दर्ता गर्नुहोस्', 'Record Deposit')}
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto p-3 sm:p-4">
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse min-w-[780px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2.5 font-semibold">{t('सन्दर्भ #', 'Ref #')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('मिति', 'Date')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('ग्राहक', 'Customer')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('प्रकार', 'Type')}</th>
                <th className="px-3 py-2.5 font-semibold text-right">{t('रकम', 'Amount')}</th>
                <th className="px-3 py-2.5 font-semibold text-right">{t('लागू भएको', 'Applied')}</th>
                <th className="px-3 py-2.5 font-semibold text-right">{t('बाँकी', 'Remaining')}</th>
                <th className="px-3 py-2.5 font-semibold text-center">{t('अवस्था', 'Status')}</th>
                <th className="px-3 py-2.5 font-semibold text-right">{t('कार्य', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-14 text-center">
                    <div className="max-w-sm mx-auto space-y-2">
                      <Wallet className="w-7 h-7 mx-auto text-slate-300" />
                      <p className="text-sm font-semibold text-slate-700">
                        {t('कुनै ग्राहक अग्रिम वा जम्मा छैन', 'No customer advances or deposits yet')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t(
                          'ग्राहकले दिएको अग्रिम रकम वा धरौटी यहाँ सुरक्षित राख्नुहोस्।',
                          'Track customer advances and security deposits and apply them to balances later.'
                        )}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((d) => {
                  const remaining = Math.max(0, d.amount - d.appliedAmount);
                  const active = d.status === 'Open' || d.status === 'Partially Applied';
                  const busy = busyId === d.id;
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {d.refNo}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatDisplayDate(d.date, dateMode)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">{d.customerName}</div>
                        <div className="text-[10.5px] text-slate-400">
                          {d.paymentMethod}
                          {d.accountName ? ` · ${d.accountName}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10.5px] font-medium text-slate-700">
                          {labelKind(d.kind)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoney(d.amount, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                        {formatMoney(d.appliedAmount, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-[#0d6835] whitespace-nowrap">
                        {d.status === 'Refunded' ? formatMoney(0, currency) : formatMoney(remaining, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold ${STATUS_BADGE[d.status]}`}
                        >
                          {labelStatus(d.status)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {active && remaining > 0.01 && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openApplyModal(d)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded disabled:opacity-50"
                              >
                                <ArrowRight className="w-3 h-3" />
                                {t('लागू', 'Apply')}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openRefundModal(d)}
                                className="px-2 py-1 text-[10.5px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded disabled:opacity-50"
                              >
                                {t('फिर्ता', 'Refund')}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDeleteDeposit(d)}
                            title={t('जम्मा अभिलेख मेटाउनुहोस्', 'Delete deposit record')}
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Deposit Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">{t('ग्राहक जम्मा / अग्रिम दर्ता', 'Record Customer Deposit')}</span>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-1.5 p-0.5 bg-slate-100 rounded-md">
                {DEPOSIT_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`py-1.5 rounded font-semibold transition-colors ${
                      kind === k ? 'bg-white text-[#0d6835] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {labelKind(k)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('सन्दर्भ नं.', 'Ref No.')}</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={refNo}
                    onChange={(e) => setRefNo(e.target.value)}
                    placeholder={`DEP-${Date.now().toString().slice(-4)}`}
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('मिति', 'Date')}</label>
                  <DualDatePicker value={date} onChange={setDate} compact />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('ग्राहक', 'Customer')}</label>
                <input
                  list="deposit-customer-list"
                  required
                  maxLength={100}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t('ग्राहक छान्नुहोस् वा नाम लेख्नुहोस्', 'Select or type customer name')}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
                <datalist id="deposit-customer-list">
                  {customers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t(`रकम (${currency})`, `Amount (${currency})`)}</label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('भुक्तानी माध्यम', 'Payment Method')}</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as ExpensePaymentMethod)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white outline-none focus:border-[#107c41]"
                  >
                    {EXPENSE_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>{pm}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('जम्मा हुने खाता', 'Deposit Into Account')}</label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white outline-none focus:border-[#107c41]"
                >
                  <option value="">{t('कुनै पनि होइन (ट्र्याक मात्र)', 'None (Track only)')}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
                <input
                  type="text"
                  maxLength={240}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('कारण वा अर्डर सन्दर्भ (ऐच्छिक)', 'Optional reason or order reference')}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  {t('रद्द', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {saving ? t('बचत हुँदै...', 'Saving...') : t('जम्मा बचत गर्नुहोस्', 'Save Deposit')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Apply Deposit Modal */}
      {applyingDeposit && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">{t('जम्मा लागू गर्नुहोस्', 'Apply Deposit')} · {applyingDeposit.refNo}</span>
              <button type="button" onClick={() => setApplyingDeposit(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={confirmApply} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 bg-[#f4fbf7] border border-[#cde6d7] rounded space-y-1 font-mono tabular-nums text-[11.5px]">
                <div className="flex justify-between">
                  <span className="font-sans text-slate-600">{t('ग्राहक', 'Customer')}</span>
                  <span className="font-sans font-semibold text-slate-900">{applyingDeposit.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-slate-600">{t('बाँकी जम्मा रकम', 'Remaining Deposit')}</span>
                  <span className="font-bold text-[#0d6835]">
                    {formatMoney(Math.max(0, applyingDeposit.amount - applyingDeposit.appliedAmount), currency)}
                  </span>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t(`लागू गर्ने रकम (${currency})`, `Amount to Apply (${currency})`)}</label>
                <input
                  type="number"
                  required
                  step="any"
                  min="0.01"
                  max={Math.max(0.01, applyingDeposit.amount - applyingDeposit.appliedAmount)}
                  value={applyAmount}
                  onChange={(e) => setApplyAmount(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
                <p className="text-[10.5px] text-slate-500 mt-1">
                  {t('ग्राहकको बाँकी उधारो स्वतः घट्नेछ।', "Reduces the customer's outstanding balance due atomically.")}
                </p>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
                <input
                  type="text"
                  maxLength={240}
                  value={applyNotes}
                  onChange={(e) => setApplyNotes(e.target.value)}
                  placeholder="e.g. Applied against INV-1042"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApplyingDeposit(null)}
                  className="px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  {t('रद्द', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busyId === applyingDeposit.id}
                  className="px-4 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {t('बाँकीमा लागू गर्नुहोस्', 'Apply to Balance')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund Deposit Modal */}
      {refundingDeposit && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">{t('जम्मा फिर्ता', 'Refund Deposit')} · {refundingDeposit.refNo}</span>
              <button type="button" onClick={() => setRefundingDeposit(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={confirmRefund} className="p-4 space-y-3 text-xs">
              <p className="text-slate-700">
                {t('बाँकी रकम', 'Refund remaining')}{' '}
                <strong className="font-mono tabular-nums text-amber-800">
                  {formatMoney(Math.max(0, refundingDeposit.amount - refundingDeposit.appliedAmount), currency)}
                </strong>{' '}
                <strong>{refundingDeposit.customerName}</strong> {t('लाई फिर्ता गर्ने?', 'to this customer?')}
              </p>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('फिर्ता गर्ने खाता', 'Refund From Account')}</label>
                <select
                  value={refundAccountId}
                  onChange={(e) => setRefundAccountId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white outline-none focus:border-[#107c41]"
                >
                  <option value="">{t('कुनै पनि होइन (अवस्था मात्र)', 'None (Status only)')}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
                <input
                  type="text"
                  maxLength={240}
                  value={refundNotes}
                  onChange={(e) => setRefundNotes(e.target.value)}
                  placeholder={t('फिर्ता नोट (ऐच्छिक)', 'Optional refund note')}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundingDeposit(null)}
                  className="px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  {t('रद्द', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busyId === refundingDeposit.id}
                  className="px-4 py-1.5 font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-md"
                >
                  {t('फिर्ता पुष्टि गर्नुहोस्', 'Confirm Refund')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
