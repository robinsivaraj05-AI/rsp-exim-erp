const express = require('express');
const router  = express.Router();
const { pool } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../utils/helpers');

router.use(authenticate);

router.get('/', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q || q.length < 2) return successResponse(res, { results: [] });

  const like = `%${q}%`;
  try {
    const [customers] = await pool.query(
      `SELECT id, 'customer' AS type, customer_name AS title,
              CONCAT('Customer · ', COALESCE(email,''), IF(phone,' · ',''), COALESCE(phone,'')) AS subtitle,
              '/sales/customers' AS link
       FROM customers WHERE customer_name LIKE ? OR email LIKE ? OR phone LIKE ? LIMIT 5`,
      [like, like, like]
    );

    const [suppliers] = await pool.query(
      `SELECT id, 'supplier' AS type, supplier_name AS title,
              CONCAT('Supplier · ', COALESCE(email,'')) AS subtitle,
              '/suppliers' AS link
       FROM suppliers WHERE supplier_name LIKE ? OR email LIKE ? LIMIT 5`,
      [like, like]
    );

    const [products] = await pool.query(
      `SELECT id, 'product' AS type, product_name AS title,
              CONCAT('Product · ', COALESCE(item_code,''), ' · ', COALESCE(category_name,'')) AS subtitle,
              '/inventory/products' AS link
       FROM products WHERE product_name LIKE ? OR item_code LIKE ? LIMIT 5`,
      [like, like]
    );

    const [salesOrders] = await pool.query(
      `SELECT so.id, 'sales_order' AS type, so.order_number AS title,
              CONCAT('Sales Order · ', c.customer_name, ' · ', so.status) AS subtitle,
              '/sales/orders' AS link
       FROM sales_orders so
       LEFT JOIN customers c ON c.id = so.customer_id
       WHERE so.order_number LIKE ? OR c.customer_name LIKE ? LIMIT 5`,
      [like, like]
    );

    const [purchaseOrders] = await pool.query(
      `SELECT po.id, 'purchase_order' AS type, po.po_number AS title,
              CONCAT('Purchase Order · ', s.supplier_name, ' · ', po.status) AS subtitle,
              '/purchase/orders' AS link
       FROM purchase_orders po
       LEFT JOIN suppliers s ON s.id = po.supplier_id
       WHERE po.po_number LIKE ? OR s.supplier_name LIKE ? LIMIT 5`,
      [like, like]
    );

    const [invoices] = await pool.query(
      `SELECT si.id, 'invoice' AS type, si.invoice_number AS title,
              CONCAT('Sales Invoice · ', c.customer_name, ' · AED ', FORMAT(si.total_amount,2)) AS subtitle,
              '/sales/invoices' AS link
       FROM sales_invoices si
       LEFT JOIN customers c ON c.id = si.customer_id
       WHERE si.invoice_number LIKE ? OR c.customer_name LIKE ? LIMIT 5`,
      [like, like]
    );

    const [employees] = await pool.query(
      `SELECT e.id, 'employee' AS type,
              CONCAT(e.first_name,' ',e.last_name) AS title,
              CONCAT('Employee · ', COALESCE(d.name,''), ' · ', e.employee_id) AS subtitle,
              CONCAT('/hr/employees/', e.id) AS link
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.first_name LIKE ? OR e.last_name LIKE ? OR e.employee_id LIKE ? LIMIT 4`,
      [like, like, like]
    );

    const results = [
      ...customers, ...suppliers, ...products,
      ...salesOrders, ...purchaseOrders, ...invoices, ...employees,
    ].slice(0, 20);

    return successResponse(res, { results, query: q });
  } catch (err) {
    return errorResponse(res, 'Search failed.', 500);
  }
});

module.exports = router;
