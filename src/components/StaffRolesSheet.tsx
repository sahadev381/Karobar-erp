import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  HandCoins,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Account,
  CurrencyCode,
  EXPENSE_PAYMENT_METHODS,
  ExpensePaymentMethod,
  PAYROLL_PAYMENT_METHODS,
  PayrollItem,
  PayrollPaymentMethod,
  PayrollRun,
  PayrollStatus,
  ROLE_ALLOWED_SHEETS,
  STAFF_ROLES,
  StaffAdvance,
  StaffMember,
  StaffRole,
  formatMoney,
  todayIso,
} from '../types/erp';
import { PayrollRunInput, StaffAdvanceInput, StaffInput } from '../lib/erpService';
import { formatBsShort } from '../lib/nepaliDate';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface StaffRolesSheetProps {
  currency?: CurrencyCode;
  accounts?: Account[];
  staff: StaffMember[];
  staffAdvances?: StaffAdvance[];
  payrollRuns?: PayrollRun[];
  activeRole: StaffRole;
  onChangeActiveRole: (role: StaffRole) => void;
  onCreateStaff: (input: StaffInput) => Promise<void>;
  onUpdateStaff: (id: string, patch: Partial<StaffInput>) => Promise<void>;
  onDeleteStaff: (id: string) => Promise<void>;
  onCreateAdvance?: (input: StaffAdvanceInput) => Promise<void>;
  onToggleAdvanceStatus?: (adv: StaffAdvance) => Promise<void>;
  onDeleteAdvance?: (id: string) => Promise<void>;
  onCreatePayrollRun?: (input: PayrollRunInput, advanceIdsToRecover: string[]) => Promise<void>;
  onMarkPayrollPaid?: (run: PayrollRun) => Promise<void>;
  onDeletePayrollRun?: (id: string) => Promise<void>;
}

const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  Owner: 'Full access to all sheets, profit reports, settings, formulas, and staff controls.',
  Manager: 'Manages sales, stock, purchases, expenses, accounts, and reports without staff settings.',
  Cashier: 'Billing counter view: Quick POS, Sales, Estimates, Customers, Payments, and Daybook.',
  'Stock Keeper': 'Inventory control view: Summary, Inventory, Purchases, and Suppliers.',
};

function defaultBsPeriod(dateAd: string): string {
  const parts = formatBsShort(dateAd).replace(' BS', '').trim().split(' ');
  return parts.length >= 3 ? `${parts[1]} ${parts[2]}` : dateAd.slice(0, 7);
}

