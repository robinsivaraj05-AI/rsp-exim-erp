const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ── Helpers ────────────────────────────────────────────────────────────────────

const _recalcEstimation = async (conn, estimationId) => {
  const [[{ total_manpower_cost }]] = await conn.query(
    'SELECT COALESCE(SUM(total_cost),0) AS total_manpower_cost FROM estimation_manpower_items WHERE estimation_id=?', [estimationId]);
  const [catTotals] = await conn.query(
    'SELECT category_code, COALESCE(SUM(total_cost),0) AS cat_total FROM estimation_line_items WHERE estimation_id=? GROUP BY category_code', [estimationId]);
  const catMap = {};
  catTotals.forEach(r => { catMap[r.category_code] = parseFloat(r.cat_total); });
  const total_transportation_cost = catMap['transportation'] || 0;
  const total_food_cost            = catMap['food'] || 0;
  const total_accommodation_cost   = catMap['accommodation'] || 0;
  const total_material_cost        = catMap['materials'] || 0;
  const total_equipment_cost       = catMap['equipment'] || 0;
  const total_other_cost           = Object.entries(catMap)
    .filter(([k]) => !['transportation','food','accommodation','materials','equipment'].includes(k))
    .reduce((s,[,v]) => s + v, 0);
  const [[cfg]] = await conn.query('SELECT markup_type, markup_percentage, contingency_percentage, overhead_percentage, vat_percentage, apply_vat FROM project_estimations WHERE id=?', [estimationId]);
  const direct_cost = parseFloat(total_manpower_cost) + total_transportation_cost + total_food_cost + total_accommodation_cost + total_material_cost + total_equipment_cost + total_other_cost;
  const contingency_amount = direct_cost * (parseFloat(cfg.contingency_percentage||0)/100);
  const overhead_amount    = direct_cost * (parseFloat(cfg.overhead_percentage||0)/100);
  const total_estimated_cost = direct_cost + contingency_amount + overhead_amount;
  let profit_amount, selling_price;
  const mp = parseFloat(cfg.markup_percentage||0);
  if (cfg.markup_type === 'target_margin') {
    selling_price  = mp > 0 && mp < 100 ? total_estimated_cost / (1 - mp/100) : total_estimated_cost;
    profit_amount  = selling_price - total_estimated_cost;
  } else {
    profit_amount  = total_estimated_cost * (mp/100);
    selling_price  = total_estimated_cost + profit_amount;
  }
  const vat_amount = cfg.apply_vat ? selling_price * (parseFloat(cfg.vat_percentage||5)/100) : 0;
  const final_quotation_amount = selling_price + vat_amount;
  await conn.query(`UPDATE project_estimations SET
    total_manpower_cost=?, total_transportation_cost=?, total_food_cost=?,
    total_accommodation_cost=?, total_material_cost=?, total_equipment_cost=?,
    total_other_cost=?, direct_cost=?, contingency_amount=?, overhead_amount=?,
    total_estimated_cost=?, profit_amount=?, selling_price=?, vat_amount=?,
    final_quotation_amount=? WHERE id=?`,
    [total_manpower_cost, total_transportation_cost, total_food_cost, total_accommodation_cost,
     total_material_cost, total_equipment_cost, total_other_cost, direct_cost,
     contingency_amount, overhead_amount, total_estimated_cost, profit_amount,
     selling_price, vat_amount, final_quotation_amount, estimationId]);
  return { direct_cost, total_estimated_cost, selling_price, vat_amount, final_quotation_amount };
};

// ── Project Categories ─────────────────────────────────────────────────────────

