const { pool } = require('../config/database');
const { successResponse, errorResponse } = require('../utils/helpers');
const path = require('path');
const fs   = require('fs');
const multer = require('multer');

// ── Photo storage ──────────────────────────────────────────────────────────────
const PHOTO_DIR = path.join(__dirname, '../../uploads/org-photos');
fs.mkdirSync(PHOTO_DIR, { recursive: true });

const photoStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, PHOTO_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `org_${req.params.id}_${Date.now()}${ext}`);
  },
});
const photoUpload = multer({
  storage: photoStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ['.jpg','.jpeg','.png','.gif','.webp'].includes(path.extname(file.originalname).toLowerCase())),
});
exports.photoUploadMiddleware = photoUpload.single('photo');

// ── Import (Excel) storage ─────────────────────────────────────────────────────
const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ['.xlsx','.xls'].includes(path.extname(file.originalname).toLowerCase())),
});
exports.importUploadMiddleware = importUpload.single('file');

// ── Helper: auto-generate next employee ID ─────────────────────────────────────
const nextEmpId = async () => {
  const [rows] = await pool.query(`SELECT employee_id FROM org_chart_nodes ORDER BY id DESC LIMIT 1`);
  if (!rows.length) return 'EMP-0001';
  const last = parseInt((rows[0].employee_id || '0').replace(/\D/g, '')) || 0;
  return `EMP-${String(last + 1).padStart(4, '0')}`;
};

// ── Helper: circular reference check ──────────────────────────────────────────
const hasCircular = async (nodeId, newManagerId) => {
  let checkId = parseInt(newManagerId);
  const visited = new Set([parseInt(nodeId)]);
  while (checkId) {
    if (visited.has(checkId)) return true;
    visited.add(checkId);
    const [rows] = await pool.query(`SELECT reporting_manager_id FROM org_chart_nodes WHERE id = ?`, [checkId]);
    checkId = rows.length ? rows[0].reporting_manager_id : null;
  }
  return false;
};

