const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ── Product Categories ────────────────────────────────────────────────────────
exports.getCategories = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT pc.*, COUNT(p.id) AS product_count FROM product_categories pc LEFT JOIN products p ON p.category_id = pc.id GROUP BY pc.id ORDER BY pc.category_name');
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createCategory = async (req, res) => {
  try {
    const { category_code, category_name, parent_id, description } = req.body;
    if (!category_code || !category_name) return res.status(400).json(errorResponse('Code and name are required'));
    const [result] = await pool.query('INSERT INTO product_categories (category_code, category_name, parent_id, description) VALUES (?,?,?,?)', [category_code, category_name, parent_id || null, description]);
    res.status(201).json(successResponse({ id: result.insertId }, 'Category created'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Products ──────────────────────────────────────────────────────────────────
exports.getProducts = async (req, res) => {
  try {
    const { search = '', category_id = '', type = '', low_stock = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];

    if (search) { where.push('(p.product_code LIKE ? OR p.product_name LIKE ? OR p.barcode LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (category_id) { where.push('p.category_id = ?'); params.push(category_id); }
    if (type) { where.push('p.product_type = ?'); params.push(type); }
    if (low_stock === 'true') { where.push('p.track_inventory = 1 AND COALESCE(sb.total_qty, 0) <= p.reorder_level'); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(DISTINCT p.id) AS total FROM products p LEFT JOIN (SELECT product_id, SUM(quantity) AS total_qty FROM stock_balances GROUP BY product_id) sb ON sb.product_id = p.id ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT p.*, pc.category_name, u.uom_name AS unit_name,
              COALESCE(sb.total_qty, 0) AS stock_qty,
              COALESCE(sb.reserved_qty, 0) AS reserved_qty,
              COALESCE(sb.total_qty, 0) - COALESCE(sb.reserved_qty, 0) AS available_qty
       FROM products p
       LEFT JOIN product_categories pc ON pc.id = p.category_id
       LEFT JOIN units_of_measure u ON u.id = p.unit_id
       LEFT JOIN (SELECT product_id, SUM(quantity) AS total_qty, SUM(reserved_qty) AS reserved_qty FROM stock_balances GROUP BY product_id) sb ON sb.product_id = p.id
       ${whereClause}
       ORDER BY p.product_name ASC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getProductById = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.*, pc.category_name, u.uom_name AS unit_name,
              COALESCE(sb.total_qty, 0) AS stock_qty
       FROM products p
       LEFT JOIN product_categories pc ON pc.id = p.category_id
       LEFT JOIN units_of_measure u ON u.id = p.unit_id
       LEFT JOIN (SELECT product_id, SUM(quantity) AS total_qty FROM stock_balances GROUP BY product_id) sb ON sb.product_id = p.id
       WHERE p.id = ?`, [req.params.id]
    );
    if (!rows.length) return res.status(404).json(errorResponse('Product not found'));
    const [balances] = await pool.query(
      `SELECT sb.*, w.warehouse_name, wl.location_code FROM stock_balances sb JOIN warehouses w ON w.id = sb.warehouse_id LEFT JOIN warehouse_locations wl ON wl.id = sb.location_id WHERE sb.product_id = ?`, [req.params.id]
    );
    res.json(successResponse({ ...rows[0], stock_balances: balances }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createProduct = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const product_code = await generateDocNumber(conn, 'PROD_CODE');
    const { product_name, description, category_id, unit_id, barcode, hs_code, product_type = 'finished_good', cost_price = 0, selling_price = 0, currency_code = 'AED', track_inventory = 1, reorder_level = 0, reorder_qty = 0, min_stock = 0, max_stock = 0, weight_kg, notes, is_active = 1 } = req.body;
    if (!product_name) return res.status(400).json(errorResponse('Product name is required'));

    const [result] = await conn.query(
      `INSERT INTO products (product_code, product_name, description, category_id, unit_id, barcode, hs_code, product_type, cost_price, selling_price, currency_code, track_inventory, reorder_level, reorder_qty, min_stock, max_stock, weight_kg, notes, is_active, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [product_code, product_name, description, category_id || null, unit_id || null, barcode || null, hs_code || null, product_type, cost_price, selling_price, currency_code, track_inventory, reorder_level, reorder_qty, min_stock, max_stock, weight_kg || null, notes, is_active, req.user.id]
    );
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'products', record_id: result.insertId, new_values: { product_code, product_name } });
    await conn.commit();
    res.status(201).json(successResponse({ id: result.insertId, product_code }, 'Product created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateProduct = async (req, res) => {
  try {
    const { product_name, description, category_id, unit_id, barcode, hs_code, product_type, cost_price, selling_price, track_inventory, reorder_level, reorder_qty, min_stock, max_stock, weight_kg, notes, is_active } = req.body;
    await pool.query(
      `UPDATE products SET product_name=?, description=?, category_id=?, unit_id=?, barcode=?, hs_code=?, product_type=?, cost_price=?, selling_price=?, track_inventory=?, reorder_level=?, reorder_qty=?, min_stock=?, max_stock=?, weight_kg=?, notes=?, is_active=? WHERE id=?`,
      [product_name, description, category_id || null, unit_id || null, barcode || null, hs_code || null, product_type, cost_price, selling_price, track_inventory, reorder_level, reorder_qty, min_stock, max_stock, weight_kg || null, notes, is_active, req.params.id]
    );
    res.json(successResponse(null, 'Product updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Warehouses ────────────────────────────────────────────────────────────────
exports.getWarehouses = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT w.*, CONCAT(u.first_name, ' ', u.last_name) AS manager_name, COUNT(DISTINCT wl.id) AS location_count, COUNT(DISTINCT sb.product_id) AS product_count
       FROM warehouses w LEFT JOIN users u ON u.id = w.manager_id LEFT JOIN warehouse_locations wl ON wl.warehouse_id = w.id LEFT JOIN stock_balances sb ON sb.warehouse_id = w.id WHERE w.is_active = 1 GROUP BY w.id ORDER BY w.warehouse_name`
    );
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createWarehouse = async (req, res) => {
  try {
    const code = await generateDocNumber(pool, 'WH');
    const { warehouse_name, warehouse_type = 'main', address, city, country_code, manager_id, notes } = req.body;
    const [result] = await pool.query('INSERT INTO warehouses (warehouse_code, warehouse_name, warehouse_type, address, city, country_code, manager_id, notes) VALUES (?,?,?,?,?,?,?,?)', [code, warehouse_name, warehouse_type, address, city, country_code, manager_id || null, notes]);
    res.status(201).json(successResponse({ id: result.insertId, warehouse_code: code }, 'Warehouse created'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Stock Movements ───────────────────────────────────────────────────────────
exports.getStockMovements = async (req, res) => {
  try {
    const { product_id = '', warehouse_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (product_id) { where.push('sm.product_id = ?'); params.push(product_id); }
    if (warehouse_id) { where.push('(sm.from_warehouse_id = ? OR sm.to_warehouse_id = ?)'); params.push(warehouse_id, warehouse_id); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM stock_movements sm ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT sm.*, p.product_name, p.product_code, fw.warehouse_name AS from_warehouse, tw.warehouse_name AS to_warehouse, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name
       FROM stock_movements sm LEFT JOIN products p ON p.id = sm.product_id LEFT JOIN warehouses fw ON fw.id = sm.from_warehouse_id LEFT JOIN warehouses tw ON tw.id = sm.to_warehouse_id LEFT JOIN users u ON u.id = sm.created_by
       ${whereClause} ORDER BY sm.created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createStockMovement = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const movement_number = await generateDocNumber(conn, 'MOV');
    const { movement_date, movement_type, product_id, from_warehouse_id, to_warehouse_id, quantity, unit_cost = 0, batch_number, reference_type, reference_number, notes } = req.body;

    if (!product_id || !quantity || !movement_type) return res.status(400).json(errorResponse('Product, quantity and movement type are required'));

    const [result] = await conn.query(
      `INSERT INTO stock_movements (movement_number, movement_date, movement_type, product_id, from_warehouse_id, to_warehouse_id, quantity, unit_cost, batch_number, reference_type, reference_number, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [movement_number, movement_date, movement_type, product_id, from_warehouse_id || null, to_warehouse_id || null, quantity, unit_cost, batch_number || null, reference_type || null, reference_number || null, notes, req.user.id]
    );

    // Update stock_balances
    if (['receipt', 'transfer_in', 'return_in', 'opening', 'adjustment'].includes(movement_type) && to_warehouse_id) {
      await upsertStockBalance(conn, product_id, to_warehouse_id, null, quantity, unit_cost);
    }
    if (['issue', 'transfer_out', 'return_out'].includes(movement_type) && from_warehouse_id) {
      await upsertStockBalance(conn, product_id, from_warehouse_id, null, -quantity, unit_cost);
    }

    await conn.commit();
    res.status(201).json(successResponse({ id: result.insertId, movement_number }, 'Stock movement recorded'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

async function upsertStockBalance(conn, product_id, warehouse_id, location_id, qty_delta, unit_cost) {
  const [existing] = await conn.query('SELECT id, quantity, avg_cost FROM stock_balances WHERE product_id = ? AND warehouse_id = ? AND (location_id = ? OR (location_id IS NULL AND ? IS NULL))', [product_id, warehouse_id, location_id, location_id]);
  if (existing.length) {
    const newQty = parseFloat(existing[0].quantity) + parseFloat(qty_delta);
    let newAvgCost = existing[0].avg_cost;
    if (qty_delta > 0 && unit_cost > 0) {
      newAvgCost = ((parseFloat(existing[0].quantity) * parseFloat(existing[0].avg_cost)) + (parseFloat(qty_delta) * parseFloat(unit_cost))) / newQty;
    }
    await conn.query('UPDATE stock_balances SET quantity = ?, avg_cost = ?, last_movement = NOW() WHERE id = ?', [Math.max(0, newQty), newAvgCost, existing[0].id]);
  } else if (qty_delta > 0) {
    await conn.query('INSERT INTO stock_balances (product_id, warehouse_id, location_id, quantity, avg_cost, last_movement) VALUES (?,?,?,?,?,NOW())', [product_id, warehouse_id, location_id, qty_delta, unit_cost || 0]);
  }
}

// ── Stock Balances ────────────────────────────────────────────────────────────
exports.getStockBalances = async (req, res) => {
  try {
    const { product_id = '', warehouse_id = '', low_stock = '', search = '' } = req.query;
    let where = [], params = [];
    if (product_id) { where.push('sb.product_id = ?'); params.push(product_id); }
    if (warehouse_id) { where.push('sb.warehouse_id = ?'); params.push(warehouse_id); }
    if (low_stock === 'true') { where.push('sb.quantity <= p.reorder_level AND p.reorder_level > 0'); }
    if (search) { where.push('(p.product_code LIKE ? OR p.product_name LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    where.push('sb.quantity > 0');
    const whereClause = 'WHERE ' + where.join(' AND ');
    const [rows] = await pool.query(
      `SELECT sb.id, sb.product_id, sb.warehouse_id, sb.quantity, sb.reserved_qty, sb.available_qty, sb.avg_cost,
              ROUND(sb.quantity * sb.avg_cost, 2) AS stock_value,
              sb.last_movement,
              p.product_code, p.product_name, p.product_type, p.reorder_level, p.min_stock,
              u.uom_name AS unit_name,
              w.warehouse_code, w.warehouse_name,
              lm.notes AS last_remarks, lm.movement_type AS last_movement_type
       FROM stock_balances sb
       JOIN products p ON p.id = sb.product_id
       JOIN warehouses w ON w.id = sb.warehouse_id
       LEFT JOIN units_of_measure u ON u.id = p.unit_id
       LEFT JOIN (
         SELECT sm.product_id, COALESCE(sm.to_warehouse_id, sm.from_warehouse_id) AS w_id,
                sm.notes, sm.movement_type,
                ROW_NUMBER() OVER (PARTITION BY sm.product_id, COALESCE(sm.to_warehouse_id, sm.from_warehouse_id) ORDER BY sm.id DESC) AS rn
         FROM stock_movements sm WHERE sm.notes IS NOT NULL AND sm.notes != ''
       ) lm ON lm.product_id = sb.product_id AND lm.w_id = sb.warehouse_id AND lm.rn = 1
       ${whereClause}
       ORDER BY p.product_name, w.warehouse_name`,
      params
    );
    const [[totals]] = await pool.query(
      `SELECT COUNT(*) AS line_count, SUM(sb.quantity) AS total_qty, SUM(sb.quantity * sb.avg_cost) AS total_value
       FROM stock_balances sb JOIN products p ON p.id = sb.product_id WHERE sb.quantity > 0`
    );
    res.json(successResponse({ data: rows, totals }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Stock Adjustments ─────────────────────────────────────────────────────────
exports.getStockAdjustments = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT sa.*, w.warehouse_name, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name FROM stock_adjustments sa LEFT JOIN warehouses w ON w.id = sa.warehouse_id LEFT JOIN users u ON u.id = sa.created_by ORDER BY sa.created_at DESC LIMIT 50`
    );
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Dashboard ─────────────────────────────────────────────────────────────────
exports.getInventoryDashboard = async (req, res) => {
  try {
    const [[productStats]] = await pool.query(`SELECT COUNT(*) AS total_products, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_products FROM products`);
    const [[stockStats]] = await pool.query(`SELECT COUNT(DISTINCT product_id) AS stocked_items, SUM(quantity * avg_cost) AS total_value FROM stock_balances WHERE quantity > 0`);
    const [lowStock] = await pool.query(`SELECT p.product_code, p.product_name, p.reorder_level, COALESCE(SUM(sb.quantity),0) AS stock_qty FROM products p LEFT JOIN stock_balances sb ON sb.product_id = p.id WHERE p.track_inventory = 1 GROUP BY p.id HAVING stock_qty <= p.reorder_level AND p.reorder_level > 0 ORDER BY stock_qty ASC LIMIT 10`);
    const [warehouseValues] = await pool.query(`SELECT w.warehouse_name, COUNT(DISTINCT sb.product_id) AS products, SUM(sb.quantity * sb.avg_cost) AS total_value FROM warehouses w LEFT JOIN stock_balances sb ON sb.warehouse_id = w.id WHERE w.is_active = 1 GROUP BY w.id`);
    res.json(successResponse({ product_stats: productStats, stock_stats: stockStats, low_stock_items: lowStock, warehouse_values: warehouseValues }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getProductsList = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, product_code, product_name, unit_id, cost_price, selling_price, track_inventory FROM products WHERE is_active = 1 ORDER BY product_name');
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Issue Slips ───────────────────────────────────────────────────────────────

exports.getIssueSlips = async (req, res) => {
  try {
    const { search = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(isl.issue_number LIKE ? OR isl.issued_to LIKE ? OR isl.department LIKE ? OR isl.project_ref LIKE ?)'); params.push(`%${search}%`,`%${search}%`,`%${search}%`,`%${search}%`); }
    if (status) { where.push('isl.status = ?'); params.push(status); }
    const wc = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM issue_slips isl ${wc}`, params);
    const [rows] = await pool.query(
      `SELECT isl.*, w.warehouse_name, CONCAT(u.first_name,' ',u.last_name) AS created_by_name,
              COUNT(isl2.id) AS line_count
       FROM issue_slips isl
       LEFT JOIN warehouses w ON w.id = isl.warehouse_id
       LEFT JOIN users u ON u.id = isl.created_by
       LEFT JOIN issue_slip_lines isl2 ON isl2.slip_id = isl.id
       ${wc} GROUP BY isl.id ORDER BY isl.created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: { total, page: parseInt(page), limit: parseInt(limit), totalPages: Math.ceil(total / limit) } }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getIssueSlipById = async (req, res) => {
  try {
    const [[slip]] = await pool.query(
      `SELECT isl.*, w.warehouse_name, CONCAT(u.first_name,' ',u.last_name) AS created_by_name
       FROM issue_slips isl LEFT JOIN warehouses w ON w.id = isl.warehouse_id LEFT JOIN users u ON u.id = isl.created_by
       WHERE isl.id = ?`, [req.params.id]
    );
    if (!slip) return res.status(404).json(errorResponse('Issue slip not found'));
    const [lines] = await pool.query(
      `SELECT isl.*, p.product_code, p.product_name, um.uom_name AS unit_name,
              COALESCE(sb.available_qty, 0) AS available_qty
       FROM issue_slip_lines isl
       JOIN products p ON p.id = isl.product_id
       LEFT JOIN units_of_measure um ON um.id = p.unit_id
       LEFT JOIN stock_balances sb ON sb.product_id = isl.product_id AND sb.warehouse_id = (SELECT warehouse_id FROM issue_slips WHERE id = isl.slip_id)
       WHERE isl.slip_id = ? ORDER BY isl.line_no`, [req.params.id]
    );
    res.json(successResponse({ ...slip, lines }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createIssueSlip = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { issue_date, issued_to, department, purpose, warehouse_id, project_ref, authorized_by, notes, lines = [] } = req.body;
    if (!issued_to) return res.status(400).json(errorResponse('Issued To is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one item is required'));
    if (!warehouse_id) return res.status(400).json(errorResponse('Warehouse is required'));

    const issue_number = await generateDocNumber(conn, 'ISS');
    let totalValue = 0;

    // Validate stock availability
    for (const l of lines) {
      const qty = parseFloat(l.quantity) || 0;
      if (qty <= 0) return res.status(400).json(errorResponse(`Invalid quantity for line ${l.line_no}`));
      const [[bal]] = await conn.query('SELECT available_qty, avg_cost FROM stock_balances WHERE product_id = ? AND warehouse_id = ?', [l.product_id, warehouse_id]);
      const available = parseFloat(bal?.available_qty || 0);
      if (available < qty) {
        const [[prod]] = await conn.query('SELECT product_name FROM products WHERE id = ?', [l.product_id]);
        return res.status(400).json(errorResponse(`Insufficient stock for ${prod?.product_name}: available ${available}, requested ${qty}`));
      }
    }

    const [result] = await conn.query(
      `INSERT INTO issue_slips (issue_number, issue_date, issued_to, department, purpose, warehouse_id, project_ref, authorized_by, notes, status, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,'issued',?)`,
      [issue_number, issue_date || new Date().toISOString().slice(0,10), issued_to, department||null, purpose||null, warehouse_id, project_ref||null, authorized_by||null, notes||null, req.user.id]
    );
    const slipId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const qty = parseFloat(l.quantity);
      const [[bal]] = await conn.query('SELECT avg_cost FROM stock_balances WHERE product_id = ? AND warehouse_id = ?', [l.product_id, warehouse_id]);
      const unitCost = parseFloat(bal?.avg_cost || l.unit_cost || 0);
      totalValue += qty * unitCost;

      // Create stock movement
      const mov_number = await generateDocNumber(conn, 'MOV');
      const [movResult] = await conn.query(
        `INSERT INTO stock_movements (movement_number, movement_date, movement_type, product_id, from_warehouse_id, quantity, unit_cost, reference_type, reference_id, reference_number, notes, created_by)
         VALUES (?,NOW(),'issue',?,?,?,?,'ISS',?,?,?,?)`,
        [mov_number, l.product_id, warehouse_id, qty, unitCost, slipId, issue_number, `Issued to: ${issued_to}${department ? ' / '+department : ''}`, req.user.id]
      );
      // Deduct from stock balance
      await conn.query('UPDATE stock_balances SET quantity = quantity - ?, last_movement = NOW() WHERE product_id = ? AND warehouse_id = ?', [qty, l.product_id, warehouse_id]);

      await conn.query(
        'INSERT INTO issue_slip_lines (slip_id, line_no, product_id, quantity, unit_cost, movement_id) VALUES (?,?,?,?,?,?)',
        [slipId, i + 1, l.product_id, qty, unitCost, movResult.insertId]
      );
    }

    await conn.query('UPDATE issue_slips SET total_value = ? WHERE id = ?', [totalValue, slipId]);
    await conn.commit();
    res.status(201).json(successResponse({ id: slipId, issue_number }, `Issue Slip ${issue_number} created`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.returnIssueSlip = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id } = req.params;
    const { remarks = '' } = req.body;
    const [[slip]] = await conn.query('SELECT * FROM issue_slips WHERE id = ?', [id]);
    if (!slip) return res.status(404).json(errorResponse('Issue slip not found'));
    if (slip.status === 'returned') return res.status(400).json(errorResponse('Already returned to stock'));
    const [lines] = await conn.query('SELECT * FROM issue_slip_lines WHERE slip_id = ?', [id]);
    for (const line of lines) {
      const mov_number = await generateDocNumber(conn, 'MOV');
      await conn.query(
        `INSERT INTO stock_movements (movement_number, movement_date, movement_type, product_id, to_warehouse_id, quantity, unit_cost, reference_type, reference_id, reference_number, notes, created_by) VALUES (?,NOW(),'return_in',?,?,?,?,'ISS',?,?,?,?)`,
        [mov_number, line.product_id, slip.warehouse_id, line.quantity, line.unit_cost || 0, slip.id, slip.issue_number, remarks || `Return of ${slip.issue_number}`, req.user.id]
      );
      await conn.query(
        'UPDATE stock_balances SET quantity = quantity + ?, last_movement = NOW() WHERE product_id = ? AND warehouse_id = ?',
        [line.quantity, line.product_id, slip.warehouse_id]
      );
    }
    await conn.query(
      'UPDATE issue_slips SET status = ?, return_remarks = ?, returned_at = NOW(), returned_by = ? WHERE id = ?',
      ['returned', remarks || null, req.user.id, id]
    );
    await conn.commit();
    res.json(successResponse({ id }, 'Materials returned to stock successfully'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateIssueSlip = async (req, res) => {
  try {
    const { issued_to, department, project_ref, purpose, authorized_by, notes } = req.body;
    const [[slip]] = await pool.query('SELECT status FROM issue_slips WHERE id = ?', [req.params.id]);
    if (!slip) return res.status(404).json(errorResponse('Issue slip not found'));
    if (slip.status === 'returned') return res.status(400).json(errorResponse('Cannot edit a returned slip'));
    if (!issued_to) return res.status(400).json(errorResponse('Issued To is required'));
    await pool.query(
      'UPDATE issue_slips SET issued_to = ?, department = ?, project_ref = ?, purpose = ?, authorized_by = ?, notes = ? WHERE id = ?',
      [issued_to, department || null, project_ref || null, purpose || null, authorized_by || null, notes || null, req.params.id]
    );
    res.json(successResponse({ id: req.params.id }, 'Issue slip updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteIssueSlip = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[slip]] = await conn.query('SELECT * FROM issue_slips WHERE id = ?', [req.params.id]);
    if (!slip) return res.status(404).json(errorResponse('Issue slip not found'));
    if (slip.status === 'issued') {
      const [lines] = await conn.query('SELECT * FROM issue_slip_lines WHERE slip_id = ?', [req.params.id]);
      for (const line of lines) {
        await conn.query(
          'UPDATE stock_balances SET quantity = quantity + ?, last_movement = NOW() WHERE product_id = ? AND warehouse_id = ?',
          [line.quantity, line.product_id, slip.warehouse_id]
        );
      }
    }
    await conn.query('DELETE FROM issue_slip_lines WHERE slip_id = ?', [req.params.id]);
    await conn.query('DELETE FROM issue_slips WHERE id = ?', [req.params.id]);
    await conn.commit();
    res.json(successResponse({ id: req.params.id }, 'Issue slip deleted'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};
