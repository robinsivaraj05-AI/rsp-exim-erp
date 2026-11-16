const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

exports.getShipments = async (req, res) => {
  try {
    const { search = '', type = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(s.shipment_number LIKE ? OR s.bl_number LIKE ? OR s.container_number LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (type) { where.push('s.shipment_type = ?'); params.push(type); }
    if (status) { where.push('s.status = ?'); params.push(status); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM shipments s ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT s.*, sl.name AS shipping_line_name, sup.company_name AS supplier_name, c.company_name AS customer_name, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name
       FROM shipments s LEFT JOIN shipping_lines sl ON sl.id = s.shipping_line_id LEFT JOIN suppliers sup ON sup.id = s.supplier_id LEFT JOIN customers c ON c.id = s.customer_id LEFT JOIN users u ON u.id = s.created_by
       ${whereClause} ORDER BY s.shipment_date DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getShipmentById = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT s.*, sl.name AS shipping_line_name, sup.company_name AS supplier_name, c.company_name AS customer_name FROM shipments s LEFT JOIN shipping_lines sl ON sl.id = s.shipping_line_id LEFT JOIN suppliers sup ON sup.id = s.supplier_id LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Shipment not found'));
    const [items] = await pool.query(`SELECT si.*, p.product_name, p.product_code FROM shipment_items si LEFT JOIN products p ON p.id = si.product_id WHERE si.shipment_id = ?`, [req.params.id]);
    const [docs] = await pool.query(`SELECT * FROM shipment_documents WHERE shipment_id = ? ORDER BY created_at DESC`, [req.params.id]);
    res.json(successResponse({ ...rows[0], items, documents: docs }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createShipment = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const shipment_number = await generateDocNumber(conn, 'SHP');
    const { shipment_type, shipment_date, eta_date, supplier_id, customer_id, shipping_line_id, freight_forwarder, customs_broker, transport_mode = 'sea', vessel_name, voyage_number, flight_number, container_number, container_type, bl_number, port_of_loading, port_of_discharge, country_of_origin, country_of_dest, currency_code = 'AED', cargo_value = 0, freight_cost = 0, insurance_cost = 0, customs_duty = 0, other_charges = 0, incoterms, po_id, so_id, invoice_ref, notes, items = [] } = req.body;
    if (!shipment_type || !shipment_date) return res.status(400).json(errorResponse('Shipment type and date are required'));
    const total_landed_cost = parseFloat(cargo_value) + parseFloat(freight_cost) + parseFloat(insurance_cost) + parseFloat(customs_duty) + parseFloat(other_charges);
    const [result] = await conn.query(
      `INSERT INTO shipments (shipment_number, shipment_type, shipment_date, eta_date, supplier_id, customer_id, shipping_line_id, freight_forwarder, customs_broker, transport_mode, vessel_name, voyage_number, flight_number, container_number, container_type, bl_number, port_of_loading, port_of_discharge, country_of_origin, country_of_dest, currency_code, cargo_value, freight_cost, insurance_cost, customs_duty, other_charges, total_landed_cost, incoterms, po_id, so_id, invoice_ref, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [shipment_number, shipment_type, shipment_date, eta_date || null, supplier_id || null, customer_id || null, shipping_line_id || null, freight_forwarder || null, customs_broker || null, transport_mode, vessel_name || null, voyage_number || null, flight_number || null, container_number || null, container_type || null, bl_number || null, port_of_loading || null, port_of_discharge || null, country_of_origin || null, country_of_dest || null, currency_code, cargo_value, freight_cost, insurance_cost, customs_duty, other_charges, total_landed_cost, incoterms || null, po_id || null, so_id || null, invoice_ref || null, notes, req.user.id]
    );
    const shipId = result.insertId;
    for (const item of items) {
      await conn.query(`INSERT INTO shipment_items (shipment_id, product_id, description, hs_code, quantity, unit_id, unit_weight_kg, total_weight_kg, packages, declared_value) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [shipId, item.product_id || null, item.description, item.hs_code || null, item.quantity, item.unit_id || null, item.unit_weight_kg || null, item.total_weight_kg || null, item.packages || null, item.declared_value || null]);
    }
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'shipments', record_id: shipId, new_values: { shipment_number, shipment_type } });
    await conn.commit();
    res.status(201).json(successResponse({ id: shipId, shipment_number }, 'Shipment created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateShipmentStatus = async (req, res) => {
  try {
    const { status, ata_date, atd_date } = req.body;
    await pool.query('UPDATE shipments SET status=?, ata_date=?, atd_date=?, updated_at=NOW() WHERE id=?', [status, ata_date || null, atd_date || null, req.params.id]);
    res.json(successResponse(null, 'Shipment status updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getShipmentDashboard = async (req, res) => {
  try {
    const [[stats]] = await pool.query(`SELECT COUNT(*) AS total, SUM(CASE WHEN shipment_type='import' THEN 1 ELSE 0 END) AS imports, SUM(CASE WHEN shipment_type='export' THEN 1 ELSE 0 END) AS exports, SUM(CASE WHEN status='in_transit' THEN 1 ELSE 0 END) AS in_transit, SUM(CASE WHEN status='draft' OR status='booked' THEN 1 ELSE 0 END) AS pending, SUM(total_landed_cost) AS total_value FROM shipments WHERE status != 'cancelled'`);
    const [recent] = await pool.query(`SELECT s.shipment_number, s.shipment_type, s.shipment_date, s.eta_date, s.status, s.total_landed_cost, sl.name AS shipping_line FROM shipments s LEFT JOIN shipping_lines sl ON sl.id = s.shipping_line_id ORDER BY s.created_at DESC LIMIT 8`);
    res.json(successResponse({ stats, recent_shipments: recent }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getShippingLines = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM shipping_lines WHERE is_active = 1 ORDER BY name');
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
