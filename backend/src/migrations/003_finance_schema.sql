-- RSP EXIM ERP — Phase 2: Finance & Accounting Schema
USE rsp_exim_erp;

-- ============================================================
-- CHART OF ACCOUNTS
-- ============================================================
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id INT PRIMARY KEY AUTO_INCREMENT,
  account_code VARCHAR(20) NOT NULL UNIQUE,
  account_name VARCHAR(200) NOT NULL,
  account_name_arabic VARCHAR(200),
  account_type ENUM('asset','liability','equity','revenue','expense') NOT NULL,
  account_subtype VARCHAR(100),
  parent_account_id INT,
  level INT DEFAULT 1,
  is_header TINYINT(1) DEFAULT 0,
  is_control_account TINYINT(1) DEFAULT 0,
  currency_code VARCHAR(10) DEFAULT 'AED',
  opening_balance DECIMAL(18,2) DEFAULT 0.00,
  current_balance DECIMAL(18,2) DEFAULT 0.00,
  normal_balance ENUM('debit','credit') NOT NULL,
  allow_direct_posting TINYINT(1) DEFAULT 1,
  is_bank_account TINYINT(1) DEFAULT 0,
  is_cash_account TINYINT(1) DEFAULT 0,
  is_active TINYINT(1) DEFAULT 1,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (parent_account_id) REFERENCES chart_of_accounts(id) ON DELETE RESTRICT
);

-- ============================================================
-- COST CENTERS
-- ============================================================
CREATE TABLE IF NOT EXISTS cost_centers (
  id INT PRIMARY KEY AUTO_INCREMENT,
  cc_code VARCHAR(20) NOT NULL UNIQUE,
  cc_name VARCHAR(100) NOT NULL,
  department_id INT,
  parent_cc_id INT,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  FOREIGN KEY (parent_cc_id) REFERENCES cost_centers(id) ON DELETE SET NULL
);

-- ============================================================
-- JOURNAL ENTRIES (General Ledger)
-- ============================================================
CREATE TABLE IF NOT EXISTS journal_entries (
  id INT PRIMARY KEY AUTO_INCREMENT,
  entry_no VARCHAR(30) NOT NULL UNIQUE,
  entry_date DATE NOT NULL,
  fiscal_year VARCHAR(10),
  fiscal_period INT,
  entry_type ENUM('manual','sales','purchase','payment','receipt','payroll','depreciation','adjustment','opening') DEFAULT 'manual',
  reference_type VARCHAR(100),
  reference_id INT,
  reference_no VARCHAR(100),
  description TEXT NOT NULL,
  currency_code VARCHAR(10) DEFAULT 'AED',
  exchange_rate DECIMAL(15,6) DEFAULT 1.000000,
  total_debit DECIMAL(18,2) DEFAULT 0.00,
  total_credit DECIMAL(18,2) DEFAULT 0.00,
  status ENUM('draft','posted','reversed') DEFAULT 'draft',
  posted_at TIMESTAMP NULL,
  posted_by INT,
  reversed_entry_id INT,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_entry_date (entry_date),
  INDEX idx_reference (reference_type, reference_id),
  INDEX idx_status (status)
);

CREATE TABLE IF NOT EXISTS journal_entry_lines (
  id INT PRIMARY KEY AUTO_INCREMENT,
  entry_id INT NOT NULL,
  line_no INT NOT NULL,
  account_id INT NOT NULL,
  cost_center_id INT,
  description VARCHAR(500),
  debit_amount DECIMAL(18,2) DEFAULT 0.00,
  credit_amount DECIMAL(18,2) DEFAULT 0.00,
  currency_code VARCHAR(10) DEFAULT 'AED',
  exchange_rate DECIMAL(15,6) DEFAULT 1.000000,
  debit_base DECIMAL(18,2) DEFAULT 0.00,
  credit_base DECIMAL(18,2) DEFAULT 0.00,
  FOREIGN KEY (entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id),
  FOREIGN KEY (cost_center_id) REFERENCES cost_centers(id) ON DELETE SET NULL,
  INDEX idx_entry_id (entry_id),
  INDEX idx_account_id (account_id)
);

