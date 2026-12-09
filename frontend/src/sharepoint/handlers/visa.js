// Visa tracking for new hires (SharePoint mode, new in 2.10; the server
// version has no such screen).
//
// One record per person brought on the company's visa, with the steps of the
// HR tracking sheet (visaSteps.js): offers, labour fee, entry permit, workman
// compensation, air ticket, entry, welcome kit, advance, medical, MOHRE
// training, ILOE, Emirates ID, contract submission, safety induction and
// medical insurance. Each step has a status (pending, in progress, done or
// N/A), a date and, where it applies, a cost and a reference number.
//
// Rules
//   • a step marked done needs its date (today if none is given), never in
//     the future; the entry date step needs the arrival date
//   • the same passport cannot have two open records (a cancelled one does
//     not count)
//   • the record completes by itself when every step is done or N/A, and
//     goes back in progress if a step is reopened; on hold and cancelled are
//     set by hand with a reason
//   • an entry permit is valid 60 days: from day 45 without an entry date
//     the record is flagged, after day 60 it shows as expired
//   • the contract salary (basic + allowance) is kept in its own list that
//     only payroll users (ERP HR Managers, site owners) can open
//   • when the Emirates ID is received and the record is linked to an
//     employee who has no Emirates ID number yet, the number is copied there
//   • every change is written to the ERP audit log
import { ok, created, fail, like, num, round2, nowIso, today, daysBetween } from '../core';
import { VISA_STEPS, STEP_BY_KEY, STEP_STATUS, VISA_STATUS, ENTRY_PERMIT_DAYS } from '../visaSteps';

const seesSalary = (user) => user?.roleCode === 'SUPER_ADMIN' || user?.permissions?.HR_PAY?.view === true;
const userName = (user) => user?.fullName || user?.email || user?.username || 'User';
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

function notesOf(r) {
  try { return JSON.parse(r.step_notes || '{}') || {}; } catch { return {}; }
}

export function stepsOf(r) {
  const notes = notesOf(r);
  return VISA_STEPS.map((s) => ({
    key: s.key, label: s.label,
    status: r[`${s.key}_status`] || 'pending', date: r[`${s.key}_date`] || null,
    amount: s.amount ? num(r[`${s.key}_amount`]) : undefined, ref: s.ref ? r[`${s.key}_ref`] || null : undefined,
    note: notes[s.key] || null,
  }));
}

// Progress, the next step and the warnings of one record
export function summarise(r, t = today()) {
  const steps = stepsOf(r);
  const applicable = steps.filter((s) => s.status !== 'na');
  const done = applicable.filter((s) => s.status === 'done').length;
  const next = steps.find((s) => s.status === 'pending' || s.status === 'in_progress');
  const alerts = [];
  const permit = steps.find((s) => s.key === 'entry_permit');
  const entry = steps.find((s) => s.key === 'entry');
  let permitDaysLeft = null;
  if (permit.status === 'done' && permit.date && entry.status !== 'done' && entry.status !== 'na') {
    permitDaysLeft = ENTRY_PERMIT_DAYS - daysBetween(permit.date, t);
    if (permitDaysLeft < 0) alerts.push(`Entry permit expired ${-permitDaysLeft} day(s) ago`);
    else if (permitDaysLeft <= 15) alerts.push(`Entry permit expires in ${permitDaysLeft} day(s)`);
  }
  return {
    steps_done: done, steps_total: applicable.length, progress: applicable.length ? Math.round((done / applicable.length) * 100) : 100,
    next_step: next ? next.label : null, next_step_key: next ? next.key : null,
    cost_total: round2(steps.reduce((sum, s) => sum + (num(s.amount) || 0), 0)),
    permit_days_left: permitDaysLeft, alerts,
  };
}

function autoStatus(r) {
  if (r.status === 'on_hold' || r.status === 'cancelled') return r.status;
  const s = summarise(r);
  return s.steps_done === s.steps_total ? 'completed' : 'in_progress';
}

async function salaryRow(db, trackerId) {
  return (await db.all('visa_tracker_salaries', { tracker_id: trackerId }).catch(() => []))[0] || null;
}

async function withSalary(db, user, rows) {
  if (!seesSalary(user)) return rows.map((r) => ({ ...r, basic_contract: null, allowance_contract: null }));
  const all = await db.all('visa_tracker_salaries').catch(() => []);
  const by = new Map(all.map((x) => [x.tracker_id, x]));
  return rows.map((r) => ({ ...r, basic_contract: by.get(r.id)?.basic_contract ?? null, allowance_contract: by.get(r.id)?.allowance_contract ?? null }));
}

