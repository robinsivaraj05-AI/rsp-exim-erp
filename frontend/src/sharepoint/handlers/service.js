// Lift service (after-sales) for SharePoint mode. There is no server version
// of this module; it follows common lift-industry practice:
//   • lift register: every lift / escalator installed or maintained, with
//     its customer, building, specification, warranty and status
//   • maintenance contracts (AMC): comprehensive or non-comprehensive, a
//     number of preventive visits a year, billing in advance per period,
//     response times; activating a contract schedules the visits and the
//     billing; renewal makes the next year's draft
//   • preventive maintenance visits with the standard lift / escalator
//     checklist
//   • breakdown calls with priority, response-time target (SLA), coverage
//     (warranty / contract / chargeable) and parts used
//   • third-party inspections and certificate expiry
// Contract periods and chargeable calls are invoiced as Sales Invoices, so
// Finance collects them in Accounts Receivable like any other invoice.
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today, addDays, daysBetween } from '../core';

const safeAll = (db, table, where) => db.all(table, where).catch(() => []);

export function addMonths(date, n) {
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number);
  const total = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(total / 12), nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
const minutesBetween = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));

// ── Standard lists ──────────────────────────────────────────────────────────
export const UNIT_TYPES = ['passenger', 'goods', 'hospital', 'service', 'car_park', 'home', 'escalator', 'travelator'];
const isEscalator = (lift) => ['escalator', 'travelator'].includes(lift?.unit_type);
export const LIFT_CHECKLIST = [
  'Machine room / machine space clean and accessible', 'Machine & gearbox: oil level, noise, vibration', 'Brake: operation, lining wear, adjustment',
  'Suspension ropes / belts: wear, tension, terminations', 'Overspeed governor & governor rope', 'Controller: contacts, relays, fault log',
  'Car door operator & car door lock', 'Landing doors: interlocks, rollers, gibs, sills', 'Door safety edge / light curtain',
  'Car: lighting, fan, buttons & indicators', 'Alarm, intercom & emergency light', 'Levelling accuracy at all floors',
  'Car top: guide shoes / rollers, inspection station', 'Guide rails: lubrication & fixing', 'Pit: clean, buffers, stop switch, no water',
  'Counterweight & compensation', 'Safety gear & final limit switches', 'Ride quality test run',
];
export const ESCALATOR_CHECKLIST = [
  'Comb plates & comb teeth', 'Steps / pallets & step chain', 'Handrail: tension, speed, condition', 'Handrail entry guards',
  'Skirt panels & skirt brushes', 'Drive chain & main drive', 'Brake operation & stopping distance', 'Emergency stop buttons',
  'Safety switches: comb, skirt, step sag, handrail', 'Lubrication system', 'Lighting & safety signage', 'Truss & pit cleanliness',
  'Controller & fault log', 'Test run in both directions',
];
const CONTRACT_TYPES = ['comprehensive', 'non_comprehensive'];
const PERIOD_MONTHS = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };
const PRIORITIES = ['emergency', 'high', 'normal', 'low'];
const CALL_FLOW = ['open', 'assigned', 'in_progress', 'resolved', 'closed'];

// Response-time target in minutes
function slaMinutes(priority, contract) {
  if (priority === 'emergency') return num(contract?.response_emergency_min) || 60;
  if (priority === 'high') return (num(contract?.response_normal_hours) || 4) * 60;
  if (priority === 'normal') return 24 * 60;
  return 72 * 60;
}

// Stored status, or expired once an active contract's end date has passed
export const contractStatus = (c, now = today()) => (c.status === 'active' && c.end_date && c.end_date < now ? 'expired' : c.status);
const coversOn = (c, date) => contractStatus(c, date) === 'active' && c.start_date <= date && c.end_date >= date;

async function lookups(db) {
  const [customers, staff, lifts] = await Promise.all([safeAll(db, 'customers'), safeAll(db, 'staff_directory'), db.all('lifts')]);
  return { C: byId(customers), S: byId(staff, 'employee_id'), L: byId(lifts) };
}

// Active contract of a lift on a date
async function contractOfLift(db, liftId, date) {
  const links = await db.all('service_contract_lifts', { lift_id: liftId });
  for (const link of links) {
    const c = await db.get('service_contracts', link.contract_id);
    if (c && coversOn(c, date)) return c;
  }
  return null;
}

// Certificate state from the latest inspection
function certificate(inspections, now = today()) {
  const last = [...inspections].sort((a, b) => String(b.inspection_date).localeCompare(String(a.inspection_date)) || b.id - a.id)[0];
  if (!last) return { certificate_status: 'none', certificate_valid_until: null, certificate_no: null };
  const until = last.valid_until;
  let state = 'valid';
  if (last.result === 'failed') state = 'failed';
  else if (!until || until < now) state = 'expired';
  else if (daysBetween(now, until) <= 30) state = 'expiring';
  return { certificate_status: state, certificate_valid_until: until || null, certificate_no: last.certificate_no || null, last_inspection_date: last.inspection_date };
}

