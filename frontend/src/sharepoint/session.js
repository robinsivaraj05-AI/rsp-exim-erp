// Who is signed in, and what may they do?
// The SharePoint user is the ERP user: no separate password or login page.
// Roles come from SharePoint groups:
//   site owners       → everything in HR & Payroll, plus "Set up ERP lists"
//   ERP HR Managers   → everything in HR & Payroll
//   ERP HR Staff      → employees, org chart, attendance, leave (no payroll)
import { GROUPS } from './schema';
import { nowIso } from './core';

const ALL = { view: true, create: true, edit: true, delete: true, approve: true, export: true };
const HR_MODULES = ['HR', 'HR_EMP', 'HR_ORG', 'HR_ATT', 'HR_LEAVE', 'HR_PAY'];

export function permissionsFor({ isOwner, groups }) {
  const perms = {};
  const isManager = isOwner || groups.includes(GROUPS.managers);
  const isStaff = groups.includes(GROUPS.staff);
  if (isManager) for (const m of HR_MODULES) perms[m] = { ...ALL };
  else if (isStaff) for (const m of HR_MODULES.filter((x) => x !== 'HR_PAY')) perms[m] = { ...ALL };
  return perms;
}

export function roleOf({ isOwner, groups }) {
  if (isOwner) return { roleCode: 'SP_OWNER', roleName: 'Site owner' };
  if (groups.includes(GROUPS.managers)) return { roleCode: 'HR_MANAGER', roleName: GROUPS.managers };
  if (groups.includes(GROUPS.staff)) return { roleCode: 'HR_STAFF', roleName: GROUPS.staff };
  return { roleCode: 'NONE', roleName: 'No ERP access' };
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
