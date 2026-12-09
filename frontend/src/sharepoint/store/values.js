// Value helpers shared by every store: type coercion and filtering.
import { TABLES } from '../schema';

export const colType = (table, col) => (col === 'id' ? 'num' : TABLES[table]?.cols[col]);

// Turn any incoming value into what the column stores.
export function coerceValue(type, v) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return type === 't' || type === 'n' ? (v === '' ? '' : null) : null;
  switch (type) {
    case 'num': { const n = Number(v); return Number.isFinite(n) ? n : null; }
    case 'b': return v === true || v === 'true' || Number(v) === 1 ? 1 : 0;
    case 'd': {
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      const s = String(v);
      return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
    }
    case 'dt': return v instanceof Date ? v.toISOString() : String(v);
    case 't': { const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return s.slice(0, 255); }
    case 'n': return typeof v === 'object' ? JSON.stringify(v) : String(v);
    default: return v;
  }
}

// Keep only known columns, coerced. Unknown keys are dropped silently,
// just like an INSERT that lists its columns.
export function coerceRow(table, row) {
  const out = {};
  const cols = TABLES[table].cols;
  for (const [k, v] of Object.entries(row || {})) {
    if (k === 'id' || !(k in cols)) continue;
    const c = coerceValue(cols[k], v);
    if (c !== undefined) out[k] = c;
  }
  return out;
}

export function withDefaults(table, row) {
  const def = TABLES[table].defaults || {};
  const out = {};
  for (const col of Object.keys(TABLES[table].cols)) out[col] = null;
  return { ...out, ...def, ...row };
}

// where: { col: value }  → equality
//        { col: [a, b] } → any of
// null matches empty cells.
export function normaliseWhere(table, where = {}) {
  const out = {};
  for (const [k, v] of Object.entries(where)) {
    if (v === undefined) continue;
    const t = colType(table, k);
    if (!t) throw new Error(`Unknown column ${table}.${k}`);
    out[k] = Array.isArray(v) ? v.map((x) => coerceValue(t, x)) : coerceValue(t, v);
  }
  return out;
}

export function matches(row, where) {
  for (const [k, v] of Object.entries(where)) {
    const cell = row[k] === undefined ? null : row[k];
    if (Array.isArray(v)) { if (!v.some((x) => x === cell)) return false; }
    else if (v === null) { if (cell !== null && cell !== '') return false; }
    else if (cell !== v) return false;
  }
  return true;
}

export function sortRows(rows, orderBy, desc) {
  if (!orderBy) return rows;
  const keys = Array.isArray(orderBy) ? orderBy : [orderBy];
  const dir = desc ? -1 : 1;
  return rows.sort((a, b) => {
    for (const k of keys) {
      const x = a[k], y = b[k];
      if (x === y) continue;
      if (x === null || x === undefined) return -1 * dir;
      if (y === null || y === undefined) return 1 * dir;
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
      return String(x).localeCompare(String(y)) * dir;
    }
    return 0;
  });
}
