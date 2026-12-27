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
  FileCheck2,
  HandCoins,
  ClipboardList,
  Repeat,
  BookOpenCheck,
  Search,
  Menu,
  X,
} from 'lucide-react';
import { ROLE_ALLOWED_SHEETS, SheetId, StaffRole, todayIso } from '../types/erp';
import { formatBsLong, getNepaliFiscalYear } from '../lib/nepaliDate';
import { ActiveCellInfo } from './SpreadsheetGrid';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';
import { OpsAlertItem, OpsAlertsBell } from './OpsAlertsBell';
import { useLanguage } from '../context/LanguageContext';

interface NavItem {
  id: SheetId;
  ne: string;
  en: string;
  icon: typeof LayoutDashboard;
}

const NAV_GROUPS: { titleNe: string; titleEn: string; items: NavItem[] }[] = [
  {
    titleNe: 'अवलोकन',
    titleEn: 'Overview',
    items: [
      { id: 'dashboard', ne: 'सारांश', en: 'Dashboard', icon: LayoutDashboard },
      { id: 'daybook', ne: 'डेबुक', en: 'Daybook', icon: BookOpen },
      { id: 'reports', ne: 'रिपोर्ट', en: 'Reports', icon: BarChart3 },
      { id: 'ird-register', ne: 'बिक्री/खरिद खाता', en: 'IRD Khata', icon: FileSpreadsheet },
    ],
  },
  {
    titleNe: 'बिक्री र बिलिङ',
    titleEn: 'Sales & Billing',
    items: [
      { id: 'pos', ne: 'छिटो POS', en: 'Quick POS', icon: ScanBarcode },
      { id: 'sales', ne: 'बिक्री बिल', en: 'Sales Invoices', icon: ReceiptText },
      { id: 'estimates', ne: 'कोटेशन / अनुमान', en: 'Estimates', icon: FileText },
      { id: 'challans', ne: 'डेलिभरी चालान', en: 'Delivery Challans', icon: ClipboardList },
      { id: 'recurring', ne: 'दोहोरिने बिल', en: 'Recurring Bills', icon: Repeat },
      { id: 'bill-designer', ne: 'बिल डिजाइनर', en: 'Bill Designer', icon: FilePenLine },
    ],
  },
  {
    titleNe: 'अनलाइन पसल',
    titleEn: 'Online Store',
    items: [
      { id: 'storefront', ne: 'वेब स्टोरफ्रन्ट', en: 'Storefront', icon: Store },
      { id: 'online-orders', ne: 'अनलाइन अर्डर', en: 'Online Orders', icon: ShoppingBag },
    ],
  },
  {
    titleNe: 'स्टक र पार्टी',
    titleEn: 'Stock & Parties',
    items: [
      { id: 'inventory', ne: 'स्टक (सामान)', en: 'Inventory', icon: Package },
      { id: 'purchases', ne: 'खरिद', en: 'Purchases', icon: Truck },
      { id: 'customers', ne: 'ग्राहकहरू', en: 'Customers', icon: Users },
      { id: 'suppliers', ne: 'आपूर्तिकर्ताहरू', en: 'Suppliers', icon: Building2 },
    ],
  },
  {
    titleNe: 'रकम र उपकरण',
    titleEn: 'Money & Tools',
    items: [
      { id: 'payments', ne: 'भुक्तानी', en: 'Payments', icon: ArrowDownLeft },
      { id: 'cheques', ne: 'चेक (PDC)', en: 'Cheques (PDC)', icon: FileCheck2 },
      { id: 'deposits', ne: 'अग्रिम र धरौटी', en: 'Advances & Deposits', icon: HandCoins },
      { id: 'accounts', ne: 'नगद र बैंक', en: 'Cash & Bank', icon: Landmark },
      { id: 'journals', ne: 'जर्नल र ट्रायल', en: 'Journals & TB', icon: BookOpenCheck },
      { id: 'expenses', ne: 'खर्चहरू', en: 'Expenses', icon: Wallet },
      { id: 'formulas', ne: 'सूत्र पाना', en: 'Formula Sheet', icon: Calculator },
      { id: 'staff', ne: 'कर्मचारी र भूमिका', en: 'Staff & Roles', icon: ShieldCheck },
    ],
  },
];

