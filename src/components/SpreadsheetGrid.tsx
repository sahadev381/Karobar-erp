import { ReactNode, useEffect, useRef, useState } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, Trash2 } from 'lucide-react';
import { colIndexToLetter } from '../lib/formulaEngine';
import { useLanguage } from '../context/LanguageContext';

export interface GridColumn<T> {
  key: string;
  header: string;
  width?: string;
  align?: 'left' | 'right' | 'center';
  mono?: boolean;
  editable?: boolean;
  type?: 'text' | 'number' | 'date' | 'select';
  options?: string[];
  getValue: (row: T) => string | number;
  format?: (value: string | number, row: T) => ReactNode;
  formulaHint?: (rowIndex: number) => string;
  summary?: (rows: T[]) => ReactNode;
}

export interface ActiveCellInfo {
  ref: string;
  label: string;
  value: string;
  editable: boolean;
  formulaHint?: string;
  commit?: (nextValue: string) => void;
}

interface SpreadsheetGridProps<T extends { id: string }> {
  rows: T[];
  columns: GridColumn<T>[];
  onEditCell?: (row: T, columnKey: string, nextValue: string) => Promise<void> | void;
  onDeleteRow?: (row: T) => void;
  rowActions?: (row: T) => ReactNode;
  onActiveCellChange?: (info: ActiveCellInfo | null) => void;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: ReactNode;
  externalEdit?: { rowId: string; colKey: string; value: string } | null;
}

