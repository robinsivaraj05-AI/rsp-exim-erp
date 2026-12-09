import { createMockSharePoint } from '../testing/mockSharePoint';
import { createSpStore } from '../store/spStore';
import { createSpClient } from '../store/spClient';
import { provision, checkSetup } from '../provision';
import { makeDb } from '../core';
import { dispatch } from '../router';
import { loadSharePointUser } from '../session';
import { TABLES, listTitle } from '../schema';

let mock, sp, store, db, user;
const blobText = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(b); });

beforeEach(async () => {
  mock = createMockSharePoint({ pageSize: 50 });
  sp = createSpClient({ siteUrl: mock.site, fetchImpl: mock.fetchImpl });
  store = createSpStore({ siteUrl: mock.site, fetchImpl: mock.fetchImpl });
  db = makeDb(store);
});

test('setup creates every list, column, index, group, permission and seed', async () => {
  expect((await checkSetup(sp)).ready).toBe(false);
  await provision(sp, store);
  expect(await checkSetup(sp)).toEqual({ ready: true, missing: [] });
  const emp = mock.lists.get('ERP Employees');
  expect(emp.fields.get('employee_code')).toEqual({ type: 'Text', indexed: true });
  expect(emp.fields.get('basic_salary').type).toBe('Number');
  expect(mock.lists.get('ERP Leave Balances').fields.has('year_x')).toBe(true);
  expect(mock.lists.get('ERP Leave Types').fields.has('name_x')).toBe(true);
  // Payroll lists: only owners + HR Managers; HR lists: owners + both ERP groups
  const managers = mock.groups.get('ERP HR Managers'), staff = mock.groups.get('ERP HR Staff');
  expect([...mock.lists.get('ERP Payroll Entries').roles].sort()).toEqual([3, managers].sort());
  expect([...mock.lists.get('ERP Employees').roles].sort()).toEqual([3, managers, staff].sort());
  // Purchase and inventory lists: owners + Purchase + Stores; shared lists: every ERP group
  const purchase = mock.groups.get('ERP Purchase'), stores = mock.groups.get('ERP Stores');
  const finance = mock.groups.get('ERP Finance');
  expect([...mock.lists.get('ERP Purchase Orders').roles].sort()).toEqual([3, purchase, stores, finance].sort());
  const sales = mock.groups.get('ERP Sales');
  expect([...mock.lists.get('ERP Document Numbers').roles].sort()).toEqual([3, managers, staff, purchase, stores, finance, sales, mock.groups.get('ERP Logistics'), mock.groups.get('ERP Projects'), mock.groups.get('ERP Service'), mock.groups.get('ERP Production'), mock.groups.get('ERP Assets'), mock.groups.get('ERP Expenses')].sort());
  // Sales lists: Sales + Finance; Sales may read products but not change them
  const serviceGroup = mock.groups.get('ERP Service');
  expect([...mock.lists.get('ERP Sales Invoices').roles].sort()).toEqual([3, sales, finance, serviceGroup].sort());
  // Service lists: Service + Finance; Service adds its invoices to Sales Invoices and reads customers, products, staff
  expect([...mock.lists.get('ERP Maintenance Contracts').roles].sort()).toEqual([3, serviceGroup, finance].sort());
  expect(mock.lists.get('ERP Sales Invoices').roleDefs.get(serviceGroup)).toBe(1073741827);
  for (const l of ['ERP Customers', 'ERP Products', 'ERP Staff Directory', 'ERP Projects']) expect(mock.lists.get(l).roleDefs.get(serviceGroup)).toBe(1073741826);
  expect(mock.lists.get('ERP Employees').roles.has(serviceGroup)).toBe(false);
  // Production lists: Production + Stores + Finance; Production moves stock and reads products and warehouses
  const productionGroup = mock.groups.get('ERP Production');
  expect([...mock.lists.get('ERP Production Orders').roles].sort()).toEqual([3, productionGroup, stores, finance].sort());
  for (const l of ['ERP Stock Movements', 'ERP Stock Balances']) expect(mock.lists.get(l).roleDefs.get(productionGroup)).toBe(1073741827);
  for (const l of ['ERP Products', 'ERP Warehouses']) expect(mock.lists.get(l).roleDefs.get(productionGroup)).toBe(1073741826);
  expect(mock.lists.get('ERP Purchase Orders').roles.has(productionGroup)).toBe(false);
  // Asset lists: Assets + Finance; Assets reads suppliers, not the ledger
  const assetsGroup = mock.groups.get('ERP Assets');
  for (const l of ['ERP Fixed Assets', 'ERP Asset Depreciation Schedule', 'ERP Asset Maintenance']) expect([...mock.lists.get(l).roles].sort()).toEqual([3, assetsGroup, finance].sort());
  expect(mock.lists.get('ERP Suppliers').roleDefs.get(assetsGroup)).toBe(1073741826);
  expect(mock.lists.get('ERP Journal Entries').roles.has(assetsGroup)).toBe(false);
  const products = mock.lists.get('ERP Products');
  expect(products.roleDefs.get(sales)).toBe(1073741826);
  expect(products.roleDefs.get(purchase)).toBe(1073741827);
  expect(mock.lists.get('ERP Stock Balances').roles.has(sales)).toBe(false);
  // Logistics lists: Logistics only; it may read suppliers, customers and products
  const logistics = mock.groups.get('ERP Logistics');
  expect([...mock.lists.get('ERP Shipments').roles].sort()).toEqual([3, logistics].sort());
  for (const l of ['ERP Suppliers', 'ERP Customers', 'ERP Products']) expect(mock.lists.get(l).roleDefs.get(logistics)).toBe(1073741826);
  expect(mock.lists.get('ERP Shipping Lines').items).toHaveLength(5);
  expect(mock.lists.get('ERP Shipping Lines').fields.has('name_x')).toBe(true);
  // Project lists: Projects + Finance; Projects reads the staff directory and attendance, not employees
  const projectsGroup = mock.groups.get('ERP Projects');
  const expensesGroup = mock.groups.get('ERP Expenses');
  expect([...mock.lists.get('ERP Projects').roles].sort()).toEqual([3, projectsGroup, finance, mock.groups.get('ERP Service'), expensesGroup].sort());
  // Expense lists: Expenses + Finance + Projects; categories kept by Finance; Expenses reads suppliers, customers, projects and staff names
  expect([...mock.lists.get('ERP Expense Entries').roles].sort()).toEqual([3, expensesGroup, finance, projectsGroup].sort());
  expect(mock.lists.get('ERP Expense Categories').roleDefs.get(expensesGroup)).toBe(1073741826);
  expect(mock.lists.get('ERP Expense Categories').roleDefs.get(finance)).toBe(1073741827);
  expect(mock.lists.get('ERP Expense Categories').items).toHaveLength(41);
  for (const l of ['ERP Suppliers', 'ERP Customers', 'ERP Staff Directory', 'ERP Project Expenses']) expect(mock.lists.get(l).roleDefs.get(expensesGroup)).toBe(1073741826);
  expect(mock.lists.get('ERP Journal Entries').roles.has(expensesGroup)).toBe(false);
  expect(mock.lists.get('ERP Employees').roles.has(expensesGroup)).toBe(false);
  expect(mock.lists.get('ERP Staff Directory').roleDefs.get(projectsGroup)).toBe(1073741826);
  expect(mock.lists.get('ERP Attendance').roleDefs.get(projectsGroup)).toBe(1073741826);
  expect(mock.lists.get('ERP Employees').roles.has(projectsGroup)).toBe(false);
  expect(mock.lists.get('ERP Project Categories').items).toHaveLength(9);
  expect(mock.lists.get('ERP Company Settings').items).toHaveLength(1);
  // Ledger: Finance + HR Managers (payroll posts journals); the rest of Finance: Finance only
  expect([...mock.lists.get('ERP Journal Entries').roles].sort()).toEqual([3, finance, managers].sort());
  expect([...mock.lists.get('ERP Bank Accounts').roles].sort()).toEqual([3, finance].sort());
  expect(mock.lists.get('ERP Chart of Accounts').items).toHaveLength(144);
  expect(mock.lists.get('ERP Fiscal Periods').items).toHaveLength(12);
  expect(mock.lists.get('ERP Warehouses').items).toHaveLength(3);
  expect(mock.lists.get('ERP Product Categories').items).toHaveLength(6);
  expect(mock.lists.get('ERP Attendance Codes').items).toHaveLength(14);
  expect(mock.lists.get('ERP Departments').items).toHaveLength(9);
  // Running setup again changes nothing and adds no duplicate data
  await provision(sp, store);
  expect(mock.lists.get('ERP Departments').items).toHaveLength(9);
  for (const t of Object.keys(TABLES)) expect(mock.lists.has(listTitle(t))).toBe(true);
});

