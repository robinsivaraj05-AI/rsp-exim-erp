// Port of backend/src/controllers/employeeProfileController.js
import * as XLSX from 'xlsx';
import { ok, created, fail, num, round2, byId, nowIso, today, daysBetween, sortRows } from '../core';

const toDate = (v) => (v ? String(v).slice(0, 10) : null);
const empId = (params) => Number(params.id);

// A file sent back to the browser (axios responseType: 'blob')
export const fileResponse = (blob, fileName) => ({ __blob: blob, __fileName: fileName });

const getFile = (body, field) => (body instanceof FormData ? body.get(field) : body?.[field]);

// Child rows that belong to an employee: check ownership like "WHERE id=? AND employee_id=?"
async function ownRow(db, table, id, employeeId) {
  const row = await db.get(table, id);
  return row && row.employee_id === employeeId ? row : null;
}
async function deleteOwn(db, table, id, employeeId) {
  if (await ownRow(db, table, id, employeeId)) await db.remove(table, id);
}

// Insert or update a child row, like the "if (id) UPDATE else INSERT" pattern
async function saveChild(db, table, params, body, values, msgs) {
  const eid = empId(params);
  if (body.id) {
    if (await ownRow(db, table, body.id, eid)) await db.update(table, body.id, values);
    return ok(null, msgs[0]);
  }
  const rec = await db.insert(table, { employee_id: eid, ...values, created_at: nowIso() });
  return created(ok({ id: rec.id }, msgs[1]));
}

