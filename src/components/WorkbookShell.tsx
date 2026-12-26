import { ReactNode, useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  Settings,
  LogOut,
  Plus,
  LayoutDashboard,
  Package,
  ReceiptText,
  Truck,
  Wallet,
  Users,
  Building2,
  Calculator,
  BookOpen,
  FilePenLine,
  ScanBarcode,
  FileText,
  ArrowDownLeft,
  Landmark,
  BarChart3,
  ShieldCheck,
  Store,
  ShoppingBag,
  Menu,
  X,
} from 'lucide-react';
import { ROLE_ALLOWED_SHEETS, SheetId, StaffRole, todayIso } from '../types/erp';
import { formatBsLong, getNepaliFiscalYear } from '../lib/nepaliDate';
import { ActiveCellInfo } from './SpreadsheetGrid';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface NavItem {
  id: SheetId;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Summary', icon: LayoutDashboard },
      { id: 'daybook', label: 'Daybook', icon: BookOpen },
      { id: 'reports', label: 'Reports', icon: BarChart3 },
    ],
  },
  {
    title: 'Sales & Billing',
    items: [
      { id: 'pos', label: 'Quick POS', icon: ScanBarcode },
      { id: 'sales', label: 'Sales Invoices', icon: ReceiptText },
      { id: 'estimates', label: 'Estimates', icon: FileText },
      { id: 'bill-designer', label: 'Bill Designer', icon: FilePenLine },
    ],
  },
  {
    title: 'Online Shop',
    items: [
      { id: 'storefront', label: 'Web Storefront', icon: Store },
      { id: 'online-orders', label: 'Online Orders', icon: ShoppingBag },
    ],
  },
  {
    title: 'Stock & Parties',
    items: [
      { id: 'inventory', label: 'Inventory', icon: Package },
      { id: 'purchases', label: 'Purchases', icon: Truck },
      { id: 'customers', label: 'Customers', icon: Users },
      { id: 'suppliers', label: 'Suppliers', icon: Building2 },
    ],
  },
  {
    title: 'Money & Tools',
    items: [
      { id: 'payments', label: 'Payments', icon: ArrowDownLeft },
      { id: 'accounts', label: 'Cash & Banks', icon: Landmark },
      { id: 'expenses', label: 'Expenses', icon: Wallet },
      { id: 'formulas', label: 'Formula Sheet', icon: Calculator },
      { id: 'staff', label: 'Staff & Roles', icon: ShieldCheck },
    ],
  },
];

const SHEET_LABELS: Record<SheetId, string> = {
  dashboard: 'Summary',
  daybook: 'Daybook',
  reports: 'Business Reports',
  pos: 'Quick POS',
  sales: 'Sales Invoices',
  estimates: 'Estimates & Quotations',
  'bill-designer': 'Bill Designer & Card',
  storefront: 'Web Storefront Builder',
  'online-orders': 'Online Orders Inbox',
  inventory: 'Inventory Sheet',
  purchases: 'Purchases Sheet',
  customers: 'Customers Directory',
  suppliers: 'Suppliers Directory',
  payments: 'Payment In / Out',
  accounts: 'Cash & Bank Accounts',
  expenses: 'Expenses Sheet',
  formulas: 'Formula Sheet',
  staff: 'Staff & Roles',
};

const SPREADSHEET_SHEETS = new Set<SheetId>([
  'inventory',
  'sales',
  'purchases',
  'expenses',
  'customers',
  'suppliers',
]);

interface WorkbookShellProps {
  shopName: string;
  userEmail: string | null;
  activeRole: StaffRole;
  activeSheet: SheetId;
  onSelectSheet: (sheet: SheetId) => void;
  onOpenImport: () => void;
  onExportWorkbook: () => void;
  onOpenSettings: () => void;
  onQuickSale: () => void;
  onQuickPaymentIn: () => void;
  onSignOut: () => void;
  activeCell: ActiveCellInfo | null;
  sheetCounts: Partial<Record<SheetId, number>>;
  children: ReactNode;
}

