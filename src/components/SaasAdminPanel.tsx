import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  ShieldCheck,
  Store,
  Plus,
  Search,
  RefreshCw,
  Download,
  CreditCard,
  Power,
  Pencil,
  Trash2,
  X,
  MessageCircle,
  WifiOff,
  ScanBarcode,
  Globe,
  UserPlus,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import { formatMoney, todayIso } from '../types/erp';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  SAAS_PAYMENT_METHODS,
  SAAS_PAYMENT_STATUSES,
  SAAS_PLANS,
  SAAS_STATUSES,
  SaasAdminEntry,
  SaasPayment,
  SaasPaymentMethod,
  SaasPaymentStatus,
  SaasPlan,
  SaasStatus,
  SaasTenant,
  addDaysIso,
  daysUntilIso,
  getDefaultMonthlyFee,
} from '../types/saas';
import {
  UpsertTenantInput,
  addSuperAdminEntry,
  createSaasTenantAdmin,
  deleteSaasPaymentAdmin,
  deleteSaasTenantAdmin,
  fetchAllSaasData,
  recordSaasPaymentAdmin,
  removeSuperAdminEntry,
  updateSaasTenantAdmin,
} from '../lib/saasService';
import { exportSheetFile } from '../lib/excelIO';
import { formatBsShort } from '../lib/nepaliDate';
import { useLanguage } from '../context/LanguageContext';

interface SaasAdminPanelProps {
  currentUserUid: string;
  currentUserEmail: string | null;
  onNotify: (msg: string) => void;
  onOwnTenantChanged?: (tenant: SaasTenant) => void;
}

type AdminTab = 'tenants' | 'billing' | 'plans';

const STATUS_BADGE: Record<SaasStatus, string> = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Trial: 'bg-blue-50 text-blue-700 border-blue-200',
  Suspended: 'bg-red-50 text-red-700 border-red-200',
  Expired: 'bg-amber-50 text-amber-800 border-amber-200',
};

const PLAN_BADGE: Record<SaasPlan, string> = {
  Trial: 'bg-slate-100 text-slate-700 border-slate-200',
  Starter: 'bg-sky-50 text-sky-700 border-sky-200',
  Pro: 'bg-[#e8f4ed] text-[#0d6835] border-[#b7dcc6]',
  Enterprise: 'bg-violet-50 text-violet-700 border-violet-200',
};

