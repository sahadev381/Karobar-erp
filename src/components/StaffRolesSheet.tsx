import { useState } from 'react';
import { Plus, Trash2, ShieldCheck, X, Check } from 'lucide-react';
import { ROLE_ALLOWED_SHEETS, STAFF_ROLES, StaffMember, StaffRole } from '../types/erp';
import { StaffInput } from '../lib/erpService';

interface StaffRolesSheetProps {
  staff: StaffMember[];
  activeRole: StaffRole;
  onChangeActiveRole: (role: StaffRole) => void;
  onCreateStaff: (input: StaffInput) => Promise<void>;
  onUpdateStaff: (id: string, patch: Partial<StaffInput>) => Promise<void>;
  onDeleteStaff: (id: string) => Promise<void>;
}

const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  Owner: 'Full access to all sheets, profit reports, settings, formulas, and staff controls.',
  Manager: 'Manages sales, stock, purchases, expenses, accounts, and reports without staff settings.',
  Cashier: 'Billing counter view: Quick POS, Sales, Estimates, Customers, Payments, and Daybook.',
  'Stock Keeper': 'Inventory control view: Summary, Inventory, Purchases, and Suppliers.',
};

export function StaffRolesSheet({
  staff,
  activeRole,
  onChangeActiveRole,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
}: StaffRolesSheetProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('Cashier');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onCreateStaff({ name, phone, email, role, active: true, notes });
      setName('');
      setPhone('');
      setEmail('');
      setRole('Cashier');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Staff &amp; Role Access</h2>
          <p className="text-xs text-slate-500">
            Track shop staff and switch the active workspace role on this counter device.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Staff Member
        </button>
      </div>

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
        <table className="w-full text-xs border-collapse min-w-[600px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 text-left font-semibold">Name</th>
              <th className="px-4 py-2.5 text-left font-semibold">Phone</th>
              <th className="px-4 py-2.5 text-left font-semibold">Email</th>
              <th className="px-4 py-2.5 text-left font-semibold">Role</th>
              <th className="px-4 py-2.5 text-center font-semibold">Status</th>
              <th className="px-4 py-2.5 w-12" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {staff.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                  No staff members added yet. Add cashiers, managers, or stock keepers to keep a team record.
                </td>
              </tr>
            ) : (
              staff.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{m.name}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{m.phone || '—'}</td>
                  <td className="px-4 py-2.5 text-slate-600">{m.email || '—'}</td>
                  <td className="px-4 py-2.5">
                    <select
                      value={m.role}
                      onChange={(e) => onUpdateStaff(m.id, { role: e.target.value as StaffRole })}
                      className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                    >
                      {STAFF_ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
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

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Add Staff Member</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Phone</label>
                  <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Role</label>
                  <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)} className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white">
                    {STAFF_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email (Optional)</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input type="text" maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md" />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md disabled:opacity-60">Save Staff</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
