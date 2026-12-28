import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Info } from 'lucide-react';
import { ErpMetrics, ScratchCell } from '../types/erp';
import {
  ERP_FORMULA_TOKENS,
  colIndexToLetter,
  evaluateCell,
  makeCellKey,
} from '../lib/formulaEngine';
import { exportSheetFile } from '../lib/excelIO';
import { useLanguage } from '../context/LanguageContext';

const NUM_COLS = 8; // A..H
const NUM_ROWS = 22;

const DEFAULT_MODEL: Record<string, string> = {
  A1: 'Monthly Shop P&L Calculator',
  A3: 'Metric',
  B3: 'Formula / Value',
  C3: 'Notes',
  A4: 'Total Revenue',
  B4: '=REVENUE',
  C4: 'Live from Sales sheet',
  A5: 'Cost of Goods Sold',
  B5: '=COGS',
  C5: 'Active sales unit cost',
  A6: 'Gross Profit',
  B6: '=B4-B5',
  C6: 'Revenue minus COGS',
  A7: 'Operating Expenses',
  B7: '=EXPENSES',
  C7: 'Live from Expenses sheet',
  A8: 'Net Profit',
  B8: '=B6-B7',
  C8: 'Bottom line',
  A9: 'Gross Margin (%)',
  B9: '=IF(B4>0,ROUND((B6/B4)*100,1),0)',
  C9: 'Percent of revenue',
  A11: 'Inventory Cost Value',
  B11: '=STOCK_VALUE',
  C11: 'On-hand stock at cost',
  A12: 'Potential Retail Value',
  B12: '=RETAIL_VALUE',
  C12: 'On-hand stock at sell price',
  A13: 'Potential Upside',
  B13: '=B12-B11',
  C13: 'Unrealized margin',
  A15: 'Break-Even Target Test',
  B15: '=ROUND(B7/IF(B9>0,B9/100,0.4),2)',
  C15: 'Sales needed to cover expenses',
};

interface FormulaSheetProps {
  cells: ScratchCell[];
  metrics: ErpMetrics;
  onSaveCell: (cellKey: string, row: number, col: number, raw: string, existsAlready: boolean) => Promise<void>;
}

