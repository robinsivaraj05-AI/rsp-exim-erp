// Port of backend/src/controllers/orgChartController.js
// This controller answers in "Style 1": { success, message, data }.
import * as XLSX from 'xlsx';
import { ok1, created, fail, like, byId, nowIso, sortRows, parallel } from '../core';
import { fileResponse } from './employeeProfile';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const getFile = (body, field) => (body instanceof FormData ? body.get(field) : body?.[field]);
const byOrder = (rows) => [...rows].sort((a, b) => (Number(a.sort_order) - Number(b.sort_order)) || String(a.employee_name ?? '').localeCompare(String(b.employee_name ?? '')));

function nextEmpIdFrom(nodes) {
  if (!nodes.length) return 'EMP-0001';
  const last = nodes.reduce((m, n) => (n.id > m.id ? n : m));
  const n = parseInt(String(last.employee_id || '0').replace(/\D/g, ''), 10) || 0;
  return `EMP-${String(n + 1).padStart(4, '0')}`;
}

const withManager = (n, map) => ({ ...n, manager_name: map.get(n.reporting_manager_id)?.employee_name ?? null });

async function hrEmployee(db, id) {
  const e = await db.get('employees', id);
  if (!e) return null;
  const dept = e.department_id ? await db.get('departments', e.department_id) : null;
  return { employee_code: e.employee_code, full_name: e.full_name, designation: e.designation, department: dept?.dept_name ?? null, email: e.email, mobile: e.mobile, photo_url: e.photo_url, employment_status: e.employment_status };
}

const hrFields = (emp) => {
  const f = {
    employee_id: emp.employee_code, employee_name: emp.full_name, designation: emp.designation || null, department: emp.department || null,
    email: emp.email || null, contact_number: emp.mobile || null, employee_status: emp.employment_status === 'active' ? 'active' : 'inactive',
  };
  if (emp.photo_url) f.employee_photo = emp.photo_url;
  return f;
};

async function getNodes({ db, query }) {
  const { dept, status, search } = query;
  const all = await db.all('org_chart_nodes');
  const map = byId(all);
  let rows = all;
  if (dept) rows = rows.filter((n) => n.department === dept);
  if (status) rows = rows.filter((n) => n.employee_status === status);
  if (search) rows = rows.filter((n) => [n.employee_name, n.employee_id, n.designation, n.department].some((v) => like(v, search)));
  const reports = new Map();
  for (const n of all) if (n.reporting_manager_id) reports.set(n.reporting_manager_id, (reports.get(n.reporting_manager_id) || 0) + 1);
  return ok1(byOrder(rows).map((n) => {
    const m = map.get(n.reporting_manager_id);
    return { ...n, manager_name: m?.employee_name ?? null, manager_designation: m?.designation ?? null, manager_emp_id: m?.employee_id ?? null, direct_reports: reports.get(n.id) || 0 };
  }));
}

async function getTree({ db, query }) {
  let rows = await db.all('org_chart_nodes');
  if (query.showInactive !== '1' && query.showInactive !== 1) rows = rows.filter((n) => n.employee_status === 'active');
  rows = byOrder(rows);
  const map = {};
  const roots = [];
  for (const r of rows) {
    const { id, employee_id, employee_name, designation, department, employee_photo, email, contact_number, reporting_manager_id, employee_status } = r;
    map[r.id] = { id, employee_id, employee_name, designation, department, employee_photo, email, contact_number, reporting_manager_id, employee_status, children: [] };
  }
  for (const r of rows) {
    if (r.reporting_manager_id && map[r.reporting_manager_id]) map[r.reporting_manager_id].children.push(map[r.id]);
    else roots.push(map[r.id]);
  }
  return ok1(roots);
}

async function getDepartments({ db }) {
  const rows = await db.all('org_chart_nodes');
  return ok1([...new Set(rows.map((r) => r.department).filter((d) => d != null))].sort());
}

async function getHREmployees({ db }) {
  const [emps, depts] = await Promise.all([db.all('employees', {}, { orderBy: 'full_name' }), db.departments()]);
  return ok1(emps.filter((e) => e.employment_status === 'active').map((e) => ({
    id: e.id, employee_code: e.employee_code, full_name: e.full_name, designation: e.designation, department: depts.get(e.department_id)?.dept_name ?? null,
    email: e.email, mobile: e.mobile, photo_url: e.photo_url, employment_status: e.employment_status,
  })));
}

async function syncNodeFromHR({ db, params }) {
  const node = await db.get('org_chart_nodes', params.id);
  if (!node) fail(404, 'Node not found');
  if (!node.hr_employee_id) fail(400, 'This node is not linked to an HR employee');
  const emp = await hrEmployee(db, node.hr_employee_id);
  if (!emp) fail(404, 'Linked HR employee not found');
  await db.update('org_chart_nodes', node.id, hrFields(emp));
  const all = byId(await db.all('org_chart_nodes'));
  return ok1(withManager(all.get(node.id), all), `${emp.full_name} synced from HR`);
}