-- ============================================================
-- BANK ACCOUNTS
-- ============================================================
CREATE TABLE IF NOT EXISTS bank_accounts (
  id INT PRIMARY KEY AUTO_INCREMENT,
  account_code VARCHAR(20) NOT NULL UNIQUE,
  account_name VARCHAR(200) NOT NULL,
  bank_name VARCHAR(200) NOT NULL,
  branch_name VARCHAR(200),
  account_number VARCHAR(100) NOT NULL,
  iban VARCHAR(50),
  swift_code VARCHAR(20),
  currency_code VARCHAR(10) DEFAULT 'AED',
  coa_account_id INT,
  opening_balance DECIMAL(18,2) DEFAULT 0.00,
  current_balance DECIMAL(18,2) DEFAULT 0.00,
  last_reconciled_date DATE,
  last_reconciled_balance DECIMAL(18,2) DEFAULT 0.00,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (coa_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL
);

-- ============================================================
-- BANK TRANSACTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS bank_transactions (
  id INT PRIMARY KEY AUTO_INCREMENT,
  transaction_no VARCHAR(30) NOT NULL UNIQUE,
  bank_account_id INT NOT NULL,
  transaction_date DATE NOT NULL,
  value_date DATE,
  transaction_type ENUM('deposit','withdrawal','transfer','charge','interest','other') NOT NULL,
  description VARCHAR(500) NOT NULL,
  reference_no VARCHAR(100),
  reference_type VARCHAR(100),
  reference_id INT,
  debit_amount DECIMAL(18,2) DEFAULT 0.00,
  credit_amount DECIMAL(18,2) DEFAULT 0.00,
  running_balance DECIMAL(18,2) DEFAULT 0.00,
  is_reconciled TINYINT(1) DEFAULT 0,
  reconciled_date DATE,
  journal_entry_id INT,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id),
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_bank_account (bank_account_id),
  INDEX idx_trans_date (transaction_date)
);

