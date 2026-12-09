// Sample data for the local preview (never written to SharePoint).
import purchase from './handlers/purchase';
import inventory from './handlers/inventory';
import finance from './handlers/finance';
import fxe from './handlers/fixedExpenses';
import sales from './handlers/sales';
import logistics from './handlers/logistics';
import projects from './handlers/projects';
import service, { addMonths } from './handlers/service';
import production from './handlers/production';
import assets, { accountCodes } from './handlers/assets';
import { writeJournal, accountIdByCode } from './handlers/ledger';
import expenses from './handlers/expenses';
import visa from './handlers/visa';
import { addMovement } from './handlers/stock';
import { today, addDays } from './core';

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

  await seedPurchaseDemo(db);
  await seedFinanceDemo(db);
  await seedSalesDemo(db);
  await seedLogisticsDemo(db);
  await seedProjectsDemo(db);
  await seedProductionDemo(db);
  await seedServiceDemo(db);
  await seedAssetsDemo(db);
  await seedExpensesDemo(db);
  await seedVisaDemo(db);
}

// Suppliers, products, an approved and received order, and an issue slip,
// created through the same handlers the screens use
export async function seedPurchaseDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const sup = [];
  for (const [company_name, contact_person, city, supplier_type] of [
    ['Gulf Lift Components LLC', 'Ahmed Saleh', 'Dubai', 'local'],
    ['Shanghai Elevator Parts Co.', 'Chen Hao', 'Shanghai', 'manufacturer'],
    ['Emirates Steel Wire Trading', 'Ravi Nair', 'Sharjah', 'trader'],
  ]) sup.push((await call(purchase.createSupplier, { company_name, contact_person, city, supplier_type, email: `${contact_person.split(' ')[0].toLowerCase()}@example.com` })).data);
  const cats = await db.all('product_categories');
  const spare = cats.find((c) => c.category_code === 'SPARE')?.id, raw = cats.find((c) => c.category_code === 'RAW')?.id;
  const prods = [];
  for (const [product_name, category_id, cost_price, reorder_level] of [
    ['Door Operator Motor', spare, 1850, 2], ['Steel Hoist Rope 10mm (m)', raw, 14, 200], ['Landing Push Button', spare, 65, 20], ['Guide Shoe Insert', spare, 38, 30],
  ]) prods.push((await call(inventory.createProduct, { product_name, category_id, cost_price, selling_price: Math.round(cost_price * 1.4), reorder_level, product_type: 'raw_material' })).data);

  const po = (await call(purchase.createPurchaseOrder, {
    supplier_id: sup[0].id, po_date: '2026-11-20', delivery_date: '2026-12-01', lines: [
      { item_description: 'Door Operator Motor', item_code: prods[0].product_code, quantity: 4, unit_price: 1850 },
      { item_description: 'Landing Push Button', item_code: prods[2].product_code, quantity: 50, unit_price: 65 },
    ],
  })).data;
  await call(purchase.approvePurchaseOrder, { action: 'approve' }, { id: po.id });
  const lines = (await call(purchase.getPOLines, {}, { poId: po.id })).data;
  await call(purchase.createGRN, {
    po_id: po.id, grn_date: '2026-12-02', delivery_note: 'DN-4471',
    lines: lines.map((l) => ({ po_line_id: l.id, item_description: l.item_description, item_code: l.item_code, quantity_ordered: l.quantity, quantity_received: l.quantity, quantity_rejected: l.line_no === 2 ? 2 : 0, unit_price: l.unit_price })),
  });
  await call(purchase.createPurchaseOrder, {
    supplier_id: sup[2].id, po_date: '2026-12-04', lines: [{ item_description: 'Steel Hoist Rope 10mm (m)', item_code: prods[1].product_code, quantity: 600, unit_price: 14 }],
  });
  await call(purchase.createPurchaseRequest, {
    request_date: '2026-12-05', purpose: 'Spares for Al Barsha tower maintenance', priority: 'high',
    lines: [{ item_description: 'Guide Shoe Insert', item_code: prods[3].product_code, quantity: 40, estimated_price: 38 }],
  });
  const wh = (await db.all('warehouses')).sort((a, b) => a.id - b.id)[0];
  await call(inventory.createIssueSlip, { issued_to: 'Aisha Khan', department: 'Installation', project_ref: 'PRJ-BARSHA', warehouse_id: wh.id, lines: [{ product_id: prods[2].id, quantity: 6 }] });
}

// A bank account, capital, vouchers, a draft journal and fixed expenses
export async function seedFinanceDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const acc = new Map((await db.all('chart_of_accounts')).map((a) => [a.account_code, a.id]));
  const bank = (await call(finance.createBankAccount, {
    account_code: 'BNK-ENBD', account_name: 'Emirates NBD Current', bank_name: 'Emirates NBD', account_number: '1012345678901',
    iban: 'AE070331234567890123456', currency_code: 'AED', coa_account_id: acc.get('1121'),
  })).data;
  const capital = (await call(finance.createJournalEntry, {
    entry_date: '2026-11-01', description: 'Share capital paid in', entry_type: 'opening', lines: [
      { account_id: acc.get('1121'), debit_amount: 250000, credit_amount: 0 }, { account_id: acc.get('3100'), debit_amount: 0, credit_amount: 250000 },
    ],
  })).data;
  await call(finance.postJournalEntry, {}, { id: capital.id });
  const rent = (await call(finance.createVoucher, {
    type: 'payment', voucher_date: '2026-12-01', payment_type: 'bank_transfer', paid_to: 'Al Futtaim Properties', party_type: 'other',
    bank_account_id: bank.id, account_id: acc.get('6210'), amount: 18000, description: 'Office rent Q4',
  })).data;
  await call(finance.approveVoucher, {}, { type: 'payment', id: rent.id });
  const receipt = (await call(finance.createVoucher, {
    type: 'receipt', voucher_date: '2026-12-03', payment_type: 'cheque', received_from: 'Al Barsha Towers LLC', party_type: 'customer',
    bank_account_id: bank.id, account_id: acc.get('4130'), amount: 42500, cheque_no: '004417', description: 'Annual maintenance contract',
  })).data;
  await call(finance.approveVoucher, {}, { type: 'receipt', id: receipt.id });
  await call(finance.createVoucher, {
    type: 'payment', voucher_date: '2026-12-05', payment_type: 'cash', paid_to: 'Etisalat', party_type: 'other',
    account_id: acc.get('6230'), amount: 1250, description: 'Internet and phones, December',
  });
  await call(finance.createJournalEntry, {
    entry_date: '2026-12-05', description: 'Accrued audit fee', lines: [
      { account_id: acc.get('6610'), debit_amount: 7500, credit_amount: 0 }, { account_id: acc.get('2160'), debit_amount: 0, credit_amount: 7500 },
    ],
  });
  const lease = (await call(fxe.createFixedExpense, {
    expense_name: 'Warehouse lease - Al Quoz', category: 'Rent & Lease', amount: 9500, frequency: 'monthly', due_day: 5,
    vendor_name: 'Al Quoz Real Estate', account_id: acc.get('6210'), start_date: '2026-09-01',
  })).data;
  await call(fxe.markPaid, { period_month: 11, period_year: 2026, paid_date: '2026-11-05', payment_ref: 'TRF-88213' }, { id: lease.id });
  await call(fxe.createFixedExpense, {
    expense_name: 'Fleet insurance', category: 'Insurance', amount: 24000, frequency: 'yearly', due_day: 15,
    vendor_name: 'Oman Insurance', account_id: acc.get('6620'), start_date: '2026-03-15',
  });
  await call(fxe.createFixedExpense, {
    expense_name: 'Microsoft 365 licences', category: 'Subscriptions', amount: 1100, frequency: 'monthly', due_day: 1,
    vendor_name: 'Microsoft', account_id: acc.get('6230'), start_date: '2026-01-01',
  });
}