// ── Template download / import ──────────────────────────────────────────────
async function downloadTemplate({ db, params }) {
  const emp = await db.get('employees', params.id);
  if (!emp) fail(404, 'Employee not found');
  const contacts = sortRows(await db.all('employee_emergency_contacts', { employee_id: emp.id }), 'is_primary', true);
  const ec = contacts[0];
  const fd = await db.one('employee_family_details', { employee_id: emp.id });
  const d = (v) => (v ? String(v).slice(0, 10) : '');
  const s = (v) => v || '';
  const rows = [
    ['FIELD_KEY', 'FIELD LABEL', 'YOUR INPUT  (Fill in this column)', 'INSTRUCTIONS / ALLOWED VALUES'],
    ['', '', '', ''],
    ['', '=== SECTION 1 : PERSONAL INFORMATION ===', '', ''],
    ['full_name', 'Full Name *', s(emp.full_name), 'Required'],
    ['arabic_name', 'Arabic Name', s(emp.arabic_name), ''],
    ['email', 'Work Email', s(emp.email), 'Company email address'],
    ['personal_email', 'Personal Email', s(emp.personal_email), 'Personal / home email'],
    ['phone', 'Phone Number', s(emp.phone), 'e.g. +971501234567'],
    ['mobile', 'Mobile Number', s(emp.mobile), ''],
    ['date_of_birth', 'Date of Birth', d(emp.date_of_birth), 'Format: YYYY-MM-DD'],
    ['gender', 'Gender', s(emp.gender), 'male / female / other'],
    ['nationality', 'Nationality (3-letter code)', s(emp.nationality), 'e.g. IND  PHL  GBR  PAK  EGY'],
    ['marital_status', 'Marital Status', s(emp.marital_status), 'single / married / divorced / widowed'],
    ['city', 'City', s(emp.city), ''],
    ['', '', '', ''],
    ['', '=== SECTION 2 : EMPLOYMENT DETAILS ===', '', ''],
    ['designation', 'Designation / Job Title', s(emp.designation), ''],
    ['employment_type', 'Employment Type', s(emp.employment_type), 'full_time / part_time / contract / intern'],
    ['hire_date', 'Hire Date', d(emp.hire_date), 'Format: YYYY-MM-DD'],
    ['confirmation_date', 'Confirmation / Probation End', d(emp.confirmation_date), 'Format: YYYY-MM-DD'],
    ['', '', '', ''],
    ['', '=== SECTION 3 : TRAVEL & IDENTITY DOCUMENTS ===', '', ''],
    ['emirates_id', 'Emirates ID Number', s(emp.emirates_id), '784-XXXX-XXXXXXX-X'],
    ['emirates_id_expiry', 'Emirates ID Expiry Date', d(emp.emirates_id_expiry), 'Format: YYYY-MM-DD'],
    ['passport_no', 'Passport Number', s(emp.passport_no), ''],
    ['passport_issue_date', 'Passport Issue Date', d(emp.passport_issue_date), 'Format: YYYY-MM-DD'],
    ['passport_expiry', 'Passport Expiry Date', d(emp.passport_expiry), 'Format: YYYY-MM-DD'],
    ['passport_issuing_country', 'Passport Issuing Country', s(emp.passport_issuing_country), 'e.g. India  Philippines  UAE'],
    ['visa_no', 'Visa Number', s(emp.visa_no), ''],
    ['visa_expiry', 'Visa Expiry Date', d(emp.visa_expiry), 'Format: YYYY-MM-DD'],
    ['', '', '', ''],
    ['', '=== SECTION 4 : BANKING DETAILS ===', '', ''],
    ['bank_name', 'Bank Name', s(emp.bank_name), ''],
    ['bank_account', 'Bank Account Number', s(emp.bank_account), ''],
    ['iban', 'IBAN', s(emp.iban), '34-character international bank account number'],
    ['', '', '', ''],
    ['', '=== SECTION 5 : ADDRESS ===', '', ''],
    ['address', 'Current / Residential Address', s(emp.address), ''],
    ['permanent_address', 'Permanent / Home Country Address', s(emp.permanent_address), ''],
    ['', '', '', ''],
    ['', '=== SECTION 6 : EMERGENCY CONTACT ===', '', ''],
    ['ec_contact_name', 'Emergency Contact Name *', s(ec?.contact_name), 'Required'],
    ['ec_relationship', 'Relationship', s(ec?.relationship), 'e.g. Wife  Father  Brother  Friend'],
    ['ec_mobile', 'Mobile Number *', s(ec?.mobile), 'Required'],
    ['ec_alt_mobile', 'Alternative Mobile', s(ec?.alt_mobile), ''],
    ['ec_email', 'Emergency Contact Email', s(ec?.email), ''],
    ['ec_address', 'Emergency Contact Address', s(ec?.address), ''],
    ['', '', '', ''],
    ['', '=== SECTION 7 : FAMILY DETAILS ===', '', ''],
    ['spouse_name', 'Spouse Name', s(fd?.spouse_name), ''],
    ['num_children', 'Number of Children', fd?.num_children ?? '', ''],
    ['children_details', 'Children Details', s(fd?.children_details), 'Names, ages, etc.'],
    ['dependent_info', 'Dependent Information', s(fd?.dependent_info), 'Any other dependents besides spouse and children'],
    ['', '', '', ''],
    ['', '=== NOTES ===', '', ''],
    ['', 'This template is generated by RSP EXIM ERP', '', ''],
    ['', 'Employee Code:', s(emp.employee_code), ''],
    ['', 'DO NOT change the FIELD_KEY column (column A).', '', ''],
    ['', 'Dates must be in YYYY-MM-DD format (e.g. 2026-03-15).', '', ''],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 28 }, { wch: 38 }, { wch: 42 }, { wch: 50 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Employee Profile');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return fileResponse(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `EMP_Profile_${emp.employee_code || emp.id}.xlsx`);
}

async function importTemplate({ db, params, body }) {
  const file = getFile(body, 'template');
  if (!file) fail(400, 'No Excel file uploaded');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  const data = {};
  for (const row of raw) {
    const key = String(row[0] || '').trim();
    if (!key || key.startsWith('=')) continue;
    let val = row[2];
    if (val instanceof Date) val = val.toISOString().slice(0, 10);
    data[key] = val !== undefined && val !== null ? String(val).trim() : '';
  }
  const toD = (v) => (v && /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v).slice(0, 10) : null);
  const toS = (v) => v || null;
  const toN = (v) => (v !== '' && v != null && !Number.isNaN(Number(v)) ? Number(v) : null);
  const DATES = ['date_of_birth', 'hire_date', 'confirmation_date', 'emirates_id_expiry', 'passport_issue_date', 'passport_expiry', 'visa_expiry'];
  const FIELDS = ['full_name', 'arabic_name', 'email', 'personal_email', 'phone', 'mobile', 'date_of_birth', 'gender', 'nationality', 'marital_status', 'city', 'designation', 'employment_type', 'hire_date', 'confirmation_date', 'emirates_id', 'emirates_id_expiry', 'passport_no', 'passport_issue_date', 'passport_expiry', 'passport_issuing_country', 'visa_no', 'visa_expiry', 'bank_name', 'bank_account', 'iban', 'address', 'permanent_address'];
  const patch = {};
  for (const f of FIELDS) {
    if (data[f] === undefined || data[f] === '') continue;
    const v = DATES.includes(f) ? toD(data[f]) : toS(data[f]);
    if (v !== null) patch[f] = v;
  }
  const id = empId(params);
  if (Object.keys(patch).length) await db.update('employees', id, { ...patch, updated_at: nowIso() });

  if (toS(data.ec_contact_name)) {
    const ec = { contact_name: data.ec_contact_name, relationship: toS(data.ec_relationship), mobile: toS(data.ec_mobile), alt_mobile: toS(data.ec_alt_mobile), email: toS(data.ec_email), address: toS(data.ec_address) };
    const existing = sortRows(await db.all('employee_emergency_contacts', { employee_id: id }), 'is_primary', true)[0];
    if (existing) await db.update('employee_emergency_contacts', existing.id, ec);
    else await db.insert('employee_emergency_contacts', { employee_id: id, ...ec, is_primary: 1, created_at: nowIso() });
  }
  if (toS(data.spouse_name) || toN(data.num_children) !== null) {
    const fam = { spouse_name: toS(data.spouse_name), num_children: toN(data.num_children) || 0, children_details: toS(data.children_details), dependent_info: toS(data.dependent_info), updated_at: nowIso() };
    await db.upsert('employee_family_details', { employee_id: id }, fam);
  }
  return ok(null, 'Profile updated successfully from template');
}