// ── Sales invoice (Accounts Receivable) ─────────────────────────────────────
async function raiseSalesInvoice(db, user, { customer_id, invoice_date, lines, notes }) {
  const customer = await db.get('customers', customer_id).catch(() => null);
  if (!customer) fail(400, 'The customer of this lift was not found');
  const priced = lines.map((l, i) => {
    const sub = round2(num(l.quantity) * num(l.unit_price));
    const tax = round2(sub * num(l.tax_pct) / 100);
    return { line_no: i + 1, product_id: l.product_id || null, description: l.description, quantity: num(l.quantity), unit_price: num(l.unit_price), discount_pct: 0, tax_pct: num(l.tax_pct), tax_amount: tax, line_subtotal: sub };
  });
  const subtotal = round2(priced.reduce((s, l) => s + l.line_subtotal, 0));
  const tax = round2(priced.reduce((s, l) => s + l.tax_amount, 0));
  if (subtotal + tax <= 0) fail(400, 'Nothing to invoice');
  const invoice_number = await db.docNumber('SINV');
  const inv = await db.insert('sales_invoices', {
    invoice_number, invoice_date, due_date: addDays(invoice_date, num(customer.payment_terms)), customer_id: customer.id, order_id: null,
    currency_code: 'AED', exchange_rate: 1, subtotal, discount_amount: 0, tax_amount: tax, total_amount: round2(subtotal + tax), amount_paid: 0,
    status: 'posted', notes: notes || null, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  for (const l of priced) await db.insert('sales_invoice_lines', { invoice_id: inv.id, ...l });
  return { id: inv.id, invoice_number, total_amount: round2(subtotal + tax) };
}

// ── Lift register ───────────────────────────────────────────────────────────
const LIFT_FIELDS = ['customer_id', 'building_name', 'site_address', 'city', 'unit_type', 'brand', 'model', 'serial_number', 'controller_type',
  'drive_type', 'capacity_kg', 'persons', 'speed_mps', 'stops', 'floors_served', 'installed_date', 'handover_date', 'warranty_end', 'project_id', 'status', 'notes'];
const LIFT_NUMS = new Set(['capacity_kg', 'persons', 'speed_mps', 'stops']);
const LIFT_IDS = new Set(['customer_id', 'project_id']);

function liftValues(b) {
  const v = {};
  for (const f of LIFT_FIELDS) {
    if (b[f] === undefined) continue;
    if (LIFT_IDS.has(f)) v[f] = num(b[f]) || null;
    else if (LIFT_NUMS.has(f)) v[f] = b[f] === '' || b[f] === null ? null : num(b[f]);
    else v[f] = b[f] === '' ? null : b[f];
  }
  if (v.unit_type && !UNIT_TYPES.includes(v.unit_type)) fail(400, 'Unknown unit type');
  if (v.status && !['active', 'out_of_service', 'decommissioned'].includes(v.status)) fail(400, 'Status must be active, out_of_service or decommissioned');
  // Standard 12-month warranty from handover when none is given
  if (!v.warranty_end && v.handover_date && b.warranty_end === undefined) v.warranty_end = addDays(addMonths(v.handover_date, 12), -1);
  return v;
}

async function liftRows(db, lifts) {
  const [l, links, contracts, insps, calls] = await Promise.all([
    lookups(db), db.all('service_contract_lifts'), db.all('service_contracts'), db.all('lift_inspections'), db.all('service_calls'),
  ]);
  const K = byId(contracts);
  const now = today();
  return lifts.map((x) => {
    const current = links.filter((k) => k.lift_id === x.id).map((k) => K.get(k.contract_id)).find((c) => c && coversOn(c, now));
    const open = calls.filter((c) => c.lift_id === x.id && !['closed', 'cancelled', 'resolved'].includes(c.status));
    return {
      ...x, customer_name: l.C.get(x.customer_id)?.company_name || null,
      under_warranty: !!x.warranty_end && x.warranty_end >= now,
      contract_id: current?.id || null, contract_number: current?.contract_number || null, contract_type: current?.contract_type || null, contract_end: current?.end_date || null,
      open_calls: open.length, ...certificate(insps.filter((i) => i.lift_id === x.id), now),
    };
  });
}

async function getLifts({ db, query }) {
  const { search = '', status = '', customer_id = '', unit_type = '', coverage = '', page = 1, limit = 50 } = query;
  const where = {};
  if (status) where.status = status;
  if (num(customer_id)) where.customer_id = num(customer_id);
  let rows = await liftRows(db, await db.all('lifts', where));
  if (unit_type) rows = rows.filter((x) => x.unit_type === unit_type);
  if (search) rows = rows.filter((x) => [x.unit_code, x.building_name, x.serial_number, x.customer_name, x.city, x.brand].some((v) => like(v, search)));
  if (coverage === 'contract') rows = rows.filter((x) => x.contract_id);
  if (coverage === 'warranty') rows = rows.filter((x) => x.under_warranty);
  if (coverage === 'none') rows = rows.filter((x) => !x.contract_id && !x.under_warranty);
  rows.sort((a, b) => String(a.unit_code).localeCompare(String(b.unit_code)));
  return ok(paginate(rows, page, limit));
}

async function getLiftById({ db, params }) {
  const lift = await db.get('lifts', num(params.id));
  if (!lift) fail(404, 'Lift not found');
  const [[row], links, calls, visits, insps, projects] = await Promise.all([
    liftRows(db, [lift]), db.all('service_contract_lifts', { lift_id: lift.id }), db.all('service_calls', { lift_id: lift.id }),
    db.all('service_visits', { lift_id: lift.id }), db.all('lift_inspections', { lift_id: lift.id }), safeAll(db, 'projects'),
  ]);
  const contracts = [];
  for (const k of links) { const c = await db.get('service_contracts', k.contract_id); if (c) contracts.push({ ...c, status: contractStatus(c) }); }
  const desc = (f) => (a, b) => String(b[f] || '').localeCompare(String(a[f] || '')) || b.id - a.id;
  const project = byId(projects).get(lift.project_id);
  return ok({
    ...row, project_number: project?.project_number || null, project_name: project?.project_name || null,
    contracts: contracts.sort(desc('start_date')), calls: calls.sort(desc('reported_at')).slice(0, 20),
    visits: visits.sort(desc('scheduled_date')).slice(0, 24), inspections: insps.sort(desc('inspection_date')),
  });
}

async function createLift({ db, body, user }) {
  if (!num(body.customer_id)) fail(400, 'Customer is required');
  if (!body.building_name) fail(400, 'Building name is required');
  const unit_code = await db.docNumber('LIFT');
  const v = liftValues(body);
  const r = await db.insert('lifts', { unit_type: 'passenger', status: 'active', ...v, unit_code, created_by: user.id, created_at: nowIso(), updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'SRV_LIFT', recordId: r.id, newValues: { unit_code } });
  return created(ok({ id: r.id, unit_code }, 'Lift added to the register'));
}

async function updateLift({ db, params, body, user }) {
  const lift = await db.get('lifts', num(params.id));
  if (!lift) fail(404, 'Lift not found');
  const v = liftValues(body);
  if ('customer_id' in v && !v.customer_id) fail(400, 'Customer is required');
  await db.update('lifts', lift.id, { ...v, updated_at: nowIso() });
  await db.audit(user, { action: 'update', module: 'SRV_LIFT', recordId: lift.id, newValues: v });
  return ok(null, 'Lift updated');
}

// ── Inspections ─────────────────────────────────────────────────────────────
async function getInspections({ db, query }) {
  const { lift_id = '', state = '', page = 1, limit = 100 } = query;
  const lifts = await liftRows(db, await db.all('lifts'));
  let rows = lifts.filter((x) => x.status !== 'decommissioned' && (!num(lift_id) || x.id === num(lift_id)));
  if (state) rows = rows.filter((x) => x.certificate_status === state);
  rows.sort((a, b) => String(a.certificate_valid_until || '').localeCompare(String(b.certificate_valid_until || '')));
  const history = num(lift_id) ? (await db.all('lift_inspections', { lift_id: num(lift_id) })).sort((a, b) => String(b.inspection_date).localeCompare(String(a.inspection_date))) : [];
  const out = paginate(rows.map((x) => ({
    lift_id: x.id, unit_code: x.unit_code, building_name: x.building_name, customer_name: x.customer_name, unit_type: x.unit_type,
    certificate_status: x.certificate_status, certificate_no: x.certificate_no, certificate_valid_until: x.certificate_valid_until, last_inspection_date: x.last_inspection_date || null,
  })), page, limit);
  return ok({ ...out, history });
}

async function createInspection({ db, body, user }) {
  const lift = await db.get('lifts', num(body.lift_id));
  if (!lift) fail(400, 'Choose the lift');
  if (!body.inspection_date) fail(400, 'Inspection date is required');
  const result = body.result || 'passed';
  if (!['passed', 'passed_with_remarks', 'failed'].includes(result)) fail(400, 'Result must be passed, passed_with_remarks or failed');
  // Certificates are normally valid one year
  const valid_until = result === 'failed' ? null : (body.valid_until || addDays(addMonths(body.inspection_date, 12), -1));
  const r = await db.insert('lift_inspections', {
    lift_id: lift.id, inspection_date: body.inspection_date, agency: body.agency || null, inspector_name: body.inspector_name || null,
    certificate_no: body.certificate_no || null, result, valid_until, remarks: body.remarks || null, created_by: user.id, created_at: nowIso(),
  });
  return created(ok({ id: r.id, valid_until }, 'Inspection recorded'));
}

async function deleteInspection({ db, params }) {
  const i = await db.get('lift_inspections', num(params.id));
  if (!i) fail(404, 'Inspection not found');
  await db.remove('lift_inspections', i.id);
  return ok(null, 'Inspection deleted');
}

// ── Contracts ───────────────────────────────────────────────────────────────
async function contractRows(db, contracts) {
  const [l, links, billings] = await Promise.all([lookups(db), db.all('service_contract_lifts'), db.all('service_billings')]);
  const now = today();
  return contracts.map((c) => {
    const mine = billings.filter((b) => b.contract_id === c.id && b.status !== 'cancelled');
    const st = contractStatus(c, now);
    return {
      ...c, status: st, customer_name: l.C.get(c.customer_id)?.company_name || null,
      lift_count: links.filter((k) => k.contract_id === c.id).length,
      invoiced_amount: round2(mine.filter((b) => b.status === 'invoiced').reduce((s, b) => s + num(b.amount), 0)),
      billing_due: mine.filter((b) => b.status === 'scheduled' && b.due_date <= now).length,
      days_to_expiry: st === 'active' ? daysBetween(now, c.end_date) : null,
    };
  });
}

async function getContracts({ db, query }) {
  const { search = '', status = '', customer_id = '', expiring = '', page = 1, limit = 50 } = query;
  let rows = await contractRows(db, await db.all('service_contracts', num(customer_id) ? { customer_id: num(customer_id) } : undefined));
  if (status) rows = rows.filter((c) => c.status === status);
  if (expiring) rows = rows.filter((c) => c.status === 'active' && c.days_to_expiry <= num(expiring));
  if (search) rows = rows.filter((c) => like(c.contract_number, search) || like(c.customer_name, search));
  rows.sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)) || b.id - a.id);
  return ok(paginate(rows, page, limit));
}

