const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ─── STOCK HELPERS (shared with inventory module) ────────────────────────────

async function upsertStockBalance(conn, product_id, warehouse_id, location_id, qty_delta, unit_cost) {
  const [existing] = await conn.query(
    'SELECT id, quantity, avg_cost FROM stock_balances WHERE product_id = ? AND warehouse_id = ? AND (location_id = ? OR (location_id IS NULL AND ? IS NULL))',
    [product_id, warehouse_id, location_id, location_id]
  );
  if (existing.length) {
    const newQty = parseFloat(existing[0].quantity) + parseFloat(qty_delta);
    let newAvgCost = existing[0].avg_cost;
    if (qty_delta > 0 && unit_cost > 0) {
      newAvgCost = ((parseFloat(existing[0].quantity) * parseFloat(existing[0].avg_cost)) + (parseFloat(qty_delta) * parseFloat(unit_cost))) / newQty;
    }
    await conn.query(
      'UPDATE stock_balances SET quantity = ?, avg_cost = ?, last_movement = NOW() WHERE id = ?',
      [Math.max(0, newQty), newAvgCost, existing[0].id]
    );
  } else if (qty_delta > 0) {
    await conn.query(
      'INSERT INTO stock_balances (product_id, warehouse_id, location_id, quantity, avg_cost, last_movement) VALUES (?,?,?,?,?,NOW())',
      [product_id, warehouse_id, location_id, qty_delta, unit_cost || 0]
    );
  }
}