export function SpreadsheetGrid<T extends { id: string }>({
  rows,
  columns,
  onEditCell,
  onDeleteRow,
  rowActions,
  onActiveCellChange,
  emptyTitle,
  emptyDescription,
  emptyAction,
}: SpreadsheetGridProps<T>) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(null);
  const [editing, setEditing] = useState<{ r: number; c: number; draft: string } | null>(null);
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const inputRef = useRef<HTMLInputElement | HTMLSelectElement | null>(null);

  const sortedRows = sort
    ? [...rows].sort((a, b) => {
        const col = columns.find((colDef) => colDef.key === sort.key);
        if (!col) return 0;
        const va = col.getValue(a);
        const vb = col.getValue(b);
        if (typeof va === 'number' && typeof vb === 'number') {
          return sort.dir === 'asc' ? va - vb : vb - va;
        }
        const sa = String(va).toLowerCase();
        const sb = String(vb).toLowerCase();
        return sort.dir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
      })
    : rows;

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      if (inputRef.current instanceof HTMLInputElement && inputRef.current.type !== 'date') {
        inputRef.current.select();
      }
    }
  }, [editing?.r, editing?.c]);

  const commitEdit = (r: number, c: number, draft: string) => {
    const row = sortedRows[r];
    const col = columns[c];
    setEditing(null);
    if (!row || !col || !col.editable || !onEditCell) return;
    const prev = String(col.getValue(row) ?? '');
    if (draft !== prev) {
      onEditCell(row, col.key, draft);
    }
  };

  useEffect(() => {
    if (!onActiveCellChange) return;
    if (!selected || !sortedRows[selected.r] || !columns[selected.c]) {
      onActiveCellChange(null);
      return;
    }
    const row = sortedRows[selected.r];
    const col = columns[selected.c];
    const rawVal = String(col.getValue(row) ?? '');
    const ref = `${colIndexToLetter(selected.c)}${selected.r + 2}`;
    onActiveCellChange({
      ref,
      label: col.header,
      value: rawVal,
      editable: Boolean(col.editable && onEditCell),
      formulaHint: col.formulaHint ? col.formulaHint(selected.r + 2) : undefined,
      commit:
        col.editable && onEditCell
          ? (nextVal: string) => {
              if (nextVal !== rawVal) {
                onEditCell(row, col.key, nextVal);
              }
            }
          : undefined,
    });
  }, [selected, sortedRows, columns, onEditCell, onActiveCellChange]);

  const toggleSort = (key: string) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent, r: number, c: number) => {
    if (editing) return;
    const col = columns[c];
    if (e.key === 'ArrowDown' && r < sortedRows.length - 1) {
      e.preventDefault();
      setSelected({ r: r + 1, c });
    } else if (e.key === 'ArrowUp' && r > 0) {
      e.preventDefault();
      setSelected({ r: r - 1, c });
    } else if (e.key === 'ArrowRight' && c < columns.length - 1) {
      e.preventDefault();
      setSelected({ r, c: c + 1 });
    } else if (e.key === 'ArrowLeft' && c > 0) {
      e.preventDefault();
      setSelected({ r, c: c - 1 });
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const nextC = e.shiftKey ? c - 1 : c + 1;
      if (nextC >= 0 && nextC < columns.length) setSelected({ r, c: nextC });
    } else if ((e.key === 'Enter' || e.key === 'F2') && col?.editable && onEditCell) {
      e.preventDefault();
      setEditing({ r, c, draft: String(col.getValue(sortedRows[r]) ?? '') });
    }
  };

  const hasSummary = columns.some((col) => Boolean(col.summary));
  const hasActionsColumn = Boolean(onDeleteRow || rowActions);

  if (rows.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-white border-t border-slate-200 p-10">
        <div className="text-center max-w-sm">
          <p className="text-sm font-semibold text-slate-900">{emptyTitle}</p>
          <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">{emptyDescription}</p>
          {emptyAction && <div className="mt-5 flex items-center justify-center gap-2">{emptyAction}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto bg-white border-t border-slate-200">
      <table className="w-full min-w-[780px] border-collapse text-[13px]">
        <thead className="sticky top-0 z-10 bg-slate-100">
          {/* Column letter strip like Excel */}
          <tr className="text-[10px] font-mono text-slate-500 select-none">
            <th className="w-10 border-b border-r border-slate-200 bg-slate-100 py-1 font-normal" />
            {columns.map((col, cIdx) => {
              const isColActive = selected?.c === cIdx;
              return (
                <th
                  key={`letter-${col.key}`}
                  className={`border-b border-r border-slate-200 py-1 font-medium text-center ${
                    isColActive ? 'bg-[#e6f4ec] text-[#107c41]' : 'bg-slate-100'
                  }`}
                >
                  {colIndexToLetter(cIdx)}
                </th>
              );
            })}
            {hasActionsColumn && (
              <th className="w-24 border-b border-slate-200 bg-slate-100 py-1 font-normal text-center" />
            )}
          </tr>
          {/* Column header row */}
          <tr className="bg-slate-50 text-slate-700">
            <th className="w-10 border-b border-r border-slate-200 text-center text-[11px] font-mono text-slate-400 font-normal py-2">
              1
            </th>
            {columns.map((col) => {
              const activeSort = sort?.key === col.key ? sort.dir : null;
              return (
                <th
                  key={col.key}
                  style={{ width: col.width }}
                  className={`border-b border-r border-slate-200 px-3 py-2 font-semibold text-xs whitespace-nowrap select-none ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(col.key)}
                    className={`inline-flex items-center gap-1 hover:text-slate-900 transition-colors ${
                      col.align === 'right' ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <span>{col.header}</span>
                    {activeSort === 'asc' ? (
                      <ArrowUp className="w-3 h-3 text-[#107c41]" />
                    ) : activeSort === 'desc' ? (
                      <ArrowDown className="w-3 h-3 text-[#107c41]" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-300" />
                    )}
                  </button>
                </th>
              );
            })}
            {hasActionsColumn && (
              <th className="w-24 border-b border-slate-200 px-2 py-2 text-center text-xs font-semibold text-slate-600 whitespace-nowrap">
                {t('कार्य', 'Actions')}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {sortedRows.map((row, rIdx) => {
            const isRowActive = selected?.r === rIdx;
            return (
              <tr
                key={row.id}
                className="hover:bg-slate-50/70 transition-colors h-9"
              >
                <td
                  className={`w-10 border-r border-slate-200 text-center text-[11px] font-mono select-none ${
                    isRowActive ? 'bg-[#e6f4ec] text-[#107c41] font-semibold' : 'bg-slate-50 text-slate-400'
                  }`}
                >
                  {rIdx + 2}
                </td>
                {columns.map((col, cIdx) => {
                  const isActive = selected?.r === rIdx && selected?.c === cIdx;
                  const isEditing = editing?.r === rIdx && editing?.c === cIdx;
                  const val = col.getValue(row);
                  const display = col.format ? col.format(val, row) : String(val);

                  return (
                    <td
                      key={col.key}
                      tabIndex={0}
                      onFocus={() => setSelected({ r: rIdx, c: cIdx })}
                      onClick={() => setSelected({ r: rIdx, c: cIdx })}
                      onDoubleClick={() => {
                        if (col.editable && onEditCell) {
                          setEditing({ r: rIdx, c: cIdx, draft: String(val ?? '') });
                        }
                      }}
                      onKeyDown={(e) => handleKeyDown(e, rIdx, cIdx)}
                      title={
                        col.editable && onEditCell
                          ? t('सम्पादन गर्न डबल-क्लिक वा Enter थिच्नुहोस्', 'Double-click or press Enter to edit')
                          : undefined
                      }
                      className={`border-r border-slate-200 px-3 py-1.5 outline-none whitespace-nowrap max-w-[280px] truncate ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                      } ${col.mono ? 'font-mono tabular-nums text-[12.5px]' : ''} ${
                        isActive ? 'ring-2 ring-inset ring-[#107c41] bg-[#e6f4ec]/40' : ''
                      } ${col.editable && onEditCell ? 'cursor-cell' : 'cursor-default'}`}
                    >
                      {isEditing ? (
                        col.type === 'select' && col.options ? (
                          <select
                            ref={(el) => {
                              inputRef.current = el;
                            }}
                            value={editing.draft}
                            onChange={(e) => commitEdit(rIdx, cIdx, e.target.value)}
                            onBlur={() => setEditing(null)}
                            className="w-full h-7 -mx-1 px-1 bg-white text-slate-900 text-[12.5px] outline-none border border-[#107c41] rounded-sm"
                          >
                            {col.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            ref={(el) => {
                              inputRef.current = el;
                            }}
                            type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                            step={col.type === 'number' ? 'any' : undefined}
                            value={editing.draft}
                            onChange={(e) => setEditing({ r: rIdx, c: cIdx, draft: e.target.value })}
                            onBlur={() => commitEdit(rIdx, cIdx, editing.draft)}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') {
                                commitEdit(rIdx, cIdx, editing.draft);
                                if (rIdx < sortedRows.length - 1) setSelected({ r: rIdx + 1, c: cIdx });
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                commitEdit(rIdx, cIdx, editing.draft);
                                if (cIdx < columns.length - 1) setSelected({ r: rIdx, c: cIdx + 1 });
                              } else if (e.key === 'Escape') {
                                setEditing(null);
                              }
                            }}
                            className={`w-full h-7 -mx-1 px-1.5 bg-white text-slate-900 text-[12.5px] outline-none ${
                              col.align === 'right' ? 'text-right font-mono tabular-nums' : ''
                            }`}
                          />
                        )
                      ) : (
                        display
                      )}
                    </td>
                  );
                })}
                {hasActionsColumn && (
                  <td className="px-2 py-1 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {rowActions && rowActions(row)}
                      {onDeleteRow && (
                        <button
                          type="button"
                          onClick={() => onDeleteRow(row)}
                          aria-label={t('पङ्क्ति हटाउनुहोस्', 'Delete row')}
                          title={t('पङ्क्ति हटाउनुहोस्', 'Delete row')}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        {hasSummary && (
          <tfoot className="sticky bottom-0 z-10 bg-slate-100 border-t-2 border-slate-300 font-semibold text-slate-900">
            <tr className="h-9">
              <td className="border-r border-slate-200 text-center text-[11px] font-mono text-slate-500">Σ</td>
              {columns.map((col) => (
                <td
                  key={`sum-${col.key}`}
                  className={`border-r border-slate-200 px-3 py-1.5 whitespace-nowrap ${
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                  } ${col.mono ? 'font-mono tabular-nums text-[12.5px]' : 'text-xs'}`}
                >
                  {col.summary ? col.summary(sortedRows) : ''}
                </td>
              ))}
              {hasActionsColumn && <td className="px-2 py-1.5" />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
