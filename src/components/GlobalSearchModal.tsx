import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Package,
  ReceiptText,
  Search,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  Customer,
  Product,
  Purchase,
  ROLE_ALLOWED_SHEETS,
  Sale,
  SheetId,
  StaffRole,
  Supplier,
  formatMoney,
} from '../types/erp';
import { useLanguage } from '../context/LanguageContext';

interface SearchResult {
  id: string;
  sheet: SheetId;
  group: string;
  title: string;
  subtitle: string;
  meta?: string;
  icon: typeof Package;
}

const SHEET_QUICK_JUMP: { id: SheetId; label: string; keywords: string }[] = [
  { id: 'dashboard', label: 'Dashboard', keywords: 'home summary overview' },
  { id: 'daybook', label: 'Daybook', keywords: 'daily shift closing z-report' },
  { id: 'pos', label: 'Quick POS', keywords: 'billing counter scan barcode' },
  { id: 'sales', label: 'Sales Invoices', keywords: 'bill invoice credit note return' },
  { id: 'estimates', label: 'Estimates & Quotes', keywords: 'quotation' },
  { id: 'challans', label: 'Delivery Challans', keywords: 'dispatch delivery' },
  { id: 'recurring', label: 'Recurring Bills', keywords: 'monthly repeat template' },
  { id: 'inventory', label: 'Inventory & Adjustments', keywords: 'stock sku product pack' },
  { id: 'purchases', label: 'Purchases', keywords: 'po supplier bill debit note' },
  { id: 'customers', label: 'Customers', keywords: 'party udhaaro receivable' },
  { id: 'suppliers', label: 'Suppliers', keywords: 'vendor payable' },
  { id: 'payments', label: 'Payments', keywords: 'receipt paid in out' },
  { id: 'cheques', label: 'Cheques (PDC)', keywords: 'pdc post dated bank' },
  { id: 'deposits', label: 'Advances & Deposits', keywords: 'advance security' },
  { id: 'accounts', label: 'Cash & Bank', keywords: 'passbook reconcile wallet esewa khalti' },
  { id: 'journals', label: 'Journals & Trial Balance', keywords: 'voucher debit credit double entry' },
  { id: 'ird-register', label: 'IRD Khata & TDS', keywords: 'bikri kharid vat tds tax filing' },
  { id: 'reports', label: 'Business Reports', keywords: 'pnl balance sheet cash flow aging item flow' },
  { id: 'expenses', label: 'Expenses', keywords: 'rent utility bill cost' },
  { id: 'staff', label: 'Staff & Payroll', keywords: 'roles salary advance payroll' },
];

interface GlobalSearchModalProps {
  activeRole: StaffRole;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  customers: Customer[];
  suppliers: Supplier[];
  onSelectSheet: (sheet: SheetId) => void;
  onClose: () => void;
}