async function syncAllFromHR({ db }) {
  const linked = (await db.all('org_chart_nodes')).filter((n) => n.hr_employee_id);
  if (!linked.length) return ok1({ synced: 0 }, 'No linked employees to sync');
  let synced = 0;
  await parallel(linked, async (node) => {
    const emp = await hrEmployee(db, node.hr_employee_id);
    if (!emp) return;
    await db.update('org_chart_nodes', node.id, hrFields(emp));
    synced++;
  });
  return ok1({ synced }, `${synced} employee(s) synced from HR`);
}

async function createNode({ db, body }) {
  let { employee_id, employee_name, designation, department, email, contact_number } = body;
  const { reporting_manager_id, employee_status, sort_order, hr_employee_id } = body;
  let hrPhoto = null;
  if (hr_employee_id) {
    const emp = await hrEmployee(db, hr_employee_id);
    if (emp) {
      employee_id = employee_id?.trim() || emp.employee_code;
      employee_name = employee_name?.trim() || emp.full_name;
      designation = designation || emp.designation;
      department = department || emp.department;
      email = email || emp.email;
      contact_number = contact_number || emp.mobile;
      hrPhoto = emp.photo_url;
    }
  }
  if (!employee_name?.trim()) fail(400, 'Employee name is required');
  const all = await db.all('org_chart_nodes');
  const empId = employee_id?.trim() || nextEmpIdFrom(all);
  if (all.some((n) => n.employee_id === empId)) fail(400, `Employee ID "${empId}" already exists`);
  if (reporting_manager_id && !all.some((n) => n.id === Number(reporting_manager_id))) fail(400, 'Selected reporting manager not found');
  const rec = await db.insert('org_chart_nodes', {
    employee_id: empId, employee_name: employee_name.trim(), designation: designation || null, department: department || null, email: email || null,
    contact_number: contact_number || null, hr_employee_id: hr_employee_id || null, employee_photo: hrPhoto, reporting_manager_id: reporting_manager_id || null,
    employee_status: employee_status || 'active', sort_order: sort_order || 0, created_at: nowIso(),
  });
  return created(ok1(withManager(rec, byId(all)), 'Employee added to org chart'));
}

async function updateNode({ db, params, body }) {
  const all = await db.all('org_chart_nodes');
  const map = byId(all);
  const id = Number(params.id);
  const cur = map.get(id);
  if (!cur) fail(404, 'Employee not found');
  const { employee_id, employee_name, designation, department, email, contact_number, reporting_manager_id, employee_status, sort_order } = body;
  if (reporting_manager_id && Number(reporting_manager_id) === id) fail(400, 'An employee cannot report to themselves');
  if (reporting_manager_id && Number(reporting_manager_id) !== (cur.reporting_manager_id || 0)) {
    let check = Number(reporting_manager_id);
    const visited = new Set([id]);
    while (check) {
      if (visited.has(check)) fail(400, 'This assignment creates a circular reporting relationship');
      visited.add(check);
      check = map.get(check)?.reporting_manager_id || null;
    }
  }
  const newEmpId = employee_id?.trim() || cur.employee_id;
  if (newEmpId !== cur.employee_id && all.some((n) => n.employee_id === newEmpId && n.id !== id)) fail(400, `Employee ID "${newEmpId}" already exists`);
  const patch = {
    employee_id: newEmpId, employee_name: (employee_name || cur.employee_name).trim(), designation: designation ?? cur.designation,
    department: department ?? cur.department, email: email ?? cur.email, contact_number: contact_number ?? cur.contact_number,
    hr_employee_id: body.hr_employee_id !== undefined ? body.hr_employee_id || null : cur.hr_employee_id,
    reporting_manager_id: reporting_manager_id !== undefined ? reporting_manager_id || null : cur.reporting_manager_id,
    employee_status: employee_status || cur.employee_status, sort_order: sort_order ?? cur.sort_order,
  };
  await db.update('org_chart_nodes', id, patch);
  return ok1(withManager({ ...cur, ...patch, reporting_manager_id: patch.reporting_manager_id ? Number(patch.reporting_manager_id) : null }, map), 'Employee updated');
}

async function deleteNode({ db, params, query }) {
  const node = await db.get('org_chart_nodes', params.id);
  if (!node) fail(404, 'Employee not found');
  const subs = await db.all('org_chart_nodes', { reporting_manager_id: node.id });
  const { reassign_to } = query;
  if (subs.length && reassign_to === undefined) fail(409, `This employee has ${subs.length} direct report(s). Provide reassign_to query param (use 0 to make them top-level).`);
  if (subs.length) {
    const newMgr = reassign_to && parseInt(reassign_to, 10) > 0 ? parseInt(reassign_to, 10) : null;
    await parallel(subs, (s) => db.update('org_chart_nodes', s.id, { reporting_manager_id: newMgr }));
  }
  if (node.employee_photo && !node.hr_employee_id) await db.store.deleteFile(node.employee_photo).catch(() => {});
  await db.remove('org_chart_nodes', node.id);
  return ok1({ reassigned: subs.length }, 'Employee deleted');
}

