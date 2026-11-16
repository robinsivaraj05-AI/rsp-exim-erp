-- RSP EXIM ERP - Phase 1 Database Schema
-- Core: Users, Roles, Permissions, Departments, Company Settings, Master Data

CREATE DATABASE IF NOT EXISTS rsp_exim_erp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE rsp_exim_erp;

-- ============================================================
-- COMPANY SETTINGS
-- ============================================================
CREATE TABLE IF NOT EXISTS company_settings (
  id INT PRIMARY KEY AUTO_INCREMENT,
  company_name VARCHAR(200) NOT NULL DEFAULT 'RSP EXIM',
  company_name_arabic VARCHAR(200),
  trade_license_no VARCHAR(100),
  vat_registration_no VARCHAR(100),
  address_line1 VARCHAR(255),
  address_line2 VARCHAR(255),
  city VARCHAR(100),
  state VARCHAR(100),
  country VARCHAR(100) DEFAULT 'UAE',
  postal_code VARCHAR(20),
  phone VARCHAR(50),
  fax VARCHAR(50),
  email VARCHAR(150),
  website VARCHAR(200),
  logo_path VARCHAR(500),
  default_currency VARCHAR(10) DEFAULT 'AED',
  financial_year_start VARCHAR(10) DEFAULT '01-01',
  financial_year_end VARCHAR(10) DEFAULT '12-31',
  date_format VARCHAR(20) DEFAULT 'DD/MM/YYYY',
  time_zone VARCHAR(50) DEFAULT 'Asia/Dubai',
  vat_rate DECIMAL(5,2) DEFAULT 5.00,
  vat_enabled TINYINT(1) DEFAULT 1,
  po_prefix VARCHAR(20) DEFAULT 'PO',
  so_prefix VARCHAR(20) DEFAULT 'SO',
  inv_prefix VARCHAR(20) DEFAULT 'INV',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ============================================================
-- DEPARTMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS departments (
  id INT PRIMARY KEY AUTO_INCREMENT,
  dept_code VARCHAR(20) NOT NULL UNIQUE,
  dept_name VARCHAR(100) NOT NULL,
  description TEXT,
  parent_dept_id INT,
  manager_id INT,
  cost_center VARCHAR(50),
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (parent_dept_id) REFERENCES departments(id) ON DELETE SET NULL
);

-- ============================================================
-- ROLES & PERMISSIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS roles (
  id INT PRIMARY KEY AUTO_INCREMENT,
  role_code VARCHAR(50) NOT NULL UNIQUE,
  role_name VARCHAR(100) NOT NULL,
  description TEXT,
  is_system_role TINYINT(1) DEFAULT 0,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS modules (
  id INT PRIMARY KEY AUTO_INCREMENT,
  module_code VARCHAR(50) NOT NULL UNIQUE,
  module_name VARCHAR(100) NOT NULL,
  parent_module_id INT,
  icon VARCHAR(100),
  route_path VARCHAR(200),
  sort_order INT DEFAULT 0,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (parent_module_id) REFERENCES modules(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id INT PRIMARY KEY AUTO_INCREMENT,
  role_id INT NOT NULL,
  module_id INT NOT NULL,
  can_view TINYINT(1) DEFAULT 0,
  can_create TINYINT(1) DEFAULT 0,
  can_edit TINYINT(1) DEFAULT 0,
  can_delete TINYINT(1) DEFAULT 0,
  can_approve TINYINT(1) DEFAULT 0,
  can_export TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_role_module (role_id, module_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE CASCADE
);

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_code VARCHAR(20) NOT NULL UNIQUE,
  username VARCHAR(100) NOT NULL UNIQUE,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  phone VARCHAR(50),
  avatar_path VARCHAR(500),
  role_id INT NOT NULL,
  department_id INT,
  employee_id INT,
  is_active TINYINT(1) DEFAULT 1,
  must_change_password TINYINT(1) DEFAULT 0,
  last_login TIMESTAMP NULL,
  last_login_ip VARCHAR(50),
  failed_login_attempts INT DEFAULT 0,
  locked_until TIMESTAMP NULL,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id),
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
);

-- ============================================================
-- REFRESH TOKENS
-- ============================================================
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  token_hash VARCHAR(255) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_token_hash (token_hash),
  INDEX idx_user_id (user_id)
);

-- ============================================================
-- AUDIT LOG
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  user_id INT,
  username VARCHAR(100),
  action VARCHAR(50) NOT NULL,
  module VARCHAR(100),
  record_id VARCHAR(100),
  old_values JSON,
  new_values JSON,
  ip_address VARCHAR(50),
  user_agent TEXT,
  status VARCHAR(20) DEFAULT 'success',
  error_message TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_id (user_id),
  INDEX idx_module (module),
  INDEX idx_created_at (created_at)
);

