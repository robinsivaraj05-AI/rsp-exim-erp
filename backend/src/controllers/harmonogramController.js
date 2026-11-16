const { pool } = require('../config/database');
const { successResponse, errorResponse } = require('../utils/helpers');

const POS_SELECT = `
  SELECT  sp.*,
          d.dept_name AS department_name,
          e.full_name, e.employee_code, e.position AS emp_role,
          COALESCE(e.basic_salary,0) AS basic_salary,
          COALESCE(e.housing_allowance,0) AS housing_allowance,
          COALESCE(e.transport_allowance,0) AS transport_allowance,
          COALESCE(e.other_allowance,0) AS other_allowance,
          (COALESCE(e.basic_salary,0)+COALESCE(e.housing_allowance,0)+COALESCE(e.transport_allowance,0)+COALESCE(e.other_allowance,0)) AS actual_ctc
  FROM    staff_positions sp
  LEFT JOIN departments d ON d.id = sp.department_id
  LEFT JOIN employees   e ON e.id = sp.employee_id`;

exports.getHarmonogram = async (req, res) => {
  try {
    const [positions]  = await pool.query(`${POS_SELECT} ORDER BY sp.department_id, sp.sort_order, sp.position_grade, sp.id`);
    const [unassigned] = await pool.query(`
      SELECT e.id, e.full_name, e.employee_code, e.position AS emp_role, e.is_active,
             COALESCE(e.basic_salary,0) AS basic_salary,
             COALESCE(e.housing_allowance,0) AS housing_allowance,
             COALESCE(e.transport_allowance,0) AS transport_allowance,
             COALESCE(e.other_allowance,0) AS other_allowance,
             (COALESCE(e.basic_salary,0)+COALESCE(e.housing_allowance,0)+COALESCE(e.transport_allowance,0)+COALESCE(e.other_allowance,0)) AS actual_ctc,
             d.dept_name AS department_name
      FROM   employees e
      LEFT JOIN departments  d  ON d.id  = e.department_id
      LEFT JOIN staff_positions sp ON sp.employee_id = e.id
      WHERE  e.is_active = 1 AND sp.id IS NULL
      ORDER BY e.full_name
    `);
    const [departments] = await pool.query(`SELECT id, dept_name FROM departments ORDER BY dept_name`);
    res.json(successResponse({ positions, unassigned, departments }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createPosition = async (req, res) => {
  try {
    const { department_id, position_title, position_grade = 'mid', budgeted_ctc = 0, sort_order = 0, notes } = req.body;
    if (!position_title?.trim()) return res.status(400).json(errorResponse('Position title is required'));
    const [result] = await pool.query(
      `INSERT INTO staff_positions (department_id, position_title, position_grade, budgeted_ctc, status, sort_order, notes)
       VALUES (?,?,?,?,?,?,?)`,
      [department_id || null, position_title.trim(), position_grade, parseFloat(budgeted_ctc) || 0, 'vacant', parseInt(sort_order) || 0, notes || null]
    );
    const [[pos]] = await pool.query(`${POS_SELECT} WHERE sp.id = ?`, [result.insertId]);
    res.status(201).json(successResponse(pos, 'Position created'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updatePosition = async (req, res) => {
  try {
    const { id } = req.params;
    const { department_id, position_title, position_grade, budgeted_ctc, sort_order, notes } = req.body;
    const [[existing]] = await pool.query(`SELECT id FROM staff_positions WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json(errorResponse('Position not found'));
    await pool.query(
      `UPDATE staff_positions SET department_id=?, position_title=?, position_grade=?, budgeted_ctc=?, sort_order=?, notes=? WHERE id=?`,
      [department_id || null, position_title.trim(), position_grade, parseFloat(budgeted_ctc) || 0, parseInt(sort_order) || 0, notes || null, id]
    );
    const [[pos]] = await pool.query(`${POS_SELECT} WHERE sp.id = ?`, [id]);
    res.json(successResponse(pos, 'Position updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deletePosition = async (req, res) => {
  try {
    const { id } = req.params;
    const [[pos]] = await pool.query(`SELECT id, status FROM staff_positions WHERE id = ?`, [id]);
    if (!pos) return res.status(404).json(errorResponse('Position not found'));
    if (pos.status === 'filled') return res.status(400).json(errorResponse('Cannot delete a filled position — unassign the employee first'));
    await pool.query(`DELETE FROM staff_positions WHERE id = ?`, [id]);
    res.json(successResponse(null, 'Position deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.assignEmployee = async (req, res) => {
  try {
    const { id } = req.params;
    const { employee_id } = req.body;
    if (!employee_id) return res.status(400).json(errorResponse('employee_id is required'));
    // Ensure employee not already in another position
    const [[clash]] = await pool.query(`SELECT id FROM staff_positions WHERE employee_id = ? AND id != ?`, [employee_id, id]);
    if (clash) return res.status(400).json(errorResponse('This employee is already assigned to another position'));
    await pool.query(`UPDATE staff_positions SET employee_id = ?, status = 'filled' WHERE id = ?`, [employee_id, id]);
    const [[pos]] = await pool.query(`${POS_SELECT} WHERE sp.id = ?`, [id]);
    res.json(successResponse(pos, 'Employee assigned'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.unassignEmployee = async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query(`UPDATE staff_positions SET employee_id = NULL, status = 'vacant' WHERE id = ?`, [id]);
    const [[pos]] = await pool.query(`${POS_SELECT} WHERE sp.id = ?`, [id]);
    res.json(successResponse(pos, 'Employee unassigned — position is now vacant'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.freezePosition = async (req, res) => {
  try {
    const { id } = req.params;
    const [[pos]] = await pool.query(`SELECT id, status FROM staff_positions WHERE id = ?`, [id]);
    if (!pos) return res.status(404).json(errorResponse('Position not found'));
    if (pos.status === 'filled') return res.status(400).json(errorResponse('Unassign the employee before freezing'));
    await pool.query(`UPDATE staff_positions SET status = 'frozen' WHERE id = ?`, [id]);
    res.json(successResponse(null, 'Position frozen'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.activatePosition = async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query(`UPDATE staff_positions SET status = 'vacant' WHERE id = ?`, [id]);
    res.json(successResponse(null, 'Position activated — now vacant'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
