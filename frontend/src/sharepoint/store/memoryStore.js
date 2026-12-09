// In-memory store with the same interface as the SharePoint store.
// Used by the tests and by the local preview (npm run start:sharepoint).
import { TABLES, SEED } from '../schema';
import { coerceRow, withDefaults, normaliseWhere, matches, sortRows } from './values';

export function createMemoryStore({ seed = true } = {}) {
  const data = {};
  const nextId = {};
  const files = new Map();
  for (const t of Object.keys(TABLES)) { data[t] = []; nextId[t] = 1; }

  const clone = (r) => (r ? { ...r } : r);

  const store = {
    kind: 'memory',

    async select(table, where = {}, { orderBy, desc } = {}) {
      const w = normaliseWhere(table, where);
      return sortRows(data[table].filter((r) => matches(r, w)).map(clone), orderBy, desc);
    },

    async get(table, id) {
      return clone(data[table].find((r) => r.id === Number(id))) || null;
    },

    async insert(table, row) {
      const rec = { ...withDefaults(table, coerceRow(table, row)), id: nextId[table]++ };
      data[table].push(rec);
      return clone(rec);
    },

    async update(table, id, patch) {
      const rec = data[table].find((r) => r.id === Number(id));
      if (!rec) return false;
      Object.assign(rec, coerceRow(table, patch));
      return true;
    },

    async remove(table, id) {
      const i = data[table].findIndex((r) => r.id === Number(id));
      if (i >= 0) data[table].splice(i, 1);
      return i >= 0;
    },

    async nextSequence(docType) {
      let seq = data.document_sequences.find((r) => r.doc_type === docType);
      if (!seq) return null;
      seq.current_number += 1;
      return { number: seq.current_number, prefix: seq.prefix, padding: seq.padding_length };
    },

    // Files are kept as Blobs under a fake URL
    async uploadFile(folder, fileName, content, mime) {
      const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
      // In a browser a blob: URL lets <img> show uploaded photos in the preview
      const url = typeof URL.createObjectURL === 'function' && typeof window !== 'undefined'
        ? URL.createObjectURL(blob)
        : `memory://files/${folder}/${Date.now()}-${fileName}`;
      files.set(url, blob);
      return { url };
    },
    async readFile(url) {
      const blob = files.get(url);
      if (!blob) throw Object.assign(new Error('File not found'), { status: 404 });
      return blob;
    },
    async deleteFile(url) { files.delete(url); },

    _data: data,
  };

  if (seed) {
    for (const [table, rows] of Object.entries(SEED)) {
      for (const r of rows) store.insert(table, r);
    }
  }
  return store;
}
