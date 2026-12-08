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
import assets from './handlers/assets';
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
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  await call(assets.runBulkDepreciation, { period: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` });
  const maint = (a, f) => call(assets.addMaintenance, f, { id: a.id });
  await maint(van, { maintenance_date: '2026-09-20', maintenance_type: 'preventive', description: '60,000 km service, brake pads', cost: 1850, vendor: 'Al Futtaim Service', next_due_date: '2027-03-20' });
  await maint(van, { maintenance_date: '2026-11-02', maintenance_type: 'corrective', description: 'Replaced alternator', cost: 1200, vendor: 'Al Futtaim Service' });
  await maint(kit, { maintenance_date: '2026-01-12', maintenance_type: 'calibration', description: 'Annual calibration of vibration analyser and tachometer', cost: 950, vendor: 'Dubai Calibration Lab', next_due_date: '2027-01-12' });
  await maint(cutter, { maintenance_date: '2026-10-15', maintenance_type: 'preventive', description: 'Torch consumables and rail lubrication', cost: 620, performed_by: 'Workshop technician', next_due_date: '2027-01-15' });
}
