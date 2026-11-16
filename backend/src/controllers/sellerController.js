const { pool } = require('../config/database');
const { generateDocNumber, successResponse, errorResponse, paginationMeta } = require('../utils/helpers');
const { auditLog } = require('../utils/auditLogger');

exports.getSellers = async (req, res) => {
  try {
    const { search = '', type = '', status = 'active', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (search) { where.push('(s.seller_code LIKE ? OR s.company_name LIKE ? OR s.contact_person LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (type) { where.push('s.seller_type = ?'); params.push(type); }
    if (status === 'active') { where.push('s.is_active = 1'); }
    if (status === 'inactive') { where.push('s.is_active = 0'); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM sellers s ${whereClause}`, params);
    const [rows] = await pool.query(
      `SELECT s.*, co.country_name,
              (SELECT SUM(commission_amount) FROM seller_sales WHERE seller_id = s.id AND status != 'cancelled') AS total_commission,
              (SELECT SUM(amount) FROM seller_sales WHERE seller_id = s.id AND status != 'cancelled') AS total_sales
       FROM sellers s LEFT JOIN countries co ON co.country_code = s.country_code
       ${whereClause} ORDER BY s.company_name LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.createSeller = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const seller_code = await generateDocNumber(conn, 'SLR');
    const { company_name, contact_person, email, phone, mobile, address_line1, city, country_code, seller_type = 'agent', commission_pct = 0, currency_code = 'AED', payment_terms = 30, bank_name, bank_account, iban, territory, contract_start, contract_end, notes } = req.body;
    if (!company_name) return res.status(400).json(errorResponse('Company name is required'));
    const [result] = await conn.query(`INSERT INTO sellers (seller_code, company_name, contact_person, email, phone, mobile, address_line1, city, country_code, seller_type, commission_pct, currency_code, payment_terms, bank_name, bank_account, iban, territory, contract_start, contract_end, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [seller_code, company_name, contact_person || null, email || null, phone || null, mobile || null, address_line1 || null, city || null, country_code || null, seller_type, commission_pct, currency_code, payment_terms, bank_name || null, bank_account || null, iban || null, territory || null, contract_start || null, contract_end || null, notes, req.user.id]);
    await auditLog(conn, { user_id: req.user.id, action: 'create', table_name: 'sellers', record_id: result.insertId, new_values: { seller_code, company_name } });
    await conn.commit();
    res.status(201).json(successResponse({ id: result.insertId, seller_code }, 'Seller created'));
  } catch (err) { await conn.rollback(); res.status(500).json(errorResponse(err.message)); } finally { conn.release(); }
};

exports.updateSeller = async (req, res) => {
  try {
    const { company_name, contact_person, email, phone, mobile, address_line1, city, country_code, seller_type, commission_pct, currency_code, payment_terms, bank_name, bank_account, iban, territory, contract_start, contract_end, notes, is_active } = req.body;
    await pool.query(`UPDATE sellers SET company_name=?,contact_person=?,email=?,phone=?,mobile=?,address_line1=?,city=?,country_code=?,seller_type=?,commission_pct=?,currency_code=?,payment_terms=?,bank_name=?,bank_account=?,iban=?,territory=?,contract_start=?,contract_end=?,notes=?,is_active=? WHERE id=?`,
      [company_name, contact_person, email, phone, mobile, address_line1, city, country_code, seller_type, commission_pct, currency_code, payment_terms, bank_name, bank_account, iban, territory, contract_start || null, contract_end || null, notes, is_active !== undefined ? is_active : 1, req.params.id]);
    res.json(successResponse(null, 'Seller updated'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getSellerSales = async (req, res) => {
  try {
    const { seller_id = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    let where = [], params = [];
    if (seller_id) { where.push('ss.seller_id = ?'); params.push(seller_id); }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM seller_sales ss ${whereClause}`, params);
    const [rows] = await pool.query(`SELECT ss.*, s.company_name AS seller_name, so.order_number FROM seller_sales ss LEFT JOIN sellers s ON s.id = ss.seller_id LEFT JOIN sales_orders so ON so.id = ss.sales_order_id ${whereClause} ORDER BY ss.sale_date DESC LIMIT ? OFFSET ?`, [...params, parseInt(limit), offset]);
    res.json(successResponse({ data: rows, pagination: paginationMeta(total, page, limit) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.recordSellerSale = async (req, res) => {
  try {
    const { seller_id, sales_order_id, sales_invoice_id, sale_date, amount, commission_pct, currency_code = 'AED', notes } = req.body;
    if (!seller_id || !amount || !sale_date) return res.status(400).json(errorResponse('Seller, amount and date are required'));
    const [result] = await pool.query(`INSERT INTO seller_sales (seller_id, sales_order_id, sales_invoice_id, sale_date, amount, commission_pct, currency_code, notes) VALUES (?,?,?,?,?,?,?,?)`,
      [seller_id, sales_order_id || null, sales_invoice_id || null, sale_date, amount, commission_pct, currency_code, notes || null]);
    res.status(201).json(successResponse({ id: result.insertId }, 'Seller sale recorded'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.getSellerDashboard = async (req, res) => {
  try {
    const [[stats]] = await pool.query(`SELECT COUNT(*) AS total_sellers, SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) AS active FROM sellers`);
    const [[commStats]] = await pool.query(`SELECT SUM(commission_amount) AS total_commissions, SUM(CASE WHEN status='pending' THEN commission_amount ELSE 0 END) AS pending_commissions, SUM(amount) AS total_sales FROM seller_sales WHERE status != 'cancelled'`);
    const [topSellers] = await pool.query(`SELECT s.company_name, s.seller_type, s.territory, SUM(ss.amount) AS total_sales, SUM(ss.commission_amount) AS total_commission FROM seller_sales ss JOIN sellers s ON s.id = ss.seller_id WHERE ss.status != 'cancelled' GROUP BY ss.seller_id ORDER BY total_sales DESC LIMIT 5`);
    res.json(successResponse({ stats, commission_stats: commStats, top_sellers: topSellers }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