// Customers, leads, a quotation turned into an order, invoices and a receipt
export async function seedSalesDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const cust = [];
  for (const [company_name, contact_person, city, customer_type, payment_terms] of [
    ['Al Barsha Towers LLC', 'Yousef Karim', 'Dubai', 'wholesale', 30],
    ['Marina Heights Owners Association', 'Lina Fares', 'Dubai', 'other', 45],
    ['Sharjah Municipality - Facilities', 'Hamad Ali', 'Sharjah', 'government', 60],
  ]) cust.push((await call(sales.createCustomer, { company_name, contact_person, city, customer_type, payment_terms, country_code: 'ARE', email: `${contact_person.split(' ')[0].toLowerCase()}@example.com` })).data);
  await call(sales.createLead, { company_name: 'Jumeirah Village Mall', contact_name: 'Sara Mansour', source: 'referral', estimated_value: 380000, probability: 40, expected_close: '2027-02-28' });
  const lead2 = (await call(sales.createLead, { company_name: 'Creek Hotel Group', contact_name: 'Omar Siddiqui', source: 'exhibition', estimated_value: 120000, probability: 60 })).data;
  await call(sales.updateLeadStatus, { status: 'proposal' }, { id: lead2.id });
  const products = await db.all('products');
  const prod = (name) => products.find((p) => p.product_name === name);
  const motor = prod('Door Operator Motor'), button = prod('Landing Push Button');
  const qt = (await call(sales.createQuotation, {
    customer_id: cust[0].id, quotation_date: '2026-11-25', valid_until: '2026-12-25', delivery_terms: 'Installed', lines: [
      { product_id: motor.id, description: 'Door operator motor, supplied and installed', quantity: 2, unit_price: 3200, tax_pct: 5 },
      { product_id: button.id, description: 'Landing push button', quantity: 12, unit_price: 120, tax_pct: 5 },
    ],
  })).data;
  await call(sales.updateQuotationStatus, { status: 'accepted' }, { id: qt.id });
  const so = (await call(sales.convertQuotationToSO, { delivery_date: '2026-12-15' }, { id: qt.id })).data;
  await call(sales.updateOrderStatus, { status: 'confirmed' }, { id: so.id });
  await call(sales.createSalesInvoice, { customer_id: cust[0].id, sales_order_id: so.id, invoice_date: '2026-12-01' });
  await call(sales.createQuotation, {
    customer_id: cust[1].id, quotation_date: '2026-12-03', valid_until: '2027-01-02', lines: [{ description: 'Annual maintenance contract, 4 lifts', quantity: 1, unit_price: 48000, tax_pct: 5 }],
  });
  const amc = (await call(sales.createSalesOrder, {
    customer_id: cust[2].id, order_date: '2026-10-10', lines: [{ description: 'Escalator modernisation, Al Majaz', quantity: 1, unit_price: 96000, tax_pct: 5 }],
  })).data;
  await call(sales.createSalesInvoice, { customer_id: cust[2].id, sales_order_id: amc.id, invoice_date: '2026-10-15', total_amount: 50400 });
  await call(sales.createCustomerPayment, { customer_id: cust[2].id, payment_date: '2026-11-20', amount: 30000, payment_method: 'bank_transfer', reference_no: 'SHJ-PAY-7781' });
}

// An import on the water, an export being booked and a delivered import
export async function seedLogisticsDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const lines = new Map((await db.all('shipping_lines')).map((l) => [l.code, l.id]));
  const [supplier] = await db.all('suppliers');
  const [customer] = await db.all('customers');
  const motor = (await db.all('products')).find((p) => p.product_name === 'Door Operator Motor');
  const imp = (await call(logistics.createShipment, {
    shipment_type: 'import', shipment_date: '2026-11-18', eta_date: '2026-12-12', supplier_id: supplier?.id, shipping_line_id: lines.get('MSC'),
    vessel_name: 'MSC Aurora', voyage_number: 'FA647E', bl_number: 'MEDUSH4471203', container_number: 'MSCU7781203', container_type: '40HC',
    port_of_loading: 'Shanghai', port_of_discharge: 'Jebel Ali', country_of_origin: 'CHN', country_of_dest: 'ARE', incoterms: 'CIF',
    cargo_value: 182000, freight_cost: 9800, insurance_cost: 1200, customs_duty: 9100, other_charges: 2400,
    items: [{ product_id: motor?.id, quantity: 20, unit: 'PCS', gross_weight_kg: 640, volume_cbm: 4.2 }],
  })).data;
  await call(logistics.updateShipmentStatus, { status: 'in_transit', atd_date: '2026-11-20' }, { id: imp.id });
  const exp = (await call(logistics.createShipment, {
    shipment_type: 'export', shipment_date: '2026-12-04', eta_date: '2026-12-20', customer_id: customer?.id, shipping_line_id: lines.get('MAERSK'),
    port_of_loading: 'Jebel Ali', port_of_discharge: 'Sohar', country_of_origin: 'ARE', country_of_dest: 'OMN', incoterms: 'FOB', container_type: '20GP',
    cargo_value: 64000, freight_cost: 2100, notes: 'Escalator step chain and handrails',
  })).data;
  await call(logistics.updateShipmentStatus, { status: 'booked' }, { id: exp.id });
  const done = (await call(logistics.createShipment, {
    shipment_type: 'import', shipment_date: '2026-09-02', eta_date: '2026-09-25', supplier_id: supplier?.id, shipping_line_id: lines.get('CMA'),
    bl_number: 'CMDU9921045', container_number: 'CMAU4410921', container_type: '20GP', port_of_loading: 'Genoa', port_of_discharge: 'Jebel Ali',
    incoterms: 'FOB', cargo_value: 74500, freight_cost: 5200, insurance_cost: 600, customs_duty: 3725,
  })).data;
  await call(logistics.updateShipmentStatus, { status: 'delivered', atd_date: '2026-09-04', ata_date: '2026-09-24' }, { id: done.id });
}

