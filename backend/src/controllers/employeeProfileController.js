const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse } = require('../utils/helpers');
const path = require('path');
const fs   = require('fs');
const multer = require('multer');

// Strip ISO time part so MySQL DATE columns receive 'YYYY-MM-DD' not 'YYYY-MM-DDThh:mm:ss.sssZ'
const toDate = v => (v ? String(v).slice(0, 10) : null);

// ── Multer setup for employee document uploads ────────────────────────────────
const UPLOAD_DIR = path.join(__dirname, '../../uploads/employee-docs');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const docStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename:    (req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const safe = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
    cb(null, `doc_${req.params.did}_${Date.now()}_${safe}${ext}`);
  },
});
const docUpload = multer({
  storage: docStorage,
  limits:  { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf','.jpg','.jpeg','.png','.gif','.doc','.docx','.xls','.xlsx','.csv','.txt','.zip'];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  },
});
exports.docUploadMiddleware = docUpload.single('document');

// ── Multer memory storage for template import ─────────────────────────────────
const templateUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ['.xlsx','.xls'].includes(path.extname(file.originalname).toLowerCase())),
});
exports.templateUploadMiddleware = templateUpload.single('template');

// ── Employee Profile Template Download ───────────────────────────────────────
exports.downloadTemplate = async (req, res) => {
  try {
    const XLSX = require('xlsx');
    const [[emp]] = await pool.query(
      `SELECT e.*, d.dept_name FROM employees e LEFT JOIN departments d ON d.id=e.department_id WHERE e.id=?`, [req.params.id]);
    if (!emp) return res.status(404).json(errorResponse('Employee not found'));

    const [[ec]] = await pool.query(`SELECT * FROM employee_emergency_contacts WHERE employee_id=? ORDER BY is_primary DESC LIMIT 1`, [req.params.id]);
    const [[fd]] = await pool.query(`SELECT * FROM employee_family_details WHERE employee_id=? LIMIT 1`, [req.params.id]);

    const d = v => v ? String(v).slice(0,10) : '';
    const s = v => v || '';

    const rows = [
      ['FIELD_KEY','FIELD LABEL','YOUR INPUT  (Fill in this column)','INSTRUCTIONS / ALLOWED VALUES'],
      ['','','',''],
      ['','=== SECTION 1 : PERSONAL INFORMATION ===','',''],
      ['full_name',        'Full Name *',                   s(emp.full_name),          'Required'],
      ['arabic_name',      'Arabic Name',                   s(emp.arabic_name),        ''],
      ['email',            'Work Email',                    s(emp.email),              'Company email address'],
      ['personal_email',   'Personal Email',                s(emp.personal_email),     'Personal / home email'],
      ['phone',            'Phone Number',                  s(emp.phone),              'e.g. +971501234567'],
      ['mobile',           'Mobile Number',                 s(emp.mobile),             ''],
      ['date_of_birth',    'Date of Birth',                 d(emp.date_of_birth),      'Format: YYYY-MM-DD'],
      ['gender',           'Gender',                        s(emp.gender),             'male / female / other'],
      ['nationality',      'Nationality (3-letter code)',   s(emp.nationality),        'e.g. IND  PHL  GBR  PAK  EGY'],
      ['marital_status',   'Marital Status',                s(emp.marital_status),     'single / married / divorced / widowed'],
      ['city',             'City',                          s(emp.city),               ''],
      ['','','',''],
      ['','=== SECTION 2 : EMPLOYMENT DETAILS ===','',''],
      ['designation',      'Designation / Job Title',       s(emp.designation),        ''],
      ['employment_type',  'Employment Type',               s(emp.employment_type),    'full_time / part_time / contract / intern'],
      ['hire_date',        'Hire Date',                     d(emp.hire_date),          'Format: YYYY-MM-DD'],
      ['confirmation_date','Confirmation / Probation End',  d(emp.confirmation_date),  'Format: YYYY-MM-DD'],
      ['','','',''],
      ['','=== SECTION 3 : TRAVEL & IDENTITY DOCUMENTS ===','',''],
      ['emirates_id',           'Emirates ID Number',       s(emp.emirates_id),             '784-XXXX-XXXXXXX-X'],
      ['emirates_id_expiry',    'Emirates ID Expiry Date',  d(emp.emirates_id_expiry),      'Format: YYYY-MM-DD'],
      ['passport_no',           'Passport Number',          s(emp.passport_no),             ''],
      ['passport_issue_date',   'Passport Issue Date',      d(emp.passport_issue_date),     'Format: YYYY-MM-DD'],
      ['passport_expiry',       'Passport Expiry Date',     d(emp.passport_expiry),         'Format: YYYY-MM-DD'],
      ['passport_issuing_country','Passport Issuing Country',s(emp.passport_issuing_country),'e.g. India  Philippines  UAE'],
      ['visa_no',               'Visa Number',              s(emp.visa_no),                 ''],
      ['visa_expiry',           'Visa Expiry Date',         d(emp.visa_expiry),             'Format: YYYY-MM-DD'],
      ['','','',''],
      ['','=== SECTION 4 : BANKING DETAILS ===','',''],
      ['bank_name',    'Bank Name',           s(emp.bank_name),    ''],
      ['bank_account', 'Bank Account Number', s(emp.bank_account), ''],
      ['iban',         'IBAN',                s(emp.iban),         '34-character international bank account number'],
      ['','','',''],
      ['','=== SECTION 5 : ADDRESS ===','',''],
      ['address',           'Current / Residential Address',          s(emp.address),           ''],
      ['permanent_address', 'Permanent / Home Country Address',       s(emp.permanent_address), ''],
      ['','','',''],
      ['','=== SECTION 6 : EMERGENCY CONTACT ===','',''],
      ['ec_contact_name', 'Emergency Contact Name *',    s(ec?.contact_name), 'Required'],
      ['ec_relationship',  'Relationship',               s(ec?.relationship), 'e.g. Wife  Father  Brother  Friend'],
      ['ec_mobile',        'Mobile Number *',            s(ec?.mobile),       'Required'],
      ['ec_alt_mobile',    'Alternative Mobile',         s(ec?.alt_mobile),   ''],
      ['ec_email',         'Emergency Contact Email',    s(ec?.email),        ''],
      ['ec_address',       'Emergency Contact Address',  s(ec?.address),      ''],
      ['','','',''],
      ['','=== SECTION 7 : FAMILY DETAILS ===','',''],
      ['spouse_name',      'Spouse Name',           s(fd?.spouse_name),      ''],
      ['num_children',     'Number of Children',    fd?.num_children ?? '',  ''],
      ['children_details', 'Children Details',      s(fd?.children_details), 'Names, ages, etc.'],
      ['dependent_info',   'Dependent Information', s(fd?.dependent_info),   'Any other dependents besides spouse and children'],
      ['','','',''],
      ['','=== NOTES ===','',''],
      ['','This template is generated by RSP EXIM ERP','',''],
      ['','Employee Code:',s(emp.employee_code),''],
      ['','DO NOT change the FIELD_KEY column (column A).','',''],
      ['','Dates must be in YYYY-MM-DD format (e.g. 2026-03-15).','',''],
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch:28 }, { wch:38 }, { wch:42 }, { wch:50 }];
    ws['!freeze'] = { xSplit:0, ySplit:1 };
    XLSX.utils.book_append_sheet(wb, ws, 'Employee Profile');

    const buf = XLSX.write(wb, { type:'buffer', bookType:'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="EMP_Profile_${emp.employee_code || emp.id}.xlsx"`);
    res.send(buf);
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Employee Profile Template Import ─────────────────────────────────────────
exports.importTemplate = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json(errorResponse('No Excel file uploaded'));
    const XLSX = require('xlsx');
    const wb   = XLSX.read(req.file.buffer, { type:'buffer', cellDates:true });
    const ws   = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(ws, { header:1, defval:'' });

    // Build key→value map (skip header row 0 and section/blank rows)
    const data = {};
    for (const row of rawRows) {
      const key = String(row[0] || '').trim();
      if (!key || key.startsWith('=')) continue;
      let val = row[2];
      if (val instanceof Date) val = val.toISOString().slice(0,10);
      data[key] = val !== undefined && val !== null ? String(val).trim() : '';
    }

    const toD = v => (v && String(v).match(/^\d{4}-\d{2}-\d{2}/) ? String(v).slice(0,10) : null);
    const toS = v => v || null;
    const toN = v => (v !== '' && v !== null && v !== undefined && !isNaN(Number(v))) ? Number(v) : null;

    // 1. Update employees table
    const EMP_FIELDS = ['full_name','arabic_name','email','personal_email','phone','mobile','date_of_birth',
      'gender','nationality','marital_status','city','designation','employment_type','hire_date','confirmation_date',
      'emirates_id','emirates_id_expiry','passport_no','passport_issue_date','passport_expiry',
      'passport_issuing_country','visa_no','visa_expiry','bank_name','bank_account','iban','address','permanent_address'];

    const empSet = {}; const empVals = [];
    for (const f of EMP_FIELDS) {
      if (data[f] !== undefined && data[f] !== '') {
        empSet[f] = ['date_of_birth','hire_date','confirmation_date','emirates_id_expiry',
          'passport_issue_date','passport_expiry','visa_expiry'].includes(f) ? toD(data[f]) : toS(data[f]);
        if (empSet[f] !== null) empVals.push(f);
      }
    }
    if (empVals.length) {
      const setClauses = empVals.map(f=>`${f}=?`).join(',');
      await pool.query(`UPDATE employees SET ${setClauses} WHERE id=?`,
        [...empVals.map(f=>empSet[f]), req.params.id]);
    }

    // 2. Emergency contact
    if (toS(data.ec_contact_name)) {
      const [[existing]] = await pool.query(`SELECT id FROM employee_emergency_contacts WHERE employee_id=? ORDER BY is_primary DESC LIMIT 1`, [req.params.id]);
      if (existing) {
        await pool.query(`UPDATE employee_emergency_contacts SET contact_name=?,relationship=?,mobile=?,alt_mobile=?,email=?,address=? WHERE id=?`,
          [data.ec_contact_name, toS(data.ec_relationship), toS(data.ec_mobile), toS(data.ec_alt_mobile), toS(data.ec_email), toS(data.ec_address), existing.id]);
      } else {
        await pool.query(`INSERT INTO employee_emergency_contacts (employee_id,contact_name,relationship,mobile,alt_mobile,email,address,is_primary) VALUES (?,?,?,?,?,?,?,1)`,
          [req.params.id, data.ec_contact_name, toS(data.ec_relationship), toS(data.ec_mobile), toS(data.ec_alt_mobile), toS(data.ec_email), toS(data.ec_address)]);
      }
    }

    // 3. Family details
    if (toS(data.spouse_name) || toN(data.num_children) !== null) {
      await pool.query(
        `INSERT INTO employee_family_details (employee_id,spouse_name,num_children,children_details,dependent_info) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE spouse_name=VALUES(spouse_name),num_children=VALUES(num_children),children_details=VALUES(children_details),dependent_info=VALUES(dependent_info)`,
        [req.params.id, toS(data.spouse_name), toN(data.num_children)||0, toS(data.children_details), toS(data.dependent_info)]);
    }

    res.json(successResponse(null, 'Profile updated successfully from template'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Full Profile (single load for all tabs) ───────────────────────────────────
exports.getFullProfile = async (req, res) => {
  try {
    const id = req.params.id;
    const [[emp]] = await pool.query(
      `SELECT e.*, d.dept_name,
              m.full_name AS manager_name, m.employee_code AS manager_code
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN employees m ON m.id = e.reporting_manager_id
       WHERE e.id = ?`, [id]);
    if (!emp) return res.status(404).json(errorResponse('Employee not found'));

    // Multi-row queries: use single-bracket destructuring → gives the rows array
    const [contacts] = await pool.query(
      `SELECT * FROM employee_emergency_contacts WHERE employee_id = ? ORDER BY is_primary DESC, id ASC`, [id]);
    const [[family]] = await pool.query(
      `SELECT * FROM employee_family_details WHERE employee_id = ? LIMIT 1`, [id]);
    const [documents] = await pool.query(
      `SELECT * FROM employee_documents WHERE employee_id = ? ORDER BY expiry_date ASC`, [id]);
    const [experience] = await pool.query(
      `SELECT * FROM employee_previous_experience WHERE employee_id = ? ORDER BY end_date DESC`, [id]);
    const [education] = await pool.query(
      `SELECT * FROM employee_education WHERE employee_id = ? ORDER BY passing_year DESC`, [id]);
    const [skills] = await pool.query(
      `SELECT * FROM employee_skills WHERE employee_id = ? ORDER BY skill_name ASC`, [id]);
    const [salaryComponents] = await pool.query(
      `SELECT * FROM employee_salary_components WHERE employee_id = ? ORDER BY sort_order ASC`, [id]);
    const [salaryHistory] = await pool.query(
      `SELECT sh.*, CONCAT(u.first_name,' ',u.last_name) AS approved_by_name
       FROM employee_salary_history sh
       LEFT JOIN users u ON u.id = sh.approved_by
       WHERE sh.employee_id = ? ORDER BY sh.created_at DESC`, [id]);
    const [[compensation]] = await pool.query(
      `SELECT * FROM employee_compensation_benefits WHERE employee_id = ? LIMIT 1`, [id]);
    const [expenses] = await pool.query(
      `SELECT et.*, CONCAT(u.first_name,' ',u.last_name) AS created_by_name,
              CONCAT(a.first_name,' ',a.last_name) AS approved_by_name
       FROM employee_expense_transactions et
       LEFT JOIN users u ON u.id = et.created_by
       LEFT JOIN users a ON a.id = et.approved_by
       WHERE et.employee_id = ? ORDER BY et.expense_date DESC`, [id]);

    // Document expiry alerts
    const today = new Date();
    const alertDocs = documents.filter(d => {
      if (!d.expiry_date) return false;
      const daysLeft = Math.ceil((new Date(d.expiry_date) - today) / (1000 * 60 * 60 * 24));
      d.days_to_expiry = daysLeft;
      d.alert_level = daysLeft < 0 ? 'expired' : daysLeft <= 30 ? 'critical' : daysLeft <= 60 ? 'warning' : daysLeft <= 90 ? 'notice' : 'ok';
      return daysLeft <= 90;
    });

    // Cost summary computation — include ALL expenses (any status) in totals
    const costByCategory     = {};   // all statuses
    const costByCategoryPaid = {};   // paid only
    for (const e of expenses) {
      const cat = e.expense_category;
      const amt = parseFloat(e.amount_base || e.amount);
      costByCategory[cat] = (costByCategory[cat] || 0) + amt;
      if (e.status === 'paid') {
        costByCategoryPaid[cat] = (costByCategoryPaid[cat] || 0) + amt;
      }
    }
    const totalInitialCost = Object.values(costByCategory).reduce((s, v) => s + v, 0);
    const totalPaidCost     = Object.values(costByCategoryPaid).reduce((s, v) => s + v, 0);

    const grossMonthly = salaryComponents.length
      ? salaryComponents.filter(c => c.is_active && c.component_type !== 'deduction').reduce((s, c) => s + parseFloat(c.monthly_amount), 0)
      : parseFloat(emp.basic_salary || 0) + parseFloat(emp.housing_allowance || 0) + parseFloat(emp.transport_allowance || 0) + parseFloat(emp.other_allowance || 0);

    const cb = compensation || {};
    const annualBenefits = parseFloat(cb.annual_bonus || 0) + parseFloat(cb.performance_incentive || 0) + parseFloat(cb.air_ticket_allowance || 0) + parseFloat(cb.other_annual_benefits || 0);
    const monthlyEmployerCost = grossMonthly + parseFloat(cb.employer_pf_contribution || 0);
    const annualCost = monthlyEmployerCost * 12 + annualBenefits + parseFloat(cb.gratuity_provision || 0);
    const firstYearTotal = totalInitialCost + annualCost;

    res.json(successResponse({
      employee: emp,
      emergency_contacts: contacts,
      family: family || null,
      documents,
      document_alerts: alertDocs,
      experience,
      education,
      skills,
      salary_components: salaryComponents,
      salary_history: salaryHistory,
      compensation: compensation || null,
      expenses,
      cost_summary: {
        by_category:      costByCategory,
        by_category_paid: costByCategoryPaid,
        total_initial_cost:  parseFloat(totalInitialCost.toFixed(2)),
        total_paid_cost:     parseFloat(totalPaidCost.toFixed(2)),
        gross_monthly_salary: parseFloat(grossMonthly.toFixed(2)),
        annual_benefits: parseFloat(annualBenefits.toFixed(2)),
        monthly_employer_cost: parseFloat(monthlyEmployerCost.toFixed(2)),
        annual_cost: parseFloat(annualCost.toFixed(2)),
        first_year_total: parseFloat(firstYearTotal.toFixed(2)),
        total_expense_count: expenses.length,
        pending_expense_count: expenses.filter(e => ['draft','submitted','approved'].includes(e.status)).length,
      },
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Emergency Contacts ────────────────────────────────────────────────────────
exports.getEmergencyContacts = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM employee_emergency_contacts WHERE employee_id = ? ORDER BY is_primary DESC, id ASC`, [req.params.id]);
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.saveEmergencyContact = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { id, contact_name, relationship, mobile, alt_mobile, email, address, is_primary } = req.body;
    if (!contact_name) return res.status(400).json(errorResponse('Contact name is required'));
    if (is_primary) await pool.query(`UPDATE employee_emergency_contacts SET is_primary=0 WHERE employee_id=?`, [empId]);
    if (id) {
      await pool.query(`UPDATE employee_emergency_contacts SET contact_name=?,relationship=?,mobile=?,alt_mobile=?,email=?,address=?,is_primary=? WHERE id=? AND employee_id=?`,
        [contact_name, relationship || null, mobile || null, alt_mobile || null, email || null, address || null, is_primary ? 1 : 0, id, empId]);
      res.json(successResponse(null, 'Contact updated'));
    } else {
      const [r] = await pool.query(`INSERT INTO employee_emergency_contacts (employee_id,contact_name,relationship,mobile,alt_mobile,email,address,is_primary) VALUES (?,?,?,?,?,?,?,?)`,
        [empId, contact_name, relationship || null, mobile || null, alt_mobile || null, email || null, address || null, is_primary ? 1 : 0]);
      res.status(201).json(successResponse({ id: r.insertId }, 'Contact added'));
    }
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteEmergencyContact = async (req, res) => {
  try {
    await pool.query(`DELETE FROM employee_emergency_contacts WHERE id=? AND employee_id=?`, [req.params.cid, req.params.id]);
    res.json(successResponse(null, 'Contact removed'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Family Details ────────────────────────────────────────────────────────────
exports.saveFamilyDetails = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { spouse_name, num_children, children_details, dependent_info } = req.body;
    await pool.query(
      `INSERT INTO employee_family_details (employee_id,spouse_name,num_children,children_details,dependent_info) VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE spouse_name=VALUES(spouse_name),num_children=VALUES(num_children),children_details=VALUES(children_details),dependent_info=VALUES(dependent_info)`,
      [empId, spouse_name || null, num_children || 0, children_details || null, dependent_info || null]);
    res.json(successResponse(null, 'Family details saved'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Documents ─────────────────────────────────────────────────────────────────
exports.saveDocument = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { id, doc_type, doc_name, file_url, expiry_date, issue_date, notes } = req.body;
    if (!doc_type) return res.status(400).json(errorResponse('Document type is required'));
    if (id) {
      await pool.query(`UPDATE employee_documents SET doc_type=?,doc_name=?,file_url=?,expiry_date=?,issue_date=?,notes=? WHERE id=? AND employee_id=?`,
        [doc_type, doc_name || null, file_url || null, toDate(expiry_date), toDate(issue_date), notes || null, id, empId]);
      res.json(successResponse(null, 'Document updated'));
    } else {
      const [r] = await pool.query(`INSERT INTO employee_documents (employee_id,doc_type,doc_name,file_url,expiry_date,issue_date,notes,uploaded_by) VALUES (?,?,?,?,?,?,?,?)`,
        [empId, doc_type, doc_name || null, file_url || null, toDate(expiry_date), toDate(issue_date), notes || null, req.user.id]);
      res.status(201).json(successResponse({ id: r.insertId }, 'Document saved'));
    }
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteDocument = async (req, res) => {
  try {
    const [[doc]] = await pool.query(
      `SELECT file_name FROM employee_documents WHERE id=? AND employee_id=?`,
      [req.params.did, req.params.id]);
    if (doc?.file_name) {
      const filePath = path.join(UPLOAD_DIR, doc.file_name);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    await pool.query(`DELETE FROM employee_documents WHERE id=? AND employee_id=?`, [req.params.did, req.params.id]);
    res.json(successResponse(null, 'Document removed'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.uploadDocument = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json(errorResponse('No file uploaded'));
    const { did, id } = req.params;
    await pool.query(
      `UPDATE employee_documents SET file_name=?, file_size=?, file_mime=? WHERE id=? AND employee_id=?`,
      [req.file.filename, req.file.size, req.file.mimetype, did, id]);
    res.json(successResponse({ file_name: req.file.filename, file_size: req.file.size, file_mime: req.file.mimetype }, 'File uploaded'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.downloadDocument = async (req, res) => {
  try {
    const [[doc]] = await pool.query(
      `SELECT file_name, file_mime FROM employee_documents WHERE id=? AND employee_id=?`,
      [req.params.did, req.params.id]);
    if (!doc?.file_name) return res.status(404).json(errorResponse('No file attached to this document'));
    const filePath = path.join(UPLOAD_DIR, doc.file_name);
    if (!fs.existsSync(filePath)) return res.status(404).json(errorResponse('File not found on server'));
    res.setHeader('Content-Type', doc.file_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.file_name}"`);
    fs.createReadStream(filePath).pipe(res);
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Previous Experience ───────────────────────────────────────────────────────
exports.saveExperience = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { id, company_name, country, location, industry, designation, department, start_date, end_date, last_salary, currency_code, job_responsibilities, reason_for_leaving, supervisor_name, supervisor_contact } = req.body;
    if (!company_name) return res.status(400).json(errorResponse('Company name is required'));
    if (id) {
      await pool.query(`UPDATE employee_previous_experience SET company_name=?,country=?,location=?,industry=?,designation=?,department=?,start_date=?,end_date=?,last_salary=?,currency_code=?,job_responsibilities=?,reason_for_leaving=?,supervisor_name=?,supervisor_contact=? WHERE id=? AND employee_id=?`,
        [company_name, country || null, location || null, industry || null, designation || null, department || null, toDate(start_date), toDate(end_date), last_salary || 0, currency_code || 'AED', job_responsibilities || null, reason_for_leaving || null, supervisor_name || null, supervisor_contact || null, id, empId]);
      res.json(successResponse(null, 'Experience updated'));
    } else {
      const [r] = await pool.query(`INSERT INTO employee_previous_experience (employee_id,company_name,country,location,industry,designation,department,start_date,end_date,last_salary,currency_code,job_responsibilities,reason_for_leaving,supervisor_name,supervisor_contact) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [empId, company_name, country || null, location || null, industry || null, designation || null, department || null, toDate(start_date), toDate(end_date), last_salary || 0, currency_code || 'AED', job_responsibilities || null, reason_for_leaving || null, supervisor_name || null, supervisor_contact || null]);
      res.status(201).json(successResponse({ id: r.insertId }, 'Experience added'));
    }
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteExperience = async (req, res) => {
  try {
    await pool.query(`DELETE FROM employee_previous_experience WHERE id=? AND employee_id=?`, [req.params.xid, req.params.id]);
    res.json(successResponse(null, 'Experience record removed'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Education ─────────────────────────────────────────────────────────────────
exports.saveEducation = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { id, qualification, specialization, institution, university, country, passing_year, grade_percentage } = req.body;
    if (id) {
      await pool.query(`UPDATE employee_education SET qualification=?,specialization=?,institution=?,university=?,country=?,passing_year=?,grade_percentage=? WHERE id=? AND employee_id=?`,
        [qualification || null, specialization || null, institution || null, university || null, country || null, passing_year || null, grade_percentage || null, id, empId]);
      res.json(successResponse(null, 'Education updated'));
    } else {
      const [r] = await pool.query(`INSERT INTO employee_education (employee_id,qualification,specialization,institution,university,country,passing_year,grade_percentage) VALUES (?,?,?,?,?,?,?,?)`,
        [empId, qualification || null, specialization || null, institution || null, university || null, country || null, passing_year || null, grade_percentage || null]);
      res.status(201).json(successResponse({ id: r.insertId }, 'Education added'));
    }
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteEducation = async (req, res) => {
  try {
    await pool.query(`DELETE FROM employee_education WHERE id=? AND employee_id=?`, [req.params.eid, req.params.id]);
    res.json(successResponse(null, 'Education record removed'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Skills ────────────────────────────────────────────────────────────────────
exports.saveSkill = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { id, skill_name, proficiency } = req.body;
    if (!skill_name) return res.status(400).json(errorResponse('Skill name is required'));
    if (id) {
      await pool.query(`UPDATE employee_skills SET skill_name=?,proficiency=? WHERE id=? AND employee_id=?`,
        [skill_name, proficiency || 'intermediate', id, empId]);
      res.json(successResponse(null, 'Skill updated'));
    } else {
      const [r] = await pool.query(`INSERT INTO employee_skills (employee_id,skill_name,proficiency) VALUES (?,?,?)`,
        [empId, skill_name, proficiency || 'intermediate']);
      res.status(201).json(successResponse({ id: r.insertId }, 'Skill added'));
    }
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteSkill = async (req, res) => {
  try {
    await pool.query(`DELETE FROM employee_skills WHERE id=? AND employee_id=?`, [req.params.sid, req.params.id]);
    res.json(successResponse(null, 'Skill removed'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Salary Components ─────────────────────────────────────────────────────────
exports.getSalaryComponents = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM employee_salary_components WHERE employee_id = ? ORDER BY sort_order ASC`, [req.params.id]);
    // Seed defaults if none exist
    if (!rows.length) {
      const [[emp]] = await pool.query(`SELECT * FROM employees WHERE id = ?`, [req.params.id]);
      if (emp) {
        const defaults = [
          { name:'Basic Salary',      type:'basic',     amt: parseFloat(emp.basic_salary || 0),       sort:1 },
          { name:'Housing Allowance', type:'allowance', amt: parseFloat(emp.housing_allowance || 0),  sort:2 },
          { name:'Transport Allowance',type:'allowance',amt: parseFloat(emp.transport_allowance || 0),sort:3 },
          { name:'Food Allowance',    type:'allowance', amt: 0,                                        sort:4 },
          { name:'General Allowance', type:'allowance', amt: parseFloat(emp.other_allowance || 0),    sort:5 },
        ];
        const conn = await pool.getConnection();
        await conn.beginTransaction();
        const inserted = [];
        for (const d of defaults) {
          const [r] = await conn.query(`INSERT INTO employee_salary_components (employee_id,component_name,component_type,monthly_amount,sort_order) VALUES (?,?,?,?,?)`,
            [emp.id, d.name, d.type, d.amt, d.sort]);
          inserted.push({ id: r.insertId, employee_id: emp.id, component_name: d.name, component_type: d.type, monthly_amount: d.amt, is_active: 1, sort_order: d.sort });
        }
        await conn.commit(); conn.release();
        return res.json(successResponse(inserted));
      }
    }
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.saveSalaryComponent = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { id, component_name, component_type, monthly_amount, is_active } = req.body;
    if (!component_name) return res.status(400).json(errorResponse('Component name required'));
    if (id) {
      await pool.query(`UPDATE employee_salary_components SET component_name=?,component_type=?,monthly_amount=?,is_active=? WHERE id=? AND employee_id=?`,
        [component_name, component_type || 'allowance', parseFloat(monthly_amount) || 0, is_active !== undefined ? is_active : 1, id, empId]);
      res.json(successResponse(null, 'Component updated'));
    } else {
      const [[{ maxSort }]] = await pool.query(`SELECT MAX(sort_order) AS maxSort FROM employee_salary_components WHERE employee_id=?`, [empId]);
      const [r] = await pool.query(`INSERT INTO employee_salary_components (employee_id,component_name,component_type,monthly_amount,sort_order) VALUES (?,?,?,?,?)`,
        [empId, component_name, component_type || 'allowance', parseFloat(monthly_amount) || 0, (maxSort || 0) + 1]);
      res.status(201).json(successResponse({ id: r.insertId }, 'Component added'));
    }
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteSalaryComponent = async (req, res) => {
  try {
    await pool.query(`DELETE FROM employee_salary_components WHERE id=? AND employee_id=?`, [req.params.cid, req.params.id]);
    res.json(successResponse(null, 'Component removed'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Salary History ────────────────────────────────────────────────────────────
exports.recordSalaryRevision = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { revised_basic, revised_gross, reason, effective_date } = req.body;
    if (!revised_basic) return res.status(400).json(errorResponse('Revised basic salary is required'));
    const [[emp]] = await pool.query(`SELECT basic_salary, housing_allowance, transport_allowance, other_allowance FROM employees WHERE id=?`, [empId]);
    if (!emp) return res.status(404).json(errorResponse('Employee not found'));
    const prevGross = parseFloat(emp.basic_salary||0) + parseFloat(emp.housing_allowance||0) + parseFloat(emp.transport_allowance||0) + parseFloat(emp.other_allowance||0);
    await pool.query(`INSERT INTO employee_salary_history (employee_id,previous_basic,revised_basic,previous_gross,revised_gross,revision_date,effective_date,reason,created_by) VALUES (?,?,?,?,?,CURDATE(),?,?,?)`,
      [empId, emp.basic_salary, revised_basic, prevGross, revised_gross || revised_basic, toDate(effective_date), reason || null, req.user.id]);
    // Update the master record
    await pool.query(`UPDATE employees SET basic_salary=? WHERE id=?`, [revised_basic, empId]);
    if (revised_gross) {
      const allowanceTotal = parseFloat(revised_gross) - parseFloat(revised_basic);
      await pool.query(`UPDATE employees SET other_allowance=? WHERE id=?`, [Math.max(0, allowanceTotal), empId]);
    }
    res.status(201).json(successResponse(null, 'Salary revision recorded'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Compensation & Benefits ───────────────────────────────────────────────────
exports.saveCompensation = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { annual_bonus, performance_incentive, air_ticket_allowance, other_annual_benefits, employer_pf_contribution, gratuity_provision, working_days_per_month, working_hours_per_day } = req.body;
    await pool.query(
      `INSERT INTO employee_compensation_benefits (employee_id,annual_bonus,performance_incentive,air_ticket_allowance,other_annual_benefits,employer_pf_contribution,gratuity_provision,working_days_per_month,working_hours_per_day,updated_by)
       VALUES (?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE annual_bonus=VALUES(annual_bonus),performance_incentive=VALUES(performance_incentive),air_ticket_allowance=VALUES(air_ticket_allowance),other_annual_benefits=VALUES(other_annual_benefits),employer_pf_contribution=VALUES(employer_pf_contribution),gratuity_provision=VALUES(gratuity_provision),working_days_per_month=VALUES(working_days_per_month),working_hours_per_day=VALUES(working_hours_per_day),updated_by=VALUES(updated_by)`,
      [empId, annual_bonus||0, performance_incentive||0, air_ticket_allowance||0, other_annual_benefits||0, employer_pf_contribution||0, gratuity_provision||0, working_days_per_month||26, working_hours_per_day||9, req.user.id]);
    res.json(successResponse(null, 'Compensation saved'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Expense Transactions ──────────────────────────────────────────────────────
exports.getExpenses = async (req, res) => {
  try {
    const { category = '', status = '' } = req.query;
    let where = [`et.employee_id = ?`], params = [req.params.id];
    if (category) { where.push(`et.expense_category = ?`); params.push(category); }
    if (status)   { where.push(`et.status = ?`);            params.push(status); }
    const [rows] = await pool.query(
      `SELECT et.*, CONCAT(u.first_name,' ',u.last_name) AS created_by_name
       FROM employee_expense_transactions et
       LEFT JOIN users u ON u.id = et.created_by
       WHERE ${where.join(' AND ')} ORDER BY et.expense_date DESC`, params);
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.saveExpense = async (req, res) => {
  try {
    const { id: empId } = req.params;
    const { id, expense_category, expense_description, expense_date, amount, currency_code, exchange_rate, supplier_name, invoice_number, payment_reference, paid_by, remarks, payment_nature, recurrence_period, expiry_date } = req.body;
    if (!expense_category || !expense_description || !expense_date || !amount) {
      return res.status(400).json(errorResponse('Category, description, date and amount are required'));
    }
    const amtBase = parseFloat(amount) * parseFloat(exchange_rate || 1);
    const nature  = payment_nature || 'one_time';
    const period  = nature === 'recurring' ? (recurrence_period || 'annual') : null;
    if (id) {
      await pool.query(`UPDATE employee_expense_transactions SET expense_category=?,expense_description=?,expense_date=?,amount=?,currency_code=?,exchange_rate=?,amount_base=?,supplier_name=?,invoice_number=?,payment_reference=?,paid_by=?,remarks=?,payment_nature=?,recurrence_period=?,expiry_date=? WHERE id=? AND employee_id=?`,
        [expense_category, expense_description, toDate(expense_date), amount, currency_code||'AED', exchange_rate||1, amtBase.toFixed(2), supplier_name||null, invoice_number||null, payment_reference||null, paid_by||null, remarks||null, nature, period, toDate(expiry_date), id, empId]);
      res.json(successResponse(null, 'Expense updated'));
    } else {
      const transaction_ref = await generateDocNumber('EXP');
      const [r] = await pool.query(`INSERT INTO employee_expense_transactions (transaction_ref,employee_id,expense_category,expense_description,expense_date,amount,currency_code,exchange_rate,amount_base,supplier_name,invoice_number,payment_reference,paid_by,remarks,payment_nature,recurrence_period,expiry_date,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [transaction_ref, empId, expense_category, expense_description, toDate(expense_date), amount, currency_code||'AED', exchange_rate||1, amtBase.toFixed(2), supplier_name||null, invoice_number||null, payment_reference||null, paid_by||null, remarks||null, nature, period, toDate(expiry_date), req.user.id]);
      res.status(201).json(successResponse({ id: r.insertId, transaction_ref }, 'Expense added'));
    }
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateExpenseStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['draft','submitted','approved','rejected','paid'];
    if (!allowed.includes(status)) return res.status(400).json(errorResponse('Invalid status'));
    const updates = { status };
    if (status === 'approved') { updates.approved_by = req.user.id; updates.approved_at = new Date(); }
    if (status === 'paid')     { updates.paid_at = new Date(); }
    const setClauses = Object.keys(updates).map(k => `${k}=?`).join(',');
    await pool.query(`UPDATE employee_expense_transactions SET ${setClauses} WHERE id=? AND employee_id=?`,
      [...Object.values(updates), req.params.eid, req.params.id]);
    res.json(successResponse(null, `Expense ${status}`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteExpense = async (req, res) => {
  try {
    const [[row]] = await pool.query(`SELECT status FROM employee_expense_transactions WHERE id=? AND employee_id=?`, [req.params.eid, req.params.id]);
    if (!row) return res.status(404).json(errorResponse('Expense not found'));
    if (!['draft','rejected'].includes(row.status)) return res.status(400).json(errorResponse('Only draft or rejected expenses can be deleted'));
    await pool.query(`DELETE FROM employee_expense_transactions WHERE id=? AND employee_id=?`, [req.params.eid, req.params.id]);
    res.json(successResponse(null, 'Expense deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Cost Summary ──────────────────────────────────────────────────────────────
exports.getCostSummary = async (req, res) => {
  try {
    const id = req.params.id;
    const [[emp]] = await pool.query(`SELECT e.*, d.dept_name FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = ?`, [id]);
    if (!emp) return res.status(404).json(errorResponse('Employee not found'));

    const [components] = await pool.query(`SELECT * FROM employee_salary_components WHERE employee_id=? AND is_active=1`, [id]);
    const [[benefit]] = await pool.query(`SELECT * FROM employee_compensation_benefits WHERE employee_id=? LIMIT 1`, [id]);
    const [expenses] = await pool.query(`SELECT expense_category, SUM(amount_base) AS total FROM employee_expense_transactions WHERE employee_id=? AND status='paid' GROUP BY expense_category`, [id]);
    const [allExp] = await pool.query(`SELECT expense_category, SUM(amount_base) AS total FROM employee_expense_transactions WHERE employee_id=? GROUP BY expense_category`, [id]);

    const expMap = {}, allExpMap = {};
    for (const e of expenses) expMap[e.expense_category] = parseFloat(e.total);
    for (const e of allExp) allExpMap[e.expense_category] = parseFloat(e.total);

    const grossMonthly = components.length
      ? components.filter(c => c.component_type !== 'deduction').reduce((s, c) => s + parseFloat(c.monthly_amount), 0)
      : parseFloat(emp.basic_salary||0) + parseFloat(emp.housing_allowance||0) + parseFloat(emp.transport_allowance||0) + parseFloat(emp.other_allowance||0);

    const annualBonus = parseFloat(cb.annual_bonus||0) + parseFloat(cb.performance_incentive||0) + parseFloat(cb.air_ticket_allowance||0) + parseFloat(cb.other_annual_benefits||0);
    const monthlyEmployerCost = grossMonthly + parseFloat(cb.employer_pf_contribution||0);
    const totalInitialPaid  = Object.values(expMap).reduce((s, v) => s + v, 0);
    const totalInitialBudget = Object.values(allExpMap).reduce((s, v) => s + v, 0);
    const annualCost = monthlyEmployerCost * 12 + annualBonus + parseFloat(cb.gratuity_provision||0);

    res.json(successResponse({
      employee: { id: emp.id, full_name: emp.full_name, employee_code: emp.employee_code, department: emp.dept_name, designation: emp.designation, hire_date: emp.hire_date },
      expense_breakdown: {
        recruitment:        expMap['recruitment'] || 0,
        visa_immigration:   expMap['visa_immigration'] || 0,
        medical_insurance:  expMap['medical_insurance'] || 0,
        travel_mobilization:expMap['travel_mobilization'] || 0,
        initial_setup:      expMap['initial_setup'] || 0,
        other:              expMap['other'] || 0,
        total_paid:         parseFloat(totalInitialPaid.toFixed(2)),
        total_budget:       parseFloat(totalInitialBudget.toFixed(2)),
      },
      salary_breakdown: components.length ? components.map(c => ({ name: c.component_name, amount: parseFloat(c.monthly_amount) })) : [
        { name:'Basic Salary',       amount: parseFloat(emp.basic_salary||0) },
        { name:'Housing Allowance',  amount: parseFloat(emp.housing_allowance||0) },
        { name:'Transport Allowance',amount: parseFloat(emp.transport_allowance||0) },
        { name:'Other Allowance',    amount: parseFloat(emp.other_allowance||0) },
      ],
      gross_monthly_salary: parseFloat(grossMonthly.toFixed(2)),
      annual_benefits:      parseFloat(annualBonus.toFixed(2)),
      monthly_employer_cost:parseFloat(monthlyEmployerCost.toFixed(2)),
      annual_cost:          parseFloat(annualCost.toFixed(2)),
      first_year_total:     parseFloat((totalInitialPaid + annualCost).toFixed(2)),
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Document Expiry Alerts (org-wide) ─────────────────────────────────────────
exports.getExpiringDocuments = async (req, res) => {
  try {
    const { days = 90 } = req.query;
    const [rows] = await pool.query(
      `SELECT ed.*, e.full_name, e.employee_code, e.department_id, d.dept_name,
              DATEDIFF(ed.expiry_date, CURDATE()) AS days_to_expiry
       FROM employee_documents ed
       JOIN employees e ON e.id = ed.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE ed.expiry_date IS NOT NULL AND DATEDIFF(ed.expiry_date, CURDATE()) <= ?
       ORDER BY ed.expiry_date ASC`, [parseInt(days)]);
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Employee Profile Update (extended fields) ─────────────────────────────────
exports.updateProfileExtended = async (req, res) => {
  try {
    const { id } = req.params;
    const { passport_issue_date, passport_issuing_country, personal_email, permanent_address, employment_status, reporting_manager_id } = req.body;
    await pool.query(
      `UPDATE employees SET passport_issue_date=?,passport_issuing_country=?,personal_email=?,permanent_address=?,employment_status=?,reporting_manager_id=? WHERE id=?`,
      [toDate(passport_issue_date), passport_issuing_country||null, personal_email||null, permanent_address||null, employment_status||'active', reporting_manager_id||null, id]);
    res.json(successResponse(null, 'Profile extended fields saved'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