export function WorkbookShell({
  shopName,
  userEmail,
  activeRole,
  activeSheet,
  onSelectSheet,
  onOpenImport,
  onExportWorkbook,
  onOpenSettings,
  onQuickSale,
  onQuickPaymentIn,
  onSignOut,
  activeCell,
  sheetCounts,
  children,
}: WorkbookShellProps) {
  const [formulaDraft, setFormulaDraft] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setFormulaDraft(activeCell?.formulaHint ?? activeCell?.value ?? '');
  }, [activeCell?.ref, activeCell?.value, activeCell?.formulaHint]);

  const showFormulaBar = SPREADSHEET_SHEETS.has(activeSheet);
  const allowed = new Set(ROLE_ALLOWED_SHEETS[activeRole] ?? ROLE_ALLOWED_SHEETS.Owner);
  const today = todayIso();
  const bsToday = formatBsLong(today);
  const fyLabel = getNepaliFiscalYear(today);

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      {/* Brand header */}
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md bg-[#107c41] text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-slate-900 leading-tight truncate">
              LedgerSheet
            </div>
            <div className="text-[11px] text-slate-500 truncate leading-tight">
              {shopName}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Workspace navigation">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => allowed.has(item.id));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title}>
              <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeSheet === tab.id;
                  const count = sheetCounts[tab.id];
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        onSelectSheet(tab.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-2 rounded-md flex items-center justify-between gap-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#e8f4ed] text-[#0d6835] font-semibold'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#107c41]' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{tab.label}</span>
                      </span>
                      {typeof count === 'number' && count > 0 && (
                        <span
                          className={`font-mono tabular-nums text-[10.5px] ${
                            active ? 'text-[#0d6835]' : 'text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Bottom account strip */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/70 space-y-2 shrink-0">
        <div className="flex items-center justify-between text-[11px] text-slate-600">
          <span className="font-medium text-slate-700 truncate">Role: {activeRole}</span>
          {fyLabel && <span className="font-mono text-slate-500">FY {fyLabel}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title={userEmail ? `Sign out (${userEmail})` : 'Sign out'}
            className="p-1.5 text-slate-500 bg-white border border-slate-200 hover:text-red-600 hover:bg-red-50 rounded-md"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen flex bg-slate-50 overflow-hidden print:h-auto print:overflow-visible print:block">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex w-[232px] shrink-0 bg-white border-r border-slate-200 flex-col">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[256px] max-w-[85vw] bg-white h-full shadow-xl flex flex-col z-10">
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden print:overflow-visible print:block">
        {/* Top Bar */}
        <header className="no-print h-14 shrink-0 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:bg-slate-100 rounded-md shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 truncate whitespace-nowrap">
                {SHEET_LABELS[activeSheet]}
              </h1>
              <p className="text-[11px] font-mono text-slate-500 hidden sm:block truncate whitespace-nowrap">
                {bsToday}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenImport}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={onExportWorkbook}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={onQuickPaymentIn}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Payment In</span>
            </button>
            <button
              type="button"
              onClick={onQuickSale}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Sale</span>
            </button>
          </div>
        </header>

        {/* Excel Formula Bar on spreadsheet views */}
        {showFormulaBar && (
          <div className="no-print h-9 shrink-0 bg-white border-b border-slate-200 px-3 flex items-center gap-2 text-xs">
            <div className="w-14 h-6 border border-slate-200 rounded bg-slate-50 flex items-center justify-center font-mono font-semibold text-slate-700 shrink-0">
              {activeCell?.ref ?? '—'}
            </div>
            <span className="font-mono italic text-slate-400 px-1 select-none shrink-0">fx</span>
            <input
              type="text"
              value={formulaDraft}
              readOnly={!activeCell?.editable}
              placeholder={
                activeCell
                  ? `${activeCell.label} (read-only calculated cell)`
                  : 'Select any cell to inspect or double-click to edit'
              }
              onChange={(e) => setFormulaDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && activeCell?.editable && activeCell.commit) {
                  activeCell.commit(formulaDraft);
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setFormulaDraft(activeCell?.formulaHint ?? activeCell?.value ?? '');
                  e.currentTarget.blur();
                }
              }}
              onBlur={() => {
                if (activeCell?.editable && activeCell.commit && formulaDraft !== activeCell.value) {
                  activeCell.commit(formulaDraft);
                }
              }}
              className={`flex-1 h-6 px-2 rounded border border-transparent focus:border-[#107c41] outline-none font-mono text-xs ${
                activeCell?.editable ? 'bg-white text-slate-900' : 'bg-slate-50/60 text-slate-600'
              }`}
            />
            {activeCell && (
              <span className="text-[11px] text-slate-400 hidden sm:inline whitespace-nowrap shrink-0">
                {activeCell.label}
                {activeCell.editable ? ' · Editable' : ' · Computed'}
              </span>
            )}
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden pb-14 lg:pb-0 print:pb-0 print:overflow-visible print:block">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Quick navigation"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur border-t border-slate-200 flex items-center justify-around px-1"
      >
        {(
          [
            { id: 'dashboard', label: 'Summary', icon: LayoutDashboard },
            { id: 'pos', label: 'POS', icon: ScanBarcode },
            { id: 'sales', label: 'Sales', icon: ReceiptText },
            { id: 'inventory', label: 'Stock', icon: Package },
          ] as const
        )
          .filter((item) => allowed.has(item.id))
          .map((item) => {
            const Icon = item.icon;
            const active = activeSheet === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSheet(item.id)}
                className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors ${
                  active ? 'text-[#107c41]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="truncate leading-none">{item.label}</span>
              </button>
            );
          })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-slate-500 hover:text-slate-800 transition-colors"
        >
          <Menu className="w-[18px] h-[18px]" />
          <span className="leading-none">More</span>
        </button>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