exports.getProjectCategories = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM project_categories WHERE is_active=1 ORDER BY sort_order, category_name');
    res.json(successResponse({ data: rows }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createProjectCategory = async (req, res) => {
  try {
    const { category_name, category_code, description, sort_order = 0 } = req.body;
    if (!category_name || !category_code) return res.status(400).json(errorResponse('Category name and code are required'));
    const [r] = await pool.query('INSERT INTO project_categories (category_name,category_code,description,sort_order) VALUES (?,?,?,?)',
      [category_name, category_code.toUpperCase(), description||null, sort_order]);
    res.status(201).json(successResponse({ id: r.insertId }, 'Category created'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Projects ───────────────────────────────────────────────────────────────────

exports.getProjects = async (req, res) => {
  try {
    const { status = '', search = '', page = 1, limit = 50 } = req.query;
    const offset = (parseInt(page)-1) * parseInt(limit);
    let where = [], params = [];
    if (status) { where.push('p.status=?'); params.push(status); }
    if (search) { where.push('(p.project_number LIKE ? OR p.project_name LIKE ? OR c.company_name LIKE ?)'); params.push(`%${search}%`,`%${search}%`,`%${search}%`); }
    const wc = where.length ? 'WHERE '+where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM projects p LEFT JOIN customers c ON c.id=p.customer_id ${wc}`, params);
    const [rows] = await pool.query(`
      SELECT p.*, c.company_name AS customer_name, pc.category_name,
             e.full_name AS project_manager_name,
             pe.total_estimated_cost, pe.final_quotation_amount, pe.status AS estimation_status,
             pq.quotation_number, pq.total_amount AS quotation_total, pq.status AS quotation_status
      FROM projects p
      LEFT JOIN customers c     ON c.id = p.customer_id
      LEFT JOIN project_categories pc ON pc.id = p.project_category_id
      LEFT JOIN employees e     ON e.id = p.project_manager_id
      LEFT JOIN project_estimations pe ON pe.project_id = p.id
      LEFT JOIN project_quotations pq  ON pq.id = p.accepted_quotation_id
      ${wc} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getProjectById = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT p.*, c.company_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
             c.address_line1 AS customer_address, pc.category_name,
             e.full_name AS project_manager_name, e.designation AS project_manager_designation
      FROM projects p
      LEFT JOIN customers c     ON c.id = p.customer_id
      LEFT JOIN project_categories pc ON pc.id = p.project_category_id
      LEFT JOIN employees e     ON e.id = p.project_manager_id
      WHERE p.id=?`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Project not found'));
    res.json(successResponse(rows[0]));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createProject = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { project_name, customer_id, site_location, project_category_id, scope_of_work,
            project_manager_id, planned_start_date, estimated_end_date, total_working_days,
            working_hours_per_day=8, holidays_non_working=0, project_description, project_exclusions } = req.body;
    if (!project_name) return res.status(400).json(errorResponse('Project name is required'));
    const project_number = await generateDocNumber(conn, 'PROJ');
    const [r] = await conn.query(`INSERT INTO projects (project_number,project_name,customer_id,site_location,project_category_id,
      scope_of_work,project_manager_id,planned_start_date,estimated_end_date,total_working_days,
      working_hours_per_day,holidays_non_working,project_description,project_exclusions,created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [project_number, project_name, customer_id||null, site_location||null, project_category_id||null,
       scope_of_work||null, project_manager_id||null, planned_start_date||null, estimated_end_date||null,
       total_working_days||0, working_hours_per_day, holidays_non_working, project_description||null,
       project_exclusions||null, req.user.id]);
    const projectId = r.insertId;
    // Auto-create estimation record
    const estimation_number = await generateDocNumber(conn, 'PEST');
    await conn.query(`INSERT INTO project_estimations (project_id, estimation_number, created_by) VALUES (?,?,?)`,
      [projectId, estimation_number, req.user.id]);
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'projects', record_id: projectId, new_values: { project_number, project_name } });
    await conn.commit();
    res.status(201).json(successResponse({ id: projectId, project_number }, 'Project created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateProject = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { project_name, customer_id, site_location, project_category_id, scope_of_work,
            project_manager_id, planned_start_date, estimated_end_date, total_working_days,
            working_hours_per_day, holidays_non_working, project_description, project_exclusions,
            actual_start_date, actual_end_date, completion_percentage } = req.body;
    await conn.query(`UPDATE projects SET project_name=?,customer_id=?,site_location=?,project_category_id=?,
      scope_of_work=?,project_manager_id=?,planned_start_date=?,estimated_end_date=?,total_working_days=?,
      working_hours_per_day=?,holidays_non_working=?,project_description=?,project_exclusions=?,
      actual_start_date=?,actual_end_date=?,completion_percentage=? WHERE id=?`,
      [project_name, customer_id||null, site_location||null, project_category_id||null,
       scope_of_work||null, project_manager_id||null, planned_start_date||null, estimated_end_date||null,
       total_working_days||0, working_hours_per_day||8, holidays_non_working||0,
       project_description||null, project_exclusions||null, actual_start_date||null,
       actual_end_date||null, completion_percentage||0, req.params.id]);
    // Auto-recalculate all per-day line items when working days change
    if (total_working_days) {
      const newDays = parseFloat(total_working_days) || 1;
      const [[est]] = await conn.query('SELECT id FROM project_estimations WHERE project_id=? AND status != ? ORDER BY version DESC LIMIT 1', [req.params.id, 'approved']);
      if (est) {
        await conn.query(`UPDATE estimation_line_items SET total_cost = quantity * unit_rate * ? WHERE estimation_id=? AND is_per_day=1`, [newDays, est.id]);
        await _recalcEstimation(conn, est.id);
      }
    }
    await conn.commit();
    res.json(successResponse(null, 'Project updated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deleteProject = async (req, res) => {
  try {
    const [[p]] = await pool.query('SELECT status FROM projects WHERE id=?', [req.params.id]);
    if (!p) return res.status(404).json(errorResponse('Project not found'));
    if (!['estimation','quotation'].includes(p.status)) return res.status(400).json(errorResponse('Only estimation/quotation phase projects can be deleted'));
    await pool.query('DELETE FROM projects WHERE id=?', [req.params.id]);
    res.json(successResponse(null, 'Project deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Estimation ─────────────────────────────────────────────────────────────────

exports.getEstimation = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT pe.*, p.project_name, p.project_number FROM project_estimations pe
      JOIN projects p ON p.id=pe.project_id WHERE pe.project_id=? ORDER BY pe.version DESC LIMIT 1`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Estimation not found'));
    const est = rows[0];
    const [manpower] = await pool.query(`SELECT em.*, e.full_name AS employee_name, e.basic_salary, e.employee_code FROM estimation_manpower_items em LEFT JOIN employees e ON e.id=em.employee_id WHERE em.estimation_id=? ORDER BY em.sort_order, em.id`, [est.id]);
    const [items] = await pool.query('SELECT * FROM estimation_line_items WHERE estimation_id=? ORDER BY category_code, sort_order, id', [est.id]);
    res.json(successResponse({ ...est, manpower_items: manpower, line_items: items }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateEstimationConfig = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { markup_type, markup_percentage, contingency_percentage, overhead_percentage, vat_percentage, apply_vat } = req.body;
    const [[est]] = await conn.query('SELECT id FROM project_estimations WHERE project_id=? ORDER BY version DESC LIMIT 1', [req.params.id]);
    if (!est) return res.status(404).json(errorResponse('Estimation not found'));
    if (est.status === 'approved') return res.status(400).json(errorResponse('Cannot edit an approved estimation'));
    await conn.query(`UPDATE project_estimations SET markup_type=?,markup_percentage=?,contingency_percentage=?,overhead_percentage=?,vat_percentage=?,apply_vat=? WHERE id=?`,
      [markup_type||'markup_on_cost', markup_percentage||0, contingency_percentage||0, overhead_percentage||0, vat_percentage||5, apply_vat?1:0, est.id]);
    const totals = await _recalcEstimation(conn, est.id);
    await conn.commit();
    res.json(successResponse(totals, 'Estimation config updated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// Manpower items
exports.addManpowerItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[est]] = await conn.query('SELECT id,status FROM project_estimations WHERE project_id=? ORDER BY version DESC LIMIT 1', [req.params.id]);
    if (!est) return res.status(404).json(errorResponse('Estimation not found'));
    if (est.status === 'approved') return res.status(400).json(errorResponse('Cannot edit approved estimation'));
    const { designation, employee_id, quantity=1, working_days=0, hours_per_day=8, daily_rate=0, notes } = req.body;
    if (!designation) return res.status(400).json(errorResponse('Designation is required'));
    // If employee linked, pull their daily rate
    let effectiveDailyRate = parseFloat(daily_rate);
    let hourly_rate = 0;
    if (employee_id) {
      const [[emp]] = await conn.query('SELECT basic_salary,housing_allowance,transport_allowance,other_allowance FROM employees WHERE id=?', [employee_id]);
      if (emp) {
        const monthlyGross = parseFloat(emp.basic_salary||0) + parseFloat(emp.housing_allowance||0) + parseFloat(emp.transport_allowance||0) + parseFloat(emp.other_allowance||0);
        effectiveDailyRate = effectiveDailyRate || (monthlyGross / 26);
        hourly_rate = effectiveDailyRate / (parseFloat(hours_per_day)||8);
      }
    } else {
      hourly_rate = effectiveDailyRate / (parseFloat(hours_per_day)||8);
    }
    const total_cost = effectiveDailyRate * parseInt(quantity) * parseInt(working_days);
    const [[{maxSort}]] = await conn.query('SELECT COALESCE(MAX(sort_order),0) AS maxSort FROM estimation_manpower_items WHERE estimation_id=?', [est.id]);
    const [r] = await conn.query(`INSERT INTO estimation_manpower_items (estimation_id,designation,employee_id,quantity,working_days,hours_per_day,daily_rate,hourly_rate,total_cost,notes,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [est.id, designation, employee_id||null, quantity, working_days, hours_per_day, effectiveDailyRate, hourly_rate, total_cost, notes||null, maxSort+1]);
    await _recalcEstimation(conn, est.id);
    await conn.commit();
    res.status(201).json(successResponse({ id: r.insertId, total_cost }, 'Manpower item added'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateManpowerItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { designation, employee_id, quantity=1, working_days=0, hours_per_day=8, daily_rate=0, notes } = req.body;
    const [[item]] = await conn.query('SELECT estimation_id FROM estimation_manpower_items WHERE id=?', [req.params.itemId]);
    if (!item) return res.status(404).json(errorResponse('Item not found'));
    let effectiveDailyRate = parseFloat(daily_rate);
    let hourly_rate = effectiveDailyRate / (parseFloat(hours_per_day)||8);
    const total_cost = effectiveDailyRate * parseInt(quantity) * parseInt(working_days);
    await conn.query(`UPDATE estimation_manpower_items SET designation=?,employee_id=?,quantity=?,working_days=?,hours_per_day=?,daily_rate=?,hourly_rate=?,total_cost=?,notes=? WHERE id=?`,
      [designation, employee_id||null, quantity, working_days, hours_per_day, effectiveDailyRate, hourly_rate, total_cost, notes||null, req.params.itemId]);
    await _recalcEstimation(conn, item.estimation_id);
    await conn.commit();
    res.json(successResponse({ total_cost }, 'Item updated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deleteManpowerItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[item]] = await conn.query('SELECT estimation_id FROM estimation_manpower_items WHERE id=?', [req.params.itemId]);
    if (!item) return res.status(404).json(errorResponse('Item not found'));
    await conn.query('DELETE FROM estimation_manpower_items WHERE id=?', [req.params.itemId]);
    await _recalcEstimation(conn, item.estimation_id);
    await conn.commit();
    res.json(successResponse(null, 'Item deleted'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// General line items
exports.addLineItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[est]] = await conn.query('SELECT id,status,project_id FROM project_estimations WHERE project_id=? ORDER BY version DESC LIMIT 1', [req.params.id]);
    if (!est) return res.status(404).json(errorResponse('Estimation not found'));
    if (est.status === 'approved') return res.status(400).json(errorResponse('Cannot edit approved estimation'));
    const { category_code, sub_category, description, quantity=1, unit, unit_rate=0, notes, is_per_day=0 } = req.body;
    if (!category_code || !description) return res.status(400).json(errorResponse('Category and description required'));
    const [[proj]] = await conn.query('SELECT total_working_days FROM projects WHERE id=?', [est.project_id]);
    const days = is_per_day ? (parseFloat(proj?.total_working_days) || 1) : 1;
    const total_cost = parseFloat(quantity) * parseFloat(unit_rate) * days;
    const [[{maxSort}]] = await conn.query('SELECT COALESCE(MAX(sort_order),0) AS maxSort FROM estimation_line_items WHERE estimation_id=? AND category_code=?', [est.id, category_code]);
    const [r] = await conn.query('INSERT INTO estimation_line_items (estimation_id,category_code,sub_category,description,quantity,unit,unit_rate,is_per_day,total_cost,notes,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      [est.id, category_code, sub_category||null, description, quantity, unit||null, unit_rate, is_per_day?1:0, total_cost, notes||null, maxSort+1]);
    await _recalcEstimation(conn, est.id);
    await conn.commit();
    res.status(201).json(successResponse({ id: r.insertId, total_cost, is_per_day: is_per_day?1:0 }, 'Item added'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateLineItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[item]] = await conn.query('SELECT eli.estimation_id, pe.project_id FROM estimation_line_items eli JOIN project_estimations pe ON pe.id=eli.estimation_id WHERE eli.id=?', [req.params.itemId]);
    if (!item) return res.status(404).json(errorResponse('Item not found'));
    const { category_code, sub_category, description, quantity=1, unit, unit_rate=0, notes, is_per_day=0 } = req.body;
    const [[proj]] = await conn.query('SELECT total_working_days FROM projects WHERE id=?', [item.project_id]);
    const days = is_per_day ? (parseFloat(proj?.total_working_days) || 1) : 1;
    const total_cost = parseFloat(quantity) * parseFloat(unit_rate) * days;
    await conn.query('UPDATE estimation_line_items SET category_code=?,sub_category=?,description=?,quantity=?,unit=?,unit_rate=?,is_per_day=?,total_cost=?,notes=? WHERE id=?',
      [category_code, sub_category||null, description, quantity, unit||null, unit_rate, is_per_day?1:0, total_cost, notes||null, req.params.itemId]);
    await _recalcEstimation(conn, item.estimation_id);
    await conn.commit();
    res.json(successResponse({ total_cost, is_per_day: is_per_day?1:0 }, 'Item updated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deleteLineItem = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[item]] = await conn.query('SELECT estimation_id FROM estimation_line_items WHERE id=?', [req.params.itemId]);
    if (!item) return res.status(404).json(errorResponse('Item not found'));
    await conn.query('DELETE FROM estimation_line_items WHERE id=?', [req.params.itemId]);
    await _recalcEstimation(conn, item.estimation_id);
    await conn.commit();
    res.json(successResponse(null, 'Item deleted'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.approveEstimation = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[est]] = await conn.query('SELECT id,status,project_id FROM project_estimations WHERE project_id=? ORDER BY version DESC LIMIT 1', [req.params.id]);
    if (!est) return res.status(404).json(errorResponse('Estimation not found'));
    if (est.status === 'approved') return res.status(400).json(errorResponse('Already approved'));
    const { action, notes } = req.body; // action: 'approve' | 'reject'
    const newStatus = action === 'approve' ? 'approved' : 'rejected';
    await conn.query('UPDATE project_estimations SET status=?,approved_by=?,review_notes=? WHERE id=?',
      [newStatus, req.user.id, notes||null, est.id]);
    if (newStatus === 'approved') {
      await conn.query("UPDATE projects SET status='quotation' WHERE id=?", [est.project_id]);
    }
    await conn.commit();
    res.json(successResponse(null, `Estimation ${newStatus}`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Quotations ─────────────────────────────────────────────────────────────────

exports.getQuotations = async (req, res) => {
  try {
    const { status='', page=1, limit=50 } = req.query;
    let where = [], params = [];
    if (status) { where.push('pq.status=?'); params.push(status); }
    const wc = where.length ? 'WHERE '+where.join(' AND ') : '';
    const [[{total}]] = await pool.query(`SELECT COUNT(*) AS total FROM project_quotations pq ${wc}`, params);
    const [rows] = await pool.query(`SELECT pq.*, p.project_name, p.project_number, c.company_name AS customer_name
      FROM project_quotations pq
      JOIN projects p ON p.id=pq.project_id
      LEFT JOIN customers c ON c.id=pq.customer_id
      ${wc} ORDER BY pq.created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), (parseInt(page)-1)*parseInt(limit)]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getProjectQuotations = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT pq.*, c.company_name AS customer_name
      FROM project_quotations pq LEFT JOIN customers c ON c.id=pq.customer_id
      WHERE pq.project_id=? ORDER BY pq.revision_number DESC`, [req.params.id]);
    res.json(successResponse({ data: rows }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.generateQuotation = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[p]] = await conn.query(`SELECT p.*, c.company_name, c.email AS cust_email, c.phone AS cust_phone, c.address_line1 AS cust_address FROM projects p LEFT JOIN customers c ON c.id=p.customer_id WHERE p.id=?`, [req.params.id]);
    if (!p) return res.status(404).json(errorResponse('Project not found'));
    const [[est]] = await conn.query('SELECT * FROM project_estimations WHERE project_id=? AND status=? ORDER BY version DESC LIMIT 1', [req.params.id, 'approved']);
    if (!est) return res.status(400).json(errorResponse('An approved estimation is required before generating a quotation'));
    const { payment_terms, validity_date, authorized_by, terms_conditions, exclusions, apply_discount, discount_percentage=0 } = req.body;
    const quotation_number = await generateDocNumber(conn, 'PQUOT');
    const subtotal = parseFloat(est.selling_price);
    const disc_pct = parseFloat(discount_percentage)||0;
    const discount_amount = subtotal * (disc_pct/100);
    const taxable_amount  = subtotal - discount_amount;
    const vat_amount      = est.apply_vat ? taxable_amount * (parseFloat(est.vat_percentage)/100) : 0;
    const total_amount    = taxable_amount + vat_amount;
    const [[{maxRev}]] = await conn.query('SELECT COALESCE(MAX(revision_number),0) AS maxRev FROM project_quotations WHERE project_id=?', [req.params.id]);
    const [r] = await conn.query(`INSERT INTO project_quotations (project_id,estimation_id,quotation_number,quotation_date,validity_date,payment_terms,customer_id,subtotal,discount_amount,discount_percentage,taxable_amount,vat_amount,total_amount,scope_of_work,exclusions,terms_conditions,authorized_by,revision_number,created_by) VALUES (?,?,?,CURDATE(),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [req.params.id, est.id, quotation_number, validity_date||null, payment_terms||null, p.customer_id||null, subtotal, discount_amount, disc_pct, taxable_amount, vat_amount, total_amount, p.scope_of_work||null, exclusions||p.project_exclusions||null, terms_conditions||null, authorized_by||null, maxRev+1, req.user.id]);
    const quotId = r.insertId;
    // Copy estimation items as quotation line items
    const [manItems] = await conn.query('SELECT * FROM estimation_manpower_items WHERE estimation_id=?', [est.id]);
    for (const m of manItems) {
      await conn.query('INSERT INTO project_quotation_items (quotation_id,category,description,quantity,unit,unit_rate,amount,sort_order) VALUES (?,?,?,?,?,?,?,?)',
        [quotId, 'Manpower', `${m.designation} × ${m.quantity} nos × ${m.working_days} days`, m.quantity, 'Days', m.daily_rate, m.total_cost, 1]);
    }
    const [lineItems] = await conn.query('SELECT * FROM estimation_line_items WHERE estimation_id=? ORDER BY category_code, sort_order', [est.id]);
    let sort = 2;
    for (const li of lineItems) {
      await conn.query('INSERT INTO project_quotation_items (quotation_id,category,description,quantity,unit,unit_rate,amount,sort_order) VALUES (?,?,?,?,?,?,?,?)',
        [quotId, li.category_code, li.description, li.quantity, li.unit||'', li.unit_rate, li.total_cost, sort++]);
    }
    await conn.commit();
    res.status(201).json(successResponse({ id: quotId, quotation_number }, 'Quotation generated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.getQuotationById = async (req, res) => {
  try {
    const [[q]] = await pool.query(`SELECT pq.*, p.project_name, p.project_number, p.site_location, p.scope_of_work AS proj_scope, p.planned_start_date, p.estimated_end_date, p.total_working_days, c.company_name AS customer_name, c.contact_person, c.email AS customer_email, c.address_line1 AS customer_address, cs.company_name AS our_company, cs.address_line1 AS our_address, cs.phone AS our_phone, cs.email AS our_email, cs.logo_path, cs.vat_registration_no FROM project_quotations pq JOIN projects p ON p.id=pq.project_id LEFT JOIN customers c ON c.id=pq.customer_id LEFT JOIN company_settings cs ON cs.id=1 WHERE pq.id=?`, [req.params.qid]);
    if (!q) return res.status(404).json(errorResponse('Quotation not found'));
    const [items] = await pool.query('SELECT * FROM project_quotation_items WHERE quotation_id=? ORDER BY sort_order', [req.params.qid]);
    res.json(successResponse({ ...q, items }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateQuotationStatus = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { action, notes } = req.body;
    const validActions = { review: 'review', approve: 'approved', submit: 'submitted', accept: 'accepted', reject: 'rejected' };
    const newStatus = validActions[action];
    if (!newStatus) return res.status(400).json(errorResponse('Invalid action'));
    const [[q]] = await conn.query('SELECT id, project_id, total_amount FROM project_quotations WHERE id=?', [req.params.qid]);
    if (!q) return res.status(404).json(errorResponse('Quotation not found'));
    const updates = { status: newStatus };
    if (action === 'approve') updates.approved_by = req.user.id;
    if (action === 'submit') updates.submitted_at = new Date();
    if (['accept','reject'].includes(action)) updates.customer_response_at = new Date();
    if (action === 'reject') updates.rejection_reason = notes||null;
    await conn.query('UPDATE project_quotations SET ? WHERE id=?', [updates, req.params.qid]);
    await conn.commit();
    res.json(successResponse(null, `Quotation ${newStatus}`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.convertToProject = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[q]] = await conn.query('SELECT * FROM project_quotations WHERE id=? AND status=?', [req.params.qid, 'accepted']);
    if (!q) return res.status(400).json(errorResponse('Only an accepted quotation can be converted to an active project'));
    const [[p]] = await conn.query('SELECT * FROM projects WHERE id=?', [q.project_id]);
    if (!p) return res.status(404).json(errorResponse('Project not found'));
    if (p.status === 'active') return res.status(400).json(errorResponse('Project is already active'));
    // Lock the budget
    await conn.query(`UPDATE projects SET status='active', accepted_quotation_id=?, approved_budget=?, quotation_value=?, actual_start_date=COALESCE(actual_start_date, planned_start_date, CURDATE()) WHERE id=?`,
      [q.id, q.total_amount, q.total_amount, q.project_id]);
    await auditLog(conn, { user_id: req.user.id, action: 'convert_to_active', table_name: 'projects', record_id: q.project_id, new_values: { quotation_number: q.quotation_number, budget: q.total_amount } });
    await conn.commit();
    res.json(successResponse({ project_id: q.project_id, budget: q.total_amount }, 'Project activated successfully'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Manpower Allocations ───────────────────────────────────────────────────────

exports.getAllocationDashboard = async (req, res) => {
  try {
    const { date = new Date().toISOString().slice(0,10) } = req.query;
    // Total active employees
    const [[{ total_emp }]] = await pool.query("SELECT COUNT(*) AS total_emp FROM employees WHERE is_active=1 AND employment_status='active'");
    // Allocated today
    const [[{ alloc_count }]] = await pool.query('SELECT COUNT(DISTINCT employee_id) AS alloc_count FROM employee_project_allocations WHERE allocation_date=?', [date]);
    // Per project
    const [byProject] = await pool.query(`SELECT p.project_number, p.project_name, COUNT(a.employee_id) AS emp_count, SUM(a.working_hours) AS total_hours, SUM(a.calculated_cost) AS total_cost
      FROM employee_project_allocations a JOIN projects p ON p.id=a.project_id WHERE a.allocation_date=? GROUP BY a.project_id ORDER BY emp_count DESC`, [date]);
    // Not allocated employees
    const [notAlloc] = await pool.query(`SELECT e.id, e.employee_code, e.full_name, e.designation FROM employees e WHERE e.is_active=1 AND e.employment_status='active' AND e.id NOT IN (SELECT employee_id FROM employee_project_allocations WHERE allocation_date=?) ORDER BY e.full_name`, [date]);
    res.json(successResponse({ total_emp, alloc_count, available_count: total_emp - alloc_count, by_project: byProject, not_allocated: notAlloc }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getAllocations = async (req, res) => {
  try {
    const { date, project_id, employee_id, page=1, limit=100 } = req.query;
    let where = [], params = [];
    if (date) { where.push('a.allocation_date=?'); params.push(date); }
    if (project_id) { where.push('a.project_id=?'); params.push(project_id); }
    if (employee_id) { where.push('a.employee_id=?'); params.push(employee_id); }
    const wc = where.length ? 'WHERE '+where.join(' AND ') : '';
    const [[{total}]] = await pool.query(`SELECT COUNT(*) AS total FROM employee_project_allocations a ${wc}`, params);
    const [rows] = await pool.query(`SELECT a.*, e.full_name AS employee_name, e.employee_code, e.designation, p.project_name, p.project_number, p.site_location FROM employee_project_allocations a JOIN employees e ON e.id=a.employee_id JOIN projects p ON p.id=a.project_id ${wc} ORDER BY a.allocation_date DESC, e.full_name LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), (parseInt(page)-1)*parseInt(limit)]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createAllocation = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { allocation_date, employee_id, project_id, working_hours=8, overtime_hours=0, supervisor_remarks } = req.body;
    if (!allocation_date || !employee_id || !project_id) return res.status(400).json(errorResponse('Date, employee and project are required'));
    // Validate: total hours for this employee on this date
    const [[{ total_alloc }]] = await conn.query('SELECT COALESCE(SUM(working_hours + overtime_hours),0) AS total_alloc FROM employee_project_allocations WHERE allocation_date=? AND employee_id=?', [allocation_date, employee_id]);
    const [[pConfig]] = await conn.query('SELECT working_hours_per_day FROM projects WHERE id=1 LIMIT 1');
    const maxHours = 24; // absolute daily maximum
    const newTotal = parseFloat(total_alloc) + parseFloat(working_hours) + parseFloat(overtime_hours);
    if (newTotal > maxHours) return res.status(400).json(errorResponse(`Employee already has ${total_alloc}h allocated on this date. Cannot add ${parseFloat(working_hours)+parseFloat(overtime_hours)}h more (max 24h/day)`));
    // Get employee hourly rate
    const [[emp]] = await conn.query('SELECT basic_salary,housing_allowance,transport_allowance,other_allowance FROM employees WHERE id=?', [employee_id]);
    const monthlyGross = emp ? (parseFloat(emp.basic_salary||0)+parseFloat(emp.housing_allowance||0)+parseFloat(emp.transport_allowance||0)+parseFloat(emp.other_allowance||0)) : 0;
    const hourly_rate = monthlyGross > 0 ? (monthlyGross / 26 / 8) : 0;
    const calculated_cost = hourly_rate * (parseFloat(working_hours) + parseFloat(overtime_hours) * 1.5);
    const [r] = await conn.query('INSERT INTO employee_project_allocations (allocation_date,employee_id,project_id,working_hours,overtime_hours,hourly_rate,calculated_cost,supervisor_remarks,created_by) VALUES (?,?,?,?,?,?,?,?,?)',
      [allocation_date, employee_id, project_id, working_hours, overtime_hours, hourly_rate, calculated_cost, supervisor_remarks||null, req.user.id]);
    await conn.commit();
    res.status(201).json(successResponse({ id: r.insertId, calculated_cost, hourly_rate }, 'Allocation created'));
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json(errorResponse('This employee is already allocated to this project on this date'));
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.updateAllocation = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[alloc]] = await conn.query('SELECT * FROM employee_project_allocations WHERE id=?', [req.params.allocId]);
    if (!alloc) return res.status(404).json(errorResponse('Allocation not found'));
    const { working_hours=8, overtime_hours=0, supervisor_remarks, verification_status } = req.body;
    // Re-validate total hours excluding current record
    const [[{ total_alloc }]] = await conn.query('SELECT COALESCE(SUM(working_hours+overtime_hours),0) AS total_alloc FROM employee_project_allocations WHERE allocation_date=? AND employee_id=? AND id!=?',
      [alloc.allocation_date, alloc.employee_id, alloc.id]);
    if (parseFloat(total_alloc) + parseFloat(working_hours) + parseFloat(overtime_hours) > 24) return res.status(400).json(errorResponse('Total allocated hours would exceed 24h for this employee on this date'));
    const hourly_rate = parseFloat(alloc.hourly_rate);
    const calculated_cost = hourly_rate * (parseFloat(working_hours) + parseFloat(overtime_hours)*1.5);
    const verifiedAt = verification_status === 'verified' ? new Date() : null;
    const verifiedBy = verification_status === 'verified' ? req.user.id : null;
    await conn.query('UPDATE employee_project_allocations SET working_hours=?,overtime_hours=?,calculated_cost=?,supervisor_remarks=?,verification_status=?,verified_by=?,verified_at=? WHERE id=?',
      [working_hours, overtime_hours, calculated_cost, supervisor_remarks||null, verification_status||alloc.verification_status, verifiedBy, verifiedAt, alloc.id]);
    await conn.commit();
    res.json(successResponse({ calculated_cost }, 'Allocation updated'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.deleteAllocation = async (req, res) => {
  try {
    const [[a]] = await pool.query('SELECT verification_status FROM employee_project_allocations WHERE id=?', [req.params.allocId]);
    if (!a) return res.status(404).json(errorResponse('Not found'));
    if (a.verification_status === 'verified') return res.status(400).json(errorResponse('Cannot delete a verified allocation'));
    await pool.query('DELETE FROM employee_project_allocations WHERE id=?', [req.params.allocId]);
    res.json(successResponse(null, 'Allocation deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Project Expenses ───────────────────────────────────────────────────────────

exports.getExpenses = async (req, res) => {
  try {
    const { project_id, date_from, date_to, category, payment_status, page=1, limit=100 } = req.query;
    let where = [], params = [];
    if (project_id) { where.push('e.project_id=?'); params.push(project_id); }
    if (date_from) { where.push('e.expense_date>=?'); params.push(date_from); }
    if (date_to)   { where.push('e.expense_date<=?'); params.push(date_to); }
    if (category)  { where.push('e.expense_category=?'); params.push(category); }
    if (payment_status) { where.push('e.payment_status=?'); params.push(payment_status); }
    const wc = where.length ? 'WHERE '+where.join(' AND ') : '';
    const [[{total}]] = await pool.query(`SELECT COUNT(*) AS total FROM project_expenses e ${wc}`, params);
    const [rows] = await pool.query(`SELECT e.*, p.project_name, p.project_number, CONCAT(u.first_name,' ',u.last_name) AS submitted_by_name FROM project_expenses e LEFT JOIN projects p ON p.id=e.project_id LEFT JOIN users u ON u.id=e.submitted_by ${wc} ORDER BY e.expense_date DESC, e.id DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), (parseInt(page)-1)*parseInt(limit)]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.addExpense = async (req, res) => {
  try {
    const { expense_date, project_id, expense_category, description, quantity=1, unit_rate=0, supplier_name, invoice_number, payment_method='cash', payment_status='unpaid', notes } = req.body;
    if (!expense_date || !project_id || !expense_category) return res.status(400).json(errorResponse('Date, project and category are required'));
    const total_amount = parseFloat(quantity) * parseFloat(unit_rate);
    // Duplicate invoice check
    if (invoice_number) {
      const [[dup]] = await pool.query('SELECT id FROM project_expenses WHERE project_id=? AND invoice_number=?', [project_id, invoice_number]);
      if (dup) return res.status(409).json(errorResponse(`Invoice ${invoice_number} already recorded for this project`));
    }
    const [r] = await pool.query('INSERT INTO project_expenses (expense_date,project_id,expense_category,description,quantity,unit_rate,total_amount,supplier_name,invoice_number,payment_method,payment_status,notes,submitted_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [expense_date, project_id, expense_category, description||null, quantity, unit_rate, total_amount, supplier_name||null, invoice_number||null, payment_method, payment_status, notes||null, req.user.id]);
    res.status(201).json(successResponse({ id: r.insertId, total_amount }, 'Expense added'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateExpense = async (req, res) => {
  try {
    const [[exp]] = await pool.query('SELECT verification_status FROM project_expenses WHERE id=?', [req.params.expId]);
    if (!exp) return res.status(404).json(errorResponse('Expense not found'));
    if (exp.verification_status === 'verified') return res.status(400).json(errorResponse('Cannot edit a verified expense'));
    const { expense_date, expense_category, description, quantity=1, unit_rate=0, supplier_name, invoice_number, payment_method, payment_status, notes } = req.body;
    const total_amount = parseFloat(quantity) * parseFloat(unit_rate);
    await pool.query('UPDATE project_expenses SET expense_date=?,expense_category=?,description=?,quantity=?,unit_rate=?,total_amount=?,supplier_name=?,invoice_number=?,payment_method=?,payment_status=?,notes=? WHERE id=?',
      [expense_date, expense_category, description||null, quantity, unit_rate, total_amount, supplier_name||null, invoice_number||null, payment_method, payment_status, notes||null, req.params.expId]);
    res.json(successResponse({ total_amount }, 'Expense updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteExpense = async (req, res) => {
  try {
    const [[exp]] = await pool.query('SELECT verification_status FROM project_expenses WHERE id=?', [req.params.expId]);
    if (!exp) return res.status(404).json(errorResponse('Not found'));
    if (exp.verification_status === 'verified') return res.status(400).json(errorResponse('Cannot delete verified expense'));
    await pool.query('DELETE FROM project_expenses WHERE id=?', [req.params.expId]);
    res.json(successResponse(null, 'Expense deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.verifyExpense = async (req, res) => {
  try {
    const { verification_status, notes } = req.body;
    await pool.query('UPDATE project_expenses SET verification_status=?,verified_by=? WHERE id=?',
      [verification_status, req.user.id, req.params.expId]);
    res.json(successResponse(null, `Expense ${verification_status}`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Progress Logs ──────────────────────────────────────────────────────────────

exports.getProgressLogs = async (req, res) => {
  try {
    const { page=1, limit=30 } = req.query;
    const [rows] = await pool.query(`SELECT pl.*, CONCAT(u.first_name,' ',u.last_name) AS submitted_by_name FROM project_progress_logs pl LEFT JOIN users u ON u.id=pl.submitted_by WHERE pl.project_id=? ORDER BY pl.log_date DESC LIMIT ? OFFSET ?`,
      [req.params.id, parseInt(limit), (parseInt(page)-1)*parseInt(limit)]);
    const parsed = rows.map(r => ({
      ...r,
      deployed_employees: r.deployed_employees_json ? JSON.parse(r.deployed_employees_json) : []
    }));
    res.json(successResponse({ data: parsed }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.saveProgressLog = async (req, res) => {
  try {
    const { log_date, planned_activities, completed_activities, completion_percentage=0,
            deployed_employees, delays, delay_reasons, material_shortages,
            site_issues, safety_observations, tomorrows_plan, supervisor_comments } = req.body;
    if (!log_date) return res.status(400).json(errorResponse('Log date is required'));
    const empList = Array.isArray(deployed_employees) ? deployed_employees : [];
    const manpower_deployed = empList.length;
    const daily_labour_cost = empList.reduce((s, e) => s + (parseFloat(e.daily_rate)||0) * (parseFloat(e.hours)||8) / 8, 0);
    const deployed_employees_json = empList.length ? JSON.stringify(empList) : null;
    const [r] = await pool.query(
      `INSERT INTO project_progress_logs
        (project_id,log_date,planned_activities,completed_activities,completion_percentage,
         manpower_deployed,deployed_employees_json,daily_labour_cost,
         delays,delay_reasons,material_shortages,site_issues,safety_observations,tomorrows_plan,supervisor_comments,submitted_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
        planned_activities=VALUES(planned_activities),completed_activities=VALUES(completed_activities),
        completion_percentage=VALUES(completion_percentage),manpower_deployed=VALUES(manpower_deployed),
        deployed_employees_json=VALUES(deployed_employees_json),daily_labour_cost=VALUES(daily_labour_cost),
        delays=VALUES(delays),delay_reasons=VALUES(delay_reasons),material_shortages=VALUES(material_shortages),
        site_issues=VALUES(site_issues),safety_observations=VALUES(safety_observations),
        tomorrows_plan=VALUES(tomorrows_plan),supervisor_comments=VALUES(supervisor_comments),submitted_by=VALUES(submitted_by)`,
      [req.params.id, log_date, planned_activities||null, completed_activities||null, completion_percentage,
       manpower_deployed, deployed_employees_json, daily_labour_cost,
       delays||null, delay_reasons||null, material_shortages||null, site_issues||null,
       safety_observations||null, tomorrows_plan||null, supervisor_comments||null, req.user.id]);
    await pool.query('UPDATE projects SET completion_percentage=? WHERE id=?', [completion_percentage, req.params.id]);
    res.json(successResponse({ id: r.insertId||null, manpower_deployed, daily_labour_cost }, 'Progress log saved'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateProgressLog = async (req, res) => {
  try {
    const { logId } = req.params;
    const [[existing]] = await pool.query('SELECT id FROM project_progress_logs WHERE id=? AND project_id=?', [logId, req.params.id]);
    if (!existing) return res.status(404).json(errorResponse('Progress log not found'));
    const { log_date, planned_activities, completed_activities, completion_percentage=0,
            deployed_employees, delays, delay_reasons, material_shortages,
            site_issues, safety_observations, tomorrows_plan, supervisor_comments } = req.body;
    if (!log_date) return res.status(400).json(errorResponse('Log date is required'));
    const [[dateConflict]] = await pool.query(
      'SELECT id FROM project_progress_logs WHERE project_id=? AND log_date=? AND id!=?',
      [req.params.id, log_date, logId]);
    if (dateConflict) return res.status(400).json(errorResponse('A progress log already exists for that date'));
    const empList = Array.isArray(deployed_employees) ? deployed_employees : [];
    const manpower_deployed = empList.length;
    const daily_labour_cost = empList.reduce((s, e) => s + (parseFloat(e.daily_rate)||0) * (parseFloat(e.hours)||8) / 8, 0);
    const deployed_employees_json = empList.length ? JSON.stringify(empList) : null;
    await pool.query(
      `UPDATE project_progress_logs SET
        log_date=?, planned_activities=?, completed_activities=?, completion_percentage=?,
        manpower_deployed=?, deployed_employees_json=?, daily_labour_cost=?,
        delays=?, delay_reasons=?, material_shortages=?, site_issues=?,
        safety_observations=?, tomorrows_plan=?, supervisor_comments=?
       WHERE id=? AND project_id=?`,
      [log_date, planned_activities||null, completed_activities||null, completion_percentage,
       manpower_deployed, deployed_employees_json, daily_labour_cost,
       delays||null, delay_reasons||null, material_shortages||null, site_issues||null,
       safety_observations||null, tomorrows_plan||null, supervisor_comments||null,
       logId, req.params.id]);
    await pool.query('UPDATE projects SET completion_percentage=? WHERE id=?', [completion_percentage, req.params.id]);
    res.json(successResponse({ manpower_deployed, daily_labour_cost }, 'Progress log updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteProgressLog = async (req, res) => {
  try {
    const { logId } = req.params;
    const [[existing]] = await pool.query('SELECT id FROM project_progress_logs WHERE id=? AND project_id=?', [logId, req.params.id]);
    if (!existing) return res.status(404).json(errorResponse('Progress log not found'));
    await pool.query('DELETE FROM project_progress_logs WHERE id=? AND project_id=?', [logId, req.params.id]);
    const [[latest]] = await pool.query('SELECT completion_percentage FROM project_progress_logs WHERE project_id=? ORDER BY log_date DESC LIMIT 1', [req.params.id]);
    await pool.query('UPDATE projects SET completion_percentage=? WHERE id=?', [latest?.completion_percentage || 0, req.params.id]);
    res.json(successResponse(null, 'Progress log deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Cost Control ───────────────────────────────────────────────────────────────

exports.getCostControl = async (req, res) => {
  try {
    const [[p]] = await pool.query(`SELECT p.*, pe.total_estimated_cost, pe.total_manpower_cost AS est_manpower, pe.total_transportation_cost AS est_transport, pe.total_food_cost AS est_food, pe.total_material_cost AS est_material, pe.total_equipment_cost AS est_equipment, pe.total_other_cost AS est_other, pe.direct_cost AS est_direct, pe.overhead_amount AS est_overhead, pe.contingency_amount AS est_contingency, pe.selling_price AS est_selling_price FROM projects p LEFT JOIN project_estimations pe ON pe.project_id=p.id AND pe.status='approved' WHERE p.id=?`, [req.params.id]);
    if (!p) return res.status(404).json(errorResponse('Project not found'));
    // Actual manpower costs (verified allocations)
    const [[{ actual_manpower }]] = await pool.query('SELECT COALESCE(SUM(calculated_cost),0) AS actual_manpower FROM employee_project_allocations WHERE project_id=?', [req.params.id]);
    // Actual expenses by category
    const [expByCat] = await pool.query('SELECT expense_category, COALESCE(SUM(total_amount),0) AS cat_total, COALESCE(SUM(CASE WHEN payment_status=\'paid\' THEN total_amount ELSE 0 END),0) AS paid_total FROM project_expenses WHERE project_id=? GROUP BY expense_category', [req.params.id]);
    const expMap = {};
    let total_paid = 0, total_unpaid = 0;
    expByCat.forEach(r => {
      expMap[r.expense_category] = parseFloat(r.cat_total);
      total_paid += parseFloat(r.paid_total);
      total_unpaid += parseFloat(r.cat_total) - parseFloat(r.paid_total);
    });
    const actual_transportation = expMap['transportation']||0;
    const actual_food = expMap['food']||0;
    const actual_accommodation = expMap['accommodation']||0;
    const actual_material = expMap['materials']||0;
    const actual_equipment = expMap['equipment']||0;
    const actual_other = Object.entries(expMap).filter(([k])=>!['transportation','food','accommodation','materials','equipment'].includes(k)).reduce((s,[,v])=>s+v,0);
    const total_actual_expenses = Object.values(expMap).reduce((s,v)=>s+v,0);
    const total_actual_cost = parseFloat(actual_manpower) + total_actual_expenses;
    const approved_budget = parseFloat(p.approved_budget)||0;
    const remaining_budget = approved_budget - total_actual_cost;
    const actual_profit = approved_budget - total_actual_cost;
    const profit_pct = approved_budget > 0 ? (actual_profit / approved_budget * 100) : 0;
    // Budget utilization %
    const utilization_pct = approved_budget > 0 ? (total_actual_cost / approved_budget * 100) : 0;
    // Alert thresholds
    const alert = utilization_pct >= 100 ? 'critical' : utilization_pct >= 90 ? 'danger' : utilization_pct >= 75 ? 'warning' : 'ok';
    res.json(successResponse({
      project: p,
      estimated: { manpower: p.est_manpower||0, transportation: p.est_transport||0, food: p.est_food||0, material: p.est_material||0, equipment: p.est_equipment||0, other: p.est_other||0, total: p.total_estimated_cost||0 },
      actual: { manpower: actual_manpower, transportation: actual_transportation, food: actual_food, accommodation: actual_accommodation, material: actual_material, equipment: actual_equipment, other: actual_other, total_expenses: total_actual_expenses, total_cost: total_actual_cost },
      paid_expenses: total_paid, unpaid_expenses: total_unpaid,
      approved_budget, remaining_budget, actual_profit, profit_pct, utilization_pct, alert,
      expense_by_category: expByCat
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Project Closure ────────────────────────────────────────────────────────────

exports.getProjectClosure = async (req, res) => {
  try {
    const [[closure]] = await pool.query(`SELECT pc.*, p.project_name, p.project_number, p.planned_start_date, p.actual_start_date, p.actual_end_date, p.total_working_days FROM project_closures pc JOIN projects p ON p.id=pc.project_id WHERE pc.project_id=?`, [req.params.id]);
    res.json(successResponse(closure || null));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createOrUpdateClosure = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[p]] = await conn.query('SELECT * FROM projects WHERE id=?', [req.params.id]);
    if (!p) return res.status(404).json(errorResponse('Project not found'));
    // Calculate actuals
    const [[{ am }]] = await conn.query('SELECT COALESCE(SUM(calculated_cost),0) AS am FROM employee_project_allocations WHERE project_id=?', [req.params.id]);
    const [[{ ae }]] = await conn.query('SELECT COALESCE(SUM(total_amount),0) AS ae FROM project_expenses WHERE project_id=?', [req.params.id]);
    const total_manpower_cost = parseFloat(am);
    const total_expenses = parseFloat(ae);
    const total_project_cost = total_manpower_cost + total_expenses;
    const revenue = parseFloat(p.quotation_value)||0;
    const actual_profit = revenue - total_project_cost;
    const profit_percentage = revenue > 0 ? (actual_profit/revenue*100) : 0;
    const { closure_date, actual_start_date, actual_end_date, lessons_learned, additional_notes } = req.body;
    // Duration
    const startD = actual_start_date || p.actual_start_date;
    const endD = actual_end_date || p.actual_end_date;
    let actual_duration = 0;
    if (startD && endD) {
      actual_duration = Math.ceil((new Date(endD) - new Date(startD)) / 86400000);
    }
    const [[{ est_total }]] = await conn.query('SELECT COALESCE(total_estimated_cost,0) AS est_total FROM project_estimations WHERE project_id=? AND status=? LIMIT 1', [req.params.id, 'approved']);
    const cost_variance = parseFloat(est_total) - total_project_cost;
    const data = { project_id: req.params.id, closure_date: closure_date||new Date().toISOString().slice(0,10), actual_start_date: startD||null, actual_end_date: endD||null, planned_duration_days: p.total_working_days||0, actual_duration_days: actual_duration, total_manpower_cost, total_expenses, total_project_cost, revenue, actual_profit, profit_percentage, original_estimated_cost: parseFloat(est_total)||0, approved_quotation_value: revenue, cost_variance, lessons_learned: lessons_learned||null, additional_notes: additional_notes||null, prepared_by: req.user.id };
    await conn.query('INSERT INTO project_closures SET ? ON DUPLICATE KEY UPDATE '+Object.keys(data).filter(k=>k!=='project_id').map(k=>`${k}=VALUES(${k})`).join(','), data);
    await conn.commit();
    res.json(successResponse({ total_project_cost, actual_profit, profit_percentage }, 'Closure record saved'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.closeProject = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[p]] = await conn.query('SELECT status FROM projects WHERE id=?', [req.params.id]);
    if (!p) return res.status(404).json(errorResponse('Project not found'));
    if (p.status === 'completed') return res.status(400).json(errorResponse('Project already closed'));
    const [[cl]] = await conn.query('SELECT id FROM project_closures WHERE project_id=?', [req.params.id]);
    if (!cl) return res.status(400).json(errorResponse('Please create a closure record first'));
    await conn.query("UPDATE project_closures SET status='approved', approved_by=? WHERE project_id=?", [req.user.id, req.params.id]);
    await conn.query("UPDATE projects SET status='completed', actual_end_date=COALESCE(actual_end_date,CURDATE()) WHERE id=?", [req.params.id]);
    await auditLog(conn, { user_id: req.user.id, action: 'close_project', table_name: 'projects', record_id: parseInt(req.params.id), new_values: { status: 'completed' } });
    await conn.commit();
    res.json(successResponse(null, 'Project closed successfully'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Dashboard ──────────────────────────────────────────────────────────────────

exports.getProjectDashboard = async (req, res) => {
  try {
    const [[counts]] = await pool.query(`SELECT
      COUNT(*) AS total_projects,
      SUM(status='estimation') AS estimation_count,
      SUM(status='quotation') AS quotation_count,
      SUM(status='active') AS active_count,
      SUM(status='completed') AS completed_count,
      SUM(status='on_hold') AS on_hold_count,
      SUM(status='cancelled') AS cancelled_count
      FROM projects`);
    const [[quotStats]] = await pool.query(`SELECT
      SUM(total_amount) AS total_quotation_value,
      SUM(status='draft') AS draft_quot,
      SUM(status='submitted') AS submitted_quot,
      SUM(status='accepted') AS accepted_quot
      FROM project_quotations`);
    const [[finStats]] = await pool.query(`SELECT COALESCE(SUM(approved_budget),0) AS total_budget, COALESCE(SUM(quotation_value),0) AS total_revenue FROM projects WHERE status IN ('active','completed')`);
    const [[{actual_cost}]] = await pool.query(`SELECT COALESCE(SUM(calculated_cost),0) AS actual_cost FROM employee_project_allocations a JOIN projects p ON p.id=a.project_id WHERE p.status IN ('active','completed')`);
    const [[{actual_exp}]] = await pool.query(`SELECT COALESCE(SUM(total_amount),0) AS actual_exp FROM project_expenses e JOIN projects p ON p.id=e.project_id WHERE p.status IN ('active','completed')`);
    const [activeProjects] = await pool.query(`SELECT p.id, p.project_number, p.project_name, p.site_location, p.completion_percentage, p.approved_budget, p.estimated_end_date, c.company_name AS customer_name, e.full_name AS pm_name,
      (SELECT COALESCE(SUM(calculated_cost),0) FROM employee_project_allocations WHERE project_id=p.id) +
      (SELECT COALESCE(SUM(total_amount),0) FROM project_expenses WHERE project_id=p.id) AS actual_cost
      FROM projects p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN employees e ON e.id=p.project_manager_id
      WHERE p.status='active' ORDER BY p.created_at DESC LIMIT 10`);
    const [[{emp_total}]] = await pool.query("SELECT COUNT(*) AS emp_total FROM employees WHERE is_active=1");
    const today = new Date().toISOString().slice(0,10);
    const [[{emp_alloc}]] = await pool.query('SELECT COUNT(DISTINCT employee_id) AS emp_alloc FROM employee_project_allocations WHERE allocation_date=?', [today]);
    res.json(successResponse({
      counts, quot_stats: quotStats, financial: { ...finStats, actual_cost: parseFloat(actual_cost)+parseFloat(actual_exp) },
      active_projects: activeProjects, employees: { total: emp_total, allocated_today: emp_alloc, available_today: emp_total - emp_alloc }
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Reports ────────────────────────────────────────────────────────────────────

exports.getCostReport = async (req, res) => {
  try {
    const { project_id, status, date_from, date_to } = req.query;
    let conds = [], params = [];
    if (project_id) { conds.push('p.id=?'); params.push(project_id); }
    if (status) { conds.push('p.status=?'); params.push(status); }
    if (date_from) { conds.push('p.created_at>=?'); params.push(date_from); }
    if (date_to) { conds.push('p.created_at<=?'); params.push(date_to + ' 23:59:59'); }
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const [rows] = await pool.query(`SELECT p.project_number, p.project_name, p.status, c.company_name AS customer_name,
      pe.total_estimated_cost, p.approved_budget,
      COALESCE((SELECT SUM(calculated_cost) FROM employee_project_allocations WHERE project_id=p.id),0) AS actual_manpower,
      COALESCE((SELECT SUM(total_amount) FROM project_expenses WHERE project_id=p.id),0) AS actual_expenses
      FROM projects p
      LEFT JOIN customers c ON c.id=p.customer_id
      LEFT JOIN project_estimations pe ON pe.project_id=p.id AND pe.status='approved'
      ${where} ORDER BY p.created_at DESC`, params);
    res.json(successResponse({ data: rows }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getManpowerReport = async (req, res) => {
  try {
    const { project_id, date_from, date_to } = req.query;
    let where = [], params = [];
    if (project_id) { where.push('a.project_id=?'); params.push(project_id); }
    if (date_from) { where.push('a.allocation_date>=?'); params.push(date_from); }
    if (date_to) { where.push('a.allocation_date<=?'); params.push(date_to); }
    const wc = where.length ? 'WHERE '+where.join(' AND ') : '';
    const [rows] = await pool.query(`SELECT e.employee_code, e.full_name, e.designation, p.project_number, p.project_name, SUM(a.working_hours) AS total_hours, SUM(a.overtime_hours) AS total_ot_hours, SUM(a.calculated_cost) AS total_cost, COUNT(*) AS working_days FROM employee_project_allocations a JOIN employees e ON e.id=a.employee_id JOIN projects p ON p.id=a.project_id ${wc} GROUP BY a.employee_id, a.project_id ORDER BY e.full_name, p.project_name`, params);
    res.json(successResponse({ data: rows }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getProfitabilityReport = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT p.project_number, p.project_name, p.status, c.company_name AS customer_name, p.approved_budget AS revenue, pe.total_estimated_cost,
      COALESCE((SELECT SUM(calculated_cost) FROM employee_project_allocations WHERE project_id=p.id),0) +
      COALESCE((SELECT SUM(total_amount) FROM project_expenses WHERE project_id=p.id),0) AS actual_cost,
      p.completion_percentage
      FROM projects p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN project_estimations pe ON pe.project_id=p.id AND pe.status='approved'
      WHERE p.status IN ('active','completed') ORDER BY p.created_at DESC`);
    const enriched = rows.map(r => ({
      ...r,
      actual_profit: parseFloat(r.revenue||0) - parseFloat(r.actual_cost||0),
      profit_pct: parseFloat(r.revenue||0) > 0 ? ((parseFloat(r.revenue||0) - parseFloat(r.actual_cost||0)) / parseFloat(r.revenue||0) * 100) : 0
    }));
    res.json(successResponse({ data: enriched }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Project Invoices ───────────────────────────────────────────────────────────

exports.getProjectInvoices = async (req, res) => {
  try {
    const [invoices] = await pool.query(
      `SELECT pi.*, CONCAT(u.first_name,' ',u.last_name) AS created_by_name
       FROM project_invoices pi
       LEFT JOIN users u ON u.id = pi.created_by
       WHERE pi.project_id = ?
       ORDER BY pi.phase_number ASC`,
      [req.params.id]
    );
    const [[proj]] = await pool.query(`
      SELECT p.project_name, p.project_number, p.approved_budget, p.quotation_value, p.site_location,
             c.company_name AS customer_name, c.contact_person, c.email AS customer_email,
             c.phone AS customer_phone, c.address_line1, c.address_line2, c.city, c.country_code, c.tax_id
      FROM projects p LEFT JOIN customers c ON c.id = p.customer_id WHERE p.id = ?`, [req.params.id]);
    const [[company]] = await pool.query('SELECT * FROM company_settings LIMIT 1');
    const base = parseFloat(proj?.approved_budget || proj?.quotation_value || 0);
    const active = invoices.filter(i => i.status !== 'cancelled');
    const totalClaimedPct  = active.reduce((s, i) => s + parseFloat(i.claim_percentage), 0);
    const totalPaidAmt     = invoices.filter(i => i.status === 'paid').reduce((s, i) => s + parseFloat(i.invoice_amount), 0);
    const totalRaisedAmt   = active.reduce((s, i) => s + parseFloat(i.invoice_amount), 0);
    res.json(successResponse({
      invoices,
      project: proj,
      company,
      summary: {
        base_amount: base,
        total_claimed_pct: parseFloat(totalClaimedPct.toFixed(2)),
        remaining_pct: parseFloat(Math.max(0, 100 - totalClaimedPct).toFixed(2)),
        total_raised_amount: totalRaisedAmt,
        total_paid_amount: totalPaidAmt,
        total_pending_amount: totalRaisedAmt - totalPaidAmt,
      }
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createProjectInvoice = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { claim_percentage, invoice_date, due_date, notes } = req.body;
    const claiming = parseFloat(claim_percentage);
    if (!claiming || claiming <= 0) return res.status(400).json(errorResponse('Claim percentage must be greater than 0'));
    if (!invoice_date) return res.status(400).json(errorResponse('Invoice date is required'));

    const [[proj]] = await conn.query('SELECT * FROM projects WHERE id=?', [req.params.id]);
    if (!proj) return res.status(404).json(errorResponse('Project not found'));

    const [[{ total_claimed }]] = await conn.query(
      `SELECT COALESCE(SUM(claim_percentage),0) AS total_claimed FROM project_invoices WHERE project_id=? AND status!='cancelled'`,
      [req.params.id]
    );
    const remaining = 100 - parseFloat(total_claimed);
    if (claiming > remaining + 0.001) return res.status(400).json(errorResponse(`Cannot claim ${claiming}%. Only ${remaining.toFixed(2)}% remaining.`));

    const [[{ max_phase }]] = await conn.query('SELECT COALESCE(MAX(phase_number),0) AS max_phase FROM project_invoices WHERE project_id=?', [req.params.id]);
    const phase_number = max_phase + 1;
    const base_amount = parseFloat(proj.approved_budget || proj.quotation_value || 0);
    const invoice_amount = +(base_amount * claiming / 100).toFixed(2);
    const cumulative_percentage = +(parseFloat(total_claimed) + claiming).toFixed(2);
    const invoice_number = `INV-${proj.project_number}-P${phase_number}`;

    const [r] = await conn.query(
      `INSERT INTO project_invoices (project_id,invoice_number,phase_number,claim_percentage,cumulative_percentage,base_amount,invoice_amount,invoice_date,due_date,notes,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [req.params.id, invoice_number, phase_number, claiming, cumulative_percentage, base_amount, invoice_amount, invoice_date, due_date||null, notes||null, req.user.id]
    );
    await conn.commit();
    res.status(201).json(successResponse({ id: r.insertId, invoice_number, invoice_amount, cumulative_percentage, phase_number }, 'Invoice raised successfully'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.updateInvoiceStatus = async (req, res) => {
  try {
    const { status, payment_date, payment_reference } = req.body;
    const allowed = ['draft','submitted','paid','cancelled'];
    if (!allowed.includes(status)) return res.status(400).json(errorResponse('Invalid status'));
    const [[inv]] = await pool.query('SELECT * FROM project_invoices WHERE id=? AND project_id=?', [req.params.invId, req.params.id]);
    if (!inv) return res.status(404).json(errorResponse('Invoice not found'));
    if (inv.status === 'paid' && status !== 'paid') return res.status(400).json(errorResponse('A paid invoice cannot be changed'));
    await pool.query(
      `UPDATE project_invoices SET status=?, payment_date=?, payment_reference=? WHERE id=?`,
      [status, (status==='paid' && payment_date) ? payment_date : (inv.payment_date||null), payment_reference||inv.payment_reference||null, inv.id]
    );
    res.json(successResponse(null, `Invoice marked as ${status}`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteProjectInvoice = async (req, res) => {
  try {
    const [[inv]] = await pool.query('SELECT * FROM project_invoices WHERE id=? AND project_id=?', [req.params.invId, req.params.id]);
    if (!inv) return res.status(404).json(errorResponse('Invoice not found'));
    if (inv.status !== 'draft') return res.status(400).json(errorResponse('Only draft invoices can be deleted'));
    await pool.query('DELETE FROM project_invoices WHERE id=?', [inv.id]);
    res.json(successResponse(null, 'Invoice deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
