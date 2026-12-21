import { useMemo, useState } from 'react';
import { BookOpen, Plus, Search, Download, X, MessageCircle } from 'lucide-react';
import { CurrencyCode, Customer, PartyType, Product, Supplier, formatMoney } from '../types/erp';
import { CustomerInput, SupplierInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { buildSupplierWhatsAppHref } from '../lib/whatsapp';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';

interface CustomersSheetProps {
  currency: CurrencyCode;
  customers: Customer[];
  onAdd: (input: CustomerInput) => Promise<void>;
  onUpdate: (id: string, patch: Partial<CustomerInput>) => Promise<void>;
  onDelete: (c: Customer) => Promise<void>;
  onOpenLedger?: (partyType: PartyType, partyId: string) => void;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

export function CustomersSheet({
  currency,
  customers,
  onAdd,
  onUpdate,
  onDelete,
  onOpenLedger,
  onActiveCellChange,
}: CustomersSheetProps) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<CustomerInput>({
    name: '',
    phone: '',
    email: '',
    balanceDue: 0,
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const columns: GridColumn<Customer>[] = useMemo(
    () => [
      { key: 'name', header: 'Customer Name', editable: true, getValue: (r) => r.name, summary: (rows) => `${rows.length} customers` },
      { key: 'phone', header: 'Phone', mono: true, editable: true, getValue: (r) => r.phone },
      { key: 'email', header: 'Email', editable: true, getValue: (r) => r.email },
      {
        key: 'balanceDue',
        header: 'Balance Due',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.balanceDue,
        format: (v) => (
          <span className={Number(v) > 0 ? 'text-amber-700 font-semibold' : 'text-slate-700'}>
            {formatMoney(Number(v), currency)}
          </span>
        ),
        summary: (rows) => formatMoney(rows.reduce((a, r) => a + r.balanceDue, 0), currency),
      },
      { key: 'notes', header: 'Notes', editable: true, getValue: (r) => r.notes },
    ],
    [currency]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAdd(form);
      setForm({ name: '', phone: '', email: '', balanceDue: 0, notes: '' });
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, phone, email..."
            className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportSheetFile(
                'Customers',
                ['Customer Name', 'Phone', 'Email', 'Balance Due', 'Notes'],
                filtered.map((c) => [c.name, c.phone, c.email, c.balanceDue, c.notes]),
                'xlsx'
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Customer
          </button>
        </div>
      </div>

      <SpreadsheetGrid
        rows={filtered}
        columns={columns}
        onEditCell={async (row, key, val) => {
          if (key === 'balanceDue') {
            const n = Number(val);
            if (!Number.isFinite(n) || n < 0) return;
            await onUpdate(row.id, { balanceDue: n });
          } else {
            await onUpdate(row.id, { [key]: val } as Partial<CustomerInput>);
          }
        }}
        onDeleteRow={(row) => {
          onDelete(row);
        }}
        rowActions={
          onOpenLedger
            ? (row) => (
                <button
                  type="button"
                  onClick={() => onOpenLedger('customer', row.id)}
                  title="Open Khata / Party Ledger"
                  aria-label="Open ledger"
                  className="p-1.5 text-slate-400 hover:text-[#107c41] hover:bg-[#e8f4ed] rounded transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                </button>
              )
            : undefined
        }
        onActiveCellChange={onActiveCellChange}
        emptyTitle="No customers saved yet"
        emptyDescription="Keep a private ledger of repeat buyers, contact details, and open store credit balances."
        emptyAction={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            Add First Customer
          </button>
        }
      />

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Add Customer</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submit} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Balance Due</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={form.balanceDue}
                    onChange={(e) => setForm({ ...form, balanceDue: Number(e.target.value) })}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  maxLength={120}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {saving ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface SuppliersSheetProps {
  shopName?: string;
  currency: CurrencyCode;
  suppliers: Supplier[];
  products?: Product[];
  onAdd: (input: SupplierInput) => Promise<void>;
  onUpdate: (id: string, patch: Partial<SupplierInput>) => Promise<void>;
  onDelete: (s: Supplier) => Promise<void>;
  onOpenLedger?: (partyType: PartyType, partyId: string) => void;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

export function SuppliersSheet({
  shopName = 'My Retail Shop',
  currency,
  suppliers,
  products = [],
  onAdd,
  onUpdate,
  onDelete,
  onOpenLedger,
  onActiveCellChange,
}: SuppliersSheetProps) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<SupplierInput>({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    leadTimeDays: 5,
    balanceOwed: 0,
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const columns: GridColumn<Supplier>[] = useMemo(
    () => [
      { key: 'name', header: 'Supplier Name', editable: true, getValue: (r) => r.name, summary: (rows) => `${rows.length} suppliers` },
      { key: 'contactPerson', header: 'Contact Person', editable: true, getValue: (r) => r.contactPerson },
      { key: 'phone', header: 'Phone', mono: true, editable: true, getValue: (r) => r.phone },
      { key: 'email', header: 'Email', editable: true, getValue: (r) => r.email },
      {
        key: 'leadTimeDays',
        header: 'Lead Time (d)',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.leadTimeDays,
      },
      {
        key: 'balanceOwed',
        header: 'Balance Owed',
        mono: true,
        align: 'right',
        editable: true,
        type: 'number',
        getValue: (r) => r.balanceOwed,
        format: (v) => (
          <span className={Number(v) > 0 ? 'text-amber-700 font-semibold' : 'text-slate-700'}>
            {formatMoney(Number(v), currency)}
          </span>
        ),
        summary: (rows) => formatMoney(rows.reduce((a, r) => a + r.balanceOwed, 0), currency),
      },
      { key: 'notes', header: 'Notes', editable: true, getValue: (r) => r.notes },
    ],
    [currency]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAdd(form);
      setForm({ name: '', contactPerson: '', phone: '', email: '', leadTimeDays: 5, balanceOwed: 0, notes: '' });
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search supplier, contact..."
            className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportSheetFile(
                'Suppliers',
                ['Supplier Name', 'Contact Person', 'Phone', 'Email', 'Lead Time (Days)', 'Balance Owed', 'Notes'],
                filtered.map((s) => [s.name, s.contactPerson, s.phone, s.email, s.leadTimeDays, s.balanceOwed, s.notes]),
                'xlsx'
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Supplier
          </button>
        </div>
      </div>

      <SpreadsheetGrid
        rows={filtered}
        columns={columns}
        onEditCell={async (row, key, val) => {
          if (key === 'leadTimeDays' || key === 'balanceOwed') {
            const n = Number(val);
            if (!Number.isFinite(n) || n < 0) return;
            await onUpdate(row.id, { [key]: n } as Partial<SupplierInput>);
          } else {
            await onUpdate(row.id, { [key]: val } as Partial<SupplierInput>);
          }
        }}
        onDeleteRow={(row) => {
          onDelete(row);
        }}
        rowActions={(row) => {
          const lowItems = products.filter(
            (p) =>
              p.stockQty <= p.reorderLevel &&
              p.supplierName.trim().toLowerCase() === row.name.trim().toLowerCase()
          );
          return (
            <>
              {lowItems.length > 0 && (
                <a
                  href={buildSupplierWhatsAppHref(shopName, row, lowItems)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`WhatsApp PO (${lowItems.length} low-stock item${lowItems.length === 1 ? '' : 's'})`}
                  aria-label={`Send WhatsApp reorder to ${row.name}`}
                  className="p-1.5 text-[#107c41] hover:bg-[#e8f4ed] rounded transition-colors inline-flex items-center"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                </a>
              )}
              {onOpenLedger && (
                <button
                  type="button"
                  onClick={() => onOpenLedger('supplier', row.id)}
                  title="Open Supplier Khata / Ledger"
                  aria-label="Open ledger"
                  className="p-1.5 text-slate-400 hover:text-[#107c41] hover:bg-[#e8f4ed] rounded transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          );
        }}
        onActiveCellChange={onActiveCellChange}
        emptyTitle="No suppliers saved yet"
        emptyDescription="Track wholesale vendors, lead times, and payable balances inside your private workbook."
        emptyAction={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            Add First Supplier
          </button>
        }
      />

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Add Supplier</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={submit} className="p-5 grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Supplier Name</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Contact Person</label>
                <input
                  type="text"
                  maxLength={100}
                  value={form.contactPerson}
                  onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  maxLength={30}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Lead Time (days)</label>
                <input
                  type="number"
                  min="0"
                  max="365"
                  value={form.leadTimeDays}
                  onChange={(e) => setForm({ ...form, leadTimeDays: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  maxLength={120}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Balance Owed</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={form.balanceOwed}
                  onChange={(e) => setForm({ ...form, balanceOwed: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2 pt-2 flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {saving ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