async function saveSalary(db, user, trackerId, body) {
  if (!seesSalary(user) || (body.basic_contract === undefined && body.allowance_contract === undefined)) return;
  const basic = round2(num(body.basic_contract)), allowance = round2(num(body.allowance_contract));
  if (basic < 0 || allowance < 0) fail(400, 'The contract salary cannot be negative.');
  const cur = await salaryRow(db, trackerId);
  const row = { tracker_id: trackerId, basic_contract: basic, allowance_contract: allowance, updated_by: user.id, updated_at: nowIso() };
  if (cur) await db.update('visa_tracker_salaries', cur.id, row); else await db.insert('visa_tracker_salaries', row);
}

async function checkPassport(db, passport, selfId) {
  const p = norm(passport);
  const same = (await db.all('visa_trackers')).find((r) => r.id !== selfId && r.status !== 'cancelled' && norm(r.passport_no) === p);
  if (same) fail(409, `Passport ${passport} already has visa record ${same.file_no} (${same.full_name}, ${same.status.replace('_', ' ')}).`);
}

// Header fields of the form
function readHeader(body, current = {}) {
  const v = { ...current, ...body };
  const f = {
    record_date: isDate(v.record_date) ? v.record_date : today(),
    full_name: String(v.full_name || '').trim(), passport_no: String(v.passport_no || '').trim().toUpperCase(),
    nationality: String(v.nationality || '').trim() || null, job_title: String(v.job_title || '').trim() || null,
    visa_type: v.visa_type === 'transfer' ? 'transfer' : 'new', employee_id: num(v.employee_id) || null,
    remarks: v.remarks || null,
  };
  if (!f.full_name) fail(400, 'The name is required.');
  if (!f.passport_no) fail(400, 'The passport number is required.');
  if (f.record_date > today()) fail(400, 'The date cannot be in the future.');
  return f;
}

// One step from the form
function readStep(key, body, row) {
  const s = STEP_BY_KEY.get(key);
  if (!s) fail(400, `Unknown step ${key}.`);
  const status = body.status || row[`${key}_status`] || 'pending';
  if (!STEP_STATUS.includes(status)) fail(400, 'Choose pending, in progress, done or N/A.');
  let date = body.date !== undefined ? (body.date || null) : row[`${key}_date`] || null;
  if (date && !isDate(date)) fail(400, 'The date must be a date.');
  if (status === 'done' && !date) {
    if (key === 'entry') fail(400, 'Give the date the person entered the UAE.');
    date = today();
  }
  if (status === 'done' && date > today()) fail(400, `${s.label}: a step cannot be done on a future date.`);
  if (status === 'pending' || status === 'na') date = status === 'na' ? null : date;
  const out = { [`${key}_status`]: status, [`${key}_date`]: date };
  if (s.amount) {
    const a = body.amount !== undefined ? round2(num(body.amount)) : num(row[`${key}_amount`]);
    if (a < 0) fail(400, `${s.label}: the amount cannot be negative.`);
    out[`${key}_amount`] = status === 'na' ? 0 : a;
  }
  if (s.ref) out[`${key}_ref`] = body.ref !== undefined ? String(body.ref || '').trim() || null : row[`${key}_ref`] || null;
  return out;
}

function withNote(row, key, note) {
  if (note === undefined) return {};
  const notes = notesOf(row);
  if (note) notes[key] = String(note).trim(); else delete notes[key];
  return { step_notes: JSON.stringify(notes) };
}

async function finish(db, user, before, patch, auditNote) {
  const merged = { ...before, ...patch };
  const status = autoStatus(merged);
  const extra = { status, updated_by: user.id, updated_by_name: userName(user), updated_at: nowIso() };
  if (status === 'completed' && before.status !== 'completed') extra.completed_at = nowIso();
  if (status !== 'completed') extra.completed_at = null;
  await db.update('visa_trackers', before.id, { ...patch, ...extra });
  const after = { ...merged, ...extra };
  // The Emirates ID number goes to the employee record when it has none
  if (after.employee_id && after.eid_status_status === 'done' && after.eid_status_ref) {
    const emp = await db.get('employees', after.employee_id).catch(() => null);
    if (emp && !emp.emirates_id) await db.update('employees', emp.id, { emirates_id: after.eid_status_ref });
  }
  await db.audit(user, { action: 'UPDATE', module: 'HR_VISA', recordId: before.id, oldValues: { status: before.status }, newValues: { ...patch, status, note: auditNote } });
  return after;
}