async function toggleStatus({ db, params, body }) {
  const { status } = body;
  if (!['active', 'inactive'].includes(status)) fail(400, 'Invalid status');
  await db.update('org_chart_nodes', params.id, { employee_status: status });
  return ok1({ status }, 'Status updated');
}

async function uploadPhoto({ db, params, body }) {
  const file = getFile(body, 'photo');
  const ext = file?.name ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
  if (!file || !['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext)) fail(400, 'No photo uploaded');
  if (file.size > 5 * 1024 * 1024) fail(400, 'Photo is larger than 5 MB');
  const node = await db.get('org_chart_nodes', params.id);
  if (!node) fail(404, 'Employee not found');
  if (node.employee_photo) await db.store.deleteFile(node.employee_photo).catch(() => {});
  const { url } = await db.store.uploadFile('org-photos', `org_${node.id}${ext}`, file, file.type);
  await db.update('org_chart_nodes', node.id, { employee_photo: url });
  return ok1({ photo_url: url }, 'Photo uploaded');
}

async function getPhoto({ db, params }) {
  const node = await db.get('org_chart_nodes', params.id);
  if (!node?.employee_photo) fail(404, 'No photo');
  return fileResponse(await db.store.readFile(node.employee_photo), 'photo');
}

async function importExcel({ db, body }) {
  const file = getFile(body, 'file');
  if (!file) fail(400, 'No file uploaded');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  const all = await db.all('org_chart_nodes');
  let createdN = 0, updated = 0;
  for (const row of rows) {
    const empId = String(row['Employee ID'] || row.employee_id || '').trim();
    const name = String(row['Employee Name'] || row.employee_name || '').trim();
    if (!name) continue;
    const data = {
      employee_name: name,
      designation: String(row.Designation || '').trim() || null,
      department: String(row.Department || '').trim() || null,
      email: String(row.Email || '').trim() || null,
      contact_number: String(row['Contact Number'] || row.Contact || '').trim() || null,
      employee_status: String(row.Status || 'active').toLowerCase() || 'active',
    };
    const ex = empId && all.find((n) => n.employee_id === empId);
    if (ex) { await db.update('org_chart_nodes', ex.id, data); updated++; }
    else {
      const rec = await db.insert('org_chart_nodes', { employee_id: empId || nextEmpIdFrom(all), ...data, sort_order: 0, created_at: nowIso() });
      all.push(rec);
      createdN++;
    }
  }
  return ok1({ created: createdN, updated }, `Imported: ${createdN} created, ${updated} updated`);
}

const xlsxBlob = (aoa, cols, sheet) => {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = cols.map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: XLSX_MIME });
};

async function exportExcel({ db }) {
  const all = await db.all('org_chart_nodes');
  const map = byId(all);
  const data = [
    ['RSP EXIM — Organization Chart Export'], [],
    ['Employee ID', 'Employee Name', 'Designation', 'Department', 'Email', 'Contact Number', 'Reporting Manager', 'Manager ID', 'Status'],
    ...byOrder(all).map((r) => {
      const m = map.get(r.reporting_manager_id);
      return [r.employee_id, r.employee_name, r.designation || '', r.department || '', r.email || '', r.contact_number || '', m?.employee_name || '', m?.employee_id || '', r.employee_status];
    }),
  ];
  return fileResponse(xlsxBlob(data, [12, 25, 25, 20, 30, 15, 25, 12, 10], 'Org Chart'), 'OrgChart_Export.xlsx');
}

async function downloadTemplate() {
  const data = [
    ['Employee ID', 'Employee Name', 'Designation', 'Department', 'Email', 'Contact Number', 'Status'],
    ['EMP-0001', 'General Manager', 'General Manager', 'Management', 'gm@company.com', '+971-50-0000001', 'active'],
    ['EMP-0002', 'HR Manager', 'HR Manager', 'HR', 'hr@company.com', '+971-50-0000002', 'active'],
    ['', 'Enter More Employees Here...', '', '', '', '', ''],
  ];
  return fileResponse(xlsxBlob(data, [12, 25, 25, 20, 30, 15, 10], 'Org Chart Template'), 'OrgChart_Import_Template.xlsx');
}

export { sortRows };
export default {
  getTree, getDepartments, getNodes, getHREmployees, syncAllFromHR, createNode, updateNode, deleteNode, toggleStatus,
  syncNodeFromHR, uploadPhoto, getPhoto, importExcel, exportExcel, downloadTemplate,
};
