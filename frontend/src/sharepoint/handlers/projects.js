// Port of backend/src/controllers/projectController.js for SharePoint mode.
// Same routes, rules and response shapes; data lives in SharePoint lists.
// Employee names and daily cost rates come from the staff directory, so
// ERP Projects can cost manpower without opening salaries.
// Changes from the server version:
//   • an approved estimation cannot be changed through any route (the server
//     checked it on some routes only, and the config check never fired)
//   • editing a project keeps the fields the form did not send
//   • deleting a project also deletes its estimation, quotations, manpower,
//     expenses, logs, invoices and stages (the database cascaded this)
//   • the quotation list can be filtered by project, as the screen asks
//   • expense verification only accepts pending / verified / rejected
//   • new: installation stages (lift and escalator standard) with progress
//     weights and milestone billing; activating a project adds them
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today, daysBetween } from '../core';

const safeAll = (db, table, where) => db.all(table, where).catch(() => []);
const newestFirst = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id;
const userName = (users, id) => {
  const u = users.get(id);
  return u ? `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email : null;
};

async function getProject(db, id) {
  const p = await db.get('projects', num(id));
  if (!p) fail(404, 'Project not found');
  return p;
}

// Latest estimation of a project (highest version)
async function latestEstimation(db, projectId) {
  const rows = await db.all('project_estimations', { project_id: num(projectId) });
  return rows.sort((a, b) => num(b.version) - num(a.version) || b.id - a.id)[0] || null;
}
async function approvedEstimation(db, projectId) {
  const rows = await db.all('project_estimations', { project_id: num(projectId), status: 'approved' });
  return rows.sort((a, b) => num(b.version) - num(a.version) || b.id - a.id)[0] || null;
}
async function editableEstimation(db, projectId) {
  const est = await latestEstimation(db, projectId);
  if (!est) fail(404, 'Estimation not found');
  if (est.status === 'approved') fail(400, 'Cannot edit an approved estimation');
  return est;
}

const staffById = async (db) => byId(await safeAll(db, 'staff_directory'), 'employee_id');

// ── Estimation totals ───────────────────────────────────────────────────────
const NAMED = { transportation: 'total_transportation_cost', food: 'total_food_cost', accommodation: 'total_accommodation_cost', materials: 'total_material_cost', equipment: 'total_equipment_cost' };

export async function recalcEstimation(db, estimationId) {
  const est = await db.get('project_estimations', estimationId);
  const [manpower, lines] = await Promise.all([
    db.all('estimation_manpower_items', { estimation_id: estimationId }), db.all('estimation_line_items', { estimation_id: estimationId }),
  ]);
  const t = { total_manpower_cost: round2(manpower.reduce((s, m) => s + num(m.total_cost), 0)), total_other_cost: 0 };
  for (const col of Object.values(NAMED)) t[col] = 0;
  for (const l of lines) {
    const col = NAMED[l.category_code] || 'total_other_cost';
    t[col] += num(l.total_cost);
  }
  const direct_cost = t.total_manpower_cost + Object.values(NAMED).reduce((s, c) => s + t[c], 0) + t.total_other_cost;
  const contingency_amount = direct_cost * (num(est.contingency_percentage) / 100);
  const overhead_amount = direct_cost * (num(est.overhead_percentage) / 100);
  const total_estimated_cost = direct_cost + contingency_amount + overhead_amount;
  const mp = num(est.markup_percentage);
  let selling_price, profit_amount;
  if (est.markup_type === 'target_margin') {
    selling_price = mp > 0 && mp < 100 ? total_estimated_cost / (1 - mp / 100) : total_estimated_cost;
    profit_amount = selling_price - total_estimated_cost;
  } else {
    profit_amount = total_estimated_cost * (mp / 100);
    selling_price = total_estimated_cost + profit_amount;
  }
  const vat_amount = num(est.apply_vat) ? selling_price * ((num(est.vat_percentage) || 5) / 100) : 0;
  const totals = {
    ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, round2(v)])),
    direct_cost: round2(direct_cost), contingency_amount: round2(contingency_amount), overhead_amount: round2(overhead_amount),
    total_estimated_cost: round2(total_estimated_cost), profit_amount: round2(profit_amount), selling_price: round2(selling_price),
    vat_amount: round2(vat_amount), final_quotation_amount: round2(selling_price + vat_amount),
  };
  await db.update('project_estimations', estimationId, { ...totals, updated_at: nowIso() });
  const { direct_cost: d, total_estimated_cost: tc, selling_price: sp, vat_amount: v, final_quotation_amount: f } = totals;
  return { direct_cost: d, total_estimated_cost: tc, selling_price: sp, vat_amount: v, final_quotation_amount: f };
}

// ── Categories ──────────────────────────────────────────────────────────────
async function getProjectCategories({ db }) {
  const rows = await db.all('project_categories', { is_active: 1 });
  rows.sort((a, b) => num(a.sort_order) - num(b.sort_order) || String(a.category_name).localeCompare(String(b.category_name)));
  return ok({ data: rows });
}

async function createProjectCategory({ db, body }) {
  const { category_name, category_code, description, sort_order = 0 } = body;
  if (!category_name || !category_code) fail(400, 'Category name and code are required');
  const code = String(category_code).toUpperCase();
  if ((await db.all('project_categories', { category_code: code })).length) fail(409, `Category code ${code} already exists`);
  const r = await db.insert('project_categories', { category_name, category_code: code, description: description || null, sort_order: num(sort_order), is_active: 1, created_at: nowIso() });
  return created(ok({ id: r.id }, 'Category created'));
}

// ── Projects ────────────────────────────────────────────────────────────────
async function projectLookups(db) {
  const [customers, cats, staff, ests, quots] = await Promise.all([
    safeAll(db, 'customers'), db.all('project_categories'), staffById(db), db.all('project_estimations'), db.all('project_quotations'),
  ]);
  const estByProject = new Map();
  for (const e of ests.sort((a, b) => num(a.version) - num(b.version) || a.id - b.id)) estByProject.set(e.project_id, e);
  return { customers: byId(customers), cats: byId(cats), staff, estByProject, quots: byId(quots) };
}

const projectRow = (p, l) => {
  const est = l.estByProject.get(p.id);
  const q = l.quots.get(p.accepted_quotation_id);
  return {
    ...p,
    customer_name: l.customers.get(p.customer_id)?.company_name || null,
    category_name: l.cats.get(p.project_category_id)?.category_name || null,
    project_manager_name: l.staff.get(p.project_manager_id)?.full_name || null,
    total_estimated_cost: est?.total_estimated_cost ?? null, final_quotation_amount: est?.final_quotation_amount ?? null,
    estimation_status: est?.status ?? null,
    quotation_number: q?.quotation_number ?? null, quotation_total: q?.total_amount ?? null, quotation_status: q?.status ?? null,
  };
};

async function getProjects({ db, query }) {
  const { status = '', search = '', page = 1, limit = 50 } = query;
  let rows = await db.all('projects', status ? { status } : undefined);
  const l = await projectLookups(db);
  let out = rows.map((p) => projectRow(p, l));
  if (search) out = out.filter((p) => like(p.project_number, search) || like(p.project_name, search) || like(p.customer_name, search));
  out.sort(newestFirst);
  return ok(paginate(out, page, limit));
}

async function getProjectById({ db, params }) {
  const p = await getProject(db, params.id);
  const [customer, cat, staff] = await Promise.all([
    p.customer_id ? db.get('customers', p.customer_id).catch(() => null) : null,
    p.project_category_id ? db.get('project_categories', p.project_category_id) : null, staffById(db),
  ]);
  const pm = staff.get(p.project_manager_id);
  return ok({
    ...p, customer_name: customer?.company_name || null, customer_email: customer?.email || null, customer_phone: customer?.phone || null,
    customer_address: customer?.address_line1 || null, category_name: cat?.category_name || null,
    project_manager_name: pm?.full_name || null, project_manager_designation: pm?.designation || null,
  });
}

const PROJECT_FIELDS = ['project_name', 'customer_id', 'site_location', 'project_category_id', 'scope_of_work', 'project_manager_id',
  'planned_start_date', 'estimated_end_date', 'total_working_days', 'working_hours_per_day', 'holidays_non_working',
  'project_description', 'project_exclusions', 'actual_start_date', 'actual_end_date', 'completion_percentage'];
const ID_FIELDS = new Set(['customer_id', 'project_category_id', 'project_manager_id']);
const NUM_FIELDS = new Set(['total_working_days', 'working_hours_per_day', 'holidays_non_working', 'completion_percentage']);
const cleanField = (f, v) => {
  if (ID_FIELDS.has(f)) return num(v) || null;
  if (NUM_FIELDS.has(f)) return num(v);
  return v === '' || v === undefined ? null : v;
};

async function createProject({ db, body, user }) {
  if (!body.project_name) fail(400, 'Project name is required');
  const project_number = await db.docNumber('PROJ');
  const row = { project_number, status: 'estimation', working_hours_per_day: 8, holidays_non_working: 0, total_working_days: 0, created_by: user.id, created_at: nowIso(), updated_at: nowIso() };
  for (const f of PROJECT_FIELDS) if (body[f] !== undefined && body[f] !== '') row[f] = cleanField(f, body[f]);
  if (!num(row.working_hours_per_day)) row.working_hours_per_day = 8;
  const p = await db.insert('projects', row);
  const estimation_number = await db.docNumber('PEST');
  await db.insert('project_estimations', { project_id: p.id, estimation_number, version: 1, status: 'draft', created_by: user.id, created_at: nowIso(), updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'PROJ', recordId: p.id, newValues: { project_number, project_name: body.project_name } });
  return created(ok({ id: p.id, project_number }, 'Project created'));
}

async function updateProject({ db, params, body }) {
  const p = await getProject(db, params.id);
  const patch = { updated_at: nowIso() };
  for (const f of PROJECT_FIELDS) if (body[f] !== undefined) patch[f] = cleanField(f, body[f]);
  if ('working_hours_per_day' in patch && !patch.working_hours_per_day) patch.working_hours_per_day = 8;
  await db.update('projects', p.id, patch);
  // Per-day estimation lines follow a change of working days
  if (num(body.total_working_days)) {
    const days = num(body.total_working_days) || 1;
    const est = await latestEstimation(db, p.id);
    if (est && est.status !== 'approved') {
      for (const li of await db.all('estimation_line_items', { estimation_id: est.id })) {
        if (num(li.is_per_day)) await db.update('estimation_line_items', li.id, { total_cost: round2(num(li.quantity) * num(li.unit_rate) * days) });
      }
      await recalcEstimation(db, est.id);
    }
  }
  return ok(null, 'Project updated');
}

const PROJECT_CHILDREN = ['project_quotations', 'employee_project_allocations', 'project_expenses', 'project_progress_logs', 'project_closures', 'project_invoices', 'project_milestones'];

async function deleteProject({ db, params, user }) {
  const p = await getProject(db, params.id);
  if (!['estimation', 'quotation'].includes(p.status)) fail(400, 'Only estimation/quotation phase projects can be deleted');
  for (const est of await db.all('project_estimations', { project_id: p.id })) {
    await db.removeWhere('estimation_manpower_items', { estimation_id: est.id });
    await db.removeWhere('estimation_line_items', { estimation_id: est.id });
    await db.remove('project_estimations', est.id);
  }
  for (const q of await db.all('project_quotations', { project_id: p.id })) await db.removeWhere('project_quotation_items', { quotation_id: q.id });
  for (const t of PROJECT_CHILDREN) await db.removeWhere(t, { project_id: p.id });
  await db.remove('projects', p.id);
  await db.audit(user, { action: 'delete', module: 'PROJ', recordId: p.id, oldValues: { project_number: p.project_number } });
  return ok(null, 'Project deleted');
}

// ── Estimation ──────────────────────────────────────────────────────────────
async function getEstimation({ db, params }) {
  const p = await getProject(db, params.id);
  const est = await latestEstimation(db, p.id);
  if (!est) fail(404, 'Estimation not found');
  const [manpower, items, staff] = await Promise.all([
    db.all('estimation_manpower_items', { estimation_id: est.id }), db.all('estimation_line_items', { estimation_id: est.id }), staffById(db),
  ]);
  manpower.sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id);
  items.sort((a, b) => String(a.category_code).localeCompare(String(b.category_code)) || num(a.sort_order) - num(b.sort_order) || a.id - b.id);
  return ok({
    ...est, project_name: p.project_name, project_number: p.project_number,
    manpower_items: manpower.map((m) => ({ ...m, employee_name: staff.get(m.employee_id)?.full_name || null, employee_code: staff.get(m.employee_id)?.employee_code || null })),
    line_items: items,
  });
}

async function updateEstimationConfig({ db, params, body }) {
  const est = await editableEstimation(db, params.id);
  const { markup_type, markup_percentage, contingency_percentage, overhead_percentage, vat_percentage, apply_vat } = body;
  await db.update('project_estimations', est.id, {
    markup_type: markup_type === 'target_margin' ? 'target_margin' : 'markup_on_cost', markup_percentage: num(markup_percentage),
    contingency_percentage: num(contingency_percentage), overhead_percentage: num(overhead_percentage),
    vat_percentage: num(vat_percentage) || 5, apply_vat: apply_vat && apply_vat !== '0' ? 1 : 0,
  });
  return ok(await recalcEstimation(db, est.id), 'Estimation config updated');
}

async function manpowerValues(db, body) {
  const { designation, employee_id, quantity = 1, working_days = 0, hours_per_day = 8, daily_rate = 0, notes } = body;
  if (!designation) fail(400, 'Designation is required');
  let rate = num(daily_rate);
  if (!rate && num(employee_id)) rate = num((await staffById(db)).get(num(employee_id))?.daily_cost_rate);
  const hours = num(hours_per_day) || 8;
  return {
    designation, employee_id: num(employee_id) || null, quantity: Math.trunc(num(quantity)) || 1, working_days: Math.trunc(num(working_days)),
    hours_per_day: hours, daily_rate: round2(rate), hourly_rate: round2(rate / hours),
    total_cost: round2(rate * (Math.trunc(num(quantity)) || 1) * Math.trunc(num(working_days))), notes: notes || null,
  };
}

async function itemOf(db, table, params) {
  const item = await db.get(table, num(params.itemId));
  if (!item) fail(404, 'Item not found');
  const est = await db.get('project_estimations', item.estimation_id);
  if (!est || est.project_id !== num(params.id)) fail(404, 'Item not found');
  if (est.status === 'approved') fail(400, 'Cannot edit approved estimation');
  return { item, est };
}

async function addManpowerItem({ db, params, body }) {
  const est = await editableEstimation(db, params.id);
  const values = await manpowerValues(db, body);
  const sort = Math.max(0, ...(await db.all('estimation_manpower_items', { estimation_id: est.id })).map((m) => num(m.sort_order)));
  const r = await db.insert('estimation_manpower_items', { estimation_id: est.id, ...values, sort_order: sort + 1, created_at: nowIso() });
  await recalcEstimation(db, est.id);
  return created(ok({ id: r.id, total_cost: values.total_cost }, 'Manpower item added'));
}

async function updateManpowerItem({ db, params, body }) {
  const { item, est } = await itemOf(db, 'estimation_manpower_items', params);
  const values = await manpowerValues(db, body);
  await db.update('estimation_manpower_items', item.id, values);
  await recalcEstimation(db, est.id);
  return ok({ total_cost: values.total_cost }, 'Item updated');
}

async function deleteManpowerItem({ db, params }) {
  const { item, est } = await itemOf(db, 'estimation_manpower_items', params);
  await db.remove('estimation_manpower_items', item.id);
  await recalcEstimation(db, est.id);
  return ok(null, 'Item deleted');
}

async function lineValues(db, projectId, body) {
  const { category_code, sub_category, description, quantity = 1, unit, unit_rate = 0, notes, is_per_day = 0 } = body;
  if (!category_code || !description) fail(400, 'Category and description required');
  const perDay = is_per_day && is_per_day !== '0' ? 1 : 0;
  const p = await db.get('projects', projectId);
  const days = perDay ? (num(p?.total_working_days) || 1) : 1;
  return {
    category_code, sub_category: sub_category || null, description, quantity: num(quantity), unit: unit || null, unit_rate: num(unit_rate),
    is_per_day: perDay, total_cost: round2(num(quantity) * num(unit_rate) * days), notes: notes || null,
  };
}

async function addLineItem({ db, params, body }) {
  const est = await editableEstimation(db, params.id);
  const values = await lineValues(db, est.project_id, body);
  const sort = Math.max(0, ...(await db.all('estimation_line_items', { estimation_id: est.id })).filter((l) => l.category_code === values.category_code).map((l) => num(l.sort_order)));
  const r = await db.insert('estimation_line_items', { estimation_id: est.id, ...values, sort_order: sort + 1, created_at: nowIso() });
  await recalcEstimation(db, est.id);
  return created(ok({ id: r.id, total_cost: values.total_cost, is_per_day: values.is_per_day }, 'Item added'));
}

async function updateLineItem({ db, params, body }) {
  const { item, est } = await itemOf(db, 'estimation_line_items', params);
  const values = await lineValues(db, est.project_id, body);
  await db.update('estimation_line_items', item.id, values);
  await recalcEstimation(db, est.id);
  return ok({ total_cost: values.total_cost, is_per_day: values.is_per_day }, 'Item updated');
}

async function deleteLineItem({ db, params }) {
  const { item, est } = await itemOf(db, 'estimation_line_items', params);
  await db.remove('estimation_line_items', item.id);
  await recalcEstimation(db, est.id);
  return ok(null, 'Item deleted');
}

async function approveEstimation({ db, params, body, user }) {
  const est = await latestEstimation(db, params.id);
  if (!est) fail(404, 'Estimation not found');
  if (est.status === 'approved') fail(400, 'Already approved');
  const status = body.action === 'approve' ? 'approved' : 'rejected';
  await db.update('project_estimations', est.id, { status, approved_by: user.id, review_notes: body.notes || null, updated_at: nowIso() });
  if (status === 'approved') await db.update('projects', est.project_id, { status: 'quotation', updated_at: nowIso() });
  await db.audit(user, { action: status, module: 'PROJ_EST', recordId: est.id });
  return ok(null, `Estimation ${status}`);
}

// ── Quotations ──────────────────────────────────────────────────────────────
async function getQuotations({ db, query }) {
  const { status = '', project_id = '', page = 1, limit = 50 } = query;
  const where = {};
  if (status) where.status = status;
  if (num(project_id)) where.project_id = num(project_id);
  const [rows, projects, customers] = await Promise.all([db.all('project_quotations', where), db.all('projects'), safeAll(db, 'customers')]);
  const P = byId(projects), C = byId(customers);
  const out = rows.filter((q) => P.has(q.project_id)).sort(newestFirst).map((q) => ({
    ...q, project_name: P.get(q.project_id).project_name, project_number: P.get(q.project_id).project_number,
    customer_name: C.get(q.customer_id)?.company_name || null,
  }));
  return ok(paginate(out, page, limit));
}

async function getProjectQuotations({ db, params }) {
  const [rows, customers] = await Promise.all([db.all('project_quotations', { project_id: num(params.id) }), safeAll(db, 'customers')]);
  const C = byId(customers);
  rows.sort((a, b) => num(b.revision_number) - num(a.revision_number));
  return ok({ data: rows.map((q) => ({ ...q, customer_name: C.get(q.customer_id)?.company_name || null })) });
}

async function generateQuotation({ db, params, body, user }) {
  const p = await getProject(db, params.id);
  const est = await approvedEstimation(db, p.id);
  if (!est) fail(400, 'An approved estimation is required before generating a quotation');
  const { payment_terms, validity_date, authorized_by, terms_conditions, exclusions, discount_percentage = 0 } = body;
  const quotation_number = await db.docNumber('PQUOT');
  const subtotal = num(est.selling_price);
  const disc = num(discount_percentage);
  const discount_amount = subtotal * (disc / 100);
  const taxable = subtotal - discount_amount;
  const vat = num(est.apply_vat) ? taxable * (num(est.vat_percentage) / 100) : 0;
  const prev = await db.all('project_quotations', { project_id: p.id });
  const revision = Math.max(0, ...prev.map((q) => num(q.revision_number))) + 1;
  const q = await db.insert('project_quotations', {
    project_id: p.id, estimation_id: est.id, quotation_number, quotation_date: today(), validity_date: validity_date || null,
    payment_terms: payment_terms || null, customer_id: p.customer_id || null, subtotal: round2(subtotal), discount_amount: round2(discount_amount),
    discount_percentage: disc, taxable_amount: round2(taxable), vat_amount: round2(vat), total_amount: round2(taxable + vat),
    scope_of_work: p.scope_of_work || null, exclusions: exclusions || p.project_exclusions || null, terms_conditions: terms_conditions || null,
    authorized_by: authorized_by || null, status: 'draft', revision_number: revision, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  const [manpower, lines] = await Promise.all([
    db.all('estimation_manpower_items', { estimation_id: est.id }), db.all('estimation_line_items', { estimation_id: est.id }),
  ]);
  for (const m of manpower.sort((a, b) => a.id - b.id)) {
    await db.insert('project_quotation_items', {
      quotation_id: q.id, category: 'Manpower', description: `${m.designation} × ${m.quantity} nos × ${m.working_days} days`,
      quantity: m.quantity, unit: 'Days', unit_rate: m.daily_rate, amount: m.total_cost, sort_order: 1, created_at: nowIso(),
    });
  }
  let sort = 2;
  lines.sort((a, b) => String(a.category_code).localeCompare(String(b.category_code)) || num(a.sort_order) - num(b.sort_order));
  for (const li of lines) {
    await db.insert('project_quotation_items', {
      quotation_id: q.id, category: li.category_code, description: li.description, quantity: li.quantity, unit: li.unit || '',
      unit_rate: li.unit_rate, amount: li.total_cost, sort_order: sort++, created_at: nowIso(),
    });
  }
  await db.audit(user, { action: 'create', module: 'PROJ_QUOT', recordId: q.id, newValues: { quotation_number } });
  return created(ok({ id: q.id, quotation_number }, 'Quotation generated'));
}

async function companyRow(db) {
  return (await safeAll(db, 'company_settings')).sort((a, b) => a.id - b.id)[0] || null;
}

async function getQuotationById({ db, params }) {
  const q = await db.get('project_quotations', num(params.qid));
  if (!q) fail(404, 'Quotation not found');
  const [p, customer, cs, items] = await Promise.all([
    db.get('projects', q.project_id), q.customer_id ? db.get('customers', q.customer_id).catch(() => null) : null, companyRow(db),
    db.all('project_quotation_items', { quotation_id: q.id }),
  ]);
  return ok({
    ...q, project_name: p?.project_name, project_number: p?.project_number, site_location: p?.site_location, proj_scope: p?.scope_of_work,
    planned_start_date: p?.planned_start_date, estimated_end_date: p?.estimated_end_date, total_working_days: p?.total_working_days,
    customer_name: customer?.company_name || null, contact_person: customer?.contact_person || null, customer_email: customer?.email || null,
    customer_address: customer?.address_line1 || null, our_company: cs?.company_name || null, our_address: cs?.address_line1 || null,
    our_phone: cs?.phone || null, our_email: cs?.email || null, logo_path: cs?.logo_path || null, vat_registration_no: cs?.vat_registration_no || null,
    items: items.sort((a, b) => num(a.sort_order) - num(b.sort_order) || a.id - b.id),
  });
}

const QUOTE_ACTIONS = { review: 'review', approve: 'approved', submit: 'submitted', accept: 'accepted', reject: 'rejected' };

async function updateQuotationStatus({ db, params, body, user }) {
  const status = QUOTE_ACTIONS[body.action];
  if (!status) fail(400, 'Invalid action');
  const q = await db.get('project_quotations', num(params.qid));
  if (!q) fail(404, 'Quotation not found');
  const patch = { status, updated_at: nowIso() };
  if (body.action === 'approve') patch.approved_by = user.id;
  if (body.action === 'review') patch.reviewed_by = user.id;
  if (body.action === 'submit') patch.submitted_at = nowIso();
  if (['accept', 'reject'].includes(body.action)) patch.customer_response_at = nowIso();
  if (body.action === 'reject') patch.rejection_reason = body.notes || null;
  await db.update('project_quotations', q.id, patch);
  await db.audit(user, { action: body.action, module: 'PROJ_QUOT', recordId: q.id, oldValues: { status: q.status }, newValues: { status } });
  return ok(null, `Quotation ${status}`);
}

async function convertToProject({ db, params, user }) {
  const q = await db.get('project_quotations', num(params.qid));
  if (!q || q.status !== 'accepted') fail(400, 'Only an accepted quotation can be converted to an active project');
  const p = await db.get('projects', q.project_id);
  if (!p) fail(404, 'Project not found');
  if (p.status === 'active') fail(400, 'Project is already active');
  await db.update('projects', p.id, {
    status: 'active', accepted_quotation_id: q.id, approved_budget: q.total_amount, quotation_value: q.total_amount,
    actual_start_date: p.actual_start_date || p.planned_start_date || today(), updated_at: nowIso(),
  });
  if (!(await db.all('project_milestones', { project_id: p.id })).length) await addStandardStages(db, p.id);
  await db.audit(user, { action: 'convert_to_active', module: 'PROJ', recordId: p.id, newValues: { quotation_number: q.quotation_number, budget: q.total_amount } });
  return ok({ project_id: p.id, budget: q.total_amount }, 'Project activated successfully');
}

// ── Manpower allocations ────────────────────────────────────────────────────
const activeStaff = (staff) => [...staff.values()].filter((s) => num(s.is_active) && (s.employment_status || 'active') === 'active');

async function getAllocationDashboard({ db, query }) {
  const date = query.date || today();
  const [staff, allocs, projects] = await Promise.all([staffById(db), db.all('employee_project_allocations', { allocation_date: date }), db.all('projects')]);
  const P = byId(projects);
  const active = activeStaff(staff);
  const allocated = new Set(allocs.map((a) => a.employee_id));
  const per = new Map();
  for (const a of allocs) {
    const cur = per.get(a.project_id) || { project_number: P.get(a.project_id)?.project_number, project_name: P.get(a.project_id)?.project_name, emp_count: 0, total_hours: 0, total_cost: 0 };
    cur.emp_count += 1; cur.total_hours += num(a.working_hours); cur.total_cost = round2(cur.total_cost + num(a.calculated_cost));
    per.set(a.project_id, cur);
  }
  const not_allocated = active.filter((s) => !allocated.has(s.employee_id)).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)))
    .map((s) => ({ id: s.employee_id, employee_code: s.employee_code, full_name: s.full_name, designation: s.designation }));
  return ok({
    total_emp: active.length, alloc_count: allocated.size, available_count: active.length - allocated.size,
    by_project: [...per.values()].sort((a, b) => b.emp_count - a.emp_count), not_allocated,
  });
}

async function getAllocations({ db, query }) {
  const { date, project_id, employee_id, page = 1, limit = 100 } = query;
  const where = {};
  if (date) where.allocation_date = date;
  if (num(project_id)) where.project_id = num(project_id);
  if (num(employee_id)) where.employee_id = num(employee_id);
  const [rows, staff, projects] = await Promise.all([db.all('employee_project_allocations', where), staffById(db), db.all('projects')]);
  const P = byId(projects);
  const out = rows.filter((a) => P.has(a.project_id)).map((a) => ({
    ...a, employee_name: staff.get(a.employee_id)?.full_name || null, employee_code: staff.get(a.employee_id)?.employee_code || null,
    designation: staff.get(a.employee_id)?.designation || null, project_name: P.get(a.project_id).project_name,
    project_number: P.get(a.project_id).project_number, site_location: P.get(a.project_id).site_location,
  }));
  out.sort((a, b) => String(b.allocation_date).localeCompare(String(a.allocation_date)) || String(a.employee_name || '').localeCompare(String(b.employee_name || '')));
  return ok(paginate(out, page, limit));
}

const allocCost = (hourly, wh, ot) => round2(hourly * (num(wh) + num(ot) * 1.5));

async function hoursOn(db, date, employeeId, exceptId) {
  const rows = await db.all('employee_project_allocations', { allocation_date: date, employee_id: employeeId });
  return rows.filter((a) => a.id !== exceptId).reduce((s, a) => s + num(a.working_hours) + num(a.overtime_hours), 0);
}

async function createAllocation({ db, body, user }) {
  const { allocation_date, employee_id, project_id, working_hours = 8, overtime_hours = 0, supervisor_remarks } = body;
  if (!allocation_date || !num(employee_id) || !num(project_id)) fail(400, 'Date, employee and project are required');
  await getProject(db, project_id);
  const same = await db.all('employee_project_allocations', { allocation_date, employee_id: num(employee_id), project_id: num(project_id) });
  if (same.length) fail(409, 'This employee is already allocated to this project on this date');
  const total = await hoursOn(db, allocation_date, num(employee_id));
  const adding = num(working_hours) + num(overtime_hours);
  if (total + adding > 24) fail(400, `Employee already has ${total}h allocated on this date. Cannot add ${adding}h more (max 24h/day)`);
  const daily = num((await staffById(db)).get(num(employee_id))?.daily_cost_rate);
  const hourly_rate = round2(daily / 8);
  const calculated_cost = allocCost(daily / 8, working_hours, overtime_hours);
  const r = await db.insert('employee_project_allocations', {
    allocation_date, employee_id: num(employee_id), project_id: num(project_id), working_hours: num(working_hours), overtime_hours: num(overtime_hours),
    hourly_rate, calculated_cost, supervisor_remarks: supervisor_remarks || null, verification_status: 'pending', created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  return created(ok({ id: r.id, calculated_cost, hourly_rate }, 'Allocation created'));
}

async function updateAllocation({ db, params, body, user }) {
  const a = await db.get('employee_project_allocations', num(params.allocId));
  if (!a) fail(404, 'Allocation not found');
  const { working_hours = 8, overtime_hours = 0, supervisor_remarks, verification_status } = body;
  if ((await hoursOn(db, a.allocation_date, a.employee_id, a.id)) + num(working_hours) + num(overtime_hours) > 24) {
    fail(400, 'Total allocated hours would exceed 24h for this employee on this date');
  }
  if (verification_status && !['pending', 'verified', 'rejected'].includes(verification_status)) fail(400, 'Invalid verification status');
  const calculated_cost = allocCost(num(a.hourly_rate), working_hours, overtime_hours);
  const verified = verification_status === 'verified';
  await db.update('employee_project_allocations', a.id, {
    working_hours: num(working_hours), overtime_hours: num(overtime_hours), calculated_cost, supervisor_remarks: supervisor_remarks || null,
    verification_status: verification_status || a.verification_status, verified_by: verified ? user.id : null, verified_at: verified ? nowIso() : null, updated_at: nowIso(),
  });
  return ok({ calculated_cost }, 'Allocation updated');
}

async function deleteAllocation({ db, params }) {
  const a = await db.get('employee_project_allocations', num(params.allocId));
  if (!a) fail(404, 'Not found');
  if (a.verification_status === 'verified') fail(400, 'Cannot delete a verified allocation');
  await db.remove('employee_project_allocations', a.id);
  return ok(null, 'Allocation deleted');
}

// Attendance of one day for the allocation screen (names from the directory)
async function getAttendanceForAllocation({ db, query }) {
  const { date = today(), page = 1, limit = 200 } = query;
  const [rows, staff] = await Promise.all([db.all('attendance', { month: String(date).slice(0, 7), attendance_date: date }), staffById(db)]);
  const out = rows.map((a) => ({ ...a, employee_name: staff.get(a.employee_id)?.full_name ?? null, employee_code: staff.get(a.employee_id)?.employee_code ?? null }));
  return ok(paginate(out, page, limit));
}

// ── Expenses ────────────────────────────────────────────────────────────────
const PAY_METHODS = ['cash', 'bank_transfer', 'card', 'cheque', 'other'];

async function getExpenses({ db, params, query, user }) {
  const project_id = params.id || query.project_id;
  const { date_from, date_to, category, payment_status, page = 1, limit = 100 } = query;
  const where = {};
  if (num(project_id)) where.project_id = num(project_id);
  let rows = await db.all('project_expenses', where);
  if (date_from) rows = rows.filter((e) => e.expense_date >= date_from);
  if (date_to) rows = rows.filter((e) => e.expense_date <= date_to);
  if (category) rows = rows.filter((e) => e.expense_category === category);
  if (payment_status) rows = rows.filter((e) => e.payment_status === payment_status);
  const [projects, users] = await Promise.all([db.all('projects'), safeAll(db, 'users')]);
  const P = byId(projects), U = byId(users, 'sp_user_id');
  rows.sort((a, b) => String(b.expense_date).localeCompare(String(a.expense_date)) || b.id - a.id);
  const out = rows.map((e) => ({ ...e, project_name: P.get(e.project_id)?.project_name || null, project_number: P.get(e.project_id)?.project_number || null, submitted_by_name: userName(U, e.submitted_by) }));
  return ok(paginate(out, page, limit));
}

function expenseValues(b) {
  return {
    expense_date: b.expense_date, expense_category: b.expense_category, description: b.description || null, quantity: num(b.quantity ?? 1),
    unit_rate: num(b.unit_rate), total_amount: round2(num(b.quantity ?? 1) * num(b.unit_rate)), supplier_name: b.supplier_name || null,
    invoice_number: b.invoice_number || null, payment_method: PAY_METHODS.includes(b.payment_method) ? b.payment_method : 'cash',
    payment_status: b.payment_status === 'paid' ? 'paid' : 'unpaid', notes: b.notes || null,
  };
}

async function checkDuplicateInvoice(db, projectId, invoice, exceptId) {
  if (!invoice) return;
  const dup = (await db.all('project_expenses', { project_id: projectId, invoice_number: invoice })).filter((e) => e.id !== exceptId);
  if (dup.length) fail(409, `Invoice ${invoice} already recorded for this project`);
}

async function addExpense({ db, params, body, user }) {
  const project_id = num(body.project_id) || num(params.id);
  if (!body.expense_date || !project_id || !body.expense_category) fail(400, 'Date, project and category are required');
  await getProject(db, project_id);
  const values = expenseValues(body);
  await checkDuplicateInvoice(db, project_id, values.invoice_number);
  const r = await db.insert('project_expenses', { ...values, project_id, submitted_by: user.id, verification_status: 'pending', created_at: nowIso(), updated_at: nowIso() });
  return created(ok({ id: r.id, total_amount: values.total_amount }, 'Expense added'));
}

async function updateExpense({ db, params, body }) {
  const e = await db.get('project_expenses', num(params.expId));
  if (!e) fail(404, 'Expense not found');
  if (e.verification_status === 'verified') fail(400, 'Cannot edit a verified expense');
  const values = expenseValues({ ...e, ...body });
  await checkDuplicateInvoice(db, e.project_id, values.invoice_number, e.id);
  await db.update('project_expenses', e.id, { ...values, updated_at: nowIso() });
  return ok({ total_amount: values.total_amount }, 'Expense updated');
}

async function deleteExpense({ db, params }) {
  const e = await db.get('project_expenses', num(params.expId));
  if (!e) fail(404, 'Not found');
  if (e.verification_status === 'verified') fail(400, 'Cannot delete verified expense');
  await db.remove('project_expenses', e.id);
  return ok(null, 'Expense deleted');
}

async function verifyExpense({ db, params, body, user }) {
  const e = await db.get('project_expenses', num(params.expId));
  if (!e) fail(404, 'Expense not found');
  const status = body.verification_status;
  if (!['pending', 'verified', 'rejected'].includes(status)) fail(400, 'Status must be pending, verified or rejected');
  await db.update('project_expenses', e.id, { verification_status: status, verified_by: user.id, updated_at: nowIso() });
  return ok(null, `Expense ${status}`);
}

// ── Progress logs ───────────────────────────────────────────────────────────
const parseDeployed = (r) => { try { return r.deployed_employees_json ? JSON.parse(r.deployed_employees_json) : []; } catch { return []; } };

async function getProgressLogs({ db, params, query }) {
  const { page = 1, limit = 30 } = query;
  const [rows, users] = await Promise.all([db.all('project_progress_logs', { project_id: num(params.id) }), safeAll(db, 'users')]);
  const U = byId(users, 'sp_user_id');
  rows.sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)));
  const out = rows.map((r) => ({ ...r, submitted_by_name: userName(U, r.submitted_by), deployed_employees: parseDeployed(r) }));
  return ok({ data: paginate(out, page, limit).data });
}

function logValues(b) {
  const list = Array.isArray(b.deployed_employees) ? b.deployed_employees : [];
  return {
    log_date: b.log_date, planned_activities: b.planned_activities || null, completed_activities: b.completed_activities || null,
    completion_percentage: Math.min(100, Math.max(0, num(b.completion_percentage))), manpower_deployed: list.length,
    deployed_employees_json: list.length ? JSON.stringify(list) : null,
    daily_labour_cost: round2(list.reduce((s, e) => s + num(e.daily_rate) * (num(e.hours) || 8) / 8, 0)),
    delays: b.delays || null, delay_reasons: b.delay_reasons || null, material_shortages: b.material_shortages || null, site_issues: b.site_issues || null,
    safety_observations: b.safety_observations || null, tomorrows_plan: b.tomorrows_plan || null, supervisor_comments: b.supervisor_comments || null,
  };
}

async function saveProgressLog({ db, params, body, user }) {
  if (!body.log_date) fail(400, 'Log date is required');
  const p = await getProject(db, params.id);
  const v = logValues(body);
  const [existing] = await db.all('project_progress_logs', { project_id: p.id, log_date: body.log_date });
  let id = null;
  if (existing) await db.update('project_progress_logs', existing.id, { ...v, submitted_by: user.id, updated_at: nowIso() });
  else id = (await db.insert('project_progress_logs', { ...v, project_id: p.id, submitted_by: user.id, verification_status: 'pending', created_at: nowIso(), updated_at: nowIso() })).id;
  await db.update('projects', p.id, { completion_percentage: v.completion_percentage, updated_at: nowIso() });
  return ok({ id, manpower_deployed: v.manpower_deployed, daily_labour_cost: v.daily_labour_cost }, 'Progress log saved');
}

async function getLog(db, params) {
  const log = await db.get('project_progress_logs', num(params.logId));
  if (!log || log.project_id !== num(params.id)) fail(404, 'Progress log not found');
  return log;
}

async function updateProgressLog({ db, params, body }) {
  const log = await getLog(db, params);
  if (!body.log_date) fail(400, 'Log date is required');
  const clash = (await db.all('project_progress_logs', { project_id: log.project_id, log_date: body.log_date })).filter((l) => l.id !== log.id);
  if (clash.length) fail(400, 'A progress log already exists for that date');
  const v = logValues(body);
  await db.update('project_progress_logs', log.id, { ...v, updated_at: nowIso() });
  await db.update('projects', log.project_id, { completion_percentage: v.completion_percentage, updated_at: nowIso() });
  return ok({ manpower_deployed: v.manpower_deployed, daily_labour_cost: v.daily_labour_cost }, 'Progress log updated');
}

async function deleteProgressLog({ db, params }) {
  const log = await getLog(db, params);
  await db.remove('project_progress_logs', log.id);
  const rest = (await db.all('project_progress_logs', { project_id: log.project_id })).sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)));
  await db.update('projects', log.project_id, { completion_percentage: num(rest[0]?.completion_percentage), updated_at: nowIso() });
  return ok(null, 'Progress log deleted');
}

// ── Cost control ────────────────────────────────────────────────────────────
const EXP_NAMED = ['transportation', 'food', 'accommodation', 'materials', 'equipment'];

async function actuals(db, projectId) {
  const [allocs, exps] = await Promise.all([db.all('employee_project_allocations', { project_id: projectId }), db.all('project_expenses', { project_id: projectId })]);
  return { manpower: round2(allocs.reduce((s, a) => s + num(a.calculated_cost), 0)), expenses: exps };
}

async function getCostControl({ db, params }) {
  const p = await getProject(db, params.id);
  const est = await approvedEstimation(db, p.id);
  const { manpower, expenses } = await actuals(db, p.id);
  const cat = new Map();
  let total_paid = 0, total_unpaid = 0;
  for (const e of expenses) {
    const c = cat.get(e.expense_category) || { expense_category: e.expense_category, cat_total: 0, paid_total: 0 };
    c.cat_total = round2(c.cat_total + num(e.total_amount));
    if (e.payment_status === 'paid') { c.paid_total = round2(c.paid_total + num(e.total_amount)); total_paid += num(e.total_amount); } else total_unpaid += num(e.total_amount);
    cat.set(e.expense_category, c);
  }
  const amt = (k) => cat.get(k)?.cat_total || 0;
  const other = round2([...cat.values()].filter((c) => !EXP_NAMED.includes(c.expense_category)).reduce((s, c) => s + c.cat_total, 0));
  const total_expenses = round2([...cat.values()].reduce((s, c) => s + c.cat_total, 0));
  const total_cost = round2(manpower + total_expenses);
  const budget = num(p.approved_budget);
  const utilization_pct = budget > 0 ? round2(total_cost / budget * 100) : 0;
  const project = {
    ...p, total_estimated_cost: est?.total_estimated_cost ?? null, est_manpower: est?.total_manpower_cost ?? null, est_transport: est?.total_transportation_cost ?? null,
    est_food: est?.total_food_cost ?? null, est_material: est?.total_material_cost ?? null, est_equipment: est?.total_equipment_cost ?? null,
    est_other: est?.total_other_cost ?? null, est_direct: est?.direct_cost ?? null, est_overhead: est?.overhead_amount ?? null,
    est_contingency: est?.contingency_amount ?? null, est_selling_price: est?.selling_price ?? null,
  };
  return ok({
    project,
    estimated: {
      manpower: num(est?.total_manpower_cost), transportation: num(est?.total_transportation_cost), food: num(est?.total_food_cost),
      material: num(est?.total_material_cost), equipment: num(est?.total_equipment_cost), other: num(est?.total_other_cost), total: num(est?.total_estimated_cost),
    },
    actual: {
      manpower, transportation: amt('transportation'), food: amt('food'), accommodation: amt('accommodation'), material: amt('materials'),
      equipment: amt('equipment'), other, total_expenses, total_cost,
    },
    paid_expenses: round2(total_paid), unpaid_expenses: round2(total_unpaid),
    approved_budget: budget, remaining_budget: round2(budget - total_cost), actual_profit: round2(budget - total_cost),
    profit_pct: budget > 0 ? round2((budget - total_cost) / budget * 100) : 0, utilization_pct,
    alert: utilization_pct >= 100 ? 'critical' : utilization_pct >= 90 ? 'danger' : utilization_pct >= 75 ? 'warning' : 'ok',
    expense_by_category: [...cat.values()],
  });
}

// ── Closure ─────────────────────────────────────────────────────────────────
async function getProjectClosure({ db, params }) {
  const p = await getProject(db, params.id);
  const [c] = await db.all('project_closures', { project_id: p.id });
  if (!c) return ok(null);
  return ok({
    ...c, project_name: p.project_name, project_number: p.project_number, planned_start_date: p.planned_start_date,
    actual_start_date: p.actual_start_date, actual_end_date: p.actual_end_date, total_working_days: p.total_working_days,
  });
}

async function createOrUpdateClosure({ db, params, body, user }) {
  const p = await getProject(db, params.id);
  const { manpower, expenses } = await actuals(db, p.id);
  const total_expenses = round2(expenses.reduce((s, e) => s + num(e.total_amount), 0));
  const total_project_cost = round2(manpower + total_expenses);
  const revenue = num(p.quotation_value);
  const actual_profit = round2(revenue - total_project_cost);
  const profit_percentage = revenue > 0 ? round2(actual_profit / revenue * 100) : 0;
  const startD = body.actual_start_date || p.actual_start_date;
  const endD = body.actual_end_date || p.actual_end_date;
  const est = await approvedEstimation(db, p.id);
  const estTotal = num(est?.total_estimated_cost);
  const data = {
    closure_date: body.closure_date || today(), actual_start_date: startD || null, actual_end_date: endD || null,
    planned_duration_days: num(p.total_working_days), actual_duration_days: startD && endD ? Math.max(0, daysBetween(startD, endD)) : 0,
    total_manpower_cost: manpower, total_expenses, total_project_cost, revenue, actual_profit, profit_percentage,
    original_estimated_cost: estTotal, approved_quotation_value: revenue, cost_variance: round2(estTotal - total_project_cost),
    lessons_learned: body.lessons_learned || null, additional_notes: body.additional_notes || null, prepared_by: user.id, updated_at: nowIso(),
  };
  const [existing] = await db.all('project_closures', { project_id: p.id });
  if (existing) await db.update('project_closures', existing.id, data);
  else await db.insert('project_closures', { ...data, project_id: p.id, status: 'draft', created_at: nowIso() });
  return ok({ total_project_cost, actual_profit, profit_percentage }, 'Closure record saved');
}

async function closeProject({ db, params, user }) {
  const p = await getProject(db, params.id);
  if (p.status === 'completed') fail(400, 'Project already closed');
  const [c] = await db.all('project_closures', { project_id: p.id });
  if (!c) fail(400, 'Please create a closure record first');
  await db.update('project_closures', c.id, { status: 'approved', approved_by: user.id, updated_at: nowIso() });
  await db.update('projects', p.id, { status: 'completed', actual_end_date: p.actual_end_date || today(), updated_at: nowIso() });
  await db.audit(user, { action: 'close_project', module: 'PROJ', recordId: p.id, newValues: { status: 'completed' } });
  return ok(null, 'Project closed successfully');
}

// ── Dashboard ───────────────────────────────────────────────────────────────
async function getProjectDashboard({ db }) {
  const [projects, quots, allocs, exps, staff, customers] = await Promise.all([
    db.all('projects'), db.all('project_quotations'), db.all('employee_project_allocations'), db.all('project_expenses'), staffById(db), safeAll(db, 'customers'),
  ]);
  const by = (s) => projects.filter((p) => p.status === s).length;
  const counts = {
    total_projects: projects.length, estimation_count: by('estimation'), quotation_count: by('quotation'), active_count: by('active'),
    completed_count: by('completed'), on_hold_count: by('on_hold'), cancelled_count: by('cancelled'),
  };
  const qBy = (s) => quots.filter((q) => q.status === s).length;
  const quot_stats = { total_quotation_value: quots.length ? round2(quots.reduce((s, q) => s + num(q.total_amount), 0)) : null, draft_quot: qBy('draft'), submitted_quot: qBy('submitted'), accepted_quot: qBy('accepted') };
  const live = projects.filter((p) => ['active', 'completed'].includes(p.status));
  const liveIds = new Set(live.map((p) => p.id));
  const costOf = (id) => allocs.filter((a) => a.project_id === id).reduce((s, a) => s + num(a.calculated_cost), 0) + exps.filter((e) => e.project_id === id).reduce((s, e) => s + num(e.total_amount), 0);
  const actual_cost = round2([...liveIds].reduce((s, id) => s + costOf(id), 0));
  const C = byId(customers);
  const active_projects = projects.filter((p) => p.status === 'active').sort(newestFirst).slice(0, 10).map((p) => ({
    id: p.id, project_number: p.project_number, project_name: p.project_name, site_location: p.site_location, completion_percentage: p.completion_percentage,
    approved_budget: p.approved_budget, estimated_end_date: p.estimated_end_date, customer_name: C.get(p.customer_id)?.company_name || null,
    pm_name: staff.get(p.project_manager_id)?.full_name || null, actual_cost: round2(costOf(p.id)),
  }));
  const emp_total = [...staff.values()].filter((s) => num(s.is_active)).length;
  const emp_alloc = new Set(allocs.filter((a) => a.allocation_date === today()).map((a) => a.employee_id)).size;
  return ok({
    counts, quot_stats,
    financial: { total_budget: round2(live.reduce((s, p) => s + num(p.approved_budget), 0)), total_revenue: round2(live.reduce((s, p) => s + num(p.quotation_value), 0)), actual_cost },
    active_projects, employees: { total: emp_total, allocated_today: emp_alloc, available_today: emp_total - emp_alloc },
  });
}

// ── Reports ─────────────────────────────────────────────────────────────────
async function reportBase(db) {
  const [projects, ests, allocs, exps, customers] = await Promise.all([
    db.all('projects'), db.all('project_estimations', { status: 'approved' }), db.all('employee_project_allocations'), db.all('project_expenses'), safeAll(db, 'customers'),
  ]);
  const estBy = new Map(ests.map((e) => [e.project_id, e]));
  const C = byId(customers);
  const man = (id) => round2(allocs.filter((a) => a.project_id === id).reduce((s, a) => s + num(a.calculated_cost), 0));
  const exp = (id) => round2(exps.filter((e) => e.project_id === id).reduce((s, e) => s + num(e.total_amount), 0));
  return { projects: projects.sort(newestFirst), estBy, C, man, exp };
}

async function getCostReport({ db, query }) {
  const { project_id, status, date_from, date_to } = query;
  const b = await reportBase(db);
  let rows = b.projects;
  if (num(project_id)) rows = rows.filter((p) => p.id === num(project_id));
  if (status) rows = rows.filter((p) => p.status === status);
  if (date_from) rows = rows.filter((p) => String(p.created_at).slice(0, 10) >= date_from);
  if (date_to) rows = rows.filter((p) => String(p.created_at).slice(0, 10) <= date_to);
  return ok({
    data: rows.map((p) => ({
      project_number: p.project_number, project_name: p.project_name, status: p.status, customer_name: b.C.get(p.customer_id)?.company_name || null,
      total_estimated_cost: b.estBy.get(p.id)?.total_estimated_cost ?? null, approved_budget: p.approved_budget, actual_manpower: b.man(p.id), actual_expenses: b.exp(p.id),
    })),
  });
}

async function getManpowerReport({ db, query }) {
  const { project_id, date_from, date_to } = query;
  let rows = await db.all('employee_project_allocations', num(project_id) ? { project_id: num(project_id) } : undefined);
  if (date_from) rows = rows.filter((a) => a.allocation_date >= date_from);
  if (date_to) rows = rows.filter((a) => a.allocation_date <= date_to);
  const [staff, projects] = await Promise.all([staffById(db), db.all('projects')]);
  const P = byId(projects);
  const groups = new Map();
  for (const a of rows) {
    if (!P.has(a.project_id) || !staff.has(a.employee_id)) continue;
    const k = `${a.employee_id}:${a.project_id}`;
    const s = staff.get(a.employee_id), p = P.get(a.project_id);
    const g = groups.get(k) || { employee_code: s.employee_code, full_name: s.full_name, designation: s.designation, project_number: p.project_number, project_name: p.project_name, total_hours: 0, total_ot_hours: 0, total_cost: 0, working_days: 0 };
    g.total_hours += num(a.working_hours); g.total_ot_hours += num(a.overtime_hours); g.total_cost = round2(g.total_cost + num(a.calculated_cost)); g.working_days += 1;
    groups.set(k, g);
  }
  const out = [...groups.values()].sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)) || String(a.project_name).localeCompare(String(b.project_name)));
  return ok({ data: out });
}

async function getProfitabilityReport({ db }) {
  const b = await reportBase(db);
  const data = b.projects.filter((p) => ['active', 'completed'].includes(p.status)).map((p) => {
    const revenue = num(p.approved_budget), actual_cost = round2(b.man(p.id) + b.exp(p.id));
    return {
      project_number: p.project_number, project_name: p.project_name, status: p.status, customer_name: b.C.get(p.customer_id)?.company_name || null,
      revenue, total_estimated_cost: b.estBy.get(p.id)?.total_estimated_cost ?? null, actual_cost, completion_percentage: p.completion_percentage,
      actual_profit: round2(revenue - actual_cost), profit_pct: revenue > 0 ? round2((revenue - actual_cost) / revenue * 100) : 0,
    };
  });
  return ok({ data });
}

// ── Project invoices (progress claims) ──────────────────────────────────────
async function getProjectInvoices({ db, params }) {
  const p = await getProject(db, params.id);
  const [invoices, users, customer, company] = await Promise.all([
    db.all('project_invoices', { project_id: p.id }), safeAll(db, 'users'), p.customer_id ? db.get('customers', p.customer_id).catch(() => null) : null, companyRow(db),
  ]);
  const U = byId(users, 'sp_user_id');
  invoices.sort((a, b) => num(a.phase_number) - num(b.phase_number));
  const base = num(p.approved_budget) || num(p.quotation_value);
  const active = invoices.filter((i) => i.status !== 'cancelled');
  const claimed = active.reduce((s, i) => s + num(i.claim_percentage), 0);
  const raised = round2(active.reduce((s, i) => s + num(i.invoice_amount), 0));
  const paid = round2(invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + num(i.invoice_amount), 0));
  return ok({
    invoices: invoices.map((i) => ({ ...i, created_by_name: userName(U, i.created_by) })),
    project: {
      project_name: p.project_name, project_number: p.project_number, approved_budget: p.approved_budget, quotation_value: p.quotation_value, site_location: p.site_location,
      customer_name: customer?.company_name || null, contact_person: customer?.contact_person || null, customer_email: customer?.email || null,
      customer_phone: customer?.phone || null, address_line1: customer?.address_line1 || null, address_line2: customer?.address_line2 || null,
      city: customer?.city || null, country_code: customer?.country_code || null, tax_id: customer?.tax_id || null,
    },
    company,
    summary: {
      base_amount: base, total_claimed_pct: round2(claimed), remaining_pct: round2(Math.max(0, 100 - claimed)),
      total_raised_amount: raised, total_paid_amount: paid, total_pending_amount: round2(raised - paid),
    },
  });
}

async function raiseInvoice(db, user, p, { claim_percentage, invoice_date, due_date, notes, milestone_id = null }) {
  const claiming = num(claim_percentage);
  if (claiming <= 0) fail(400, 'Claim percentage must be greater than 0');
  if (!invoice_date) fail(400, 'Invoice date is required');
  const existing = await db.all('project_invoices', { project_id: p.id });
  const claimed = existing.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + num(i.claim_percentage), 0);
  const remaining = 100 - claimed;
  if (claiming > remaining + 0.001) fail(400, `Cannot claim ${claiming}%. Only ${remaining.toFixed(2)}% remaining.`);
  const phase_number = Math.max(0, ...existing.map((i) => num(i.phase_number))) + 1;
  const base_amount = num(p.approved_budget) || num(p.quotation_value);
  const invoice_amount = round2(base_amount * claiming / 100);
  const cumulative_percentage = round2(claimed + claiming);
  const invoice_number = `INV-${p.project_number}-P${phase_number}`;
  const r = await db.insert('project_invoices', {
    project_id: p.id, invoice_number, phase_number, claim_percentage: claiming, cumulative_percentage, base_amount, invoice_amount,
    invoice_date, due_date: due_date || null, status: 'draft', milestone_id, notes: notes || null, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  await db.audit(user, { action: 'create', module: 'PROJ_INV', recordId: r.id, newValues: { invoice_number, invoice_amount } });
  return { id: r.id, invoice_number, invoice_amount, cumulative_percentage, phase_number };
}

async function createProjectInvoice({ db, params, body, user }) {
  const p = await getProject(db, params.id);
  return created(ok(await raiseInvoice(db, user, p, body), 'Invoice raised successfully'));
}

async function updateInvoiceStatus({ db, params, body }) {
  const { status, payment_date, payment_reference } = body;
  if (!['draft', 'submitted', 'paid', 'cancelled'].includes(status)) fail(400, 'Invalid status');
  const inv = await db.get('project_invoices', num(params.invId));
  if (!inv || inv.project_id !== num(params.id)) fail(404, 'Invoice not found');
  if (inv.status === 'paid' && status !== 'paid') fail(400, 'A paid invoice cannot be changed');
  await db.update('project_invoices', inv.id, {
    status, payment_date: status === 'paid' && payment_date ? payment_date : inv.payment_date || null,
    payment_reference: payment_reference || inv.payment_reference || null, updated_at: nowIso(),
  });
  // A cancelled stage invoice frees its stage to be billed again
  if (status === 'cancelled' && inv.milestone_id) await db.update('project_milestones', inv.milestone_id, { invoice_id: null, updated_at: nowIso() }).catch(() => {});
  return ok(null, `Invoice marked as ${status}`);
}

async function deleteProjectInvoice({ db, params }) {
  const inv = await db.get('project_invoices', num(params.invId));
  if (!inv || inv.project_id !== num(params.id)) fail(404, 'Invoice not found');
  if (inv.status !== 'draft') fail(400, 'Only draft invoices can be deleted');
  await db.remove('project_invoices', inv.id);
  if (inv.milestone_id) await db.update('project_milestones', inv.milestone_id, { invoice_id: null, updated_at: nowIso() }).catch(() => {});
  return ok(null, 'Invoice deleted');
}

// ── Installation stages (new) ───────────────────────────────────────────────
// Standard lift installation stages. weight = share of the physical work
// (sums to 100), billing = share of the contract invoiced when the stage is
// complete (30% advance, 40% on delivery, 20% on testing, 10% on handover).
export const STANDARD_STAGES = [
  ['ORDER', 'Order confirmation & advance payment', 0, 30],
  ['SURVEY', 'Site survey, shaft & pit measurement', 5, 0],
  ['DRAWINGS', 'Layout drawings approved by customer', 5, 0],
  ['DELIVERY', 'Material delivered to site', 15, 40],
  ['RAILS', 'Brackets & guide rails installed', 15, 0],
  ['MACHINE', 'Machine, car & counterweight installed', 20, 0],
  ['DOORS', 'Landing & car doors installed', 15, 0],
  ['WIRING', 'Controller & electrical wiring', 10, 0],
  ['TESTING', 'Testing & commissioning', 10, 20],
  ['INSPECTION', 'Third-party inspection & certificate', 5, 0],
  ['HANDOVER', 'Handover to customer', 0, 10],
];

async function addStandardStages(db, projectId) {
  let i = 0;
  for (const [stage_code, stage_name, weight_pct, billing_pct] of STANDARD_STAGES) {
    await db.insert('project_milestones', { project_id: projectId, seq_no: ++i, stage_code, stage_name, weight_pct, billing_pct, status: 'pending', created_at: nowIso(), updated_at: nowIso() });
  }
}

async function stagesOf(db, projectId) {
  return (await db.all('project_milestones', { project_id: projectId })).sort((a, b) => num(a.seq_no) - num(b.seq_no) || a.id - b.id);
}

// Physical progress = weights of the completed stages
async function syncStageProgress(db, projectId) {
  const stages = await stagesOf(db, projectId);
  const pct = round2(Math.min(100, stages.filter((m) => m.status === 'completed').reduce((s, m) => s + num(m.weight_pct), 0)));
  await db.update('projects', projectId, { completion_percentage: pct, updated_at: nowIso() });
  return pct;
}

async function getMilestones({ db, params }) {
  const p = await getProject(db, params.id);
  const [stages, invoices] = await Promise.all([stagesOf(db, p.id), db.all('project_invoices', { project_id: p.id })]);
  const I = byId(invoices);
  const base = num(p.approved_budget) || num(p.quotation_value);
  const today_ = today();
  const rows = stages.map((m) => ({
    ...m, billing_amount: round2(base * num(m.billing_pct) / 100),
    invoice_number: I.get(m.invoice_id)?.invoice_number || null, invoice_status: I.get(m.invoice_id)?.status || null,
    overdue: m.status !== 'completed' && !!m.planned_date && m.planned_date < today_,
  }));
  const sumOf = (f, rowsIn = rows) => round2(rowsIn.reduce((s, m) => s + num(m[f]), 0));
  const done = rows.filter((m) => m.status === 'completed');
  return ok({
    data: rows,
    summary: {
      base_amount: base, total_weight: sumOf('weight_pct'), total_billing: sumOf('billing_pct'),
      completed_weight: sumOf('weight_pct', done), stages_completed: done.length, stages_total: rows.length,
      ready_to_bill: rows.filter((m) => m.status === 'completed' && num(m.billing_pct) > 0 && !m.invoice_id).length,
      overdue: rows.filter((m) => m.overdue).length, completion_percentage: p.completion_percentage,
    },
  });
}

async function addStandardMilestones({ db, params }) {
  const p = await getProject(db, params.id);
  if ((await stagesOf(db, p.id)).length) fail(400, 'This project already has installation stages');
  await addStandardStages(db, p.id);
  return created(ok({ count: STANDARD_STAGES.length }, 'Standard installation stages added'));
}

function stageValues(b, current = {}) {
  const v = {};
  if (b.stage_name !== undefined) { if (!String(b.stage_name).trim()) fail(400, 'Stage name is required'); v.stage_name = String(b.stage_name).trim(); }
  if (b.stage_code !== undefined) v.stage_code = b.stage_code ? String(b.stage_code).toUpperCase() : null;
  for (const f of ['weight_pct', 'billing_pct']) {
    if (b[f] !== undefined) { const n = num(b[f]); if (n < 0 || n > 100) fail(400, 'Weights and billing must be between 0 and 100%'); v[f] = n; }
  }
  if (b.seq_no !== undefined) v.seq_no = num(b.seq_no);
  for (const f of ['planned_date', 'start_date', 'actual_date']) if (b[f] !== undefined) v[f] = b[f] || null;
  if (b.notes !== undefined) v.notes = b.notes || null;
  if (b.status !== undefined) {
    if (!['pending', 'in_progress', 'completed'].includes(b.status)) fail(400, 'Status must be pending, in_progress or completed');
    v.status = b.status;
  }
  return v;
}

async function checkTotals(db, projectId, changedId, values) {
  const stages = await stagesOf(db, projectId);
  const after = stages.map((m) => (m.id === changedId ? { ...m, ...values } : m));
  if (!changedId) after.push(values);
  if (after.reduce((s, m) => s + num(m.billing_pct), 0) > 100.001) fail(400, 'Billing of all stages cannot exceed 100% of the contract');
  if (after.reduce((s, m) => s + num(m.weight_pct), 0) > 100.001) fail(400, 'Progress weights of all stages cannot exceed 100%');
}

async function addMilestone({ db, params, body }) {
  const p = await getProject(db, params.id);
  if (!body.stage_name) fail(400, 'Stage name is required');
  const v = { weight_pct: 0, billing_pct: 0, status: 'pending', ...stageValues(body) };
  await checkTotals(db, p.id, null, v);
  if (!v.seq_no) v.seq_no = Math.max(0, ...(await stagesOf(db, p.id)).map((m) => num(m.seq_no))) + 1;
  const r = await db.insert('project_milestones', { ...v, project_id: p.id, created_at: nowIso(), updated_at: nowIso() });
  if (v.status === 'completed') await syncStageProgress(db, p.id);
  return created(ok({ id: r.id }, 'Stage added'));
}

async function getStage(db, params) {
  const m = await db.get('project_milestones', num(params.mid));
  if (!m || m.project_id !== num(params.id)) fail(404, 'Stage not found');
  return m;
}

async function updateMilestone({ db, params, body, user }) {
  const m = await getStage(db, params);
  const v = stageValues(body, m);
  if (m.invoice_id && v.billing_pct !== undefined && num(v.billing_pct) !== num(m.billing_pct)) fail(400, 'This stage is already invoiced; its billing % cannot change');
  await checkTotals(db, m.project_id, m.id, v);
  if (v.status === 'in_progress' && !m.start_date && !v.start_date) v.start_date = today();
  if (v.status === 'completed' && m.status !== 'completed') { v.actual_date = v.actual_date || today(); v.completed_by = user.id; }
  if (v.status && v.status !== 'completed') { v.actual_date = null; v.completed_by = null; }
  await db.update('project_milestones', m.id, { ...v, updated_at: nowIso() });
  const completion_percentage = await syncStageProgress(db, m.project_id);
  return ok({ completion_percentage }, 'Stage updated');
}

async function completeMilestone({ db, params, body, user }) {
  const m = await getStage(db, params);
  if (m.status === 'completed') fail(400, 'Stage already completed');
  const actual_date = body.actual_date || today();
  await db.update('project_milestones', m.id, { status: 'completed', start_date: m.start_date || actual_date, actual_date, completed_by: user.id, notes: body.notes ?? m.notes ?? null, updated_at: nowIso() });
  const completion_percentage = await syncStageProgress(db, m.project_id);
  await db.audit(user, { action: 'complete_stage', module: 'PROJ_EXEC', recordId: m.id, newValues: { stage: m.stage_name, completion_percentage } });
  return ok({ completion_percentage, ready_to_bill: num(m.billing_pct) > 0 && !m.invoice_id }, `${m.stage_name} completed`);
}

async function invoiceMilestone({ db, params, body, user }) {
  const m = await getStage(db, params);
  if (m.status !== 'completed') fail(400, 'Complete the stage before invoicing it');
  if (!num(m.billing_pct)) fail(400, 'This stage has no billing %');
  if (m.invoice_id) {
    const inv = await db.get('project_invoices', m.invoice_id);
    if (inv && inv.status !== 'cancelled') fail(400, `Already invoiced as ${inv.invoice_number}`);
  }
  const p = await getProject(db, m.project_id);
  if (!['active', 'completed'].includes(p.status)) fail(400, 'Only an active project can be invoiced');
  const inv = await raiseInvoice(db, user, p, {
    claim_percentage: m.billing_pct, invoice_date: body.invoice_date || today(), due_date: body.due_date, notes: body.notes || `Stage: ${m.stage_name}`, milestone_id: m.id,
  });
  await db.update('project_milestones', m.id, { invoice_id: inv.id, updated_at: nowIso() });
  return created(ok(inv, 'Invoice raised for the stage'));
}

async function deleteMilestone({ db, params }) {
  const m = await getStage(db, params);
  if (m.status === 'completed') fail(400, 'A completed stage cannot be deleted');
  if (m.invoice_id) fail(400, 'An invoiced stage cannot be deleted');
  await db.remove('project_milestones', m.id);
  await syncStageProgress(db, m.project_id);
  return ok(null, 'Stage deleted');
}

export default {
  getProjectCategories, createProjectCategory, getProjects, getProjectById, createProject, updateProject, deleteProject,
  getEstimation, updateEstimationConfig, addManpowerItem, updateManpowerItem, deleteManpowerItem, addLineItem, updateLineItem, deleteLineItem, approveEstimation,
  getQuotations, getProjectQuotations, generateQuotation, getQuotationById, updateQuotationStatus, convertToProject,
  getAllocationDashboard, getAllocations, createAllocation, updateAllocation, deleteAllocation, getAttendanceForAllocation,
  getExpenses, addExpense, updateExpense, deleteExpense, verifyExpense,
  getProgressLogs, saveProgressLog, updateProgressLog, deleteProgressLog,
  getCostControl, getProjectClosure, createOrUpdateClosure, closeProject, getProjectDashboard,
  getCostReport, getManpowerReport, getProfitabilityReport,
  getProjectInvoices, createProjectInvoice, updateInvoiceStatus, deleteProjectInvoice,
  getMilestones, addStandardMilestones, addMilestone, updateMilestone, completeMilestone, invoiceMilestone, deleteMilestone,
};