export function FormulaSheet({ cells, metrics, onSaveCell }: FormulaSheetProps) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 4, c: 1 });
  const [editing, setEditing] = useState(false);
  const [formulaInput, setFormulaInput] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const savedMap = useMemo(() => {
    const m = new Map<string, ScratchCell>();
    for (const c of cells) m.set(c.id.toUpperCase(), c);
    return m;
  }, [cells]);

  const getCellRaw = (key: string): string => {
    const k = key.toUpperCase();
    const saved = savedMap.get(k);
    if (saved) return saved.raw;
    if (cells.length === 0 && k in DEFAULT_MODEL) return DEFAULT_MODEL[k];
    return '';
  };

  const activeKey = makeCellKey(selected.c, selected.r);
  const activeRaw = getCellRaw(activeKey);

  useEffect(() => {
    setFormulaInput(activeRaw);
  }, [activeKey, activeRaw]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
    }
  }, [editing, selected.r, selected.c]);

  const evalCtx = useMemo(
    () => ({
      getCellRaw: (k: string) => getCellRaw(k),
      metrics,
    }),
    [savedMap, cells.length, metrics]
  );

  const commit = async (nextVal: string, r = selected.r, c = selected.c) => {
    const key = makeCellKey(c, r);
    const exists = savedMap.has(key);
    setEditing(false);
    if (nextVal !== getCellRaw(key)) {
      await onSaveCell(key, r, c, nextVal, exists);
    }
  };

  const handleLoadTemplate = async () => {
    const entries = Object.entries(DEFAULT_MODEL);
    for (const [k, raw] of entries) {
      const colLetter = k.replace(/\d+/g, '');
      const rowNum = Number(k.replace(/[A-Z]+/g, ''));
      const colNum = colLetter.charCodeAt(0) - 65;
      await onSaveCell(k, rowNum, colNum, raw, savedMap.has(k));
    }
  };

  const handleExport = () => {
    const headers = Array.from({ length: NUM_COLS }, (_, c) => colIndexToLetter(c));
    const rows = Array.from({ length: NUM_ROWS }, (_, ri) => {
      const r = ri + 1;
      return headers.map((_, c) => {
        const raw = getCellRaw(makeCellKey(c, r));
        if (!raw) return '';
        const val = evaluateCell(raw, evalCtx);
        return typeof val === 'number' ? val : String(val);
      });
    });
    exportSheetFile('Formula_Sheet', headers, rows, 'xlsx');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Live Formula Bar */}
      <div className="h-10 shrink-0 bg-white border-b border-slate-200 px-3 flex items-center gap-2 text-xs">
        <div className="w-12 h-6 border border-slate-200 rounded bg-slate-50 flex items-center justify-center font-mono font-semibold text-slate-800 shrink-0">
          {activeKey}
        </div>
        <span className="font-mono italic text-slate-400 px-1 select-none shrink-0">fx</span>
        <input
          type="text"
          value={formulaInput}
          onChange={(e) => setFormulaInput(e.target.value)}
          placeholder={t(
            'टेक्स्ट, संख्या वा सूत्र लेख्नुहोस् जस्तै =SUM(B4:B6) वा =NET_PROFIT',
            'Type text, number, or formula like =SUM(B4:B6) or =NET_PROFIT'
          )}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit(formulaInput);
            } else if (e.key === 'Escape') {
              setFormulaInput(activeRaw);
            }
          }}
          onBlur={() => {
            if (formulaInput !== activeRaw) commit(formulaInput);
          }}
          className="flex-1 h-7 px-2.5 font-mono text-xs bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#107c41] rounded outline-none"
        />
        <button
          type="button"
          onClick={() => setShowHelp((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
        >
          <Info className="w-3.5 h-3.5" />
          {t('सूत्रहरू', 'Functions')}
        </button>
        {cells.length > 0 && (
          <button
            type="button"
            onClick={handleLoadTemplate}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 hidden sm:inline-block"
          >
            {t('P&L मोडेल रिसेट', 'Reset P&L Model')}
          </button>
        )}
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          .xlsx
        </button>
      </div>

      {showHelp && (
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 text-xs text-slate-700 flex flex-wrap gap-x-6 gap-y-2">
          <div>
            <span className="font-semibold text-slate-900">{t('सूत्रहरू: ', 'Functions: ')}</span>
            <span className="font-mono text-[11px]">SUM, AVERAGE, MIN, MAX, COUNT, ROUND, ABS, IF</span>
          </div>
          <div>
            <span className="font-semibold text-slate-900">{t('लाइभ पसल टोकन: ', 'Live Shop Tokens: ')}</span>
            <span className="font-mono text-[11px]">{ERP_FORMULA_TOKENS.join(', ')}</span>
          </div>
          <div>
            <span className="font-semibold text-slate-900">{t('उदाहरण: ', 'Example: ')}</span>
            <span className="font-mono text-[11px]">=IF(NET_PROFIT&gt;0,&quot;Profitable&quot;,&quot;Loss&quot;)</span>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-auto">
        <table className="w-full min-w-[820px] border-collapse table-fixed text-xs">
          <thead className="sticky top-0 z-10 bg-slate-100">
            <tr>
              <th className="w-10 border-b border-r border-slate-200 bg-slate-100 py-1.5" />
              {Array.from({ length: NUM_COLS }, (_, c) => (
                <th
                  key={c}
                  className={`border-b border-r border-slate-200 py-1.5 font-mono font-medium text-center ${
                    selected.c === c ? 'bg-[#e6f4ec] text-[#107c41]' : 'text-slate-600'
                  } ${c === 0 ? 'w-52' : c === 2 ? 'w-56' : 'w-32'}`}
                >
                  {colIndexToLetter(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: NUM_ROWS }, (_, ri) => {
              const r = ri + 1;
              return (
                <tr key={r} className="h-8">
                  <td
                    className={`border-b border-r border-slate-200 text-center font-mono text-[11px] select-none ${
                      selected.r === r ? 'bg-[#e6f4ec] text-[#107c41] font-semibold' : 'bg-slate-50 text-slate-400'
                    }`}
                  >
                    {r}
                  </td>
                  {Array.from({ length: NUM_COLS }, (_, c) => {
                    const key = makeCellKey(c, r);
                    const raw = getCellRaw(key);
                    const evaluated = raw ? evaluateCell(raw, evalCtx) : '';
                    const isFormula = raw.trim().startsWith('=');
                    const isNumber = typeof evaluated === 'number';
                    const isActive = selected.r === r && selected.c === c;
                    const isTitleRow = r === 1 && c === 0 && raw;
                    const isHeaderRow = r === 3 && raw;

                    return (
                      <td
                        key={key}
                        tabIndex={0}
                        onClick={() => {
                          setSelected({ r, c });
                          setEditing(false);
                        }}
                        onDoubleClick={() => {
                          setSelected({ r, c });
                          setEditing(true);
                        }}
                        onKeyDown={(e) => {
                          if (editing) return;
                          if (e.key === 'ArrowDown' && r < NUM_ROWS) {
                            e.preventDefault();
                            setSelected({ r: r + 1, c });
                          } else if (e.key === 'ArrowUp' && r > 1) {
                            e.preventDefault();
                            setSelected({ r: r - 1, c });
                          } else if (e.key === 'ArrowRight' && c < NUM_COLS - 1) {
                            e.preventDefault();
                            setSelected({ r, c: c + 1 });
                          } else if (e.key === 'ArrowLeft' && c > 0) {
                            e.preventDefault();
                            setSelected({ r, c: c - 1 });
                          } else if (e.key === 'Enter' || e.key === 'F2') {
                            e.preventDefault();
                            setEditing(true);
                          } else if (e.key === 'Delete' || e.key === 'Backspace') {
                            e.preventDefault();
                            commit('', r, c);
                          }
                        }}
                        className={`border-b border-r border-slate-200 px-2.5 py-1 outline-none truncate cursor-cell ${
                          isActive ? 'ring-2 ring-inset ring-[#107c41] bg-[#e6f4ec]/35' : ''
                        } ${isNumber ? 'text-right font-mono tabular-nums' : 'text-left'} ${
                          isTitleRow ? 'font-bold text-slate-900' : isHeaderRow ? 'font-semibold bg-slate-50 text-slate-700' : 'text-slate-800'
                        } ${isFormula && typeof evaluated === 'string' && evaluated.startsWith('#') ? 'text-red-600 font-mono' : ''}`}
                      >
                        {isActive && editing ? (
                          <input
                            ref={inputRef}
                            type="text"
                            value={formulaInput}
                            onChange={(e) => setFormulaInput(e.target.value)}
                            onBlur={() => commit(formulaInput, r, c)}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') {
                                commit(formulaInput, r, c);
                                if (r < NUM_ROWS) setSelected({ r: r + 1, c });
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                commit(formulaInput, r, c);
                                if (c < NUM_COLS - 1) setSelected({ r, c: c + 1 });
                              } else if (e.key === 'Escape') {
                                setFormulaInput(activeRaw);
                                setEditing(false);
                              }
                            }}
                            className="w-full h-6 -mx-1 px-1 bg-white font-mono text-xs outline-none"
                          />
                        ) : typeof evaluated === 'number' ? (
                          evaluated.toLocaleString(undefined, { maximumFractionDigits: 2 })
                        ) : (
                          String(evaluated)
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
