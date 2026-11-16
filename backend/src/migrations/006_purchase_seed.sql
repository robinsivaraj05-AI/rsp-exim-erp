-- ============================================================
-- Phase 3: Purchase & Supplier Seed Data
-- RSP EXIM ERP
-- ============================================================

-- Document sequences for purchase module
INSERT IGNORE INTO document_sequences (doc_type, prefix, current_number, padding_length, fiscal_year) VALUES
  ('PR',  'PR',  0, 5, 2025),
  ('RFQ', 'RFQ', 0, 5, 2025),
  ('SQ',  'SQ',  0, 5, 2025),
  ('PO',  'PO',  0, 5, 2025),
  ('GRN', 'GRN', 0, 5, 2025),
  ('API', 'API', 0, 5, 2025),
  ('SPY', 'SPY', 0, 5, 2025);

-- Demo suppliers (clearly marked as demo data)
INSERT IGNORE INTO suppliers (supplier_code, company_name, contact_person, email, phone, country_code, currency_code, payment_terms, supplier_type, rating, notes) VALUES
  ('SUP-DEMO-001', '[DEMO] Global Trade Co. LLC',      'Ahmed Al Mansouri', 'demo@globaltrade.ae',   '+971-4-123-4567', 'UAE', 'AED', 30,  'trader',        4, 'DEMO RECORD — replace with real supplier data'),
  ('SUP-DEMO-002', '[DEMO] China Import Partners',     'Li Wei',            'demo@chinaimport.cn',  '+86-21-5678-9012', 'CHN', 'USD', 60,  'manufacturer',  3, 'DEMO RECORD — replace with real supplier data'),
  ('SUP-DEMO-003', '[DEMO] European Goods GmbH',       'Klaus Mueller',     'demo@eugoods.de',      '+49-69-9876-5432', 'DEU', 'EUR', 45,  'manufacturer',  5, 'DEMO RECORD — replace with real supplier data'),
  ('SUP-DEMO-004', '[DEMO] India Exports Pvt Ltd',     'Rajesh Kumar',      'demo@indiaexports.in', '+91-22-4567-8901', 'IND', 'INR', 30,  'trader',        4, 'DEMO RECORD — replace with real supplier data'),
  ('SUP-DEMO-005', '[DEMO] Local Services UAE',        'Sarah Johnson',     'demo@localservices.ae','+971-50-234-5678', 'UAE', 'AED', 15,  'service',       3, 'DEMO RECORD — replace with real supplier data');

-- Initialize supplier_performance rows for demo suppliers
INSERT IGNORE INTO supplier_performance (supplier_id)
  SELECT id FROM suppliers WHERE supplier_code LIKE 'SUP-DEMO-%';
