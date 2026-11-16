-- RSP EXIM ERP - Seed Data
USE rsp_exim_erp;

-- ============================================================
-- COMPANY SETTINGS
-- ============================================================
INSERT INTO company_settings (company_name, country, default_currency, email, phone, vat_rate, vat_enabled)
VALUES ('RSP EXIM', 'UAE', 'AED', 'info@rspexim.com', '+971-4-0000000', 5.00, 1)
ON DUPLICATE KEY UPDATE company_name = 'RSP EXIM';

-- ============================================================
-- DEPARTMENTS
-- ============================================================
INSERT INTO departments (dept_code, dept_name, description) VALUES
('MGMT', 'Management', 'Top-level management and administration'),
('FIN', 'Finance & Accounts', 'Financial management and accounting'),
('HR', 'Human Resources', 'HR, recruitment and payroll'),
('SALES', 'Sales & Marketing', 'Sales, CRM and customer management'),
('PURCH', 'Purchasing', 'Procurement and supplier management'),
('LOG', 'Logistics', 'Shipping, import and export'),
('WH', 'Warehouse', 'Inventory and warehouse management'),
('PROD', 'Production', 'Manufacturing and production'),
('IT', 'Information Technology', 'IT and system administration')
ON DUPLICATE KEY UPDATE dept_name = VALUES(dept_name);

-- ============================================================
-- MODULES
-- ============================================================
INSERT INTO modules (module_code, module_name, icon, route_path, sort_order) VALUES
('DASHBOARD', 'Dashboard', 'LayoutDashboard', '/dashboard', 1),
('HR', 'Human Resources', 'Users', '/hr', 2),
('HR_EMP', 'Employees', 'User', '/hr/employees', 3),
('HR_ATT', 'Attendance', 'Clock', '/hr/attendance', 4),
('HR_LEAVE', 'Leave Management', 'CalendarOff', '/hr/leave', 5),
('HR_PAY', 'Payroll', 'Banknote', '/hr/payroll', 6),
('FINANCE', 'Finance', 'DollarSign', '/finance', 10),
('FIN_COA', 'Chart of Accounts', 'BookOpen', '/finance/accounts', 11),
('FIN_JV', 'Journal Entries', 'FileText', '/finance/journal', 12),
('FIN_AP', 'Accounts Payable', 'TrendingDown', '/finance/payable', 13),
('FIN_AR', 'Accounts Receivable', 'TrendingUp', '/finance/receivable', 14),
('FIN_CASH', 'Cash & Bank', 'Landmark', '/finance/cash-bank', 15),
('FIN_RPT', 'Financial Reports', 'BarChart2', '/finance/reports', 16),
('SALES', 'Sales', 'ShoppingCart', '/sales', 20),
('SALES_CRM', 'CRM / Leads', 'Target', '/sales/crm', 21),
('SALES_QT', 'Quotations', 'FileSearch', '/sales/quotations', 22),
('SALES_SO', 'Sales Orders', 'ClipboardList', '/sales/orders', 23),
('SALES_INV', 'Sales Invoices', 'Receipt', '/sales/invoices', 24),
('SALES_CUST', 'Customers', 'UserCheck', '/sales/customers', 25),
('PURCHASE', 'Purchase', 'Package', '/purchase', 30),
('PUR_REQ', 'Purchase Requisition', 'FileInput', '/purchase/requisitions', 31),
('PUR_PO', 'Purchase Orders', 'ShoppingBag', '/purchase/orders', 32),
('PUR_GRN', 'Goods Receipt', 'PackageCheck', '/purchase/grn', 33),
('PUR_INV', 'Purchase Invoices', 'Receipt', '/purchase/invoices', 34),
('SUPPLIER', 'Suppliers', 'Truck', '/suppliers', 35),
('INVENTORY', 'Inventory', 'Warehouse', '/inventory', 40),
('INV_PROD', 'Products', 'Box', '/inventory/products', 41),
('INV_STK', 'Stock Management', 'Layers', '/inventory/stock', 42),
('INV_WHSE', 'Warehouses', 'Building2', '/inventory/warehouses', 43),
('LOGISTICS', 'Logistics', 'Ship', '/logistics', 50),
('LOG_IMP', 'Import Shipments', 'Download', '/logistics/import', 51),
('LOG_EXP', 'Export Shipments', 'Upload', '/logistics/export', 52),
('PRODUCTION', 'Production', 'Factory', '/production', 60),
('PROD_ORD', 'Production Orders', 'ClipboardCheck', '/production/orders', 61),
('PROD_BOM', 'Bill of Materials', 'List', '/production/bom', 62),
('SELLER', 'Seller Management', 'Handshake', '/sellers', 70),
('REPORTS', 'Reports & Analytics', 'PieChart', '/reports', 80),
('SETTINGS', 'Settings', 'Settings', '/settings', 90),
('SETTINGS_USR', 'User Management', 'UserCog', '/settings/users', 91),
('SETTINGS_ROLE', 'Roles & Permissions', 'ShieldCheck', '/settings/roles', 92),
('SETTINGS_COMP', 'Company Settings', 'Building', '/settings/company', 93),
('SETTINGS_MAST', 'Master Data', 'Database', '/settings/master', 94)
ON DUPLICATE KEY UPDATE module_name = VALUES(module_name);

