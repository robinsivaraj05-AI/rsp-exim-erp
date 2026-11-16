-- RSP EXIM ERP — Finance Seed Data
USE rsp_exim_erp;

-- ============================================================
-- CHART OF ACCOUNTS — Standard COA for Trading Company
-- ============================================================
INSERT INTO chart_of_accounts (account_code, account_name, account_type, account_subtype, level, is_header, normal_balance, allow_direct_posting) VALUES
-- ── ASSETS ──────────────────────────────────────────────────
('1000', 'Assets', 'asset', NULL, 1, 1, 'debit', 0),
  ('1100', 'Current Assets', 'asset', 'current', 2, 1, 'debit', 0),
    ('1110', 'Cash & Cash Equivalents', 'asset', 'cash', 3, 1, 'debit', 0),
      ('1111', 'Petty Cash', 'asset', 'cash', 4, 0, 'debit', 1),
      ('1112', 'Cash in Hand', 'asset', 'cash', 4, 0, 'debit', 1),
    ('1120', 'Bank Accounts', 'asset', 'bank', 3, 1, 'debit', 0),
      ('1121', 'Main Bank Account - AED', 'asset', 'bank', 4, 0, 'debit', 1),
      ('1122', 'USD Bank Account', 'asset', 'bank', 4, 0, 'debit', 1),
      ('1123', 'EUR Bank Account', 'asset', 'bank', 4, 0, 'debit', 1),
    ('1130', 'Accounts Receivable', 'asset', 'receivable', 3, 0, 'debit', 1),
    ('1140', 'Advances & Prepayments', 'asset', 'prepaid', 3, 1, 'debit', 0),
      ('1141', 'Advances to Suppliers', 'asset', 'prepaid', 4, 0, 'debit', 1),
      ('1142', 'Prepaid Expenses', 'asset', 'prepaid', 4, 0, 'debit', 1),
      ('1143', 'Employee Advances', 'asset', 'prepaid', 4, 0, 'debit', 1),
    ('1150', 'Inventory Assets', 'asset', 'inventory', 3, 1, 'debit', 0),
      ('1151', 'Raw Materials', 'asset', 'inventory', 4, 0, 'debit', 1),
      ('1152', 'Work in Progress', 'asset', 'inventory', 4, 0, 'debit', 1),
      ('1153', 'Finished Goods', 'asset', 'inventory', 4, 0, 'debit', 1),
      ('1154', 'Trading Goods', 'asset', 'inventory', 4, 0, 'debit', 1),
    ('1160', 'Other Current Assets', 'asset', 'other_current', 3, 1, 'debit', 0),
      ('1161', 'VAT Recoverable', 'asset', 'other_current', 4, 0, 'debit', 1),
      ('1162', 'Customs Deposits', 'asset', 'other_current', 4, 0, 'debit', 1),
  ('1200', 'Non-Current Assets', 'asset', 'non_current', 2, 1, 'debit', 0),
    ('1210', 'Fixed Assets - Cost', 'asset', 'fixed_asset', 3, 1, 'debit', 0),
      ('1211', 'Buildings', 'asset', 'fixed_asset', 4, 0, 'debit', 1),
      ('1212', 'Furniture & Fixtures', 'asset', 'fixed_asset', 4, 0, 'debit', 1),
      ('1213', 'Computers & Equipment', 'asset', 'fixed_asset', 4, 0, 'debit', 1),
      ('1214', 'Motor Vehicles', 'asset', 'fixed_asset', 4, 0, 'debit', 1),
      ('1215', 'Plant & Machinery', 'asset', 'fixed_asset', 4, 0, 'debit', 1),
    ('1220', 'Accumulated Depreciation', 'asset', 'accumulated_dep', 3, 1, 'credit', 0),
      ('1221', 'Acc. Dep - Buildings', 'asset', 'accumulated_dep', 4, 0, 'credit', 1),
      ('1222', 'Acc. Dep - Furniture', 'asset', 'accumulated_dep', 4, 0, 'credit', 1),
      ('1223', 'Acc. Dep - Computers', 'asset', 'accumulated_dep', 4, 0, 'credit', 1),
      ('1224', 'Acc. Dep - Vehicles', 'asset', 'accumulated_dep', 4, 0, 'credit', 1),
      ('1225', 'Acc. Dep - Machinery', 'asset', 'accumulated_dep', 4, 0, 'credit', 1),

