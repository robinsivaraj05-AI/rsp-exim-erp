-- ============================================================
-- Phases 4-9: Combined Seed Data
-- ============================================================

-- Document sequences
INSERT IGNORE INTO document_sequences (doc_type, prefix, current_number, padding_length, fiscal_year) VALUES
  ('PROD_CODE', 'PRD', 0, 5, 2025),
  ('SQ',  'SQ',  0, 5, 2025),
  ('SO',  'SO',  0, 5, 2025),
  ('SINV','INV', 0, 5, 2025),
  ('RCPT','RCP', 0, 5, 2025),
  ('SHP', 'SHP', 0, 5, 2025),
  ('BOM', 'BOM', 0, 5, 2025),
  ('MFG', 'MFG', 0, 5, 2025),
  ('EMP', 'EMP', 0, 5, 2025),
  ('LVE', 'LVE', 0, 5, 2025),
  ('PAY', 'PAY', 0, 5, 2025),
  ('SLR', 'SLR', 0, 5, 2025),
  ('CUST','CST', 0, 5, 2025),
  ('ADJ', 'ADJ', 0, 5, 2025),
  ('MOV', 'MOV', 0, 5, 2025),
  ('WH',  'WH',  0, 5, 2025);

-- Product categories
INSERT IGNORE INTO product_categories (category_code, category_name, description) VALUES
  ('RAW',   'Raw Materials',       'Input materials used in production'),
  ('FG',    'Finished Goods',      'Ready-to-sell products'),
  ('SEMI',  'Semi-Finished',       'Work-in-progress items'),
  ('CONS',  'Consumables',         'Office and operational consumables'),
  ('SPARE', 'Spare Parts',         'Machine and equipment spare parts'),
  ('PACK',  'Packaging Materials', 'Cartons, boxes, labels');

-- Default warehouse
INSERT IGNORE INTO warehouses (warehouse_code, warehouse_name, warehouse_type, city, country_code, is_active) VALUES
  ('WH-MAIN', 'Main Warehouse - Dubai', 'main',    'Dubai',     'UAE', 1),
  ('WH-BOND', 'Bonded Warehouse',       'bonded',  'Jebel Ali', 'UAE', 1),
  ('WH-TRAN', 'Transit Store',          'transit', 'Dubai',     'UAE', 1);

-- Leave types
INSERT IGNORE INTO leave_types (code, name, days_per_year, is_paid, carry_forward) VALUES
  ('AL',  'Annual Leave',         30, 1, 1),
  ('SL',  'Sick Leave',           15, 1, 0),
  ('EL',  'Emergency Leave',       3, 1, 0),
  ('UPL', 'Unpaid Leave',          0, 0, 0),
  ('ML',  'Maternity Leave',      60, 1, 0),
  ('PL',  'Paternity Leave',       5, 1, 0),
  ('PHL', 'Public Holiday',        0, 1, 0);

-- Demo customers
INSERT IGNORE INTO customers (customer_code, company_name, contact_person, email, phone, country_code, currency_code, payment_terms, customer_type, notes) VALUES
  ('CST-DEMO-001', '[DEMO] Gulf Trading LLC',         'Mohammed Al Hassan',  'demo@gulftrade.ae',      '+971-4-234-5678', 'UAE', 'AED', 30, 'wholesale',    'DEMO RECORD'),
  ('CST-DEMO-002', '[DEMO] European Imports BV',      'Hans van den Berg',   'demo@euimports.nl',      '+31-20-456-7890', 'NLD', 'EUR', 60, 'distributor',  'DEMO RECORD'),
  ('CST-DEMO-003', '[DEMO] Saudi Retail Group',       'Abdullah Al Rashidi', 'demo@saudiretail.sa',    '+966-11-345-6789','SAU', 'SAR', 45, 'retail',       'DEMO RECORD'),
  ('CST-DEMO-004', '[DEMO] India Direct Pvt Ltd',     'Priya Sharma',        'demo@indiadirect.in',    '+91-11-5678-9012','IND', 'INR', 30, 'wholesale',    'DEMO RECORD'),
  ('CST-DEMO-005', '[DEMO] UK Distribution Ltd',      'James Wilson',        'demo@ukdist.co.uk',      '+44-20-7890-1234','GBR', 'GBP', 60, 'distributor',  'DEMO RECORD');

-- Demo sellers
INSERT IGNORE INTO sellers (seller_code, company_name, contact_person, email, phone, country_code, seller_type, commission_pct, territory, is_active, notes) VALUES
  ('SLR-DEMO-001', '[DEMO] Middle East Agent',    'Khalid Al Farsi',  'demo@meagent.ae',  '+971-50-111-2222', 'UAE', 'agent',       5.0,  'UAE, KSA, Kuwait',  1, 'DEMO RECORD'),
  ('SLR-DEMO-002', '[DEMO] European Distributor', 'Maria Schmidt',    'demo@eudist.de',   '+49-69-333-4444',  'DEU', 'distributor', 8.0,  'Germany, Austria',  1, 'DEMO RECORD'),
  ('SLR-DEMO-003', '[DEMO] India Reseller',       'Amit Patel',       'demo@indiaresell.in', '+91-22-555-6666', 'IND', 'reseller',  6.5,  'India',             1, 'DEMO RECORD');

-- Shipping lines
INSERT IGNORE INTO shipping_lines (code, name) VALUES
  ('MSC',   'MSC Mediterranean Shipping'),
  ('MAERSK','Maersk Line'),
  ('CMA',   'CMA CGM Group'),
  ('EVERGRN','Evergreen Marine'),
  ('EMI',   'Emirates SkyCargo');