-- Set parent module IDs
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='HR') t) WHERE module_code IN ('HR_EMP','HR_ATT','HR_LEAVE','HR_PAY');
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='FINANCE') t) WHERE module_code IN ('FIN_COA','FIN_JV','FIN_AP','FIN_AR','FIN_CASH','FIN_RPT');
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='SALES') t) WHERE module_code IN ('SALES_CRM','SALES_QT','SALES_SO','SALES_INV','SALES_CUST');
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='PURCHASE') t) WHERE module_code IN ('PUR_REQ','PUR_PO','PUR_GRN','PUR_INV');
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='INVENTORY') t) WHERE module_code IN ('INV_PROD','INV_STK','INV_WHSE');
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='LOGISTICS') t) WHERE module_code IN ('LOG_IMP','LOG_EXP');
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='PRODUCTION') t) WHERE module_code IN ('PROD_ORD','PROD_BOM');
UPDATE modules SET parent_module_id = (SELECT id FROM (SELECT id FROM modules WHERE module_code='SETTINGS') t) WHERE module_code IN ('SETTINGS_USR','SETTINGS_ROLE','SETTINGS_COMP','SETTINGS_MAST');

-- ============================================================
-- ROLES
-- ============================================================
INSERT INTO roles (role_code, role_name, description, is_system_role) VALUES
('SUPER_ADMIN', 'Super Administrator', 'Full system access - all modules and settings', 1),
('MD', 'Managing Director', 'Full view access and approval authority', 1),
('GM', 'General Manager', 'Operational management across all modules', 0),
('FIN_MGR', 'Finance Manager', 'Full access to Finance module', 0),
('HR_MGR', 'HR Manager', 'Full access to HR module', 0),
('SALES_MGR', 'Sales Manager', 'Full access to Sales and CRM', 0),
('PUR_MGR', 'Purchase Manager', 'Full access to Purchase module', 0),
('LOG_MGR', 'Logistics Manager', 'Full access to Logistics module', 0),
('PROD_MGR', 'Production Manager', 'Full access to Production module', 0),
('WH_MGR', 'Warehouse Manager', 'Full access to Inventory module', 0),
('SALES_EXEC', 'Sales Executive', 'Sales order and quotation management', 0),
('PUR_EXEC', 'Procurement Executive', 'Purchase requisition and order processing', 0),
('HR_EXEC', 'HR Executive', 'Employee management and attendance', 0),
('ACCOUNTANT', 'Accountant', 'Finance transactions and reports', 0),
('VIEWER', 'Viewer / Auditor', 'Read-only access to all modules', 0)
ON DUPLICATE KEY UPDATE role_name = VALUES(role_name);

-- ============================================================
-- SUPER ADMIN: Full permissions on all modules
-- ============================================================
INSERT INTO permissions (role_id, module_id, can_view, can_create, can_edit, can_delete, can_approve, can_export)
SELECT
  r.id, m.id, 1, 1, 1, 1, 1, 1
FROM roles r, modules m
WHERE r.role_code = 'SUPER_ADMIN'
ON DUPLICATE KEY UPDATE can_view=1, can_create=1, can_edit=1, can_delete=1, can_approve=1, can_export=1;

-- MD: Full view + approve, no delete
INSERT INTO permissions (role_id, module_id, can_view, can_create, can_edit, can_delete, can_approve, can_export)
SELECT r.id, m.id, 1, 1, 1, 0, 1, 1
FROM roles r, modules m
WHERE r.role_code = 'MD'
ON DUPLICATE KEY UPDATE can_view=1, can_create=1, can_edit=1, can_approve=1, can_export=1;

-- VIEWER: view and export only
INSERT INTO permissions (role_id, module_id, can_view, can_create, can_edit, can_delete, can_approve, can_export)
SELECT r.id, m.id, 1, 0, 0, 0, 0, 1
FROM roles r, modules m
WHERE r.role_code = 'VIEWER'
ON DUPLICATE KEY UPDATE can_view=1, can_export=1;

-- ============================================================
-- DEFAULT ADMIN USER (password: Admin@1234)
-- ============================================================
INSERT INTO users (user_code, username, email, password_hash, first_name, last_name, role_id, is_active, must_change_password)
SELECT
  'USR-0001',
  'admin',
  'admin@rspexim.com',
  '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', -- placeholder, will be overwritten by setup
  'System',
  'Administrator',
  r.id,
  1,
  1
FROM roles r WHERE r.role_code = 'SUPER_ADMIN'
ON DUPLICATE KEY UPDATE username='admin';

