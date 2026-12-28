import { useMemo, useState } from 'react';
import { History, Search, X } from 'lucide-react';
import { AUDIT_ACTIONS, AuditAction, AuditLog, CurrencyCode, formatMoney } from '../types/erp';
import { useLanguage } from '../context/LanguageContext';

const ACTION_LABELS: Record<AuditAction, { ne: string; en: string; tone: string }> = {
  VOID_SALE: { ne: 'बिल रद्द', en: 'Void Sale', tone: 'text-red-700' },
  DELETE_RECORD: { ne: 'रेकर्ड मेटियो', en: 'Delete Record', tone: 'text-red-700' },
  STOCK_ADJUST: { ne: 'स्टक समायोजन', en: 'Stock Adjust', tone: 'text-amber-700' },
  JOURNAL_POST: { ne: 'जर्नल पोस्ट', en: 'Journal Post', tone: 'text-sky-700' },
  PAYROLL_PAID: { ne: 'तलब भुक्तानी', en: 'Payroll Paid', tone: 'text-[#107c41]' },
  BACKUP_RESTORE: { ne: 'ब्याकअप रिस्टोर', en: 'Backup Restore', tone: 'text-sky-700' },
  BULK_IMPORT: { ne: 'थोक आयात', en: 'Bulk Import', tone: 'text-[#107c41]' },
  SETTINGS_UPDATE: { ne: 'सेटिङ परिवर्तन', en: 'Settings Update', tone: 'text-slate-700' },
  ROLE_UNLOCK: { ne: 'रोल अनलक', en: 'Role Unlock', tone: 'text-slate-700' },
};

interface AuditLogModalProps {
  logs: AuditLog[];
  currency: CurrencyCode;
  onClose: () => void;
}

export function AuditLogModal({ logs, currency, onClose }: AuditLogModalProps) {
  const { t } = useLanguage();
  const [actionFilter, setActionFilter] = useState<'ALL' | AuditAction>('ALL');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.refNo.toLowerCase().includes(q) ||
        l.entityType.toLowerCase().includes(q) ||
        l.actorRole.toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, query]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[88vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#107c41] shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 truncate">
              {t('गतिविधि अडिट लग (अपरिवर्तनीय)', 'Activity Audit Log (Immutable)')}
            </h2>
            <span className="text-xs font-mono text-slate-500">· {filtered.length}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-2 bg-white">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('सन्दर्भ नं., विवरण वा रोल खोज्नुहोस्...', 'Search ref, summary, or role...')}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as 'ALL' | AuditAction)}
            aria-label="Filter action"
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
          >
            <option value="ALL">{t('सबै गतिविधि', 'All Actions')}</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(ACTION_LABELS[a].ne, ACTION_LABELS[a].en)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-xs border-collapse min-w-[680px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">{t('मिति', 'Date')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('कार्य', 'Action')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('सन्दर्भ', 'Ref')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('विवरण', 'Summary')}</th>
                <th className="px-4 py-2 text-left font-semibold">{t('रोल', 'Role')}</th>
                <th className="px-4 py-2 text-right font-semibold">{t('रकम', 'Amount')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    {t('अहिलेसम्म कुनै अडिट गतिविधि रेकर्ड भएको छैन।', 'No audit events recorded yet.')}
                  </td>
                </tr>
              ) : (
                filtered.map((l) => {
                  const meta = ACTION_LABELS[l.action] ?? { ne: l.action, en: l.action, tone: 'text-slate-700' };
                  return (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">{l.date}</td>
                      <td className={`px-4 py-2.5 font-semibold whitespace-nowrap ${meta.tone}`}>
                        {t(meta.ne, meta.en)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">{l.refNo || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-800">{l.summary}</td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{l.actorRole}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {l.amount > 0 ? formatMoney(l.amount, currency) : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
          <span>
            {t(
              'सुरक्षाका लागि अडिट रेकर्डहरू सम्पादन वा मेटाउन सकिँदैन।',
              'Audit entries are append-only and cannot be edited or deleted.'
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
          >
            {t('बन्द गर्नुहोस्', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