async function getContractById({ db, params }) {
  const c = await db.get('service_contracts', num(params.id));
  if (!c) fail(404, 'Contract not found');
  const [[row], links, billings, visits] = await Promise.all([
    contractRows(db, [c]), db.all('service_contract_lifts', { contract_id: c.id }), db.all('service_billings', { contract_id: c.id }), db.all('service_visits', { contract_id: c.id }),
  ]);
  const lifts = await liftRows(db, (await Promise.all(links.map((k) => db.get('lifts', k.lift_id)))).filter(Boolean));
  const now = today();
  return ok({
    ...row, lifts,
    billings: billings.sort((a, b) => num(a.period_no) - num(b.period_no)).map((b) => ({ ...b, overdue: b.status === 'scheduled' && b.due_date <= now })),
    visits_summary: {
      total: visits.length, completed: visits.filter((v) => v.status === 'completed').length,
      overdue: visits.filter((v) => v.status === 'scheduled' && v.scheduled_date < now).length, missed: visits.filter((v) => v.status === 'missed').length,
    },
  });
}

function contractValues(b) {
  const v = {};
  for (const f of ['customer_id', 'contract_type', 'start_date', 'end_date', 'visits_per_year', 'billing_frequency', 'contract_value', 'vat_pct', 'response_emergency_min', 'response_normal_hours', 'notes']) {
    if (b[f] === undefined) continue;
    v[f] = ['customer_id', 'visits_per_year', 'contract_value', 'vat_pct', 'response_emergency_min', 'response_normal_hours'].includes(f) ? num(b[f]) : (b[f] === '' ? null : b[f]);
  }
  if (v.contract_type && !CONTRACT_TYPES.includes(v.contract_type)) fail(400, 'Contract type must be comprehensive or non_comprehensive');
  if (v.billing_frequency && !PERIOD_MONTHS[v.billing_frequency]) fail(400, 'Billing must be monthly, quarterly, half_yearly or yearly');
  if (v.visits_per_year !== undefined && (v.visits_per_year < 1 || v.visits_per_year > 52)) fail(400, 'Visits per year must be between 1 and 52');
  if (v.contract_value !== undefined && v.contract_value < 0) fail(400, 'Contract value cannot be negative');
  return v;
}

async function setContractLifts(db, contract, liftIds) {
  const ids = [...new Set((liftIds || []).map(num).filter(Boolean))];
  for (const id of ids) {
    const lift = await db.get('lifts', id);
    if (!lift) fail(400, `Lift ${id} not found`);
    if (lift.customer_id !== contract.customer_id) fail(400, `${lift.unit_code} belongs to another customer`);
  }
  await db.removeWhere('service_contract_lifts', { contract_id: contract.id });
  for (const id of ids) await db.insert('service_contract_lifts', { contract_id: contract.id, lift_id: id, created_at: nowIso() });
  return ids.length;
}

async function createContract({ db, body, user }) {
  const v = { contract_type: 'comprehensive', visits_per_year: 12, billing_frequency: 'quarterly', vat_pct: 5, response_emergency_min: 60, response_normal_hours: 4, ...contractValues(body) };
  if (!v.customer_id) fail(400, 'Customer is required');
  if (!v.start_date) fail(400, 'Start date is required');
  if (!v.end_date) v.end_date = addDays(addMonths(v.start_date, 12), -1);
  if (v.end_date <= v.start_date) fail(400, 'The end date must be after the start date');
  const contract_number = await db.docNumber('AMC');
  const c = await db.insert('service_contracts', { ...v, contract_number, status: 'draft', created_by: user.id, created_at: nowIso(), updated_at: nowIso() });
  const count = await setContractLifts(db, c, body.lift_ids);
  await db.audit(user, { action: 'create', module: 'SRV_AMC', recordId: c.id, newValues: { contract_number, lifts: count } });
  return created(ok({ id: c.id, contract_number }, 'Contract created'));
}

