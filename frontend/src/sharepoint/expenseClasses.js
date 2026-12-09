// The eight transaction classes of the expense classification and their
// starting sub-categories, each tied to a ledger account.
//   nature: asset     → capitalised / recorded as an asset (balance sheet)
//           liability → paying off something owed (balance sheet)
//           direct    → direct project cost (cost of revenue)
//           overhead  → company overhead (operating expense)

export const EXPENSE_CLASSES = [
  { code: 'ASSET', name: 'Assets', nature: 'asset', sort: 1 },
  { code: 'LIAB', name: 'Liabilities', nature: 'liability', sort: 2 },
  { code: 'DIRECT', name: 'Direct Project Costs', nature: 'direct', sort: 3 },
  { code: 'EMP', name: 'Employee Expenses', nature: 'overhead', sort: 4 },
  { code: 'HSE', name: 'HSE & Safety', nature: 'overhead', sort: 5 },
  { code: 'TRAIN', name: 'Technical Training', nature: 'overhead', sort: 6 },
  { code: 'VEH', name: 'Vehicle Expenses', nature: 'overhead', sort: 7 },
  { code: 'ADMIN', name: 'Administrative Expenses', nature: 'overhead', sort: 8 },
];
export const CLASS_BY_CODE = new Map(EXPENSE_CLASSES.map((c) => [c.code, c]));
export const COST_TYPE = { asset: 'asset', liability: 'liability', direct: 'direct', overhead: 'overhead' };

