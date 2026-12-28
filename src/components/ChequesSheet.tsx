import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  X,
  CheckCircle2,
  AlertTriangle,
  Building2,
  ArrowDownLeft,
  ArrowUpRight,
  Trash2,
  Ban,
  Landmark,
} from 'lucide-react';
import {
  Account,
  CHEQUE_DIRECTIONS,
  Cheque,
  ChequeDirection,
  ChequeStatus,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  Supplier,
  formatMoney,
  todayIso,
} from '../types/erp';
import { ChequeInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { formatDisplayDate } from '../lib/nepaliDate';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface ChequesSheetProps {
  currency: CurrencyCode;
  dateMode?: DateDisplayMode;
  cheques: Cheque[];
  customers: Customer[];
  suppliers: Supplier[];
  accounts: Account[];
  onCreateCheque: (input: ChequeInput) => Promise<void>;
  onUpdateChequeStatus: (
    cheque: Cheque,
    nextStatus: ChequeStatus,
    opts?: {
      clearedDate?: string;
      notes?: string;
      linkedAccount?: Account;
      linkedCustomer?: Customer;
      linkedSupplier?: Supplier;
      postBalances?: boolean;
    }
  ) => Promise<void>;
  onDeleteCheque: (cheque: Cheque) => Promise<void>;
}

const STATUS_BADGE: Record<ChequeStatus, string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Deposited: 'bg-blue-50 text-blue-700 border-blue-200',
  Cleared: 'bg-[#e8f4ed] text-[#0d6835] border-[#b9dfc9]',
  Bounced: 'bg-red-50 text-red-700 border-red-200',
  Void: 'bg-slate-100 text-slate-500 border-slate-200',
};