export function StaffRolesSheet({
  currency = 'NPR',
  accounts = [],
  staff,
  staffAdvances = [],
  payrollRuns = [],
  activeRole,
  onChangeActiveRole,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
  onCreateAdvance,
  onToggleAdvanceStatus,
  onDeleteAdvance,
  onCreatePayrollRun,
  onMarkPayrollPaid,
  onDeletePayrollRun,
}: StaffRolesSheetProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'roles' | 'advances' | 'payroll'>('roles');
  const [showAdd, setShowAdd] = useState(false);
  const [showAddAdvance, setShowAddAdvance] = useState(false);
  const [showNewPayroll, setShowNewPayroll] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('Cashier');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const totalMonthlyCommitment = useMemo(
    () => staff.filter((m) => m.active).reduce((a, m) => a + (m.monthlySalary ?? 0), 0),
    [staff]
  );
  const pendingAdvancesTotal = useMemo(
    () => staffAdvances.filter((a) => a.status === 'Pending').reduce((s, a) => s + a.amount, 0),
    [staffAdvances]
  );
  const totalPayrollPaid = useMemo(
    () => payrollRuns.filter((r) => r.status === 'Paid').reduce((s, r) => s + r.totalNet, 0),
    [payrollRuns]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const sal = Number(monthlySalary);
      await onCreateStaff({
        name,
        phone,
        email,
        role,
        active: true,
        monthlySalary: Number.isFinite(sal) && sal > 0 ? sal : 0,
        notes,
      });
      setName('');
      setPhone('');
      setEmail('');
      setRole('Cashier');
      setMonthlySalary('');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {t('कर्मचारी, तलब र भूमिका', 'Staff, Payroll & Role Access')}
          </h2>
          <p className="text-xs text-slate-500">
            {t(
              'भूमिका व्यवस्थापन, पेश्की (Advance) र मासिक तलब (Payroll) रेकर्ड राख्नुहोस्।',
              'Manage shop team roles, salary advances, and monthly payroll runs.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'roles' && (
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Staff Member
            </button>
          )}
          {tab === 'advances' && onCreateAdvance && (
            <button
              type="button"
              onClick={() => setShowAddAdvance(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Advance
            </button>
          )}
          {tab === 'payroll' && onCreatePayrollRun && (
            <button
              type="button"
              onClick={() => setShowNewPayroll(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              Run Monthly Payroll
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] text-slate-500 font-medium">Monthly Salary Budget (Active)</div>
          <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
            {formatMoney(totalMonthlyCommitment, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] text-slate-500 font-medium">Pending Staff Advances</div>
          <div
            className={`text-base font-bold font-mono mt-0.5 ${
              pendingAdvancesTotal > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatMoney(pendingAdvancesTotal, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] text-slate-500 font-medium">Total Payroll Paid</div>
          <div className="text-base font-bold font-mono text-[#107c41] mt-0.5">
            {formatMoney(totalPayrollPaid, currency)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-xs">
        <button
          type="button"
          onClick={() => setTab('roles')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
            tab === 'roles' ? 'bg-[#107c41] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Directory &amp; Roles ({staff.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('advances')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
            tab === 'advances' ? 'bg-[#107c41] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <HandCoins className="w-3.5 h-3.5" />
          Salary Advances ({staffAdvances.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('payroll')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
            tab === 'payroll' ? 'bg-[#107c41] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          Payroll Runs ({payrollRuns.length})
        </button>
      </div>

      {tab === 'roles' && (
        <>
          {/* Active Role Switcher */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-[#107c41]" />
              <span>Active Workspace Role (Counter View)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {STAFF_ROLES.map((r) => {
                const selected = activeRole === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onChangeActiveRole(r)}
                    className={`p-3 rounded-md border text-left transition-colors ${
                      selected
                        ? 'border-[#107c41] bg-[#e8f4ed]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{r}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-[#107c41]" />}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-snug">{ROLE_DESCRIPTIONS[r]}</p>
                    <div className="text-[10.5px] font-mono text-slate-500 mt-1.5">
                      {ROLE_ALLOWED_SHEETS[r].length} tabs enabled
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              Note: Role switching limits visible tabs on this device under your signed-in Google account. Separate staff logins sharing one shop database require an invited multi-user backend.
            </p>
          </div>

          {/* Staff directory table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[680px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Name</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Phone</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Role</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Monthly Salary</th>
                  <th className="px-4 py-2.5 text-center font-semibold">Status</th>
                  <th className="px-4 py-2.5 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {staff.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                      No staff members added yet. Add cashiers, managers, or stock keepers to manage roles and payroll.
                    </td>
                  </tr>
                ) : (
                  staff.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{m.name}</div>
                        {m.email && <div className="text-[11px] text-slate-500">{m.email}</div>}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{m.phone || '—'}</td>
                      <td className="px-4 py-2.5">
                        <select
                          value={m.role}
                          onChange={(e) => onUpdateStaff(m.id, { role: e.target.value as StaffRole })}
                          className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                        >
                          {STAFF_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          step="100"
                          defaultValue={m.monthlySalary ?? 0}
                          onBlur={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            if (val !== (m.monthlySalary ?? 0)) {
                              void onUpdateStaff(m.id, { monthlySalary: val });
                            }
                          }}
                          className="w-28 px-2 py-1 border border-slate-200 rounded text-right font-mono bg-white"
                          aria-label={`Monthly salary for ${m.name}`}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => onUpdateStaff(m.id, { active: !m.active })}
                          className={`text-xs font-medium ${m.active ? 'text-[#107c41]' : 'text-slate-400'}`}
                        >
                          {m.active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => onDeleteStaff(m.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"
                          aria-label="Delete staff"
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
        </>
      )}

      {tab === 'advances' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[660px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Ref</th>
                <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                <th className="px-4 py-2.5 text-left font-semibold">Staff</th>
                <th className="px-4 py-2.5 text-left font-semibold">Method / Account</th>
                <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-4 py-2.5 text-center font-semibold">Status</th>
                <th className="px-4 py-2.5 w-12" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staffAdvances.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    No salary advances recorded yet. Pending advances automatically pre-fill when running monthly payroll.
                  </td>
                </tr>
              ) : (
                staffAdvances.map((adv) => (
                  <tr key={adv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-700">{adv.refNo}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">{adv.date}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{adv.staffName}</div>
                      {adv.notes && <div className="text-[11px] text-slate-500">{adv.notes}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {adv.paymentMethod}
                      {adv.accountName ? ` · ${adv.accountName}` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900">
                      {formatMoney(adv.amount, currency)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {onToggleAdvanceStatus ? (
                        <button
                          type="button"
                          onClick={() => onToggleAdvanceStatus(adv)}
                          className={`text-xs font-semibold ${
                            adv.status === 'Recovered' ? 'text-[#107c41]' : 'text-amber-700'
                          }`}
                        >
                          {adv.status}
                        </button>
                      ) : (
                        adv.status
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {onDeleteAdvance && (
                        <button
                          type="button"
                          onClick={() => onDeleteAdvance(adv.id)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          title="Delete advance"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="space-y-3">
          {payrollRuns.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center text-xs text-slate-400">
              No payroll runs generated yet. Set monthly salaries in Directory &amp; Roles, then click "Run Monthly Payroll".
            </div>
          ) : (
            payrollRuns.map((run) => (
              <div key={run.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono font-bold text-[#107c41]">{run.runNo}</span>
                    <span className="font-semibold text-slate-900">{run.periodBs}</span>
                    <span className="font-mono text-slate-500">{run.date}</span>
                    <span
                      className={`font-semibold ${
                        run.status === 'Paid' ? 'text-[#107c41]' : 'text-amber-700'
                      }`}
                    >
                      {run.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">
                      Net: {formatMoney(run.totalNet, currency)}
                    </span>
                    {run.status === 'Draft' && onMarkPayrollPaid && (
                      <button
                        type="button"
                        onClick={() => onMarkPayrollPaid(run)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#107c41] hover:bg-[#0d6835] text-white rounded font-semibold"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Mark Paid
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="no-print p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 bg-white rounded"
                      title="Print payroll sheet"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    {onDeletePayrollRun && (
                      <button
                        type="button"
                        onClick={() => onDeletePayrollRun(run.id)}
                        className="no-print p-1 text-slate-400 hover:text-red-600"
                        title="Delete payroll run"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse min-w-[600px]">
                    <thead className="text-[11px] text-slate-500 border-b border-slate-100">
                      <tr>
                        <th className="px-4 py-1.5 text-left font-medium">Staff</th>
                        <th className="px-4 py-1.5 text-left font-medium">Role</th>
                        <th className="px-4 py-1.5 text-right font-medium">Gross</th>
                        <th className="px-4 py-1.5 text-right font-medium">Advance</th>
                        <th className="px-4 py-1.5 text-right font-medium">TDS</th>
                        <th className="px-4 py-1.5 text-right font-medium">Net Payable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {run.items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2 font-medium text-slate-900">{it.staffName}</td>
                          <td className="px-4 py-2 text-slate-500">{it.role}</td>
                          <td className="px-4 py-2 text-right font-mono">{formatMoney(it.grossSalary, currency)}</td>
                          <td className="px-4 py-2 text-right font-mono text-amber-700">
                            {it.advanceDeduction > 0 ? `-${formatMoney(it.advanceDeduction, currency)}` : '—'}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-slate-600">
                            {it.tdsDeduction > 0 ? `-${formatMoney(it.tdsDeduction, currency)}` : '—'}
                          </td>
                          <td className="px-4 py-2 text-right font-mono font-bold text-slate-900">
                            {formatMoney(it.netPayable, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Add Staff Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Add Staff Member</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as StaffRole)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
                  >
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Monthly Salary (NRS)</label>
                  <input
                    type="number"
                    min={0}
                    step="100"
                    placeholder="0"
                    value={monthlySalary}
                    onChange={(e) => setMonthlySalary(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={200}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-60"
                >
                  Save Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAddAdvance && onCreateAdvance && (
        <AddAdvanceModal
          defaultRefNo={`ADV-${String(staffAdvances.length + 1).padStart(3, '0')}`}
          staff={staff}
          accounts={accounts}
          onClose={() => setShowAddAdvance(false)}
          onSubmit={async (input) => {
            await onCreateAdvance(input);
            setShowAddAdvance(false);
          }}
        />
      )}

      {showNewPayroll && onCreatePayrollRun && (
        <NewPayrollRunModal
          currency={currency}
          defaultRunNo={`PR-${String(payrollRuns.length + 1).padStart(3, '0')}`}
          staff={staff.filter((m) => m.active)}
          pendingAdvances={staffAdvances.filter((a) => a.status === 'Pending')}
          accounts={accounts}
          onClose={() => setShowNewPayroll(false)}
          onSubmit={async (input, advIds) => {
            await onCreatePayrollRun(input, advIds);
            setShowNewPayroll(false);
          }}
        />
      )}
    </div>
  );
}

function AddAdvanceModal({
  defaultRefNo,
  staff,
  accounts,
  onClose,
  onSubmit,
}: {
  defaultRefNo: string;
  staff: StaffMember[];
  accounts: Account[];
  onClose: () => void;
  onSubmit: (input: StaffAdvanceInput) => Promise<void>;
}) {
  const [refNo, setRefNo] = useState(defaultRefNo);
  const [date, setDate] = useState(todayIso());
  const [staffId, setStaffId] = useState(staff[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Cash');
  const [accountName, setAccountName] = useState(accounts[0]?.name ?? '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const person = staff.find((m) => m.id === staffId);
    const amt = Number(amount);
    if (!person || !Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    try {
      await onSubmit({
        refNo: refNo.trim() || defaultRefNo,
        date,
        staffId: person.id,
        staffName: person.name,
        amount: amt,
        paymentMethod,
        accountName,
        status: 'Pending',
        recoveredInRunId: '',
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
          <h3 className="text-sm font-bold text-slate-900">Record Staff Salary Advance</h3>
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
              <label className="block font-medium text-slate-700 mb-1">Date</label>
              <DualDatePicker value={date} onChange={setDate} />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Staff Member</label>
            <select
              required
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
            >
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Amount (NRS)</label>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as ExpensePaymentMethod)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                {EXPENSE_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {accounts.length > 0 && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">Account (Optional)</label>
              <select
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="">—</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Notes</label>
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
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || staff.length === 0}
              className="px-4 py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-60"
            >
              Save Advance
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function NewPayrollRunModal({
  currency,
  defaultRunNo,
  staff,
  pendingAdvances,
  accounts,
  onClose,
  onSubmit,
}: {
  currency: CurrencyCode;
  defaultRunNo: string;
  staff: StaffMember[];
  pendingAdvances: StaffAdvance[];
  accounts: Account[];
  onClose: () => void;
  onSubmit: (input: PayrollRunInput, advanceIdsToRecover: string[]) => Promise<void>;
}) {
  const [runNo, setRunNo] = useState(defaultRunNo);
  const [date, setDate] = useState(todayIso());
  const [periodBs, setPeriodBs] = useState(() => defaultBsPeriod(todayIso()));
  const [status, setStatus] = useState<PayrollStatus>('Paid');
  const [paymentMethod, setPaymentMethod] = useState<PayrollPaymentMethod>('Bank Transfer');
  const [accountName, setAccountName] = useState(accounts[0]?.name ?? '');
  const [recoverAdvances, setRecoverAdvances] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const pendingByStaff = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of pendingAdvances) {
      map.set(a.staffId, (map.get(a.staffId) ?? 0) + a.amount);
    }
    return map;
  }, [pendingAdvances]);

  const [items, setItems] = useState<PayrollItem[]>(() =>
    staff.map((m) => {
      const gross = m.monthlySalary ?? 0;
      const adv = Math.min(gross, pendingAdvances.filter((a) => a.staffId === m.id).reduce((s, a) => s + a.amount, 0));
      return {
        staffId: m.id,
        staffName: m.name,
        role: m.role,
        grossSalary: gross,
        advanceDeduction: adv,
        tdsDeduction: 0,
        netPayable: Math.max(0, gross - adv),
      };
    })
  );

  const totals = useMemo(() => {
    const gross = items.reduce((a, it) => a + it.grossSalary, 0);
    const adv = recoverAdvances ? items.reduce((a, it) => a + it.advanceDeduction, 0) : 0;
    const tds = items.reduce((a, it) => a + it.tdsDeduction, 0);
    return { gross, adv, tds, net: Math.max(0, gross - adv - tds) };
  }, [items, recoverAdvances]);

  const updateItem = (idx: number, patch: Partial<PayrollItem>) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        next.netPayable = Math.max(
          0,
          next.grossSalary - (recoverAdvances ? next.advanceDeduction : 0) - next.tdsDeduction
        );
        return next;
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = items
      .filter((it) => it.grossSalary > 0)
      .map((it) => {
        const advDed = recoverAdvances ? it.advanceDeduction : 0;
        return {
          ...it,
          advanceDeduction: advDed,
          netPayable: Math.max(0, it.grossSalary - advDed - it.tdsDeduction),
        };
      });
    if (cleaned.length === 0) return;

    const advIds =
      status === 'Paid' && recoverAdvances
        ? pendingAdvances
            .filter((a) => cleaned.some((it) => it.staffId === a.staffId && it.advanceDeduction > 0))
            .map((a) => a.id)
        : [];

    setSaving(true);
    try {
      await onSubmit(
        {
          runNo: runNo.trim() || defaultRunNo,
          periodBs: periodBs.trim() || defaultBsPeriod(date),
          date,
          items: cleaned,
          totalGross: totals.gross,
          totalAdvances: totals.adv,
          totalTds: totals.tds,
          totalNet: totals.net,
          status,
          paymentMethod,
          accountName,
          notes: notes.trim(),
        },
        advIds
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Run Monthly Payroll</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Run No</label>
              <input
                type="text"
                required
                value={runNo}
                onChange={(e) => setRunNo(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">BS Month</label>
              <input
                type="text"
                required
                value={periodBs}
                onChange={(e) => setPeriodBs(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Date</label>
              <DualDatePicker value={date} onChange={setDate} />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PayrollStatus)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="Paid">Paid</option>
                <option value="Draft">Draft</option>
              </select>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[600px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Staff</th>
                  <th className="px-3 py-2 text-right font-semibold">Gross Salary</th>
                  <th className="px-3 py-2 text-right font-semibold">Advance Ded.</th>
                  <th className="px-3 py-2 text-right font-semibold">TDS Ded.</th>
                  <th className="px-3 py-2 text-right font-semibold">Net Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      No active staff found. Add staff members first.
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => (
                    <tr key={it.staffId}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{it.staffName}</div>
                        <div className="text-[10.5px] text-slate-500">
                          {it.role}
                          {(pendingByStaff.get(it.staffId) ?? 0) > 0 &&
                            ` · Pending Adv: ${formatMoney(pendingByStaff.get(it.staffId) ?? 0, currency)}`}
                        </div>
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          step="100"
                          value={it.grossSalary || ''}
                          onChange={(e) => updateItem(idx, { grossSalary: Number(e.target.value) || 0 })}
                          className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono"
                        />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          disabled={!recoverAdvances}
                          value={recoverAdvances ? it.advanceDeduction || '' : ''}
                          onChange={(e) => updateItem(idx, { advanceDeduction: Number(e.target.value) || 0 })}
                          className="w-24 px-2 py-1 border border-slate-200 rounded text-right font-mono disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          value={it.tdsDeduction || ''}
                          onChange={(e) => updateItem(idx, { tdsDeduction: Number(e.target.value) || 0 })}
                          className="w-20 px-2 py-1 border border-slate-200 rounded text-right font-mono"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                        {formatMoney(
                          Math.max(
                            0,
                            it.grossSalary - (recoverAdvances ? it.advanceDeduction : 0) - it.tdsDeduction
                          ),
                          currency
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={recoverAdvances}
                onChange={(e) => setRecoverAdvances(e.target.checked)}
              />
              Auto-recover pending advances (marks them Recovered when Paid)
            </label>
            <div className="font-mono font-bold text-slate-900">
              Total Net: {formatMoney(totals.net, currency)}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Method</label>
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
            <div>
              <label className="block font-medium text-slate-700 mb-1">Account (Optional)</label>
              <select
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white"
              >
                <option value="">—</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                maxLength={240}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 rounded-md">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || totals.gross <= 0}
              className="px-4 py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Payroll Run'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
