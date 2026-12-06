// Sample data for the local preview (never written to SharePoint).
import purchase from './handlers/purchase';
import inventory from './handlers/inventory';
import finance from './handlers/finance';
import fxe from './handlers/fixedExpenses';
import sales from './handlers/sales';
import logistics from './handlers/logistics';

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