// ── GET /org-chart/nodes — flat list with manager name ─────────────────────────
exports.getNodes = async (req, res) => {
  try {
    const { dept, status, search } = req.query;
    let where = 'WHERE 1=1';
    const params = [];
    if (dept)   { where += ' AND n.department = ?';                                      params.push(dept); }
    if (status) { where += ' AND n.employee_status = ?';                                 params.push(status); }
    if (search) {
      where += ' AND (n.employee_name LIKE ? OR n.employee_id LIKE ? OR n.designation LIKE ? OR n.department LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }
    const [rows] = await pool.query(`
      SELECT n.*,
             m.employee_name  AS manager_name,
             m.designation    AS manager_designation,
             m.employee_id    AS manager_emp_id,
             (SELECT COUNT(*) FROM org_chart_nodes WHERE reporting_manager_id = n.id) AS direct_reports
      FROM org_chart_nodes n
      LEFT JOIN org_chart_nodes m ON n.reporting_manager_id = m.id
      ${where}
      ORDER BY n.sort_order, n.employee_name
    `, params);
    successResponse(res, rows);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── GET /org-chart/tree — recursive tree ───────────────────────────────────────
exports.getTree = async (req, res) => {
  try {
    const { showInactive } = req.query;
    const filter = showInactive === '1' ? '' : "WHERE employee_status = 'active'";
    const [rows] = await pool.query(`
      SELECT id, employee_id, employee_name, designation, department,
             employee_photo, email, contact_number, reporting_manager_id, employee_status
      FROM org_chart_nodes ${filter}
      ORDER BY sort_order, employee_name
    `);
    const map = {};
    const roots = [];
    for (const r of rows) map[r.id] = { ...r, children: [] };
    for (const r of rows) {
      if (r.reporting_manager_id && map[r.reporting_manager_id]) {
        map[r.reporting_manager_id].children.push(map[r.id]);
      } else {
        roots.push(map[r.id]);
      }
    }
    successResponse(res, roots);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── GET /org-chart/departments ─────────────────────────────────────────────────
exports.getDepartments = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT DISTINCT department FROM org_chart_nodes WHERE department IS NOT NULL ORDER BY department`);
    successResponse(res, rows.map(r => r.department));
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── GET /org-chart/hr-employees ───────────────────────────────────────────────
exports.getHREmployees = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT e.id, e.employee_code, e.full_name, e.designation, d.dept_name AS department,
             e.email, e.mobile, e.photo_url, e.employment_status
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE e.employment_status = 'active'
      ORDER BY e.full_name
    `);
    successResponse(res, rows);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── POST /org-chart/nodes/:id/sync — re-pull data from linked HR employee ─────
exports.syncNodeFromHR = async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query(`SELECT * FROM org_chart_nodes WHERE id = ?`, [id]);
    if (!existing.length) return errorResponse(res, 'Node not found', 404);
    if (!existing[0].hr_employee_id) return errorResponse(res, 'This node is not linked to an HR employee', 400);

    const [hr] = await pool.query(`
      SELECT e.employee_code, e.full_name, e.designation, d.dept_name AS department,
             e.email, e.mobile, e.photo_url, e.employment_status
      FROM employees e
      LEFT JOIN departments d ON e.department_id = d.id
      WHERE e.id = ?
    `, [existing[0].hr_employee_id]);
    if (!hr.length) return errorResponse(res, 'Linked HR employee not found', 404);
    const emp = hr[0];

    const fields = ['employee_id=?','employee_name=?','designation=?','department=?','email=?','contact_number=?','employee_status=?'];
    const params = [emp.employee_code, emp.full_name, emp.designation||null, emp.department||null, emp.email||null, emp.mobile||null, emp.employment_status==='active'?'active':'inactive'];
    if (emp.photo_url) { fields.push('employee_photo=?'); params.push(emp.photo_url); }
    params.push(id);

    await pool.query(`UPDATE org_chart_nodes SET ${fields.join(',')} WHERE id=?`, params);
    const [updated] = await pool.query(`SELECT n.*, m.employee_name AS manager_name FROM org_chart_nodes n LEFT JOIN org_chart_nodes m ON n.reporting_manager_id=m.id WHERE n.id=?`, [id]);
    successResponse(res, updated[0], `${emp.full_name} synced from HR`);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── POST /org-chart/sync-all — sync all HR-linked nodes ──────────────────────
exports.syncAllFromHR = async (req, res) => {
  try {
    const [linked] = await pool.query(`SELECT * FROM org_chart_nodes WHERE hr_employee_id IS NOT NULL`);
    if (!linked.length) return successResponse(res, { synced: 0 }, 'No linked employees to sync');

    let synced = 0;
    for (const node of linked) {
      const [hr] = await pool.query(`
        SELECT e.employee_code, e.full_name, e.designation, d.dept_name AS department,
               e.email, e.mobile, e.photo_url, e.employment_status
        FROM employees e LEFT JOIN departments d ON e.department_id=d.id WHERE e.id=?
      `, [node.hr_employee_id]);
      if (!hr.length) continue;
      const emp = hr[0];
      const fields = ['employee_id=?','employee_name=?','designation=?','department=?','email=?','contact_number=?','employee_status=?'];
      const params = [emp.employee_code, emp.full_name, emp.designation||null, emp.department||null, emp.email||null, emp.mobile||null, emp.employment_status==='active'?'active':'inactive'];
      if (emp.photo_url) { fields.push('employee_photo=?'); params.push(emp.photo_url); }
      params.push(node.id);
      await pool.query(`UPDATE org_chart_nodes SET ${fields.join(',')} WHERE id=?`, params);
      synced++;
    }
    successResponse(res, { synced }, `${synced} employee(s) synced from HR`);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── POST /org-chart/nodes ──────────────────────────────────────────────────────
exports.createNode = async (req, res) => {
  try {
    let { employee_id, employee_name, designation, department, email, contact_number, reporting_manager_id, employee_status, sort_order, hr_employee_id } = req.body;

    // Auto-fill from HR employee if linked
    let hrPhoto = null;
    if (hr_employee_id) {
      const [hr] = await pool.query(`
        SELECT e.employee_code, e.full_name, e.designation, d.dept_name AS department,
               e.email, e.mobile, e.photo_url
        FROM employees e LEFT JOIN departments d ON e.department_id=d.id WHERE e.id=?
      `, [hr_employee_id]);
      if (hr.length) {
        const emp = hr[0];
        employee_id   = employee_id?.trim()  || emp.employee_code;
        employee_name = employee_name?.trim() || emp.full_name;
        designation   = designation   || emp.designation;
        department    = department    || emp.department;
        email         = email         || emp.email;
        contact_number= contact_number|| emp.mobile;
        hrPhoto       = emp.photo_url;
      }
    }

    if (!employee_name?.trim()) return errorResponse(res, 'Employee name is required', 400);
    const empId = employee_id?.trim() || await nextEmpId();

    const [dup] = await pool.query(`SELECT id FROM org_chart_nodes WHERE employee_id = ?`, [empId]);
    if (dup.length) return errorResponse(res, `Employee ID "${empId}" already exists`, 400);

    if (reporting_manager_id) {
      const [mgr] = await pool.query(`SELECT id FROM org_chart_nodes WHERE id = ?`, [reporting_manager_id]);
      if (!mgr.length) return errorResponse(res, 'Selected reporting manager not found', 400);
    }

    const [result] = await pool.query(`
      INSERT INTO org_chart_nodes (employee_id, employee_name, designation, department, email, contact_number, hr_employee_id, employee_photo, reporting_manager_id, employee_status, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [empId, employee_name.trim(), designation||null, department||null, email||null, contact_number||null, hr_employee_id||null, hrPhoto, reporting_manager_id||null, employee_status||'active', sort_order||0]);

    const [created] = await pool.query(`
      SELECT n.*, m.employee_name AS manager_name FROM org_chart_nodes n
      LEFT JOIN org_chart_nodes m ON n.reporting_manager_id = m.id
      WHERE n.id = ?
    `, [result.insertId]);
    successResponse(res, created[0], 'Employee added to org chart', 201);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── PUT /org-chart/nodes/:id ───────────────────────────────────────────────────
exports.updateNode = async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query(`SELECT * FROM org_chart_nodes WHERE id = ?`, [id]);
    if (!existing.length) return errorResponse(res, 'Employee not found', 404);
    const cur = existing[0];

    let { employee_id, employee_name, designation, department, email, contact_number, reporting_manager_id, employee_status, sort_order } = req.body;

    // Self-reference check
    if (reporting_manager_id && parseInt(reporting_manager_id) === parseInt(id)) {
      return errorResponse(res, 'An employee cannot report to themselves', 400);
    }

    // Circular reference check
    if (reporting_manager_id && parseInt(reporting_manager_id) !== (cur.reporting_manager_id || 0)) {
      if (await hasCircular(id, reporting_manager_id)) {
        return errorResponse(res, 'This assignment creates a circular reporting relationship', 400);
      }
    }

    // Duplicate ID check
    const newEmpId = employee_id?.trim() || cur.employee_id;
    if (newEmpId !== cur.employee_id) {
      const [dup] = await pool.query(`SELECT id FROM org_chart_nodes WHERE employee_id = ? AND id != ?`, [newEmpId, id]);
      if (dup.length) return errorResponse(res, `Employee ID "${newEmpId}" already exists`, 400);
    }

    const mgr       = reporting_manager_id !== undefined ? (reporting_manager_id || null) : cur.reporting_manager_id;
    const newHrId   = req.body.hr_employee_id !== undefined ? (req.body.hr_employee_id || null) : cur.hr_employee_id;

    await pool.query(`
      UPDATE org_chart_nodes SET
        employee_id = ?, employee_name = ?, designation = ?, department = ?,
        email = ?, contact_number = ?, hr_employee_id = ?, reporting_manager_id = ?, employee_status = ?, sort_order = ?
      WHERE id = ?
    `, [
      newEmpId, (employee_name||cur.employee_name).trim(), designation ?? cur.designation,
      department ?? cur.department, email ?? cur.email, contact_number ?? cur.contact_number,
      newHrId, mgr, employee_status || cur.employee_status, sort_order ?? cur.sort_order, id,
    ]);

    const [updated] = await pool.query(`
      SELECT n.*, m.employee_name AS manager_name FROM org_chart_nodes n
      LEFT JOIN org_chart_nodes m ON n.reporting_manager_id = m.id WHERE n.id = ?
    `, [id]);
    successResponse(res, updated[0], 'Employee updated');
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── DELETE /org-chart/nodes/:id ───────────────────────────────────────────────
exports.deleteNode = async (req, res) => {
  try {
    const { id } = req.params;
    const { reassign_to } = req.query;

    const [existing] = await pool.query(`SELECT * FROM org_chart_nodes WHERE id = ?`, [id]);
    if (!existing.length) return errorResponse(res, 'Employee not found', 404);

    const [subs] = await pool.query(`SELECT id, employee_name FROM org_chart_nodes WHERE reporting_manager_id = ?`, [id]);

    if (subs.length && reassign_to === undefined) {
      return errorResponse(res, `This employee has ${subs.length} direct report(s). Provide reassign_to query param (use 0 to make them top-level).`, 409);
    }

    if (subs.length) {
      const newMgr = reassign_to && parseInt(reassign_to) > 0 ? parseInt(reassign_to) : null;
      await pool.query(`UPDATE org_chart_nodes SET reporting_manager_id = ? WHERE reporting_manager_id = ?`, [newMgr, id]);
    }

    if (existing[0].employee_photo) {
      const f = path.join(PHOTO_DIR, path.basename(existing[0].employee_photo));
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    await pool.query(`DELETE FROM org_chart_nodes WHERE id = ?`, [id]);
    successResponse(res, { reassigned: subs.length }, 'Employee deleted');
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── PATCH /org-chart/nodes/:id/status ─────────────────────────────────────────
exports.toggleStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['active','inactive'].includes(status)) return errorResponse(res, 'Invalid status', 400);
    await pool.query(`UPDATE org_chart_nodes SET employee_status = ? WHERE id = ?`, [status, id]);
    successResponse(res, { status }, 'Status updated');
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── POST /org-chart/nodes/:id/photo ──────────────────────────────────────────
exports.uploadPhoto = async (req, res) => {
  try {
    const { id } = req.params;
    if (!req.file) return errorResponse(res, 'No photo uploaded', 400);
    const [existing] = await pool.query(`SELECT employee_photo FROM org_chart_nodes WHERE id = ?`, [id]);
    if (!existing.length) return errorResponse(res, 'Employee not found', 404);

    if (existing[0].employee_photo) {
      const old = path.join(PHOTO_DIR, path.basename(existing[0].employee_photo));
      if (fs.existsSync(old)) fs.unlinkSync(old);
    }

    const photoUrl = `/uploads/org-photos/${req.file.filename}`;
    await pool.query(`UPDATE org_chart_nodes SET employee_photo = ? WHERE id = ?`, [photoUrl, id]);
    successResponse(res, { photo_url: photoUrl }, 'Photo uploaded');
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── GET /org-chart/nodes/:id/photo ────────────────────────────────────────────
exports.getPhoto = async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await pool.query(`SELECT employee_photo FROM org_chart_nodes WHERE id = ?`, [id]);
    if (!rows.length || !rows[0].employee_photo) return res.status(404).json({ success: false, message: 'No photo' });
    const fp = path.join(PHOTO_DIR, path.basename(rows[0].employee_photo));
    if (!fs.existsSync(fp)) return res.status(404).json({ success: false, message: 'Photo file missing' });
    res.sendFile(fp);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── POST /org-chart/import ────────────────────────────────────────────────────
exports.importExcel = async (req, res) => {
  try {
    if (!req.file) return errorResponse(res, 'No file uploaded', 400);
    const xlsx = require('xlsx');
    const wb   = xlsx.read(req.file.buffer, { type: 'buffer' });
    const ws   = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' });

    let created = 0, updated = 0;

    for (const row of rows) {
      const empId = String(row['Employee ID'] || row['employee_id'] || '').trim();
      const name  = String(row['Employee Name'] || row['employee_name'] || '').trim();
      if (!name) continue;

      const data = {
        employee_name:   name,
        designation:     String(row['Designation']    || '').trim() || null,
        department:      String(row['Department']     || '').trim() || null,
        email:           String(row['Email']          || '').trim() || null,
        contact_number:  String(row['Contact Number'] || row['Contact'] || '').trim() || null,
        employee_status: String(row['Status']         || 'active').toLowerCase() || 'active',
      };

      if (empId) {
        const [ex] = await pool.query(`SELECT id FROM org_chart_nodes WHERE employee_id = ?`, [empId]);
        if (ex.length) {
          await pool.query(`UPDATE org_chart_nodes SET employee_name=?, designation=?, department=?, email=?, contact_number=?, employee_status=? WHERE employee_id=?`,
            [data.employee_name, data.designation, data.department, data.email, data.contact_number, data.employee_status, empId]);
          updated++;
        } else {
          await pool.query(`INSERT INTO org_chart_nodes (employee_id,employee_name,designation,department,email,contact_number,employee_status) VALUES (?,?,?,?,?,?,?)`,
            [empId, data.employee_name, data.designation, data.department, data.email, data.contact_number, data.employee_status]);
          created++;
        }
      } else {
        const autoId = await nextEmpId();
        await pool.query(`INSERT INTO org_chart_nodes (employee_id,employee_name,designation,department,email,contact_number,employee_status) VALUES (?,?,?,?,?,?,?)`,
          [autoId, data.employee_name, data.designation, data.department, data.email, data.contact_number, data.employee_status]);
        created++;
      }
    }
    successResponse(res, { created, updated }, `Imported: ${created} created, ${updated} updated`);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── GET /org-chart/export ─────────────────────────────────────────────────────
exports.exportExcel = async (req, res) => {
  try {
    const xlsx = require('xlsx');
    const [rows] = await pool.query(`
      SELECT n.employee_id, n.employee_name, n.designation, n.department,
             n.email, n.contact_number, n.employee_status,
             m.employee_name AS reporting_manager, m.employee_id AS manager_id
      FROM org_chart_nodes n
      LEFT JOIN org_chart_nodes m ON n.reporting_manager_id = m.id
      ORDER BY n.sort_order, n.employee_name
    `);
    const wsData = [
      ['RSP EXIM — Organization Chart Export'],
      [],
      ['Employee ID','Employee Name','Designation','Department','Email','Contact Number','Reporting Manager','Manager ID','Status'],
      ...rows.map(r => [r.employee_id, r.employee_name, r.designation||'', r.department||'', r.email||'', r.contact_number||'', r.reporting_manager||'', r.manager_id||'', r.employee_status]),
    ];
    const ws = xlsx.utils.aoa_to_sheet(wsData);
    ws['!cols'] = [{wch:12},{wch:25},{wch:25},{wch:20},{wch:30},{wch:15},{wch:25},{wch:12},{wch:10}];
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, ws, 'Org Chart');
    const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="OrgChart_Export.xlsx"');
    res.send(buf);
  } catch (err) { errorResponse(res, err.message, 500); }
};

// ── GET /org-chart/template ───────────────────────────────────────────────────
exports.downloadTemplate = async (req, res) => {
  try {
    const xlsx = require('xlsx');
    const wsData = [
      ['Employee ID', 'Employee Name', 'Designation', 'Department', 'Email', 'Contact Number', 'Status'],
      ['EMP-0001', 'General Manager', 'General Manager', 'Management', 'gm@company.com', '+971-50-0000001', 'active'],
      ['EMP-0002', 'HR Manager', 'HR Manager', 'HR', 'hr@company.com', '+971-50-0000002', 'active'],
      ['', 'Enter More Employees Here...', '', '', '', '', ''],
    ];
    const ws = xlsx.utils.aoa_to_sheet(wsData);
    ws['!cols'] = [{wch:12},{wch:25},{wch:25},{wch:20},{wch:30},{wch:15},{wch:10}];
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, ws, 'Org Chart Template');
    const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="OrgChart_Import_Template.xlsx"');
    res.send(buf);
  } catch (err) { errorResponse(res, err.message, 500); }
};