// ── Full profile ────────────────────────────────────────────────────────────
function costSummaryOf(emp, expenses, salaryComponents, compensation) {
  const byCat = {}, byCatPaid = {};
  for (const e of expenses) {
    const amt = num(e.amount_base || e.amount);
    byCat[e.expense_category] = (byCat[e.expense_category] || 0) + amt;
    if (e.status === 'paid') byCatPaid[e.expense_category] = (byCatPaid[e.expense_category] || 0) + amt;
  }
  const totalInitial = Object.values(byCat).reduce((s, v) => s + v, 0);
  const totalPaid = Object.values(byCatPaid).reduce((s, v) => s + v, 0);
  const grossMonthly = salaryComponents.length
    ? salaryComponents.filter((c) => c.is_active && c.component_type !== 'deduction').reduce((s, c) => s + num(c.monthly_amount), 0)
    : num(emp.basic_salary) + num(emp.housing_allowance) + num(emp.transport_allowance) + num(emp.other_allowance);
  const cb = compensation || {};
  const annualBenefits = num(cb.annual_bonus) + num(cb.performance_incentive) + num(cb.air_ticket_allowance) + num(cb.other_annual_benefits);
  const monthlyEmployerCost = grossMonthly + num(cb.employer_pf_contribution);
  const annualCost = monthlyEmployerCost * 12 + annualBenefits + num(cb.gratuity_provision);
  return {
    by_category: byCat, by_category_paid: byCatPaid,
    total_initial_cost: round2(totalInitial), total_paid_cost: round2(totalPaid),
    gross_monthly_salary: round2(grossMonthly), annual_benefits: round2(annualBenefits),
    monthly_employer_cost: round2(monthlyEmployerCost), annual_cost: round2(annualCost),
    first_year_total: round2(totalInitial + annualCost),
    total_expense_count: expenses.length,
    pending_expense_count: expenses.filter((e) => ['draft', 'submitted', 'approved'].includes(e.status)).length,
  };
}

// Payroll-only lists (salary, compensation, expenses) are locked to HR
// Managers in SharePoint. For other HR users they come back empty.
async function safeAll(db, table, where, opts) {
  try { return await db.all(table, where, opts); } catch (e) { if (e.status === 403 || e.status === 404) return []; throw e; }
}

