-- ============================================================
-- Phase 8: HR & Payroll Schema
-- ============================================================

CREATE TABLE IF NOT EXISTS employees (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_code   VARCHAR(20) NOT NULL UNIQUE,
  full_name       VARCHAR(150) NOT NULL,
  arabic_name     VARCHAR(150),
  email           VARCHAR(150) UNIQUE,
  phone           VARCHAR(30),
  mobile          VARCHAR(30),
  nationality     CHAR(3),
  date_of_birth   DATE,
  gender          ENUM('male','female','other'),
  marital_status  ENUM('single','married','divorced','widowed'),
  -- Employment
  department_id   INT,
  designation     VARCHAR(100),
  employment_type ENUM('full_time','part_time','contract','intern') DEFAULT 'full_time',
  hire_date       DATE NOT NULL,
  confirmation_date DATE,
  resignation_date DATE,
  termination_date DATE,
  -- Compensation
  basic_salary    DECIMAL(14,2) DEFAULT 0,
  housing_allowance DECIMAL(14,2) DEFAULT 0,
  transport_allowance DECIMAL(14,2) DEFAULT 0,
  other_allowance DECIMAL(14,2) DEFAULT 0,
  currency_code   CHAR(3) DEFAULT 'AED',
  -- Identity
  passport_no     VARCHAR(30),
  passport_expiry DATE,
  visa_no         VARCHAR(30),
  visa_expiry     DATE,
  emirates_id     VARCHAR(20),
  emirates_id_expiry DATE,
  -- Banking
  bank_name       VARCHAR(150),
  bank_account    VARCHAR(50),
  iban            VARCHAR(34),
  -- Address
  address         TEXT,
  city            VARCHAR(100),
  country_code    CHAR(3),
  -- Meta
  user_id         INT COMMENT 'linked system user if any',
  is_active       TINYINT(1) DEFAULT 1,
  photo_url       VARCHAR(500),
  notes           TEXT,
  created_by      INT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS leave_types (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(20) NOT NULL UNIQUE,
  name        VARCHAR(100) NOT NULL,
  days_per_year INT DEFAULT 0,
  is_paid     TINYINT(1) DEFAULT 1,
  carry_forward TINYINT(1) DEFAULT 0,
  is_active   TINYINT(1) DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS leave_balances (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  leave_type_id   INT NOT NULL,
  year            YEAR NOT NULL,
  entitled_days   DECIMAL(6,2) DEFAULT 0,
  used_days       DECIMAL(6,2) DEFAULT 0,
  balance_days    DECIMAL(6,2) GENERATED ALWAYS AS (entitled_days - used_days) STORED,
  UNIQUE KEY uk_bal (employee_id, leave_type_id, year),
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (leave_type_id) REFERENCES leave_types(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS leave_requests (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  request_number  VARCHAR(30) NOT NULL UNIQUE,
  employee_id     INT NOT NULL,
  leave_type_id   INT NOT NULL,
  start_date      DATE NOT NULL,
  end_date        DATE NOT NULL,
  days_requested  DECIMAL(6,2) NOT NULL,
  reason          TEXT,
  status          ENUM('pending','approved','rejected','cancelled') DEFAULT 'pending',
  approved_by     INT,
  approved_at     DATETIME,
  rejection_reason TEXT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (leave_type_id) REFERENCES leave_types(id),
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS attendance (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  attendance_date DATE NOT NULL,
  check_in        TIME,
  check_out       TIME,
  hours_worked    DECIMAL(5,2) GENERATED ALWAYS AS (TIMESTAMPDIFF(MINUTE, check_in, check_out) / 60.0) STORED,
  status          ENUM('present','absent','late','half_day','holiday','weekend') DEFAULT 'present',
  overtime_hrs    DECIMAL(5,2) DEFAULT 0,
  notes           VARCHAR(300),
  UNIQUE KEY uk_att (employee_id, attendance_date),
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_periods (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  period_name     VARCHAR(50) NOT NULL,
  start_date      DATE NOT NULL,
  end_date        DATE NOT NULL,
  payment_date    DATE,
  status          ENUM('draft','processing','approved','paid','cancelled') DEFAULT 'draft',
  total_basic     DECIMAL(16,2) DEFAULT 0,
  total_allowance DECIMAL(16,2) DEFAULT 0,
  total_deductions DECIMAL(16,2) DEFAULT 0,
  total_net       DECIMAL(16,2) DEFAULT 0,
  processed_by    INT,
  processed_at    DATETIME,
  approved_by     INT,
  approved_at     DATETIME,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (processed_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_entries (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  period_id           INT NOT NULL,
  employee_id         INT NOT NULL,
  basic_salary        DECIMAL(14,2) DEFAULT 0,
  housing_allowance   DECIMAL(14,2) DEFAULT 0,
  transport_allowance DECIMAL(14,2) DEFAULT 0,
  other_allowance     DECIMAL(14,2) DEFAULT 0,
  overtime_amount     DECIMAL(14,2) DEFAULT 0,
  gross_salary        DECIMAL(14,2) DEFAULT 0,
  absent_deduction    DECIMAL(14,2) DEFAULT 0,
  late_deduction      DECIMAL(14,2) DEFAULT 0,
  advance_deduction   DECIMAL(14,2) DEFAULT 0,
  other_deduction     DECIMAL(14,2) DEFAULT 0,
  total_deductions    DECIMAL(14,2) DEFAULT 0,
  net_salary          DECIMAL(14,2) DEFAULT 0,
  paid_at             DATETIME,
  payment_method      ENUM('bank_transfer','cash','cheque') DEFAULT 'bank_transfer',
  notes               VARCHAR(300),
  UNIQUE KEY uk_entry (period_id, employee_id),
  FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- Phase 9: Seller & Distributor Management Schema
-- ============================================================

CREATE TABLE IF NOT EXISTS sellers (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  seller_code     VARCHAR(20) NOT NULL UNIQUE,
  company_name    VARCHAR(200) NOT NULL,
  contact_person  VARCHAR(100),
  email           VARCHAR(150),
  phone           VARCHAR(30),
  mobile          VARCHAR(30),
  address_line1   VARCHAR(200),
  city            VARCHAR(100),
  country_code    CHAR(3),
  seller_type     ENUM('agent','distributor','retailer','online','reseller') DEFAULT 'agent',
  commission_pct  DECIMAL(6,2) DEFAULT 0,
  currency_code   CHAR(3) DEFAULT 'AED',
  payment_terms   INT DEFAULT 30,
  bank_name       VARCHAR(150),
  bank_account    VARCHAR(50),
  iban            VARCHAR(34),
  territory       VARCHAR(200),
  contract_start  DATE,
  contract_end    DATE,
  is_active       TINYINT(1) DEFAULT 1,
  notes           TEXT,
  created_by      INT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS seller_sales (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  seller_id       INT NOT NULL,
  sales_order_id  INT,
  sales_invoice_id INT,
  sale_date       DATE NOT NULL,
  amount          DECIMAL(18,2) NOT NULL,
  commission_pct  DECIMAL(6,2) NOT NULL,
  commission_amount DECIMAL(18,2) GENERATED ALWAYS AS (amount * commission_pct / 100) STORED,
  currency_code   CHAR(3) DEFAULT 'AED',
  status          ENUM('pending','approved','paid','cancelled') DEFAULT 'pending',
  paid_at         DATE,
  notes           VARCHAR(300),
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (seller_id) REFERENCES sellers(id),
  FOREIGN KEY (sales_order_id) REFERENCES sales_orders(id) ON DELETE SET NULL,
  FOREIGN KEY (sales_invoice_id) REFERENCES sales_invoices(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