// An active lift installation with stages, manpower, expenses and a claim,
// and an escalator project still in estimation
export async function seedProjectsDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}, query = {}) => fn({ db, body, params, query, user });
  const [customer] = await db.all('customers');
  const cats = new Map((await db.all('project_categories')).map((c) => [c.category_code, c.id]));
  const staff = await db.all('staff_directory');
  const p = (await call(projects.createProject, {
    project_name: 'Marina Heights – 2 passenger lifts, 13 stops', customer_id: customer?.id, project_category_id: cats.get('LIFT_NEW'),
    site_location: 'Dubai Marina, Tower B', planned_start_date: '2026-10-01', estimated_end_date: '2027-01-31', total_working_days: 90,
    scope_of_work: 'Supply, installation, testing and commissioning of 2 × 1000 kg MRL passenger lifts, 1.75 m/s, 13 stops',
    project_manager_id: staff[0]?.employee_id,
  })).data;
  await call(projects.addManpowerItem, { designation: 'Lift Technician', quantity: 2, working_days: 90, daily_rate: 260 }, { id: p.id });
  await call(projects.addManpowerItem, { designation: 'Helper', quantity: 2, working_days: 90, daily_rate: 120 }, { id: p.id });
  for (const [category_code, description, quantity, unit, unit_rate] of [
    ['materials', 'MRL machine, controller and car package', 2, 'set', 98000], ['materials', 'Guide rails, brackets and fixings', 2, 'set', 14500],
    ['materials', 'Landing doors (13 per lift)', 26, 'pcs', 2400], ['equipment', 'Scaffolding and chain blocks', 1, 'lot', 9000],
    ['transportation', 'Site transport', 1, 'trip', 150],
  ]) await call(projects.addLineItem, { category_code, description, quantity, unit, unit_rate, is_per_day: category_code === 'transportation' ? 1 : 0 }, { id: p.id });
  await call(projects.updateEstimationConfig, { markup_type: 'markup_on_cost', markup_percentage: 18, contingency_percentage: 3, overhead_percentage: 7, apply_vat: 1, vat_percentage: 5 }, { id: p.id });
  await call(projects.approveEstimation, { action: 'approve', notes: 'Checked against supplier quote' }, { id: p.id });
  const q = (await call(projects.generateQuotation, { payment_terms: '30% advance, 40% on delivery, 20% on testing, 10% on handover', validity_date: '2026-10-31', discount_percentage: 2 }, { id: p.id })).data;
  for (const action of ['review', 'approve', 'submit', 'accept']) await call(projects.updateQuotationStatus, { action }, { id: p.id, qid: q.id });
  await call(projects.convertToProject, {}, { id: p.id, qid: q.id });
  const stages = new Map((await db.all('project_milestones', { project_id: p.id })).map((m) => [m.stage_code, m]));
  const planned = { ORDER: '2026-10-01', SURVEY: '2026-10-08', DRAWINGS: '2026-10-20', DELIVERY: '2026-11-20', RAILS: '2026-12-05', MACHINE: '2026-12-20', DOORS: '2027-01-05', WIRING: '2027-01-15', TESTING: '2027-01-22', INSPECTION: '2027-01-27', HANDOVER: '2027-01-31' };
  for (const [code, date] of Object.entries(planned)) await call(projects.updateMilestone, { planned_date: date }, { id: p.id, mid: stages.get(code).id });
  for (const [code, date] of [['ORDER', '2026-10-01'], ['SURVEY', '2026-10-07'], ['DRAWINGS', '2026-10-22'], ['DELIVERY', '2026-11-24']]) {
    await call(projects.completeMilestone, { actual_date: date }, { id: p.id, mid: stages.get(code).id });
  }
  const adv = (await call(projects.invoiceMilestone, { invoice_date: '2026-10-02' }, { id: p.id, mid: stages.get('ORDER').id })).data;
  await call(projects.updateInvoiceStatus, { status: 'paid', payment_date: '2026-10-15', payment_reference: 'TT-55120' }, { id: p.id, invId: adv.id });
  await call(projects.invoiceMilestone, { invoice_date: '2026-11-25' }, { id: p.id, mid: stages.get('DELIVERY').id });
  await call(projects.updateMilestone, { status: 'in_progress' }, { id: p.id, mid: stages.get('RAILS').id });
  for (const s of staff.slice(0, 3)) {
    await call(projects.createAllocation, { allocation_date: '2026-12-03', employee_id: s.employee_id, project_id: p.id, working_hours: 8, overtime_hours: 1 });
  }
  for (const [expense_date, expense_category, description, quantity, unit_rate, payment_status] of [
    ['2026-11-26', 'transportation', 'Crane hire for machine lifting', 1, 3500, 'paid'], ['2026-12-01', 'materials', 'Anchor bolts and shims', 1, 860, 'paid'],
    ['2026-12-03', 'food', 'Site team meals', 5, 25, 'unpaid'],
  ]) await call(projects.addExpense, { project_id: p.id, expense_date, expense_category, description, quantity, unit_rate, payment_status, payment_method: 'cash' }, { id: p.id });
  await call(projects.saveProgressLog, {
    log_date: '2026-12-03', completion_percentage: 30, planned_activities: 'Rail alignment, lift 1', completed_activities: 'Brackets fixed floors 1–7, lift 1',
    safety_observations: 'Shaft barriers in place on all landings', tomorrows_plan: 'Brackets floors 8–13',
  }, { id: p.id });

  const esc = (await call(projects.createProject, {
    project_name: 'City Mall – 4 escalators', project_category_id: cats.get('ESC'), site_location: 'Al Qusais', total_working_days: 60, planned_start_date: '2027-02-01',
  })).data;
  await call(projects.addLineItem, { category_code: 'materials', description: 'Escalator 30°, 1000 mm step, 5.5 m rise', quantity: 4, unit: 'unit', unit_rate: 165000 }, { id: esc.id });
}