async function getFullProfile({ db, params }) {
  const id = empId(params);
  const emp = await db.get('employees', id);
  if (!emp) fail(404, 'Employee not found');
  const [depts, users, contacts, familyRows, documents, experience, education, skills, salaryComponents, salaryHistory, compRows, expenses] = await Promise.all([
    db.departments(), db.userNames(),
    db.all('employee_emergency_contacts', { employee_id: id }),
    db.all('employee_family_details', { employee_id: id }),
    db.all('employee_documents', { employee_id: id }, { orderBy: 'expiry_date' }),
    db.all('employee_previous_experience', { employee_id: id }, { orderBy: 'end_date', desc: true }),
    db.all('employee_education', { employee_id: id }, { orderBy: 'passing_year', desc: true }),
    db.all('employee_skills', { employee_id: id }, { orderBy: 'skill_name' }),
    safeAll(db, 'employee_salary_components', { employee_id: id }, { orderBy: 'sort_order' }),
    safeAll(db, 'employee_salary_history', { employee_id: id }, { orderBy: 'created_at', desc: true }),
    safeAll(db, 'employee_compensation_benefits', { employee_id: id }),
    safeAll(db, 'employee_expense_transactions', { employee_id: id }, { orderBy: 'expense_date', desc: true }),
  ]);
  const manager = emp.reporting_manager_id ? await db.get('employees', emp.reporting_manager_id) : null;
  const employee = { ...emp, dept_name: depts.get(emp.department_id)?.dept_name ?? null, manager_name: manager?.full_name ?? null, manager_code: manager?.employee_code ?? null };
  contacts.sort((a, b) => (b.is_primary - a.is_primary) || (a.id - b.id));

  const now = today();
  const alerts = documents.filter((d) => {
    if (!d.expiry_date) return false;
    const left = daysBetween(now, d.expiry_date);
    d.days_to_expiry = left;
    d.alert_level = left < 0 ? 'expired' : left <= 30 ? 'critical' : left <= 60 ? 'warning' : left <= 90 ? 'notice' : 'ok';
    return left <= 90;
  });
  const compensation = compRows[0] || null;
  return ok({
    employee,
    emergency_contacts: contacts,
    family: familyRows[0] || null,
    documents,
    document_alerts: alerts,
    experience, education, skills,
    salary_components: salaryComponents,
    salary_history: salaryHistory.map((h) => ({ ...h, approved_by_name: users.get(h.approved_by) ?? null })),
    compensation,
    expenses: expenses.map((e) => ({ ...e, created_by_name: users.get(e.created_by) ?? null, approved_by_name: users.get(e.approved_by) ?? null })),
    cost_summary: costSummaryOf(emp, expenses, salaryComponents, compensation),
  });
}

// ── Contacts, family, documents, experience, education, skills ──────────────
async function getEmergencyContacts({ db, params }) {
  const rows = await db.all('employee_emergency_contacts', { employee_id: empId(params) });
  return ok(rows.sort((a, b) => (b.is_primary - a.is_primary) || (a.id - b.id)));
}

async function saveEmergencyContact({ db, params, body }) {
  const { contact_name, relationship, mobile, alt_mobile, email, address, is_primary } = body;
  if (!contact_name) fail(400, 'Contact name is required');
  if (is_primary) {
    const others = await db.all('employee_emergency_contacts', { employee_id: empId(params), is_primary: 1 });
    for (const o of others) await db.update('employee_emergency_contacts', o.id, { is_primary: 0 });
  }
  return saveChild(db, 'employee_emergency_contacts', params, body,
    { contact_name, relationship: relationship || null, mobile: mobile || null, alt_mobile: alt_mobile || null, email: email || null, address: address || null, is_primary: is_primary ? 1 : 0 },
    ['Contact updated', 'Contact added']);
}

async function deleteEmergencyContact({ db, params }) {
  await deleteOwn(db, 'employee_emergency_contacts', params.cid, empId(params));
  return ok(null, 'Contact removed');
}