// ── Lookups ─────────────────────────────────────────────────────────────────
async function getLookups({ db, user }) {
  const emps = (await db.all('employees').catch(() => [])).filter((e) => num(e.is_active) !== 0);
  const pay = seesSalary(user);
  return ok({
    steps: VISA_STEPS, statuses: VISA_STATUS, permit_days: ENTRY_PERMIT_DAYS, sees_salary: pay,
    employees: emps.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name))).map((e) => ({
      id: e.id, employee_code: e.employee_code, full_name: e.full_name, passport_no: e.passport_no, nationality: e.nationality,
      designation: e.designation,
      ...(pay ? { basic_salary: num(e.basic_salary), allowances: round2(num(e.housing_allowance) + num(e.transport_allowance) + num(e.other_allowance)) } : {}),
    })),
  });
}

// ── List ────────────────────────────────────────────────────────────────────
async function getList({ db, user, query = {} }) {
  const { year, status, search, step } = query;
  const t = today();
  let rows = await db.all('visa_trackers');
  const years = [...new Set(rows.map((r) => num(r.visa_year)).filter(Boolean))].sort((a, b) => b - a);
  if (year) rows = rows.filter((r) => num(r.visa_year) === num(year));
  const scoped = rows;
  if (status === 'open') rows = rows.filter((r) => r.status === 'in_progress' || r.status === 'on_hold');
  else if (status) rows = rows.filter((r) => r.status === status);
  if (step) rows = rows.filter((r) => STEP_BY_KEY.has(step) && ['pending', 'in_progress'].includes(r[`${step}_status`] || 'pending') && r.status !== 'cancelled');
  if (search) rows = rows.filter((r) => [r.file_no, r.full_name, r.passport_no, r.nationality, r.job_title, r.eid_status_ref].some((v) => like(v, search)));
  rows.sort((a, b) => num(b.visa_year) - num(a.visa_year) || num(a.sl_no) - num(b.sl_no));
  const data = (await withSalary(db, user, rows)).map((r) => ({ ...r, ...summarise(r, t), steps: stepsOf(r) }));
  const all = scoped.map((r) => ({ ...r, ...summarise(r, t) }));
  const summary = {
    total: all.length,
    in_progress: all.filter((r) => r.status === 'in_progress').length,
    on_hold: all.filter((r) => r.status === 'on_hold').length,
    completed: all.filter((r) => r.status === 'completed').length,
    cancelled: all.filter((r) => r.status === 'cancelled').length,
    alerts: all.filter((r) => r.status !== 'cancelled' && r.alerts.length).length,
    awaiting_entry: all.filter((r) => r.status !== 'cancelled' && r.entry_permit_status === 'done' && !['done', 'na'].includes(r.entry_status)).length,
    eid_pending: all.filter((r) => r.status !== 'cancelled' && r.entry_status === 'done' && r.eid_status_status !== 'done').length,
    cost_total: round2(all.filter((r) => r.status !== 'cancelled').reduce((s, r) => s + r.cost_total, 0)),
    // How many open records are waiting on each step
    pending_by_step: VISA_STEPS.map((s) => ({
      key: s.key, label: s.label,
      count: all.filter((r) => (r.status === 'in_progress' || r.status === 'on_hold') && ['pending', 'in_progress'].includes(r[`${s.key}_status`] || 'pending')).length,
    })),
  };
  return ok({ data, summary, years: years.length ? years : [Number(t.slice(0, 4))], sees_salary: seesSalary(user) });
}

async function getOne({ db, user, params }) {
  const r = await db.get('visa_trackers', num(params.id));
  if (!r) fail(404, 'Visa record not found');
  const [row] = await withSalary(db, user, [r]);
  const emp = r.employee_id ? await db.get('employees', r.employee_id).catch(() => null) : null;
  return ok({ ...row, ...summarise(r), steps: stepsOf(r), employee: emp ? { id: emp.id, employee_code: emp.employee_code, full_name: emp.full_name } : null });
}

