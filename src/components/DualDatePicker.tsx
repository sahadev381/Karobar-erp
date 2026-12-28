import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  AD_MONTHS,
  AD_WEEKDAYS_SHORT,
  BS_MONTHS,
  BS_MONTHS_NE,
  BS_WEEKDAYS_SHORT_NE,
  BS_YEAR_MAX,
  BS_YEAR_MIN,
  adToBs,
  bsToAd,
  formatBsCompactNe,
  getAdMonthDays,
  getBsMonthDays,
  getDayOfWeekFromIso,
} from '../lib/nepaliDate';
import { todayIso } from '../types/erp';
import { useLanguage } from '../context/LanguageContext';

interface DualDatePickerProps {
  value: string; // AD ISO YYYY-MM-DD
  onChange: (adIso: string) => void;
  defaultMode?: 'BS' | 'AD';
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  accent?: 'emerald' | 'rose';
  className?: string;
  buttonClassName?: string;
  placeholder?: string;
}

interface GridCell {
  adIso: string;
  primaryDay: number;
  secondaryDay: string;
  isToday: boolean;
  isSelected: boolean;
}

const BS_YEARS = Array.from({ length: BS_YEAR_MAX - BS_YEAR_MIN + 1 }, (_, i) => BS_YEAR_MIN + i);
const AD_YEARS = Array.from({ length: 2034 - 2013 + 1 }, (_, i) => 2013 + i);