async function saveFamilyDetails({ db, params, body }) {
  const { spouse_name, num_children, children_details, dependent_info } = body;
  await db.upsert('employee_family_details', { employee_id: empId(params) }, { spouse_name: spouse_name || null, num_children: num_children || 0, children_details: children_details || null, dependent_info: dependent_info || null, updated_at: nowIso() });
  return ok(null, 'Family details saved');
}

async function saveDocument({ db, params, body, user }) {
  const { doc_type, doc_name, file_url, expiry_date, issue_date, notes } = body;
  if (!doc_type) fail(400, 'Document type is required');
  const values = { doc_type, doc_name: doc_name || null, file_url: file_url || null, expiry_date: toDate(expiry_date), issue_date: toDate(issue_date), notes: notes || null };
  if (body.id) {
    if (await ownRow(db, 'employee_documents', body.id, empId(params))) await db.update('employee_documents', body.id, values);
    return ok(null, 'Document updated');
  }
  const rec = await db.insert('employee_documents', { employee_id: empId(params), ...values, uploaded_by: user.id, uploaded_at: nowIso() });
  return created(ok({ id: rec.id }, 'Document saved'));
}

async function deleteDocument({ db, params }) {
  const doc = await ownRow(db, 'employee_documents', params.did, empId(params));
  if (doc?.file_name) await db.store.deleteFile(doc.file_name).catch(() => {});
  if (doc) await db.remove('employee_documents', doc.id);
  return ok(null, 'Document removed');
}

const ALLOWED_EXT = ['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.zip'];

async function uploadDocument({ db, params, body }) {
  const file = getFile(body, 'document');
  const ext = file?.name ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
  if (!file || !ALLOWED_EXT.includes(ext)) fail(400, 'No file uploaded');
  if (file.size > 15 * 1024 * 1024) fail(400, 'File is larger than 15 MB');
  const doc = await ownRow(db, 'employee_documents', params.did, empId(params));
  if (!doc) fail(404, 'Document not found');
  if (doc.file_name) await db.store.deleteFile(doc.file_name).catch(() => {});
  // file_name keeps the file's address in the "ERP Files" library
  const { url } = await db.store.uploadFile(`employee-docs/${empId(params)}`, file.name, file, file.type);
  await db.update('employee_documents', doc.id, { file_name: url, file_size: file.size, file_mime: file.type || 'application/octet-stream' });
  return ok({ file_name: url, file_size: file.size, file_mime: file.type }, 'File uploaded');
}

async function downloadDocument({ db, params }) {
  const doc = await ownRow(db, 'employee_documents', params.did, empId(params));
  if (!doc?.file_name) fail(404, 'No file attached to this document');
  const blob = await db.store.readFile(doc.file_name);
  return fileResponse(blob, decodeURIComponent(doc.file_name.split('/').pop()));
}

async function saveExperience({ db, params, body }) {
  const b = body;
  if (!b.company_name) fail(400, 'Company name is required');
  return saveChild(db, 'employee_previous_experience', params, b, {
    company_name: b.company_name, country: b.country || null, location: b.location || null, industry: b.industry || null,
    designation: b.designation || null, department: b.department || null, start_date: toDate(b.start_date), end_date: toDate(b.end_date),
    last_salary: b.last_salary || 0, currency_code: b.currency_code || 'AED', job_responsibilities: b.job_responsibilities || null,
    reason_for_leaving: b.reason_for_leaving || null, supervisor_name: b.supervisor_name || null, supervisor_contact: b.supervisor_contact || null,
  }, ['Experience updated', 'Experience added']);
}

async function deleteExperience({ db, params }) {
  await deleteOwn(db, 'employee_previous_experience', params.xid, empId(params));
  return ok(null, 'Experience record removed');
}

async function saveEducation({ db, params, body: b }) {
  return saveChild(db, 'employee_education', params, b, {
    qualification: b.qualification || null, specialization: b.specialization || null, institution: b.institution || null,
    university: b.university || null, country: b.country || null, passing_year: b.passing_year || null, grade_percentage: b.grade_percentage || null,
  }, ['Education updated', 'Education added']);
}

async function deleteEducation({ db, params }) {
  await deleteOwn(db, 'employee_education', params.eid, empId(params));
  return ok(null, 'Education record removed');
}

