const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

// ── Customers ─────────────────────────────────────────────────────────────────
exports.getCustomers = async (req, res) => {
  try {
    const { search = '', type = '', status = 'active', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(c.customer_code LIKE ? OR c.company_name LIKE ? OR c.email LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (type) { where.push('c.customer_type = ?'); params.push(type); }
    if (status === 'active') { where.push('c.is_active = 1'); }
    if (status === 'inactive') { where.push('c.is_active = 0'); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM customers c ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT c.*, co.country_name,
              (SELECT SUM(total_amount) FROM sales_orders WHERE customer_id = c.id AND status NOT IN ('cancelled')) AS total_ordered,
              (SELECT SUM(balance_due) FROM sales_invoices WHERE customer_id = c.id AND status NOT IN ('cancelled','paid')) AS outstanding_balance
       FROM customers c LEFT JOIN countries co ON co.country_code = c.country_code
       ${whereClause} ORDER BY c.company_name ASC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createCustomer = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const customer_code = await generateDocNumber(conn, 'CUST');
    const { company_name, contact_person, email, phone, mobile, website, address_line1, address_line2, city, state_province, postal_code, country_code, tax_id, currency_code = 'AED', payment_terms = 30, credit_limit = 0, customer_type = 'retail', rating = 3, notes } = req.body;
    if (!company_name) return res.status(400).json(errorResponse('Company name is required'));
    const [result] = await conn.query(
      `INSERT INTO customers (customer_code, company_name, contact_person, email, phone, mobile, website, address_line1, address_line2, city, state_province, postal_code, country_code, tax_id, currency_code, payment_terms, credit_limit, customer_type, rating, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [customer_code, company_name, contact_person, email, phone, mobile, website, address_line1, address_line2, city, state_province, postal_code, country_code, tax_id, currency_code, payment_terms, credit_limit, customer_type, rating, notes, req.user.id]
    );
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'customers', record_id: result.insertId, new_values: { customer_code, company_name } });
    await conn.commit();
    res.status(201).json(successResponse({ id: result.insertId, customer_code }, 'Customer created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateCustomer = async (req, res) => {
  try {
    const { company_name, contact_person, email, phone, mobile, address_line1, city, state_province, postal_code, country_code, tax_id, currency_code, payment_terms, credit_limit, customer_type, rating, notes, is_active } = req.body;
    await pool.query(`UPDATE customers SET company_name=?,contact_person=?,email=?,phone=?,mobile=?,address_line1=?,city=?,state_province=?,postal_code=?,country_code=?,tax_id=?,currency_code=?,payment_terms=?,credit_limit=?,customer_type=?,rating=?,notes=?,is_active=? WHERE id=?`,
      [company_name, contact_person, email, phone, mobile, address_line1, city, state_province, postal_code, country_code, tax_id, currency_code, payment_terms, credit_limit, customer_type, rating, notes, is_active !== undefined ? is_active : 1, req.params.id]);
    res.json(successResponse(null, 'Customer updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getCustomersList = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, customer_code, company_name, currency_code, payment_terms FROM customers WHERE is_active = 1 ORDER BY company_name');
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── CRM Leads ─────────────────────────────────────────────────────────────────
exports.getLeads = async (req, res) => {
  try {
    const { search = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(l.lead_number LIKE ? OR l.company_name LIKE ? OR l.contact_name LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (status) { where.push('l.status = ?'); params.push(status); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM crm_leads l ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT l.*, CONCAT(u.first_name, ' ', u.last_name) AS assigned_to_name FROM crm_leads l LEFT JOIN users u ON u.id = l.assigned_to ${whereClause} ORDER BY l.created_at DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createLead = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const lead_number = await generateDocNumber(conn, 'LEAD');
    const { company_name, contact_name, email, phone, country_code, source = 'other', industry, estimated_value, currency_code = 'AED', assigned_to, expected_close, probability = 50, notes } = req.body;
    if (!contact_name) return res.status(400).json(errorResponse('Contact name is required'));
    const [result] = await conn.query(`INSERT INTO crm_leads (lead_number, company_name, contact_name, email, phone, country_code, source, industry, estimated_value, currency_code, assigned_to, expected_close, probability, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [lead_number, company_name, contact_name, email, phone, country_code, source, industry, estimated_value || null, currency_code, assigned_to || null, expected_close || null, probability, notes, req.user.id]);
    await conn.commit();
    res.status(201).json(successResponse({ id: result.insertId, lead_number }, 'Lead created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateLeadStatus = async (req, res) => {
  try {
    const { status, lost_reason, probability } = req.body;
    await pool.query('UPDATE crm_leads SET status = ?, lost_reason = ?, probability = ?, updated_at = NOW() WHERE id = ?', [status, lost_reason || null, probability, req.params.id]);
    res.json(successResponse(null, 'Lead updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Sales Quotations ──────────────────────────────────────────────────────────
exports.getQuotations = async (req, res) => {
  try {
    const { search = '', status = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(q.quotation_number LIKE ? OR c.company_name LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    if (status) { where.push('q.status = ?'); params.push(status); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM sales_quotations q LEFT JOIN customers c ON c.id = q.customer_id ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT q.*, c.company_name AS customer_name, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name FROM sales_quotations q LEFT JOIN customers c ON c.id = q.customer_id LEFT JOIN users u ON u.id = q.created_by ${whereClause} ORDER BY q.created_at DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createQuotation = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const quotation_number = await generateDocNumber(conn, 'SQ');
    const { quotation_date, valid_until, customer_id, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, shipping_cost = 0, payment_terms = 30, delivery_terms, notes, terms_conditions, lines = [] } = req.body;
    if (!customer_id) return res.status(400).json(errorResponse('Customer is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    let subtotal = 0, tax_amount = 0;
    const [result] = await conn.query(`INSERT INTO sales_quotations (quotation_number, quotation_date, valid_until, customer_id, currency_code, exchange_rate, subtotal, discount_amount, tax_amount, shipping_cost, total_amount, payment_terms, delivery_terms, notes, terms_conditions, created_by) VALUES (?,?,?,?,?,?,0,?,0,?,0,?,?,?,?,?)`,
      [quotation_number, quotation_date, valid_until || null, customer_id, currency_code, exchange_rate, discount_amount, shipping_cost, payment_terms, delivery_terms || null, notes, terms_conditions, req.user.id]);
    const qId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let lineTax = 0;
      if (l.tax_rate_id) { const [[tr]] = await conn.query('SELECT rate FROM tax_rates WHERE id = ?', [l.tax_rate_id]); if (tr) lineTax = parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100) * (parseFloat(tr.rate) / 100); }
      subtotal += parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100);
      tax_amount += lineTax;
      await conn.query(`INSERT INTO sales_quotation_lines (quotation_id, line_no, product_id, description, quantity, unit_id, unit_price, discount_pct, tax_rate_id, tax_amount) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [qId, i + 1, l.product_id || null, l.description, l.quantity, l.unit_id || null, l.unit_price, l.discount_pct || 0, l.tax_rate_id || null, lineTax]);
    }
    const total = subtotal - parseFloat(discount_amount) + tax_amount + parseFloat(shipping_cost);
    await conn.query('UPDATE sales_quotations SET subtotal=?, tax_amount=?, total_amount=? WHERE id=?', [subtotal, tax_amount, total, qId]);
    await conn.commit();
    res.status(201).json(successResponse({ id: qId, quotation_number, total_amount: total }, 'Quotation created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.getQuotationById = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT q.*, c.company_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.address_line1, c.city FROM sales_quotations q LEFT JOIN customers c ON c.id = q.customer_id WHERE q.id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Quotation not found'));
    const [lines] = await pool.query(`SELECT sql.*, p.product_name, p.product_code FROM sales_quotation_lines sql LEFT JOIN products p ON p.id = sql.product_id WHERE sql.quotation_id = ? ORDER BY sql.line_no`, [req.params.id]);
    res.json(successResponse({ ...rows[0], lines }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.updateQuotationStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['draft', 'sent', 'accepted', 'rejected', 'expired', 'converted'];
    if (!allowed.includes(status)) return res.status(400).json(errorResponse('Invalid status'));
    await pool.query('UPDATE sales_quotations SET status = ?, updated_at = NOW() WHERE id = ?', [status, req.params.id]);
    res.json(successResponse(null, `Quotation marked as ${status}`));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.convertQuotationToSO = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [qRows] = await conn.query('SELECT * FROM sales_quotations WHERE id = ?', [req.params.id]);
    if (!qRows.length) return res.status(404).json(errorResponse('Quotation not found'));
    const q = qRows[0];
    if (q.status === 'converted') return res.status(400).json(errorResponse('Quotation already converted'));
    const order_number = await generateDocNumber(conn, 'SO');
    const { delivery_date, notes: extra_notes } = req.body;
    const [result] = await conn.query(
      `INSERT INTO sales_orders (order_number, order_date, delivery_date, customer_id, quotation_id, currency_code, exchange_rate, subtotal, discount_amount, tax_amount, shipping_cost, total_amount, payment_terms, delivery_terms, notes, created_by)
       VALUES (?,CURDATE(),?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [order_number, delivery_date || null, q.customer_id, q.id, q.currency_code, q.exchange_rate, q.subtotal, q.discount_amount, q.tax_amount, q.shipping_cost, q.total_amount, q.payment_terms, q.delivery_terms, extra_notes || q.notes, req.user.id]
    );
    const soId = result.insertId;
    const [lines] = await conn.query('SELECT * FROM sales_quotation_lines WHERE quotation_id = ? ORDER BY line_no', [q.id]);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      await conn.query(`INSERT INTO sales_order_lines (order_id, quotation_line_id, line_no, product_id, description, quantity, unit_id, unit_price, discount_pct, tax_rate_id, tax_amount) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [soId, l.id, l.line_no, l.product_id, l.description, l.quantity, l.unit_id, l.unit_price, l.discount_pct, l.tax_rate_id, l.tax_amount]);
    }
    await conn.query('UPDATE sales_quotations SET status = ?, updated_at = NOW() WHERE id = ?', ['converted', q.id]);
    await conn.commit();
    res.status(201).json(successResponse({ id: soId, order_number }, 'Sales order created from quotation'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Sales Orders ──────────────────────────────────────────────────────────────
exports.getSalesOrders = async (req, res) => {
  try {
    const { search = '', status = '', customer_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(so.order_number LIKE ? OR c.company_name LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    if (status) { where.push('so.status = ?'); params.push(status); }
    if (customer_id) { where.push('so.customer_id = ?'); params.push(customer_id); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM sales_orders so LEFT JOIN customers c ON c.id = so.customer_id ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT so.*, c.company_name AS customer_name, CONCAT(u.first_name, ' ', u.last_name) AS created_by_name FROM sales_orders so LEFT JOIN customers c ON c.id = so.customer_id LEFT JOIN users u ON u.id = so.created_by ${whereClause} ORDER BY so.created_at DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getSalesOrderById = async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT so.*, c.company_name AS customer_name, c.email AS customer_email FROM sales_orders so LEFT JOIN customers c ON c.id = so.customer_id WHERE so.id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json(errorResponse('Sales order not found'));
    const [lines] = await pool.query(`SELECT sol.*, p.product_name, p.product_code, u.uom_name AS unit_name FROM sales_order_lines sol LEFT JOIN products p ON p.id = sol.product_id LEFT JOIN units_of_measure u ON u.id = sol.unit_id WHERE sol.order_id = ? ORDER BY sol.line_no`, [req.params.id]);
    res.json(successResponse({ ...rows[0], lines }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createSalesOrder = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const order_number = await generateDocNumber(conn, 'SO');
    const { order_date, delivery_date, customer_id, quotation_id, ship_to_address, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, shipping_cost = 0, payment_terms = 30, delivery_terms, warehouse_id, notes, terms_conditions, lines = [] } = req.body;
    if (!customer_id) return res.status(400).json(errorResponse('Customer is required'));
    if (!lines.length) return res.status(400).json(errorResponse('At least one line item is required'));

    let subtotal = 0, tax_amount = 0;
    const [result] = await conn.query(`INSERT INTO sales_orders (order_number, order_date, delivery_date, customer_id, quotation_id, ship_to_address, currency_code, exchange_rate, subtotal, discount_amount, tax_amount, shipping_cost, total_amount, payment_terms, delivery_terms, warehouse_id, notes, terms_conditions, created_by) VALUES (?,?,?,?,?,?,?,?,0,?,0,?,0,?,?,?,?,?,?)`,
      [order_number, order_date, delivery_date || null, customer_id, quotation_id || null, ship_to_address || null, currency_code, exchange_rate, discount_amount, shipping_cost, payment_terms, delivery_terms || null, warehouse_id || null, notes, terms_conditions, req.user.id]);
    const soId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let lineTax = 0;
      if (l.tax_rate_id) { const [[tr]] = await conn.query('SELECT rate FROM tax_rates WHERE id = ?', [l.tax_rate_id]); if (tr) lineTax = parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100) * (parseFloat(tr.rate) / 100); }
      subtotal += parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100);
      tax_amount += lineTax;
      await conn.query(`INSERT INTO sales_order_lines (order_id, line_no, product_id, description, quantity, unit_id, unit_price, discount_pct, tax_rate_id, tax_amount) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [soId, i + 1, l.product_id || null, l.description, l.quantity, l.unit_id || null, l.unit_price, l.discount_pct || 0, l.tax_rate_id || null, lineTax]);
    }
    const total = subtotal - parseFloat(discount_amount) + tax_amount + parseFloat(shipping_cost);
    await conn.query('UPDATE sales_orders SET subtotal=?, tax_amount=?, total_amount=?, status="confirmed" WHERE id=?', [subtotal, tax_amount, total, soId]);
    if (quotation_id) await conn.query('UPDATE sales_quotations SET status="converted" WHERE id=?', [quotation_id]);
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'sales_orders', record_id: soId, new_values: { order_number, customer_id } });
    await conn.commit();
    res.status(201).json(successResponse({ id: soId, order_number, total_amount: total }, 'Sales order created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    await pool.query('UPDATE sales_orders SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json(successResponse(null, 'Order status updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Sales Invoices ────────────────────────────────────────────────────────────
exports.getSalesInvoices = async (req, res) => {
  try {
    const { search = '', status = '', customer_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(si.invoice_number LIKE ? OR c.company_name LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    if (status) { where.push('si.status = ?'); params.push(status); }
    if (customer_id) { where.push('si.customer_id = ?'); params.push(customer_id); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM sales_invoices si LEFT JOIN customers c ON c.id = si.customer_id ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT si.*, c.company_name AS customer_name, so.order_number FROM sales_invoices si LEFT JOIN customers c ON c.id = si.customer_id LEFT JOIN sales_orders so ON so.id = si.order_id ${whereClause} ORDER BY si.invoice_date DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createSalesInvoice = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const invoice_number = await generateDocNumber(conn, 'SINV');
    const { invoice_date, due_date, customer_id, order_id, sales_order_id, currency_code = 'AED', exchange_rate = 1, discount_amount = 0, total_amount: directAmount = 0, notes, lines = [] } = req.body;
    const resolvedOrderId = order_id || sales_order_id || null;
    if (!customer_id || !invoice_date) return res.status(400).json(errorResponse('Customer and invoice date are required'));
    const resolvedDueDate = due_date || invoice_date;

    let subtotal = 0, tax_amount = 0;
    const [result] = await conn.query(`INSERT INTO sales_invoices (invoice_number, invoice_date, due_date, customer_id, order_id, currency_code, exchange_rate, subtotal, discount_amount, tax_amount, total_amount, status, notes, created_by) VALUES (?,?,?,?,?,?,?,0,?,0,0,'posted',?,?)`,
      [invoice_number, invoice_date, resolvedDueDate, customer_id, resolvedOrderId, currency_code, exchange_rate, discount_amount, notes, req.user.id]);
    const invId = result.insertId;

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let lineTax = 0;
      if (l.tax_rate_id) { const [[tr]] = await conn.query('SELECT rate FROM tax_rates WHERE id = ?', [l.tax_rate_id]); if (tr) lineTax = parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100) * (parseFloat(tr.rate) / 100); }
      subtotal += parseFloat(l.quantity) * parseFloat(l.unit_price) * (1 - parseFloat(l.discount_pct || 0) / 100);
      tax_amount += lineTax;
      await conn.query(`INSERT INTO sales_invoice_lines (invoice_id, line_no, product_id, description, quantity, unit_id, unit_price, discount_pct, tax_rate_id, tax_amount) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [invId, i + 1, l.product_id || null, l.description, l.quantity, l.unit_id || null, l.unit_price, l.discount_pct || 0, l.tax_rate_id || null, lineTax]);
    }
    // If no lines, use the directly provided total_amount
    if (!lines.length && parseFloat(directAmount) > 0) { subtotal = parseFloat(directAmount); }
    const total = lines.length ? subtotal - parseFloat(discount_amount) + tax_amount : subtotal;
    await conn.query('UPDATE sales_invoices SET subtotal=?, tax_amount=?, total_amount=? WHERE id=?', [subtotal, tax_amount, total, invId]);
    if (resolvedOrderId) await conn.query('UPDATE sales_orders SET amount_invoiced = amount_invoiced + ? WHERE id=?', [total, resolvedOrderId]);
    await conn.commit();
    res.status(201).json(successResponse({ id: invId, invoice_number, total_amount: total }, 'Sales invoice created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Customer Payments ─────────────────────────────────────────────────────────
exports.getCustomerPayments = async (req, res) => {
  try {
    const { customer_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (customer_id) { where.push('cp.customer_id = ?'); params.push(customer_id); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM customer_payments cp ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT cp.*, c.company_name AS customer_name FROM customer_payments cp LEFT JOIN customers c ON c.id = cp.customer_id ${whereClause} ORDER BY cp.payment_date DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createCustomerPayment = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const payment_number = await generateDocNumber(conn, 'RCPT');
    const { payment_date, customer_id, bank_account_id, currency_code = 'AED', amount, payment_method = 'bank_transfer', reference_no, cheque_no, notes, allocations = [] } = req.body;
    if (!customer_id || !amount) return res.status(400).json(errorResponse('Customer and amount are required'));
    const [result] = await conn.query(`INSERT INTO customer_payments (payment_number, payment_date, customer_id, bank_account_id, currency_code, amount, payment_method, reference_no, cheque_no, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [payment_number, payment_date, customer_id, bank_account_id || null, currency_code, amount, payment_method, reference_no || null, cheque_no || null, notes, req.user.id]);
    const payId = result.insertId;
    for (const alloc of allocations) {
      await conn.query('INSERT INTO customer_payment_allocations (payment_id, invoice_id, allocated_amount) VALUES (?,?,?)', [payId, alloc.invoice_id, alloc.amount]);
      await conn.query(`UPDATE sales_invoices SET amount_paid = amount_paid + ?, status = CASE WHEN (total_amount - amount_paid - ?) <= 0.01 THEN 'paid' WHEN amount_paid + ? > 0 THEN 'partial' ELSE status END WHERE id = ?`, [alloc.amount, alloc.amount, alloc.amount, alloc.invoice_id]);
    }
    if (bank_account_id) await conn.query('UPDATE bank_accounts SET current_balance = current_balance + ? WHERE id = ?', [amount, bank_account_id]);
    await conn.commit();
    res.status(201).json(successResponse({ id: payId, payment_number }, 'Customer payment recorded'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

// ── Sales Dashboard ───────────────────────────────────────────────────────────
exports.getSalesDashboard = async (req, res) => {
  try {
    const [[soStats]] = await pool.query(`SELECT COUNT(*) AS total_orders, SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END) AS draft, SUM(CASE WHEN status='confirmed' THEN 1 ELSE 0 END) AS confirmed, SUM(CASE WHEN status='processing' THEN 1 ELSE 0 END) AS processing, SUM(total_amount) AS total_value, SUM(CASE WHEN MONTH(order_date)=MONTH(CURDATE()) AND YEAR(order_date)=YEAR(CURDATE()) THEN total_amount ELSE 0 END) AS this_month FROM sales_orders WHERE status != 'cancelled'`);
    const [[arStats]] = await pool.query(`SELECT COUNT(*) AS total_invoices, SUM(total_amount) AS total_billed, SUM(balance_due) AS total_outstanding FROM sales_invoices WHERE status NOT IN ('cancelled')`);
    const [[leadStats]] = await pool.query(`SELECT COUNT(*) AS total_leads, SUM(CASE WHEN status='won' THEN 1 ELSE 0 END) AS won, SUM(CASE WHEN status IN ('new','contacted','qualified','proposal','negotiation') THEN 1 ELSE 0 END) AS active FROM crm_leads`);
    const [[customerCount]] = await pool.query('SELECT COUNT(*) AS total FROM customers WHERE is_active = 1');
    const [recentOrders] = await pool.query(`SELECT so.order_number, so.order_date, so.total_amount, so.status, so.currency_code, c.company_name AS customer_name FROM sales_orders so LEFT JOIN customers c ON c.id = so.customer_id ORDER BY so.created_at DESC LIMIT 5`);
    const [topCustomers] = await pool.query(`SELECT c.company_name, SUM(si.total_amount) AS total_sales, SUM(si.balance_due) AS outstanding FROM sales_invoices si JOIN customers c ON c.id = si.customer_id WHERE si.status != 'cancelled' GROUP BY si.customer_id ORDER BY total_sales DESC LIMIT 5`);
    res.json(successResponse({ so_stats: soStats, ar_stats: arStats, lead_stats: leadStats, active_customers: customerCount.total, recent_orders: recentOrders, top_customers: topCustomers }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