async function updateContract({ db, params, body }) {
  const c = await db.get('service_contracts', num(params.id));
  if (!c) fail(404, 'Contract not found');
  if (c.status !== 'draft') fail(400, 'Only a draft contract can be changed. Renew it to change the terms.');
  const v = contractValues(body);
  const next = { ...c, ...v };
  if (next.end_date <= next.start_date) fail(400, 'The end date must be after the start date');
  await db.update('service_contracts', c.id, { ...v, updated_at: nowIso() });
  if (body.lift_ids) await setContractLifts(db, next, body.lift_ids);
  return ok(null, 'Contract updated');
}

// Visit dates over a term: every 12/n months, or every 365/n days
export function visitDates(start, end, perYear) {
  const dates = [];
  const months = 12 / perYear;
  if (Number.isInteger(months)) {
    for (let k = 0; ; k++) { const d = addMonths(start, k * months); if (d > end) break; dates.push(d); }
  } else {
    const step = 365 / perYear;
    for (let k = 0; ; k++) { const d = addDays(start, Math.round(k * step)); if (d > end) break; dates.push(d); }
  }
  return dates;
}

// Billing periods in advance: the value spread evenly, rounding on the last
export function billingPeriods(start, end, frequency, value, vatPct) {
  const m = PERIOD_MONTHS[frequency];
  const periods = [];
  for (let s = start; s <= end; s = addMonths(s, m)) periods.push({ period_start: s, period_end: [addDays(addMonths(s, m), -1), end].sort()[0] });
  const each = round2(value / periods.length);
  return periods.map((p, i) => {
    const amount = i === periods.length - 1 ? round2(value - each * (periods.length - 1)) : each;
    const vat_amount = round2(amount * vatPct / 100);
    return { ...p, period_no: i + 1, due_date: p.period_start, amount, vat_amount, total_amount: round2(amount + vat_amount) };
  });
}

async function activateContract({ db, params, user }) {
  const c = await db.get('service_contracts', num(params.id));
  if (!c) fail(404, 'Contract not found');
  if (c.status !== 'draft') fail(400, 'Only a draft contract can be activated');
  const links = await db.all('service_contract_lifts', { contract_id: c.id });
  if (!links.length) fail(400, 'Add at least one lift to the contract');
  if (num(c.contract_value) <= 0) fail(400, 'Enter the contract value');
  for (const k of links) {
    const other = await contractOfLift(db, k.lift_id, c.start_date);
    if (other && other.id !== c.id) fail(400, `A lift is already under contract ${other.contract_number} on ${c.start_date}`);
  }
  for (const p of billingPeriods(c.start_date, c.end_date, c.billing_frequency, num(c.contract_value), num(c.vat_pct))) {
    await db.insert('service_billings', { contract_id: c.id, ...p, status: 'scheduled' });
  }
  let visits = 0;
  for (const k of links) {
    for (const d of visitDates(c.start_date, c.end_date, num(c.visits_per_year) || 12)) {
      await db.insert('service_visits', {
        visit_number: await db.docNumber('PMV'), contract_id: c.id, lift_id: k.lift_id, scheduled_date: d, month: d.slice(0, 7), status: 'scheduled', created_at: nowIso(), updated_at: nowIso(),
      });
      visits++;
    }
  }
  await db.update('service_contracts', c.id, { status: 'active', activated_at: nowIso(), updated_at: nowIso() });
  await db.audit(user, { action: 'activate', module: 'SRV_AMC', recordId: c.id, newValues: { visits } });
  return ok({ visits_scheduled: visits }, `Contract activated: ${visits} maintenance visits scheduled`);
}

async function cancelContract({ db, params, body, user }) {
  const c = await db.get('service_contracts', num(params.id));
  if (!c) fail(404, 'Contract not found');
  if (['cancelled'].includes(c.status)) fail(400, 'Contract already cancelled');
  const from = body.effective_date || today();
  for (const v of await db.all('service_visits', { contract_id: c.id, status: 'scheduled' })) if (v.scheduled_date >= from) await db.update('service_visits', v.id, { status: 'cancelled', updated_at: nowIso() });
  for (const b of await db.all('service_billings', { contract_id: c.id, status: 'scheduled' })) if (b.period_start >= from) await db.update('service_billings', b.id, { status: 'cancelled' });
  await db.update('service_contracts', c.id, { status: 'cancelled', cancelled_reason: body.reason || null, end_date: c.status === 'draft' ? c.end_date : [addDays(from, -1), c.end_date].sort()[0], updated_at: nowIso() });
  await db.audit(user, { action: 'cancel', module: 'SRV_AMC', recordId: c.id, newValues: { from, reason: body.reason } });
  return ok(null, 'Contract cancelled');
}