async function saveSkill({ db, params, body: b }) {
  if (!b.skill_name) fail(400, 'Skill name is required');
  return saveChild(db, 'employee_skills', params, b, { skill_name: b.skill_name, proficiency: b.proficiency || 'intermediate' }, ['Skill updated', 'Skill added']);
}

async function deleteSkill({ db, params }) {
  await deleteOwn(db, 'employee_skills', params.sid, empId(params));
  return ok(null, 'Skill removed');
}

// ── Salary ──────────────────────────────────────────────────────────────────
async function getSalaryComponents({ db, params }) {
  const id = empId(params);
  const rows = await db.all('employee_salary_components', { employee_id: id }, { orderBy: 'sort_order' });
  if (rows.length) return ok(rows);
  const emp = await db.get('employees', id);
  if (!emp) return ok(rows);
  const defaults = [
    ['Basic Salary', 'basic', num(emp.basic_salary)],
    ['Housing Allowance', 'allowance', num(emp.housing_allowance)],
    ['Transport Allowance', 'allowance', num(emp.transport_allowance)],
    ['Food Allowance', 'allowance', 0],
    ['General Allowance', 'allowance', num(emp.other_allowance)],
  ];
  const inserted = [];
  for (let i = 0; i < defaults.length; i++) {
    const [component_name, component_type, monthly_amount] = defaults[i];
    inserted.push(await db.insert('employee_salary_components', { employee_id: id, component_name, component_type, monthly_amount, is_active: 1, sort_order: i + 1, created_at: nowIso() }));
  }
  return ok(inserted);
}

async function saveSalaryComponent({ db, params, body }) {
  const { id, component_name, component_type, monthly_amount, is_active } = body;
  if (!component_name) fail(400, 'Component name required');
  const eid = empId(params);
  if (id) {
    if (await ownRow(db, 'employee_salary_components', id, eid)) {
      await db.update('employee_salary_components', id, { component_name, component_type: component_type || 'allowance', monthly_amount: parseFloat(monthly_amount) || 0, is_active: is_active !== undefined ? is_active : 1, updated_at: nowIso() });
    }
    return ok(null, 'Component updated');
  }
  const rows = await db.all('employee_salary_components', { employee_id: eid });
  const maxSort = rows.reduce((m, r) => Math.max(m, num(r.sort_order)), 0);
  const rec = await db.insert('employee_salary_components', { employee_id: eid, component_name, component_type: component_type || 'allowance', monthly_amount: parseFloat(monthly_amount) || 0, sort_order: maxSort + 1, created_at: nowIso() });
  return created(ok({ id: rec.id }, 'Component added'));
}

async function deleteSalaryComponent({ db, params }) {
  await deleteOwn(db, 'employee_salary_components', params.cid, empId(params));
  return ok(null, 'Component removed');
}

async function recordSalaryRevision({ db, params, body, user }) {
  const { revised_basic, revised_gross, reason, effective_date } = body;
  if (!revised_basic) fail(400, 'Revised basic salary is required');
  const emp = await db.get('employees', params.id);
  if (!emp) fail(404, 'Employee not found');
  const prevGross = num(emp.basic_salary) + num(emp.housing_allowance) + num(emp.transport_allowance) + num(emp.other_allowance);
  await db.insert('employee_salary_history', {
    employee_id: emp.id, previous_basic: emp.basic_salary, revised_basic, previous_gross: prevGross, revised_gross: revised_gross || revised_basic,
    revision_date: today(), effective_date: toDate(effective_date), reason: reason || null, created_by: user.id, created_at: nowIso(),
  });
  const patch = { basic_salary: revised_basic, updated_at: nowIso() };
  if (revised_gross) patch.other_allowance = Math.max(0, parseFloat(revised_gross) - parseFloat(revised_basic));
  await db.update('employees', emp.id, patch);
  return created(ok(null, 'Salary revision recorded'));
}

