// Small SharePoint REST client (no dependencies).
// Runs inside a SharePoint page, so the browser's sign-in cookie is used —
// no app registration, tokens or Azure needed.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class SpError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export function createSpClient({ siteUrl, fetchImpl }) {
  const base = siteUrl.replace(/\/$/, '');
  const doFetch = fetchImpl || ((...a) => window.fetch(...a));
  let digest = null;
  let digestExpires = 0;

  async function getDigest() {
    if (digest && Date.now() < digestExpires) return digest;
    const r = await doFetch(`${base}/_api/contextinfo`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json;odata=nometadata' },
    });
    if (!r.ok) throw new SpError(`Could not get a SharePoint request digest (${r.status})`, r.status);
    const j = await r.json();
    digest = j.FormDigestValue;
    digestExpires = Date.now() + ((j.FormDigestTimeoutSeconds || 1800) - 60) * 1000;
    return digest;
  }

  // method: GET | POST | MERGE | DELETE
  async function request(path, { method = 'GET', body, headers = {}, raw = false, ifMatch } = {}) {
    const url = /^https?:/i.test(path) ? path : `${base}${path}`;
    const h = { Accept: 'application/json;odata=nometadata', ...headers };
    let httpMethod = method;
    if (method !== 'GET') {
      h['X-RequestDigest'] = await getDigest();
      if (method === 'MERGE' || method === 'DELETE') {
        h['X-HTTP-Method'] = method;
        h['IF-MATCH'] = ifMatch || '*';
        httpMethod = 'POST';
      }
    }
    let payload = body;
    if (body !== undefined && !(body instanceof ArrayBuffer) && !(typeof Blob !== 'undefined' && body instanceof Blob) && typeof body !== 'string') {
      payload = JSON.stringify(body);
      h['Content-Type'] = 'application/json;odata=nometadata';
    }

    for (let attempt = 0; ; attempt++) {
      const r = await doFetch(url, { method: httpMethod, credentials: 'same-origin', headers: h, body: payload });
      // SharePoint throttling: wait and retry
      if ((r.status === 429 || r.status === 503) && attempt < 5) {
        const wait = Number(r.headers.get('Retry-After')) || 2 ** attempt;
        await sleep(wait * 1000);
        continue;
      }
      // Expired digest: refresh once
      if (r.status === 403 && method !== 'GET' && attempt === 0) {
        const text = await r.clone().text();
        if (/digest/i.test(text)) { digest = null; h['X-RequestDigest'] = await getDigest(); continue; }
      }
      if (!r.ok) {
        let msg = `SharePoint request failed (${r.status})`;
        let parsed;
        try {
          parsed = await r.json();
          const m = parsed?.['odata.error']?.message?.value || parsed?.error?.message?.value || parsed?.error?.message;
          if (m) msg = m;
        } catch { /* not JSON */ }
        if (r.status === 403 || r.status === 401) msg = `Access denied by SharePoint. ${msg}`;
        throw new SpError(msg, r.status, parsed);
      }
      if (raw) return r;
      if (r.status === 204) return null;
      const text = await r.text();
      return text ? JSON.parse(text) : null;
    }
  }

  // Follow paging links until every item is read
  async function getAll(path) {
    const out = [];
    let next = path;
    while (next) {
      const j = await request(next);
      out.push(...(j.value || []));
      next = j['odata.nextLink'] || j['@odata.nextLink'] || null;
    }
    return out;
  }

  return { base, request, getAll, getDigest };
}

export const odataString = (s) => `'${String(s).replace(/'/g, "''")}'`;
export const encodeTitle = (t) => encodeURIComponent(t.replace(/'/g, "''"));
