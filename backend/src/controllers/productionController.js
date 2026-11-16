const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ── Bill of Materials ─────────────────────────────────────────────────────────
exports.getBOMs = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT b.*, p.product_name, p.product_code, u.uom_name AS unit_name, COUNT(bl.id) AS component_count FROM bill_of_materials b LEFT JOIN products p ON p.id = b.product_id LEFT JOIN units_of_measure u ON u.id = b.unit_id LEFT JOIN bom_lines bl ON bl.bom_id = b.id GROUP BY b.id ORDER BY p.product_name`);
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getBOMById = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT b.*, p.product_name, p.product_code FROM bill_of_materials b LEFT JOIN products p ON p.id = b.product_id WHERE b.id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('BOM not found'));
    const [lines] = await pool.query(`SELECT bl.*, p.product_name, p.product_code, p.cost_price, u.uom_name AS unit_name FROM bom_lines bl LEFT JOIN products p ON p.id = bl.component_id LEFT JOIN units_of_measure u ON u.id = bl.unit_id WHERE bl.bom_id = ? ORDER BY bl.line_no`, [req.params.id]);
    res.json(successResponse({ ...rows[0], lines }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createBOM = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const bom_number = await generateDocNumber(conn, 'BOM');
    const { product_id, bom_version = '1.0', quantity = 1, unit_id, notes, lines = [] } = req.body;
    if (!product_id) return res.status(400).json(errorResponse('Product is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one component is required'));
    const [result] = await conn.query(`INSERT INTO bill_of_materials (bom_number, product_id, bom_version, quantity, unit_id, notes, created_by) VALUES (?,?,?,?,?,?,?)`, [bom_number, product_id, bom_version, quantity, unit_id || null, notes, req.user.id]);
    const bomId = result.insertId;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(`INSERT INTO bom_lines (bom_id, line_no, component_id, quantity, unit_id, scrap_pct, notes) VALUES (?,?,?,?,?,?,?)`, [bomId, i + 1, l.component_id, l.quantity, l.unit_id || null, l.scrap_pct || 0, l.notes || null]);
    }
    await conn.commit();
    res.status(201).json(successResponse({ id: bomId, bom_number }, 'BOM created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Production Orders ─────────────────────────────────────────────────────────
exports.getProductionOrders = async (req, res) => {
  try {
    const { search = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(po.order_number LIKE ? OR p.product_name LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    if (status) { where.push('po.status = ?'); params.push(status); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM production_orders po LEFT JOIN products p ON p.id = po.product_id ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT po.*, p.product_name, p.product_code, w.warehouse_name, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name FROM production_orders po LEFT JOIN products p ON p.id = po.product_id LEFT JOIN warehouses w ON w.id = po.warehouse_id LEFT JOIN users u ON u.id = po.created_by ${whereClause} ORDER BY po.created_at DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createProductionOrder = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const order_number = await generateDocNumber(conn, 'MFG');
    const { order_date, planned_start, planned_end, product_id, bom_id, planned_qty, warehouse_id, sales_order_id, notes } = req.body;
    if (!product_id || !planned_qty) return res.status(400).json(errorResponse('Product and quantity are required'));

    const [result] = await conn.query(`INSERT INTO production_orders (order_number, order_date, planned_start, planned_end, product_id, bom_id, planned_qty, warehouse_id, sales_order_id, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [order_number, order_date, planned_start || null, planned_end || null, product_id, bom_id || null, planned_qty, warehouse_id || null, sales_order_id || null, notes, req.user.id]);
    const orderId = result.insertId;

    // Load BOM lines to plan material issues
    if (bom_id) {
      const [bomLines] = await conn.query('SELECT * FROM bom_lines WHERE bom_id = ?', [bom_id]);
      const [bom] = await conn.query('SELECT quantity AS bom_qty FROM bill_of_materials WHERE id = ?', [bom_id]);
      const multiplier = parseFloat(planned_qty) / parseFloat(bom[0]?.bom_qty || 1);
      for (const line of bomLines) {
        await conn.query(`INSERT INTO production_material_issues (production_id, product_id, bom_line_id, planned_qty) VALUES (?,?,?,?)`,
          [orderId, line.component_id, line.id, parseFloat(line.quantity) * multiplier * (1 + parseFloat(line.scrap_pct || 0) / 100)]);
      }
    }

    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'production_orders', record_id: orderId, new_values: { order_number, product_id } });
    await conn.commit();
    res.status(201).json(successResponse({ id: orderId, order_number }, 'Production order created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateProductionStatus = async (req, res) => {
  try {
    const { status, actual_start, actual_end, produced_qty, rejected_qty } = req.body;
    await pool.query('UPDATE production_orders SET status=?, actual_start=?, actual_end=?, produced_qty=?, rejected_qty=?, updated_at=NOW() WHERE id=?',
      [status, actual_start || null, actual_end || null, produced_qty || 0, rejected_qty || 0, req.params.id]);
    res.json(successResponse(null, 'Production order updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getProductionDashboard = async (req, res) => {
  try {
    const [[stats]] = await pool.query(`SELECT COUNT(*) AS total, SUM(CASE WHEN status='in_progress' THEN 1 ELSE 0 END) AS in_progress, SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed, SUM(CASE WHEN status='draft' OR status='released' THEN 1 ELSE 0 END) AS planned, SUM(planned_qty) AS total_planned, SUM(produced_qty) AS total_produced FROM production_orders WHERE status != 'cancelled'`);
    const [recent] = await pool.query(`SELECT po.order_number, po.order_date, po.status, po.planned_qty, po.produced_qty, p.product_name FROM production_orders po LEFT JOIN products p ON p.id = po.product_id ORDER BY po.created_at DESC LIMIT 8`);
    res.json(successResponse({ stats, recent_orders: recent }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