async function createStockMovement(conn, { movement_type, product_id, to_warehouse_id, from_warehouse_id, quantity, unit_cost, batch_number, expiry_date, reference_type, reference_id, reference_number, notes, created_by }) {
  const movement_number = await generateDocNumber(conn, 'MOV');
  const [result] = await conn.query(
    `INSERT INTO stock_movements (movement_number, movement_date, movement_type, product_id,
      from_warehouse_id, to_warehouse_id, quantity, unit_cost, batch_number, expiry_date,
      reference_type, reference_id, reference_number, notes, created_by)
     VALUES (?,NOW(),?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [movement_number, movement_type, product_id,
     from_warehouse_id || null, to_warehouse_id || null,
     quantity, unit_cost || 0, batch_number || null, expiry_date || null,
     reference_type || null, reference_id || null, reference_number || null,
     notes || null, created_by]
  );
  if (['receipt', 'transfer_in', 'return_in', 'opening', 'adjustment'].includes(movement_type) && to_warehouse_id) {
    await upsertStockBalance(conn, product_id, to_warehouse_id, null, quantity, unit_cost);
  }
  if (['issue', 'transfer_out', 'return_out'].includes(movement_type) && from_warehouse_id) {
    await upsertStockBalance(conn, product_id, from_warehouse_id, null, -quantity, unit_cost);
  }
  return { id: result.insertId, movement_number };
}

// ─── SUPPLIERS ────────────────────────────────────────────────────────────────

exports.getSuppliers = async (req, res) => {
  try {
    const { search = '', type = '', status = 'active', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let where = [];
    let params = [];

    if (search) {
      where.push('(s.supplier_code LIKE ? OR s.company_name LIKE ? OR s.contact_person LIKE ? OR s.email LIKE ?)');
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }
    if (type) { where.push('s.supplier_type = ?'); params.push(type); }
    if (status === 'active')   { where.push('s.is_active = 1'); }
    if (status === 'inactive') { where.push('s.is_active = 0'); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM suppliers s ${whereClause}`, params
    );

    const [rows] = await pool.query(
      `SELECT s.*,
              c.country_name,
              sp.total_orders, sp.outstanding_balance, sp.avg_lead_time_days
       FROM suppliers s
       LEFT JOIN countries c ON c.country_code = s.country_code
       LEFT JOIN supplier_performance sp ON sp.supplier_id = s.id
       ${whereClause}
       ORDER BY s.company_name ASC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getSupplierById = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.*, c.country_name,
              sp.total_orders, sp.total_order_value, sp.on_time_deliveries,
              sp.late_deliveries, sp.rejected_items, sp.avg_lead_time_days,
              sp.last_order_date, sp.last_payment_date, sp.outstanding_balance
       FROM suppliers s
       LEFT JOIN countries c ON c.country_code = s.country_code
       LEFT JOIN supplier_performance sp ON sp.supplier_id = s.id
       WHERE s.id = ?`, [req.params.id]
    );
    if (!rows.length) return res.status(404).json(errorResponse('Supplier not found'));

    const [contacts] = await pool.query(
      'SELECT * FROM supplier_contacts WHERE supplier_id = ? ORDER BY is_primary DESC', [req.params.id]
    );
    const [docs] = await pool.query(
      'SELECT * FROM supplier_documents WHERE supplier_id = ? ORDER BY created_at DESC', [req.params.id]
    );

    res.json(successResponse({ ...rows[0], contacts, documents: docs }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createSupplier = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const supplier_code = await generateDocNumber(conn, 'SUP');
    const {
      company_name, contact_person, email, phone, mobile, website,
      address_line1, address_line2, city, state_province, postal_code, country_code,
      tax_id, currency_code = 'AED', payment_terms = 30, credit_limit = 0,
      bank_name, bank_account, iban, swift_code,
      supplier_type = 'trader', rating = 3, notes,
      contacts = []
    } = req.body;

    if (!company_name) return res.status(400).json(errorResponse('Company name is required'));

    const [result] = await conn.query(
      `INSERT INTO suppliers (supplier_code, company_name, contact_person, email, phone, mobile, website,
        address_line1, address_line2, city, state_province, postal_code, country_code,
        tax_id, currency_code, payment_terms, credit_limit,
        bank_name, bank_account, iban, swift_code,
        supplier_type, rating, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [supplier_code, company_name, contact_person, email, phone, mobile, website,
       address_line1, address_line2, city, state_province, postal_code, country_code,
       tax_id, currency_code, payment_terms, credit_limit,
       bank_name, bank_account, iban, swift_code,
       supplier_type, rating, notes, req.user.id]
    );
    const supplierId = result.insertId;

    await conn.query('INSERT INTO supplier_performance (supplier_id) VALUES (?)', [supplierId]);

    for (const contact of contacts) {
      await conn.query(
        'INSERT INTO supplier_contacts (supplier_id, full_name, designation, email, phone, mobile, is_primary) VALUES (?,?,?,?,?,?,?)',
        [supplierId, CONCAT(contact.first_name, ' ', contact.last_name), contact.designation, contact.email, contact.phone, contact.mobile, contact.is_primary ? 1 : 0]
      );
    }

    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'suppliers', record_id: supplierId, new_values: { supplier_code, company_name } });
    await conn.commit();
    res.status(201).json(successResponse({ id: supplierId, supplier_code }, 'Supplier created successfully'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.updateSupplier = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id } = req.params;
    const [existing] = await conn.query('SELECT id FROM suppliers WHERE id = ?', [id]);
    if (!existing.length) return res.status(404).json(errorResponse('Supplier not found'));

    const {
      company_name, contact_person, email, phone, mobile, website,
      address_line1, address_line2, city, state_province, postal_code, country_code,
      tax_id, currency_code, payment_terms, credit_limit,
      bank_name, bank_account, iban, swift_code,
      supplier_type, rating, notes, is_active
    } = req.body;

    await conn.query(
      `UPDATE suppliers SET company_name=?, contact_person=?, email=?, phone=?, mobile=?, website=?,
        address_line1=?, address_line2=?, city=?, state_province=?, postal_code=?, country_code=?,
        tax_id=?, currency_code=?, payment_terms=?, credit_limit=?,
        bank_name=?, bank_account=?, iban=?, swift_code=?,
        supplier_type=?, rating=?, notes=?, is_active=?
       WHERE id=?`,
      [company_name, contact_person, email, phone, mobile, website,
       address_line1, address_line2, city, state_province, postal_code, country_code,
       tax_id, currency_code, payment_terms, credit_limit,
       bank_name, bank_account, iban, swift_code,
       supplier_type, rating, notes, is_active !== undefined ? is_active : 1, id]
    );

    await auditLog(conn, { user_id: req.user.id, action: 'update', table_name: 'suppliers', record_id: id, new_values: req.body });
    await conn.commit();
    res.json(successResponse(null, 'Supplier updated successfully'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.toggleSupplierStatus = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, is_active, company_name FROM suppliers WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Supplier not found'));
    const newStatus = rows[0].is_active ? 0 : 1;
    await pool.query('UPDATE suppliers SET is_active = ? WHERE id = ?', [newStatus, req.params.id]);
    res.json(successResponse({ is_active: newStatus }, `Supplier ${newStatus ? 'activated' : 'deactivated'}`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteSupplier = async (req, res) => {
  try {
    const [[s]] = await pool.query('SELECT id, company_name FROM suppliers WHERE id=?', [req.params.id]);
    if (!s) return res.status(404).json(errorResponse('Supplier not found'));
    const [[{ linked }]] = await pool.query(
      `SELECT (SELECT COUNT(*) FROM purchase_orders WHERE supplier_id=?) +
              (SELECT COUNT(*) FROM supplier_invoices WHERE supplier_id=?) AS linked`,
      [req.params.id, req.params.id]);
    if (parseInt(linked) > 0) return res.status(400).json(errorResponse('Cannot delete supplier with existing purchase orders or invoices. Deactivate it instead.'));
    await pool.query('DELETE FROM supplier_contacts WHERE supplier_id=?', [req.params.id]);
    await pool.query('DELETE FROM suppliers WHERE id=?', [req.params.id]);
    res.json(successResponse(null, `Supplier "${s.company_name}" deleted`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ─── PURCHASE REQUESTS ────────────────────────────────────────────────────────

exports.getPurchaseRequests = async (req, res) => {
  try {
    const { search = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];

    if (search) {
      where.push('(pr.request_number LIKE ? OR pr.purpose LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status) { where.push('pr.status = ?'); params.push(status); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM purchase_requests pr ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT pr.*, d.dept_name, CONCAT(u.first_name, ' ', u.last_name) AS requested_by_name, CONCAT(ua.first_name, ' ', ua.last_name) AS approved_by_name,
              COUNT(prl.id) AS line_count
       FROM purchase_requests pr
       LEFT JOIN departments d ON d.id = pr.department_id
       LEFT JOIN users u ON u.id = pr.requested_by
       LEFT JOIN users ua ON ua.id = pr.approved_by
       LEFT JOIN purchase_request_lines prl ON prl.request_id = pr.id
       ${whereClause}
       GROUP BY pr.id
       ORDER BY pr.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createPurchaseRequest = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const request_number = await generateDocNumber(conn, 'PR');
    const { request_date, required_date, department_id, purpose, priority = 'normal', currency_code = 'AED', notes, lines = [] } = req.body;

    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    const [result] = await conn.query(
      `INSERT INTO purchase_requests (request_number, request_date, required_date, department_id, requested_by, purpose, priority, currency_code, notes)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [request_number, request_date, required_date || null, department_id || null, req.user.id, purpose, priority, currency_code, notes]
    );
    const requestId = result.insertId;
    let totalAmount = 0;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(
        `INSERT INTO purchase_request_lines (request_id, line_no, item_description, item_code, quantity, unit_id, estimated_price, notes)
         VALUES (?,?,?,?,?,?,?,?)`,
        [requestId, i + 1, l.item_description, l.item_code || null, l.quantity, l.unit_id || null, l.estimated_price || 0, l.notes || null]
      );
      totalAmount += parseFloat(l.quantity) * parseFloat(l.estimated_price || 0);
    }

    await conn.query('UPDATE purchase_requests SET total_amount = ? WHERE id = ?', [totalAmount, requestId]);
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'purchase_requests', record_id: requestId, new_values: { request_number } });
    await conn.commit();
    res.status(201).json(successResponse({ id: requestId, request_number }, 'Purchase request created'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.approvePurchaseRequest = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM purchase_requests WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Purchase request not found'));
    if (!['draft', 'submitted'].includes(rows[0].status)) {
      return res.status(400).json(errorResponse('Only draft or submitted requests can be approved'));
    }
    const { action, rejection_reason } = req.body;
    if (!['approve', 'reject'].includes(action)) return res.status(400).json(errorResponse('Action must be approve or reject'));

    const newStatus = action === 'approve' ? 'approved' : 'rejected';
    await conn.query(
      'UPDATE purchase_requests SET status = ?, approved_by = ?, approved_at = NOW(), rejection_reason = ? WHERE id = ?',
      [newStatus, req.user.id, rejection_reason || null, req.params.id]
    );
    await auditLog(conn, { user_id: req.user.id, action: 'update', table_name: 'purchase_requests', record_id: req.params.id, new_values: { status: newStatus } });
    await conn.commit();
    res.json(successResponse(null, `Purchase request ${newStatus}`));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ─── PURCHASE ORDERS ──────────────────────────────────────────────────────────

exports.getPurchaseOrders = async (req, res) => {
  try {
    const { search = '', status = '', supplier_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];

    if (search) {
      where.push('(po.po_number LIKE ? OR s.company_name LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status) { where.push('po.status = ?'); params.push(status); }
    if (supplier_id) { where.push('po.supplier_id = ?'); params.push(supplier_id); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM purchase_orders po LEFT JOIN suppliers s ON s.id = po.supplier_id ${whereClause}`, params
    );
    const [rows] = await pool.query(
      `SELECT po.*, s.company_name AS supplier_name, s.currency_code AS supplier_currency,
              CONCAT(u.first_name, ' ', u.last_name) AS created_by_name,
              CONCAT(ua.first_name, ' ', ua.last_name) AS approved_by_name,
              COUNT(DISTINCT pol.id) AS line_count,
              (SELECT SUM(si.total_amount) FROM supplier_invoices si
               WHERE si.po_id = po.id AND si.status NOT IN ('cancelled')) AS invoiced_amount,
              (SELECT SUM(si.amount_paid) FROM supplier_invoices si
               WHERE si.po_id = po.id AND si.status NOT IN ('cancelled')) AS amount_paid,
              (SELECT SUM(si.balance_due) FROM supplier_invoices si
               WHERE si.po_id = po.id AND si.status NOT IN ('cancelled')) AS balance_due,
              (SELECT GROUP_CONCAT(DISTINCT si.status ORDER BY si.created_at SEPARATOR ',')
               FROM supplier_invoices si WHERE si.po_id = po.id AND si.status NOT IN ('cancelled')) AS invoice_statuses,
              (SELECT GROUP_CONCAT(DISTINCT si.invoice_number ORDER BY si.created_at SEPARATOR ', ')
               FROM supplier_invoices si WHERE si.po_id = po.id AND si.status NOT IN ('cancelled')) AS invoice_numbers
       FROM purchase_orders po
       LEFT JOIN suppliers s ON s.id = po.supplier_id
       LEFT JOIN users u ON u.id = po.created_by
       LEFT JOIN users ua ON ua.id = po.approved_by
       LEFT JOIN purchase_order_lines pol ON pol.po_id = po.id
       ${whereClause}
       GROUP BY po.id
       ORDER BY po.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getPurchaseOrderById = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT po.*, s.company_name AS supplier_name, s.email AS supplier_email,
              s.phone AS supplier_phone, s.address_line1, s.city, s.country_code,
              CONCAT(u.first_name, ' ', u.last_name) AS created_by_name
       FROM purchase_orders po
       LEFT JOIN suppliers s ON s.id = po.supplier_id
       LEFT JOIN users u ON u.id = po.created_by
       WHERE po.id = ?`, [req.params.id]
    );
    if (!rows.length) return res.status(404).json(errorResponse('Purchase order not found'));

    const [lines] = await pool.query(
      `SELECT pol.*, u.uom_name AS unit_name, tr.rate AS tax_rate_pct, ca.account_name
       FROM purchase_order_lines pol
       LEFT JOIN units_of_measure u ON u.id = pol.unit_id
       LEFT JOIN tax_rates tr ON tr.id = pol.tax_rate_id
       LEFT JOIN chart_of_accounts ca ON ca.id = pol.account_id
       WHERE pol.po_id = ?
       ORDER BY pol.line_no`, [req.params.id]
    );

    res.json(successResponse({ ...rows[0], lines }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createPurchaseOrder = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const po_number = await generateDocNumber(conn, 'PO');
    const {
      po_date, delivery_date, supplier_id, quotation_id, request_id,
      ship_to_address, currency_code = 'AED', exchange_rate = 1,
      discount_amount = 0, shipping_cost = 0, other_charges = 0,
      payment_terms = 30, notes, terms_conditions, lines = []
    } = req.body;

    if (!supplier_id) return res.status(400).json(errorResponse('Supplier is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    let subtotal = 0, tax_amount = 0;

    const [result] = await conn.query(
      `INSERT INTO purchase_orders (po_number, po_date, delivery_date, supplier_id, quotation_id, request_id,
        ship_to_address, currency_code, exchange_rate, subtotal, discount_amount, tax_amount,
        shipping_cost, other_charges, total_amount, payment_terms, notes, terms_conditions, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,0,?,0,?,?,0,?,?,?,?)`,
      [po_number, po_date, delivery_date || null, supplier_id, quotation_id || null, request_id || null,
       ship_to_address || null, currency_code, exchange_rate,
       discount_amount, shipping_cost, other_charges,
       payment_terms, notes, terms_conditions, req.user.id]
    );
    const poId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let lineTax = 0;
      if (l.tax_rate_id) {
        const [[tr]] = await conn.query('SELECT rate FROM tax_rates WHERE id = ?', [l.tax_rate_id]);
        if (tr) lineTax = parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100) * (parseFloat(tr.rate) / 100);
      }
      const lineSubtotal = parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100);
      subtotal += lineSubtotal;
      tax_amount += lineTax;

      await conn.query(
        `INSERT INTO purchase_order_lines (po_id, quotation_line_id, line_no, item_description, item_code,
          quantity, unit_id, unit_price, discount_pct, tax_rate_id, tax_amount, account_id, cost_center_id, notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [poId, l.quotation_line_id || null, i + 1, l.item_description, l.item_code || null,
         l.quantity, l.unit_id || null, l.unit_price, l.discount_pct || 0,
         l.tax_rate_id || null, lineTax, l.account_id || null, l.cost_center_id || null, l.notes || null]
      );
    }

    const totalAmount = subtotal - parseFloat(discount_amount) + tax_amount + parseFloat(shipping_cost) + parseFloat(other_charges);
    await conn.query(
      'UPDATE purchase_orders SET subtotal = ?, tax_amount = ?, total_amount = ? WHERE id = ?',
      [subtotal, tax_amount, totalAmount, poId]
    );

    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'purchase_orders', record_id: poId, new_values: { po_number, supplier_id, total_amount: totalAmount } });
    await conn.commit();
    res.status(201).json(successResponse({ id: poId, po_number, total_amount: totalAmount }, 'Purchase order created'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.approvePurchaseOrder = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM purchase_orders WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Purchase order not found'));

    const { action, rejection_reason } = req.body;
    if (!['approve', 'reject'].includes(action)) return res.status(400).json(errorResponse('Action must be approve or reject'));

    const newApproval = action === 'approve' ? 'approved' : 'rejected';
    const newStatus = action === 'approve' ? 'approved' : rows[0].status;
    await conn.query(
      'UPDATE purchase_orders SET approval_status = ?, status = ?, approved_by = ?, approved_at = NOW() WHERE id = ?',
      [newApproval, newStatus, req.user.id, req.params.id]
    );
    await auditLog(conn, { user_id: req.user.id, action: 'update', table_name: 'purchase_orders', record_id: req.params.id, new_values: { approval_status: newApproval } });
    await conn.commit();
    res.json(successResponse(null, `Purchase order ${newApproval}`));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ─── GOODS RECEIPT NOTES ──────────────────────────────────────────────────────

exports.getGRNs = async (req, res) => {
  try {
    const { search = '', po_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];

    if (search) { where.push('(gr.grn_number LIKE ? OR s.company_name LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    if (po_id) { where.push('gr.po_id = ?'); params.push(po_id); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM goods_receipts gr LEFT JOIN suppliers s ON s.id = gr.supplier_id ${whereClause}`, params
    );
    const [rows] = await pool.query(
      `SELECT gr.*, s.company_name AS supplier_name, po.po_number, CONCAT(u.first_name, ' ', u.last_name) AS received_by_name
       FROM goods_receipts gr
       LEFT JOIN suppliers s ON s.id = gr.supplier_id
       LEFT JOIN purchase_orders po ON po.id = gr.po_id
       LEFT JOIN users u ON u.id = gr.received_by
       ${whereClause}
       ORDER BY gr.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getGRNById = async (req, res) => {
  try {
    const [[grn]] = await pool.query(
      `SELECT gr.*, po.po_number, s.company_name AS supplier_name,
              CONCAT(u.first_name,' ',u.last_name) AS received_by_name
       FROM goods_receipts gr
       LEFT JOIN purchase_orders po ON po.id = gr.po_id
       LEFT JOIN suppliers s ON s.id = gr.supplier_id
       LEFT JOIN users u ON u.id = gr.received_by
       WHERE gr.id = ?`,
      [req.params.id]
    );
    if (!grn) return res.status(404).json(errorResponse('GRN not found'));
    const [lines] = await pool.query(
      `SELECT grl.*, um.uom_name AS unit_name
       FROM goods_receipt_lines grl
       LEFT JOIN units_of_measure um ON um.id = grl.unit_id
       WHERE grl.grn_id = ? ORDER BY grl.line_no`,
      [req.params.id]
    );
    res.json(successResponse({ ...grn, lines }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateGRNItems = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { lines = [] } = req.body;

    // Load GRN warehouse
    const [[grn]] = await conn.query('SELECT id, grn_number, warehouse_id FROM goods_receipts WHERE id=?', [req.params.id]);
    if (!grn) return res.status(404).json(errorResponse('GRN not found'));
    const warehouseId = grn.warehouse_id || 1;

    for (const l of lines) {
      const newRejected = parseFloat(l.quantity_rejected) || 0;
      const incomingProductId = l.product_id ? parseInt(l.product_id) : null;

      // Fetch current state before update
      const [[current]] = await conn.query(
        'SELECT quantity_rejected, quantity_received, product_id, unit_price, item_description FROM goods_receipt_lines WHERE id=? AND grn_id=?',
        [l.id, req.params.id]
      );
      if (!current) continue;

      const prevRejected = parseFloat(current.quantity_rejected) || 0;
      const prevProductId = current.product_id;

      // Update the line (including product_id if newly provided)
      await conn.query(
        'UPDATE goods_receipt_lines SET quantity_rejected=?, condition_notes=?, product_id=COALESCE(?,product_id) WHERE id=? AND grn_id=?',
        [newRejected, l.condition_notes || null, incomingProductId, l.id, req.params.id]
      );

      const resolvedProductId = incomingProductId || prevProductId;
      if (!resolvedProductId) continue;

      // Case 1: Product was just linked for the first time — create initial receipt movement
      if (!prevProductId && incomingProductId) {
        const qtyAccepted = parseFloat(current.quantity_received) - newRejected;
        if (qtyAccepted > 0) {
          await createStockMovement(conn, {
            movement_type: 'receipt',
            product_id: resolvedProductId,
            to_warehouse_id: warehouseId,
            quantity: qtyAccepted,
            unit_cost: parseFloat(current.unit_price || 0),
            reference_type: 'GRN',
            reference_id: parseInt(req.params.id),
            reference_number: grn.grn_number,
            notes: `Stock receipt: ${current.item_description}`,
            created_by: req.user.id
          });
        }
        continue; // skip delta logic — full receipt already applied
      }

      // Case 2: Product already linked — adjust stock for rejection change
      const delta = newRejected - prevRejected;
      if (delta !== 0) {
        await createStockMovement(conn, {
          movement_type: delta > 0 ? 'adjustment' : 'return_in',
          product_id: resolvedProductId,
          to_warehouse_id: delta < 0 ? warehouseId : null,
          from_warehouse_id: delta > 0 ? warehouseId : null,
          quantity: Math.abs(delta),
          unit_cost: parseFloat(current.unit_price || 0),
          reference_type: 'GRN_QC',
          reference_id: parseInt(req.params.id),
          reference_number: grn.grn_number,
          notes: `QC ${delta > 0 ? 'rejection' : 'reversal'}: ${current.item_description}`,
          created_by: req.user.id
        });
      }
    }

    const [[totals]] = await conn.query(
      'SELECT SUM((quantity_received - quantity_rejected) * unit_price) AS net FROM goods_receipt_lines WHERE grn_id=?',
      [req.params.id]
    );
    await conn.query('UPDATE goods_receipts SET total_received=? WHERE id=?', [totals.net || 0, req.params.id]);
    await conn.commit();
    res.json(successResponse(null, 'QC status updated and stock adjusted'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.createGRN = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const grn_number = await generateDocNumber(conn, 'GRN');
    const { grn_date, po_id, warehouse_id, delivery_note, invoice_ref, notes, lines = [] } = req.body;

    if (!po_id) return res.status(400).json(errorResponse('Purchase order is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one receipt line is required'));

    const [poRows] = await conn.query('SELECT * FROM purchase_orders WHERE id = ? AND approval_status = "approved"', [po_id]);
    if (!poRows.length) return res.status(400).json(errorResponse('Only approved purchase orders can have receipts'));

    // Default to Main Warehouse (id=1) if not specified
    const warehouseId = parseInt(warehouse_id) || 1;

    let totalReceived = 0;
    const [result] = await conn.query(
      `INSERT INTO goods_receipts (grn_number, grn_date, po_id, supplier_id, received_by, warehouse_id, delivery_note, invoice_ref, notes)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [grn_number, grn_date, po_id, poRows[0].supplier_id, req.user.id, warehouseId, delivery_note || null, invoice_ref || null, notes || null]
    );
    const grnId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const qtyReceived = parseFloat(l.quantity_received) || 0;
      const qtyRejected = parseFloat(l.quantity_rejected) || 0;
      const lineTotal = qtyReceived * parseFloat(l.unit_price || 0);
      totalReceived += lineTotal;

      // Resolve product_id from item_code
      let productId = null;
      if (l.item_code) {
        const [[prod]] = await conn.query('SELECT id FROM products WHERE product_code = ? AND is_active = 1', [l.item_code]);
        if (prod) productId = prod.id;
      }

      await conn.query(
        `INSERT INTO goods_receipt_lines (grn_id, product_id, po_line_id, line_no, item_description, item_code,
          quantity_ordered, quantity_received, quantity_rejected, unit_id, unit_price, batch_number, expiry_date, condition_notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [grnId, productId, l.po_line_id, i + 1, l.item_description, l.item_code || null,
         l.quantity_ordered, qtyReceived, qtyRejected,
         l.unit_id || null, l.unit_price || 0,
         l.batch_number || null, l.expiry_date || null, l.condition_notes || null]
      );

      // Update PO line received qty
      await conn.query(
        'UPDATE purchase_order_lines SET quantity_received = quantity_received + ? WHERE id = ?',
        [qtyReceived, l.po_line_id]
      );

      // Create stock movement and update stock balance for accepted quantity
      const qtyAccepted = qtyReceived - qtyRejected;
      if (productId && qtyAccepted > 0) {
        await createStockMovement(conn, {
          movement_type: 'receipt',
          product_id: productId,
          to_warehouse_id: warehouseId,
          quantity: qtyAccepted,
          unit_cost: parseFloat(l.unit_price || 0),
          batch_number: l.batch_number || null,
          expiry_date: l.expiry_date || null,
          reference_type: 'GRN',
          reference_id: grnId,
          reference_number: grn_number,
          notes: `GRN receipt: ${l.item_description}`,
          created_by: req.user.id
        });
      }
    }

    await conn.query('UPDATE goods_receipts SET total_received = ?, status = "confirmed" WHERE id = ?', [totalReceived, grnId]);
    // Update PO amount_received and status to partial/received
    await conn.query('UPDATE purchase_orders SET amount_received = amount_received + ? WHERE id = ?', [totalReceived, po_id]);
    const [poLines] = await conn.query(
      'SELECT SUM(quantity) AS total_qty, SUM(quantity_received) AS rcvd_qty FROM purchase_order_lines WHERE po_id = ?', [po_id]
    );
    if (poLines[0].total_qty <= poLines[0].rcvd_qty) {
      await conn.query('UPDATE purchase_orders SET status = "received" WHERE id = ?', [po_id]);
    } else {
      await conn.query('UPDATE purchase_orders SET status = "partial" WHERE id = ?', [po_id]);
    }

    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'goods_receipts', record_id: grnId, new_values: { grn_number, po_id } });
    await conn.commit();
    res.status(201).json(successResponse({ id: grnId, grn_number }, 'Goods receipt note created'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ─── SUPPLIER INVOICES (AP) ───────────────────────────────────────────────────

exports.getSupplierInvoices = async (req, res) => {
  try {
    const { search = '', status = '', supplier_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];

    if (search) {
      where.push('(si.invoice_number LIKE ? OR si.supplier_inv_no LIKE ? OR s.company_name LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status) { where.push('si.status = ?'); params.push(status); }
    if (supplier_id) { where.push('si.supplier_id = ?'); params.push(supplier_id); }

    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total FROM supplier_invoices si LEFT JOIN suppliers s ON s.id = si.supplier_id ${whereClause}`, params
    );
    const [rows] = await pool.query(
      `SELECT si.*, s.company_name AS supplier_name, po.po_number
       FROM supplier_invoices si
       LEFT JOIN suppliers s ON s.id = si.supplier_id
       LEFT JOIN purchase_orders po ON po.id = si.po_id
       ${whereClause}
       ORDER BY si.invoice_date DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createSupplierInvoice = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const invoice_number = await generateDocNumber(conn, 'API');
    const {
      supplier_inv_no, invoice_date, due_date, supplier_id, po_id, grn_id,
      currency_code = 'AED', exchange_rate = 1,
      discount_amount = 0, notes, lines = []
    } = req.body;

    if (!supplier_id || !supplier_inv_no || !invoice_date || !due_date)
      return res.status(400).json(errorResponse('Supplier, invoice number, date, and due date are required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    let subtotal = 0, tax_amount = 0;
    const [result] = await conn.query(
      `INSERT INTO supplier_invoices (invoice_number, supplier_inv_no, invoice_date, due_date,
        supplier_id, po_id, grn_id, currency_code, exchange_rate,
        subtotal, discount_amount, tax_amount, total_amount, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,0,?,0,0,?)`,
      [invoice_number, supplier_inv_no, invoice_date, due_date,
       supplier_id, po_id || null, grn_id || null, currency_code, exchange_rate,
       discount_amount, req.user.id]
    );
    const invoiceId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let lineTax = 0;
      if (l.tax_rate_id) {
        const [[tr]] = await conn.query('SELECT rate FROM tax_rates WHERE id = ?', [l.tax_rate_id]);
        if (tr) lineTax = parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100) * (parseFloat(tr.rate) / 100);
      }
      subtotal += parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100);
      tax_amount += lineTax;

      await conn.query(
        `INSERT INTO supplier_invoice_lines (invoice_id, po_line_id, line_no, item_description, item_code,
          quantity, unit_id, unit_price, discount_pct, tax_rate_id, tax_amount, account_id, cost_center_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [invoiceId, l.po_line_id || null, i + 1, l.item_description, l.item_code || null,
         l.quantity, l.unit_id || null, l.unit_price, l.discount_pct || 0,
         l.tax_rate_id || null, lineTax, l.account_id || null, l.cost_center_id || null]
      );
    }

    const totalAmount = subtotal - parseFloat(discount_amount) + tax_amount;
    await conn.query(
      'UPDATE supplier_invoices SET subtotal = ?, tax_amount = ?, total_amount = ?, status = "posted" WHERE id = ?',
      [subtotal, tax_amount, totalAmount, invoiceId]
    );

    // Update PO amount_billed
    if (po_id) {
      await conn.query('UPDATE purchase_orders SET amount_billed = amount_billed + ? WHERE id = ?', [totalAmount, po_id]);
    }

    // Update supplier outstanding balance
    await conn.query(
      'UPDATE supplier_performance SET outstanding_balance = outstanding_balance + ? WHERE supplier_id = ?',
      [totalAmount, supplier_id]
    );

    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'supplier_invoices', record_id: invoiceId, new_values: { invoice_number, supplier_id, totalAmount } });
    await conn.commit();
    res.status(201).json(successResponse({ id: invoiceId, invoice_number, total_amount: totalAmount }, 'Supplier invoice created'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ─── PURCHASE DASHBOARD ───────────────────────────────────────────────────────

exports.getPurchaseDashboard = async (req, res) => {
  try {
    const [[poStats]] = await pool.query(
      `SELECT
         COUNT(*) AS total_orders,
         SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft_orders,
         SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_orders,
         SUM(CASE WHEN status = 'partial' THEN 1 ELSE 0 END) AS partial_orders,
         SUM(CASE WHEN approval_status = 'pending' AND status NOT IN ('cancelled','closed') THEN 1 ELSE 0 END) AS pending_approval,
         SUM(total_amount) AS total_po_value,
         SUM(CASE WHEN MONTH(po_date) = MONTH(CURDATE()) AND YEAR(po_date) = YEAR(CURDATE()) THEN total_amount ELSE 0 END) AS this_month_value
       FROM purchase_orders`
    );

    const [[apStats]] = await pool.query(
      `SELECT
         COUNT(*) AS total_invoices,
         SUM(total_amount) AS total_billed,
         SUM(balance_due) AS total_outstanding,
         SUM(CASE WHEN status = 'overdue' OR (due_date < CURDATE() AND status NOT IN ('paid','cancelled')) THEN balance_due ELSE 0 END) AS overdue_amount
       FROM supplier_invoices WHERE status NOT IN ('cancelled')`
    );

    const [[supplierCount]] = await pool.query('SELECT COUNT(*) AS total FROM suppliers WHERE is_active = 1');

    const [recentPOs] = await pool.query(
      `SELECT po.po_number, po.po_date, po.total_amount, po.status, po.currency_code, s.company_name AS supplier_name
       FROM purchase_orders po LEFT JOIN suppliers s ON s.id = po.supplier_id
       ORDER BY po.created_at DESC LIMIT 5`
    );

    const [topSuppliers] = await pool.query(
      `SELECT s.company_name, sp.total_orders, sp.total_order_value, sp.outstanding_balance, sp.avg_lead_time_days
       FROM supplier_performance sp JOIN suppliers s ON s.id = sp.supplier_id
       ORDER BY sp.total_order_value DESC LIMIT 5`
    );

    res.json(successResponse({
      po_stats: poStats,
      ap_stats: apStats,
      active_suppliers: supplierCount.total,
      recent_pos: recentPOs,
      top_suppliers: topSuppliers
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ─── SUPPLIER PAYMENTS ────────────────────────────────────────────────────────

exports.getSupplierPayments = async (req, res) => {
  try {
    const { supplier_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (supplier_id) { where.push('sp.supplier_id = ?'); params.push(supplier_id); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM supplier_payments sp ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT sp.*, s.company_name AS supplier_name, ba.account_name AS bank_account_name,
         GROUP_CONCAT(DISTINCT si.invoice_number ORDER BY si.invoice_number SEPARATOR ', ') AS linked_invoices,
         GROUP_CONCAT(DISTINCT spa.allocated_amount ORDER BY si.invoice_number SEPARATOR ', ') AS linked_amounts
       FROM supplier_payments sp
       LEFT JOIN suppliers s ON s.id = sp.supplier_id
       LEFT JOIN bank_accounts ba ON ba.id = sp.bank_account_id
       LEFT JOIN supplier_payment_allocations spa ON spa.payment_id = sp.id
       LEFT JOIN supplier_invoices si ON si.id = spa.invoice_id
       ${whereClause}
       GROUP BY sp.id
       ORDER BY sp.payment_date DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createSupplierPayment = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const payment_number = await generateDocNumber(conn, 'SPY');
    const {
      payment_date, supplier_id, bank_account_id, currency_code = 'AED', exchange_rate = 1,
      amount, payment_method = 'bank_transfer', reference_no, cheque_no, notes,
      allocations = []
    } = req.body;

    if (!supplier_id || !amount || !payment_date)
      return res.status(400).json(errorResponse('Supplier, amount and payment date are required'));

    const [result] = await conn.query(
      `INSERT INTO supplier_payments (payment_number, payment_date, supplier_id, bank_account_id,
        currency_code, exchange_rate, amount, payment_method, reference_no, cheque_no, notes, status, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'posted',?)`,
      [payment_number, payment_date, supplier_id, bank_account_id || null,
       currency_code, exchange_rate, amount, payment_method, reference_no || null, cheque_no || null, notes, req.user.id]
    );
    const paymentId = result.insertId;

    // Apply allocations
    let allocatedTotal = 0;
    for (const alloc of allocations) {
      await conn.query(
        'INSERT INTO supplier_payment_allocations (payment_id, invoice_id, allocated_amount) VALUES (?,?,?)',
        [paymentId, alloc.invoice_id, alloc.amount]
      );
      await conn.query(
        'UPDATE supplier_invoices SET amount_paid = amount_paid + ?, status = CASE WHEN (total_amount - amount_paid - ?) <= 0.01 THEN "paid" WHEN amount_paid + ? > 0 THEN "partial" ELSE status END WHERE id = ?',
        [alloc.amount, alloc.amount, alloc.amount, alloc.invoice_id]
      );
      allocatedTotal += parseFloat(alloc.amount);
    }

    // Update supplier outstanding balance
    await conn.query(
      'UPDATE supplier_performance SET outstanding_balance = outstanding_balance - ?, last_payment_date = ? WHERE supplier_id = ?',
      [allocatedTotal, payment_date, supplier_id]
    );

    // Update bank balance if bank account specified
    if (bank_account_id) {
      await conn.query('UPDATE bank_accounts SET current_balance = current_balance - ? WHERE id = ?', [amount, bank_account_id]);
    }

    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'supplier_payments', record_id: paymentId, new_values: { payment_number, supplier_id, amount } });
    await conn.commit();
    res.status(201).json(successResponse({ id: paymentId, payment_number }, 'Supplier payment recorded'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ─── HELPERS for dropdowns ───────────────────────────────────────────────────

exports.getSuppliersList = async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, supplier_code, company_name, currency_code, payment_terms FROM suppliers WHERE is_active = 1 ORDER BY company_name'
    );
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── RFQ ───────────────────────────────────────────────────────────────────────
exports.getRFQs = async (req, res) => {
  try {
    const { search = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(r.rfq_number LIKE ? OR r.notes LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    if (status) { where.push('r.status = ?'); params.push(status); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM rfqs r ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT r.*, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name,
              COUNT(DISTINCT rl.id) AS line_count,
              COUNT(DISTINCT rs.supplier_id) AS supplier_count,
              SUM(rl.estimated_price * rl.quantity) AS total_budget,
              pr.request_number AS pr_number,
              GROUP_CONCAT(DISTINCT s.company_name ORDER BY s.company_name SEPARATOR ', ') AS supplier_names
       FROM rfqs r
       LEFT JOIN users u ON u.id = r.created_by
       LEFT JOIN rfq_lines rl ON rl.rfq_id = r.id
       LEFT JOIN rfq_suppliers rs ON rs.rfq_id = r.id
       LEFT JOIN purchase_requests pr ON pr.id = r.request_id
       LEFT JOIN suppliers s ON s.id = rs.supplier_id
       ${whereClause} GROUP BY r.id ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getRFQById = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT r.*, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name FROM rfqs r LEFT JOIN users u ON u.id = r.created_by WHERE r.id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('RFQ not found'));
    const [lines] = await pool.query(`SELECT rl.*, u.uom_name AS unit_name FROM rfq_lines rl LEFT JOIN units_of_measure u ON u.id = rl.unit_id WHERE rl.rfq_id = ? ORDER BY rl.line_no`, [req.params.id]);
    const [suppliers] = await pool.query(`SELECT rs.*, s.company_name, s.email, s.contact_person FROM rfq_suppliers rs LEFT JOIN suppliers s ON s.id = rs.supplier_id WHERE rs.rfq_id = ?`, [req.params.id]);
    res.json(successResponse({ ...rows[0], lines, suppliers }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createRFQ = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const rfq_number = await generateDocNumber(conn, 'RFQ');
    const { rfq_date, valid_until, request_id, currency_code = 'AED', notes, raised_by, lines = [], supplier_ids = [] } = req.body;
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));
    const [result] = await conn.query(
      `INSERT INTO rfqs (rfq_number, rfq_date, valid_until, request_id, currency_code, notes, raised_by, created_by) VALUES (?,?,?,?,?,?,?,?)`,
      [rfq_number, rfq_date, valid_until || null, request_id || null, currency_code, notes, raised_by || null, req.user.id]
    );
    const rfqId = result.insertId;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(`INSERT INTO rfq_lines (rfq_id, line_no, item_description, item_code, quantity, estimated_price, unit_id, notes) VALUES (?,?,?,?,?,?,?,?)`,
        [rfqId, i + 1, l.item_description, l.item_code || null, l.quantity, l.estimated_price ? parseFloat(l.estimated_price) : null, l.unit_id || null, l.technical_specs || l.notes || null]);
    }
    for (const sid of supplier_ids) {
      await conn.query('INSERT INTO rfq_suppliers (rfq_id, supplier_id) VALUES (?,?)', [rfqId, sid]);
    }
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'rfqs', record_id: rfqId, new_values: { rfq_number } });
    await conn.commit();
    res.status(201).json(successResponse({ id: rfqId, rfq_number }, 'RFQ created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateRFQStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['draft', 'sent', 'closed', 'cancelled'];
    if (!allowed.includes(status)) return res.status(400).json(errorResponse('Invalid status'));
    const sentAt = status === 'sent' ? ', sent_at = NOW()' : '';
    await pool.query(`UPDATE rfq_suppliers SET status = 'pending' WHERE rfq_id = ? AND status = 'pending'`, [req.params.id]);
    await pool.query(`UPDATE rfqs SET status = ? ${sentAt} WHERE id = ?`, [status, req.params.id]);
    res.json(successResponse(null, `RFQ status updated to ${status}`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createPRFromRFQ = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[rfq]] = await conn.query('SELECT * FROM rfqs WHERE id=?', [req.params.id]);
    if (!rfq) return res.status(404).json(errorResponse('RFQ not found'));
    const [lines] = await conn.query('SELECT * FROM rfq_lines WHERE rfq_id=? ORDER BY line_no', [req.params.id]);
    if (!lines.length) return res.status(400).json(errorResponse('RFQ has no line items'));
    const request_number = await generateDocNumber(conn, 'PR');
    const today = new Date().toISOString().slice(0, 10);
    const { department_id, purpose, priority = 'normal', notes } = req.body;
    const [result] = await conn.query(
      `INSERT INTO purchase_requests (request_number, request_date, department_id, requested_by, purpose, priority, currency_code, notes)
       VALUES (?,?,?,?,?,?,?,?)`,
      [request_number, today, department_id || null, req.user.id,
       purpose || `From RFQ ${rfq.rfq_number}`, priority, rfq.currency_code || 'AED', notes || rfq.notes || null]
    );
    const requestId = result.insertId;
    let totalAmount = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(
        `INSERT INTO purchase_request_lines (request_id, line_no, item_description, item_code, quantity, unit_id, estimated_price, notes)
         VALUES (?,?,?,?,?,?,?,?)`,
        [requestId, i + 1, l.item_description, l.item_code || null, l.quantity,
         l.unit_id || null, 0, l.notes || null]
      );
      totalAmount += 0;
    }
    await conn.query('UPDATE purchase_requests SET total_amount=? WHERE id=?', [totalAmount, requestId]);
    await conn.commit();
    res.status(201).json(successResponse({ id: requestId, request_number }, `Purchase Request ${request_number} created from RFQ ${rfq.rfq_number}`));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.getPOLines = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT pol.*, u.uom_name AS unit_name,
              (pol.quantity - pol.quantity_received) AS pending_qty
       FROM purchase_order_lines pol
       LEFT JOIN units_of_measure u ON u.id = pol.unit_id
       WHERE pol.po_id = ? AND pol.quantity > pol.quantity_received`,
      [req.params.poId]
    );
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getPOReceiptSummary = async (req, res) => {
  try {
    const [[po]] = await pool.query(
      `SELECT po.*, s.company_name AS supplier_name, s.id AS supplier_id
       FROM purchase_orders po LEFT JOIN suppliers s ON s.id = po.supplier_id WHERE po.id = ?`,
      [req.params.id]
    );
    if (!po) return res.status(404).json(errorResponse('Purchase order not found'));
    const [lines] = await pool.query(
      `SELECT pol.id AS po_line_id, pol.line_no, pol.item_description, pol.item_code,
              pol.quantity AS qty_ordered, pol.unit_price,
              COALESCE(SUM(grl.quantity_received),0) AS qty_received,
              COALESCE(SUM(grl.quantity_rejected),0) AS qty_rejected,
              COALESCE(SUM(grl.quantity_received),0) - COALESCE(SUM(grl.quantity_rejected),0) AS qty_accepted,
              pol.quantity - COALESCE(SUM(grl.quantity_received),0) AS qty_pending,
              pol.notes
       FROM purchase_order_lines pol
       LEFT JOIN goods_receipt_lines grl ON grl.po_line_id = pol.id
       WHERE pol.po_id = ?
       GROUP BY pol.id ORDER BY pol.line_no`,
      [req.params.id]
    );
    const [grns] = await pool.query(
      `SELECT gr.id, gr.grn_number, gr.grn_date, gr.status, gr.total_received
       FROM goods_receipts gr WHERE gr.po_id = ? ORDER BY gr.grn_date`,
      [req.params.id]
    );
    res.json(successResponse({ po, lines, grns }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ─── RFQ EDIT / DELETE ────────────────────────────────────────────────────────

exports.updateRFQ = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[rfq]] = await conn.query('SELECT * FROM rfqs WHERE id = ?', [req.params.id]);
    if (!rfq) return res.status(404).json(errorResponse('RFQ not found'));
    if (rfq.status !== 'draft') return res.status(400).json(errorResponse('Only draft RFQs can be edited'));

    const { rfq_date, valid_until, currency_code = 'AED', notes, raised_by, lines = [], supplier_ids = [] } = req.body;
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    await conn.query(
      'UPDATE rfqs SET rfq_date=?, valid_until=?, currency_code=?, notes=?, raised_by=? WHERE id=?',
      [rfq_date, valid_until || null, currency_code, notes, raised_by || null, req.params.id]
    );

    await conn.query('DELETE FROM rfq_lines WHERE rfq_id=?', [req.params.id]);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(
        `INSERT INTO rfq_lines (rfq_id, line_no, item_description, item_code, quantity, estimated_price, unit_id, notes) VALUES (?,?,?,?,?,?,?,?)`,
        [req.params.id, i + 1, l.item_description, l.item_code || null, l.quantity, l.estimated_price ? parseFloat(l.estimated_price) : null, l.unit_id || null, l.technical_specs || l.notes || null]
      );
    }

    await conn.query('DELETE FROM rfq_suppliers WHERE rfq_id=?', [req.params.id]);
    for (const sid of supplier_ids) {
      await conn.query('INSERT INTO rfq_suppliers (rfq_id, supplier_id) VALUES (?,?)', [req.params.id, sid]);
    }

    await conn.commit();
    res.json(successResponse(null, 'RFQ updated'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.deleteRFQ = async (req, res) => {
  try {
    const [[rfq]] = await pool.query('SELECT * FROM rfqs WHERE id = ?', [req.params.id]);
    if (!rfq) return res.status(404).json(errorResponse('RFQ not found'));
    if (rfq.status !== 'draft') return res.status(400).json(errorResponse('Only draft RFQs can be deleted. Cancel it first.'));

    await pool.query('DELETE FROM rfq_lines WHERE rfq_id=?', [req.params.id]);
    await pool.query('DELETE FROM rfq_suppliers WHERE rfq_id=?', [req.params.id]);
    await pool.query('DELETE FROM rfqs WHERE id=?', [req.params.id]);
    res.json(successResponse(null, `RFQ ${rfq.rfq_number} deleted`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ─── PURCHASE REQUEST EDIT / DELETE ──────────────────────────────────────────

exports.getPurchaseRequestById = async (req, res) => {
  try {
    const [[pr]] = await pool.query(
      `SELECT pr.*, CONCAT(u.first_name,' ',u.last_name) AS requested_by_name
       FROM purchase_requests pr LEFT JOIN users u ON u.id = pr.requested_by
       WHERE pr.id = ?`, [req.params.id]
    );
    if (!pr) return res.status(404).json(errorResponse('Purchase request not found'));
    const [lines] = await pool.query(
      'SELECT * FROM purchase_request_lines WHERE request_id = ? ORDER BY line_no', [req.params.id]
    );
    res.json(successResponse({ ...pr, lines }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updatePurchaseRequest = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[pr]] = await conn.query('SELECT * FROM purchase_requests WHERE id = ?', [req.params.id]);
    if (!pr) return res.status(404).json(errorResponse('Purchase request not found'));
    if (pr.status !== 'draft') return res.status(400).json(errorResponse('Only draft purchase requests can be edited'));

    const { request_date, required_date, purpose, priority = 'normal', currency_code = 'AED', notes, lines = [] } = req.body;
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    await conn.query(
      'UPDATE purchase_requests SET request_date=?, required_date=?, purpose=?, priority=?, currency_code=?, notes=? WHERE id=?',
      [request_date, required_date || null, purpose, priority, currency_code, notes, req.params.id]
    );

    await conn.query('DELETE FROM purchase_request_lines WHERE request_id=?', [req.params.id]);
    let totalAmount = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(
        `INSERT INTO purchase_request_lines (request_id, line_no, item_description, item_code, quantity, unit_id, estimated_price, notes)
         VALUES (?,?,?,?,?,?,?,?)`,
        [req.params.id, i + 1, l.item_description, l.item_code || null, l.quantity, l.unit_id || null, l.estimated_price || 0, l.notes || null]
      );
      totalAmount += parseFloat(l.quantity) * parseFloat(l.estimated_price || 0);
    }
    await conn.query('UPDATE purchase_requests SET total_amount=? WHERE id=?', [totalAmount, req.params.id]);

    await conn.commit();
    res.json(successResponse(null, 'Purchase request updated'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.deletePurchaseRequest = async (req, res) => {
  try {
    const [[pr]] = await pool.query('SELECT * FROM purchase_requests WHERE id = ?', [req.params.id]);
    if (!pr) return res.status(404).json(errorResponse('Purchase request not found'));
    if (pr.status !== 'draft') return res.status(400).json(errorResponse('Only draft purchase requests can be deleted'));

    await pool.query('DELETE FROM purchase_request_lines WHERE request_id=?', [req.params.id]);
    await pool.query('DELETE FROM purchase_requests WHERE id=?', [req.params.id]);
    res.json(successResponse(null, `Purchase request ${pr.request_number} deleted`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ─── PURCHASE ORDER EDIT / DELETE ─────────────────────────────────────────────

exports.updatePurchaseOrder = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[po]] = await conn.query('SELECT * FROM purchase_orders WHERE id = ?', [req.params.id]);
    if (!po) return res.status(404).json(errorResponse('Purchase order not found'));
    if (po.status !== 'draft') return res.status(400).json(errorResponse('Only draft purchase orders can be edited'));

    const {
      po_date, delivery_date, supplier_id, currency_code = 'AED', exchange_rate = 1,
      discount_amount = 0, shipping_cost = 0, other_charges = 0,
      payment_terms = 30, notes, terms_conditions, lines = []
    } = req.body;
    if (!supplier_id) return res.status(400).json(errorResponse('Supplier is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    await conn.query('DELETE FROM purchase_order_lines WHERE po_id=?', [req.params.id]);

    let subtotal = 0, tax_amount = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const lineSubtotal = parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100);
      subtotal += lineSubtotal;
      await conn.query(
        `INSERT INTO purchase_order_lines (po_id, line_no, item_description, item_code,
          quantity, unit_id, unit_price, discount_pct, tax_rate_id, tax_amount, notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [req.params.id, i + 1, l.item_description, l.item_code || null,
         l.quantity, l.unit_id || null, l.unit_price, l.discount_pct || 0,
         l.tax_rate_id || null, 0, l.notes || null]
      );
    }
    const totalAmount = subtotal - parseFloat(discount_amount) + tax_amount + parseFloat(shipping_cost) + parseFloat(other_charges);

    await conn.query(
      `UPDATE purchase_orders SET po_date=?, delivery_date=?, supplier_id=?, currency_code=?, exchange_rate=?,
        subtotal=?, discount_amount=?, tax_amount=?, shipping_cost=?, other_charges=?, total_amount=?,
        payment_terms=?, notes=?, terms_conditions=? WHERE id=?`,
      [po_date, delivery_date || null, supplier_id, currency_code, exchange_rate,
       subtotal, discount_amount, tax_amount, shipping_cost, other_charges, totalAmount,
       payment_terms, notes, terms_conditions, req.params.id]
    );

    await conn.commit();
    res.json(successResponse(null, 'Purchase order updated'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

exports.deletePurchaseOrder = async (req, res) => {
  try {
    const [[po]] = await pool.query('SELECT * FROM purchase_orders WHERE id = ?', [req.params.id]);
    if (!po) return res.status(404).json(errorResponse('Purchase order not found'));
    if (po.status !== 'draft') return res.status(400).json(errorResponse('Only draft purchase orders can be deleted'));

    const [[{ grns }]] = await pool.query('SELECT COUNT(*) AS grns FROM goods_receipts WHERE po_id=?', [req.params.id]);
    if (parseInt(grns) > 0) return res.status(400).json(errorResponse('Cannot delete a PO with goods receipts. Delete the GRNs first.'));

    await pool.query('DELETE FROM purchase_order_lines WHERE po_id=?', [req.params.id]);
    await pool.query('DELETE FROM purchase_orders WHERE id=?', [req.params.id]);
    res.json(successResponse(null, `Purchase order ${po.po_number} deleted`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ─── GRN DELETE ───────────────────────────────────────────────────────────────

exports.deleteGRN = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[grn]] = await conn.query('SELECT * FROM goods_receipts WHERE id = ?', [req.params.id]);
    if (!grn) return res.status(404).json(errorResponse('GRN not found'));

    const [[{ invoices }]] = await conn.query('SELECT COUNT(*) AS invoices FROM supplier_invoices WHERE grn_id=?', [req.params.id]);
    if (parseInt(invoices) > 0) return res.status(400).json(errorResponse('Cannot delete a GRN that has invoices linked to it'));

    const [grnLines] = await conn.query('SELECT * FROM goods_receipt_lines WHERE grn_id=?', [req.params.id]);

    for (const l of grnLines) {
      if (l.po_line_id) {
        await conn.query(
          'UPDATE purchase_order_lines SET quantity_received = GREATEST(0, quantity_received - ?) WHERE id=?',
          [l.quantity_received, l.po_line_id]
        );
      }
    }

    const totalReversed = grnLines.reduce((s, l) => s + parseFloat(l.quantity_received || 0) * parseFloat(l.unit_price || 0), 0);
    await conn.query(
      'UPDATE purchase_orders SET amount_received = GREATEST(0, amount_received - ?) WHERE id=?',
      [totalReversed, grn.po_id]
    );

    // Recalculate PO status
    const [poLines] = await conn.query('SELECT SUM(quantity) AS tq, SUM(quantity_received) AS rq FROM purchase_order_lines WHERE po_id=?', [grn.po_id]);
    const tq = parseFloat(poLines[0].tq || 0), rq = parseFloat(poLines[0].rq || 0);
    const newStatus = rq <= 0 ? 'approved' : rq < tq ? 'partial' : 'received';
    await conn.query('UPDATE purchase_orders SET status=? WHERE id=?', [newStatus, grn.po_id]);

    await conn.query('DELETE FROM goods_receipt_lines WHERE grn_id=?', [req.params.id]);
    await conn.query('DELETE FROM goods_receipts WHERE id=?', [req.params.id]);

    await conn.commit();
    res.json(successResponse(null, `GRN ${grn.grn_number} deleted and PO quantities reversed`));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ─── PR → PO CONVERSION ───────────────────────────────────────────────────────

exports.createPOFromPR = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[pr]] = await conn.query('SELECT * FROM purchase_requests WHERE id=?', [req.params.id]);
    if (!pr) return res.status(404).json(errorResponse('Purchase request not found'));
    if (pr.status !== 'approved') return res.status(400).json(errorResponse('Only approved purchase requests can be converted to a Purchase Order'));

    const { supplier_id, po_date, delivery_date, currency_code = 'AED', payment_terms = 30, notes, lines = [] } = req.body;
    if (!supplier_id) return res.status(400).json(errorResponse('Supplier is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    const po_number = await generateDocNumber(conn, 'PO');
    let subtotal = 0;

    const [result] = await conn.query(
      `INSERT INTO purchase_orders (po_number, po_date, delivery_date, supplier_id, request_id, currency_code,
        exchange_rate, subtotal, discount_amount, tax_amount, shipping_cost, other_charges, total_amount,
        payment_terms, notes, created_by)
       VALUES (?,?,?,?,?,?,1,0,0,0,0,0,0,?,?,?)`,
      [po_number, po_date || new Date().toISOString().slice(0, 10), delivery_date || null,
       supplier_id, pr.id, currency_code, payment_terms,
       notes || pr.purpose || null, req.user.id]
    );
    const poId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const lineTotal = parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0);
      subtotal += lineTotal;
      await conn.query(
        `INSERT INTO purchase_order_lines (po_id, line_no, item_description, item_code, quantity, unit_price, discount_pct, tax_amount, notes)
         VALUES (?,?,?,?,?,?,0,0,?)`,
        [poId, i + 1, l.item_description, l.item_code || null, l.quantity, l.unit_price || 0, l.notes || null]
      );
    }

    await conn.query('UPDATE purchase_orders SET subtotal=?, total_amount=? WHERE id=?', [subtotal, subtotal, poId]);
    await conn.query('UPDATE purchase_requests SET status=? WHERE id=?', ['converted', pr.id]);

    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'purchase_orders', record_id: poId, new_values: { po_number, from_pr: pr.request_number } });
    await conn.commit();
    res.status(201).json(successResponse({ id: poId, po_number }, `Purchase Order ${po_number} created from ${pr.request_number}`));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};
