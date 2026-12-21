import { ErpMetrics } from '../types/erp';

export function colIndexToLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function parseCellRef(ref: string): { col: number; row: number } | null {
  const m = ref.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!m) return null;
  const col = letterToColIndex(m[1]);
  const row = parseInt(m[2], 10);
  if (Number.isNaN(col) || Number.isNaN(row) || row < 1) return null;
  return { col, row };
}

export function makeCellKey(col: number, row: number): string {
  return `${colIndexToLetter(col)}${row}`;
}

function toNumber(value: string | number | boolean | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value == null) return 0;
  const cleaned = String(value).replace(/(NRS|NPR|Rs\.?)/gi, '').replace(/[,\s%]/g, '');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export interface EvalContext {
  getCellRaw: (cellKey: string) => string;
  metrics?: ErpMetrics;
}

function expandRange(rangeStr: string): string[] {
  const parts = rangeStr.split(':');
  if (parts.length !== 2) return [rangeStr.trim().toUpperCase()];
  const start = parseCellRef(parts[0]);
  const end = parseCellRef(parts[1]);
  if (!start || !end) return [];
  const minCol = Math.min(start.col, end.col);
  const maxCol = Math.max(start.col, end.col);
  const minRow = Math.min(start.row, end.row);
  const maxRow = Math.max(start.row, end.row);
  const refs: string[] = [];
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      refs.push(makeCellKey(c, r));
      if (refs.length > 500) return refs;
    }
  }
  return refs;
}

function splitArgs(argsStr: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let current = '';
  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === '(' && !inQuotes) {
      depth++;
      current += ch;
    } else if (ch === ')' && !inQuotes) {
      depth--;
      current += ch;
    } else if (ch === ',' && depth === 0 && !inQuotes) {
      args.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') args.push(current.trim());
  return args;
}

const NAMED_METRICS: Record<string, (m: ErpMetrics) => number> = {
  REVENUE: (m) => m.totalRevenue,
  COGS: (m) => m.totalCogs,
  GROSS_PROFIT: (m) => m.totalGrossProfit,
  GROSS_MARGIN: (m) => m.grossMarginPct,
  EXPENSES: (m) => m.totalExpenses,
  NET_PROFIT: (m) => m.netProfit,
  STOCK_VALUE: (m) => m.inventoryCostValue,
  RETAIL_VALUE: (m) => m.inventoryRetailValue,
  TOTAL_UNITS: (m) => m.totalUnits,
  SKU_COUNT: (m) => m.skuCount,
  LOW_STOCK: (m) => m.lowStockCount,
  OUT_OF_STOCK: (m) => m.outOfStockCount,
  PURCHASES: (m) => m.totalPurchases,
  RECEIVABLES: (m) => m.receivables,
  PAYABLES: (m) => m.payables,
  SALES_COUNT: (m) => m.activeSalesCount,
};

export const ERP_FORMULA_TOKENS = Object.keys(NAMED_METRICS);

function safeArithmeticEval(expr: string): number | string {
  // Strictly allow digits, decimals, arithmetic ops, whitespace, parens, comparison
  const sanitized = expr.trim();
  if (!/^[0-9+\-*/().\s<>=!]+$/.test(sanitized)) {
    return '#VALUE!';
  }
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function(`"use strict"; return (${sanitized});`);
    const res = fn();
    if (typeof res === 'boolean') return res ? 'TRUE' : 'FALSE';
    if (typeof res !== 'number' || !Number.isFinite(res)) return '#DIV/0!';
    return Math.round(res * 10000) / 10000;
  } catch {
    return '#ERROR!';
  }
}

