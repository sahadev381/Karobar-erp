import { useState } from 'react';
import { Plus, ArrowLeftRight, Trash2, Wallet, Landmark, Smartphone, X } from 'lucide-react';
import { ACCOUNT_TYPES, Account, AccountType, CurrencyCode, formatMoney } from '../types/erp';
import { AccountInput } from '../lib/erpService';

interface AccountsSheetProps {
  currency: CurrencyCode;
  accounts: Account[];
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

export function AccountsSheet({
  currency,
  accounts,
  onCreateAccount,
  onDeleteAccount,
  onTransfer,
}: AccountsSheetProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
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

  const iconFor = (t: AccountType) => {
    if (t === 'Bank') return Landmark;
    if (t === 'Digital Wallet') return Smartphone;
    return Wallet;
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Cash, Bank &amp; Wallet Accounts</h2>
          <p className="text-xs text-slate-500">Track Cash in Hand, eSewa, Khalti, Fonepay, and bank balances separately.</p>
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
              Transfer Funds
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Account
          </button>
        </div>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Liquidity</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900">
            {formatMoney(grandTotal, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Cash in Hand</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-[#107c41]">
            {formatMoney(totalCash, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Bank Accounts</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900">
            {formatMoney(totalBank, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Digital Wallets</div>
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
              </div>
            );
          })}
        </div>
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
                    {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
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