-- ── LIABILITIES ────────────────────────────────────────────
('2000', 'Liabilities', 'liability', NULL, 1, 1, 'credit', 0),
  ('2100', 'Current Liabilities', 'liability', 'current', 2, 1, 'credit', 0),
    ('2110', 'Accounts Payable', 'liability', 'payable', 3, 0, 'credit', 1),
    ('2120', 'Short-Term Loans', 'liability', 'loan', 3, 0, 'credit', 1),
    ('2130', 'Accrued Expenses', 'liability', 'accrued', 3, 1, 'credit', 0),
      ('2131', 'Accrued Salaries', 'liability', 'accrued', 4, 0, 'credit', 1),
      ('2132', 'Accrued Leave Pay', 'liability', 'accrued', 4, 0, 'credit', 1),
      ('2133', 'Accrued End of Service', 'liability', 'accrued', 4, 0, 'credit', 1),
    ('2140', 'Tax Payable', 'liability', 'tax', 3, 1, 'credit', 0),
      ('2141', 'VAT Payable', 'liability', 'tax', 4, 0, 'credit', 1),
      ('2142', 'VAT Recoverable Control', 'liability', 'tax', 4, 0, 'debit', 1),
    ('2150', 'Customer Deposits & Advances', 'liability', 'advance', 3, 0, 'credit', 1),
    ('2160', 'Other Current Liabilities', 'liability', 'other_current', 3, 0, 'credit', 1),
  ('2200', 'Non-Current Liabilities', 'liability', 'non_current', 2, 1, 'credit', 0),
    ('2210', 'Long-Term Loans', 'liability', 'loan', 3, 0, 'credit', 1),
    ('2220', 'End of Service Benefits Provision', 'liability', 'provision', 3, 0, 'credit', 1),

-- ── EQUITY ─────────────────────────────────────────────────
('3000', 'Equity', 'equity', NULL, 1, 1, 'credit', 0),
  ('3100', 'Share Capital', 'equity', 'capital', 2, 0, 'credit', 1),
  ('3200', 'Retained Earnings', 'equity', 'retained', 2, 0, 'credit', 1),
  ('3300', 'Current Year Profit/Loss', 'equity', 'current_profit', 2, 0, 'credit', 1),
  ('3400', 'Owner Drawings', 'equity', 'drawings', 2, 0, 'debit', 1),

-- ── REVENUE ────────────────────────────────────────────────
('4000', 'Revenue', 'revenue', NULL, 1, 1, 'credit', 0),
  ('4100', 'Sales Revenue', 'revenue', 'sales', 2, 1, 'credit', 0),
    ('4110', 'Product Sales - Local', 'revenue', 'sales', 3, 0, 'credit', 1),
    ('4120', 'Product Sales - Export', 'revenue', 'sales', 3, 0, 'credit', 1),
    ('4130', 'Service Revenue', 'revenue', 'sales', 3, 0, 'credit', 1),
  ('4200', 'Other Income', 'revenue', 'other_income', 2, 1, 'credit', 0),
    ('4210', 'Commission Income', 'revenue', 'other_income', 3, 0, 'credit', 1),
    ('4220', 'Interest Income', 'revenue', 'other_income', 3, 0, 'credit', 1),
    ('4230', 'Gain on Foreign Exchange', 'revenue', 'other_income', 3, 0, 'credit', 1),
    ('4240', 'Miscellaneous Income', 'revenue', 'other_income', 3, 0, 'credit', 1),
  ('4900', 'Sales Returns & Allowances', 'revenue', 'contra_sales', 2, 0, 'debit', 1),

-- ── COST OF GOODS SOLD ─────────────────────────────────────
('5000', 'Cost of Goods Sold', 'expense', 'cogs', 1, 1, 'debit', 0),
  ('5100', 'Cost of Products Sold', 'expense', 'cogs', 2, 0, 'debit', 1),
  ('5200', 'Freight & Logistics Cost', 'expense', 'cogs', 2, 0, 'debit', 1),
  ('5300', 'Customs & Import Duties', 'expense', 'cogs', 2, 0, 'debit', 1),
  ('5400', 'Direct Production Cost', 'expense', 'cogs', 2, 0, 'debit', 1),
  ('5900', 'Purchase Returns', 'expense', 'contra_cogs', 2, 0, 'credit', 1),