export function evaluateCell(
  raw: string,
  ctx: EvalContext,
  visited: Set<string> = new Set()
): string | number {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('=')) return raw;

  const expr = trimmed.slice(1).trim();
  if (!expr) return '';

  try {
    // Direct named ERP metric reference (e.g. =REVENUE)
    const upperExpr = expr.toUpperCase();
    if (ctx.metrics && upperExpr in NAMED_METRICS) {
      return Math.round(NAMED_METRICS[upperExpr](ctx.metrics) * 100) / 100;
    }

    const resolveRef = (key: string): number => {
      const upper = key.toUpperCase();
      if (ctx.metrics && upper in NAMED_METRICS) {
        return NAMED_METRICS[upper](ctx.metrics);
      }
      if (visited.has(upper)) throw new Error('CIRCULAR');
      const nextVisited = new Set(visited);
      nextVisited.add(upper);
      const cellRaw = ctx.getCellRaw(upper);
      if (!cellRaw) return 0;
      const val = evaluateCell(cellRaw, ctx, nextVisited);
      return toNumber(val);
    };

    const evalArgValues = (arg: string): number[] => {
      const t = arg.trim();
      if (t.includes(':') && /^[A-Za-z]+\d+:[A-Za-z]+\d+$/.test(t)) {
        return expandRange(t).map((k) => resolveRef(k));
      }
      const val = evaluateCell(`=${t}`, ctx, visited);
      return [toNumber(val)];
    };

    // Function match: FUNC(...)
    const funcMatch = expr.match(/^([A-Za-z_]+)\(([\s\S]*)\)$/);
    if (funcMatch) {
      const fnName = funcMatch[1].toUpperCase();
      const args = splitArgs(funcMatch[2]);

      if (fnName === 'SUM') {
        const vals = args.flatMap(evalArgValues);
        return Math.round(vals.reduce((a, b) => a + b, 0) * 10000) / 10000;
      }
      if (fnName === 'AVERAGE' || fnName === 'AVG') {
        const vals = args.flatMap(evalArgValues);
        if (vals.length === 0) return 0;
        return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10000) / 10000;
      }
      if (fnName === 'MIN') {
        const vals = args.flatMap(evalArgValues);
        return vals.length ? Math.min(...vals) : 0;
      }
      if (fnName === 'MAX') {
        const vals = args.flatMap(evalArgValues);
        return vals.length ? Math.max(...vals) : 0;
      }
      if (fnName === 'COUNT') {
        const vals = args.flatMap((a) => {
          const t = a.trim();
          if (t.includes(':') && /^[A-Za-z]+\d+:[A-Za-z]+\d+$/.test(t)) {
            return expandRange(t)
              .map((k) => ctx.getCellRaw(k))
              .filter((r) => r.trim() !== '' && !Number.isNaN(Number(r.replace(/(NRS|NPR|Rs\.?)/gi, '').replace(/[,\s]/g, ''))));
          }
          return t !== '' ? [t] : [];
        });
        return vals.length;
      }
      if (fnName === 'ROUND') {
        const n = toNumber(evaluateCell(`=${args[0] ?? '0'}`, ctx, visited));
        const d = Math.max(0, Math.min(6, Math.round(toNumber(evaluateCell(`=${args[1] ?? '0'}`, ctx, visited)))));
        const factor = Math.pow(10, d);
        return Math.round(n * factor) / factor;
      }
      if (fnName === 'ABS') {
        return Math.abs(toNumber(evaluateCell(`=${args[0] ?? '0'}`, ctx, visited)));
      }
      if (fnName === 'IF') {
        if (args.length < 2) return '#VALUE!';
        const cond = evaluateCell(`=${args[0]}`, ctx, visited);
        const truthy = cond === 'TRUE' || (typeof cond === 'number' && cond !== 0) || (typeof cond === 'string' && cond.toLowerCase() === 'true');
        const branch = truthy ? args[1] : args[2] ?? '';
        const trimmedBranch = branch.trim();
        if (trimmedBranch.startsWith('"') && trimmedBranch.endsWith('"')) {
          return trimmedBranch.slice(1, -1);
        }
        return evaluateCell(`=${trimmedBranch}`, ctx, visited);
      }
    }

    // Substitute nested functions inside arithmetic expressions
    let substituted = expr;
    // Named ERP tokens first
    if (ctx.metrics) {
      for (const token of ERP_FORMULA_TOKENS) {
        const re = new RegExp(`\\b${token}\\b`, 'gi');
        substituted = substituted.replace(re, () => String(NAMED_METRICS[token](ctx.metrics!)));
      }
    }
    // Cell references
    substituted = substituted.replace(/\b([A-Za-z]+\d+)\b/g, (match) => {
      return String(resolveRef(match));
    });
    // Single "=" comparisons converted to "===" for safe JS eval
    substituted = substituted.replace(/(?<![=!<>])=(?!=)/g, '===');

    return safeArithmeticEval(substituted);
  } catch (err) {
    if (err instanceof Error && err.message === 'CIRCULAR') return '#REF!';
    return '#ERROR!';
  }
}