// ── Create / update / delete ───────────────────────────────────────────────
async function create({ db, user, body = {} }) {
  const f = readHeader(body);
  await checkPassport(db, f.passport_no, null);
  const year = Number(f.record_date.slice(0, 4));
  const sameYear = await db.all('visa_trackers', { visa_year: year });
  const sl = sameYear.reduce((m, r) => Math.max(m, num(r.sl_no)), 0) + 1;
  const row = { ...f, visa_year: year, sl_no: sl, status: 'in_progress', created_by: user.id, created_by_name: userName(user), created_at: nowIso() };
  for (const s of VISA_STEPS) row[`${s.key}_status`] = 'pending';
  // A new visa (not a transfer) has no cancellation from a previous employer
  if (f.visa_type === 'new') row.cancel_doc_status = 'na';
  for (const [key, st] of Object.entries(body.steps || {})) Object.assign(row, readStep(key, st, row), withNote(row, key, st.note));
  row.status = autoStatus(row);
  row.file_no = await db.docNumber('VISA');
  const saved = await db.insert('visa_trackers', row);
  await saveSalary(db, user, saved.id, body);
  await db.audit(user, { action: 'CREATE', module: 'HR_VISA', recordId: saved.id, newValues: { file_no: row.file_no, full_name: f.full_name, passport_no: f.passport_no } });
  return created(ok({ id: saved.id, file_no: row.file_no, sl_no: sl, visa_year: year }, `${row.file_no} added: ${f.full_name} (SL ${sl} of ${year})`));
}

async function update({ db, user, params, body = {} }) {
  const r = await db.get('visa_trackers', num(params.id));
  if (!r) fail(404, 'Visa record not found');
  const f = readHeader(body, r);
  if (norm(f.passport_no) !== norm(r.passport_no)) await checkPassport(db, f.passport_no, r.id);
  if (f.record_date.slice(0, 4) !== String(r.visa_year)) fail(400, `The date must stay in ${r.visa_year}: the SL number belongs to that year.`);
  const patch = { ...f };
  if (body.status !== undefined && body.status !== r.status) {
    if (!VISA_STATUS.includes(body.status)) fail(400, 'Unknown status.');
    if (body.status === 'completed') fail(400, 'A record completes by itself when every step is done or N/A.');
    if (['on_hold', 'cancelled'].includes(body.status) && !String(body.status_reason || '').trim()) fail(400, `Give the reason for ${body.status === 'on_hold' ? 'putting it on hold' : 'cancelling'}.`);
    patch.status = body.status;
    patch.status_reason = ['on_hold', 'cancelled'].includes(body.status) ? String(body.status_reason).trim() : null;
    if (body.status === 'in_progress' && r.status === 'cancelled') await checkPassport(db, f.passport_no, r.id);
  }
  for (const [key, st] of Object.entries(body.steps || {})) Object.assign(patch, readStep(key, st, { ...r, ...patch }), withNote({ ...r, ...patch }, key, st.note));
  await saveSalary(db, user, r.id, body);
  const after = await finish(db, user, r, patch, 'record edited');
  return ok({ id: r.id, status: after.status }, `${r.file_no} saved`);
}

async function updateStep({ db, user, params, body = {} }) {
  const r = await db.get('visa_trackers', num(params.id));
  if (!r) fail(404, 'Visa record not found');
  if (r.status === 'cancelled') fail(400, `${r.file_no} is cancelled: reopen it first.`);
  const key = params.key;
  const patch = { ...readStep(key, body, r), ...withNote(r, key, body.note) };
  const after = await finish(db, user, r, patch, `${STEP_BY_KEY.get(key).label}: ${patch[`${key}_status`]}`);
  const s = STEP_BY_KEY.get(key);
  const st = patch[`${key}_status`];
  const word = st === 'done' ? s.done.toLowerCase() : st === 'na' ? 'not applicable' : st.replace('_', ' ');
  return ok({ id: r.id, status: after.status, ...summarise(after) },
    `${r.full_name}: ${s.label} ${word}${after.status === 'completed' && r.status !== 'completed' ? ' (visa process completed)' : ''}`);
}

async function remove({ db, user, params }) {
  const r = await db.get('visa_trackers', num(params.id));
  if (!r) fail(404, 'Visa record not found');
  await db.removeWhere('visa_tracker_salaries', { tracker_id: r.id }).catch(() => {});
  await db.remove('visa_trackers', r.id);
  await db.audit(user, { action: 'DELETE', module: 'HR_VISA', recordId: r.id, oldValues: { file_no: r.file_no, full_name: r.full_name, passport_no: r.passport_no } });
  return ok(null, `${r.file_no} deleted`);
}

export default { getLookups, getList, getOne, create, update, updateStep, remove };
