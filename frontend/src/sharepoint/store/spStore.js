// Store backed by SharePoint lists. Same interface as memoryStore.
import { TABLES, listTitle, fieldName, FILES_LIBRARY } from '../schema';
import { coerceRow, withDefaults, normaliseWhere, matches, sortRows, colType } from './values';
import { createSpClient, odataString, encodeTitle, SpError } from './spClient';

const MAX_IN = 15;

const itemTitle = (table, row) => {
  const firstText = Object.entries(TABLES[table].cols).find(([c, t]) => t === 't' && row[c]);
  return firstText ? String(row[firstText[0]]).slice(0, 255) : TABLES[table].title;
}; // larger "any of" filters are applied in the browser

export function createSpStore({ siteUrl, fetchImpl }) {
  const sp = createSpClient({ siteUrl, fetchImpl });
  const itemsPath = (table) => `/_api/web/lists/getbytitle('${encodeTitle(listTitle(table))}')/items`;
  const selectCols = (table) => ['Id', ...Object.keys(TABLES[table].cols).map(fieldName)].join(',');

  const fromItem = (table, item) => {
    const row = { id: item.Id };
    for (const col of Object.keys(TABLES[table].cols)) {
      const v = item[fieldName(col)];
      row[col] = v === undefined ? null : v;
    }
    return row;
  };
  const toItem = (row) => {
    const out = {};
    for (const [k, v] of Object.entries(row)) out[fieldName(k)] = v;
    return out;
  };

  const literal = (table, col, v) => {
    const t = colType(table, col);
    return t === 'num' || t === 'b' ? String(Number(v)) : odataString(v);
  };

  // Server-side filter only on indexed columns (keeps working above 5,000
  // items); everything else is filtered after the items arrive.
  function buildFilter(table, w) {
    const indexed = new Set(['id', ...(TABLES[table].index || [])]);
    const parts = [];
    for (const [col, v] of Object.entries(w)) {
      if (!indexed.has(col) || v === null) continue;
      const f = col === 'id' ? 'Id' : fieldName(col);
      if (Array.isArray(v)) {
        if (!v.length || v.length > MAX_IN || v.some((x) => x === null)) continue;
        parts.push(`(${v.map((x) => `${f} eq ${literal(table, col, x)}`).join(' or ')})`);
      } else {
        parts.push(`${f} eq ${literal(table, col, v)}`);
      }
    }
    return parts.join(' and ');
  }

  const store = {
    kind: 'sharepoint',
    client: sp,

    async select(table, where = {}, { orderBy, desc } = {}) {
      const w = normaliseWhere(table, where);
      if (Array.isArray(w.id) && w.id.length === 0) return [];
      const filter = buildFilter(table, w);
      let path = `${itemsPath(table)}?$select=${selectCols(table)}&$top=5000`;
      if (filter) path += `&$filter=${encodeURIComponent(filter)}`;
      const items = await sp.getAll(path);
      return sortRows(items.map((i) => fromItem(table, i)).filter((r) => matches(r, w)), orderBy, desc);
    },

    async get(table, id) {
      if (!id || Number.isNaN(Number(id))) return null;
      try {
        const item = await sp.request(`${itemsPath(table)}(${Number(id)})?$select=${selectCols(table)}`);
        return fromItem(table, item);
      } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
    },

    async insert(table, row) {
      const rec = withDefaults(table, coerceRow(table, row));
      const body = toItem(Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== null)));
      // SharePoint's own Title column: a readable label for people browsing the list
      body.Title = itemTitle(table, rec);
      const created = await sp.request(itemsPath(table), { method: 'POST', body });
      return { ...rec, id: created.Id ?? created.ID };
    },

    async update(table, id, patch) {
      const body = toItem(coerceRow(table, patch));
      if (!Object.keys(body).length) return true;
      await sp.request(`${itemsPath(table)}(${Number(id)})`, { method: 'MERGE', body });
      return true;
    },

    async remove(table, id) {
      try {
        await sp.request(`${itemsPath(table)}(${Number(id)})`, { method: 'DELETE' });
        return true;
      } catch (e) {
        if (e.status === 404) return false;
        throw e;
      }
    },

    // Document numbers: optimistic update with the item's ETag, retried when
    // two people save at the same moment.
    async nextSequence(docType) {
      const filter = encodeURIComponent(`doc_type eq ${odataString(docType)}`);
      for (let attempt = 0; attempt < 8; attempt++) {
        const [seq] = (await sp.request(`${itemsPath('document_sequences')}?$select=Id&$filter=${filter}&$top=1`)).value;
        if (!seq) return null;
        const res = await sp.request(`${itemsPath('document_sequences')}(${seq.Id})?$select=Id,current_number,prefix,padding_length`, { raw: true });
        const etag = res.headers.get('ETag');
        const item = await res.json();
        const number = (item.current_number || 0) + 1;
        try {
          await sp.request(`${itemsPath('document_sequences')}(${seq.Id})`, { method: 'MERGE', body: { current_number: number }, ifMatch: etag || '*' });
          return { number, prefix: item.prefix, padding: item.padding_length };
        } catch (e) {
          if (e.status !== 412) throw e; // someone else took this number — try again
          await new Promise((r) => setTimeout(r, 100 + Math.random() * 300));
        }
      }
      throw new SpError('Could not reserve a document number, please try again', 409);
    },

    // ── Files (document library "ERP Files") ───────────────────────────────
    async libraryUrl() {
      if (!this._libUrl) {
        const j = await sp.request(`/_api/web/lists/getbytitle('${encodeTitle(FILES_LIBRARY)}')/RootFolder?$select=ServerRelativeUrl`);
        this._libUrl = j.ServerRelativeUrl;
      }
      return this._libUrl;
    },

    async ensureFolder(folder) {
      let url = await this.libraryUrl();
      for (const part of folder.split('/').filter(Boolean)) {
        const next = `${url}/${part}`;
        try {
          await sp.request(`/_api/web/GetFolderByServerRelativeUrl(${odataString(next)})?$select=Name`);
        } catch (e) {
          if (e.status !== 404) throw e;
          await sp.request(`/_api/web/GetFolderByServerRelativeUrl(${odataString(url)})/Folders/add(url=${odataString(part)})`, { method: 'POST' });
        }
        url = next;
      }
      return url;
    },

    async uploadFile(folder, fileName, content, mime) {
      const folderUrl = await this.ensureFolder(folder);
      const safe = `${Date.now()}-${fileName.replace(/[~"#%&*:<>?/\\{|}]/g, '_')}`;
      const body = content instanceof ArrayBuffer ? content : await new Response(content).arrayBuffer();
      const j = await sp.request(
        `/_api/web/GetFolderByServerRelativeUrl(${odataString(folderUrl)})/Files/add(url=${odataString(safe)},overwrite=true)`,
        { method: 'POST', body, headers: { 'Content-Type': mime || 'application/octet-stream' } }
      );
      return { url: `${new URL(sp.base).origin}${j.ServerRelativeUrl}` };
    },

    async readFile(url) {
      const rel = /^https?:/i.test(url) ? new URL(url).pathname : url;
      const r = await sp.request(`/_api/web/GetFileByServerRelativeUrl(${odataString(decodeURIComponent(rel))})/$value`, { raw: true });
      return r.blob();
    },

    async deleteFile(url) {
      const rel = /^https?:/i.test(url) ? new URL(url).pathname : url;
      try {
        await sp.request(`/_api/web/GetFileByServerRelativeUrl(${odataString(decodeURIComponent(rel))})`, { method: 'DELETE' });
      } catch (e) { if (e.status !== 404) throw e; }
    },
  };
  return store;
}
