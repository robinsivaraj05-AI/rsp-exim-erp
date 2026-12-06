// A small fake of the SharePoint REST API, enough to exercise spClient,
// spStore and provision without a real tenant. It is strict where real
// SharePoint is strict: digest on writes, If-Match ETags, unknown fields,
// $filter on non-indexed columns of big lists, paging via odata.nextLink.

export function createMockSharePoint({ site = 'https://contoso.sharepoint.com/sites/erp', pageSize = 100, threshold = 5000 } = {}) {
  const origin = new URL(site).origin;
  const sitePath = new URL(site).pathname;
  const lists = new Map(); // title → { title, template, fields: Map(internal → {type, indexed}), items: [], nextId, unique, roles: Set }
  const groups = new Map([['Site Owners', 3], ['Site Members', 4], ['Site Visitors', 5]]);
  const files = new Map();
  const log = [];
  let nextGroup = 10;
  const DIGEST = 'digest-123';
  const user = { Id: 7, Title: 'Hana Manager', Email: 'hana@example.com', LoginName: 'i:0#.f|membership|hana@example.com', IsSiteAdmin: false };
  const userGroups = ['ERP HR Managers'];

  const json = (status, body, headers = {}) => new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  const err = (status, message) => json(status, { 'odata.error': { code: String(status), message: { lang: 'en-US', value: message } } });

  const builtIn = () => new Map([['Title', { type: 'Text' }], ['ID', { type: 'Counter' }], ['Created', { type: 'DateTime' }], ['Modified', { type: 'DateTime' }]]);

  function parseFilter(expr) {
    // supports: a eq x, (a eq x or a eq y), joined by ' and '
    if (!expr) return () => true;
    const clauses = [];
    let depth = 0, cur = '';
    const tokens = expr.split(' and ');
    for (const t of tokens) { cur = cur ? `${cur} and ${t}` : t; depth += (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length; if (depth === 0) { clauses.push(cur); cur = ''; } }
    const parseEq = (s) => {
      const m = /^\s*\(?\s*(\w+) eq (.+?)\s*\)?\s*$/.exec(s);
      const [, f, raw] = m;
      const v = raw.startsWith("'") ? raw.slice(1, -1).replace(/''/g, "'") : raw === 'null' ? null : Number(raw);
      return { f, v };
    };
    const preds = clauses.map((c) => {
      const inner = c.trim().replace(/^\((.*)\)$/, '$1');
      const ors = inner.split(' or ').map(parseEq);
      return { fields: ors.map((o) => o.f), test: (item) => ors.some(({ f, v }) => (f === 'Id' ? item.Id : item[f] ?? null) === v) };
    });
    const fn = (item) => preds.every((p) => p.test(item));
    fn.fields = preds.flatMap((p) => p.fields);
    return fn;
  }

  function checkDigest(init) {
    const h = new Headers(init.headers);
    return h.get('X-RequestDigest') === DIGEST;
  }

  async function handle(url, init = {}) {
    const u = new URL(url);
    if (u.origin !== origin) return err(400, 'Wrong origin');
    let path = decodeURIComponent(u.pathname);
    if (!path.startsWith(sitePath)) return err(404, 'Not under site');
    path = path.slice(sitePath.length);
    const h = new Headers(init.headers);
    const method = h.get('X-HTTP-Method') || init.method || 'GET';
    log.push(`${method} ${path}${u.search}`);
    if (method !== 'GET' && path !== '/_api/contextinfo' && !checkDigest(init)) return err(403, 'The security validation for this page is invalid (digest).');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    const q = Object.fromEntries(u.searchParams);

    if (path === '/_api/contextinfo') return json(200, { FormDigestValue: DIGEST, FormDigestTimeoutSeconds: 1800 });
    if (path === '/_api/web/currentuser') return json(200, user);
    if (path === '/_api/web/currentuser/groups') return json(200, { value: userGroups.map((Title) => ({ Title })) });
    if (path === '/_api/web/effectiveBasePermissions') return json(200, { High: '2147483647', Low: '4294967295' });
    if (path === '/_api/web/AssociatedMemberGroup') return json(200, { Id: 4 });
    if (path === '/_api/web/AssociatedVisitorGroup') return json(200, { Id: 5 });
    if (/^\/_api\/web\/roledefinitions\/getbytype\(3\)$/.test(path)) return json(200, { Id: 1073741827 });
    if (/^\/_api\/web\/roledefinitions\/getbytype\(2\)$/.test(path)) return json(200, { Id: 1073741826 });

    if (path === '/_api/web/lists' && method === 'POST') {
      if (lists.has(body.Title)) return err(500, 'A list with that title already exists');
      lists.set(body.Title, { title: body.Title, template: body.BaseTemplate, fields: builtIn(), items: [], nextId: 1, unique: false, roles: new Set([3, 4, 5]) });
      if (body.BaseTemplate === 101) files.set(`${sitePath}/${body.Title.replace(/\s/g, '')}`, 'folder');
      return json(201, { Id: `guid-${lists.size}`, Title: body.Title });
    }
    if (path === '/_api/web/lists' && method === 'GET') {
      let all = [...lists.values()].map((l) => ({ Title: l.title }));
      const sw = /startswith\(Title,'(.+?)'\)/.exec(q.$filter || '');
      if (sw) all = all.filter((l) => l.Title.startsWith(sw[1]));
      return json(200, { value: all });
    }

    // Groups
    let m = /^\/_api\/web\/sitegroups\/getbyname\('(.+)'\)$/.exec(path);
    if (m) return groups.has(m[1]) ? json(200, { Id: groups.get(m[1]) }) : err(404, 'Group cannot be found');
    if (path === '/_api/web/sitegroups' && method === 'POST') { const id = nextGroup++; groups.set(body.Title, id); return json(201, { Id: id, Title: body.Title }); }

    // Files
    m = /^\/_api\/web\/GetFolderByServerRelativeUrl\('(.+?)'\)(.*)$/.exec(path);
    if (m) {
      const [, folder, rest] = m;
      if (!rest) return files.get(folder) === 'folder' ? json(200, { Name: folder.split('/').pop() }) : err(404, 'File Not Found.');
      const add = /^\/Folders\/add\(url='(.+)'\)$/.exec(rest);
      if (add) { files.set(`${folder}/${add[1]}`, 'folder'); return json(201, { ServerRelativeUrl: `${folder}/${add[1]}` }); }
      const fadd = /^\/Files\/add\(url='(.+)',overwrite=true\)$/.exec(rest);
      if (fadd) { const p = `${folder}/${fadd[1]}`; files.set(p, init.body); return json(200, { ServerRelativeUrl: p, Name: fadd[1] }); }
    }
    m = /^\/_api\/web\/GetFileByServerRelativeUrl\('(.+?)'\)(\/\$value)?$/.exec(path);
    if (m) {
      if (!files.has(m[1])) return err(404, 'File Not Found.');
      if (method === 'DELETE') { files.delete(m[1]); return new Response(null, { status: 200 }); }
      return new Response(files.get(m[1]), { status: 200 });
    }

    // Lists
    m = /^\/_api\/web\/lists\/getbytitle\('(.+?)'\)(.*)$/.exec(path);
    if (!m) return err(404, `Unknown endpoint ${path}`);
    const title = m[1].replace(/''/g, "'");
    const rest = m[2];
    const list = lists.get(title);
    if (!list) return err(404, `List '${title}' does not exist at site with URL '${site}'.`);

    if (rest === '') {
      if (q.$select === 'HasUniqueRoleAssignments') return json(200, { HasUniqueRoleAssignments: list.unique });
      return json(200, { Id: 'guid' });
    }
    if (rest === '/RootFolder') return json(200, { ServerRelativeUrl: `${sitePath}/${title.replace(/\s/g, '')}` });
    if (rest === '/fields' && method === 'GET') return json(200, { value: [...list.fields.keys()].map((InternalName) => ({ InternalName })) });
    if (rest === '/fields/CreateFieldAsXml' && method === 'POST') {
      const xml = body.parameters.SchemaXml;
      const name = /\sName="(.+?)"/.exec(xml)[1];
      if (name.length > 32) return err(400, 'Internal name too long');
      if (list.fields.has(name)) return err(500, 'A duplicate field name was found');
      list.fields.set(name, { type: /Type="(\w+)"/.exec(xml)[1], indexed: /Indexed="TRUE"/.test(xml) });
      return json(201, { InternalName: name });
    }
    if (/^\/breakroleinheritance/.test(rest)) { list.unique = true; return json(200, {}); }
    if (rest === '/roleassignments') return json(200, { value: [...list.roles].map((PrincipalId) => ({ PrincipalId })) });
    m = /^\/roleassignments\/getbyprincipalid\((\d+)\)$/.exec(rest);
    if (m && method === 'DELETE') { list.roles.delete(Number(m[1])); return new Response(null, { status: 200 }); }
    m = /^\/roleassignments\/addroleassignment\(principalid=(\d+),roledefid=(\d+)\)$/.exec(rest);
    if (m) { list.roles.add(Number(m[1])); (list.roleDefs ||= new Map()).set(Number(m[1]), Number(m[2])); return json(200, {}); }

    // Items
    const cleanItem = (it, select) => {
      const out = {};
      for (const k of (select || 'Id').split(',')) out[k] = k === 'Id' ? it.Id : it[k] ?? null;
      return out;
    };
    if (rest === '/items' && method === 'GET') {
      const filter = parseFilter(q.$filter);
      if (q.$filter && list.items.length > threshold) {
        const bad = filter.fields.filter((f) => f !== 'Id' && !list.fields.get(f)?.indexed);
        if (bad.length) return err(500, 'The attempted operation is prohibited because it exceeds the list view threshold.');
      }
      for (const f of (q.$select || '').split(',').filter(Boolean)) if (f !== 'Id' && !list.fields.has(f)) return err(400, `The field or property '${f}' does not exist.`);
      const all = list.items.filter(filter);
      const skip = Number(q.$skiptoken || 0);
      const top = Math.min(Number(q.$top || 100), pageSize);
      const page = all.slice(skip, skip + top);
      const res = { value: page.map((it) => cleanItem(it, q.$select)) };
      if (skip + top < all.length) {
        const nu = new URL(url); nu.searchParams.set('$skiptoken', String(skip + top));
        res['odata.nextLink'] = nu.toString();
      }
      return json(200, res);
    }
    if (rest === '/items' && method === 'POST') {
      for (const k of Object.keys(body)) if (!list.fields.has(k)) return err(400, `The property '${k}' does not exist on type 'SP.Data.ListItem'.`);
      const item = { Id: list.nextId++, ...body, __v: 1 };
      list.items.push(item);
      return json(201, { Id: item.Id, ID: item.Id, ...body });
    }
    m = /^\/items\((\d+)\)$/.exec(rest);
    if (m) {
      const item = list.items.find((i) => i.Id === Number(m[1]));
      if (!item) return err(404, 'Item does not exist. It may have been deleted by another user.');
      const etag = `"${item.__v}"`;
      if (method === 'GET') return json(200, cleanItem(item, q.$select), { ETag: etag });
      const ifMatch = h.get('IF-MATCH');
      if (ifMatch !== '*' && ifMatch !== etag) return err(412, 'The request ETag value does not match the object\'s ETag value.');
      if (method === 'MERGE') {
        for (const k of Object.keys(body)) if (!list.fields.has(k)) return err(400, `The property '${k}' does not exist on type 'SP.Data.ListItem'.`);
        Object.assign(item, body); item.__v++;
        return new Response(null, { status: 204 });
      }
      if (method === 'DELETE') { list.items.splice(list.items.indexOf(item), 1); return new Response(null, { status: 200 }); }
    }
    return err(404, `Unknown endpoint ${path}`);
  }

  const fetchImpl = async (url, init) => handle(url, init);
  return { fetchImpl, lists, groups, files, log, site, user, userGroups };
}
