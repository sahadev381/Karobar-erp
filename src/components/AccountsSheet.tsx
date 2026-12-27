import { useMemo, useRef, useState } from 'react';
import {
  Plus,
  ArrowLeftRight,
  Trash2,
  Wallet,
  Landmark,
  Smartphone,
  X,
  BookText,
  Download,
  Upload,
  CheckCircle2,
  Circle,
  Printer,
} from 'lucide-react';
import {
  ACCOUNT_TYPES,
  Account,
  AccountType,
  Cheque,
  CurrencyCode,
  CustomerDeposit,
  DateDisplayMode,
  Expense,
  Payment,
  PurchaseReturn,
  Sale,
  SalesReturn,
  formatMoney,
} from '../types/erp';
import { AccountInput } from '../lib/erpService';
import { formatDisplayDate } from '../lib/nepaliDate';
import { exportSheetFile } from '../lib/excelIO';
import { useLanguage } from '../context/LanguageContext';

interface AccountsSheetProps {
  currency: CurrencyCode;
  dateMode?: DateDisplayMode;
  accounts: Account[];
  payments?: Payment[];
  sales?: Sale[];
  expenses?: Expense[];
  cheques?: Cheque[];
  deposits?: CustomerDeposit[];
  salesReturns?: SalesReturn[];
  purchaseReturns?: PurchaseReturn[];
  onCreateAccount: (input: AccountInput) => Promise<void>;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onTransfer: (from: Account, to: Account, amount: number) => Promise<void>;
}

const QUICK_PRESETS: { name: string; type: AccountType; notes: string }[] = [
  { name: 'Cash in Hand', type: 'Cash', notes: 'Main shop counter cash drawer' },
  { name: 'eSewa Merchant', type: 'Digital Wallet', notes: 'QR / mobile wallet payments' },
  { name: 'Khalti Wallet', type: 'Digital Wallet', notes: 'Khalti merchant collections' },
  { name: 'Fonepay / Bank', type: 'Bank', notes: 'Primary business bank account' },
];

interface PassbookLine {
  id: string;
  date: string;
  source: string;
  refNo: string;
  description: string;
  moneyIn: number;
  moneyOut: number;
  balanceAfter: number;
}

interface StatementRow {
  id: string;
  date: string;
  description: string;
  amount: number; // positive = credit/in, negative = debit/out
  matchedLineId: string | null;
}

function methodMatchesAccountType(method: string, accType: AccountType): boolean {
  if (accType === 'Cash') return method === 'Cash';
  if (accType === 'Digital Wallet') return method === 'Digital Wallet';
  if (accType === 'Bank') return method === 'Bank Transfer' || method === 'Card';
  return false;
}