function daysUntilDate(iso: string): number {
  const today = new Date(`${todayIso()}T00:00:00`);
  const target = new Date(`${iso}T00:00:00`);
  if (!Number.isFinite(target.getTime())) return 999;
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function ChequesSheet({
  currency,
  dateMode = 'ad_bs',
  cheques,
  customers,
  suppliers,
  accounts,
  onCreateCheque,
  onUpdateChequeStatus,
  onDeleteCheque,
}: ChequesSheetProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [dirFilter, setDirFilter] = useState<'all' | ChequeDirection>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ChequeStatus>('all');
  const [showAdd, setShowAdd] = useState(false);

  // Add cheque form
  const [direction, setDirection] = useState<ChequeDirection>('Received');
  const [chequeNo, setChequeNo] = useState('');
  const [bankName, setBankName] = useState('');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [chequeDate, setChequeDate] = useState(todayIso());
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.type === 'Bank')?.id ?? accounts[0]?.id ?? ''
  );
  const [refNo, setRefNo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Clear modal
  const [clearingCheque, setClearingCheque] = useState<Cheque | null>(null);
  const [clearedDate, setClearedDate] = useState(todayIso());
  const [clearAccountId, setClearAccountId] = useState('');
  const [postBalances, setPostBalances] = useState(true);
  const [clearNotes, setClearNotes] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const summary = useMemo(() => {
    let pendingReceived = 0;
    let pendingIssued = 0;
    let dueSoonOrOverdue = 0;
    let clearedTotal = 0;
    let bouncedCount = 0;

    for (const c of cheques) {
      if (c.status === 'Pending' || c.status === 'Deposited') {
        if (c.direction === 'Received') pendingReceived += c.amount;
        else pendingIssued += c.amount;
        const d = daysUntilDate(c.chequeDate);
        if (d <= 7) dueSoonOrOverdue += 1;
      } else if (c.status === 'Cleared') {
        clearedTotal += c.amount;
      } else if (c.status === 'Bounced') {
        bouncedCount += 1;
      }
    }
    return { pendingReceived, pendingIssued, dueSoonOrOverdue, clearedTotal, bouncedCount };
  }, [cheques]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cheques.filter((c) => {
      if (dirFilter !== 'all' && c.direction !== dirFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.chequeNo.toLowerCase().includes(q) ||
        c.bankName.toLowerCase().includes(q) ||
        c.partyName.toLowerCase().includes(q) ||
        c.refNo.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });
  }, [cheques, search, dirFilter, statusFilter]);

  const partyOptions = direction === 'Received' ? customers : suppliers;
  const labelDirection = (d: ChequeDirection) =>
    d === 'Received' ? t('प्राप्त', 'Received') : t('जारी', 'Issued');
  const labelStatus = (s: ChequeStatus) => {
    switch (s) {
      case 'Pending':
        return t('पेन्डिङ', 'Pending');
      case 'Deposited':
        return t('जम्मा गरिएको', 'Deposited');
      case 'Cleared':
        return t('क्लियर भयो', 'Cleared');
      case 'Bounced':
        return t('बाउन्स', 'Bounced');
      case 'Void':
        return t('रद्द', 'Void');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!chequeNo.trim() || !bankName.trim() || !partyName.trim() || !(numericAmount > 0)) return;
    setSaving(true);
    try {
      const matchedParty = partyOptions.find((p) => p.name === partyName.trim());
      const acc = accounts.find((a) => a.id === accountId);
      await onCreateCheque({
        chequeNo: chequeNo.trim(),
        direction,
        bankName: bankName.trim(),
        issueDate,
        chequeDate,
        partyType: direction === 'Received' ? 'customer' : 'supplier',
        partyId: matchedParty?.id ?? '',
        partyName: partyName.trim(),
        amount: numericAmount,
        status: 'Pending',
        accountId: acc?.id ?? '',
        accountName: acc?.name ?? '',
        refNo: refNo.trim(),
        notes: notes.trim(),
      });
      setChequeNo('');
      setBankName('');
      setPartyName('');
      setAmount('');
      setRefNo('');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  const openClearModal = (c: Cheque) => {
    setClearingCheque(c);
    setClearedDate(todayIso());
    setClearAccountId(c.accountId || accounts.find((a) => a.type === 'Bank')?.id || accounts[0]?.id || '');
    setPostBalances(true);
    setClearNotes(c.notes || '');
  };

  const confirmClear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearingCheque) return;
    setUpdatingId(clearingCheque.id);
    try {
      const linkedAccount = accounts.find((a) => a.id === clearAccountId);
      const linkedCustomer =
        clearingCheque.direction === 'Received'
          ? customers.find((c) => c.id === clearingCheque.partyId || c.name === clearingCheque.partyName)
          : undefined;
      const linkedSupplier =
        clearingCheque.direction === 'Issued'
          ? suppliers.find((s) => s.id === clearingCheque.partyId || s.name === clearingCheque.partyName)
          : undefined;

      await onUpdateChequeStatus(clearingCheque, 'Cleared', {
        clearedDate,
        notes: clearNotes,
        linkedAccount,
        linkedCustomer,
        linkedSupplier,
        postBalances,
      });
      setClearingCheque(null);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleQuickStatus = async (c: Cheque, nextStatus: ChequeStatus) => {
    setUpdatingId(c.id);
    try {
      await onUpdateChequeStatus(c, nextStatus);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleExport = () => {
    exportSheetFile(
      'PDC_Cheque_Register',
      [
        'Cheque #',
        'Direction',
        'Party',
        'Bank',
        'Issue Date',
        'Cheque Date',
        'Amount (NRS)',
        'Status',
        'Account',
        'Cleared Date',
        'Ref #',
        'Notes',
      ],
      filtered.map((c) => [
        c.chequeNo,
        c.direction,
        c.partyName,
        c.bankName,
        c.issueDate,
        c.chequeDate,
        Number(c.amount.toFixed(2)),
        c.status,
        c.accountName,
        c.clearedDate,
        c.refNo,
        c.notes,
      ]),
      'xlsx'
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-50 overflow-hidden">
      {/* KPI strip */}
      <div className="shrink-0 p-3 sm:p-4 border-b border-slate-200 bg-white space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{t('पेन्डिङ प्राप्त चेक', 'Pending Received')}</span>
              <ArrowDownLeft className="w-3.5 h-3.5 text-[#107c41]" />
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">
              {formatMoney(summary.pendingReceived, currency)}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{t('पेन्डिङ जारी चेक', 'Pending Issued')}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900">
              {formatMoney(summary.pendingIssued, currency)}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70">
            <div className="flex items-center justify-between text-[11px] text-amber-800">
              <span>{t('≤ ७ दिन बाँकी / म्याद नाघेको', 'Due ≤ 7 Days / Overdue')}</span>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-amber-900">
              {summary.dueSoonOrOverdue} {t('चेक', summary.dueSoonOrOverdue === 1 ? 'cheque' : 'cheques')}
              {summary.bouncedCount > 0 ? ` · ${summary.bouncedCount} ${t('बाउन्स', 'bounced')}` : ''}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-[#cde6d7] bg-[#f4fbf7]">
            <div className="flex items-center justify-between text-[11px] text-[#0d6835]">
              <span>{t('कुल क्लियर रकम', 'Cleared Total')}</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-[#107c41]" />
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-[#0d6835]">
              {formatMoney(summary.clearedTotal, currency)}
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
                placeholder={t('चेक #, बैंक, पार्टी खोज्नुहोस्...', 'Search cheque #, bank, party...')}
                className="pl-8 pr-3 py-1.5 w-full sm:w-52 bg-slate-50 border border-slate-200 rounded-md outline-none focus:bg-white focus:border-[#107c41]"
              />
            </div>

            <div className="inline-flex p-0.5 bg-slate-100 border border-slate-200 rounded-md">
              {(['all', ...CHEQUE_DIRECTIONS] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDirFilter(d)}
                  className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
                    dirFilter === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {d === 'all' ? t('सबै', 'All') : labelDirection(d)}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ChequeStatus)}
              className="px-2 py-1.5 bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
            >
              <option value="all">{t('सबै अवस्था', 'All Statuses')}</option>
              <option value="Pending">{labelStatus('Pending')}</option>
              <option value="Deposited">{labelStatus('Deposited')}</option>
              <option value="Cleared">{labelStatus('Cleared')}</option>
              <option value="Bounced">{labelStatus('Bounced')}</option>
              <option value="Void">{labelStatus('Void')}</option>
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
              {t('चेक दर्ता गर्नुहोस्', 'Record Cheque')}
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
                <th className="px-3 py-2.5 font-semibold">{t('चेक #', 'Cheque #')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('प्रकार', 'Type')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('पार्टी', 'Party')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('बैंक र खाता', 'Bank & Account')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('चेक मिति', 'Cheque Date')}</th>
                <th className="px-3 py-2.5 font-semibold text-right">{t('रकम', 'Amount')}</th>
                <th className="px-3 py-2.5 font-semibold text-center">{t('अवस्था', 'Status')}</th>
                <th className="px-3 py-2.5 font-semibold text-right">{t('कार्य', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-14 text-center">
                    <div className="max-w-sm mx-auto space-y-2">
                      <Building2 className="w-7 h-7 mx-auto text-slate-300" />
                      <p className="text-sm font-semibold text-slate-700">
                        {t('कुनै चेक अभिलेख भेटिएन', 'No cheques found')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t(
                          'पोस्ट-डेटेड चेक (PDC) ट्र्याक गर्न "चेक दर्ता गर्नुहोस्" थिच्नुहोस्।',
                          'Click Record Cheque to track post-dated cheques.'
                        )}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isOpen = c.status === 'Pending' || c.status === 'Deposited';
                  const days = daysUntilDate(c.chequeDate);
                  const isOverdue = isOpen && days < 0;
                  const isDueSoon = isOpen && days >= 0 && days <= 7;
                  const busy = updatingId === c.id;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {c.chequeNo}
                        {c.refNo && (
                          <div className="text-[10px] font-normal text-slate-400">Ref: {c.refNo}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-semibold ${
                            c.direction === 'Received'
                              ? 'bg-[#f4fbf7] border-[#cde6d7] text-[#0d6835]'
                              : 'bg-slate-100 border-slate-200 text-slate-700'
                          }`}
                        >
                          {c.direction === 'Received' ? (
                            <ArrowDownLeft className="w-3 h-3" />
                          ) : (
                            <ArrowUpRight className="w-3 h-3" />
                          )}
                          {labelDirection(c.direction)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{c.partyName}</td>
                      <td className="px-3 py-2.5 text-slate-700">
                        <div>{c.bankName}</div>
                        {c.accountName && (
                          <div className="text-[10.5px] text-slate-400 flex items-center gap-1">
                            <Landmark className="w-3 h-3" />
                            {c.accountName}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-800">{formatDisplayDate(c.chequeDate, dateMode)}</div>
                        {isOverdue && (
                          <span className="text-[10px] font-sans font-semibold text-red-600">
                            {t(`म्याद नाघेको (${Math.abs(days)} दिन)`, `Overdue (${Math.abs(days)}d)`)}
                          </span>
                        )}
                        {isDueSoon && (
                          <span className="text-[10px] font-sans font-semibold text-amber-700">
                            {days === 0 ? t('आज म्याद', 'Due today') : t(`${days} दिनमा म्याद`, `Due in ${days}d`)}
                          </span>
                        )}
                        {c.status === 'Cleared' && c.clearedDate && (
                          <span className="text-[10px] font-sans text-[#0d6835]">
                            {t('क्लियर', 'Cleared')} {c.clearedDate}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {formatMoney(c.amount, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold ${STATUS_BADGE[c.status]}`}
                        >
                          {labelStatus(c.status)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {c.status === 'Pending' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQuickStatus(c, 'Deposited')}
                              className="px-2 py-1 text-[10.5px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded disabled:opacity-50"
                            >
                              {t('जम्मा', 'Deposit')}
                            </button>
                          )}
                          {(c.status === 'Pending' || c.status === 'Deposited') && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openClearModal(c)}
                                className="px-2 py-1 text-[10.5px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded disabled:opacity-50"
                              >
                                {t('क्लियर', 'Clear')}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleQuickStatus(c, 'Bounced')}
                                className="px-2 py-1 text-[10.5px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded disabled:opacity-50"
                              >
                                {t('बाउन्स', 'Bounce')}
                              </button>
                            </>
                          )}
                          {c.status !== 'Cleared' && c.status !== 'Void' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQuickStatus(c, 'Void')}
                              title={t('रद्द चिन्ह लगाउनुहोस्', 'Mark Void')}
                              className="p-1 text-slate-400 hover:text-slate-700 rounded"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDeleteCheque(c)}
                            title={t('चेक अभिलेख मेटाउनुहोस्', 'Delete cheque record')}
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

      {/* Add Cheque Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">{t('PDC चेक दर्ता गर्नुहोस्', 'Record PDC Cheque')}</span>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-1.5 p-0.5 bg-slate-100 rounded-md">
                {CHEQUE_DIRECTIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setDirection(d);
                      setPartyName('');
                    }}
                    className={`py-1.5 rounded font-semibold transition-colors ${
                      direction === d ? 'bg-white text-[#0d6835] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {d === 'Received' ? t('प्राप्त (ग्राहक)', 'Received (Customer)') : t('जारी (आपूर्तिकर्ता)', 'Issued (Supplier)')}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('चेक नं.', 'Cheque No.')}</label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={chequeNo}
                    onChange={(e) => setChequeNo(e.target.value)}
                    placeholder="e.g. 0045821"
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                  />
                </div>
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
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {direction === 'Received' ? t('ग्राहकको नाम', 'Customer Name') : t('आपूर्तिकर्ताको नाम', 'Supplier Name')}
                </label>
                <input
                  list="cheque-party-list"
                  required
                  maxLength={100}
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder={t('पार्टी छान्नुहोस् वा लेख्नुहोस्', 'Select or type party name')}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
                <datalist id="cheque-party-list">
                  {partyOptions.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('बैंकको नाम', 'Issuing Bank Name')}</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. Nabil Bank"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('लक्षित खाता', 'Target Account')}</label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white outline-none focus:border-[#107c41]"
                  >
                    <option value="">{t('कुनै पनि होइन', 'None / Unassigned')}</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('जारी मिति', 'Issue Date')}</label>
                  <DualDatePicker value={issueDate} onChange={setIssueDate} compact />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('चेक / भुक्तानी मिति', 'Cheque / Due Date')}</label>
                  <DualDatePicker value={chequeDate} onChange={setChequeDate} compact />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('बिल / PO सन्दर्भ (ऐच्छिक)', 'Bill / PO Ref (Optional)')}</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={refNo}
                    onChange={(e) => setRefNo(e.target.value)}
                    placeholder="e.g. INV-1024"
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
                  <input
                    type="text"
                    maxLength={240}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t('ऐच्छिक नोट', 'Optional memo')}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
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
                  {saving ? t('बचत हुँदै...', 'Saving...') : t('चेक बचत गर्नुहोस्', 'Save Cheque')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clear Cheque Modal */}
      {clearingCheque && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                {t('चेक क्लियर', 'Clear Cheque')} · {clearingCheque.chequeNo}
              </span>
              <button type="button" onClick={() => setClearingCheque(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={confirmClear} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 bg-[#f4fbf7] border border-[#cde6d7] rounded flex justify-between items-center font-mono tabular-nums">
                <span className="font-sans text-[#0d6835] font-medium">{clearingCheque.partyName}</span>
                <span className="font-bold text-[#0d6835]">{formatMoney(clearingCheque.amount, currency)}</span>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('क्लियर भएको मिति', 'Cleared Date')}</label>
                <DualDatePicker value={clearedDate} onChange={setClearedDate} compact />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('बैंक / नगद खाता', 'Bank / Cash Account')}</label>
                <select
                  value={clearAccountId}
                  onChange={(e) => setClearAccountId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white outline-none focus:border-[#107c41]"
                >
                  <option value="">{t('कुनै पनि होइन (अवस्था मात्र)', 'None (Status only)')}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-start gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={postBalances}
                  onChange={(e) => setPostBalances(e.target.checked)}
                  className="mt-0.5 accent-[#107c41]"
                />
                <span>
                  {t('खाता र पार्टी बाँकी स्वतः अद्यावधिक गर्नुहोस्', 'Auto-update account & party balance')} (
                  {clearingCheque.direction === 'Received'
                    ? t('+बैंक, −ग्राहक बाँकी', '+Bank, −Customer Due')
                    : t('−बैंक, −आपूर्तिकर्ता बाँकी', '−Bank, −Supplier Payable')}
                  )
                </span>
              </label>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('कैफियत', 'Notes')}</label>
                <input
                  type="text"
                  maxLength={240}
                  value={clearNotes}
                  onChange={(e) => setClearNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                />
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClearingCheque(null)}
                  className="px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                >
                  {t('रद्द', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={updatingId === clearingCheque.id}
                  className="px-4 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {t('क्लियर पुष्टि गर्नुहोस्', 'Confirm Cleared')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
