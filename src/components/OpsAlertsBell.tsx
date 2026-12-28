import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ClipboardList,
  FileCheck2,
  PackageX,
  Repeat,
  Users,
} from 'lucide-react';
import { ROLE_ALLOWED_SHEETS, SheetId, StaffRole } from '../types/erp';
import { useLanguage } from '../context/LanguageContext';

export interface OpsAlertItem {
  id: string;
  sheet: SheetId;
  title: string;
  detail: string;
  tone: 'amber' | 'red' | 'blue';
  icon: 'stock' | 'cheque' | 'recurring' | 'challan' | 'dues';
}

interface OpsAlertsBellProps {
  activeRole: StaffRole;
  alerts: OpsAlertItem[];
  onSelectSheet: (sheet: SheetId) => void;
}

const SEEN_STORAGE_KEY = 'ledgersheet_seen_alerts_v1';

export function OpsAlertsBell({ activeRole, alerts, onSelectSheet }: OpsAlertsBellProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [seenIds, setSeenIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SEEN_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const allowed = useMemo(() => new Set(ROLE_ALLOWED_SHEETS[activeRole]), [activeRole]);
  const visibleAlerts = useMemo(
    () => alerts.filter((a) => allowed.has(a.sheet)),
    [alerts, allowed]
  );

  const unseenCount = useMemo(
    () => visibleAlerts.filter((a) => !seenIds.includes(a.id)).length,
    [visibleAlerts, seenIds]
  );

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const markAllRead = () => {
    const next = Array.from(new Set([...seenIds, ...visibleAlerts.map((a) => a.id)])).slice(-200);
    setSeenIds(next);
    try {
      localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const renderIcon = (kind: OpsAlertItem['icon']) => {
    switch (kind) {
      case 'stock':
        return <PackageX className="w-4 h-4" />;
      case 'cheque':
        return <FileCheck2 className="w-4 h-4" />;
      case 'recurring':
        return <Repeat className="w-4 h-4" />;
      case 'challan':
        return <ClipboardList className="w-4 h-4" />;
      case 'dues':
        return <Users className="w-4 h-4" />;
      default:
        return <AlertTriangle className="w-4 h-4" />;
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
        aria-label={t('सूचनाहरू', 'Operational alerts')}
        title={t('सूचनाहरू', 'Operational alerts')}
      >
        <Bell className="w-4 h-4" />
        {unseenCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center leading-none">
            {unseenCount > 9 ? '9+' : unseenCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              {t('ध्यान दिनुपर्ने', 'Needs Attention')} ({visibleAlerts.length})
            </span>
            {unseenCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#107c41] hover:underline"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {t('सबै पढियो', 'Mark all read')}
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {visibleAlerts.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">
                {t('सबै ठीक छ — कुनै बाँकी सूचना छैन।', 'All clear — no pending operational alerts.')}
              </div>
            ) : (
              visibleAlerts.map((item) => {
                const toneClass =
                  item.tone === 'red'
                    ? 'bg-red-50 text-red-700'
                    : item.tone === 'blue'
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-amber-50 text-amber-700';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSheet(item.sheet);
                      setOpen(false);
                    }}
                    className="w-full px-3.5 py-2.5 flex items-start gap-2.5 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${toneClass}`}>
                      {renderIcon(item.icon)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 leading-snug">
                        {item.detail}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
