// Port of backend/src/controllers/harmonogramController.js (staff position planning)
import { ok, created, fail, num, byId, nowIso, sortRows } from '../core';

const salary = (e) => {
  const basic = num(e?.basic_salary), housing = num(e?.housing_allowance), transport = num(e?.transport_allowance), other = num(e?.other_allowance);
  return { basic_salary: basic, housing_allowance: housing, transport_allowance: transport, other_allowance: other, actual_ctc: basic + housing + transport + other };
};

function positionView(sp, depts, emps) {
  const e = emps.get(sp.employee_id);
  return {
    ...sp,
    department_name: depts.get(sp.department_id)?.dept_name ?? null,
    full_name: e?.full_name ?? null, employee_code: e?.employee_code ?? null, emp_role: e?.position ?? null,
    ...salary(e),
  };
}

async function loadOne(db, id) {
  const sp = await db.get('staff_positions', id);
  if (!sp) return null;
  const [depts, emp] = await Promise.all([db.departments(), sp.employee_id ? db.get('employees', sp.employee_id) : null]);
  return positionView(sp, depts, new Map(emp ? [[emp.id, emp]] : []));
}

async function getHarmonogram({ db }) {
  const [positions, emps, depts] = await Promise.all([db.all('staff_positions'), db.all('employees'), db.all('departments', {}, { orderBy: 'dept_name' })]);
  const dmap = byId(depts), emap = byId(emps);
  const gradeOrder = (g) => String(g ?? '');
  const sorted = [...positions].sort((a, b) =>
    (num(a.department_id) - num(b.department_id)) || (num(a.sort_order) - num(b.sort_order)) ||
    gradeOrder(a.position_grade).localeCompare(gradeOrder(b.position_grade)) || (a.id - b.id));
  const assigned = new Set(positions.map((p) => p.employee_id).filter(Boolean));
  const unassigned = sortRows(emps.filter((e) => e.is_active === 1 && !assigned.has(e.id)), 'full_name').map((e) => ({
    id: e.id, full_name: e.full_name, employee_code: e.employee_code, emp_role: e.position, is_active: e.is_active,
    ...salary(e), department_name: dmap.get(e.department_id)?.dept_name ?? null,
  }));
  return ok({ positions: sorted.map((p) => positionView(p, dmap, emap)), unassigned, departments: depts.map((d) => ({ id: d.id, dept_name: d.dept_name })) });
}

async function createPosition({ db, body }) {
  const { department_id, position_title, position_grade = 'mid', budgeted_ctc = 0, sort_order = 0, notes } = body;
  if (!position_title?.trim()) fail(400, 'Position title is required');
  const rec = await db.insert('staff_positions', {
    department_id: department_id || null, position_title: position_title.trim(), position_grade, budgeted_ctc: parseFloat(budgeted_ctc) || 0,
    status: 'vacant', sort_order: parseInt(sort_order, 10) || 0, notes: notes || null, created_at: nowIso(), updated_at: nowIso(),
  });
  return created(ok(await loadOne(db, rec.id), 'Position created'));
}

async function updatePosition({ db, params, body }) {
  const existing = await db.get('staff_positions', params.id);
  if (!existing) fail(404, 'Position not found');
  const { department_id, position_title, position_grade, budgeted_ctc, sort_order, notes } = body;
  await db.update('staff_positions', existing.id, {
    department_id: department_id || null, position_title: String(position_title || '').trim(), position_grade,
    budgeted_ctc: parseFloat(budgeted_ctc) || 0, sort_order: parseInt(sort_order, 10) || 0, notes: notes || null, updated_at: nowIso(),
  });
  return ok(await loadOne(db, existing.id), 'Position updated');
}

async function deletePosition({ db, params }) {
  const pos = await db.get('staff_positions', params.id);
  if (!pos) fail(404, 'Position not found');
  if (pos.status === 'filled') fail(400, 'Cannot delete a filled position — unassign the employee first');
  await db.remove('staff_positions', pos.id);
  return ok(null, 'Position deleted');
}

async function assignEmployee({ db, params, body }) {
  const { employee_id } = body;
  if (!employee_id) fail(400, 'employee_id is required');
  const clash = (await db.all('staff_positions', { employee_id })).find((p) => p.id !== Number(params.id));
  if (clash) fail(400, 'This employee is already assigned to another position');
  await db.update('staff_positions', params.id, { employee_id, status: 'filled', updated_at: nowIso() });
  return ok(await loadOne(db, params.id), 'Employee assigned');
}

async function unassignEmployee({ db, params }) {
  await db.update('staff_positions', params.id, { employee_id: null, status: 'vacant', updated_at: nowIso() });
  return ok(await loadOne(db, params.id), 'Employee unassigned — position is now vacant');
}

async function freezePosition({ db, params }) {
  const pos = await db.get('staff_positions', params.id);
  if (!pos) fail(404, 'Position not found');
  if (pos.status === 'filled') fail(400, 'Unassign the employee before freezing');
  await db.update('staff_positions', pos.id, { status: 'frozen', updated_at: nowIso() });
  return ok(null, 'Position frozen');
}

async function activatePosition({ db, params }) {
  await db.update('staff_positions', params.id, { status: 'vacant', updated_at: nowIso() });
  return ok(null, 'Position activated — now vacant');
}

export default { getHarmonogram, createPosition, updatePosition, deletePosition, assignEmployee, unassignEmployee, freezePosition, activatePosition };