test('store round-trips rows, renamed columns, filters and paging', async () => {
  await provision(sp, store);
  user = await loadSharePointUser(sp);
  expect(user).toMatchObject({ id: 7, roleCode: 'SP_OWNER', email: 'hana@example.com' });
  const lt = await db.one('leave_types', { code: 'AL' });
  expect(lt).toMatchObject({ name: 'Annual Leave', days_per_year: 30, is_paid: 1 });
  const bal = await db.insert('leave_balances', { employee_id: 1, leave_type_id: lt.id, year: 2026, entitled_days: 30 });
  expect((await db.get('leave_balances', bal.id)).year).toBe(2026);
  // 120 rows → three pages of 50
  for (let i = 0; i < 120; i++) await db.insert('attendance', { employee_id: (i % 3) + 1, attendance_date: `2026-03-${String((i % 28) + 1).padStart(2, '0')}`, month: '2026-03', status: 'PR' });
  expect(await db.all('attendance')).toHaveLength(120);
  expect(await db.all('attendance', { employee_id: 2 })).toHaveLength(40);
  expect(await db.all('attendance', { employee_id: [1, 3], month: '2026-03' })).toHaveLength(80);
  const log = mock.log.filter((l) => l.includes('ERP Attendance') && l.includes('$filter')).pop();
  expect(decodeURIComponent(log)).toContain("(employee_id eq 1 or employee_id eq 3) and month eq '2026-03'");
  await db.update('attendance', 1, { status: 'AL', notes: "Auto: O'Brien" });
  expect(await db.get('attendance', 1)).toMatchObject({ status: 'AL', notes: "Auto: O'Brien" });
  expect(await db.get('attendance', 9999)).toBeNull();
  expect(await db.remove('attendance', 1)).toBe(true);
});