-- ============================================================
-- PAYMENT VOUCHERS (Outgoing payments)
-- ============================================================
CREATE TABLE IF NOT EXISTS payment_vouchers (
  id INT PRIMARY KEY AUTO_INCREMENT,
  voucher_no VARCHAR(30) NOT NULL UNIQUE,
  voucher_date DATE NOT NULL,
  payment_type ENUM('cash','bank_transfer','cheque','online') NOT NULL,
  paid_to VARCHAR(200) NOT NULL,
  party_type ENUM('supplier','employee','other') DEFAULT 'supplier',
  party_id INT,
  bank_account_id INT,
  account_id INT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  currency_code VARCHAR(10) DEFAULT 'AED',
  exchange_rate DECIMAL(15,6) DEFAULT 1.000000,
  base_amount DECIMAL(18,2),
  reference_no VARCHAR(100),
  description TEXT,
  cheque_no VARCHAR(50),
  cheque_date DATE,
  status ENUM('draft','approved','paid','cancelled') DEFAULT 'draft',
  journal_entry_id INT,
  approved_by INT,
  approved_at TIMESTAMP NULL,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id),
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- ============================================================
-- RECEIPT VOUCHERS (Incoming payments)
-- ============================================================
CREATE TABLE IF NOT EXISTS receipt_vouchers (
  id INT PRIMARY KEY AUTO_INCREMENT,
  voucher_no VARCHAR(30) NOT NULL UNIQUE,
  voucher_date DATE NOT NULL,
  receipt_type ENUM('cash','bank_transfer','cheque','online') NOT NULL,
  received_from VARCHAR(200) NOT NULL,
  party_type ENUM('customer','other') DEFAULT 'customer',
  party_id INT,
  bank_account_id INT,
  account_id INT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  currency_code VARCHAR(10) DEFAULT 'AED',
  exchange_rate DECIMAL(15,6) DEFAULT 1.000000,
  base_amount DECIMAL(18,2),
  reference_no VARCHAR(100),
  description TEXT,
  cheque_no VARCHAR(50),
  cheque_date DATE,
  status ENUM('draft','approved','received','cancelled') DEFAULT 'draft',
  journal_entry_id INT,
  approved_by INT,
  approved_at TIMESTAMP NULL,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id),
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- ============================================================
-- PETTY CASH
-- ============================================================
CREATE TABLE IF NOT EXISTS petty_cash_funds (
  id INT PRIMARY KEY AUTO_INCREMENT,
  fund_name VARCHAR(100) NOT NULL,
  fund_code VARCHAR(20) NOT NULL UNIQUE,
  custodian_id INT,
  opening_balance DECIMAL(18,2) DEFAULT 0.00,
  current_balance DECIMAL(18,2) DEFAULT 0.00,
  limit_amount DECIMAL(18,2) DEFAULT 0.00,
  coa_account_id INT,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (custodian_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (coa_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS petty_cash_transactions (
  id INT PRIMARY KEY AUTO_INCREMENT,
  transaction_no VARCHAR(30) NOT NULL UNIQUE,
  fund_id INT NOT NULL,
  transaction_date DATE NOT NULL,
  transaction_type ENUM('expense','replenishment','adjustment') NOT NULL,
  account_id INT,
  description VARCHAR(500) NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  receipt_no VARCHAR(100),
  paid_to VARCHAR(200),
  journal_entry_id INT,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (fund_id) REFERENCES petty_cash_funds(id),
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- ============================================================
-- FIXED ASSETS
-- ============================================================
CREATE TABLE IF NOT EXISTS fixed_assets (
  id INT PRIMARY KEY AUTO_INCREMENT,
  asset_code VARCHAR(30) NOT NULL UNIQUE,
  asset_name VARCHAR(200) NOT NULL,
  asset_category VARCHAR(100),
  asset_type ENUM('tangible','intangible') DEFAULT 'tangible',
  purchase_date DATE,
  purchase_cost DECIMAL(18,2) DEFAULT 0.00,
  salvage_value DECIMAL(18,2) DEFAULT 0.00,
  useful_life_years INT,
  depreciation_method ENUM('straight_line','declining_balance','units_of_production') DEFAULT 'straight_line',
  depreciation_rate DECIMAL(8,4),
  accumulated_depreciation DECIMAL(18,2) DEFAULT 0.00,
  net_book_value DECIMAL(18,2) DEFAULT 0.00,
  location VARCHAR(200),
  serial_no VARCHAR(100),
  coa_asset_account_id INT,
  coa_depreciation_account_id INT,
  coa_accumulated_account_id INT,
  status ENUM('active','disposed','fully_depreciated') DEFAULT 'active',
  disposal_date DATE,
  disposal_amount DECIMAL(18,2),
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (coa_asset_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (coa_depreciation_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (coa_accumulated_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS asset_depreciation_schedule (
  id INT PRIMARY KEY AUTO_INCREMENT,
  asset_id INT NOT NULL,
  period_date DATE NOT NULL,
  depreciation_amount DECIMAL(18,2),
  accumulated_depreciation DECIMAL(18,2),
  net_book_value DECIMAL(18,2),
  journal_entry_id INT,
  is_posted TINYINT(1) DEFAULT 0,
  FOREIGN KEY (asset_id) REFERENCES fixed_assets(id) ON DELETE CASCADE,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL
);

-- ============================================================
-- BUDGET
-- ============================================================
CREATE TABLE IF NOT EXISTS budgets (
  id INT PRIMARY KEY AUTO_INCREMENT,
  budget_code VARCHAR(30) NOT NULL UNIQUE,
  budget_name VARCHAR(200) NOT NULL,
  fiscal_year VARCHAR(10) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('draft','approved','active','closed') DEFAULT 'draft',
  created_by INT,
  approved_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS budget_lines (
  id INT PRIMARY KEY AUTO_INCREMENT,
  budget_id INT NOT NULL,
  account_id INT NOT NULL,
  department_id INT,
  jan DECIMAL(18,2) DEFAULT 0, feb DECIMAL(18,2) DEFAULT 0,
  mar DECIMAL(18,2) DEFAULT 0, apr DECIMAL(18,2) DEFAULT 0,
  may DECIMAL(18,2) DEFAULT 0, jun DECIMAL(18,2) DEFAULT 0,
  jul DECIMAL(18,2) DEFAULT 0, aug DECIMAL(18,2) DEFAULT 0,
  sep DECIMAL(18,2) DEFAULT 0, oct DECIMAL(18,2) DEFAULT 0,
  nov DECIMAL(18,2) DEFAULT 0, dec_amt DECIMAL(18,2) DEFAULT 0,
  annual_budget DECIMAL(18,2) GENERATED ALWAYS AS
    (jan+feb+mar+apr+may+jun+jul+aug+sep+oct+nov+dec_amt) STORED,
  FOREIGN KEY (budget_id) REFERENCES budgets(id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id),
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
);

-- ============================================================
-- TAX / VAT CONFIGURATION
-- ============================================================
CREATE TABLE IF NOT EXISTS tax_rates (
  id INT PRIMARY KEY AUTO_INCREMENT,
  tax_code VARCHAR(20) NOT NULL UNIQUE,
  tax_name VARCHAR(100) NOT NULL,
  tax_type ENUM('vat','withholding','customs','other') DEFAULT 'vat',
  rate DECIMAL(8,4) NOT NULL,
  coa_tax_account_id INT,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (coa_tax_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL
);

-- ============================================================
-- FINANCIAL YEAR PERIODS
-- ============================================================
CREATE TABLE IF NOT EXISTS fiscal_periods (
  id INT PRIMARY KEY AUTO_INCREMENT,
  fiscal_year VARCHAR(10) NOT NULL,
  period_no INT NOT NULL,
  period_name VARCHAR(50),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('open','closed') DEFAULT 'open',
  closed_by INT,
  closed_at TIMESTAMP NULL,
  UNIQUE KEY unique_period (fiscal_year, period_no),
  FOREIGN KEY (closed_by) REFERENCES users(id) ON DELETE SET NULL
);