-- ============================================================
-- CURRENCIES
-- ============================================================
INSERT INTO currencies (currency_code, currency_name, symbol, exchange_rate, is_base_currency) VALUES
('AED', 'UAE Dirham', 'د.إ', 1.000000, 1),
('USD', 'US Dollar', '$', 3.672500, 0),
('EUR', 'Euro', '€', 4.020000, 0),
('GBP', 'British Pound', '£', 4.650000, 0),
('INR', 'Indian Rupee', '₹', 0.044000, 0),
('SAR', 'Saudi Riyal', '﷼', 0.979000, 0),
('CNY', 'Chinese Yuan', '¥', 0.505000, 0),
('JPY', 'Japanese Yen', '¥', 0.025000, 0)
ON DUPLICATE KEY UPDATE currency_name = VALUES(currency_name);

-- ============================================================
-- UNITS OF MEASURE
-- ============================================================
INSERT INTO units_of_measure (uom_code, uom_name, uom_type) VALUES
('PCS', 'Pieces', 'quantity'),
('KG', 'Kilograms', 'weight'),
('MT', 'Metric Tons', 'weight'),
('LTR', 'Litres', 'volume'),
('M3', 'Cubic Metres', 'volume'),
('M', 'Metres', 'length'),
('BOX', 'Box', 'quantity'),
('CTN', 'Carton', 'quantity'),
('PKT', 'Packet', 'quantity'),
('SET', 'Set', 'quantity'),
('ROLL', 'Roll', 'quantity'),
('BAG', 'Bag', 'quantity'),
('FCL', 'Full Container Load', 'shipping'),
('LCL', 'Less Container Load', 'shipping')
ON DUPLICATE KEY UPDATE uom_name = VALUES(uom_name);

-- ============================================================
-- DOCUMENT SEQUENCES
-- ============================================================
INSERT INTO document_sequences (doc_type, prefix, current_number, padding_length) VALUES
('PURCHASE_ORDER', 'PO', 0, 5),
('SALES_ORDER', 'SO', 0, 5),
('SALES_INVOICE', 'INV', 0, 5),
('PURCHASE_INVOICE', 'PINV', 0, 5),
('QUOTATION', 'QT', 0, 5),
('PROFORMA_INVOICE', 'PI', 0, 5),
('GOODS_RECEIPT', 'GRN', 0, 5),
('DELIVERY_NOTE', 'DN', 0, 5),
('CREDIT_NOTE', 'CN', 0, 5),
('DEBIT_NOTE', 'DBN', 0, 5),
('JOURNAL_ENTRY', 'JV', 0, 5),
('PAYMENT_VOUCHER', 'PV', 0, 5),
('RECEIPT_VOUCHER', 'RV', 0, 5),
('PURCHASE_REQUISITION', 'PR', 0, 5),
('SHIPMENT_IMPORT', 'IMP', 0, 5),
('SHIPMENT_EXPORT', 'EXP', 0, 5),
('PRODUCTION_ORDER', 'PRD', 0, 5),
('EMPLOYEE', 'EMP', 0, 4),
('CUSTOMER', 'CUST', 0, 4),
('SUPPLIER', 'SUPP', 0, 4),
('SELLER', 'SELL', 0, 4),
('USER', 'USR', 0, 4)
ON DUPLICATE KEY UPDATE prefix = VALUES(prefix);

-- ============================================================
-- COUNTRIES (sample)
-- ============================================================
INSERT INTO countries (country_code, country_name, currency_code, phone_code) VALUES
('AE', 'United Arab Emirates', 'AED', '+971'),
('SA', 'Saudi Arabia', 'SAR', '+966'),
('IN', 'India', 'INR', '+91'),
('US', 'United States', 'USD', '+1'),
('GB', 'United Kingdom', 'GBP', '+44'),
('CN', 'China', 'CNY', '+86'),
('JP', 'Japan', 'JPY', '+81'),
('DE', 'Germany', 'EUR', '+49'),
('FR', 'France', 'EUR', '+33'),
('IT', 'Italy', 'EUR', '+39'),
('AU', 'Australia', 'AUD', '+61'),
('CA', 'Canada', 'CAD', '+1'),
('SG', 'Singapore', 'SGD', '+65'),
('MY', 'Malaysia', 'MYR', '+60'),
('PK', 'Pakistan', 'PKR', '+92'),
('BD', 'Bangladesh', 'BDT', '+880'),
('LK', 'Sri Lanka', 'LKR', '+94'),
('KW', 'Kuwait', 'KWD', '+965'),
('OM', 'Oman', 'OMR', '+968'),
('QA', 'Qatar', 'QAR', '+974'),
('BH', 'Bahrain', 'BHD', '+973'),
('EG', 'Egypt', 'EGP', '+20'),
('TR', 'Turkey', 'TRY', '+90'),
('TH', 'Thailand', 'THB', '+66'),
('ID', 'Indonesia', 'IDR', '+62')
ON DUPLICATE KEY UPDATE country_name = VALUES(country_name);
