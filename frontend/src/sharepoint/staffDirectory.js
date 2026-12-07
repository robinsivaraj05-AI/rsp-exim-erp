// The staff directory: employee names, designations and daily cost rates
// without the salary breakdown, for people who cost project manpower
// (ERP Projects) but may not open the employee list. Every save of an
// employee updates it; setup rebuilds it from the employee list.
import { num, round2, nowIso } from './core';

// Daily cost of an employee: monthly gross / 26 working days (as in the
// server version's project costing)
export const dailyCostRate = (e) =>
  round2((num(e.basic_salary) + num(e.housing_allowance) + num(e.transport_allowance) + num(e.other_allowance)) / 26);

const entry = (e) => ({
  employee_id: e.id, employee_code: e.employee_code || null, full_name: e.full_name || null, designation: e.designation || null,
  department_id: e.department_id || null, is_active: num(e.is_active) ? 1 : 0, employment_status: e.employment_status || null,
  daily_cost_rate: dailyCostRate(e), updated_at: nowIso(),
});

export async function syncStaff(store, employee) {
  if (!employee?.id) return;
  try {
    const [row] = await store.select('staff_directory', { employee_id: employee.id });
    if (row) await store.update('staff_directory', row.id, entry(employee));
    else await store.insert('staff_directory', entry(employee));
  } catch (e) {
    // The directory may not exist yet (before setup is run again)
    console.warn('Staff directory not updated:', e.message);
  }
}

export async function rebuildStaffDirectory(store) {
  const [emps, dir] = await Promise.all([store.select('employees'), store.select('staff_directory')]);
  const have = new Map(dir.map((d) => [d.employee_id, d]));
  for (const e of emps) {
    const d = have.get(e.id);
    if (d) await store.update('staff_directory', d.id, entry(e));
    else await store.insert('staff_directory', entry(e));
  }
}
