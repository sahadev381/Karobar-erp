import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff, CloudUpload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface OfflineIndicatorProps {
  pendingCount?: number;
  syncing?: boolean;
  onSyncNow?: () => void;
}

export function OfflineIndicator({
  pendingCount = 0,
  syncing = false,
  onSyncNow,
}: OfflineIndicatorProps) {
  const { t } = useLanguage();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline && pendingCount === 0 && !syncing) return null;

  if (!isOnline) {
    return (
      <div
        role="status"
        className="no-print fixed bottom-20 lg:bottom-4 left-4 z-[60] inline-flex items-center gap-2 bg-amber-600 text-white px-3 py-2 rounded-md text-xs font-medium shadow-lg"
      >
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>
          {t('अफलाइन मोड', 'Offline Mode')}
          {pendingCount > 0
            ? ` · ${t(`${pendingCount} बिल सिंक बाँकी`, `${pendingCount} bill(s) pending sync`)}`
            : ` — ${t('बिल लोकलमा सेभ हुन्छ', 'Bills save locally')}`}
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="no-print fixed bottom-20 lg:bottom-4 left-4 z-[60] inline-flex items-center gap-2.5 bg-slate-900 text-white px-3 py-2 rounded-md text-xs font-medium shadow-lg"
    >
      {syncing ? (
        <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin text-emerald-400" />
      ) : (
        <CloudUpload className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
      )}
      <span className="tabular-nums">
        {syncing
          ? t(`अफलाइन बिल सिंक हुँदैछ (${pendingCount})...`, `Syncing offline bills (${pendingCount})...`)
          : t(`${pendingCount} अफलाइन बिल सिंक बाँकी`, `${pendingCount} offline bill(s) pending sync`)}
      </span>
      {!syncing && onSyncNow && (
        <button
          type="button"
          onClick={onSyncNow}
          className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors"
        >
          {t('सिंक', 'Sync')}
        </button>
      )}
    </div>
  );
}