// Lifts under contract, under warranty and with no cover; an active AMC with
// its visits and billing, open breakdown calls (one entrapment), a completed
// visit with its checklist, and inspections (one certificate expiring).
// Dates follow today so the preview always looks current.
export async function seedServiceDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const now = today();
  const customers = await db.all('customers');
  const cust = (name) => customers.find((c) => c.company_name.startsWith(name))?.id || customers[0]?.id;
  const staff = await db.all('staff_directory');
  const [marinaProject] = await db.all('projects');
  const lift = async (b) => (await call(service.createLift, b)).data.id;
  const ab1 = await lift({ customer_id: cust('Al Barsha'), building_name: 'Al Barsha Tower 1', site_address: 'Al Barsha 1, Dubai', city: 'Dubai', unit_type: 'passenger', brand: 'Jizoku', model: 'JZ-MRL 1000', serial_number: 'JZ21-0418', controller_type: 'Microprocessor VVVF', drive_type: 'Gearless MRL', capacity_kg: 1000, persons: 13, speed_mps: 1.75, stops: 16, floors_served: 'B1, G, 1–14', installed_date: '2021-03-10', handover_date: '2021-04-01' });
  const ab2 = await lift({ customer_id: cust('Al Barsha'), building_name: 'Al Barsha Tower 1', site_address: 'Al Barsha 1, Dubai', city: 'Dubai', unit_type: 'passenger', brand: 'Jizoku', model: 'JZ-MRL 1000', serial_number: 'JZ21-0419', controller_type: 'Microprocessor VVVF', drive_type: 'Gearless MRL', capacity_kg: 1000, persons: 13, speed_mps: 1.75, stops: 16, floors_served: 'B1, G, 1–14', installed_date: '2021-03-10', handover_date: '2021-04-01' });
  const ab3 = await lift({ customer_id: cust('Al Barsha'), building_name: 'Al Barsha Tower 1', site_address: 'Al Barsha 1, Dubai', city: 'Dubai', unit_type: 'goods', brand: 'Jizoku', model: 'JZ-G 2000', serial_number: 'JZ21-0420', drive_type: 'Geared', capacity_kg: 2000, speed_mps: 1, stops: 16, installed_date: '2021-03-10', handover_date: '2021-04-01' });
  const mh = await lift({ customer_id: cust('Marina'), building_name: 'Marina Heights Tower A', site_address: 'Dubai Marina', city: 'Dubai', unit_type: 'passenger', brand: 'Jizoku', model: 'JZ-MRL 1000', serial_number: 'JZ26-0102', capacity_kg: 1000, persons: 13, speed_mps: 1.75, stops: 13, installed_date: addMonths(now, -5), handover_date: addMonths(now, -4), project_id: marinaProject?.id || null });
  const esc = await lift({ customer_id: cust('Sharjah'), building_name: 'Al Majaz Waterfront', site_address: 'Al Majaz, Sharjah', city: 'Sharjah', unit_type: 'escalator', brand: 'Other', model: 'ESC 30°', serial_number: 'ES-17-5521', speed_mps: 0.5, installed_date: '2017-06-01', handover_date: '2017-07-01' });

  // Active AMC for the Al Barsha lifts, started about 7 months ago
  const start = `${addMonths(now, -7).slice(0, 7)}-01`;
  const amc = (await call(service.createContract, {
    customer_id: cust('Al Barsha'), contract_type: 'comprehensive', start_date: start, visits_per_year: 12, billing_frequency: 'quarterly',
    contract_value: 54000, vat_pct: 5, response_emergency_min: 45, response_normal_hours: 4, lift_ids: [ab1, ab2, ab3],
  })).data;
  await call(service.activateContract, {}, { id: amc.id });
  const bills = (await db.all('service_billings', { contract_id: amc.id })).sort((a, b) => a.period_no - b.period_no);
  for (const b of bills.slice(0, 2)) await call(service.invoiceBilling, { invoice_date: b.period_start }, { id: amc.id, billingId: b.id });
  // Past visits done, last month's one on lift 2 missed so it shows overdue
  const visits = (await db.all('service_visits', { contract_id: amc.id })).filter((v) => v.scheduled_date < now);
  const tech = staff[3]?.employee_id || staff[0]?.employee_id;
  const lastMonth = addMonths(now, -1).slice(0, 7);
  for (const v of visits) {
    if (v.lift_id === ab2 && v.month >= lastMonth) continue;
    const detail = v.scheduled_date >= addMonths(now, -1) && v.lift_id === ab1;
    await call(service.completeVisit, {
      completed_date: v.scheduled_date, technician_id: tech, time_in: '09:00', time_out: '10:30', customer_rep: 'Building security',
      checklist: detail ? [{ item: 'Door safety edge / light curtain', result: 'attention', remarks: 'Two beams misaligned, realigned; replace curtain at next visit' }] : [],
      findings: detail ? 'Light curtain intermittent on landing 7' : 'All checks normal', recommendations: detail ? 'Replace car door light curtain' : null,
    }, { id: v.id });
  }
  // Expired AMC, now renewed as a draft, for the escalator
  const old = (await call(service.createContract, { customer_id: cust('Sharjah'), contract_type: 'non_comprehensive', start_date: addDays(addMonths(now, -12), -20), visits_per_year: 6, billing_frequency: 'yearly', contract_value: 18000, lift_ids: [esc] })).data;
  await call(service.activateContract, {}, { id: old.id });
  for (const b of await db.all('service_billings', { contract_id: old.id })) await call(service.invoiceBilling, { invoice_date: b.period_start }, { id: old.id, billingId: b.id });
  for (const v of await db.all('service_visits', { contract_id: old.id })) if (v.scheduled_date < now) await call(service.completeVisit, { completed_date: v.scheduled_date, technician_id: tech }, { id: v.id });
  await call(service.renewContract, { increase_pct: 5 }, { id: old.id });

  // Breakdown calls
  const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const c1 = (await call(service.createCall, { lift_id: ab1, reported_at: hoursAgo(26), caller_name: 'Security desk', caller_phone: '+971 4 555 0101', priority: 'high', description: 'Car stops between floors 9 and 10 intermittently' })).data;
  await call(service.assignCall, { assigned_to: tech }, { id: c1.id });
  await call(service.attendCall, { attended_at: hoursAgo(23) }, { id: c1.id });
  await call(service.resolveCall, { resolved_at: hoursAgo(21), root_cause: 'Worn landing door roller at floor 10', action_taken: 'Replaced door roller set and adjusted interlock', parts: [{ description: 'Landing door roller set', quantity: 1, unit_price: 240 }] }, { id: c1.id });
  await call(service.closeCall, { customer_rep: 'Yousef Karim' }, { id: c1.id });
  const products = await db.all('products');
  const button = products.find((p) => p.product_name === 'Landing Push Button');
  const c2 = (await call(service.createCall, { lift_id: esc, reported_at: hoursAgo(50), caller_name: 'Mall operations', priority: 'normal', lift_stopped: 1, description: 'Escalator stopped, handrail safety switch tripped' })).data;
  await call(service.assignCall, { assigned_to: staff[4]?.employee_id || tech }, { id: c2.id });
  await call(service.attendCall, { attended_at: hoursAgo(30) }, { id: c2.id });
  await call(service.resolveCall, { resolved_at: hoursAgo(27), root_cause: 'Handrail drive belt slipping', action_taken: 'Tensioned handrail, replaced broken call button at lower landing', labour_charge: 450, parts: [{ product_id: button?.id, quantity: 1 }] }, { id: c2.id });
  await call(service.createCall, { lift_id: ab2, reported_at: hoursAgo(0.4), caller_name: 'Tower 1 reception', caller_phone: '+971 4 555 0102', passengers_trapped: 1, description: '2 passengers trapped at floor 6, doors not opening' });
  await call(service.createCall, { lift_id: mh, reported_at: hoursAgo(3), caller_name: 'Lina Fares', priority: 'low', description: 'Car fan noisy' });

  // Inspections: lift 1 valid, lift 2 expiring this month, escalator expired
  for (const [lift_id, inspection_date, certificate_no] of [[ab1, addMonths(now, -3), 'DM-LFT-24-8812'], [ab2, addDays(addMonths(now, -12), 20), 'DM-LFT-24-8813'], [esc, addMonths(now, -14), 'SHJ-ESC-23-1190']]) {
    await call(service.createInspection, { lift_id, inspection_date, agency: 'Third-party inspection body', inspector_name: 'Eng. K. Rahman', certificate_no, result: 'passed' });
  }
}