function buildPassbookLines(
  acc: Account,
  allAccounts: Account[],
  payments: Payment[],
  sales: Sale[],
  expenses: Expense[],
  cheques: Cheque[],
  deposits: CustomerDeposit[],
  salesReturns: SalesReturn[],
  purchaseReturns: PurchaseReturn[]
): { openingBalance: number; lines: PassbookLine[] } {
  const isSoleOfType = allAccounts.filter((a) => a.type === acc.type).length === 1;
  const raw: Omit<PassbookLine, 'balanceAfter'>[] = [];
  const nameLower = acc.name.trim().toLowerCase();

  for (const p of payments) {
    const matchName = p.accountName.trim().toLowerCase() === nameLower;
    const matchFallback = !p.accountName.trim() && isSoleOfType && methodMatchesAccountType(p.paymentMethod, acc.type);
    if (!matchName && !matchFallback) continue;
    raw.push({
      id: `pay_${p.id}`,
      date: p.date,
      source: p.type === 'in' ? 'Payment In' : 'Payment Out',
      refNo: p.refNo,
      description: `${p.partyName}${p.notes ? ` · ${p.notes}` : ''}`,
      moneyIn: p.type === 'in' ? p.amount : 0,
      moneyOut: p.type === 'out' ? p.amount : 0,
    });
  }

  for (const ch of cheques) {
    if (ch.status !== 'Cleared') continue;
    const matches = ch.accountId === acc.id || ch.accountName.trim().toLowerCase() === nameLower;
    if (!matches) continue;
    raw.push({
      id: `chq_${ch.id}`,
      date: ch.clearedDate || ch.chequeDate,
      source: ch.direction === 'Received' ? 'Cheque In' : 'Cheque Out',
      refNo: ch.chequeNo,
      description: `${ch.partyName} · ${ch.bankName}`,
      moneyIn: ch.direction === 'Received' ? ch.amount : 0,
      moneyOut: ch.direction === 'Issued' ? ch.amount : 0,
    });
  }

  for (const dep of deposits) {
    const matches = dep.accountId === acc.id || dep.accountName.trim().toLowerCase() === nameLower;
    if (!matches) continue;
    raw.push({
      id: `dep_${dep.id}`,
      date: dep.date,
      source: `${dep.kind} Deposit`,
      refNo: dep.refNo,
      description: dep.customerName,
      moneyIn: dep.amount,
      moneyOut: 0,
    });
    if (dep.status === 'Refunded') {
      const refundedAmt = Math.max(0, dep.amount - dep.appliedAmount);
      if (refundedAmt > 0) {
        raw.push({
          id: `depr_${dep.id}`,
          date: dep.date,
          source: 'Deposit Refund',
          refNo: dep.refNo,
          description: `${dep.customerName} (refunded)`,
          moneyIn: 0,
          moneyOut: refundedAmt,
        });
      }
    }
  }

  for (const sr of salesReturns) {
    if (sr.refundMethod === 'Adjust Udhaaro') continue;
    if (sr.accountName.trim().toLowerCase() !== nameLower && !(isSoleOfType && !sr.accountName.trim() && methodMatchesAccountType(sr.refundMethod, acc.type))) {
      continue;
    }
    raw.push({
      id: `sr_${sr.id}`,
      date: sr.date,
      source: 'Sales Return',
      refNo: sr.creditNoteNo,
      description: sr.customerName,
      moneyIn: 0,
      moneyOut: sr.totalRefund,
    });
  }

  for (const pr of purchaseReturns) {
    if (pr.refundMethod === 'Adjust Payable') continue;
    if (pr.accountName.trim().toLowerCase() !== nameLower && !(isSoleOfType && !pr.accountName.trim() && methodMatchesAccountType(pr.refundMethod, acc.type))) {
      continue;
    }
    raw.push({
      id: `pr_${pr.id}`,
      date: pr.date,
      source: 'Purchase Return',
      refNo: pr.debitNoteNo,
      description: pr.supplierName,
      moneyIn: pr.totalRefund,
      moneyOut: 0,
    });
  }

  if (isSoleOfType) {
    const invMap = new Map<string, { date: string; customer: string; total: number }>();
    for (const s of sales) {
      if (s.status === 'Voided' || s.status === 'Pending' || s.paymentMethod === 'Credit') continue;
      if (!methodMatchesAccountType(s.paymentMethod, acc.type)) continue;
      const cur = invMap.get(s.invoiceNo) ?? { date: s.date, customer: s.customerName, total: 0 };
      cur.total += s.totalAmount;
      invMap.set(s.invoiceNo, cur);
    }
    for (const [invNo, info] of invMap.entries()) {
      raw.push({
        id: `inv_${invNo}`,
        date: info.date,
        source: 'POS / Sale',
        refNo: invNo,
        description: info.customer,
        moneyIn: Number(info.total.toFixed(2)),
        moneyOut: 0,
      });
    }

    for (const ex of expenses) {
      if (!methodMatchesAccountType(ex.paymentMethod, acc.type)) continue;
      raw.push({
        id: `exp_${ex.id}`,
        date: ex.date,
        source: 'Expense',
        refNo: ex.refNo,
        description: `${ex.category} · ${ex.description}`,
        moneyIn: 0,
        moneyOut: ex.amount,
      });
    }
  }

  raw.sort((a, b) => a.date.localeCompare(b.date) || a.refNo.localeCompare(b.refNo));
  const netDelta = raw.reduce((a, r) => a + r.moneyIn - r.moneyOut, 0);
  const openingBalance = Number((acc.balance - netDelta).toFixed(2));
  let running = openingBalance;
  const lines: PassbookLine[] = raw.map((r) => {
    running = Number((running + r.moneyIn - r.moneyOut).toFixed(2));
    return { ...r, balanceAfter: running };
  });
  return { openingBalance, lines };
}