const SHEET_LABELS: Record<SheetId, { ne: string; en: string }> = {
  dashboard: { ne: 'सारांश', en: 'Dashboard' },
  daybook: { ne: 'डेबुक (दैनिक खाता)', en: 'Daybook' },
  reports: { ne: 'व्यापार रिपोर्ट', en: 'Business Reports' },
  'ird-register': { ne: 'IRD बिक्री / खरिद खाता', en: 'IRD Sales & Purchase Register' },
  pos: { ne: 'छिटो POS', en: 'Quick POS' },
  sales: { ne: 'बिक्री बिलहरू', en: 'Sales Invoices' },
  estimates: { ne: 'कोटेशन र अनुमान', en: 'Estimates & Quotes' },
  challans: { ne: 'डेलिभरी चालान', en: 'Delivery Challans' },
  recurring: { ne: 'दोहोरिने बिल', en: 'Recurring Bills' },
  'bill-designer': { ne: 'बिल डिजाइनर र कार्ड', en: 'Bill Designer & Card' },
  storefront: { ne: 'वेब स्टोरफ्रन्ट बिल्डर', en: 'Storefront Builder' },
  'online-orders': { ne: 'अनलाइन अर्डर इनबक्स', en: 'Online Orders' },
  inventory: { ne: 'स्टक (Inventory)', en: 'Inventory' },
  purchases: { ne: 'खरिद (Purchases)', en: 'Purchases' },
  customers: { ne: 'ग्राहक सूची', en: 'Customers' },
  suppliers: { ne: 'आपूर्तिकर्ता सूची', en: 'Suppliers' },
  payments: { ne: 'भुक्तानी लेनदेन', en: 'Payments' },
  cheques: { ne: 'चेक ट्र्याकर (PDC)', en: 'Cheques (PDC)' },
  deposits: { ne: 'अग्रिम र धरौटी', en: 'Advances & Deposits' },
  accounts: { ne: 'नगद र बैंक खाता', en: 'Cash & Bank Accounts' },
  journals: { ne: 'जर्नल र ट्रायल ब्यालेन्स', en: 'Journals & Trial Balance' },
  expenses: { ne: 'खर्च विवरण', en: 'Expenses' },
  formulas: { ne: 'सूत्र पाना', en: 'Formula Sheet' },
  staff: { ne: 'कर्मचारी र भूमिका', en: 'Staff & Roles' },
  'saas-admin': { ne: 'SaaS सुपर एडमिन', en: 'SaaS Admin' },
};