test('document numbers stay unique when two people save at once', async () => {
  await provision(sp, store);
  const numbers = await Promise.all(Array.from({ length: 6 }, () => db.docNumber('LVE')));
  expect(new Set(numbers).size).toBe(6);
  expect([...numbers].sort()[5]).toBe('LVE-00006');
});

test('files go to the ERP Files library', async () => {
  await provision(sp, store);
  const { url } = await store.uploadFile('employee-docs/1', 'passport.pdf', new Blob(['%PDF-1']), 'application/pdf');
  expect(url).toMatch(/^https:\/\/contoso\.sharepoint\.com\/sites\/erp\/ERPFiles\/employee-docs\/1\/\d+-passport\.pdf$/);
  expect(await blobText(await store.readFile(url))).toBe('%PDF-1');
  await store.deleteFile(url);
  await expect(store.readFile(url)).rejects.toMatchObject({ status: 404 });
});

test('the HR handlers run unchanged on SharePoint lists', async () => {
  await provision(sp, store);
  user = await loadSharePointUser(sp);
  const call = (method, path, opts = {}) => dispatch({ method, path, user, db, ...opts });
  const e = (await call('POST', '/hr/employees', { body: { full_name: 'Aisha Khan', hire_date: '2020-01-01', basic_salary: 3000, department_id: 3 } })).body.data;
  expect(e.employee_code).toBe('EMP-00001');
  const lr = (await call('POST', '/hr/leave', { body: { employee_id: e.id, leave_type_id: 1, start_date: '2026-03-02', end_date: '2026-03-06' } })).body.data;
  const ap = await call('PATCH', `/hr/leave/${lr.id}/action`, { body: { action: 'approve' } });
  expect(ap.status).toBe(200);
  const view = (await call('GET', '/hr/attendance/month-view', { query: { month: '2026-03' } })).body.data;
  expect(view.attendance).toHaveLength(5);
  const p = await call('POST', '/hr/payroll', { body: { period_name: 'Mar', start_date: '2026-03-01', end_date: '2026-03-31' } });
  expect(p.status).toBe(201);
  const entries = (await call('GET', `/hr/payroll/${p.body.data.id}/entries`)).body.data;
  expect(entries[0]).toMatchObject({ employee_name: 'Aisha Khan', paid_leave_days: 5, absent_days: 17 });
  const profile = await call('GET', `/hr/employees/${e.id}/profile`);
  expect(profile.status).toBe(200);
  expect((await call('GET', '/master/departments')).body.data.find((d) => d.dept_code === 'HR').employee_count).toBe(1);
});