async function renewContract({ db, params, body, user }) {
  const c = await db.get('service_contracts', num(params.id));
  if (!c) fail(404, 'Contract not found');
  if (!['active', 'expired'].includes(contractStatus(c))) fail(400, 'Only an active or expired contract can be renewed');
  if (c.renewed_to_id) fail(400, 'This contract was already renewed');
  const start = body.start_date || addDays(c.end_date, 1);
  const termMonths = Math.max(1, Math.round(daysBetween(c.start_date, addDays(c.end_date, 1)) / 30.44));
  const end = body.end_date || addDays(addMonths(start, termMonths), -1);
  const value = body.contract_value !== undefined ? num(body.contract_value) : round2(num(c.contract_value) * (1 + num(body.increase_pct) / 100));
  const contract_number = await db.docNumber('AMC');
  const n = await db.insert('service_contracts', {
    contract_number, customer_id: c.customer_id, contract_type: body.contract_type || c.contract_type, start_date: start, end_date: end,
    visits_per_year: c.visits_per_year, billing_frequency: c.billing_frequency, contract_value: value, vat_pct: c.vat_pct,
    response_emergency_min: c.response_emergency_min, response_normal_hours: c.response_normal_hours, status: 'draft', renewed_from_id: c.id,
    notes: c.notes, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  for (const k of await db.all('service_contract_lifts', { contract_id: c.id })) await db.insert('service_contract_lifts', { contract_id: n.id, lift_id: k.lift_id, created_at: nowIso() });
  await db.update('service_contracts', c.id, { renewed_to_id: n.id, updated_at: nowIso() });
  return created(ok({ id: n.id, contract_number, contract_value: value, start_date: start, end_date: end }, 'Renewal drafted: check it and activate it'));
}

async function invoiceBilling({ db, params, body, user }) {
  const b = await db.get('service_billings', num(params.billingId));
  if (!b || b.contract_id !== num(params.id)) fail(404, 'Billing period not found');
  if (b.status !== 'scheduled') fail(400, b.status === 'invoiced' ? `Already invoiced as ${b.invoice_number}` : 'This period is cancelled');
  const c = await db.get('service_contracts', b.contract_id);
  const lifts = await db.all('service_contract_lifts', { contract_id: c.id });
  const inv = await raiseSalesInvoice(db, user, {
    customer_id: c.customer_id, invoice_date: body.invoice_date || today(),
    notes: `Maintenance contract ${c.contract_number}, period ${b.period_no}`,
    lines: [{ description: `${c.contract_type === 'comprehensive' ? 'Comprehensive' : 'Non-comprehensive'} maintenance contract ${c.contract_number}, ${lifts.length} unit(s), ${b.period_start} to ${b.period_end}`, quantity: 1, unit_price: b.amount, tax_pct: c.vat_pct }],
  });
  await db.update('service_billings', b.id, { status: 'invoiced', sales_invoice_id: inv.id, invoice_number: inv.invoice_number, invoiced_at: nowIso() });
  await db.audit(user, { action: 'invoice', module: 'SRV_BILL', recordId: b.id, newValues: inv });
  return created(ok(inv, `Invoice ${inv.invoice_number} raised`));
}

// All billing periods due, across contracts (the billing run)
async function getBillingDue({ db, query }) {
  const until = query.until || today();
  const [rows, contracts, invoices] = await Promise.all([db.all('service_billings', { status: query.status || 'scheduled' }), db.all('service_contracts'), safeAll(db, 'sales_invoices')]);
  const K = byId(contracts), I = byId(invoices);
  const l = await lookups(db);
  const out = rows.filter((b) => (query.status ? true : b.due_date <= until) && K.has(b.contract_id)).map((b) => {
    const c = K.get(b.contract_id);
    const inv = I.get(b.sales_invoice_id);
    return { ...b, contract_number: c.contract_number, customer_id: c.customer_id, customer_name: l.C.get(c.customer_id)?.company_name || null, invoice_status: inv?.status || null, invoice_paid: inv ? round2(num(inv.amount_paid)) : null };
  }).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  return ok({ data: out, total_due: round2(out.reduce((s, b) => s + num(b.total_amount), 0)) });
}

// ── Maintenance visits ──────────────────────────────────────────────────────
const visitStatus = (v, now = today()) => (v.status === 'scheduled' && v.scheduled_date < now ? 'overdue' : v.status);

async function getVisits({ db, query }) {
  const { month = '', status = '', lift_id = '', technician_id = '', contract_id = '', date_from = '', date_to = '', page = 1, limit = 100 } = query;
  const where = {};
  if (month) where.month = month;
  if (num(lift_id)) where.lift_id = num(lift_id);
  if (num(contract_id)) where.contract_id = num(contract_id);
  let rows = await db.all('service_visits', where);
  if (date_from) rows = rows.filter((v) => v.scheduled_date >= date_from);
  if (date_to) rows = rows.filter((v) => v.scheduled_date <= date_to);
  if (num(technician_id)) rows = rows.filter((v) => v.technician_id === num(technician_id));
  const now = today();
  if (status) rows = rows.filter((v) => visitStatus(v, now) === status);
  const [l, contracts] = await Promise.all([lookups(db), db.all('service_contracts')]);
  const K = byId(contracts);
  rows.sort((a, b) => String(a.scheduled_date).localeCompare(String(b.scheduled_date)) || a.id - b.id);
  const out = rows.map((v) => {
    const lift = l.L.get(v.lift_id);
    return {
      ...v, checklist_json: undefined, status: visitStatus(v, now), stored_status: v.status, unit_code: lift?.unit_code || null, building_name: lift?.building_name || null,
      unit_type: lift?.unit_type || null, customer_name: l.C.get(lift?.customer_id)?.company_name || null,
      contract_number: K.get(v.contract_id)?.contract_number || null, technician_name: l.S.get(v.technician_id)?.full_name || null,
    };
  });
  const counts = {};
  for (const v of out) counts[v.status] = (counts[v.status] || 0) + 1;
  return ok({ ...paginate(out, page, limit), counts });
}

const parseChecklist = (v) => { try { return v.checklist_json ? JSON.parse(v.checklist_json) : null; } catch { return null; } };

async function getVisitById({ db, params }) {
  const v = await db.get('service_visits', num(params.id));
  if (!v) fail(404, 'Visit not found');
  const [l, parts, contract] = await Promise.all([lookups(db), db.all('service_parts', { ref_id: v.id, ref_type: 'visit' }), v.contract_id ? db.get('service_contracts', v.contract_id) : null]);
  const lift = l.L.get(v.lift_id);
  const items = isEscalator(lift) ? ESCALATOR_CHECKLIST : LIFT_CHECKLIST;
  const saved = parseChecklist(v) || [];
  const checklist = items.map((item) => ({ item, result: 'ok', remarks: '', ...(saved.find((s) => s.item === item) || {}) }));
  return ok({
    ...v, checklist_json: undefined, status: visitStatus(v), stored_status: v.status, checklist, parts,
    unit_code: lift?.unit_code, building_name: lift?.building_name, unit_type: lift?.unit_type, customer_name: l.C.get(lift?.customer_id)?.company_name || null,
    contract_number: contract?.contract_number || null, technician_name: l.S.get(v.technician_id)?.full_name || null,
  });
}

async function createVisit({ db, body, user }) {
  const lift = await db.get('lifts', num(body.lift_id));
  if (!lift) fail(400, 'Choose the lift');
  if (!body.scheduled_date) fail(400, 'Visit date is required');
  const contract = await contractOfLift(db, lift.id, body.scheduled_date);
  const r = await db.insert('service_visits', {
    visit_number: await db.docNumber('PMV'), contract_id: contract?.id || null, lift_id: lift.id, scheduled_date: body.scheduled_date, month: body.scheduled_date.slice(0, 7),
    technician_id: num(body.technician_id) || null, status: 'scheduled', notes: body.notes || null, created_at: nowIso(), updated_at: nowIso(),
  });
  await db.audit(user, { action: 'create', module: 'SRV_PM', recordId: r.id });
  return created(ok({ id: r.id }, 'Visit scheduled'));
}

async function updateVisit({ db, params, body }) {
  const v = await db.get('service_visits', num(params.id));
  if (!v) fail(404, 'Visit not found');
  if (v.status === 'completed') fail(400, 'A completed visit cannot be changed');
  const patch = { updated_at: nowIso() };
  if (body.scheduled_date) { patch.scheduled_date = body.scheduled_date; patch.month = body.scheduled_date.slice(0, 7); }
  if (body.technician_id !== undefined) patch.technician_id = num(body.technician_id) || null;
  if (body.notes !== undefined) patch.notes = body.notes || null;
  if (body.status !== undefined) {
    if (!['scheduled', 'missed', 'cancelled'].includes(body.status)) fail(400, 'Use complete to finish a visit; status can be scheduled, missed or cancelled');
    patch.status = body.status;
  }
  await db.update('service_visits', v.id, patch);
  return ok(null, 'Visit updated');
}

async function saveParts(db, refType, refId, parts) {
  await db.removeWhere('service_parts', { ref_id: refId, ref_type: refType });
  const products = byId(await safeAll(db, 'products'));
  const rows = [];
  for (const p of parts || []) {
    if (!num(p.quantity) || (!p.description && !num(p.product_id))) continue;
    const prod = products.get(num(p.product_id));
    const row = {
      ref_type: refType, ref_id: refId, product_id: num(p.product_id) || null, description: p.description || prod?.product_name || 'Part',
      quantity: num(p.quantity), unit_price: p.unit_price !== undefined && p.unit_price !== '' ? num(p.unit_price) : num(prod?.selling_price), chargeable: p.chargeable ? 1 : 0, created_at: nowIso(),
    };
    await db.insert('service_parts', row);
    rows.push(row);
  }
  return rows;
}

async function completeVisit({ db, params, body, user }) {
  const v = await db.get('service_visits', num(params.id));
  if (!v) fail(404, 'Visit not found');
  if (['completed', 'cancelled'].includes(v.status)) fail(400, `This visit is ${v.status}`);
  const completed_date = body.completed_date || today();
  const checklist = Array.isArray(body.checklist) ? body.checklist.map((c) => ({ item: c.item, result: ['ok', 'attention', 'na'].includes(c.result) ? c.result : 'ok', remarks: c.remarks || '' })) : [];
  if (checklist.some((c) => c.result === 'attention' && !c.remarks)) fail(400, 'Add a remark to every checklist item that needs attention');
  await db.update('service_visits', v.id, {
    status: 'completed', completed_date, time_in: body.time_in || null, time_out: body.time_out || null, technician_id: num(body.technician_id) || v.technician_id || null,
    checklist_json: checklist.length ? JSON.stringify(checklist) : null, findings: body.findings || null, recommendations: body.recommendations || null,
    customer_rep: body.customer_rep || null, completed_by: user.id, updated_at: nowIso(),
  });
  await saveParts(db, 'visit', v.id, body.parts);
  const lift = await db.get('lifts', v.lift_id);
  if (lift && (!lift.last_service_date || lift.last_service_date < completed_date)) await db.update('lifts', lift.id, { last_service_date: completed_date, updated_at: nowIso() });
  return ok({ attention: checklist.filter((c) => c.result === 'attention').length }, 'Visit completed');
}

// ── Breakdown calls ─────────────────────────────────────────────────────────
async function callCoverage(db, lift, at) {
  const date = String(at).slice(0, 10);
  if (lift.warranty_end && lift.warranty_end >= date) return { coverage: 'warranty', contract: null };
  const contract = await contractOfLift(db, lift.id, date);
  if (contract) return { coverage: contract.contract_type === 'comprehensive' ? 'comprehensive' : 'labour_only', contract };
  return { coverage: 'chargeable', contract: null };
}

async function getCalls({ db, query }) {
  const { status = '', priority = '', lift_id = '', open = '', search = '', date_from = '', date_to = '', page = 1, limit = 50 } = query;
  const where = {};
  if (status) where.status = status;
  if (priority) where.priority = priority;
  if (num(lift_id)) where.lift_id = num(lift_id);
  let rows = await db.all('service_calls', where);
  if (open) rows = rows.filter((c) => !['resolved', 'closed', 'cancelled'].includes(c.status));
  if (date_from) rows = rows.filter((c) => String(c.reported_at).slice(0, 10) >= date_from);
  if (date_to) rows = rows.filter((c) => String(c.reported_at).slice(0, 10) <= date_to);
  const l = await lookups(db);
  const now = new Date().toISOString();
  let out = rows.map((c) => {
    const lift = l.L.get(c.lift_id);
    const waiting = !c.attended_at && !['resolved', 'closed', 'cancelled'].includes(c.status) ? minutesBetween(c.reported_at, now) : null;
    return {
      ...c, unit_code: lift?.unit_code || null, building_name: lift?.building_name || null, customer_name: l.C.get(c.customer_id)?.company_name || null,
      technician_name: l.S.get(c.assigned_to)?.full_name || null, waiting_min: waiting, sla_breached: waiting != null ? waiting > num(c.sla_response_min) : (c.attended_at ? !c.sla_met : false),
    };
  });
  if (search) out = out.filter((c) => [c.call_number, c.unit_code, c.building_name, c.customer_name, c.caller_name].some((v) => like(v, search)));
  const rank = { emergency: 0, high: 1, normal: 2, low: 3 };
  const openFirst = (c) => (['resolved', 'closed', 'cancelled'].includes(c.status) ? 1 : 0);
  out.sort((a, b) => openFirst(a) - openFirst(b) || (openFirst(a) ? 0 : rank[a.priority] - rank[b.priority]) || String(b.reported_at).localeCompare(String(a.reported_at)));
  return ok(paginate(out, page, limit));
}

async function getCallById({ db, params }) {
  const c = await db.get('service_calls', num(params.id));
  if (!c) fail(404, 'Call not found');
  const [l, parts, contract] = await Promise.all([lookups(db), db.all('service_parts', { ref_id: c.id, ref_type: 'call' }), c.contract_id ? db.get('service_contracts', c.contract_id) : null]);
  const lift = l.L.get(c.lift_id);
  return ok({
    ...c, parts, unit_code: lift?.unit_code, building_name: lift?.building_name, site_address: lift?.site_address, unit_type: lift?.unit_type,
    customer_name: l.C.get(c.customer_id)?.company_name || null, technician_name: l.S.get(c.assigned_to)?.full_name || null, contract_number: contract?.contract_number || null,
  });
}

async function createCall({ db, body, user }) {
  const lift = await db.get('lifts', num(body.lift_id));
  if (!lift) fail(400, 'Choose the lift');
  const trapped = body.passengers_trapped && body.passengers_trapped !== '0' ? 1 : 0;
  const priority = trapped ? 'emergency' : (body.priority || 'normal');
  if (!PRIORITIES.includes(priority)) fail(400, 'Priority must be emergency, high, normal or low');
  const reported_at = body.reported_at ? new Date(body.reported_at).toISOString() : nowIso();
  const { coverage, contract } = await callCoverage(db, lift, reported_at);
  const stopped = trapped || (body.lift_stopped && body.lift_stopped !== '0') ? 1 : 0;
  const call_number = await db.docNumber('CALL');
  const r = await db.insert('service_calls', {
    call_number, lift_id: lift.id, customer_id: lift.customer_id, contract_id: contract?.id || null, reported_at, caller_name: body.caller_name || null,
    caller_phone: body.caller_phone || null, priority, category: body.category || (trapped ? 'entrapment' : 'breakdown'), description: body.description || null,
    passengers_trapped: trapped, lift_stopped: stopped, status: 'open', sla_response_min: slaMinutes(priority, contract), coverage,
    assigned_to: num(body.assigned_to) || null, assigned_at: num(body.assigned_to) ? nowIso() : null, notes: body.notes || null,
    created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  if (num(body.assigned_to)) await db.update('service_calls', r.id, { status: 'assigned' });
  if (stopped) await db.update('lifts', lift.id, { status: 'out_of_service', updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'SRV_CALL', recordId: r.id, newValues: { call_number, priority } });
  return created(ok({ id: r.id, call_number, priority, coverage, sla_response_min: slaMinutes(priority, contract) }, `Call ${call_number} logged`));
}

async function getOpenCall(db, id) {
  const c = await db.get('service_calls', num(id));
  if (!c) fail(404, 'Call not found');
  return c;
}

async function assignCall({ db, params, body }) {
  const c = await getOpenCall(db, params.id);
  if (['resolved', 'closed', 'cancelled'].includes(c.status)) fail(400, `This call is ${c.status}`);
  if (!num(body.assigned_to)) fail(400, 'Choose the technician');
  await db.update('service_calls', c.id, { assigned_to: num(body.assigned_to), assigned_at: nowIso(), status: c.status === 'open' ? 'assigned' : c.status, updated_at: nowIso() });
  return ok(null, 'Technician assigned');
}

async function attendCall({ db, params, body }) {
  const c = await getOpenCall(db, params.id);
  if (!['open', 'assigned'].includes(c.status)) fail(400, `This call is ${c.status}`);
  const attended_at = body.attended_at ? new Date(body.attended_at).toISOString() : nowIso();
  if (attended_at < c.reported_at) fail(400, 'The arrival time is before the call was reported');
  const response_min = minutesBetween(c.reported_at, attended_at);
  await db.update('service_calls', c.id, { attended_at, response_min, sla_met: response_min <= num(c.sla_response_min) ? 1 : 0, status: 'in_progress', updated_at: nowIso() });
  return ok({ response_min, sla_met: response_min <= num(c.sla_response_min) }, 'Technician on site');
}

async function resolveCall({ db, params, body }) {
  const c = await getOpenCall(db, params.id);
  if (!['open', 'assigned', 'in_progress'].includes(c.status)) fail(400, `This call is ${c.status}`);
  if (!body.action_taken) fail(400, 'Describe the action taken');
  const resolved_at = body.resolved_at ? new Date(body.resolved_at).toISOString() : nowIso();
  const attended_at = c.attended_at || resolved_at;
  const response_min = c.attended_at ? num(c.response_min) : minutesBetween(c.reported_at, attended_at);
  // Parts: chargeable unless covered by warranty or a comprehensive contract
  const coveredParts = ['warranty', 'comprehensive'].includes(c.coverage);
  const parts = await saveParts(db, 'call', c.id, (body.parts || []).map((p) => ({ ...p, chargeable: coveredParts ? 0 : (p.chargeable ?? 1) })));
  const parts_charge = round2(parts.filter((p) => p.chargeable).reduce((s, p) => s + num(p.quantity) * num(p.unit_price), 0));
  const labour_charge = c.coverage === 'chargeable' ? round2(num(body.labour_charge)) : 0;
  const after = body.lift_status_after === 'out_of_service' ? 'out_of_service' : 'running';
  await db.update('service_calls', c.id, {
    status: 'resolved', resolved_at, attended_at, response_min, sla_met: c.attended_at ? (c.sla_met ? 1 : 0) : (response_min <= num(c.sla_response_min) ? 1 : 0),
    resolution_min: minutesBetween(c.reported_at, resolved_at), root_cause: body.root_cause || null, action_taken: body.action_taken,
    lift_status_after: after, labour_charge, parts_charge, updated_at: nowIso(),
  });
  const lift = await db.get('lifts', c.lift_id);
  if (lift && lift.status !== 'decommissioned') await db.update('lifts', lift.id, { status: after === 'running' ? 'active' : 'out_of_service', updated_at: nowIso() });
  return ok({ parts_charge, labour_charge, chargeable_total: round2(parts_charge + labour_charge) }, 'Call resolved');
}

async function closeCall({ db, params, body }) {
  const c = await getOpenCall(db, params.id);
  if (c.status !== 'resolved') fail(400, 'Resolve the call before closing it');
  await db.update('service_calls', c.id, { status: 'closed', closed_at: nowIso(), customer_rep: body.customer_rep || c.customer_rep || null, updated_at: nowIso() });
  return ok(null, 'Call closed');
}

async function cancelCall({ db, params, body }) {
  const c = await getOpenCall(db, params.id);
  if (['resolved', 'closed', 'cancelled'].includes(c.status)) fail(400, `This call is ${c.status}`);
  await db.update('service_calls', c.id, { status: 'cancelled', notes: [c.notes, body.reason ? `Cancelled: ${body.reason}` : 'Cancelled'].filter(Boolean).join('\n'), updated_at: nowIso() });
  // A lift stopped by a cancelled call goes back to service
  const lift = await db.get('lifts', c.lift_id);
  if (c.lift_stopped && lift?.status === 'out_of_service') {
    const others = (await db.all('service_calls', { lift_id: c.lift_id })).filter((x) => x.id !== c.id && x.lift_stopped && !['resolved', 'closed', 'cancelled'].includes(x.status));
    if (!others.length) await db.update('lifts', lift.id, { status: 'active', updated_at: nowIso() });
  }
  return ok(null, 'Call cancelled');
}

async function invoiceCall({ db, params, body, user }) {
  const c = await getOpenCall(db, params.id);
  if (!['resolved', 'closed'].includes(c.status)) fail(400, 'Resolve the call before invoicing it');
  if (c.sales_invoice_id) fail(400, `Already invoiced as ${c.invoice_number}`);
  const parts = (await db.all('service_parts', { ref_id: c.id, ref_type: 'call' })).filter((p) => p.chargeable);
  const lift = await db.get('lifts', c.lift_id);
  const lines = [
    ...(num(c.labour_charge) > 0 ? [{ description: `Breakdown call ${c.call_number}, ${lift?.unit_code || ''} ${lift?.building_name || ''}: labour`, quantity: 1, unit_price: c.labour_charge, tax_pct: 5 }] : []),
    ...parts.map((p) => ({ product_id: p.product_id, description: `${p.description} (call ${c.call_number})`, quantity: p.quantity, unit_price: p.unit_price, tax_pct: 5 })),
  ];
  if (!lines.length) fail(400, 'Nothing chargeable on this call');
  const inv = await raiseSalesInvoice(db, user, { customer_id: c.customer_id, invoice_date: body.invoice_date || today(), lines, notes: `Breakdown call ${c.call_number}` });
  await db.update('service_calls', c.id, { sales_invoice_id: inv.id, invoice_number: inv.invoice_number, updated_at: nowIso() });
  return created(ok(inv, `Invoice ${inv.invoice_number} raised`));
}

// ── Technicians and dashboard ───────────────────────────────────────────────
async function getTechnicians({ db }) {
  const staff = (await safeAll(db, 'staff_directory', { is_active: 1 })).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
  return ok(staff.map((s) => ({ id: s.employee_id, employee_code: s.employee_code, full_name: s.full_name, designation: s.designation })));
}

async function getServiceDashboard({ db }) {
  const now = today();
  const [lifts, contracts, calls, visits] = await Promise.all([liftRows(db, await db.all('lifts')), contractRows(db, await db.all('service_contracts')), db.all('service_calls'), db.all('service_visits')]);
  const live = lifts.filter((x) => x.status !== 'decommissioned');
  const openCalls = calls.filter((c) => !['resolved', 'closed', 'cancelled'].includes(c.status));
  const month = now.slice(0, 7);
  const attendedThisMonth = calls.filter((c) => c.attended_at && String(c.reported_at).slice(0, 7) === month);
  const weekEnd = addDays(now, 7);
  const l = await lookups(db);
  const billing = await getBillingDue({ db, query: {} });
  return ok({
    lifts: {
      total: live.length, active: live.filter((x) => x.status === 'active').length, out_of_service: live.filter((x) => x.status === 'out_of_service').length,
      under_contract: live.filter((x) => x.contract_id).length, under_warranty: live.filter((x) => x.under_warranty).length,
      no_cover: live.filter((x) => !x.contract_id && !x.under_warranty).length,
    },
    contracts: {
      active: contracts.filter((c) => c.status === 'active').length, draft: contracts.filter((c) => c.status === 'draft').length,
      expiring_60: contracts.filter((c) => c.status === 'active' && c.days_to_expiry <= 60).length, expired: contracts.filter((c) => c.status === 'expired' && !c.renewed_to_id).length,
      annual_value: round2(contracts.filter((c) => c.status === 'active').reduce((s, c) => s + num(c.contract_value) * 365 / Math.max(1, daysBetween(c.start_date, addDays(c.end_date, 1))), 0)),
    },
    calls: {
      open: openCalls.length, emergency_open: openCalls.filter((c) => c.priority === 'emergency').length, trapped_open: openCalls.filter((c) => c.passengers_trapped).length,
      unassigned: openCalls.filter((c) => !c.assigned_to).length, this_month: calls.filter((c) => String(c.reported_at).slice(0, 7) === month).length,
      sla_pct: attendedThisMonth.length ? round2(attendedThisMonth.filter((c) => c.sla_met).length / attendedThisMonth.length * 100) : null,
      avg_response_min: attendedThisMonth.length ? Math.round(attendedThisMonth.reduce((s, c) => s + num(c.response_min), 0) / attendedThisMonth.length) : null,
    },
    visits: {
      overdue: visits.filter((v) => v.status === 'scheduled' && v.scheduled_date < now).length,
      due_this_week: visits.filter((v) => v.status === 'scheduled' && v.scheduled_date >= now && v.scheduled_date <= weekEnd).length,
      completed_this_month: visits.filter((v) => v.status === 'completed' && String(v.completed_date).slice(0, 7) === month).length,
      planned_this_month: visits.filter((v) => v.month === month && v.status !== 'cancelled').length,
    },
    certificates: {
      expiring: live.filter((x) => x.certificate_status === 'expiring').length, expired: live.filter((x) => ['expired', 'failed'].includes(x.certificate_status)).length,
      none: live.filter((x) => x.certificate_status === 'none').length,
    },
    billing: { periods_due: billing.data.length, amount_due: billing.total_due },
    open_calls: openCalls.sort((a, b) => ['emergency', 'high', 'normal', 'low'].indexOf(a.priority) - ['emergency', 'high', 'normal', 'low'].indexOf(b.priority)).slice(0, 8).map((c) => ({
      id: c.id, call_number: c.call_number, priority: c.priority, status: c.status, reported_at: c.reported_at, passengers_trapped: c.passengers_trapped,
      unit_code: l.L.get(c.lift_id)?.unit_code, building_name: l.L.get(c.lift_id)?.building_name, technician_name: l.S.get(c.assigned_to)?.full_name || null,
      waiting_min: c.attended_at ? null : minutesBetween(c.reported_at, new Date().toISOString()), sla_response_min: c.sla_response_min,
    })),
    expiring_contracts: contracts.filter((c) => c.status === 'active' && c.days_to_expiry <= 60).sort((a, b) => a.days_to_expiry - b.days_to_expiry).slice(0, 8),
  });
}

export const SERVICE_ENUMS = { UNIT_TYPES, PRIORITIES, CALL_FLOW, CONTRACT_TYPES };

export default {
  getLifts, getLiftById, createLift, updateLift, getInspections, createInspection, deleteInspection,
  getContracts, getContractById, createContract, updateContract, activateContract, cancelContract, renewContract, invoiceBilling, getBillingDue,
  getVisits, getVisitById, createVisit, updateVisit, completeVisit,
  getCalls, getCallById, createCall, assignCall, attendCall, resolveCall, closeCall, cancelCall, invoiceCall,
  getTechnicians, getServiceDashboard,
};