// [code, class, name, account, flags, asset register category, description]
// flags: P = needs a project, E = needs an employee, S = needs a supplier,
//        C = needs a customer, N = no VAT (outside scope / exempt)
const ROWS = [
  ['AST-VEH', 'ASSET', 'Vehicles', '1214', '', 'Vehicles', 'Cars, vans and pickups bought for the company'],
  ['AST-TOOL', 'ASSET', 'Reusable tools', '1215', '', 'Tools & Instruments', 'Tools used on many jobs (test kits, chain blocks, rail alignment gauges)'],
  ['AST-EQP', 'ASSET', 'Equipment', '1215', '', 'Machinery & Equipment', 'Workshop and site equipment'],
  ['AST-IT', 'ASSET', 'Computers', '1213', '', 'Computer & IT Equipment', 'Laptops, desktops, tablets, printers'],
  ['AST-AR', 'ASSET', 'Customer receivables (recharged costs)', '1130', 'C', null, 'A cost paid for a customer that the customer will repay'],
  ['AST-ADV', 'ASSET', 'Supplier advances', '1141', 'SN', null, 'Advance paid to a supplier before the goods or service'],
  ['LIA-AP', 'LIAB', 'Supplier outstanding', '2110', 'SN', null, 'Paying a supplier balance already owed'],
  ['LIA-EMP', 'LIAB', 'Employee payable', '2131', 'EN', null, 'Paying salaries already accrued by Payroll'],
  ['LIA-VAT', 'LIAB', 'VAT payment', '2141', 'N', null, 'VAT paid to the Federal Tax Authority'],
  ['LIA-CT', 'LIAB', 'Corporate tax payment', '2143', 'N', null, 'Corporate tax paid to the Federal Tax Authority'],
  ['LIA-LOAN', 'LIAB', 'Loan repayment', '2120', 'N', null, 'Repaying the principal of a loan (interest is a finance cost)'],
  ['LIA-CC', 'LIAB', 'Credit card dues', '2170', 'N', null, 'Paying the company credit card statement'],
  ['DPC-MAN', 'DIRECT', 'Outsourced manpower', '5510', 'P', null, 'Hired installers, helpers and subcontracted labour on a project'],
  ['DPC-TOOL', 'DIRECT', 'Project-specific tools', '5520', 'P', null, 'Tools bought for and used up on one project'],
  ['DPC-TRN', 'DIRECT', 'Project transportation', '5530', 'P', null, 'Material delivery, crane and transport for a project'],
  ['DPC-CON', 'DIRECT', 'Consumables', '5540', 'P', null, 'Welding rods, anchors, grease, cable ties used on a project'],
  ['EMP-VISA', 'EMP', 'Visa & immigration', '6710', 'EN', null, 'Visa, Emirates ID, labour card and medical test fees'],
  ['EMP-SAL', 'EMP', 'Salary (outside Payroll)', '6110', 'EN', null, 'Only salaries not paid through Payroll (Payroll posts its own)'],
  ['EMP-INS', 'EMP', 'Insurance', '6720', 'E', null, 'Medical and workmen compensation insurance'],
  ['EMP-UNI', 'EMP', 'Uniforms', '6730', '', null, 'Coveralls and company uniforms'],
  ['EMP-FOOD', 'EMP', 'Food', '6740', '', null, 'Staff meals and food allowance paid as expense'],
  ['EMP-ACC', 'EMP', 'Accommodation', '6750', 'N', null, 'Staff accommodation rent (residential, VAT exempt)'],
  ['HSE-PPE', 'HSE', 'PPE', '6810', '', null, 'Gloves, glasses, ear protection, high-visibility vests'],
  ['HSE-SHOE', 'HSE', 'Safety shoes', '6820', '', null, ''],
  ['HSE-HELM', 'HSE', 'Helmets', '6830', '', null, ''],
  ['HSE-HARN', 'HSE', 'Harnesses', '6840', '', null, 'Full body harnesses, lanyards, fall arresters'],
  ['HSE-TRN', 'HSE', 'Safety training', '6850', '', null, 'Work at height, first aid, fire safety'],
  ['HSE-CERT', 'HSE', 'Safety certifications', '6860', '', null, 'Safety certificates and audits'],
  ['TRN-PROD', 'TRAIN', 'Product training', '6910', '', null, 'Training on lift and escalator products'],
  ['TRN-MFR', 'TRAIN', 'Manufacturer training', '6920', '', null, 'Training by the equipment manufacturer'],
  ['TRN-CERT', 'TRAIN', 'Technical certifications', '6930', '', null, 'Technician licences and technical certificates'],
  ['VEH-FUEL', 'VEH', 'Fuel', '6951', '', null, ''],
  ['VEH-REP', 'VEH', 'Repairs', '6952', '', null, 'Breakdown and accident repairs'],
  ['VEH-MNT', 'VEH', 'Maintenance', '6953', '', null, 'Scheduled servicing, tyres, registration'],
  ['VEH-SALIK', 'VEH', 'Salik', '6954', 'N', null, 'Road toll charges'],
  ['VEH-PARK', 'VEH', 'Parking', '6955', '', null, ''],
  ['ADM-RENT', 'ADMIN', 'Rent', '6210', '', null, 'Office and warehouse rent'],
  ['ADM-NET', 'ADMIN', 'Internet', '6230', '', null, 'Internet and telephone'],
  ['ADM-UTIL', 'ADMIN', 'Utilities', '6220', '', null, 'Electricity and water'],
  ['ADM-STAT', 'ADMIN', 'Stationery', '6240', '', null, ''],
  ['ADM-SW', 'ADMIN', 'Software', '6280', '', null, 'Software licences and subscriptions'],
];

export const CATEGORY_SEED = ROWS.map(([code, class_code, name, account_code, flags, asset_category, description], i) => ({
  code, class_code, name, account_code, description: description || null, asset_category: asset_category || null,
  cost_type: CLASS_BY_CODE.get(class_code).nature,
  requires_project: flags.includes('P') ? 1 : 0, requires_employee: flags.includes('E') ? 1 : 0,
  requires_supplier: flags.includes('S') ? 1 : 0, requires_customer: flags.includes('C') ? 1 : 0,
  vat_applicable: flags.includes('N') ? 0 : 1, sort_order: i + 1, is_active: 1,
}));

// How the expense was (or will be) paid, and the account credited
export const PAYMENT_MODES = {
  cash: { label: 'Cash', account: '1112', paid: true },
  petty_cash: { label: 'Petty cash', account: '1111', paid: true },
  bank: { label: 'Bank transfer / cheque', account: '1121', paid: true },
  credit_card: { label: 'Company credit card', account: '2170', paid: true },
  credit: { label: 'On credit (supplier bill, pay later)', account: '2110', paid: false },
  employee: { label: 'Paid by employee (reimburse later)', account: '2134', paid: false },
};
// Ways to settle an outstanding expense later
export const SETTLE_MODES = ['cash', 'petty_cash', 'bank', 'credit_card'];
