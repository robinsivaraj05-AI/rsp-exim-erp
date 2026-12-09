// axios adapter: instead of sending HTTP requests to the Node server, every
// API call is answered by the in-browser handlers (data in SharePoint lists).
import { AxiosError, AxiosHeaders } from 'axios';
import { dispatch } from './router';

function splitUrl(config) {
  let url = config.url || '';
  const base = config.baseURL || '';
  if (base && url.startsWith(base)) url = url.slice(base.length);
  url = url.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/api(?=\/)/, '');
  const [path, qs] = url.split('?');
  const query = {};
  new URLSearchParams(qs || '').forEach((v, k) => { query[k] = v; });
  for (const [k, v] of Object.entries(config.params || {})) {
    if (v !== undefined && v !== null) query[k] = Array.isArray(v) ? v.map(String) : String(v);
  }
  return { path: path.startsWith('/') ? path : `/${path}`, query };
}

function parseBody(data) {
  if (data == null || data === '') return {};
  if (typeof data === 'string') { try { return JSON.parse(data); } catch { return {}; } }
  return data; // FormData or a plain object
}

export function createSharePointAdapter(getContext) {
  return async function sharePointAdapter(config) {
    const { db, user } = await getContext();
    const { path, query } = splitUrl(config);
    const method = (config.method || 'get').toUpperCase();
    const res = await dispatch({ method, path, query, body: parseBody(config.data), user, db });

    const headers = new AxiosHeaders();
    let data = res.body;
    if (res.blob) {
      headers.set('content-type', res.blob.type || 'application/octet-stream');
      headers.set('content-disposition', `attachment; filename="${res.fileName || 'download'}"`);
      data = res.blob;
    } else {
      headers.set('content-type', 'application/json');
      if (config.responseType === 'blob') data = new Blob([JSON.stringify(res.body)], { type: 'application/json' });
    }
    const response = { data, status: res.status, statusText: String(res.status), headers, config, request: { responseURL: path } };
    if (res.status >= 200 && res.status < 300) return response;
    throw new AxiosError(res.body?.message || `Request failed with status code ${res.status}`,
      res.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST, config, response.request, response);
  };
}