function parseStatementCsv(text: string): { rows: StatementRow[]; closingBalance?: number } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { rows: [] };

  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const first = splitLine(lines[0]).map((h) => h.toLowerCase());
  const hasHeader =
    first.some((h) => h.includes('date')) ||
    first.some((h) => h.includes('desc') || h.includes('particular') || h.includes('debit') || h.includes('amount'));

  let dateIdx = 0;
  let descIdx = 1;
  let debitIdx = -1;
  let creditIdx = -1;
  let amountIdx = -1;
  let balanceIdx = -1;

  if (hasHeader) {
    first.forEach((h, i) => {
      if (h.includes('date')) dateIdx = i;
      else if (h.includes('desc') || h.includes('particular') || h.includes('narrat') || h.includes('remark')) descIdx = i;
      else if (h.includes('debit') || h.includes('withdraw') || h.includes('dr')) debitIdx = i;
      else if (h.includes('credit') || h.includes('deposit') || h.includes('cr')) creditIdx = i;
      else if (h.includes('amount')) amountIdx = i;
      else if (h.includes('balance')) balanceIdx = i;
    });
  } else {
    amountIdx = 2;
  }

  const num = (v?: string) => {
    if (!v) return 0;
    const cleaned = v.replace(/[^0-9.\-]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  };

  const rows: StatementRow[] = [];
  let closingBalance: number | undefined;
  const start = hasHeader ? 1 : 0;
  for (let i = start; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length < 2) continue;
    const date = (cols[dateIdx] ?? '').replace(/\//g, '-').slice(0, 10);
    const description = cols[descIdx] ?? 'Statement line';
    let amount = 0;
    if (debitIdx >= 0 || creditIdx >= 0) {
      const dr = debitIdx >= 0 ? Math.abs(num(cols[debitIdx])) : 0;
      const cr = creditIdx >= 0 ? Math.abs(num(cols[creditIdx])) : 0;
      amount = Number((cr - dr).toFixed(2));
    } else if (amountIdx >= 0) {
      amount = Number(num(cols[amountIdx]).toFixed(2));
    }
    if (balanceIdx >= 0 && cols[balanceIdx]) {
      const b = num(cols[balanceIdx]);
      if (cols[balanceIdx].replace(/[^0-9.\-]/g, '') !== '') closingBalance = b;
    }
    if (Math.abs(amount) < 0.001) continue;
    rows.push({
      id: `stmt_${i}_${Math.random().toString(36).slice(2, 6)}`,
      date,
      description,
      amount,
      matchedLineId: null,
    });
  }
  return { rows, closingBalance };
}

function daysBetween(a: string, b: string): number {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 999;
  return Math.abs(Math.round((ta - tb) / 86400000));
}

