-- ============================================================
-- Migration 014: Employee Profile Extended Schema
-- ============================================================

-- Step 1: Extend employees table with missing profile fields
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS passport_issue_date  DATE          NULL AFTER passport_no,
  ADD COLUMN IF NOT EXISTS passport_issuing_country VARCHAR(100) NULL AFTER passport_issue_date,
  ADD COLUMN IF NOT EXISTS personal_email       VARCHAR(150)  NULL AFTER email,
  ADD COLUMN IF NOT EXISTS permanent_address    TEXT          NULL AFTER address,
  ADD COLUMN IF NOT EXISTS employment_status    ENUM('active','inactive','resigned','terminated') NOT NULL DEFAULT 'active' AFTER is_active,
  ADD COLUMN IF NOT EXISTS reporting_manager_id INT           NULL AFTER department_id,
  ADD CONSTRAINT IF NOT EXISTS fk_emp_manager FOREIGN KEY (reporting_manager_id) REFERENCES employees(id) ON DELETE SET NULL;

-- Step 2: Emergency contacts (1:many per employee)
CREATE TABLE IF NOT EXISTS employee_emergency_contacts (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  contact_name    VARCHAR(100) NOT NULL,
  relationship    VARCHAR(50),
  mobile          VARCHAR(30),
  alt_mobile      VARCHAR(30),
  email           VARCHAR(150),
  address         TEXT,
  is_primary      TINYINT(1) DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 3: Family details (1:1 per employee)
CREATE TABLE IF NOT EXISTS employee_family_details (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL UNIQUE,
  spouse_name     VARCHAR(100),
  num_children    INT DEFAULT 0,
  children_details TEXT,
  dependent_info  TEXT,
  updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 4: Document management
CREATE TABLE IF NOT EXISTS employee_documents (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  doc_type        VARCHAR(50) NOT NULL,
  doc_name        VARCHAR(200),
  file_url        VARCHAR(500),
  expiry_date     DATE NULL,
  issue_date      DATE NULL,
  notes           VARCHAR(300),
  uploaded_by     INT NULL,
  uploaded_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 5: Previous employment history (1:many)
CREATE TABLE IF NOT EXISTS employee_previous_experience (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  company_name    VARCHAR(200) NOT NULL,
  country         VARCHAR(100),
  location        VARCHAR(100),
  industry        VARCHAR(100),
  designation     VARCHAR(100),
  department      VARCHAR(100),
  start_date      DATE,
  end_date        DATE,
  last_salary     DECIMAL(14,2) DEFAULT 0,
  currency_code   CHAR(3) DEFAULT 'AED',
  job_responsibilities TEXT,
  reason_for_leaving VARCHAR(300),
  supervisor_name VARCHAR(100),
  supervisor_contact VARCHAR(100),
  sort_order      INT DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 6: Education qualifications (1:many)
CREATE TABLE IF NOT EXISTS employee_education (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  qualification   VARCHAR(100),
  specialization  VARCHAR(100),
  institution     VARCHAR(200),
  university      VARCHAR(200),
  country         VARCHAR(100),
  passing_year    YEAR,
  grade_percentage VARCHAR(50),
  sort_order      INT DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 7: Skills (1:many)
CREATE TABLE IF NOT EXISTS employee_skills (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  skill_name      VARCHAR(100) NOT NULL,
  proficiency     ENUM('beginner','intermediate','advanced','expert') DEFAULT 'intermediate',
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 8: Flexible salary components (per employee, HR-configurable)
CREATE TABLE IF NOT EXISTS employee_salary_components (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  component_name  VARCHAR(100) NOT NULL,
  component_type  ENUM('basic','allowance','deduction','benefit') DEFAULT 'allowance',
  monthly_amount  DECIMAL(14,2) DEFAULT 0,
  is_active       TINYINT(1) DEFAULT 1,
  sort_order      INT DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 9: Salary revision history (immutable — never update, only insert)
CREATE TABLE IF NOT EXISTS employee_salary_history (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  employee_id     INT NOT NULL,
  previous_basic  DECIMAL(14,2),
  revised_basic   DECIMAL(14,2),
  previous_gross  DECIMAL(14,2),
  revised_gross   DECIMAL(14,2),
  revision_date   DATE NOT NULL,
  effective_date  DATE,
  reason          TEXT,
  approved_by     INT NULL,
  created_by      INT NULL,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 10: Annual compensation & benefits (1:1 per employee)
CREATE TABLE IF NOT EXISTS employee_compensation_benefits (
  id                        INT AUTO_INCREMENT PRIMARY KEY,
  employee_id               INT NOT NULL UNIQUE,
  annual_bonus              DECIMAL(14,2) DEFAULT 0,
  performance_incentive     DECIMAL(14,2) DEFAULT 0,
  air_ticket_allowance      DECIMAL(14,2) DEFAULT 0,
  other_annual_benefits     DECIMAL(14,2) DEFAULT 0,
  employer_pf_contribution  DECIMAL(14,2) DEFAULT 0,
  gratuity_provision        DECIMAL(14,2) DEFAULT 0,
  working_days_per_month    INT DEFAULT 26,
  working_hours_per_day     INT DEFAULT 9,
  updated_by                INT NULL,
  updated_at                DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Step 11: Employee expense transactions (all recruitment/visa/mobilization costs)
CREATE TABLE IF NOT EXISTS employee_expense_transactions (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  transaction_ref     VARCHAR(30) NOT NULL UNIQUE,
  employee_id         INT NOT NULL,
  expense_category    ENUM('recruitment','visa_immigration','medical_insurance','travel_mobilization','initial_setup','other') NOT NULL,
  expense_description VARCHAR(300) NOT NULL,
  expense_date        DATE NOT NULL,
  amount              DECIMAL(14,2) NOT NULL DEFAULT 0,
  currency_code       CHAR(3) DEFAULT 'AED',
  exchange_rate       DECIMAL(10,6) DEFAULT 1.000000,
  amount_base         DECIMAL(14,2) DEFAULT 0,
  supplier_name       VARCHAR(200),
  invoice_number      VARCHAR(100),
  payment_reference   VARCHAR(100),
  paid_by             VARCHAR(100),
  status              ENUM('draft','submitted','approved','rejected','paid') DEFAULT 'draft',
  attachment_url      VARCHAR(500),
  remarks             TEXT,
  created_by          INT NULL,
  approved_by         INT NULL,
  approved_at         DATETIME NULL,
  paid_at             DATETIME NULL,
  created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
