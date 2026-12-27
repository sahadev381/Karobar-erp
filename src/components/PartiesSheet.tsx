import { useMemo, useState } from 'react';
import { BookOpen, Plus, Search, Download, X, MessageCircle, Lock, BellRing, MessageSquareText } from 'lucide-react';
import { CurrencyCode, Customer, PartyType, Product, Supplier, formatMoney } from '../types/erp';
import { CustomerInput, SupplierInput } from '../lib/erpService';
import { exportSheetFile } from '../lib/excelIO';
import { buildSupplierWhatsAppHref } from '../lib/whatsapp';
import { ActiveCellInfo, GridColumn, SpreadsheetGrid } from './SpreadsheetGrid';

interface CustomersSheetProps {
  currency: CurrencyCode;
  customers: Customer[];
  overdueSmsDueCount?: number;
  onOpenSmsReminders?: () => void;
  onAdd: (input: CustomerInput) => Promise<void>;
  onUpdate: (id: string, patch: Partial<CustomerInput>) => Promise<void>;
  onDelete: (c: Customer) => Promise<void>;
  onOpenLedger?: (partyType: PartyType, partyId: string) => void;
  onActiveCellChange: (info: ActiveCellInfo | null) => void;
}

export function CustomersSheet({
  currency,
  customers,
  overdueSmsDueCount = 0,
  onOpenSmsReminders,
  onAdd,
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
    creditLimit: 0,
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
      { key: 'name', header: 'ग्राहकको नाम', editable: false, getValue: (r) => r.name, summary: (rows) => `${rows.length} ग्राहक` },
      { key: 'phone', header: 'फोन', mono: true, editable: false, getValue: (r) => r.phone },
      { key: 'email', header: 'इमेल', editable: false, getValue: (r) => r.email },
      {
        key: 'balanceDue',
        header: 'बाँकी / उधारो',
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.balanceDue,
        format: (v) => (
          <span className={Number(v) > 0 ? 'text-amber-700 font-semibold' : 'text-slate-700'}>
            {formatMoney(Number(v), currency)}
          </span>
        ),
        summary: (rows) => formatMoney(rows.reduce((a, r) => a + r.balanceDue, 0), currency),
      },
      {
        key: 'creditLimit',
        header: 'Credit Limit',
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.creditLimit ?? 0,
        format: (v) =>
          Number(v) > 0 ? (
            <span className="text-slate-600">{formatMoney(Number(v), currency)}</span>
          ) : (
            <span className="text-slate-300">—</span>
          ),
      },
      { key: 'notes', header: 'कैफियत', editable: false, getValue: (r) => r.notes },
    ],
    [currency]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAdd(form);
      setForm({ name: '', phone: '', email: '', balanceDue: 0, creditLimit: 0, notes: '' });
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ग्राहक, फोन, इमेल खोज्नुहोस्..."
              className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Lock className="w-3 h-3" />
            हेर्ने मात्र
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenSmsReminders && (
            <button
              type="button"
              onClick={onOpenSmsReminders}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                overdueSmsDueCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <MessageSquareText
                className={`w-3.5 h-3.5 ${overdueSmsDueCount > 0 ? 'text-amber-700' : 'text-[#107c41]'}`}
              />
              <span>SMS रिमाइन्डर</span>
              {overdueSmsDueCount > 0 && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-bold text-amber-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600 motion-safe:animate-pulse" />
                  {overdueSmsDueCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportSheetFile(
                'Customers',
                ['Customer Name', 'Phone', 'Email', 'Balance Due', 'Credit Limit', 'Notes'],
                filtered.map((c) => [c.name, c.phone, c.email, c.balanceDue, c.creditLimit ?? 0, c.notes]),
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
            ग्राहक थप्नुहोस्
          </button>
        </div>
      </div>

      <SpreadsheetGrid
        rows={filtered}
        columns={columns}
        rowActions={
          onOpenLedger || onOpenSmsReminders
            ? (row) => (
                <div className="inline-flex items-center gap-0.5">
                  {onOpenSmsReminders && row.balanceDue > 0 && (
                    <button
                      type="button"
                      onClick={onOpenSmsReminders}
                      title="SparrowSMS / Twilio भुक्तानी रिमाइन्डर"
                      aria-label="SMS रिमाइन्डर"
                      className="p-1.5 text-amber-700 hover:bg-amber-50 rounded transition-colors"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onOpenLedger && (
                    <button
                      type="button"
                      onClick={() => onOpenLedger('customer', row.id)}
                      title="खाता / लेजर हेर्नुहोस्"
                      aria-label="खाता हेर्नुहोस्"
                      className="p-1.5 text-slate-400 hover:text-[#107c41] hover:bg-[#e8f4ed] rounded transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )
            : undefined
        }
        onActiveCellChange={onActiveCellChange}
        emptyTitle="कुनै ग्राहक थपिएको छैन"
        emptyDescription="नियमित ग्राहक, फोन नम्बर र उधारो बाँकीको सुरक्षित सूची यहाँ राख्नुहोस्।"
        emptyAction={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            पहिलो ग्राहक थप्नुहोस्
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Credit Limit (Optional)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="No limit"
                    value={form.creditLimit || ''}
                    onChange={(e) => setForm({ ...form, creditLimit: Math.max(0, Number(e.target.value) || 0) })}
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
  restockDueCount?: number;
  onOpenRestockReminders?: () => void;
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
  restockDueCount = 0,
  onOpenRestockReminders,
  onAdd,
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
      { key: 'name', header: 'आपूर्तिकर्ताको नाम', editable: false, getValue: (r) => r.name, summary: (rows) => `${rows.length} आपूर्तिकर्ता` },
      { key: 'contactPerson', header: 'सम्पर्क व्यक्ति', editable: false, getValue: (r) => r.contactPerson },
      { key: 'phone', header: 'फोन', mono: true, editable: false, getValue: (r) => r.phone },
      { key: 'email', header: 'इमेल', editable: false, getValue: (r) => r.email },
      {
        key: 'leadTimeDays',
        header: 'समय (दिन)',
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.leadTimeDays,
      },
      {
        key: 'balanceOwed',
        header: 'दिनुपर्ने रकम',
        mono: true,
        align: 'right',
        editable: false,
        type: 'number',
        getValue: (r) => r.balanceOwed,
        format: (v) => (
          <span className={Number(v) > 0 ? 'text-amber-700 font-semibold' : 'text-slate-700'}>
            {formatMoney(Number(v), currency)}
          </span>
        ),
        summary: (rows) => formatMoney(rows.reduce((a, r) => a + r.balanceOwed, 0), currency),
      },
      { key: 'notes', header: 'कैफियत', editable: false, getValue: (r) => r.notes },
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
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="आपूर्तिकर्ता, सम्पर्क खोज्नुहोस्..."
              className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Lock className="w-3 h-3" />
            हेर्ने मात्र
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenRestockReminders && (
            <button
              type="button"
              onClick={onOpenRestockReminders}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                restockDueCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BellRing className={`w-3.5 h-3.5 ${restockDueCount > 0 ? 'text-amber-700' : 'text-[#107c41]'}`} />
              <span>WhatsApp रिमाइन्डर</span>
              {restockDueCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-bold text-amber-800">
                  ({restockDueCount})
                </span>
              )}
            </button>
          )}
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
            आपूर्तिकर्ता थप्नुहोस्
          </button>
        </div>
      </div>

      <SpreadsheetGrid
        rows={filtered}
        columns={columns}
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
                  title={`WhatsApp PO (${lowItems.length} कम स्टक सामान)`}
                  aria-label={`${row.name} लाई WhatsApp अर्डर पठाउनुहोस्`}
                  className="p-1.5 text-[#107c41] hover:bg-[#e8f4ed] rounded transition-colors inline-flex items-center"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                </a>
              )}
              {onOpenLedger && (
                <button
                  type="button"
                  onClick={() => onOpenLedger('supplier', row.id)}
                  title="आपूर्तिकर्ता खाता / लेजर"
                  aria-label="खाता हेर्नुहोस्"
                  className="p-1.5 text-slate-400 hover:text-[#107c41] hover:bg-[#e8f4ed] rounded transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          );
        }}
        onActiveCellChange={onActiveCellChange}
        emptyTitle="कुनै आपूर्तिकर्ता थपिएको छैन"
        emptyDescription="थोक बिक्रेता र तिर्न बाँकी हिसाबको सुरक्षित सूची यहाँ राख्नुहोस्।"
        emptyAction={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            पहिलो आपूर्तिकर्ता थप्नुहोस्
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