export function AccountsSheet({
  currency,
  dateMode = 'ad_bs',
  accounts,
  payments = [],
  sales = [],
  expenses = [],
  cheques = [],
  deposits = [],
  salesReturns = [],
  purchaseReturns = [],
  onCreateAccount,
  onDeleteAccount,
  onTransfer,
}: AccountsSheetProps) {
  const { t } = useLanguage();
  const [showAdd, setShowAdd] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [passbookAccount, setPassbookAccount] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('Cash');
  const [accountNo, setAccountNo] = useState('');
  const [balance, setBalance] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [fromId, setFromId] = useState(accounts[0]?.id ?? '');
  const [toId, setToId] = useState(accounts[1]?.id ?? '');
  const [transferAmt, setTransferAmt] = useState('');

  const totalCash = accounts.filter((a) => a.type === 'Cash').reduce((s, a) => s + a.balance, 0);
  const totalBank = accounts.filter((a) => a.type === 'Bank').reduce((s, a) => s + a.balance, 0);
  const totalWallet = accounts.filter((a) => a.type === 'Digital Wallet').reduce((s, a) => s + a.balance, 0);
  const grandTotal = totalCash + totalBank + totalWallet;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onCreateAccount({ name, type, accountNo, balance: Number(balance) || 0, notes });
      setName('');
      setAccountNo('');
      setBalance('0');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const from = accounts.find((a) => a.id === fromId);
    const to = accounts.find((a) => a.id === toId);
    const amt = Number(transferAmt);
    if (!from || !to || from.id === to.id || !Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    try {
      await onTransfer(from, to, amt);
      setTransferAmt('');
      setShowTransfer(false);
    } finally {
      setSaving(false);
    }
  };

  const iconFor = (tType: AccountType) => {
    if (tType === 'Bank') return Landmark;
    if (tType === 'Digital Wallet') return Smartphone;
    return Wallet;
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {t('नगद, बैंक र वालेट खाता', 'Cash, Bank & Wallet Accounts')}
          </h2>
          <p className="text-xs text-slate-500">
            {t(
              'नगद, eSewa, Khalti र बैंक खाताहरूको पासबुक स्टेटमेन्ट र CSV मिलान गर्नुहोस्।',
              'Track balances, inspect per-account passbook statements, and reconcile bank CSV statements.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {accounts.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setFromId(accounts[0]?.id ?? '');
                setToId(accounts[1]?.id ?? '');
                setShowTransfer(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {t('रकम ट्रान्सफर', 'Transfer Funds')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('खाता थप्नुहोस्', 'Add Account')}
          </button>
        </div>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">{t('जम्मा तरल रकम', 'Total Liquidity')}</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900">
            {formatMoney(grandTotal, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">{t('नगद (Cash in Hand)', 'Cash in Hand')}</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-[#107c41]">
            {formatMoney(totalCash, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">{t('बैंक खाता', 'Bank Accounts')}</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900">
            {formatMoney(totalBank, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">{t('डिजिटल वालेट', 'Digital Wallets')}</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900">
            {formatMoney(totalWallet, currency)}
          </div>
        </div>
      </div>

      {/* Accounts list */}
      {accounts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="text-center max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-slate-900">Set up your shop money accounts</h3>
            <p className="text-xs text-slate-500 mt-1">
              Click any preset below to start tracking Cash in Hand, eSewa, Khalti, or Bank balances.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-w-3xl mx-auto">
            {QUICK_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() =>
                  onCreateAccount({
                    name: preset.name,
                    type: preset.type,
                    accountNo: '',
                    balance: 0,
                    notes: preset.notes,
                  })
                }
                className="p-3 text-left border border-slate-200 hover:border-[#107c41] hover:bg-[#f6fbf8] rounded-md transition-colors"
              >
                <div className="text-xs font-semibold text-slate-900">+ {preset.name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{preset.type}</div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {accounts.map((acc) => {
            const Icon = iconFor(acc.type);
            return (
              <div key={acc.id} className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-md bg-[#e8f4ed] text-[#107c41] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{acc.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {acc.type}
                        {acc.accountNo ? ` · ${acc.accountNo}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteAccount(acc.id)}
                    className="p-1 text-slate-400 hover:text-red-600 rounded"
                    aria-label="Delete account"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500 truncate">{acc.notes || 'Active account'}</span>
                  <span className="font-mono tabular-nums text-base font-bold text-slate-900 shrink-0">
                    {formatMoney(acc.balance, currency)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPassbookAccount(acc)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0d6835] bg-[#f4faf6] hover:bg-[#e6f4ec] border border-[#cde6d7] rounded-md transition-colors"
                >
                  <BookText className="w-3.5 h-3.5" />
                  {t('पासबुक / CSV मिलान', 'Passbook & Reconcile')}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Passbook & Bank Reconciliation Modal */}
      {passbookAccount && (
        <AccountPassbookModal
          account={passbookAccount}
          allAccounts={accounts}
          currency={currency}
          dateMode={dateMode}
          payments={payments}
          sales={sales}
          expenses={expenses}
          cheques={cheques}
          deposits={deposits}
          salesReturns={salesReturns}
          purchaseReturns={purchaseReturns}
          onClose={() => setPassbookAccount(null)}
        />
      )}

      {/* Add Account Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Add Money Account</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleAdd} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Account Name</label>
                <input type="text" required placeholder="e.g. NIC Asia Bank / eSewa" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Type</label>
                  <select value={type} onChange={(e) => setType(e.target.value as AccountType)} className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white">
                    {ACCOUNT_TYPES.map((tOpt) => <option key={tOpt} value={tOpt}>{tOpt}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Opening Balance</label>
                  <input type="number" step="any" value={balance} onChange={(e) => setBalance(e.target.value)} className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Account / Phone # (Optional)</label>
                <input type="text" maxLength={60} value={accountNo} onChange={(e) => setAccountNo(e.target.value)} className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input type="text" maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md" />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-60">Save Account</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {showTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Transfer Between Accounts</h3>
              <button type="button" onClick={() => setShowTransfer(false)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleTransfer} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">From Account</label>
                <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white">
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.balance, currency)})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">To Account</label>
                <select value={toId} onChange={(e) => setToId(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white">
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatMoney(a.balance, currency)})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount (NRS)</label>
                <input type="number" step="any" min="0.01" required value={transferAmt} onChange={(e) => setTransferAmt(e.target.value)} className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md" />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowTransfer(false)} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">Cancel</button>
                <button type="submit" disabled={saving || fromId === toId} className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-50">Transfer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface AccountPassbookModalProps {
  account: Account;
  allAccounts: Account[];
  currency: CurrencyCode;
  dateMode: DateDisplayMode;
  payments: Payment[];
  sales: Sale[];
  expenses: Expense[];
  cheques: Cheque[];
  deposits: CustomerDeposit[];
  salesReturns: SalesReturn[];
  purchaseReturns: PurchaseReturn[];
  onClose: () => void;
}

function AccountPassbookModal({
  account,
  allAccounts,
  currency,
  dateMode,
  payments,
  sales,
  expenses,
  cheques,
  deposits,
  salesReturns,
  purchaseReturns,
  onClose,
}: AccountPassbookModalProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'passbook' | 'reconcile'>('passbook');
  const [csvText, setCsvText] = useState('');
  const [statementBalanceInput, setStatementBalanceInput] = useState('');
  const [stmtRows, setStmtRows] = useState<StatementRow[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const { openingBalance, lines } = useMemo(
    () =>
      buildPassbookLines(
        account,
        allAccounts,
        payments,
        sales,
        expenses,
        cheques,
        deposits,
        salesReturns,
        purchaseReturns
      ),
    [account, allAccounts, payments, sales, expenses, cheques, deposits, salesReturns, purchaseReturns]
  );

  const totalIn = useMemo(() => lines.reduce((a, l) => a + l.moneyIn, 0), [lines]);
  const totalOut = useMemo(() => lines.reduce((a, l) => a + l.moneyOut, 0), [lines]);

  const runAutoMatch = (parsed: StatementRow[]) => {
    const usedLineIds = new Set<string>();
    return parsed.map((row) => {
      const candidate = lines.find((l) => {
        if (usedLineIds.has(l.id)) return false;
        const lineNet = Number((l.moneyIn - l.moneyOut).toFixed(2));
        return Math.abs(lineNet - row.amount) <= 0.01 && daysBetween(l.date, row.date) <= 5;
      });
      if (candidate) {
        usedLineIds.add(candidate.id);
        return { ...row, matchedLineId: candidate.id };
      }
      return { ...row, matchedLineId: null };
    });
  };

  const handleLoadCsv = (text: string) => {
    setCsvText(text);
    const { rows, closingBalance } = parseStatementCsv(text);
    setStmtRows(runAutoMatch(rows));
    if (closingBalance !== undefined && !statementBalanceInput) {
      setStatementBalanceInput(String(closingBalance));
    }
  };

  const handleExportPassbook = () => {
    exportSheetFile(
      `Passbook_${account.name.replace(/[^a-zA-Z0-9]+/g, '_')}`,
      ['Date', 'Source', 'Ref #', 'Description', 'Money In', 'Money Out', 'Running Balance'],
      [
        ['—', 'Opening / Prior Balance', '', '', 0, 0, openingBalance],
        ...lines.map((l) => [l.date, l.source, l.refNo, l.description, l.moneyIn, l.moneyOut, l.balanceAfter]),
      ],
      'csv'
    );
  };

  const matchedCount = stmtRows.filter((r) => r.matchedLineId !== null).length;
  const unmatchedCount = stmtRows.length - matchedCount;
  const statementBal = statementBalanceInput.trim() !== '' ? Number(statementBalanceInput) : undefined;
  const diff = statementBal !== undefined && Number.isFinite(statementBal) ? statementBal - account.balance : undefined;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
      <div className="w-full max-w-5xl bg-white rounded-lg border border-slate-200 shadow-xl flex flex-col max-h-[90vh] print:max-h-none print:shadow-none print:border-0">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {account.name} — {t('पासबुक र बैंक मिलान', 'Passbook & Reconciliation')}
            </h3>
            <p className="text-[11px] text-slate-500">
              {account.type}
              {account.accountNo ? ` · ${account.accountNo}` : ''} · {t('बुक ब्यालेन्स', 'Book Balance')}:{' '}
              <span className="font-mono font-semibold text-slate-800">{formatMoney(account.balance, currency)}</span>
            </p>
          </div>
          <div className="no-print flex items-center gap-2">
            <div className="inline-flex bg-slate-200/70 p-0.5 rounded-md text-xs">
              <button
                type="button"
                onClick={() => setTab('passbook')}
                className={`px-2.5 py-1 rounded font-semibold ${tab === 'passbook' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                {t('पासबुक स्टेटमेन्ट', 'Passbook')} ({lines.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('reconcile')}
                className={`px-2.5 py-1 rounded font-semibold ${tab === 'reconcile' ? 'bg-white text-[#0d6835] shadow-sm' : 'text-slate-600'}`}
              >
                {t('CSV बैंक मिलान', 'CSV Reconciliation')}
              </button>
            </div>
            <button
              type="button"
              onClick={handleExportPassbook}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="p-1.5 text-slate-600 hover:bg-slate-200 rounded"
              title="Print"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button type="button" onClick={onClose} className="p-1.5 text-slate-500 hover:bg-slate-200 rounded">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'passbook' ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-md border border-slate-200 bg-slate-50">
                  <div className="text-slate-500">{t('सुरुआती / अघिल्लो ब्यालेन्स', 'Opening / Prior')}</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums text-slate-900">
                    {formatMoney(openingBalance, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-slate-200 bg-emerald-50/40">
                  <div className="text-emerald-700">{t('जम्मा आम्दानी (In)', 'Total Money In')}</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums text-emerald-800">
                    {formatMoney(totalIn, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-slate-200 bg-rose-50/40">
                  <div className="text-rose-700">{t('जम्मा खर्च / बाहिर (Out)', 'Total Money Out')}</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums text-rose-800">
                    {formatMoney(totalOut, currency)}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-slate-200 bg-white">
                  <div className="text-slate-500">{t('अन्तिम ब्यालेन्स', 'Closing Balance')}</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums text-slate-900">
                    {formatMoney(account.balance, currency)}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-md overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[700px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold">{t('मिति', 'Date')}</th>
                      <th className="px-3 py-2 text-left font-semibold">{t('स्रोत', 'Source')}</th>
                      <th className="px-3 py-2 text-left font-semibold">{t('सन्दर्भ #', 'Ref #')}</th>
                      <th className="px-3 py-2 text-left font-semibold">{t('विवरण', 'Description')}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t('भित्र (Cr)', 'In (Cr)')}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t('बाहिर (Dr)', 'Out (Dr)')}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t('बाँकी रकम', 'Balance')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr className="bg-slate-50/70 italic text-slate-600">
                      <td className="px-3 py-2">—</td>
                      <td className="px-3 py-2 font-medium" colSpan={3}>
                        {t('सुरुआती / अघिल्लो ब्यालेन्स', 'Opening / Prior Balance')}
                      </td>
                      <td className="px-3 py-2 text-right">—</td>
                      <td className="px-3 py-2 text-right">—</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-800">
                        {formatMoney(openingBalance, currency)}
                      </td>
                    </tr>
                    {lines.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                          {t('यस खातामा अहिलेसम्म कुनै लेनदेन भेटिएन।', 'No recorded ledger movements linked to this account yet.')}
                        </td>
                      </tr>
                    ) : (
                      lines.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                            {formatDisplayDate(l.date, dateMode)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-700">{l.source}</td>
                          <td className="px-3 py-2 font-mono text-slate-600">{l.refNo}</td>
                          <td className="px-3 py-2 text-slate-800 max-w-[240px] truncate">{l.description}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">
                            {l.moneyIn > 0 ? formatMoney(l.moneyIn, currency) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">
                            {l.moneyOut > 0 ? formatMoney(l.moneyOut, currency) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatMoney(l.balanceAfter, currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="space-y-4 text-xs">
              {/* Upload / Paste bank CSV */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className="lg:col-span-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-800">
                      {t('बैंक स्टेटमेन्ट CSV अपलोड वा पेस्ट गर्नुहोस्', 'Upload or Paste Bank Statement CSV')}
                    </label>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => handleLoadCsv(String(reader.result ?? ''));
                        reader.readAsText(file);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded"
                    >
                      <Upload className="w-3 h-3" /> {t('CSV छान्नुहोस्', 'Choose CSV File')}
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={csvText}
                    onChange={(e) => handleLoadCsv(e.target.value)}
                    placeholder={`Date,Description,Debit,Credit,Balance\n2026-12-20,Fonepay Settlement,,15000,85000\n2026-12-22,Supplier Payment,5000,,80000`}
                    className="w-full p-2.5 font-mono text-[11px] border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t('स्टेटमेन्ट अन्तिम ब्यालेन्स', 'Statement Closing Balance')}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={statementBalanceInput}
                      onChange={(e) => setStatementBalanceInput(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded font-mono"
                    />
                  </div>
                  <div className="space-y-1 pt-1 border-t border-slate-200 font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="font-sans text-slate-600">Book Balance</span>
                      <span className="font-semibold">{formatMoney(account.balance, currency)}</span>
                    </div>
                    {diff !== undefined && (
                      <div className="flex justify-between">
                        <span className="font-sans text-slate-600">Difference</span>
                        <span className={`font-bold ${Math.abs(diff) < 0.01 ? 'text-[#107c41]' : 'text-amber-700'}`}>
                          {formatMoney(diff, currency)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-[11px] pt-1">
                      <span className="font-sans text-emerald-700">Matched: {matchedCount}</span>
                      <span className="font-sans text-amber-700">Unmatched: {unmatchedCount}</span>
                    </div>
                  </div>
                </div>
              </div>

              {stmtRows.length > 0 && (
                <div className="border border-slate-200 rounded-md overflow-x-auto">
                  <table className="w-full text-xs border-collapse min-w-[660px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 text-center font-semibold w-12">Match</th>
                        <th className="px-3 py-2 text-left font-semibold">Date</th>
                        <th className="px-3 py-2 text-left font-semibold">Statement Description</th>
                        <th className="px-3 py-2 text-right font-semibold">Amount</th>
                        <th className="px-3 py-2 text-left font-semibold">Matched Book Entry</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stmtRows.map((row) => {
                        const matched = row.matchedLineId
                          ? lines.find((l) => l.id === row.matchedLineId)
                          : null;
                        return (
                          <tr
                            key={row.id}
                            className={row.matchedLineId ? 'bg-emerald-50/30 hover:bg-emerald-50/60' : 'hover:bg-slate-50'}
                          >
                            <td className="px-3 py-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setStmtRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? { ...r, matchedLineId: r.matchedLineId ? null : 'MANUAL' }
                                        : r
                                    )
                                  )
                                }
                                title="Toggle matched"
                                className="inline-flex items-center justify-center"
                              >
                                {row.matchedLineId ? (
                                  <CheckCircle2 className="w-4 h-4 text-[#107c41]" />
                                ) : (
                                  <Circle className="w-4 h-4 text-slate-300" />
                                )}
                              </button>
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{row.date}</td>
                            <td className="px-3 py-2 text-slate-800">{row.description}</td>
                            <td
                              className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${
                                row.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {formatMoney(row.amount, currency)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {matched
                                ? `${matched.refNo} · ${matched.source} (${matched.date})`
                                : row.matchedLineId === 'MANUAL'
                                ? 'Manually marked matched'
                                : 'Unmatched — check bank charge or missing entry'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