// The workshop: raw steel and fittings in stock, BOMs for rail brackets, car
// frames and landing door sets, and orders completed, in progress, released
// (short of door sheet) and draft
export async function seedProductionDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const cats = await db.all('product_categories');
  const cat = (code) => cats.find((c) => c.category_code === code)?.id || null;
  const wh = (await db.all('warehouses')).sort((a, b) => a.id - b.id)[0];
  const p = {};
  for (const [key, product_name, code, cost_price, product_type, stock] of [
    ['plate', 'Steel plate 10 mm (kg)', 'RAW', 4.2, 'raw_material', 1200], ['channel', 'Steel channel 100×50 (m)', 'RAW', 38, 'raw_material', 120],
    ['bolt', 'Anchor bolt M16 × 120', 'RAW', 2.6, 'raw_material', 600], ['sheet', 'Hairline stainless sheet 1.5 mm (m²)', 'RAW', 165, 'raw_material', 20],
    ['hanger', 'Door hanger & roller set', 'SPARE', 210, 'raw_material', 30], ['paint', 'Primer paint (L)', 'RAW', 18, 'raw_material', 80],
    ['bracket', 'Rail bracket, fabricated', 'FG', 0, 'finished_good', 0], ['frame', 'Car frame (sling) 1000 kg', 'FG', 0, 'finished_good', 0],
    ['door', 'Landing door set 900 mm, stainless', 'FG', 0, 'finished_good', 0],
  ]) {
    p[key] = (await call(inventory.createProduct, { product_name, category_id: cat(code), cost_price, product_type })).data;
    if (stock) await addMovement(db, user, { movement_type: 'opening', product_id: p[key].id, to_warehouse_id: wh.id, quantity: stock, unit_cost: cost_price, notes: 'Opening stock' });
  }
  const bom = async (product, quantity, lines, extra = {}) => (await call(production.createBOM, { product_id: p[product].id, quantity, ...extra, lines: lines.map(([k, q, scrap_pct = 0]) => ({ component_id: p[k].id, quantity: q, scrap_pct })) })).data;
  await bom('bracket', 10, [['plate', 32, 8], ['bolt', 20], ['paint', 1.5]], { notes: 'Two-piece bracket with 2 anchor bolts' });
  await bom('frame', 1, [['channel', 14, 5], ['plate', 60, 8], ['bolt', 16], ['paint', 4]]);
  await bom('door', 1, [['sheet', 4.2, 5], ['hanger', 1], ['plate', 18, 8], ['paint', 1]]);
  const order = async (product, planned_qty, extra) => (await call(production.createProductionOrder, { product_id: p[product].id, planned_qty, warehouse_id: wh.id, ...extra })).data;
  const status = (o, body) => call(production.updateProductionStatus, body, { id: o.id });
  const b1 = await order('bracket', 120, { planned_start: '2026-11-10', planned_end: '2026-11-20', project_ref: 'Marina Heights – rails' });
  await status(b1, { status: 'in_progress', actual_start: '2026-11-11' });
  await status(b1, { status: 'completed', produced_qty: 118, rejected_qty: 2, total_labour_cost: 2400, total_overhead_cost: 300, actual_end: '2026-11-19' });
  const f1 = await order('frame', 2, { planned_start: '2026-12-01', planned_end: '2026-12-12', project_ref: 'Marina Heights – lifts 1 & 2' });
  await status(f1, { status: 'released' });
  await status(f1, { status: 'in_progress', actual_start: '2026-12-02' });
  const d1 = await order('door', 13, { planned_start: '2026-12-15', planned_end: '2027-01-05', project_ref: 'Marina Heights – lift 1 landings' });
  await status(d1, { status: 'released' });
  await order('bracket', 60, { planned_start: '2027-01-10', planned_end: '2027-01-15', notes: 'City Mall escalators' });
}