async function saveCompensation({ db, params, body: b, user }) {
  await db.upsert('employee_compensation_benefits', { employee_id: empId(params) }, {
    annual_bonus: b.annual_bonus || 0, performance_incentive: b.performance_incentive || 0, air_ticket_allowance: b.air_ticket_allowance || 0,
    other_annual_benefits: b.other_annual_benefits || 0, employer_pf_contribution: b.employer_pf_contribution || 0, gratuity_provision: b.gratuity_provision || 0,
    working_days_per_month: b.working_days_per_month || 26, working_hours_per_day: b.working_hours_per_day || 9, updated_by: user.id, updated_at: nowIso(),
  });
  return ok(null, 'Compensation saved');
}

// ── Expenses ────────────────────────────────────────────────────────────────
async function getExpenses({ db, params, query }) {
  const where = { employee_id: empId(params) };
  if (query.category) where.expense_category = query.category;
  if (query.status) where.status = query.status;
  const [rows, users] = await Promise.all([db.all('employee_expense_transactions', where, { orderBy: 'expense_date', desc: true }), db.userNames()]);
  return ok(rows.map((e) => ({ ...e, created_by_name: users.get(e.created_by) ?? null })));
}

async function saveExpense({ db, params, body: b, user }) {
  if (!b.expense_category || !b.expense_description || !b.expense_date || !b.amount) fail(400, 'Category, description, date and amount are required');
  const amtBase = round2(parseFloat(b.amount) * parseFloat(b.exchange_rate || 1));
  const nature = b.payment_nature || 'one_time';
  const values = {
    expense_category: b.expense_category, expense_description: b.expense_description, expense_date: toDate(b.expense_date), amount: b.amount,
    currency_code: b.currency_code || 'AED', exchange_rate: b.exchange_rate || 1, amount_base: amtBase, supplier_name: b.supplier_name || null,
    invoice_number: b.invoice_number || null, payment_reference: b.payment_reference || null, paid_by: b.paid_by || null, remarks: b.remarks || null,
    payment_nature: nature, recurrence_period: nature === 'recurring' ? b.recurrence_period || 'annual' : null, expiry_date: toDate(b.expiry_date), updated_at: nowIso(),
  };
  if (b.id) {
    if (await ownRow(db, 'employee_expense_transactions', b.id, empId(params))) await db.update('employee_expense_transactions', b.id, values);
    return ok(null, 'Expense updated');
  }
  const transaction_ref = await db.docNumber('EXP');
  const rec = await db.insert('employee_expense_transactions', { ...values, transaction_ref, employee_id: empId(params), status: 'draft', created_by: user.id, created_at: nowIso() });
  return created(ok({ id: rec.id, transaction_ref }, 'Expense added'));
}

async function updateExpenseStatus({ db, params, body, user }) {
  const { status } = body;
  if (!['draft', 'submitted', 'approved', 'rejected', 'paid'].includes(status)) fail(400, 'Invalid status');
  const u = { status, updated_at: nowIso() };
  if (status === 'approved') { u.approved_by = user.id; u.approved_at = nowIso(); }
  if (status === 'paid') u.paid_at = nowIso();
  if (await ownRow(db, 'employee_expense_transactions', params.eid, empId(params))) await db.update('employee_expense_transactions', params.eid, u);
  return ok(null, `Expense ${status}`);
}

async function deleteExpense({ db, params }) {
  const row = await ownRow(db, 'employee_expense_transactions', params.eid, empId(params));
  if (!row) fail(404, 'Expense not found');
  if (!['draft', 'rejected'].includes(row.status)) fail(400, 'Only draft or rejected expenses can be deleted');
  await db.remove('employee_expense_transactions', row.id);
  return ok(null, 'Expense deleted');
}

