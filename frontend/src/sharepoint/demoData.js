// Sample people for the local preview (never written to SharePoint).
export async function seedDemoData(db) {
  const people = [
    ['Aisha Khan', 'HR Manager', 3, 9000, 4000, 1000],
    ['Rahul Menon', 'Accountant', 2, 6500, 2500, 800],
    ['Maria Santos', 'Sales Executive', 4, 5000, 2000, 800],
    ['Omar Haddad', 'Warehouse Supervisor', 7, 4500, 1800, 600],
    ['Li Wei', 'IT Administrator', 9, 7000, 2500, 800],
    ['Fatima Noor', 'Logistics Coordinator', 6, 5200, 2000, 700],
  ];
  const ids = [];
  for (let i = 0; i < people.length; i++) {
    const [full_name, designation, department_id, basic_salary, housing_allowance, transport_allowance] = people[i];
    const code = await db.docNumber('EMP');
    const e = await db.insert('employees', {
      employee_code: code, full_name, designation, department_id, basic_salary, housing_allowance, transport_allowance,
      hire_date: `202${i % 5}-0${(i % 8) + 1}-15`, email: `${full_name.split(' ')[0].toLowerCase()}@example.com`,
      nationality: ['IND', 'IND', 'PHL', 'JOR', 'CHN', 'PAK'][i], employment_type: 'full_time', is_active: 1, employment_status: 'active',
      passport_expiry: i === 2 ? '2027-01-20' : '2030-05-01', visa_expiry: i === 3 ? '2027-02-10' : '2028-09-30',
    });
    ids.push(e.id);
    const types = await db.all('leave_types', { is_active: 1 });
    for (const lt of types) await db.insert('leave_balances', { employee_id: e.id, leave_type_id: lt.id, year: new Date().getFullYear(), entitled_days: lt.days_per_year });
  }
  const ceo = await db.insert('org_chart_nodes', { employee_id: 'EMP-0001', employee_name: 'Managing Director', designation: 'Managing Director', department: 'Management', employee_status: 'active', sort_order: 0 });
  await db.insert('org_chart_nodes', { employee_id: 'EMP-00001', employee_name: 'Aisha Khan', designation: 'HR Manager', department: 'Human Resources', hr_employee_id: ids[0], reporting_manager_id: ceo.id, employee_status: 'active', sort_order: 1 });
  await db.insert('org_chart_nodes', { employee_id: 'EMP-00002', employee_name: 'Rahul Menon', designation: 'Accountant', department: 'Finance & Accounts', hr_employee_id: ids[1], reporting_manager_id: ceo.id, employee_status: 'active', sort_order: 2 });
  await db.insert('leave_requests', { request_number: 'LVE-00001', employee_id: ids[2], leave_type_id: 1, start_date: '2026-12-21', end_date: '2026-12-31', days_requested: 11, reason: 'Year-end holiday', status: 'pending', created_at: new Date().toISOString() });
}
