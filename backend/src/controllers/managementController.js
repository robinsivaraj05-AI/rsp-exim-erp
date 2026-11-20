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

    // ── New: Active projects ───────────────────────────────────────────────────
    const [activeProjects] = await pool.query(`
      SELECT p.id, p.project_number, p.project_name, p.status, p.completion_percentage,
             p.estimated_end_date, p.actual_start_date, p.planned_start_date,
             p.approved_budget, p.quotation_value,
             DATEDIFF(p.estimated_end_date, CURDATE()) AS days_remaining,
             c.company_name AS customer_name,
             e.full_name AS project_manager
      FROM projects p
      LEFT JOIN customers c ON c.id = p.customer_id
      LEFT JOIN employees e ON e.id = p.project_manager_id
      WHERE p.status IN ('active','on_hold')
      ORDER BY p.estimated_end_date ASC
      LIMIT 10
    `);

    // ── New: Project stats ─────────────────────────────────────────────────────
    const [[projectStats]] = await pool.query(`
      SELECT
        COUNT(CASE WHEN status='active' THEN 1 END) AS active_count,
        COUNT(CASE WHEN status='on_hold' THEN 1 END) AS on_hold_count,
        COUNT(CASE WHEN status='completed' THEN 1 END) AS completed_count,
        COUNT(CASE WHEN status='active' AND estimated_end_date < CURDATE() THEN 1 END) AS overdue_count
      FROM projects
    `);

    // ── New: People on leave today ─────────────────────────────────────────────
    const [onLeaveToday] = await pool.query(`
      SELECT e.full_name, e.designation, lr.start_date, lr.end_date,
             lt.name AS leave_name, DATEDIFF(lr.end_date, CURDATE()) AS days_left
      FROM leave_requests lr
      JOIN employees e ON e.id = lr.employee_id
      JOIN leave_types lt ON lt.id = lr.leave_type_id
      WHERE lr.status = 'approved' AND CURDATE() BETWEEN lr.start_date AND lr.end_date
    `);

    // ── New: Employees currently active (not on leave today) ──────────────────
    const [activeEmployees] = await pool.query(`
      SELECT e.full_name, e.designation, e.employee_code,
             a.check_in, a.status AS att_status
      FROM employees e
      LEFT JOIN attendance a ON a.employee_id = e.id AND a.attendance_date = CURDATE()
      WHERE e.is_active = 1
        AND e.id NOT IN (
          SELECT lr.employee_id FROM leave_requests lr
          WHERE lr.status='approved' AND CURDATE() BETWEEN lr.start_date AND lr.end_date
        )
      ORDER BY e.full_name ASC
      LIMIT 20
    `);

    // ── New: Recent purchase orders ───────────────────────────────────────────
    const [recentPOs] = await pool.query(`
      SELECT po.po_number, po.status, po.approval_status, po.total_amount,
             po.delivery_date, po.po_date,
             s.company_name AS supplier_name
      FROM purchase_orders po
      LEFT JOIN suppliers s ON s.id = po.supplier_id
      WHERE po.status != 'cancelled'
      ORDER BY po.created_at DESC
      LIMIT 6
    `);

    // ── New: Inventory: top items by value ────────────────────────────────────
    const [topInventory] = await pool.query(`
      SELECT p.product_name, p.product_code, sb.quantity, sb.available_qty,
             sb.avg_cost, (sb.quantity * sb.avg_cost) AS total_value
      FROM stock_balances sb
      JOIN products p ON p.id = sb.product_id
      WHERE sb.quantity > 0
      ORDER BY total_value DESC
      LIMIT 6
    `);

    // ── New: Low stock items (qty <= 5) ───────────────────────────────────────
    const [lowStock] = await pool.query(`
      SELECT p.product_name, p.product_code, sb.quantity, sb.available_qty
      FROM stock_balances sb
      JOIN products p ON p.id = sb.product_id
      WHERE sb.quantity <= 5
      ORDER BY sb.quantity ASC
      LIMIT 5
    `);

    // ── New: Production orders ─────────────────────────────────────────────────
    const [productionOrders] = await pool.query(`
      SELECT po.order_number, po.status, po.planned_start, po.planned_end,
             po.planned_qty, po.produced_qty,
             p.product_name
      FROM production_orders po
      LEFT JOIN products p ON p.id = po.product_id
      WHERE po.status NOT IN ('completed','cancelled')
      ORDER BY po.planned_end ASC
      LIMIT 5
    `);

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
      },
      projects:        activeProjects,
      project_stats:   projectStats,
      on_leave_today:  onLeaveToday,
      active_employees:activeEmployees,
      recent_pos:      recentPOs,
      top_inventory:   topInventory,
      low_stock:       lowStock,
      production_orders: productionOrders,
    }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