export function GlobalSearchModal({
  activeRole,
  products,
  sales,
  purchases,
  customers,
  suppliers,
  onSelectSheet,
  onClose,
}: GlobalSearchModalProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const allowed = useMemo(() => new Set(ROLE_ALLOWED_SHEETS[activeRole]), [activeRole]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SearchResult[] = [];

    // Sheet quick jumps
    for (const sh of SHEET_QUICK_JUMP) {
      if (!allowed.has(sh.id)) continue;
      if (!q || sh.label.toLowerCase().includes(q) || sh.keywords.includes(q)) {
        out.push({
          id: `sh_${sh.id}`,
          sheet: sh.id,
          group: 'Sheets',
          title: sh.label,
          subtitle: 'Jump to screen',
          icon: ArrowRight,
        });
      }
      if (!q && out.length >= 6) break;
    }

    if (!q) return out;

    // Products
    if (allowed.has('inventory')) {
      for (const p of products) {
        if (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q)
        ) {
          out.push({
            id: `p_${p.id}`,
            sheet: 'inventory',
            group: 'Inventory',
            title: p.name,
            subtitle: `SKU ${p.sku} · Stock: ${p.stockQty} ${p.unit}`,
            meta: formatMoney(p.sellPrice, 'NPR'),
            icon: Package,
          });
          if (out.filter((r) => r.group === 'Inventory').length >= 5) break;
        }
      }
    }

    // Customers
    if (allowed.has('customers')) {
      for (const c of customers) {
        if (c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)) {
          out.push({
            id: `c_${c.id}`,
            sheet: 'customers',
            group: 'Customers',
            title: c.name,
            subtitle: c.phone || 'Customer',
            meta: c.balanceDue > 0 ? `Due ${formatMoney(c.balanceDue, 'NPR')}` : 'Settled',
            icon: Users,
          });
          if (out.filter((r) => r.group === 'Customers').length >= 5) break;
        }
      }
    }

    // Suppliers
    if (allowed.has('suppliers')) {
      for (const s of suppliers) {
        if (s.name.toLowerCase().includes(q) || s.phone.toLowerCase().includes(q)) {
          out.push({
            id: `sup_${s.id}`,
            sheet: 'suppliers',
            group: 'Suppliers',
            title: s.name,
            subtitle: s.phone || 'Supplier',
            meta: s.balanceOwed > 0 ? `Owed ${formatMoney(s.balanceOwed, 'NPR')}` : 'Settled',
            icon: Building2,
          });
          if (out.filter((r) => r.group === 'Suppliers').length >= 5) break;
        }
      }
    }

    // Sales invoices (deduped by invoiceNo)
    if (allowed.has('sales')) {
      const seenInv = new Set<string>();
      for (const s of sales) {
        if (seenInv.has(s.invoiceNo)) continue;
        if (
          s.invoiceNo.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q) ||
          s.productName.toLowerCase().includes(q)
        ) {
          seenInv.add(s.invoiceNo);
          out.push({
            id: `sal_${s.id}`,
            sheet: 'sales',
            group: 'Sales',
            title: s.invoiceNo,
            subtitle: `${s.customerName} · ${s.date}`,
            meta: formatMoney(s.totalAmount, 'NPR'),
            icon: ReceiptText,
          });
          if (seenInv.size >= 5) break;
        }
      }
    }

    // Purchases
    if (allowed.has('purchases')) {
      for (const p of purchases) {
        if (
          p.poNo.toLowerCase().includes(q) ||
          p.supplierName.toLowerCase().includes(q) ||
          p.productName.toLowerCase().includes(q)
        ) {
          out.push({
            id: `po_${p.id}`,
            sheet: 'purchases',
            group: 'Purchases',
            title: p.poNo,
            subtitle: `${p.supplierName} · ${p.date}`,
            meta: formatMoney(p.totalCost, 'NPR'),
            icon: Truck,
          });
          if (out.filter((r) => r.group === 'Purchases').length >= 4) break;
        }
      }
    }

    return out.slice(0, 24);
  }, [query, allowed, products, customers, suppliers, sales, purchases]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleSelect = (res: SearchResult) => {
    onSelectSheet(res.sheet);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/45 flex items-start justify-center pt-16 sm:pt-24 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[70vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && results[activeIdx]) {
                e.preventDefault();
                handleSelect(results[activeIdx]);
              }
            }}
            placeholder={t(
              'सामान, बिल, ग्राहक, आपूर्तिकर्ता वा पाना खोज्नुहोस्...',
              'Search products, SKU, invoices, parties, or sheets...'
            )}
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 outline-none bg-transparent"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {results.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-400">
              {t('कुनै नतिजा भेटिएन।', 'No matching records found.')}
            </div>
          ) : (
            results.map((r, idx) => {
              const Icon = r.icon;
              const active = idx === activeIdx;
              return (
                <button
                  key={r.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => handleSelect(r)}
                  className={`w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors ${
                    active ? 'bg-[#e8f4ed]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#107c41] text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">{r.title}</span>
                      <span className="text-[10px] font-medium text-slate-400 shrink-0">{r.group}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{r.subtitle}</div>
                  </div>
                  {r.meta && (
                    <span className="text-xs font-mono font-semibold text-slate-700 shrink-0">
                      {r.meta}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
          <span className="font-mono">Shortcut: / or Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