export function SaasAdminPanel({
  currentUserUid,
  currentUserEmail,
  onNotify,
  onOwnTenantChanged,
}: SaasAdminPanelProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<AdminTab>('tenants');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [tenants, setTenants] = useState<SaasTenant[]>([]);
  const [payments, setPayments] = useState<SaasPayment[]>([]);
  const [admins, setAdmins] = useState<SaasAdminEntry[]>([]);

  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | SaasPlan>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SaasStatus | 'expiring'>('all');

  const [editingTenant, setEditingTenant] = useState<SaasTenant | 'new' | null>(null);
  const [payingTenant, setPayingTenant] = useState<SaasTenant | null>(null);
  const [confirmDeleteTenantId, setConfirmDeleteTenantId] = useState<string | null>(null);
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await fetchAllSaasData();
      setTenants(data.tenants);
      setPayments(data.payments);
      setAdmins(data.admins);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const metrics = useMemo(() => {
    const total = tenants.length;
    const active = tenants.filter((x) => x.status === 'Active').length;
    const trial = tenants.filter((x) => x.status === 'Trial').length;
    const suspended = tenants.filter((x) => x.status === 'Suspended').length;
    const expiringSoon = tenants.filter((x) => {
      if (x.status === 'Suspended') return false;
      const days = daysUntilIso(x.expiresAt);
      return days >= 0 && days <= 7;
    }).length;
    const expiredCount = tenants.filter(
      (x) => x.status === 'Expired' || (x.status !== 'Suspended' && daysUntilIso(x.expiresAt) < 0)
    ).length;
    const mrr = tenants
      .filter((x) => x.status === 'Active')
      .reduce((sum, x) => sum + (Number(x.monthlyFee) || 0), 0);
    const totalCollected = payments
      .filter((p) => p.status === 'Paid')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalSkus = tenants.reduce((sum, x) => sum + (x.skuCount || 0), 0);
    const totalInvoices = tenants.reduce((sum, x) => sum + (x.invoiceCount || 0), 0);
    return {
      total,
      active,
      trial,
      suspended,
      expiringSoon,
      expiredCount,
      mrr,
      totalCollected,
      totalSkus,
      totalInvoices,
    };
  }, [tenants, payments]);

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((tn) => {
      if (planFilter !== 'all' && tn.plan !== planFilter) return false;
      if (statusFilter === 'expiring') {
        const d = daysUntilIso(tn.expiresAt);
        if (tn.status === 'Suspended' || d < 0 || d > 7) return false;
      } else if (statusFilter !== 'all' && tn.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tn.shopName.toLowerCase().includes(q) ||
        tn.ownerEmail.toLowerCase().includes(q) ||
        tn.ownerPhone.toLowerCase().includes(q) ||
        tn.storefrontSlug.toLowerCase().includes(q) ||
        tn.id.toLowerCase().includes(q)
      );
    });
  }, [tenants, search, planFilter, statusFilter]);

  const monthlyRevenueSeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      if (p.status !== 'Paid') continue;
      const month = p.date.slice(0, 7);
      map.set(month, (map.get(month) ?? 0) + p.amount);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8)
      .map(([month, amount]) => ({ month, amount: Number(amount.toFixed(2)) }));
  }, [payments]);

  const handleToggleFeature = async (
    tn: SaasTenant,
    key: 'featureStorefront' | 'featureWhatsapp' | 'featureOfflinePos' | 'featureBarcodePrint'
  ) => {
    const nextVal = !tn[key];
    await updateSaasTenantAdmin(tn.id, { [key]: nextVal });
    const updated: SaasTenant = { ...tn, [key]: nextVal };
    setTenants((prev) => prev.map((x) => (x.id === tn.id ? updated : x)));
    if (tn.id === currentUserUid && onOwnTenantChanged) onOwnTenantChanged(updated);
    onNotify(t('सुविधा अपडेट भयो।', 'Feature flag updated.'));
  };

  const handleToggleSuspend = async (tn: SaasTenant) => {
    const nextStatus: SaasStatus = tn.status === 'Suspended' ? 'Active' : 'Suspended';
    await updateSaasTenantAdmin(tn.id, { status: nextStatus });
    const updated: SaasTenant = { ...tn, status: nextStatus };
    setTenants((prev) => prev.map((x) => (x.id === tn.id ? updated : x)));
    if (tn.id === currentUserUid && onOwnTenantChanged) onOwnTenantChanged(updated);
    onNotify(
      nextStatus === 'Suspended'
        ? t(`${tn.shopName} निलम्बित भयो।`, `Suspended ${tn.shopName}.`)
        : t(`${tn.shopName} सक्रिय भयो।`, `Activated ${tn.shopName}.`)
    );
  };

  const handleDeleteTenant = async (tn: SaasTenant) => {
    await deleteSaasTenantAdmin(tn.id);
    setTenants((prev) => prev.filter((x) => x.id !== tn.id));
    setConfirmDeleteTenantId(null);
    onNotify(t(`${tn.shopName} हटाइयो।`, `Removed ${tn.shopName}.`));
  };

  const handleDeletePayment = async (p: SaasPayment) => {
    await deleteSaasPaymentAdmin(p.id);
    setPayments((prev) => prev.filter((x) => x.id !== p.id));
    setConfirmDeletePaymentId(null);
    onNotify(t('भुक्तानी रेकर्ड हटाइयो।', 'Payment record deleted.'));
  };

  const handleExportTenants = (format: 'csv' | 'xlsx') => {
    exportSheetFile(
      'SaaS_Tenants',
      [
        'Tenant ID',
        'Shop Name',
        'Owner Email',
        'Phone',
        'Storefront Slug',
        'Plan',
        'Status',
        'Monthly Fee (NPR)',
        'Expires At',
        'SKUs',
        'Invoices',
        'Storefront',
        'WhatsApp',
        'Offline POS',
        'Barcode Print',
        'Last Active',
      ],
      filteredTenants.map((x) => [
        x.id,
        x.shopName,
        x.ownerEmail,
        x.ownerPhone,
        x.storefrontSlug,
        x.plan,
        x.status,
        x.monthlyFee,
        x.expiresAt,
        x.skuCount,
        x.invoiceCount,
        x.featureStorefront ? 'ON' : 'OFF',
        x.featureWhatsapp ? 'ON' : 'OFF',
        x.featureOfflinePos ? 'ON' : 'OFF',
        x.featureBarcodePrint ? 'ON' : 'OFF',
        x.lastActiveAt,
      ]),
      format
    );
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim() || !newAdminEmail.trim()) return;
    setSavingAdmin(true);
    try {
      const created = await addSuperAdminEntry(newAdminUid, newAdminEmail, currentUserUid);
      setAdmins((prev) => [...prev.filter((a) => a.id !== created.id), created]);
      setNewAdminUid('');
      setNewAdminEmail('');
      onNotify(t('सुपर एडमिन थपियो।', 'Super Admin added.'));
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleRemoveAdmin = async (entry: SaasAdminEntry) => {
    await removeSuperAdminEntry(entry.id);
    setAdmins((prev) => prev.filter((a) => a.id !== entry.id));
    onNotify(t('सुपर एडमिन हटाइयो।', 'Super Admin removed.'));
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        {t('SaaS कन्सोल लोड हुँदैछ...', 'Loading SaaS console...')}
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 overflow-auto">
      <div className="max-w-[1440px] w-full mx-auto p-4 sm:p-6 space-y-5">
        {/* Top Console Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#107c41] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {t('SaaS सुपर एडमिन प्यानल', 'SaaS Super Admin Console')}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {t(
                  'सबै पसल, सदस्यता प्लान, नवीकरण र सुविधा नियन्त्रण',
                  'Manage tenant shops, subscription plans, renewals, and feature gates'
                )}{' '}
                · <span className="font-mono text-slate-600">{currentUserEmail}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {t('ताजा गर्नुहोस्', 'Refresh')}
            </button>
            <button
              type="button"
              onClick={() => setEditingTenant('new')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('पसल थप्नुहोस्', 'Add Shop')}
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">{t('कुल पसलहरू', 'Total Shops')}</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {metrics.total}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {metrics.totalSkus.toLocaleString()} SKU · {metrics.totalInvoices.toLocaleString()}{' '}
              {t('बिल', 'invoices')}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">{t('सक्रिय / परीक्षण', 'Active / Trial')}</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#107c41]">
              {metrics.active}
              <span className="text-sm font-medium text-slate-400"> / {metrics.trial}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {metrics.suspended} {t('निलम्बित', 'suspended')}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">{t('मासिक MRR', 'Monthly MRR')}</p>
            <p className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatMoney(metrics.mrr, 'NPR')}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {t('सक्रिय सदस्यताबाट', 'From active subscriptions')}
            </p>
          </div>
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">{t('म्याद नजिक / सकिएको', 'Expiring / Due')}</p>
              {(metrics.expiringSoon > 0 || metrics.expiredCount > 0) && (
                <span className="w-2 h-2 rounded-full bg-amber-500 motion-safe:animate-pulse shrink-0" />
              )}
            </div>
            <p
              className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
                metrics.expiredCount > 0
                  ? 'text-red-700'
                  : metrics.expiringSoon > 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
              }`}
            >
              {metrics.expiringSoon + metrics.expiredCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {metrics.expiringSoon} {t('७ दिनभित्र', '≤7 days')} · {metrics.expiredCount}{' '}
              {t('सकिएको', 'expired')}
            </p>
          </div>
          <div className="p-4 col-span-2 lg:col-span-1">
            <p className="text-xs font-medium text-slate-500">{t('कुल संकलित शुल्क', 'Collected Revenue')}</p>
            <p className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatMoney(metrics.totalCollected, 'NPR')}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {payments.length} {t('भुक्तानी रेकर्ड', 'payment logs')}
            </p>
          </div>
        </section>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200">
          {(
            [
              ['tenants', t('पसलहरू (Tenants)', 'Shops / Tenants'), Store],
              ['billing', t('शुल्क र नवीकरण', 'Revenue & Renewals'), CreditCard],
              ['plans', t('प्लान र एडमिन', 'Plans & Admins'), ShieldCheck],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#107c41] text-[#0d6835]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: TENANTS */}
        {tab === 'tenants' && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Toolbar */}
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('पसल, इमेल, फोन, slug खोज्नुहोस्...', 'Search shop, email, phone, slug...')}
                    className="pl-8 pr-3 py-1.5 w-60 text-xs bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
                <select
                  value={planFilter}
                  onChange={(e) => setPlanFilter(e.target.value as 'all' | SaasPlan)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                >
                  <option value="all">{t('सबै प्लान', 'All Plans')}</option>
                  {SAAS_PLANS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {t(p.labelNe, p.labelEn)}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | SaasStatus | 'expiring')}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41]"
                >
                  <option value="all">{t('सबै स्थिति', 'All Statuses')}</option>
                  <option value="Active">{t('सक्रिय', 'Active')}</option>
                  <option value="Trial">{t('परीक्षण', 'Trial')}</option>
                  <option value="expiring">{t('७ दिनभित्र सकिने', 'Expiring ≤7d')}</option>
                  <option value="Expired">{t('म्याद सकिएको', 'Expired')}</option>
                  <option value="Suspended">{t('निलम्बित', 'Suspended')}</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleExportTenants('csv')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportTenants('xlsx')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  Excel
                </button>
              </div>
            </div>

            {filteredTenants.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Store className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">
                  {t('कुनै पसल भेटिएन', 'No shops found')}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {t(
                    'नयाँ पसल प्रयोगकर्ताले साइन इन गरेपछि यहाँ स्वतः देखिन्छ, वा माथिको "पसल थप्नुहोस्" बाट म्यानुअल थप्नुहोस्।',
                    'Shops appear here automatically when owners sign in, or click "Add Shop" above to register a shop manually.'
                  )}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[980px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <th className="px-4 py-2.5 text-left font-semibold">{t('पसल र मालिक', 'Shop & Owner')}</th>
                      <th className="px-3 py-2.5 text-left font-semibold">{t('प्लान', 'Plan')}</th>
                      <th className="px-3 py-2.5 text-left font-semibold">{t('स्थिति', 'Status')}</th>
                      <th className="px-3 py-2.5 text-left font-semibold">{t('म्याद (AD / BS)', 'Expires (AD / BS)')}</th>
                      <th className="px-3 py-2.5 text-right font-semibold">{t('मासिक शुल्क', 'Fee / mo')}</th>
                      <th className="px-3 py-2.5 text-right font-semibold">{t('प्रयोग', 'Usage')}</th>
                      <th className="px-3 py-2.5 text-center font-semibold">{t('सुविधाहरू', 'Features')}</th>
                      <th className="px-4 py-2.5 text-right font-semibold">{t('कार्य', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredTenants.map((tn) => {
                      const daysLeft = daysUntilIso(tn.expiresAt);
                      const isExpiring = tn.status !== 'Suspended' && daysLeft >= 0 && daysLeft <= 7;
                      const isPastDue = tn.status !== 'Suspended' && daysLeft < 0;
                      const isDeleting = confirmDeleteTenantId === tn.id;
                      const bsExp = formatBsShort(tn.expiresAt);
                      return (
                        <tr key={tn.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <span>{tn.shopName}</span>
                              {tn.storefrontSlug && (
                                <a
                                  href={`?shop=${encodeURIComponent(tn.storefrontSlug)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={tn.storefrontSlug}
                                  className="text-[#107c41] hover:underline inline-flex items-center"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                              {tn.ownerEmail || tn.id}
                              {tn.ownerPhone ? ` · ${tn.ownerPhone}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${PLAN_BADGE[tn.plan]}`}
                            >
                              {tn.plan}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap ${STATUS_BADGE[tn.status]}`}
                            >
                              {(tn.status === 'Suspended' || isExpiring || isPastDue) && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full motion-safe:animate-pulse ${
                                    tn.status === 'Suspended' || isPastDue
                                      ? 'bg-red-500'
                                      : 'bg-amber-500'
                                  }`}
                                />
                              )}
                              {tn.status}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono whitespace-nowrap">
                            <div
                              className={
                                isPastDue
                                  ? 'text-red-700 font-semibold'
                                  : isExpiring
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-800'
                              }
                            >
                              {tn.expiresAt}
                            </div>
                            <div className="text-[10.5px] text-slate-400">
                              {bsExp}
                              {isPastDue
                                ? ` · ${Math.abs(daysLeft)}d overdue`
                                : daysLeft <= 30
                                ? ` · ${daysLeft}d left`
                                : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMoney(tn.monthlyFee, 'NPR')}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            <div>{tn.skuCount} SKU</div>
                            <div className="text-[10.5px] text-slate-400">{tn.invoiceCount} inv</div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-center gap-1">
                              {(
                                [
                                  ['featureStorefront', Globe, t('वेब स्टोरफ्रन्ट', 'Web Storefront')],
                                  ['featureWhatsapp', MessageCircle, t('WhatsApp रिमाइन्डर', 'WhatsApp Alerts')],
                                  ['featureOfflinePos', WifiOff, t('अफलाइन POS', 'Offline POS')],
                                  ['featureBarcodePrint', ScanBarcode, t('बारकोड प्रिन्ट', 'Barcode Print')],
                                ] as const
                              ).map(([key, Icon, label]) => {
                                const on = tn[key];
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => handleToggleFeature(tn, key)}
                                    title={`${label}: ${on ? 'ON' : 'OFF'}`}
                                    aria-label={`${label}: ${on ? 'ON' : 'OFF'}`}
                                    className={`p-1.5 rounded border transition-colors ${
                                      on
                                        ? 'bg-[#e8f4ed] border-[#b7dcc6] text-[#107c41]'
                                        : 'bg-slate-50 border-slate-200 text-slate-300 hover:text-slate-500'
                                    }`}
                                  >
                                    <Icon className="w-3.5 h-3.5" />
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isDeleting ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTenant(tn)}
                                  className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded hover:bg-red-700"
                                >
                                  {t('पक्का', 'Confirm')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTenantId(null)}
                                  className="px-2 py-1 text-[11px] bg-slate-100 text-slate-700 rounded hover:bg-slate-200"
                                >
                                  {t('रद्द', 'Cancel')}
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPayingTenant(tn)}
                                  title={t('शुल्क / नवीकरण रेकर्ड', 'Record renewal payment')}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] rounded"
                                >
                                  <CreditCard className="w-3 h-3" />
                                  {t('नवीकरण', 'Renew')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTenant(tn)}
                                  title={t('सम्पादन गर्नुहोस्', 'Edit shop')}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSuspend(tn)}
                                  title={
                                    tn.status === 'Suspended'
                                      ? t('सक्रिय गर्नुहोस्', 'Activate shop')
                                      : t('निलम्बन गर्नुहोस्', 'Suspend shop')
                                  }
                                  className={`p-1.5 rounded ${
                                    tn.status === 'Suspended'
                                      ? 'text-emerald-600 hover:bg-emerald-50'
                                      : 'text-amber-600 hover:bg-amber-50'
                                  }`}
                                >
                                  <Power className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTenantId(tn.id)}
                                  title={t('हटाउनुहोस्', 'Delete')}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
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

        {/* TAB 2: BILLING & REVENUE */}
        {tab === 'billing' && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {t('मासिक SaaS आम्दानी', 'Monthly SaaS Collections')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('भुक्तानी भइसकेका नवीकरणहरूको मासिक विवरण', 'Paid subscription renewals grouped by month')}
                  </p>
                </div>
              </div>
              {monthlyRevenueSeries.length === 0 ? (
                <div className="h-52 flex items-center justify-center text-xs text-slate-400">
                  {t('चार्ट हेर्न पहिलो नवीकरण भुक्तानी रेकर्ड गर्नुहोस्', 'Record a renewal payment to view revenue trend')}
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyRevenueSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={60} />
                      <Tooltip
                        formatter={(value) => formatMoney(Number(value ?? 0), 'NPR')}
                        contentStyle={{ fontSize: 12, borderColor: '#cbd5e1', borderRadius: 6, fontFamily: 'IBM Plex Mono, monospace' }}
                      />
                      <Bar dataKey="amount" name={t('संकलित रकम', 'Collected')} fill="#107c41" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('सदस्यता भुक्तानी खाता', 'Subscription Payment Ledger')}
                </h3>
                {tenants.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPayingTenant(tenants[0])}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('भुक्तानी रेकर्ड', 'Record Payment')}
                  </button>
                )}
              </div>
              {payments.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {t('अहिलेसम्म कुनै SaaS भुक्तानी रेकर्ड छैन।', 'No subscription payments recorded yet.')}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                        <th className="px-4 py-2.5 text-left font-semibold">{t('रसिद #', 'Ref #')}</th>
                        <th className="px-3 py-2.5 text-left font-semibold">{t('मिति', 'Date')}</th>
                        <th className="px-3 py-2.5 text-left font-semibold">{t('पसल', 'Shop')}</th>
                        <th className="px-3 py-2.5 text-left font-semibold">{t('प्लान / अवधि', 'Plan / Period')}</th>
                        <th className="px-3 py-2.5 text-left font-semibold">{t('माध्यम', 'Method')}</th>
                        <th className="px-3 py-2.5 text-right font-semibold">{t('रकम', 'Amount')}</th>
                        <th className="px-3 py-2.5 text-center font-semibold">{t('स्थिति', 'Status')}</th>
                        <th className="px-4 py-2.5 text-right font-semibold">{t('कार्य', 'Action')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono text-slate-800">{p.refNo}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                            {p.date}
                            <span className="block text-[10.5px] text-slate-400">{formatBsShort(p.date)}</span>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-900">{p.shopName}</td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {p.plan} · {p.months} {t('महिना', 'mo')}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{p.paymentMethod}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMoney(p.amount, 'NPR')}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                p.status === 'Paid'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : p.status === 'Refunded'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {confirmDeletePaymentId === p.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeletePayment(p)}
                                  className="px-2 py-0.5 text-[11px] font-semibold bg-red-600 text-white rounded"
                                >
                                  {t('पक्का', 'Yes')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePaymentId(null)}
                                  className="px-2 py-0.5 text-[11px] bg-slate-100 text-slate-700 rounded"
                                >
                                  {t('रद्द', 'No')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePaymentId(p.id)}
                                className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                aria-label={t('हटाउनुहोस्', 'Delete')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: PLANS & ADMINS */}
        {tab === 'plans' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {SAAS_PLANS.map((plan) => {
                const count = tenants.filter((x) => x.plan === plan.id).length;
                const activeRev = tenants
                  .filter((x) => x.plan === plan.id && x.status === 'Active')
                  .reduce((sum, x) => sum + x.monthlyFee, 0);
                return (
                  <div key={plan.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${PLAN_BADGE[plan.id]}`}>
                          {t(plan.labelNe, plan.labelEn)}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {count} {t('पसल', 'shops')}
                        </span>
                      </div>
                      <p className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900">
                        {formatMoney(plan.defaultMonthlyFee, 'NPR')}
                        <span className="text-xs font-sans font-normal text-slate-500"> / mo</span>
                      </p>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                        {t(plan.descNe, plan.descEn)}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{t('सक्रिय MRR', 'Active MRR')}</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {formatMoney(activeRev, 'NPR')}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('सुपर एडमिन पहुँच सूची', 'Super Admin Access List')}
                </h3>
                <p className="text-xs text-slate-500">
                  {t(
                    'प्रमाणित Google इमेल भएका सुपर एडमिनले मात्र यो प्यानल खोल्न सक्छन्।',
                    'Only verified Google accounts listed here can access SaaS tenant and billing data.'
                  )}
                </p>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 p-3 bg-[#e8f4ed] border border-[#b7dcc6] rounded-md text-xs">
                  <div>
                    <div className="font-semibold text-[#0d6835] font-mono">
                      {BOOTSTRAPPED_SUPER_ADMIN_EMAIL}
                    </div>
                    <div className="text-[11px] text-[#0d5a2e]">
                      {t('प्राथमिक मालिक (सधैं सुरक्षित)', 'Primary Owner (hard-locked in security rules)')}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white border border-[#b7dcc6] text-[10.5px] font-semibold text-[#0d6835]">
                    PRIMARY
                  </span>
                </div>

                {admins.length > 0 && (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
                    {admins.map((entry) => (
                      <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{entry.email}</div>
                          <div className="font-mono text-[10.5px] text-slate-400 truncate">UID: {entry.id}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveAdmin(entry)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded shrink-0"
                          aria-label={t('हटाउनुहोस्', 'Remove admin')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleAddAdmin} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                  <input
                    type="text"
                    required
                    value={newAdminUid}
                    onChange={(e) => setNewAdminUid(e.target.value)}
                    placeholder={t('Firebase User UID', 'Firebase User UID')}
                    className="sm:col-span-5 px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="admin@example.com"
                    className="sm:col-span-5 px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingAdmin}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {t('थप्नुहोस्', 'Add')}
                  </button>
                </form>

                <div className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    {t(
                      'सुरक्षाको लागि तपाईंको हालको UID:',
                      'Your current UID (for reference):'
                    )}{' '}
                    <code className="font-mono font-semibold">{currentUserUid}</code>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Tenant Modal */}
      {editingTenant && (
        <TenantFormModal
          initial={editingTenant === 'new' ? null : editingTenant}
          onClose={() => setEditingTenant(null)}
          onSave={async (input) => {
            if (editingTenant === 'new') {
              const created = await createSaasTenantAdmin(input);
              setTenants((prev) =>
                [...prev.filter((x) => x.id !== created.id), created].sort((a, b) =>
                  a.shopName.localeCompare(b.shopName)
                )
              );
              onNotify(t(`पसल "${created.shopName}" थपियो।`, `Added shop "${created.shopName}".`));
            } else {
              await updateSaasTenantAdmin(editingTenant.id, input);
              const updated: SaasTenant = {
                ...editingTenant,
                ...input,
              };
              setTenants((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
              if (updated.id === currentUserUid && onOwnTenantChanged) onOwnTenantChanged(updated);
              onNotify(t(`"${updated.shopName}" अपडेट भयो।`, `Updated "${updated.shopName}".`));
            }
            setEditingTenant(null);
          }}
        />
      )}

      {/* Record Payment & Renew Modal */}
      {payingTenant && (
        <RecordSaasPaymentModal
          tenant={payingTenant}
          tenants={tenants}
          defaultRefNo={`SUB-${1001 + payments.length}`}
          recordedByUid={currentUserUid}
          onClose={() => setPayingTenant(null)}
          onSaved={(res) => {
            setPayments((prev) => [res.payment, ...prev]);
            setTenants((prev) =>
              prev.map((x) =>
                x.id === res.payment.tenantId
                  ? {
                      ...x,
                      plan: res.nextPlan,
                      status: res.nextStatus,
                      expiresAt: res.nextExpiresAt,
                      monthlyFee:
                        res.payment.status === 'Paid'
                          ? Math.round((res.payment.amount / res.payment.months) * 100) / 100
                          : x.monthlyFee,
                    }
                  : x
              )
            );
            if (res.payment.tenantId === currentUserUid && onOwnTenantChanged) {
              const target = tenants.find((x) => x.id === currentUserUid);
              if (target) {
                onOwnTenantChanged({
                  ...target,
                  plan: res.nextPlan,
                  status: res.nextStatus,
                  expiresAt: res.nextExpiresAt,
                });
              }
            }
            onNotify(
              t(
                `${res.payment.shopName} को नवीकरण रसिद ${res.payment.refNo} सेभ भयो।`,
                `Saved renewal ${res.payment.refNo} for ${res.payment.shopName}.`
              )
            );
            setPayingTenant(null);
          }}
        />
      )}
    </div>
  );
}

function TenantFormModal({
  initial,
  onSave,
  onClose,
}: {
  initial: SaasTenant | null;
  onSave: (input: UpsertTenantInput) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<UpsertTenantInput>({
    id: initial?.id ?? '',
    shopName: initial?.shopName ?? '',
    ownerEmail: initial?.ownerEmail ?? '',
    ownerPhone: initial?.ownerPhone ?? '',
    storefrontSlug: initial?.storefrontSlug ?? '',
    plan: initial?.plan ?? 'Starter',
    status: initial?.status ?? 'Active',
    monthlyFee: initial?.monthlyFee ?? 500,
    expiresAt: initial?.expiresAt ?? addDaysIso(todayIso(), 30),
    featureStorefront: initial?.featureStorefront ?? true,
    featureWhatsapp: initial?.featureWhatsapp ?? true,
    featureOfflinePos: initial?.featureOfflinePos ?? true,
    featureBarcodePrint: initial?.featureBarcodePrint ?? true,
    notes: initial?.notes ?? '',
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {initial ? t('पसल सदस्यता सम्पादन', 'Edit Shop Subscription') : t('नयाँ पसल दर्ता', 'Add Shop Tenant')}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 grid grid-cols-2 gap-3 text-xs max-h-[82vh] overflow-y-auto">
          {!initial && (
            <div className="col-span-2">
              <label className="block font-medium text-slate-700 mb-1">
                {t('Tenant / Owner UID (ऐच्छिक)', 'Tenant / Owner UID (optional)')}
              </label>
              <input
                type="text"
                maxLength={128}
                placeholder="Auto-generated if blank"
                value={form.id}
                onChange={(e) => setForm({ ...form, id: e.target.value })}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
          )}
          <div className="col-span-2">
            <label className="block font-medium text-slate-700 mb-1">{t('पसलको नाम', 'Shop Name')}</label>
            <input
              type="text"
              required
              maxLength={100}
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('मालिकको इमेल', 'Owner Email')}</label>
            <input
              type="email"
              maxLength={120}
              value={form.ownerEmail}
              onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('फोन नम्बर', 'Phone')}</label>
            <input
              type="text"
              maxLength={30}
              value={form.ownerPhone}
              onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('प्लान', 'Plan')}</label>
            <select
              value={form.plan}
              onChange={(e) => {
                const nextPlan = e.target.value as SaasPlan;
                setForm({
                  ...form,
                  plan: nextPlan,
                  monthlyFee: getDefaultMonthlyFee(nextPlan),
                });
              }}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            >
              {SAAS_PLANS.map((p) => (
                <option key={p.id} value={p.id}>
                  {t(p.labelNe, p.labelEn)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('स्थिति', 'Status')}</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as SaasStatus })}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            >
              {SAAS_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('मासिक शुल्क (NRS)', 'Monthly Fee (NRS)')}</label>
            <input
              type="number"
              min={0}
              step="any"
              value={form.monthlyFee}
              onChange={(e) => setForm({ ...form, monthlyFee: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('म्याद सकिने मिति', 'Expires At')}</label>
            <input
              type="date"
              required
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div className="col-span-2">
            <label className="block font-medium text-slate-700 mb-1">
              {t('स्टोरफ्रन्ट Slug (ऐच्छिक)', 'Storefront Slug (optional)')}
            </label>
            <input
              type="text"
              maxLength={48}
              value={form.storefrontSlug}
              onChange={(e) => setForm({ ...form, storefrontSlug: e.target.value })}
              placeholder="e.g. everest-mart"
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>

          <div className="col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-md">
            <div className="text-[11px] font-semibold text-slate-600 mb-2">
              {t('सुविधा पहुँच (Feature Gates)', 'Enabled Features')}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['featureStorefront', t('अनलाइन स्टोरफ्रन्ट', 'Online Storefront')],
                  ['featureWhatsapp', t('WhatsApp रिमाइन्डर', 'WhatsApp Reminders')],
                  ['featureOfflinePos', t('अफलाइन POS सिंक', 'Offline POS Sync')],
                  ['featureBarcodePrint', t('बारकोड / QR प्रिन्ट', 'Barcode / QR Print')],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                    className="accent-[#107c41]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="col-span-2">
            <label className="block font-medium text-slate-700 mb-1">{t('टिप्पणी', 'Internal Notes')}</label>
            <textarea
              rows={2}
              maxLength={300}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none resize-none"
            />
          </div>

          <div className="col-span-2 pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
            >
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
            >
              {saving ? t('सेभ हुँदै...', 'Saving...') : t('सेभ गर्नुहोस्', 'Save Shop')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RecordSaasPaymentModal({
  tenant,
  tenants,
  defaultRefNo,
  recordedByUid,
  onSaved,
  onClose,
}: {
  tenant: SaasTenant;
  tenants: SaasTenant[];
  defaultRefNo: string;
  recordedByUid: string;
  onSaved: (res: {
    payment: SaasPayment;
    nextExpiresAt: string;
    nextStatus: SaasStatus;
    nextPlan: SaasPlan;
  }) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [saving, setSaving] = useState(false);
  const [tenantId, setTenantId] = useState(tenant.id);
  const [refNo, setRefNo] = useState(defaultRefNo);
  const [date, setDate] = useState(todayIso());
  const [plan, setPlan] = useState<SaasPlan>(tenant.plan === 'Trial' ? 'Pro' : tenant.plan);
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(
    getDefaultMonthlyFee(tenant.plan === 'Trial' ? 'Pro' : tenant.plan)
  );
  const [method, setMethod] = useState<SaasPaymentMethod>('eSewa');
  const [status, setStatus] = useState<SaasPaymentStatus>('Paid');
  const [extendSubscription, setExtendSubscription] = useState(true);
  const [notes, setNotes] = useState('');

  const selectedTenant = tenants.find((x) => x.id === tenantId) ?? tenant;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await recordSaasPaymentAdmin({
        tenant: selectedTenant,
        refNo,
        date,
        plan,
        months,
        amount,
        paymentMethod: method,
        status,
        notes,
        recordedByUid,
        extendSubscription,
      });
      onSaved(res);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {t('सदस्यता शुल्क / नवीकरण रेकर्ड', 'Record Renewal Payment')}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 grid grid-cols-2 gap-3 text-xs">
          <div className="col-span-2">
            <label className="block font-medium text-slate-700 mb-1">{t('पसल', 'Shop')}</label>
            <select
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            >
              {tenants.map((tn) => (
                <option key={tn.id} value={tn.id}>
                  {tn.shopName} ({tn.plan})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('रसिद #', 'Ref #')}</label>
            <input
              type="text"
              required
              maxLength={40}
              value={refNo}
              onChange={(e) => setRefNo(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('मिति', 'Date')}</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('प्लान', 'Plan')}</label>
            <select
              value={plan}
              onChange={(e) => {
                const next = e.target.value as SaasPlan;
                setPlan(next);
                setAmount(getDefaultMonthlyFee(next) * months);
              }}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            >
              {SAAS_PLANS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('अवधि (महिना)', 'Months')}</label>
            <input
              type="number"
              min={1}
              max={36}
              required
              value={months}
              onChange={(e) => {
                const m = Math.max(1, Math.min(36, Number(e.target.value) || 1));
                setMonths(m);
                setAmount(getDefaultMonthlyFee(plan) * m);
              }}
              className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('रकम (NRS)', 'Amount (NRS)')}</label>
            <input
              type="number"
              min={0.01}
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">{t('माध्यम', 'Method')}</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as SaasPaymentMethod)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            >
              {SAAS_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block font-medium text-slate-700 mb-1">{t('भुक्तानी स्थिति', 'Status')}</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as SaasPaymentStatus)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            >
              {SAAS_PAYMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <label className="col-span-2 inline-flex items-center gap-2 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={extendSubscription}
              onChange={(e) => setExtendSubscription(e.target.checked)}
              className="accent-[#107c41]"
            />
            <span>
              {t(
                'भुक्तानी सफल भएमा पसलको म्याद स्वतः थप्नुहोस् र Active बनाउनुहोस्',
                'Auto-extend expiry & mark shop Active when Paid'
              )}
            </span>
          </label>
          <div className="col-span-2">
            <label className="block font-medium text-slate-700 mb-1">{t('टिप्पणी', 'Notes')}</label>
            <input
              type="text"
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. eSewa txn ID"
              className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <div className="col-span-2 pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md"
            >
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
            >
              {saving ? t('सेभ हुँदै...', 'Saving...') : t('रसिद सेभ गर्नुहोस्', 'Save Payment')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
