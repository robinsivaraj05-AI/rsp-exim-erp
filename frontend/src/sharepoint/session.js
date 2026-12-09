// Who is signed in, and what may they do?
// The SharePoint user is the ERP user: no separate password or login page.
// Roles come from SharePoint groups (a person can be in several):
//   site owners       → everything, plus "Set up ERP lists" and deleting documents
//   ERP HR Managers   → everything in HR & Payroll
//   ERP HR Staff      → employees, org chart, attendance, leave (no payroll)
//   ERP Purchase      → suppliers, RFQs, requests, orders, receipts, invoices,
//                       payments; products; stock and warehouses read-only
//   ERP Stores        → products, warehouses, stock, issue slips, goods
//                       receipts; the rest of Purchase read-only
//   ERP Finance       → everything in Finance; supplier invoices and payments
//                       (Accounts Payable); sales invoices and receipts
//                       (Accounts Receivable); orders, receipts, suppliers,
//                       customers and products read-only
//   ERP Sales         → customers, CRM leads, quotations, sales orders, sales
//                       invoices and receipts
//   ERP Logistics     → shipments (imports and exports) and shipping lines
//   ERP Projects      → projects: estimation, quotations, manpower, expenses,
//                       installation stages, progress, invoices, closure
//   ERP Production    → bills of materials and production orders (issuing
//                       materials and receiving finished goods)
//   ERP Expenses      → enter and submit expenses (Finance approves, posts
//                       and pays them)
//   ERP Assets        → fixed asset register and maintenance log (Finance
//                       posts depreciation and disposals)
//   ERP Service       → lift register, maintenance contracts (AMC), visits,
//                       breakdown calls, inspections; raising their invoices
import { GROUPS } from './schema';
import { nowIso } from './core';

const ALL = { view: true, create: true, edit: true, delete: true, approve: true, export: true };
const WORK = { view: true, create: true, edit: true, delete: false, approve: true, export: true };
const VIEW = { view: true, create: false, edit: false, delete: false, approve: false, export: true };
const HR_MODULES = ['HR', 'HR_EMP', 'HR_ORG', 'HR_ATT', 'HR_LEAVE', 'HR_PAY', 'HR_VISA'];
const PURCHASE_MODULES = ['PURCHASE', 'SUPPLIER', 'PUR_REQ', 'PUR_PO', 'PUR_GRN', 'PUR_INV'];
const INVENTORY_MODULES = ['INVENTORY', 'INV_PROD', 'INV_STK', 'INV_WHSE'];
const FINANCE_MODULES = ['FINANCE', 'FIN_CASH', 'FIN_JV', 'FIN_AP', 'FIN_AR', 'FIN_FXE', 'FIN_COA', 'FIN_RPT'];
const SALES_MODULES = ['SALES', 'SALES_CUST', 'SALES_CRM', 'SALES_QT', 'SALES_SO', 'SALES_INV'];
const LOGISTICS_MODULES = ['LOGISTICS', 'LOG_IMP'];
const PRODUCTION_MODULES = ['PRODUCTION', 'PROD_ORD', 'PROD_BOM'];
const ASSET_MODULES = ['ASSET_REG', 'ASSET_DEP'];
const EXPENSE_MODULES = ['EXPENSES', 'EXP_ENTRY', 'EXP_PAY', 'EXP_RPT', 'EXP_CAT'];
const SERVICE_MODULES = ['SERVICE', 'SRV_LIFT', 'SRV_AMC', 'SRV_PM', 'SRV_CALL', 'SRV_INSP', 'SRV_BILL'];
const PROJECT_MODULES = ['PROJ', 'PROJ_EST', 'PROJ_QUOT', 'PROJ_EXEC', 'PROJ_ALLOC', 'PROJ_EXP', 'PROJ_CTRL', 'PROJ_CLOSE', 'PROJ_RPT'];

// Give the higher of two permission sets (someone in two groups gets both)
function grant(perms, modules, level) {
  for (const m of modules) {
    const cur = perms[m] || {};
    perms[m] = Object.fromEntries(Object.keys(ALL).map((k) => [k, !!(cur[k] || level[k])]));
  }
}