export function DualDatePicker({
  value,
  onChange,
  defaultMode = 'BS',
  compact = false,
  disabled = false,
  accent = 'emerald',
  className = '',
  buttonClassName = '',
  placeholder,
}: DualDatePickerProps) {
  const { t } = useLanguage();
  const effectivePlaceholder = placeholder ?? t('मिति छान्नुहोस्', 'Select date');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'BS' | 'AD'>(defaultMode);
  const [pos, setPos] = useState<{ top: number; left: number; isMobile: boolean }>({
    top: 0,
    left: 0,
    isMobile: false,
  });

  const today = todayIso();
  const safeValue = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : today;

  // Calendar view state (both BS and AD stay synced when switching mode)
  const initialBs = adToBs(safeValue) ?? { year: 2083, month: 9, day: 11, monthName: 'Poush' };
  const [bsYear, setBsYear] = useState(initialBs.year);
  const [bsMonth, setBsMonth] = useState(initialBs.month);
  const [adYear, setAdYear] = useState(Number(safeValue.slice(0, 4)) || 2026);
  const [adMonth, setAdMonth] = useState(Number(safeValue.slice(5, 7)) || 12);

  const syncViewToIso = (iso: string) => {
    const bs = adToBs(iso);
    if (bs) {
      setBsYear(bs.year);
      setBsMonth(bs.month);
    }
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      setAdYear(Number(m[1]));
      setAdMonth(Number(m[2]));
    }
  };

  const computePosition = () => {
    if (typeof window === 'undefined') return;
    const isMobile = window.innerWidth < 640;
    if (isMobile || !triggerRef.current) {
      setPos({ top: 0, left: 0, isMobile: true });
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const popW = 312;
    const popH = 382;
    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }
    let top = rect.bottom + 6;
    if (top + popH > window.innerHeight - 12 && rect.top - popH - 6 > 12) {
      top = rect.top - popH - 6;
    }
    setPos({ top, left, isMobile: false });
  };

  const handleOpenToggle = () => {
    if (disabled) return;
    if (!open) {
      syncViewToIso(safeValue);
      computePosition();
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleResize = () => computePosition();
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleResize);
    };
  }, [open]);

  const handleSwitchMode = (nextMode: 'BS' | 'AD') => {
    if (nextMode === mode) return;
    if (nextMode === 'AD') {
      const midIso = bsToAd(bsYear, bsMonth, 15) ?? safeValue;
      setAdYear(Number(midIso.slice(0, 4)));
      setAdMonth(Number(midIso.slice(5, 7)));
    } else {
      const midIso = `${adYear}-${String(adMonth).padStart(2, '0')}-15`;
      const bs = adToBs(midIso);
      if (bs) {
        setBsYear(bs.year);
        setBsMonth(bs.month);
      }
    }
    setMode(nextMode);
  };

  const shiftMonth = (delta: number) => {
    if (mode === 'BS') {
      let y = bsYear;
      let m = bsMonth + delta;
      if (m < 1) {
        m = 12;
        y = Math.max(BS_YEAR_MIN, y - 1);
      } else if (m > 12) {
        m = 1;
        y = Math.min(BS_YEAR_MAX, y + 1);
      }
      setBsYear(y);
      setBsMonth(m);
    } else {
      let y = adYear;
      let m = adMonth + delta;
      if (m < 1) {
        m = 12;
        y = Math.max(2013, y - 1);
      } else if (m > 12) {
        m = 1;
        y = Math.min(2034, y + 1);
      }
      setAdYear(y);
      setAdMonth(m);
    }
  };

  const calendarGrid = useMemo(() => {
    if (mode === 'BS') {
      const firstIso = bsToAd(bsYear, bsMonth, 1);
      const totalDays = getBsMonthDays(bsYear, bsMonth);
      const startDow = firstIso ? getDayOfWeekFromIso(firstIso) : 0;
      const cells: GridCell[] = [];
      for (let d = 1; d <= totalDays; d++) {
        const adIso = bsToAd(bsYear, bsMonth, d) ?? '';
        const adDay = adIso ? Number(adIso.slice(8, 10)) : 0;
        const adMo = adIso ? Number(adIso.slice(5, 7)) : 0;
        cells.push({
          adIso,
          primaryDay: d,
          secondaryDay: adDay === 1 ? `${AD_MONTHS[adMo - 1].slice(0, 3)} 1` : String(adDay),
          isToday: adIso === today,
          isSelected: adIso === safeValue,
        });
      }
      return { startDow, cells, weekdays: BS_WEEKDAYS_SHORT_NE };
    }
    const firstIso = `${adYear}-${String(adMonth).padStart(2, '0')}-01`;
    const totalDays = getAdMonthDays(adYear, adMonth);
    const startDow = getDayOfWeekFromIso(firstIso);
    const cells: GridCell[] = [];
    for (let d = 1; d <= totalDays; d++) {
      const adIso = `${adYear}-${String(adMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const bs = adToBs(adIso);
      cells.push({
        adIso,
        primaryDay: d,
        secondaryDay: bs
          ? bs.day === 1
            ? `${BS_MONTHS[bs.month - 1].slice(0, 3)} 1`
            : String(bs.day)
          : '',
        isToday: adIso === today,
        isSelected: adIso === safeValue,
      });
    }
    return { startDow, cells, weekdays: AD_WEEKDAYS_SHORT };
  }, [mode, bsYear, bsMonth, adYear, adMonth, today, safeValue]);

  const secondaryHeaderRange = useMemo(() => {
    if (calendarGrid.cells.length === 0) return '';
    const first = calendarGrid.cells[0].adIso;
    const last = calendarGrid.cells[calendarGrid.cells.length - 1].adIso;
    if (mode === 'BS') {
      const m1 = AD_MONTHS[Number(first.slice(5, 7)) - 1]?.slice(0, 3);
      const y1 = first.slice(0, 4);
      const m2 = AD_MONTHS[Number(last.slice(5, 7)) - 1]?.slice(0, 3);
      const y2 = last.slice(0, 4);
      if (m1 === m2 && y1 === y2) return `${m1} ${y1}`;
      return y1 === y2 ? `${m1} / ${m2} ${y1}` : `${m1} ${y1} / ${m2} ${y2}`;
    }
    const b1 = adToBs(first);
    const b2 = adToBs(last);
    if (!b1 || !b2) return '';
    const n1 = BS_MONTHS_NE[b1.month - 1];
    const n2 = BS_MONTHS_NE[b2.month - 1];
    if (n1 === n2 && b1.year === b2.year) return `${n1} ${b1.year} BS`;
    return b1.year === b2.year ? `${n1} / ${n2} ${b1.year} BS` : `${n1} ${b1.year} / ${n2} ${b2.year} BS`;
  }, [calendarGrid.cells, mode]);

  const selectedBs = adToBs(safeValue);
  const selectedBsShort = selectedBs
    ? `${selectedBs.year}-${String(selectedBs.month).padStart(2, '0')}-${String(selectedBs.day).padStart(2, '0')} BS`
    : '';
  const accentBg = accent === 'rose' ? 'bg-rose-700 text-white' : 'bg-[#107c41] text-white';
  const accentRing =
    accent === 'rose'
      ? 'focus:border-rose-600 ring-rose-600'
      : 'focus:border-[#107c41] ring-[#107c41]';
  const accentToday =
    accent === 'rose'
      ? 'border-rose-500 text-rose-700'
      : 'border-[#107c41] text-[#107c41]';
  const accentText = accent === 'rose' ? 'text-rose-700' : 'text-[#107c41]';

  const pickDate = (adIso: string) => {
    if (!adIso) return;
    onChange(adIso);
    setOpen(false);
  };

  const popoverContent = (
    <div
      ref={popoverRef}
      style={
        pos.isMobile
          ? undefined
          : { position: 'fixed', top: pos.top, left: pos.left, width: 312, zIndex: 120 }
      }
      className={
        pos.isMobile
          ? 'relative z-[121] w-full max-w-[340px] bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden'
          : 'bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden'
      }
    >
      {/* Top mode switcher */}
      <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="inline-flex p-0.5 bg-slate-200/80 rounded-md text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => handleSwitchMode('BS')}
            className={`px-2.5 py-1 rounded transition-colors ${
              mode === 'BS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            वि.सं. (BS)
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('AD')}
            className={`px-2.5 py-1 rounded transition-colors ${
              mode === 'AD' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ई.सं. (AD)
          </button>
        </div>
        <span className="text-[10.5px] font-medium text-slate-500 truncate">{secondaryHeaderRange}</span>
        {pos.isMobile && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-700"
            aria-label={t('बन्द गर्नुहोस्', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Month & Year controls */}
      <div className="px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
          aria-label={t('अघिल्लो महिना', 'Previous month')}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-1.5 flex-1 justify-center">
          {mode === 'BS' ? (
            <>
              <select
                value={bsMonth}
                onChange={(e) => setBsMonth(Number(e.target.value))}
                className="px-2 py-1 text-xs font-semibold border border-slate-200 rounded-md bg-white focus:outline-none focus:border-[#107c41]"
              >
                {BS_MONTHS_NE.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName} ({BS_MONTHS[idx]})
                  </option>
                ))}
              </select>
              <select
                value={bsYear}
                onChange={(e) => setBsYear(Number(e.target.value))}
                className="px-1.5 py-1 text-xs font-mono font-semibold border border-slate-200 rounded-md bg-white focus:outline-none focus:border-[#107c41]"
              >
                {BS_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <select
                value={adMonth}
                onChange={(e) => setAdMonth(Number(e.target.value))}
                className="px-2 py-1 text-xs font-semibold border border-slate-200 rounded-md bg-white focus:outline-none focus:border-[#107c41]"
              >
                {AD_MONTHS.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>
              <select
                value={adYear}
                onChange={(e) => setAdYear(Number(e.target.value))}
                className="px-1.5 py-1 text-xs font-mono font-semibold border border-slate-200 rounded-md bg-white focus:outline-none focus:border-[#107c41]"
              >
                {AD_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
          aria-label={t('अर्को महिना', 'Next month')}
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Weekday headers */}
      <div className="px-2.5 grid grid-cols-7 gap-0.5 text-center mt-1">
        {calendarGrid.weekdays.map((wd, i) => (
          <div
            key={wd}
            className={`py-1 text-[10px] font-semibold ${
              i === 6 ? 'text-rose-600' : 'text-slate-500'
            }`}
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Day cells */}
      <div className="px-2.5 pb-2.5 grid grid-cols-7 gap-0.5">
        {Array.from({ length: calendarGrid.startDow }).map((_, idx) => (
          <div key={`blank-${idx}`} className="h-9" />
        ))}
        {calendarGrid.cells.map((cell) => {
          const isSaturday = (calendarGrid.startDow + cell.primaryDay - 1) % 7 === 6;
          return (
            <button
              key={cell.adIso}
              type="button"
              onClick={() => pickDate(cell.adIso)}
              className={`h-9 rounded-md flex flex-col items-center justify-center leading-none transition-colors border ${
                cell.isSelected
                  ? `${accentBg} border-transparent font-bold`
                  : cell.isToday
                  ? `${accentToday} bg-emerald-50/40 font-semibold`
                  : 'border-transparent hover:bg-slate-100 text-slate-800'
              }`}
              title={`${formatBsCompactNe(cell.adIso)} · ${cell.adIso} AD`}
            >
              <span
                className={`text-xs font-mono tabular-nums ${
                  !cell.isSelected && isSaturday ? 'text-rose-600' : ''
                }`}
              >
                {cell.primaryDay}
              </span>
              <span
                className={`text-[8.5px] font-mono tabular-nums mt-0.5 ${
                  cell.isSelected ? 'text-white/80' : 'text-slate-400'
                }`}
              >
                {cell.secondaryDay}
              </span>
            </button>
          );
        })}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px]">
        <button
          type="button"
          onClick={() => {
            syncViewToIso(today);
            pickDate(today);
          }}
          className={`font-semibold hover:underline shrink-0 ${accentText}`}
        >
          {t('आज', 'Today')}
        </button>
        <div className="font-mono tabular-nums text-[10px] text-slate-500 text-right truncate">
          {selectedBsShort ? `${selectedBsShort} · ` : ''}
          {safeValue}
        </div>
      </div>
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={handleOpenToggle}
        className={`w-full text-left inline-flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-md hover:border-slate-300 ${accentRing} outline-none disabled:bg-slate-100 disabled:text-slate-400 transition-colors ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
        } ${buttonClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
          {value ? (
            compact ? (
              <span className="font-mono tabular-nums truncate text-slate-800">
                <span className="font-semibold">{selectedBsShort || safeValue}</span>
                <span className="text-slate-400 ml-1">({safeValue})</span>
              </span>
            ) : (
              <span className="flex flex-col leading-tight min-w-0">
                <span className="font-semibold text-slate-900 truncate">
                  {formatBsCompactNe(safeValue)}
                </span>
                <span className="font-mono tabular-nums text-[10px] text-slate-500">
                  {safeValue} AD
                </span>
              </span>
            )
          ) : (
            <span className="text-slate-400">{effectivePlaceholder}</span>
          )}
        </span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          pos.isMobile ? (
            <div className="fixed inset-0 z-[120] bg-slate-900/40 flex items-center justify-center p-4">
              {popoverContent}
            </div>
          ) : (
            popoverContent
          ),
          document.body
        )}
    </div>
  );
}