-- ============================================================
-- CURRENCIES
-- ============================================================
CREATE TABLE IF NOT EXISTS currencies (
  id INT PRIMARY KEY AUTO_INCREMENT,
  currency_code VARCHAR(10) NOT NULL UNIQUE,
  currency_name VARCHAR(100) NOT NULL,
  symbol VARCHAR(10),
  exchange_rate DECIMAL(15,6) DEFAULT 1.000000,
  is_base_currency TINYINT(1) DEFAULT 0,
  is_active TINYINT(1) DEFAULT 1,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ============================================================
-- UNITS OF MEASUREMENT
-- ============================================================
CREATE TABLE IF NOT EXISTS units_of_measure (
  id INT PRIMARY KEY AUTO_INCREMENT,
  uom_code VARCHAR(20) NOT NULL UNIQUE,
  uom_name VARCHAR(100) NOT NULL,
  uom_type VARCHAR(50),
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- COUNTRIES
-- ============================================================
CREATE TABLE IF NOT EXISTS countries (
  id INT PRIMARY KEY AUTO_INCREMENT,
  country_code VARCHAR(10) NOT NULL UNIQUE,
  country_name VARCHAR(100) NOT NULL,
  currency_code VARCHAR(10),
  phone_code VARCHAR(10),
  is_active TINYINT(1) DEFAULT 1
);

-- ============================================================
-- NOTIFICATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  user_id INT,
  title VARCHAR(255) NOT NULL,
  message TEXT,
  type VARCHAR(50) DEFAULT 'info',
  module VARCHAR(100),
  record_id VARCHAR(100),
  link VARCHAR(500),
  is_read TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  read_at TIMESTAMP NULL,
  INDEX idx_user_id (user_id),
  INDEX idx_is_read (is_read)
);

-- ============================================================
-- DOCUMENT SEQUENCES (Auto-numbering)
-- ============================================================
CREATE TABLE IF NOT EXISTS document_sequences (
  id INT PRIMARY KEY AUTO_INCREMENT,
  doc_type VARCHAR(50) NOT NULL UNIQUE,
  prefix VARCHAR(20),
  current_number INT DEFAULT 0,
  padding_length INT DEFAULT 5,
  fiscal_year VARCHAR(10),
  reset_yearly TINYINT(1) DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ============================================================
-- APPROVAL WORKFLOWS
-- ============================================================
CREATE TABLE IF NOT EXISTS approval_workflows (
  id INT PRIMARY KEY AUTO_INCREMENT,
  workflow_code VARCHAR(50) NOT NULL UNIQUE,
  workflow_name VARCHAR(100) NOT NULL,
  module VARCHAR(100) NOT NULL,
  document_type VARCHAR(100),
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS approval_workflow_steps (
  id INT PRIMARY KEY AUTO_INCREMENT,
  workflow_id INT NOT NULL,
  step_order INT NOT NULL,
  step_name VARCHAR(100),
  approver_role_id INT,
  approver_user_id INT,
  approval_type ENUM('any', 'all') DEFAULT 'any',
  is_active TINYINT(1) DEFAULT 1,
  FOREIGN KEY (workflow_id) REFERENCES approval_workflows(id) ON DELETE CASCADE,
  FOREIGN KEY (approver_role_id) REFERENCES roles(id) ON DELETE SET NULL,
  FOREIGN KEY (approver_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  workflow_id INT,
  document_type VARCHAR(100) NOT NULL,
  document_id INT NOT NULL,
  document_no VARCHAR(100),
  current_step INT DEFAULT 1,
  status ENUM('pending', 'approved', 'rejected', 'cancelled') DEFAULT 'pending',
  requested_by INT,
  requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  remarks TEXT,
  INDEX idx_document (document_type, document_id),
  INDEX idx_status (status),
  FOREIGN KEY (workflow_id) REFERENCES approval_workflows(id) ON DELETE SET NULL,
  FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS approval_actions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  request_id BIGINT NOT NULL,
  step_order INT,
  action ENUM('approve', 'reject', 'return') NOT NULL,
  action_by INT,
  action_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  comments TEXT,
  FOREIGN KEY (request_id) REFERENCES approval_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (action_by) REFERENCES users(id) ON DELETE SET NULL
);
