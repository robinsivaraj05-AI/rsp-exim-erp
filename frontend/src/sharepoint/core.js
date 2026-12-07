// Shared helpers for the in-browser API handlers: responses, errors, dates,
// and a few database conveniences on top of the active store.
import { syncStaff } from './staffDirectory';

// ── Responses (same shapes as backend/src/utils/helpers.js) ─────────────────
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

// "Style 2": res.json(successResponse(obj, msg))
export function ok(data, message) {
  const msg = typeof message === 'string' ? message : 'Success';
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (Array.isArray(data.data)) return { success: true, message: msg, ...data };
    return { success: true, message: msg, data };
  }
  return { success: true, message: msg, data };
}
// "Style 1": successResponse(res, data, message, status)
export const ok1 = (data, message = 'Success') => ({ success: true, message, data });
// Response with a non-200 status code
export const created = (body) => ({ __status: 201, ...body });

export const paginationMeta = (total, page, limit) => ({
  total, page: parseInt(page, 10), limit: parseInt(limit, 10), totalPages: Math.ceil(total / limit),
});
export function paginate(rows, page = 1, limit = 20) {
  const p = parseInt(page, 10) || 1, l = parseInt(limit, 10) || 20;
  return { data: rows.slice((p - 1) * l, p * l), pagination: paginationMeta(rows.length, p, l) };
}

// ── Dates (always plain 'YYYY-MM-DD' text, no time zone surprises) ──────────
const pad = (n) => String(n).padStart(2, '0');
export const nowIso = () => new Date().toISOString();
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const currentYear = () => new Date().getFullYear();
export const toDate = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const fmtDate = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return fmtDate(d); };
export const dayOfWeek = (s) => toDate(s).getUTCDay();
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
export function dateRange(start, end) {
  const out = [];
  for (let d = String(start).slice(0, 10); d <= String(end).slice(0, 10); d = addDays(d, 1)) out.push(d);
  return out;
}
export function monthsBetween(start, end) {
  const out = [];
  let [y, m] = String(start).slice(0, 7).split('-').map(Number);
  const last = String(end).slice(0, 7);
  for (let guard = 0; guard < 240; guard++) {
    const key = `${y}-${pad(m)}`;
    out.push(key);
    if (key >= last) break;
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

// ── Numbers ─────────────────────────────────────────────────────────────────
export const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
export const round2 = (v) => parseFloat(Number(v).toFixed(2));
export const sum = (rows, col) => rows.reduce((s, r) => s + num(r[col]), 0);

// ── Text search like SQL LIKE '%x%' ─────────────────────────────────────────
export const like = (value, q) => value != null && String(value).toLowerCase().includes(String(q).toLowerCase());

// Run async jobs a few at a time (SharePoint copes better than with 100 at once)
export async function parallel(items, fn, limit = 6) {
  const results = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; results[k] = await fn(items[k], k); }
  });
  await Promise.all(workers);
  return results;
}

export const byId = (rows, key = 'id') => new Map(rows.map((r) => [r[key], r]));

// ── Database helpers bound to a store ───────────────────────────────────────
export function makeDb(store) {
  const db = {
    store,
    all: (t, where, opts) => store.select(t, where, opts),
    async one(t, where) {
      if (typeof where !== 'object') return store.get(t, where);
      return (await store.select(t, where))[0] || null;
    },
    get: (t, id) => store.get(t, id),
    async insert(t, row) {
      const r = await store.insert(t, row);
      if (t === 'employees') await syncStaff(store, r);
      return r;
    },
    async update(t, id, patch) {
      const r = await store.update(t, id, patch);
      if (t === 'employees') await syncStaff(store, await store.get(t, id));
      return r;
    },
    remove: (t, id) => store.remove(t, id),
    async removeWhere(t, where) {
      const rows = await store.select(t, where);
      await parallel(rows, (r) => store.remove(t, r.id));
      return rows.length;
    },
    // INSERT ... ON DUPLICATE KEY UPDATE
    async upsert(t, key, insertValues, updateValues = insertValues) {
      const existing = (await store.select(t, key))[0];
      if (existing) { await store.update(t, existing.id, updateValues); return { ...existing, ...updateValues }; }
      return store.insert(t, { ...key, ...insertValues });
    },
    // generateDocNumber('LVE') → 'LVE-00001'
    async docNumber(type) {
      let seq = await store.nextSequence(type);
      if (!seq) {
        // Unknown type: start a sequence for it rather than repeat TYPE-00001
        await store.insert('document_sequences', { doc_type: type, prefix: type, current_number: 0, padding_length: 5 });
        seq = await store.nextSequence(type);
      }
      if (!seq) return `${type}-00001`;
      return `${seq.prefix}-${String(seq.number).padStart(seq.padding || 5, '0')}`;
    },
    async audit(user, { action, module, recordId, oldValues, newValues }) {
      try {
        await store.insert('audit_logs', {
          user_id: user?.id, username: user?.username, action, module,
          record_id: recordId != null ? String(recordId) : null,
          old_values: oldValues ? JSON.stringify(oldValues) : null,
          new_values: newValues ? JSON.stringify(newValues) : null,
          created_at: nowIso(),
        });
      } catch (e) { console.warn('Audit log failed:', e.message); }
    },
    // Names of ERP users (approved_by_name etc.)
    async userNames() {
      const users = await store.select('users');
      return new Map(users.map((u) => [u.sp_user_id, `${u.first_name || ''} ${u.last_name || ''}`.trim()]));
    },
    async departments() { return byId(await store.select('departments')); },
  };
  return db;
}

export { sortRows } from './store/values';