const ROLE_LABELS: Record<string, string> = {
  Owner: 'मालिक',
  Manager: 'व्यवस्थापक',
  Cashier: 'क्यासियर',
  Accountant: 'लेखापाल',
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
  lowStockCount?: number;
  outOfStockCount?: number;
  isSuperAdmin?: boolean;
  subscriptionBanner?: ReactNode;
  offlinePendingCount?: number;
  offlineSyncing?: boolean;
  onSyncOfflineQueue?: () => void;
  onOpenSearch?: () => void;
  opsAlerts?: OpsAlertItem[];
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
  lowStockCount = 0,
  outOfStockCount = 0,
  isSuperAdmin = false,
  subscriptionBanner,
  offlinePendingCount,
  offlineSyncing,
  onSyncOfflineQueue,
  onOpenSearch,
  opsAlerts = [],
  children,
}: WorkbookShellProps) {
  const { lang, setLang, t } = useLanguage();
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
          aria-label="मेनु बन्द गर्नुहोस्"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label={t('मुख्य मेनु', 'Main navigation')}>
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => allowed.has(item.id));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.titleEn}>
              <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                {t(group.titleNe, group.titleEn)}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeSheet === tab.id;
                  const count = sheetCounts[tab.id];
                  const showStockAlert = tab.id === 'inventory' && lowStockCount > 0;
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
                        <span className="truncate">{t(tab.ne, tab.en)}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {showStockAlert && (
                          <span
                            title={t(`${lowStockCount} कम / सकिएको स्टक`, `${lowStockCount} low/out of stock`)}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums leading-none ${
                              outOfStockCount > 0
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full motion-safe:animate-pulse ${
                                outOfStockCount > 0 ? 'bg-red-500' : 'bg-amber-500'
                              }`}
                            />
                            {lowStockCount}
                          </span>
                        )}
                        {!showStockAlert && typeof count === 'number' && count > 0 && (
                          <span
                            className={`font-mono tabular-nums text-[10.5px] ${
                              active ? 'text-[#0d6835]' : 'text-slate-400'
                            }`}
                          >
                            {count}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {isSuperAdmin && (
          <div className="pt-2 border-t border-slate-200">
            <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              {t('प्लेटफर्म', 'Platform')}
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectSheet('saas-admin');
                setMobileMenuOpen(false);
              }}
              className={`w-full px-2.5 py-2 rounded-md flex items-center justify-between gap-2 text-xs font-medium transition-colors whitespace-nowrap ${
                activeSheet === 'saas-admin'
                  ? 'bg-[#e8f4ed] text-[#0d6835] font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    activeSheet === 'saas-admin' ? 'text-[#107c41]' : 'text-[#107c41]/70'
                  }`}
                />
                <span className="truncate">{t('SaaS सुपर एडमिन', 'SaaS Admin')}</span>
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9.5px] font-mono font-bold text-slate-600">
                ADMIN
              </span>
            </button>
          </div>
        )}
      </nav>

      {/* Bottom account strip */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/70 space-y-2 shrink-0">
        <div className="flex items-center justify-between text-[11px] text-slate-600">
          <span className="font-medium text-slate-700 truncate">
            {t('भूमिका:', 'Role:')} {t(ROLE_LABELS[activeRole] ?? activeRole, activeRole)}
          </span>
          {fyLabel && (
            <span className="font-mono text-slate-500">
              {t('आ.व.', 'FY')} {fyLabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>{t('सेटिङ्स', 'Settings')}</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label={t('साइन आउट', 'Sign out')}
            title={userEmail ? `${t('साइन आउट', 'Sign out')} (${userEmail})` : t('साइन आउट', 'Sign out')}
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
              aria-label="मेनु खोल्नुहोस्"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 truncate whitespace-nowrap">
                {t(SHEET_LABELS[activeSheet].ne, SHEET_LABELS[activeSheet].en)}
              </h1>
              <p className="text-[11px] font-mono text-slate-500 hidden sm:block truncate whitespace-nowrap">
                {lang === 'ne' ? bsToday : `${today} · ${bsToday}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Nepali / English Language Toggle */}
            <div
              role="group"
              aria-label="Language toggle"
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md text-[11px] font-semibold shrink-0"
            >
              <button
                type="button"
                onClick={() => setLang('ne')}
                aria-pressed={lang === 'ne'}
                className={`px-2 py-1 rounded transition-colors whitespace-nowrap leading-none ${
                  lang === 'ne'
                    ? 'bg-[#107c41] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ने
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`px-2 py-1 rounded transition-colors whitespace-nowrap leading-none ${
                  lang === 'en'
                    ? 'bg-[#107c41] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                title="Quick search (/ or Ctrl+K)"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{t('खोज्नुहोस्', 'Search')}</span>
                <kbd className="hidden xl:inline text-[10px] font-mono text-slate-500 bg-white px-1 rounded border border-slate-200">/</kbd>
              </button>
            )}

            <OpsAlertsBell
              activeRole={activeRole}
              alerts={opsAlerts}
              onSelectSheet={onSelectSheet}
            />

            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenImport}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('आयात', 'Import')}</span>
            </button>
            <button
              type="button"
              onClick={onExportWorkbook}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('निर्यात', 'Export')}</span>
            </button>
            <button
              type="button"
              onClick={onQuickPaymentIn}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('रकम प्राप्त', 'Payment In')}</span>
            </button>
            <button
              type="button"
              onClick={onQuickSale}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('नयाँ बिक्री', 'New Sale')}</span>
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
                  ? `${activeCell.label} (${t('हेर्ने मात्र / गणना गरिएको सेल', 'Read-only / formula cell')})`
                  : t('कुनै पनि सेल हेर्न क्लिक गर्नुहोस्', 'Click any cell to inspect value or formula')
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
                {activeCell.editable
                  ? t(' · सम्पादन योग्य', ' · editable')
                  : t(' · हेर्ने मात्र', ' · read-only')}
              </span>
            )}
          </div>
        )}

        {subscriptionBanner}

        {/* Active View Content */}
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden pb-14 lg:pb-0 print:pb-0 print:overflow-visible print:block">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label={t('छिटो मेनु', 'Quick navigation')}
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur border-t border-slate-200 flex items-center justify-around px-1"
      >
        {(
          [
            { id: 'dashboard', ne: 'सारांश', en: 'Home', icon: LayoutDashboard },
            { id: 'pos', ne: 'POS', en: 'POS', icon: ScanBarcode },
            { id: 'sales', ne: 'बिक्री', en: 'Sales', icon: ReceiptText },
            { id: 'inventory', ne: 'स्टक', en: 'Stock', icon: Package },
          ] as const
        )
          .filter((item) => allowed.has(item.id))
          .map((item) => {
            const Icon = item.icon;
            const active = activeSheet === item.id;
            const showStockAlert = item.id === 'inventory' && lowStockCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSheet(item.id)}
                className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors ${
                  active ? 'text-[#107c41]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <div className="relative">
                  <Icon className="w-[18px] h-[18px]" />
                  {showStockAlert && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold text-white flex items-center justify-center leading-none motion-safe:animate-pulse ${
                        outOfStockCount > 0 ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                    >
                      {lowStockCount > 99 ? '99+' : lowStockCount}
                    </span>
                  )}
                </div>
                <span className="truncate leading-none">{t(item.ne, item.en)}</span>
              </button>
            );
          })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-slate-500 hover:text-slate-800 transition-colors"
        >
          <Menu className="w-[18px] h-[18px]" />
          <span className="leading-none">{t('थप', 'More')}</span>
        </button>
      </nav>

      <OfflineIndicator
        pendingCount={offlinePendingCount}
        syncing={offlineSyncing}
        onSyncNow={onSyncOfflineQueue}
      />
    </div>
  );
}