test('the purchase and inventory handlers run on SharePoint lists', async () => {
  await provision(sp, store);
  user = await loadSharePointUser(sp);
  const call = (method, path, opts = {}) => dispatch({ method, path, user, db, ...opts });
  const sup = (await call('POST', '/purchase/suppliers', { body: { company_name: 'Gulf Lift Components' } })).body.data;
  expect(sup.supplier_code).toBe('SUP-00001');
  const prod = (await call('POST', '/inventory/products', { body: { product_name: 'Landing Push Button', cost_price: 65 } })).body.data;
  expect(prod.product_code).toBe('PRD-00001');
  const po = (await call('POST', '/purchase/orders', { body: { supplier_id: sup.id, lines: [{ item_description: 'Push button', item_code: prod.product_code, quantity: 20, unit_price: 65 }] } })).body.data;
  await call('PATCH', `/purchase/orders/${po.id}/action`, { body: { action: 'approve' } });
  const [line] = (await call('GET', `/purchase/orders/${po.id}/lines`)).body.data;
  const grn = await call('POST', '/purchase/grn', { body: { po_id: po.id, lines: [{ po_line_id: line.id, item_description: line.item_description, item_code: line.item_code, quantity_ordered: 20, quantity_received: 20, unit_price: 65 }] } });
  expect(grn.status).toBe(201);
  const bal = (await call('GET', '/inventory/stock-balances')).body;
  expect(bal.data[0]).toMatchObject({ quantity: 20, avg_cost: 65, warehouse_code: 'WH-MAIN' });
  expect(bal.totals).toMatchObject({ line_count: 1, total_qty: 20, total_value: 1300 });
  expect((await call('GET', `/purchase/orders/${po.id}`)).body.data.status).toBe('received');
  const wh = (await call('GET', '/inventory/warehouses')).body.data.find((w) => w.warehouse_code === 'WH-MAIN');
  expect(wh.product_count).toBe(1);
});

test('the finance handlers run on SharePoint lists', async () => {
  await provision(sp, store);
  user = await loadSharePointUser(sp);
  const call = (method, path, opts = {}) => dispatch({ method, path, user, db, ...opts });
  const acc = async (code) => (await db.one('chart_of_accounts', { account_code: code })).id;
  const lines = [{ account_id: await acc('1121'), debit_amount: 500 }, { account_id: await acc('4130'), credit_amount: 500 }];
  const je = await call('POST', '/finance/journal', { body: { entry_date: '2026-12-01', description: 'Service income', lines } });
  expect(je.status).toBe(201);
  expect((await call('POST', `/finance/journal/${je.body.data.id}/post`)).status).toBe(200);
  const tb = (await call('GET', '/finance/reports/trial-balance', { query: { as_of_date: '2026-12-31' } })).body.data;
  expect(tb.totals).toEqual({ debit: 500, credit: 500, is_balanced: true });
  const ledger = (await call('GET', `/finance/accounts/${await acc('4130')}/ledger`)).body.data;
  expect(ledger.lines.map((l) => [l.entry_no, l.running_balance])).toEqual([['JV-00001', 500]]);
  expect((await db.one('chart_of_accounts', { account_code: '1121' })).current_balance).toBe(500);
  // The ledger asks SharePoint for the posted entries, not the whole list
  expect(mock.log.some((l) => l.includes('ERP Journal Entries') && l.includes('$filter') && l.includes('status'))).toBe(true);
});

