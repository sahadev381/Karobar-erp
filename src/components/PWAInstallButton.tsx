import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#107c41] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-emerald-200 rounded-md transition-colors whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'इन्स्टल' : 'एप इन्स्टल गर्नुहोस्'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 ${className}`}
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span>{compact ? 'इन्स्टल' : 'होम स्क्रिनमा थप्नुहोस्'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-lg max-w-sm w-full shadow-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">iPhone / iPad मा इन्स्टल गर्ने तरिका</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-600 space-y-2 leading-relaxed list-decimal list-inside">
                <li>
                  Safari को तल रहेको <strong>Share</strong> बटन थिच्नुहोस्।
                </li>
                <li>
                  तल स्क्रोल गरेर <strong>Add to Home Screen</strong> छान्नुहोस्।
                </li>
                <li>
                  <strong>Add</strong> थिचेपछि LedgerSheet एप जस्तै खुल्नेछ।
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
              >
                बुझें
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