export function permissionsFor({ isOwner, groups }) {
  const perms = {};
  const inGroup = (g) => groups.includes(g);
  if (isOwner) {
    grant(perms, [...HR_MODULES, ...PURCHASE_MODULES, ...INVENTORY_MODULES, ...FINANCE_MODULES, ...SALES_MODULES, ...LOGISTICS_MODULES, ...PROJECT_MODULES, ...SERVICE_MODULES, ...PRODUCTION_MODULES, ...ASSET_MODULES, ...EXPENSE_MODULES, 'SETTINGS', 'SETTINGS_COMP'], ALL);
    return perms;
  }
  if (inGroup(GROUPS.managers)) grant(perms, HR_MODULES, ALL);
  if (inGroup(GROUPS.staff)) grant(perms, HR_MODULES.filter((x) => x !== 'HR_PAY'), ALL);
  if (inGroup(GROUPS.purchase)) {
    grant(perms, PURCHASE_MODULES, WORK);
    grant(perms, ['INVENTORY', 'INV_PROD'], { ...WORK, approve: false });
    grant(perms, ['INV_STK', 'INV_WHSE'], VIEW);
  }
  if (inGroup(GROUPS.stores)) {
    grant(perms, INVENTORY_MODULES, WORK);
    grant(perms, ['PUR_GRN'], WORK);
    grant(perms, ['PURCHASE', 'SUPPLIER', 'PUR_REQ', 'PUR_PO', 'PUR_INV'], VIEW);
  }
  if (inGroup(GROUPS.finance)) {
    grant(perms, FINANCE_MODULES, ALL);
    grant(perms, ['PUR_INV'], WORK);
    grant(perms, ['PURCHASE', 'SUPPLIER', 'PUR_PO', 'PUR_GRN', 'INVENTORY', 'INV_PROD'], VIEW);
    grant(perms, ['SALES_INV'], WORK);
    grant(perms, ['SALES', 'SALES_CUST', 'SALES_SO'], VIEW);
  }
  if (inGroup(GROUPS.sales)) grant(perms, SALES_MODULES, WORK);
  if (inGroup(GROUPS.logistics)) grant(perms, LOGISTICS_MODULES, WORK);
  if (inGroup(GROUPS.projects)) grant(perms, PROJECT_MODULES, WORK);
  // Finance follows project budgets, costs and claims (read-only)
  if (inGroup(GROUPS.finance)) grant(perms, PROJECT_MODULES, VIEW);
  if (inGroup(GROUPS.service)) grant(perms, SERVICE_MODULES, WORK);
  if (inGroup(GROUPS.production)) grant(perms, PRODUCTION_MODULES, WORK);
  // Stores and Finance follow production orders and BOMs (read-only)
  if (inGroup(GROUPS.stores) || inGroup(GROUPS.finance)) grant(perms, PRODUCTION_MODULES, VIEW);
  // Finance sees service contracts and calls, and may raise their invoices
  if (inGroup(GROUPS.finance)) {
    grant(perms, SERVICE_MODULES, VIEW);
    grant(perms, ['SRV_BILL'], WORK);
  }
  // Asset keepers register assets and log maintenance; Finance also posts
  // depreciation and disposals (they write journal entries)
  if (inGroup(GROUPS.assets)) {
    grant(perms, ['ASSET_REG'], WORK);
    grant(perms, ['ASSET_DEP'], VIEW);
  }
  if (inGroup(GROUPS.finance)) grant(perms, ASSET_MODULES, ALL);
  // Expenses: staff and project engineers enter and submit; Finance
  // approves and posts, pays, voids, keeps the categories and the reports
  if (inGroup(GROUPS.expenses) || inGroup(GROUPS.projects)) {
    grant(perms, ['EXPENSES', 'EXP_CAT'], VIEW);
    grant(perms, ['EXP_ENTRY'], { ...WORK, approve: false });
  }
  if (inGroup(GROUPS.finance)) grant(perms, EXPENSE_MODULES, ALL);
  return perms;
}

export function roleOf({ isOwner, groups }) {
  if (isOwner) return { roleCode: 'SP_OWNER', roleName: 'Site owner' };
  const mine = [GROUPS.managers, GROUPS.staff, GROUPS.purchase, GROUPS.stores, GROUPS.finance, GROUPS.sales, GROUPS.logistics, GROUPS.projects, GROUPS.service, GROUPS.production, GROUPS.assets, GROUPS.expenses].filter((g) => groups.includes(g));
  if (!mine.length) return { roleCode: 'NONE', roleName: 'No ERP access' };
  const code = { [GROUPS.managers]: 'HR_MANAGER', [GROUPS.staff]: 'HR_STAFF', [GROUPS.purchase]: 'PURCHASE', [GROUPS.stores]: 'STORES', [GROUPS.finance]: 'FINANCE', [GROUPS.sales]: 'SALES', [GROUPS.logistics]: 'LOGISTICS', [GROUPS.projects]: 'PROJECTS', [GROUPS.service]: 'SERVICE', [GROUPS.production]: 'PRODUCTION', [GROUPS.assets]: 'ASSETS', [GROUPS.expenses]: 'EXPENSES' };
  return { roleCode: code[mine[0]], roleName: mine.join(', ') };
}

export function buildUser({ id, name, email, isOwner, groups }) {
  const [first_name, ...rest] = String(name || email || 'User').split(' ');
  const { roleCode, roleName } = roleOf({ isOwner, groups });
  return {
    id, username: email, email, first_name, last_name: rest.join(' '),
    firstName: first_name, lastName: rest.join(' '), fullName: name,
    roleCode, roleName, role: roleName, groups, isSiteOwner: isOwner, isSharePoint: true,
    permissions: permissionsFor({ isOwner, groups }),
  };
}

// ManageWeb permission bit (SPBasePermissions.ManageWeb = 31st bit of Low)
const MANAGE_WEB = 0x40000000;

export async function loadSharePointUser(sp) {
  const [me, groups, perms] = await Promise.all([
    sp.request('/_api/web/currentuser?$select=Id,Title,Email,LoginName,IsSiteAdmin'),
    sp.request('/_api/web/currentuser/groups?$select=Title').then((j) => j.value.map((g) => g.Title)).catch(() => []),
    sp.request('/_api/web/effectiveBasePermissions').catch(() => null),
  ]);
  const low = Number(perms?.Low ?? perms?.EffectiveBasePermissions?.Low ?? 0);
  const isOwner = !!me.IsSiteAdmin || (low & MANAGE_WEB) === MANAGE_WEB;
  return buildUser({ id: me.Id, name: me.Title, email: me.Email || me.LoginName, isOwner, groups });
}

// Keep a row per person so names show up in "approved by" columns
export async function rememberUser(db, user) {
  try {
    const row = { sp_user_id: user.id, email: user.email, first_name: user.first_name, last_name: user.last_name, is_active: 1 };
    const existing = (await db.all('users', { email: user.email })).find((u) => u.sp_user_id === user.id);
    if (!existing) await db.insert('users', { ...row, created_at: nowIso() });
    else if (existing.first_name !== row.first_name || existing.last_name !== row.last_name) await db.update('users', existing.id, row);
  } catch (e) { console.warn('Could not record ERP user', e.message); }
}
