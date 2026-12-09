// One-time setup of the ERP in a SharePoint site (safe to run again):
//   • one list per table, with typed and indexed columns
//   • the "ERP Files" document library for uploads
//   • the groups "ERP HR Managers", "ERP HR Staff", "ERP Purchase", "ERP Stores",
//     "ERP Finance", "ERP Sales", "ERP Logistics", "ERP Projects", "ERP Service", "ERP Production", "ERP Assets" and "ERP Expenses"
//   • list permissions: HR lists for the HR groups, payroll lists only for HR
//     Managers, purchase and inventory lists for Purchase, Stores and Finance,
//     the ledger for Finance and HR Managers, the rest of Finance for Finance
//     only, sales lists for Sales and Finance, products readable by Sales,
//     shipment lists for Logistics, which may read suppliers, customers and
//     products, project lists for Projects and Finance, Projects reading
//     customers, attendance and the staff directory, service lists for
//     Service and Finance, Service raising invoices into Sales Invoices,
//     production lists for Production, Stores and Finance, Production
//     reading products and warehouses and moving stock, asset lists for
//     Assets and Finance, Assets reading suppliers, expense lists for
//     Expenses, Finance and Projects, which read suppliers, customers,
//     projects, project expenses and the staff directory
//     (site owners keep access to everything)
//   • starting data (new accounts, number types and expense categories are
//     added on later setups too): departments, leave types, attendance codes, payroll
//     settings, document numbers, product categories, warehouses, chart of
//     accounts, tax rates, cost centers, fiscal periods
import { rebuildStaffDirectory } from './staffDirectory';
import { TABLES, SEED, listTitle, fieldName, FILES_LIBRARY, GROUPS } from './schema';
import { encodeTitle, odataString } from './store/spClient';

const ROLE_CONTRIBUTE = 3; // SP.RoleType.Contributor
const ROLE_READER = 2; // SP.RoleType.Reader

// Seed lists that get new rows on later setups (matched on this column)
const SEED_KEYS = { document_sequences: 'doc_type', chart_of_accounts: 'account_code', expense_categories: 'code' };

const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function fieldXml(col, type, indexed) {
  const name = fieldName(col);
  const common = `DisplayName="${xmlEscape(col)}" Name="${name}" StaticName="${name}"`;
  const idx = indexed ? ' Indexed="TRUE"' : '';
  switch (type) {
    case 'n': return `<Field Type="Note" ${common} RichText="FALSE" NumLines="6" />`;
    case 'num':
    case 'b': return `<Field Type="Number" ${common}${idx} />`;
    default: return `<Field Type="Text" ${common} MaxLength="255"${idx} />`;
  }
}

async function listExists(sp, title) {
  try { await sp.request(`/_api/web/lists/getbytitle('${encodeTitle(title)}')?$select=Id`); return true; }
  catch (e) { if (e.status === 404) return false; throw e; }
}

async function ensureList(sp, title, baseTemplate, description) {
  if (await listExists(sp, title)) return false;
  await sp.request('/_api/web/lists', { method: 'POST', body: { Title: title, BaseTemplate: baseTemplate, Description: description, ContentTypesEnabled: false } });
  return true;
}

async function ensureFields(sp, table) {
  const t = TABLES[table];
  const path = `/_api/web/lists/getbytitle('${encodeTitle(listTitle(table))}')/fields`;
  const existing = new Set((await sp.request(`${path}?$select=InternalName`)).value.map((f) => f.InternalName));
  const index = new Set(t.index || []);
  let added = 0;
  for (const [col, type] of Object.entries(t.cols)) {
    if (existing.has(fieldName(col))) continue;
    // Options 8 = use our internal name, 16 = show the column in the default view
    await sp.request(`${path}/CreateFieldAsXml`, { method: 'POST', body: { parameters: { SchemaXml: fieldXml(col, type, index.has(col)), Options: 8 | 16 } } });
    added++;
  }
  return added;
}

async function ensureGroup(sp, name, description) {
  try {
    return (await sp.request(`/_api/web/sitegroups/getbyname(${odataString(name)})?$select=Id`)).Id;
  } catch (e) {
    if (e.status !== 404) throw e;
    const g = await sp.request('/_api/web/sitegroups', { method: 'POST', body: { Title: name, Description: description } });
    return g.Id;
  }
}

// Only the ERP groups (and the site owners) can open an ERP list
async function securePath(sp, path, groupIds, roleDefId, readerIds = [], readerRoleId = null) {
  const info = await sp.request(`${path}?$select=HasUniqueRoleAssignments`);
  if (!info.HasUniqueRoleAssignments) {
    await sp.request(`${path}/breakroleinheritance(copyRoleAssignments=true,clearSubscopes=true)`, { method: 'POST' });
  }
  // Remove the site's Members and Visitors groups from this list
  const assoc = await Promise.all(['AssociatedMemberGroup', 'AssociatedVisitorGroup'].map((g) =>
    sp.request(`/_api/web/${g}?$select=Id`).then((j) => j.Id).catch(() => null)));
  const current = new Set((await sp.request(`${path}/roleassignments?$select=PrincipalId`)).value.map((r) => r.PrincipalId));
  for (const id of assoc) {
    if (id && current.has(id)) await sp.request(`${path}/roleassignments/getbyprincipalid(${id})`, { method: 'DELETE' });
  }
  for (const gid of groupIds) {
    await sp.request(`${path}/roleassignments/addroleassignment(principalid=${gid},roledefid=${roleDefId})`, { method: 'POST' });
  }
  for (const gid of readerIds) {
    if (groupIds.includes(gid)) continue;
    await sp.request(`${path}/roleassignments/addroleassignment(principalid=${gid},roledefid=${readerRoleId})`, { method: 'POST' });
  }
}

