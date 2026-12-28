import { useEffect, useState } from 'react';
import { Delete, Lock, X } from 'lucide-react';
import { StaffRole } from '../types/erp';
import { verifyRolePin } from '../lib/pinLock';
import { useLanguage } from '../context/LanguageContext';

interface RolePinModalProps {
  targetRole: StaffRole;
  expectedHash: string;
  onSuccess: () => void;
  onClose: () => void;
}

export function RolePinModal({ targetRole, expectedHash, onSuccess, onClose }: RolePinModalProps) {
  const { t } = useLanguage();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const tryVerify = async (value: string) => {
    if (value.length !== 4 || checking) return;
    setChecking(true);
    setError('');
    try {
      const ok = await verifyRolePin(value, expectedHash);
      if (ok) {
        onSuccess();
      } else {
        setError(t('गलत PIN — फेरि प्रयास गर्नुहोस्।', 'Incorrect PIN — please try again.'));
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  const pushDigit = (d: string) => {
    if (pin.length >= 4 || checking) return;
    const next = `${pin}${d}`;
    setPin(next);
    setError('');
    if (next.length === 4) {
      void tryVerify(next);
    }
  };

  const popDigit = () => {
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (/^\d$/.test(e.key)) {
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        popDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-xs shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <Lock className="w-4 h-4 text-[#107c41]" />
            <span>
              {t(`${targetRole} अनलक PIN`, `Unlock ${targetRole} View`)}
            </span>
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

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 text-center">
            {t(
              'सुरक्षाका लागि ४-अंकको PIN प्रविष्ट गर्नुहोस्।',
              'Enter your 4-digit PIN to switch to this role.'
            )}
          </p>

          <div className="flex items-center justify-center gap-3">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full border-2 transition-colors ${
                  idx < pin.length
                    ? 'bg-[#107c41] border-[#107c41]'
                    : 'bg-white border-slate-300'
                }`}
              />
            ))}
          </div>

          {error && (
            <p className="text-[11px] text-center font-medium text-red-600">{error}</p>
          )}

          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pushDigit(d)}
                className="min-h-[48px] text-base font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 rounded-md"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] text-xs font-medium text-slate-600 hover:bg-slate-100 border border-slate-200 rounded-md"
            >
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={() => pushDigit('0')}
              className="min-h-[48px] text-base font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 rounded-md"
            >
              0
            </button>
            <button
              type="button"
              onClick={popDigit}
              aria-label="Backspace"
              className="min-h-[48px] flex items-center justify-center text-slate-600 hover:bg-slate-100 border border-slate-200 rounded-md"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