test('the sales handlers run on SharePoint lists', async () => {
  await provision(sp, store);
  user = await loadSharePointUser(sp);
  const call = (method, path, opts = {}) => dispatch({ method, path, user, db, ...opts });
  const c = (await call('POST', '/sales/customers', { body: { company_name: 'Marina Heights' } })).body.data;
  const so = (await call('POST', '/sales/orders', { body: { customer_id: c.id, lines: [{ description: 'AMC', quantity: 1, unit_price: 2000, tax_pct: 5 }] } })).body.data;
  expect(so.total_amount).toBe(2100);
  const inv = await call('POST', '/sales/invoices', { body: { customer_id: c.id, sales_order_id: so.id, invoice_date: '2026-12-01' } });
  expect(inv.body.data.total_amount).toBe(2100);
  await call('POST', '/sales/payments', { body: { customer_id: c.id, amount: 2100 } });
  const invs = (await call('GET', '/sales/invoices')).body.data;
  expect(invs[0]).toMatchObject({ status: 'paid', balance_due: 0, customer_name: 'Marina Heights', order_number: so.order_number });
  expect((await call('GET', '/sales/customers')).body.data[0]).toMatchObject({ total_ordered: 2100 });
});

test('the logistics handlers run on SharePoint lists', async () => {
  await provision(sp, store);
  user = await loadSharePointUser(sp);
  const call = (method, path, opts = {}) => dispatch({ method, path, user, db, ...opts });
  const lines = (await call('GET', '/logistics/shipping-lines')).body.data;
  const r = await call('POST', '/logistics/shipments', { body: { shipment_type: 'import', shipment_date: '2026-12-01', shipping_line_id: lines[0].id, cargo_value: 1000, freight_cost: 100, items: [{ quantity: 2, description: 'Motor' }] } });
  expect(r.status).toBe(201);
  await call('PATCH', `/logistics/shipments/${r.body.data.id}/status`, { body: { status: 'in_transit' } });
  const list = (await call('GET', '/logistics/shipments')).body.data;
  expect(list[0]).toMatchObject({ shipment_number: 'SHP-00001', status: 'in_transit', total_landed_cost: 1100, shipping_line_name: lines[0].name });
  expect((await call('GET', `/logistics/shipments/${r.body.data.id}`)).body.data.items).toHaveLength(1);
});

test('the project handlers run on SharePoint lists', async () => {
  await provision(sp, store);
  user = await loadSharePointUser(sp);
  const call = (method, path, opts = {}) => dispatch({ method, path, user, db, ...opts });
  const e = (await call('POST', '/hr/employees', { body: { full_name: 'Ravi Fitter', hire_date: '2024-01-01', designation: 'Lift Technician', basic_salary: 2600 } })).body.data;
  expect((await db.all('staff_directory'))[0]).toMatchObject({ employee_id: e.id, full_name: 'Ravi Fitter', daily_cost_rate: 100 });
  const p = (await call('POST', '/projects', { body: { project_name: 'Tower A lifts', total_working_days: 20 } })).body.data;
  expect(p.project_number).toBe('PROJ-0001');
  await call('POST', `/projects/${p.id}/estimation/manpower`, { body: { designation: 'Technician', employee_id: e.id, quantity: 2, working_days: 20 } });
  const est = (await call('GET', `/projects/${p.id}/estimation`)).body.data;
  expect(est).toMatchObject({ total_manpower_cost: 4000, estimation_number: 'EST-0001' });
  expect(est.manpower_items[0]).toMatchObject({ daily_rate: 100, employee_name: 'Ravi Fitter' });
});