async function getCostSummary({ db, params }) {
  const id = empId(params);
  const emp = await db.get('employees', id);
  if (!emp) fail(404, 'Employee not found');
  const [depts, components, benefit, expenses] = await Promise.all([
    db.departments(),
    db.all('employee_salary_components', { employee_id: id, is_active: 1 }),
    db.one('employee_compensation_benefits', { employee_id: id }),
    db.all('employee_expense_transactions', { employee_id: id }),
  ]);
  const expMap = {}, allExpMap = {};
  for (const e of expenses) {
    allExpMap[e.expense_category] = (allExpMap[e.expense_category] || 0) + num(e.amount_base);
    if (e.status === 'paid') expMap[e.expense_category] = (expMap[e.expense_category] || 0) + num(e.amount_base);
  }
  const grossMonthly = components.length
    ? components.filter((c) => c.component_type !== 'deduction').reduce((s, c) => s + num(c.monthly_amount), 0)
    : num(emp.basic_salary) + num(emp.housing_allowance) + num(emp.transport_allowance) + num(emp.other_allowance);
  const cb = benefit || {};
  const annualBonus = num(cb.annual_bonus) + num(cb.performance_incentive) + num(cb.air_ticket_allowance) + num(cb.other_annual_benefits);
  const monthlyEmployerCost = grossMonthly + num(cb.employer_pf_contribution);
  const totalPaid = Object.values(expMap).reduce((s, v) => s + v, 0);
  const totalBudget = Object.values(allExpMap).reduce((s, v) => s + v, 0);
  const annualCost = monthlyEmployerCost * 12 + annualBonus + num(cb.gratuity_provision);
  return ok({
    employee: { id: emp.id, full_name: emp.full_name, employee_code: emp.employee_code, department: depts.get(emp.department_id)?.dept_name ?? null, designation: emp.designation, hire_date: emp.hire_date },
    expense_breakdown: {
      recruitment: expMap.recruitment || 0, visa_immigration: expMap.visa_immigration || 0, medical_insurance: expMap.medical_insurance || 0,
      travel_mobilization: expMap.travel_mobilization || 0, initial_setup: expMap.initial_setup || 0, other: expMap.other || 0,
      total_paid: round2(totalPaid), total_budget: round2(totalBudget),
    },
    salary_breakdown: components.length ? components.map((c) => ({ name: c.component_name, amount: num(c.monthly_amount) })) : [
      { name: 'Basic Salary', amount: num(emp.basic_salary) }, { name: 'Housing Allowance', amount: num(emp.housing_allowance) },
      { name: 'Transport Allowance', amount: num(emp.transport_allowance) }, { name: 'Other Allowance', amount: num(emp.other_allowance) },
    ],
    gross_monthly_salary: round2(grossMonthly), annual_benefits: round2(annualBonus), monthly_employer_cost: round2(monthlyEmployerCost),
    annual_cost: round2(annualCost), first_year_total: round2(totalPaid + annualCost),
  });
}

async function getExpiringDocuments({ db, query }) {
  const days = parseInt(query.days || 90, 10);
  const [docs, emps, depts] = await Promise.all([db.all('employee_documents'), db.all('employees').then(byId), db.departments()]);
  const now = today();
  const rows = docs
    .filter((d) => d.expiry_date && emps.has(d.employee_id))
    .map((d) => ({ ...d, days_to_expiry: daysBetween(now, d.expiry_date) }))
    .filter((d) => d.days_to_expiry <= days)
    .map((d) => {
      const e = emps.get(d.employee_id);
      return { ...d, full_name: e.full_name, employee_code: e.employee_code, department_id: e.department_id, dept_name: depts.get(e.department_id)?.dept_name ?? null };
    });
  return ok(sortRows(rows, 'expiry_date'));
}

async function updateProfileExtended({ db, params, body: b }) {
  await db.update('employees', params.id, {
    passport_issue_date: toDate(b.passport_issue_date), passport_issuing_country: b.passport_issuing_country || null,
    personal_email: b.personal_email || null, permanent_address: b.permanent_address || null,
    employment_status: b.employment_status || 'active', reporting_manager_id: b.reporting_manager_id || null, updated_at: nowIso(),
  });
  return ok(null, 'Profile extended fields saved');
}

export default {
  downloadTemplate, importTemplate, getFullProfile, getEmergencyContacts, saveEmergencyContact, deleteEmergencyContact,
  saveFamilyDetails, saveDocument, deleteDocument, uploadDocument, downloadDocument, saveExperience, deleteExperience,
  saveEducation, deleteEducation, saveSkill, deleteSkill, getSalaryComponents, saveSalaryComponent, deleteSalaryComponent,
  recordSalaryRevision, saveCompensation, getExpenses, saveExpense, updateExpenseStatus, deleteExpense, getCostSummary,
  getExpiringDocuments, updateProfileExtended,
};
