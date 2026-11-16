const { pool } = require('../config/database');
const { successResponse, errorResponse } = require('../utils/helpers');

exports.getManagementDashboard = async (req, res) => {
  try {
    const [[revenueStats]] = await pool.query(`
      SELECT
        SUM(CASE WHEN MONTH(invoice_date)=MONTH(CURDATE()) AND YEAR(invoice_date)=YEAR(CURDATE()) THEN total_amount ELSE 0 END) AS this_month,
        SUM(CASE WHEN MONTH(invoice_date)=MONTH(CURDATE())-1 AND YEAR(invoice_date)=YEAR(CURDATE()) THEN total_amount ELSE 0 END) AS last_month,
        SUM(CASE WHEN YEAR(invoice_date)=YEAR(CURDATE()) THEN total_amount ELSE 0 END) AS ytd,
        SUM(CASE WHEN status NOT IN ('paid','cancelled') THEN balance_due ELSE 0 END) AS ar_outstanding
      FROM sales_invoices WHERE status != 'cancelled'
    `);

    const [[purchaseStats]] = await pool.query(`
      SELECT
        SUM(CASE WHEN MONTH(po_date)=MONTH(CURDATE()) AND YEAR(po_date)=YEAR(CURDATE()) THEN total_amount ELSE 0 END) AS this_month,
        SUM(CASE WHEN YEAR(po_date)=YEAR(CURDATE()) THEN total_amount ELSE 0 END) AS ytd
      FROM purchase_orders WHERE status != 'cancelled'
    `);

    const [[apStats]] = await pool.query(`SELECT SUM(balance_due) AS ap_outstanding FROM supplier_invoices WHERE status NOT IN ('paid','cancelled')`);

    const [[inventoryStats]] = await pool.query(`
      SELECT SUM(sb.quantity * sb.avg_cost) AS total_value, COUNT(DISTINCT sb.product_id) AS total_products
      FROM stock_balances sb WHERE sb.quantity > 0
    `);

    const [[hrStats]] = await pool.query(`
      SELECT COUNT(*) AS total_employees,
        SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) AS active_employees,
        SUM(CASE WHEN is_active=1 THEN basic_salary+housing_allowance+transport_allowance+other_allowance ELSE 0 END) AS monthly_payroll
      FROM employees
    `);

    const [[shipmentStats]] = await pool.query(`
      SELECT
        SUM(CASE WHEN status NOT IN ('delivered','cancelled') THEN 1 ELSE 0 END) AS active_shipments,
        SUM(CASE WHEN status='in_transit' THEN 1 ELSE 0 END) AS in_transit
      FROM shipments WHERE status != 'cancelled'
    `);

    const [[productionStats]] = await pool.query(`
      SELECT
        SUM(CASE WHEN status NOT IN ('completed','cancelled') THEN 1 ELSE 0 END) AS active_orders,
        SUM(CASE WHEN status='in_progress' THEN 1 ELSE 0 END) AS in_progress
      FROM production_orders
    `);

    const [monthlyRevenue] = await pool.query(`
      SELECT DATE_FORMAT(invoice_date, '%Y-%m') AS month, SUM(total_amount) AS revenue
      FROM sales_invoices WHERE invoice_date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH) AND status != 'cancelled'
      GROUP BY DATE_FORMAT(invoice_date, '%Y-%m') ORDER BY month ASC
    `);

    const [monthlyPurchases] = await pool.query(`
      SELECT DATE_FORMAT(po_date, '%Y-%m') AS month, SUM(total_amount) AS purchases
      FROM purchase_orders WHERE po_date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH) AND status != 'cancelled'
      GROUP BY DATE_FORMAT(po_date, '%Y-%m') ORDER BY month ASC
    `);

    const [topCustomers] = await pool.query(`
      SELECT c.company_name AS customer_name, COUNT(si.id) AS invoice_count, SUM(si.total_amount) AS total_revenue
      FROM sales_invoices si JOIN customers c ON c.id = si.customer_id
      WHERE si.status != 'cancelled' AND YEAR(si.invoice_date)=YEAR(CURDATE())
      GROUP BY si.customer_id ORDER BY total_revenue DESC LIMIT 5
    `);

    const [topProducts] = await pool.query(`
      SELECT p.product_name, SUM(sil.quantity) AS qty_sold, SUM(sil.line_subtotal) AS revenue
      FROM sales_invoice_lines sil JOIN products p ON p.id = sil.product_id
      JOIN sales_invoices si ON si.id = sil.invoice_id
      WHERE si.status != 'cancelled' AND YEAR(si.invoice_date)=YEAR(CURDATE())
      GROUP BY sil.product_id ORDER BY revenue DESC LIMIT 5
    `);

    const [[prPending]] = await pool.query(`SELECT COUNT(*) AS count FROM purchase_requests WHERE status IN ('draft','submitted')`);
    const [[poPending]] = await pool.query(`SELECT COUNT(*) AS count FROM purchase_orders WHERE approval_status='pending' AND status NOT IN ('cancelled','closed')`);
    const [[leavePending]] = await pool.query(`SELECT COUNT(*) AS count FROM leave_requests WHERE status='pending'`);
    const [[invoiceOverdue]] = await pool.query(`SELECT COUNT(*) AS count FROM sales_invoices WHERE due_date < CURDATE() AND status NOT IN ('paid','cancelled')`);

    res.json(successResponse({
      revenue: {
        this_month:    revenueStats.this_month    || 0,
        last_month:    revenueStats.last_month    || 0,
        ytd:           revenueStats.ytd           || 0,
        ar_outstanding:revenueStats.ar_outstanding|| 0,
      },
      purchases: {
        this_month:    purchaseStats.this_month   || 0,
        ytd:           purchaseStats.ytd          || 0,
        ap_outstanding:apStats.ap_outstanding     || 0,
      },
      inventory: {
        total_value:   inventoryStats.total_value   || 0,
        total_products:inventoryStats.total_products|| 0,
      },
      hr: {
        total_employees: hrStats.total_employees  || 0,
        active_employees:hrStats.active_employees || 0,
        monthly_payroll: hrStats.monthly_payroll  || 0,
      },
      logistics: {
        active_shipments: shipmentStats.active_shipments || 0,
        in_transit:       shipmentStats.in_transit       || 0,
      },
      production: {
        active_orders: productionStats.active_orders || 0,
        in_progress:   productionStats.in_progress   || 0,
      },
      monthly_revenue:  monthlyRevenue,
      monthly_purchases:monthlyPurchases,
      top_customers:    topCustomers,
      top_products:     topProducts,
      pending_actions: {
        pr_pending:       prPending.count,
        po_pending:       poPending.count,
        leave_pending:    leavePending.count,
        overdue_invoices: invoiceOverdue.count,
      }
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