export async function checkSetup(sp) {
  const j = await sp.request(`/_api/web/lists?$select=Title&$filter=${encodeURIComponent("startswith(Title,'ERP ')")}&$top=500`);
  const have = new Set(j.value.map((l) => l.Title));
  const missing = Object.keys(TABLES).filter((t) => !have.has(listTitle(t)));
  if (!have.has(FILES_LIBRARY)) missing.push(FILES_LIBRARY);
  return { ready: missing.length === 0, missing };
}

export async function provision(sp, store, onProgress = () => {}) {
  const tables = Object.keys(TABLES);
  const steps = tables.length * 2 + 4;
  let step = 0;
  const report = (msg) => onProgress({ message: msg, percent: Math.round((++step / steps) * 100) });

  // 1. Lists and columns
  for (const table of tables) {
    const created = await ensureList(sp, listTitle(table), 100, `RSP EXIM ERP data (${table}). Managed by the ERP — please do not rename columns.`);
    report(`${created ? 'Created' : 'Checked'} list ${listTitle(table)}`);
    await ensureFields(sp, table);
  }
  await ensureList(sp, FILES_LIBRARY, 101, 'RSP EXIM ERP uploads: employee documents and org chart photos.');
  report(`Checked library ${FILES_LIBRARY}`);

  // 2. Groups and permissions
  const managers = await ensureGroup(sp, GROUPS.managers, 'RSP EXIM ERP: full access to HR & Payroll, including salaries.');
  const staff = await ensureGroup(sp, GROUPS.staff, 'RSP EXIM ERP: employees, org chart, attendance and leave (no payroll).');
  const purchase = await ensureGroup(sp, GROUPS.purchase, 'RSP EXIM ERP: suppliers, RFQs, purchase requests and orders, supplier invoices and payments.');
  const stores = await ensureGroup(sp, GROUPS.stores, 'RSP EXIM ERP: products, warehouses, stock, goods receipts and issue slips.');
  const finance = await ensureGroup(sp, GROUPS.finance, 'RSP EXIM ERP: chart of accounts, journals, cash & bank, fixed expenses, financial reports and supplier invoices.');
  const sales = await ensureGroup(sp, GROUPS.sales, 'RSP EXIM ERP: customers, CRM leads, quotations, sales orders, sales invoices and receipts.');
  const logistics = await ensureGroup(sp, GROUPS.logistics, 'RSP EXIM ERP: shipments (imports and exports) and shipping lines.');
  const projects = await ensureGroup(sp, GROUPS.projects, 'RSP EXIM ERP: projects, estimation, quotations, manpower, expenses, installation stages and progress claims.');
  const service = await ensureGroup(sp, GROUPS.service, 'RSP EXIM ERP: lift register, maintenance contracts, maintenance visits, breakdown calls and inspections.');
  const production = await ensureGroup(sp, GROUPS.production, 'RSP EXIM ERP: workshop: bills of materials and production orders.');
  const assets = await ensureGroup(sp, GROUPS.assets, 'RSP EXIM ERP: fixed asset register and asset maintenance (Finance posts depreciation and disposals).');
  const expenses = await ensureGroup(sp, GROUPS.expenses, 'RSP EXIM ERP: expense entry and classification (Finance approves, posts and pays).');
  report('Checked ERP groups');
  const contribute = (await sp.request(`/_api/web/roledefinitions/getbytype(${ROLE_CONTRIBUTE})?$select=Id`)).Id;
  const reader = (await sp.request(`/_api/web/roledefinitions/getbytype(${ROLE_READER})?$select=Id`)).Id;
  const groupsFor = {
    common: [managers, staff, purchase, stores, finance, sales, logistics, projects, service, production, assets, expenses],
    hr: [managers, staff],
    payroll: [managers],
    supply: [purchase, stores, finance],
    ledger: [finance, managers],
    finance: [finance],
    sales: [sales, finance],
    logistics: [logistics],
    projects: [projects, finance],
    service: [service, finance],
    production: [production, stores, finance],
    assets: [assets, finance],
    expenses: [expenses, finance, projects],
  };
  for (const table of tables) {
    const writers = (TABLES[table].writers || []).flatMap((a) => groupsFor[a] || []);
    const groups = [...new Set([...(groupsFor[TABLES[table].access] || [managers]), ...writers])];
    const readers = (TABLES[table].readers || []).flatMap((a) => groupsFor[a] || []);
    await securePath(sp, `/_api/web/lists/getbytitle('${encodeTitle(listTitle(table))}')`, groups, contribute, readers, reader);
    report(`Secured ${listTitle(table)}`);
  }
  await securePath(sp, `/_api/web/lists/getbytitle('${encodeTitle(FILES_LIBRARY)}')`, [managers, staff], contribute);
  report('Secured ERP Files');

  // 3. Starting data: into empty lists, plus any missing document number types
  for (const [table, rows] of Object.entries(SEED)) {
    const existing = await store.select(table);
    const key = SEED_KEYS[table];
    if (existing.length && !key) continue;
    const have = new Set(existing.map((r) => r[key]));
    for (const r of rows) if (!key || !have.has(r[key])) await store.insert(table, r);
  }
  // The staff directory follows the employee list (it is new in 2.5)
  await rebuildStaffDirectory(store);
  report('Added starting data');
  return { managersGroupId: managers, staffGroupId: staff, purchaseGroupId: purchase, storesGroupId: stores, financeGroupId: finance, salesGroupId: sales, logisticsGroupId: logistics, projectsGroupId: projects, serviceGroupId: service, productionGroupId: production, assetsGroupId: assets, expensesGroupId: expenses };
}