// Company assets: service vans, lift testing instruments, workshop
// machinery and office IT, depreciated up to last month (so this month is
// waiting to be posted), an old forklift sold, and some maintenance
export async function seedAssetsDemo(db) {
  const user = { id: 1, username: 'owner@example.com' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const suppliers = (await db.all('suppliers')).sort((a, b) => a.id - b.id);
  const sup = (i) => suppliers[i]?.id || null;
  const add = async (f) => (await call(assets.createAsset, f)).data;
  const forklift = await add({ asset_name: 'Forklift 2.5 t (diesel)', asset_category: 'Machinery & Equipment', purchase_date: '2021-05-04', purchase_cost: 55000, salvage_value: 5000, useful_life_years: 5, location: 'Main warehouse', serial_no: 'FL-25-88213' });
  await call(assets.runDepreciation, { period: '2025-06' }, { id: forklift.id });
  await call(assets.disposeAsset, { disposal_date: '2025-07-15', disposal_amount: 9000, disposal_reason: 'Sold to a used equipment dealer' }, { id: forklift.id });
  const van = await add({ asset_name: 'Service van – Toyota Hiace', asset_category: 'Vehicles', purchase_date: '2024-03-10', purchase_cost: 98000, salvage_value: 18000, useful_life_years: 5, location: 'Dubai service team', department: 'Service', assigned_to: 'Breakdown team A', serial_no: 'Plate D 48213', purchase_ref: 'PO-VAN-2024-01' });
  await add({ asset_name: 'Pickup – Nissan Navara', asset_category: 'Vehicles', purchase_date: '2025-06-01', purchase_cost: 112000, salvage_value: 22000, useful_life_years: 5, location: 'Installation site office', department: 'Projects', assigned_to: 'Installation supervisor', serial_no: 'Plate D 77390' });
  const kit = await add({ asset_name: 'Lift test kit: load weights, vibration analyser, tachometer', asset_category: 'Tools & Instruments', purchase_date: '2025-01-15', purchase_cost: 46500, useful_life_years: 4, depreciation_method: 'declining_balance', location: 'Service store', department: 'Service', serial_no: 'VA-2207-114', supplier_id: sup(1), warranty_expiry: '2027-06-15' });
  const cutter = await add({ asset_name: 'CNC plasma cutting table 1.5 × 3 m', asset_category: 'Machinery & Equipment', purchase_date: '2023-09-01', purchase_cost: 185000, salvage_value: 15000, useful_life_years: 10, location: 'Workshop', department: 'Production', serial_no: 'PCT-3015-0042', supplier_id: sup(0), purchase_ref: 'PO-WS-2023-07' });
  await add({ asset_name: 'Engineering laptops (6)', asset_category: 'Computer & IT Equipment', purchase_date: '2025-10-05', purchase_cost: 24000, useful_life_years: 3, location: 'Head office', department: 'Projects', warranty_expiry: addDays(today(), 45) });
  await add({ asset_name: 'Office furniture – head office', asset_category: 'Furniture & Fixtures', purchase_date: '2022-02-01', purchase_cost: 38000, salvage_value: 2000, useful_life_years: 7, location: 'Head office' });
  // The register does not post purchases (they come through Purchase or Expenses):
  // book the demo assets' cost against share capital, so the Balance Sheet reads right
  const capital = await accountIdByCode(db, '3100');
  for (const a of await db.all('fixed_assets')) {
    await writeJournal(db, user, {
      entry_date: a.purchase_date, entry_type: 'opening', reference_type: 'fixed_asset', reference_id: a.id, reference_no: a.asset_code,
      description: `Opening balance: ${a.asset_name}`, status: 'posted',
      lines: [
        { account_id: await accountIdByCode(db, accountCodes(a.asset_category)[0]), description: a.asset_name, debit_amount: a.purchase_cost, credit_amount: 0 },
        { account_id: capital, description: 'Capital introduced', debit_amount: 0, credit_amount: a.purchase_cost },
      ],
    });
  }
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  await call(assets.runBulkDepreciation, { period: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` });
  const maint = (a, f) => call(assets.addMaintenance, f, { id: a.id });
  await maint(van, { maintenance_date: '2026-09-20', maintenance_type: 'preventive', description: '60,000 km service, brake pads', cost: 1850, vendor: 'Al Futtaim Service', next_due_date: '2027-03-20' });
  await maint(van, { maintenance_date: '2026-11-02', maintenance_type: 'corrective', description: 'Replaced alternator', cost: 1200, vendor: 'Al Futtaim Service' });
  await maint(kit, { maintenance_date: '2026-01-12', maintenance_type: 'calibration', description: 'Annual calibration of vibration analyser and tachometer', cost: 950, vendor: 'Dubai Calibration Lab', next_due_date: '2027-01-12' });
  await maint(cutter, { maintenance_date: '2026-10-15', maintenance_type: 'preventive', description: 'Torch consumables and rail lubrication', cost: 620, performed_by: 'Workshop technician', next_due_date: '2027-01-15' });
}

// Classified expenses over the last months: posted, paid, owed and waiting
// for approval, entered through the same handlers the screens use
export async function seedExpensesDemo(db) {
  const user = { id: 1, username: 'owner@example.com', fullName: 'Site owner', roleCode: 'SUPER_ADMIN' };
  const call = (fn, body = {}, params = {}) => fn({ db, body, params, query: {}, user });
  const cats = new Map((await db.all('expense_categories')).map((c) => [c.code, c.id]));
  const staff = (await db.all('staff_directory')).sort((a, b) => a.id - b.id);
  const emp = (i) => staff[i % Math.max(staff.length, 1)]?.employee_id || null;
  const projects = (await db.all('projects')).filter((p) => p.status !== 'cancelled').sort((a, b) => a.id - b.id);
  const proj = (i) => projects[i % Math.max(projects.length, 1)]?.id || null;
  const suppliers = (await db.all('suppliers')).sort((a, b) => a.id - b.id);
  const sup = (i) => suppliers[i % Math.max(suppliers.length, 1)]?.id || null;
  const bank = (await db.all('bank_accounts')).sort((a, b) => a.id - b.id)[0]?.id || null;
  const t = today();
  // A day in a month n months back, never after today
  const day = (n, d) => {
    const x = new Date(`${t}T00:00:00`); x.setDate(1); x.setMonth(x.getMonth() - n);
    const v = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return v > t ? t : v;
  };
  const vat = (a) => Math.round(a * 5) / 100;
  // Petty cash float drawn from the bank
  const [pc, bk] = [await accountIdByCode(db, '1111'), await accountIdByCode(db, '1121')];
  await writeJournal(db, user, {
    entry_date: day(3, 1), entry_type: 'transfer', reference_type: 'demo', description: 'Petty cash float', status: 'posted',
    lines: [{ account_id: pc, description: 'Petty cash float', debit_amount: 5000, credit_amount: 0 }, { account_id: bk, description: 'Petty cash float', debit_amount: 0, credit_amount: 5000 }],
  });
  const add = async (code, f, { post = true, pay = false } = {}) => {
    if (!cats.get(code) || (f.project_id === null && code.startsWith('DPC'))) return null;
    const r = await call(expenses.createEntry, { category_id: cats.get(code), submit: true, ...f, ...(f.payment_mode === 'bank' ? { bank_account_id: bank } : {}) });
    const id = r.data.id;
    if (post) await call(expenses.postEntry, f.payment_mode === 'bank' ? { bank_account_id: bank } : {}, { id });
    if (pay) await call(expenses.payEntry, { payment_date: f.expense_date > day(0, 5) ? f.expense_date : day(0, 5), payment_mode: bank ? 'bank' : 'cash', bank_account_id: bank, ...(pay === true ? {} : { amount: pay }) }, { id });
    return id;
  };
  for (const n of [3, 2, 1, 0]) {
    // Every month: rent, internet, utilities, fuel, Salik and site manpower
    await add('ADM-RENT', { expense_date: day(n, 1), description: 'Office and workshop rent', amount: 18000, payee_name: 'Al Quoz Properties', invoice_no: `RENT-${day(n, 1).slice(0, 7)}`, payment_mode: 'bank' });
    await add('ADM-NET', { expense_date: day(n, 4), description: 'Office internet and phone lines', amount: 1450, vat_amount: vat(1450), payee_name: 'du', invoice_no: `DU-${day(n, 4).slice(0, 7)}`, payment_mode: 'bank' });
    await add('ADM-UTIL', { expense_date: day(n, 6), description: 'DEWA electricity and water', amount: 2300 + n * 140, vat_amount: vat(2300 + n * 140), payee_name: 'DEWA', invoice_no: `DEWA-${day(n, 6).slice(0, 7)}`, payment_mode: 'bank' });
    await add('VEH-FUEL', { expense_date: day(n, 3), description: 'Fuel card top-up, service vans', amount: 2600 + n * 75, vat_amount: vat(2600 + n * 75), payee_name: 'ENOC', payment_mode: 'credit_card' });
    await add('VEH-SALIK', { expense_date: day(n, 2), description: 'Salik tag recharge', amount: 500, payee_name: 'RTA Salik', payment_mode: 'credit_card' });
    await add('DPC-MAN', { expense_date: day(n, 7), description: 'Outsourced installers (helpers), monthly', amount: 9600 + n * 400, vat_amount: vat(9600 + n * 400), supplier_id: sup(0), invoice_no: `MP-${day(n, 7).slice(0, 7)}`, project_id: proj(n), payment_mode: 'credit' }, { pay: n > 0 });
  }
  // Direct project costs
  await add('DPC-TRN', { expense_date: day(2, 12), description: 'Crane hire and transport of lift machine to site', amount: 3800, vat_amount: vat(3800), payee_name: 'Emirates Crane Services', invoice_no: 'ECS-2211', project_id: proj(0), payment_mode: 'bank' });
  await add('DPC-CON', { expense_date: day(1, 9), description: 'Anchor bolts, grout and welding rods', amount: 1240, vat_amount: vat(1240), payee_name: 'Dragon Mart Hardware', project_id: proj(1), payment_mode: 'petty_cash' });
  await add('DPC-TOOL', { expense_date: day(0, 2), description: 'Rail alignment gauge for this shaft', amount: 2150, vat_amount: vat(2150), supplier_id: sup(1), invoice_no: 'GLC-5521', project_id: proj(0), payment_mode: 'credit' });
  // Employee expenses
  await add('EMP-VISA', { expense_date: day(2, 18), description: 'Employment visa renewal and Emirates ID', amount: 3450, employee_id: emp(3), payee_name: 'GDRFA / ICP', payment_mode: 'bank' });
  await add('EMP-INS', { expense_date: day(1, 20), description: 'Medical insurance renewal', amount: 2900, vat_amount: vat(2900), employee_id: emp(2), payee_name: 'Orient Insurance', payment_mode: 'bank' });
  await add('EMP-UNI', { expense_date: day(1, 22), description: 'Technician uniforms (20 sets)', amount: 2400, vat_amount: vat(2400), payee_name: 'Uniform House', payment_mode: 'credit_card' });
  await add('EMP-FOOD', { expense_date: day(0, 3), description: 'Site team lunch during weekend shutdown work', amount: 380, vat_amount: vat(380), employee_id: emp(1), payment_mode: 'employee' });
  await add('EMP-ACC', { expense_date: day(1, 1), description: 'Labour accommodation, Sonapur', amount: 7500, payee_name: 'Sonapur Labour Camp', payment_mode: 'bank' });
  // HSE & Safety and technical training
  await add('HSE-HARN', { expense_date: day(2, 8), description: 'Full body harnesses with shock absorbers (10)', amount: 3200, vat_amount: vat(3200), supplier_id: sup(2), invoice_no: 'SAF-0981', payment_mode: 'credit' }, { pay: 1680 });
  await add('HSE-SHOE', { expense_date: day(1, 14), description: 'Safety shoes S3 (15 pairs)', amount: 2250, vat_amount: vat(2250), payee_name: 'Safety First Trading', payment_mode: 'cash' });
  await add('HSE-HELM', { expense_date: day(1, 14), description: 'Helmets with chin straps (20)', amount: 900, vat_amount: vat(900), payee_name: 'Safety First Trading', invoice_no: 'SFT-1188', payment_mode: 'cash' });
  await add('HSE-TRN', { expense_date: day(0, 1), description: 'Working at height training, 12 technicians', amount: 4200, vat_amount: vat(4200), payee_name: 'HSE Academy Dubai', payment_mode: 'bank' });
  await add('TRN-MFR', { expense_date: day(2, 25), description: 'Manufacturer training: controller commissioning', amount: 6000, vat_amount: vat(6000), employee_id: emp(4), payee_name: 'Lift controller OEM', payment_mode: 'bank' });
  await add('TRN-CERT', { expense_date: day(0, 4), description: 'Lift technician certification exam fee', amount: 1500, employee_id: emp(5), payee_name: 'Dubai Municipality', payment_mode: 'employee' });
  // Vehicles
  await add('VEH-REP', { expense_date: day(1, 16), description: 'Pickup: clutch replacement', amount: 2750, vat_amount: vat(2750), payee_name: 'Al Futtaim Service', invoice_no: 'AFS-77812', payment_mode: 'credit', due_date: day(0, 1) });
  await add('VEH-PARK', { expense_date: day(0, 5), description: 'Parking at Business Bay sites', amount: 240, vat_amount: vat(240), employee_id: emp(0), payment_mode: 'employee' });
  // Assets and liabilities
  await add('AST-IT', { expense_date: day(1, 10), description: 'Laptop for site engineer', amount: 4800, vat_amount: vat(4800), payee_name: 'Sharaf DG', invoice_no: 'SDG-44120', payment_mode: 'credit_card', register_asset: 1, useful_life_years: 3 });
  await add('AST-ADV', { expense_date: day(0, 2), description: 'Advance for guide rails order', amount: 10000, supplier_id: sup(1), payment_mode: 'bank' });
  await add('LIA-CC', { expense_date: day(0, 6), description: 'Credit card statement payment', amount: 8000, payee_name: 'Emirates NBD Card', payment_mode: 'bank' });
  // Waiting for Finance, and a draft
  await add('ADM-STAT', { expense_date: day(0, 6), description: 'Printer toner and paper', amount: 620, vat_amount: vat(620), payee_name: 'Office Mart', payment_mode: 'petty_cash' }, { post: false });
  await add('ADM-SW', { expense_date: day(0, 7), description: 'CAD software subscription (annual)', amount: 5400, vat_amount: vat(5400), payee_name: 'Software reseller', invoice_no: 'SW-2026-12', payment_mode: 'credit_card' }, { post: false });
}

// Visa tracking: new hires at different stages
export async function seedVisaDemo(db) {
  const user = { id: 1, username: 'owner@example.com', fullName: 'Site owner', roleCode: 'SUPER_ADMIN' };
  const t = today();
  const ago = (n) => addDays(t, -n);
  const add = async (f, steps) => {
    const r = await visa.create({ db, user, body: f });
    for (const [key, v] of steps) await visa.updateStep({ db, user, params: { id: r.data.id, key }, body: v });
    return r.data.id;
  };
  const done = (n, extra = {}) => ({ status: 'done', date: ago(n), ...extra });
  const full = (base) => [
    ['jizoku_offer', done(base)], ['mohre_offer', done(base - 2, { ref: 'MB2207781' })], ['labour_fee', done(base - 3, { amount: 3450 })],
    ['entry_permit', done(base - 8, { amount: 1150, ref: '201/2026/7/118842' })], ['workman_comp', done(base - 9, { amount: 220 })],
    ['air_ticket', done(base - 10, { amount: 1350 })], ['entry', done(base - 14)], ['welcome_kit', done(base - 14)], ['advance', done(base - 15, { amount: 500 })],
    ['medical', done(base - 17, { amount: 320 })], ['mohre_training', done(base - 18)], ['iloe', done(base - 18, { amount: 60 })],
    ['eid_biometric', done(base - 20)], ['contract_sub', done(base - 21)], ['eid_status', done(base - 30, { ref: '784-1994-5521873-2' })],
    ['safety_induction', done(base - 15)], ['medical_ins', done(base - 16, { amount: 950, ref: 'ORI-HC-55120' })],
  ];
  await add({ record_date: ago(80), full_name: 'Arun Prakash', passport_no: 'Z5521873', nationality: 'India', job_title: 'Lift Technician', basic_contract: 2200, allowance_contract: 1300 }, full(78));
  await add({ record_date: ago(45), full_name: 'Mark Anthony Reyes', passport_no: 'P8812045A', nationality: 'Philippines', job_title: 'Escalator Technician', basic_contract: 2500, allowance_contract: 1500 },
    full(43).slice(0, 12).concat([['eid_biometric', done(5)], ['eid_status', { status: 'in_progress', date: ago(4) }]]));
  await add({ record_date: ago(60), full_name: 'Imran Shah', passport_no: 'AB4410982', nationality: 'Pakistan', job_title: 'Helper', basic_contract: 1200, allowance_contract: 600 },
    [['jizoku_offer', done(58)], ['mohre_offer', done(56, { ref: 'MB2207102' })], ['labour_fee', done(55, { amount: 3450 })], ['entry_permit', done(48, { amount: 1150, ref: '201/2026/7/101935' })], ['workman_comp', done(47, { amount: 220 })], ['air_ticket', { status: 'in_progress', date: ago(3) }]]);
  await add({ record_date: ago(12), full_name: 'Prakash Thapa', passport_no: 'PA0981123', nationality: 'Nepal', job_title: 'Welder', basic_contract: 1500, allowance_contract: 700 },
    [['jizoku_offer', done(11)], ['mohre_offer', { status: 'in_progress', date: ago(9) }]]);
  await add({ record_date: ago(20), visa_type: 'transfer', full_name: 'Samir Haddad', passport_no: 'N0045218', nationality: 'Jordan', job_title: 'Site Engineer', basic_contract: 7000, allowance_contract: 4500 },
    [['cancel_doc', { status: 'in_progress', date: ago(18) }], ['jizoku_offer', done(19)]]);
  const held = await add({ record_date: ago(30), full_name: 'Kofi Mensah', passport_no: 'G2219034', nationality: 'Ghana', job_title: 'Driver', basic_contract: 1800, allowance_contract: 800 },
    [['jizoku_offer', done(29)], ['mohre_offer', done(27, { ref: 'MB2207333' })]]);
  await visa.update({ db, user, params: { id: held }, body: { status: 'on_hold', status_reason: 'Waiting for the candidate\'s police clearance' } });
}