-- ── OPERATING EXPENSES ─────────────────────────────────────
('6000', 'Operating Expenses', 'expense', 'opex', 1, 1, 'debit', 0),
  ('6100', 'Payroll Expenses', 'expense', 'payroll', 2, 1, 'debit', 0),
    ('6110', 'Basic Salaries', 'expense', 'payroll', 3, 0, 'debit', 1),
    ('6120', 'Housing Allowance', 'expense', 'payroll', 3, 0, 'debit', 1),
    ('6130', 'Transport Allowance', 'expense', 'payroll', 3, 0, 'debit', 1),
    ('6140', 'Other Allowances', 'expense', 'payroll', 3, 0, 'debit', 1),
    ('6150', 'Overtime Pay', 'expense', 'payroll', 3, 0, 'debit', 1),
    ('6160', 'End of Service Provision', 'expense', 'payroll', 3, 0, 'debit', 1),
  ('6200', 'General & Administrative', 'expense', 'g_and_a', 2, 1, 'debit', 0),
    ('6210', 'Office Rent', 'expense', 'g_and_a', 3, 0, 'debit', 1),
    ('6220', 'Utilities (Electricity/Water)', 'expense', 'g_and_a', 3, 0, 'debit', 1),
    ('6230', 'Telephone & Internet', 'expense', 'g_and_a', 3, 0, 'debit', 1),
    ('6240', 'Office Supplies & Stationery', 'expense', 'g_and_a', 3, 0, 'debit', 1),
    ('6250', 'Printing & Photocopying', 'expense', 'g_and_a', 3, 0, 'debit', 1),
    ('6260', 'Postage & Courier', 'expense', 'g_and_a', 3, 0, 'debit', 1),
    ('6270', 'Repairs & Maintenance', 'expense', 'g_and_a', 3, 0, 'debit', 1),
  ('6300', 'Selling & Distribution', 'expense', 'selling', 2, 1, 'debit', 0),
    ('6310', 'Advertising & Marketing', 'expense', 'selling', 3, 0, 'debit', 1),
    ('6320', 'Sales Commissions', 'expense', 'selling', 3, 0, 'debit', 1),
    ('6330', 'Delivery & Distribution', 'expense', 'selling', 3, 0, 'debit', 1),
    ('6340', 'Trade Shows & Events', 'expense', 'selling', 3, 0, 'debit', 1),
  ('6400', 'Financial Expenses', 'expense', 'financial', 2, 1, 'debit', 0),
    ('6410', 'Bank Charges & Fees', 'expense', 'financial', 3, 0, 'debit', 1),
    ('6420', 'Interest on Loans', 'expense', 'financial', 3, 0, 'debit', 1),
    ('6430', 'Foreign Exchange Loss', 'expense', 'financial', 3, 0, 'debit', 1),
  ('6500', 'Depreciation Expense', 'expense', 'depreciation', 2, 1, 'debit', 0),
    ('6510', 'Dep - Buildings', 'expense', 'depreciation', 3, 0, 'debit', 1),
    ('6520', 'Dep - Furniture', 'expense', 'depreciation', 3, 0, 'debit', 1),
    ('6530', 'Dep - Computers', 'expense', 'depreciation', 3, 0, 'debit', 1),
    ('6540', 'Dep - Vehicles', 'expense', 'depreciation', 3, 0, 'debit', 1),
    ('6550', 'Dep - Machinery', 'expense', 'depreciation', 3, 0, 'debit', 1),
  ('6600', 'Other Expenses', 'expense', 'other', 2, 1, 'debit', 0),
    ('6610', 'Professional Fees (Legal/Audit)', 'expense', 'other', 3, 0, 'debit', 1),
    ('6620', 'Insurance Expense', 'expense', 'other', 3, 0, 'debit', 1),
    ('6630', 'Government Fees & Licenses', 'expense', 'other', 3, 0, 'debit', 1),
    ('6640', 'Travel & Accommodation', 'expense', 'other', 3, 0, 'debit', 1),
    ('6650', 'Entertainment & Hospitality', 'expense', 'other', 3, 0, 'debit', 1),
    ('6660', 'Miscellaneous Expenses', 'expense', 'other', 3, 0, 'debit', 1)
ON DUPLICATE KEY UPDATE account_name = VALUES(account_name);

-- Set parent account IDs
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1000') t) WHERE account_code IN ('1100','1200');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1100') t) WHERE account_code IN ('1110','1120','1130','1140','1150','1160');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1110') t) WHERE account_code IN ('1111','1112');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1120') t) WHERE account_code IN ('1121','1122','1123');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1140') t) WHERE account_code IN ('1141','1142','1143');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1150') t) WHERE account_code IN ('1151','1152','1153','1154');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1160') t) WHERE account_code IN ('1161','1162');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1200') t) WHERE account_code IN ('1210','1220');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1210') t) WHERE account_code IN ('1211','1212','1213','1214','1215');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='1220') t) WHERE account_code IN ('1221','1222','1223','1224','1225');

UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='2000') t) WHERE account_code IN ('2100','2200');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='2100') t) WHERE account_code IN ('2110','2120','2130','2140','2150','2160');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='2130') t) WHERE account_code IN ('2131','2132','2133');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='2140') t) WHERE account_code IN ('2141','2142');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='2200') t) WHERE account_code IN ('2210','2220');

UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='3000') t) WHERE account_code IN ('3100','3200','3300','3400');

UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='4000') t) WHERE account_code IN ('4100','4200','4900');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='4100') t) WHERE account_code IN ('4110','4120','4130');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='4200') t) WHERE account_code IN ('4210','4220','4230','4240');

UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='5000') t) WHERE account_code IN ('5100','5200','5300','5400','5900');

UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='6000') t) WHERE account_code IN ('6100','6200','6300','6400','6500','6600');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='6100') t) WHERE account_code IN ('6110','6120','6130','6140','6150','6160');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='6200') t) WHERE account_code IN ('6210','6220','6230','6240','6250','6260','6270');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='6300') t) WHERE account_code IN ('6310','6320','6330','6340');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='6400') t) WHERE account_code IN ('6410','6420','6430');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='6500') t) WHERE account_code IN ('6510','6520','6530','6540','6550');
UPDATE chart_of_accounts SET parent_account_id = (SELECT id FROM (SELECT id FROM chart_of_accounts WHERE account_code='6600') t) WHERE account_code IN ('6610','6620','6630','6640','6650','6660');

-- Mark bank/cash accounts
UPDATE chart_of_accounts SET is_bank_account=1 WHERE account_code IN ('1121','1122','1123');
UPDATE chart_of_accounts SET is_cash_account=1 WHERE account_code IN ('1111','1112');

-- ── COST CENTERS ────────────────────────────────────────────
INSERT INTO cost_centers (cc_code, cc_name, department_id)
SELECT d.dept_code, d.dept_name, d.id FROM departments d
ON DUPLICATE KEY UPDATE cc_name = VALUES(cc_name);

-- ── TAX RATES ───────────────────────────────────────────────
INSERT INTO tax_rates (tax_code, tax_name, tax_type, rate, coa_tax_account_id)
SELECT 'VAT5', 'UAE VAT 5%', 'vat', 5.0000, coa.id
FROM chart_of_accounts coa WHERE coa.account_code = '2141'
ON DUPLICATE KEY UPDATE rate = 5.0000;

INSERT INTO tax_rates (tax_code, tax_name, tax_type, rate) VALUES
('EXEMPT', 'VAT Exempt', 'vat', 0.0000),
('ZERO', 'Zero Rated', 'vat', 0.0000)
ON DUPLICATE KEY UPDATE tax_code = VALUES(tax_code);

-- ── FISCAL PERIODS (Current Year) ────────────────────────────
INSERT INTO fiscal_periods (fiscal_year, period_no, period_name, start_date, end_date, status) VALUES
('2024', 1, 'January 2024', '2024-01-01', '2024-01-31', 'closed'),
('2024', 2, 'February 2024', '2024-02-01', '2024-02-29', 'closed'),
('2024', 3, 'March 2024', '2024-03-01', '2024-03-31', 'closed'),
('2024', 4, 'April 2024', '2024-04-01', '2024-04-30', 'closed'),
('2024', 5, 'May 2024', '2024-05-01', '2024-05-31', 'closed'),
('2024', 6, 'June 2024', '2024-06-01', '2024-06-30', 'closed'),
('2024', 7, 'July 2024', '2024-07-01', '2024-07-31', 'closed'),
('2024', 8, 'August 2024', '2024-08-01', '2024-08-31', 'closed'),
('2024', 9, 'September 2024', '2024-09-01', '2024-09-30', 'closed'),
('2024', 10, 'October 2024', '2024-10-01', '2024-10-31', 'closed'),
('2024', 11, 'November 2024', '2024-11-01', '2024-11-30', 'open'),
('2024', 12, 'December 2024', '2024-12-01', '2024-12-31', 'open'),
('2025', 1, 'January 2025', '2025-01-01', '2025-01-31', 'open'),
('2025', 2, 'February 2025', '2025-02-01', '2025-02-28', 'open'),
('2025', 3, 'March 2025', '2025-03-01', '2025-03-31', 'open')
ON DUPLICATE KEY UPDATE status = VALUES(status);
