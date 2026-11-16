-- ============================================================
-- Phase 17: Project Cost Estimation & Execution Management
-- ============================================================

-- Project categories (configurable by admin)
CREATE TABLE IF NOT EXISTS project_categories (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  category_name VARCHAR(100) NOT NULL,
  category_code VARCHAR(30)  NOT NULL UNIQUE,
  description   TEXT,
  is_active     TINYINT(1)   DEFAULT 1,
  sort_order    INT          DEFAULT 0,
  created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Main projects table
CREATE TABLE IF NOT EXISTS projects (
  id                      INT AUTO_INCREMENT PRIMARY KEY,
  project_number          VARCHAR(30)  NOT NULL UNIQUE,
  project_name            VARCHAR(200) NOT NULL,
  customer_id             INT,
  site_location           VARCHAR(200),
  project_category_id     INT,
  scope_of_work           TEXT,
  project_manager_id      INT,
  planned_start_date      DATE,
  estimated_end_date      DATE,
  total_working_days      INT          DEFAULT 0,
  working_hours_per_day   DECIMAL(4,1) DEFAULT 8.0,
  holidays_non_working    INT          DEFAULT 0,
  project_description     TEXT,
  project_exclusions      TEXT,
  -- Status flow: estimation → quotation → active → completed / cancelled
  status                  ENUM('estimation','quotation','active','on_hold','completed','cancelled') DEFAULT 'estimation',
  -- Linked quotation & locked budget
  accepted_quotation_id   INT,
  approved_budget         DECIMAL(18,2) DEFAULT 0,
  quotation_value         DECIMAL(18,2) DEFAULT 0,
  -- Actual execution dates
  actual_start_date       DATE,
  actual_end_date         DATE,
  completion_percentage   DECIMAL(5,2)  DEFAULT 0,
  created_by              INT,
  created_at              DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at              DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id)          REFERENCES customers(id)  ON DELETE SET NULL,
  FOREIGN KEY (project_manager_id)   REFERENCES employees(id)  ON DELETE SET NULL,
  FOREIGN KEY (created_by)           REFERENCES users(id)      ON DELETE SET NULL,
  INDEX idx_proj_status   (status),
  INDEX idx_proj_customer (customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Project estimations header
CREATE TABLE IF NOT EXISTS project_estimations (
  id                        INT AUTO_INCREMENT PRIMARY KEY,
  project_id                INT          NOT NULL,
  estimation_number         VARCHAR(30)  NOT NULL UNIQUE,
  -- Calculation settings
  markup_type               ENUM('markup_on_cost','target_margin') DEFAULT 'markup_on_cost',
  markup_percentage         DECIMAL(6,2) DEFAULT 0,
  contingency_percentage    DECIMAL(6,2) DEFAULT 0,
  overhead_percentage       DECIMAL(6,2) DEFAULT 0,
  vat_percentage            DECIMAL(5,2) DEFAULT 5.00,
  apply_vat                 TINYINT(1)   DEFAULT 0,
  -- Category totals (auto-calculated)
  total_manpower_cost       DECIMAL(18,2) DEFAULT 0,
  total_transportation_cost DECIMAL(18,2) DEFAULT 0,
  total_food_cost           DECIMAL(18,2) DEFAULT 0,
  total_accommodation_cost  DECIMAL(18,2) DEFAULT 0,
  total_material_cost       DECIMAL(18,2) DEFAULT 0,
  total_equipment_cost      DECIMAL(18,2) DEFAULT 0,
  total_other_cost          DECIMAL(18,2) DEFAULT 0,
  direct_cost               DECIMAL(18,2) DEFAULT 0,
  contingency_amount        DECIMAL(18,2) DEFAULT 0,
  overhead_amount           DECIMAL(18,2) DEFAULT 0,
  total_estimated_cost      DECIMAL(18,2) DEFAULT 0,
  profit_amount             DECIMAL(18,2) DEFAULT 0,
  selling_price             DECIMAL(18,2) DEFAULT 0,
  vat_amount                DECIMAL(18,2) DEFAULT 0,
  final_quotation_amount    DECIMAL(18,2) DEFAULT 0,
  -- Workflow
  status                    ENUM('draft','review','approved','rejected') DEFAULT 'draft',
  reviewed_by               INT,
  approved_by               INT,
  review_notes              TEXT,
  version                   INT DEFAULT 1,
  created_by                INT,
  created_at                DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at                DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id)   REFERENCES projects(id)       ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)          ON DELETE SET NULL,
  FOREIGN KEY (approved_by)  REFERENCES users(id)          ON DELETE SET NULL,
  INDEX idx_est_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Estimation manpower line items
CREATE TABLE IF NOT EXISTS estimation_manpower_items (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  estimation_id   INT          NOT NULL,
  designation     VARCHAR(100) NOT NULL,
  employee_id     INT,
  quantity        INT          DEFAULT 1,
  working_days    INT          DEFAULT 0,
  hours_per_day   DECIMAL(4,1) DEFAULT 8.0,
  daily_rate      DECIMAL(14,2) DEFAULT 0,
  hourly_rate     DECIMAL(14,2) DEFAULT 0,
  total_cost      DECIMAL(14,2) DEFAULT 0,
  notes           TEXT,
  sort_order      INT          DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (estimation_id) REFERENCES project_estimations(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id)   REFERENCES employees(id)            ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Estimation general line items (transport, food, accommodation, materials, equipment, other)
CREATE TABLE IF NOT EXISTS estimation_line_items (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  estimation_id   INT          NOT NULL,
  category_code   VARCHAR(50)  NOT NULL,
  sub_category    VARCHAR(100),
  description     VARCHAR(300) NOT NULL,
  quantity        DECIMAL(10,2) DEFAULT 1,
  unit            VARCHAR(50),
  unit_rate       DECIMAL(14,2) DEFAULT 0,
  total_cost      DECIMAL(14,2) DEFAULT 0,
  notes           TEXT,
  sort_order      INT          DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (estimation_id) REFERENCES project_estimations(id) ON DELETE CASCADE,
  INDEX idx_eli_estimation (estimation_id),
  INDEX idx_eli_category   (category_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Project quotations
CREATE TABLE IF NOT EXISTS project_quotations (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  project_id            INT          NOT NULL,
  estimation_id         INT,
  quotation_number      VARCHAR(30)  NOT NULL UNIQUE,
  quotation_date        DATE         NOT NULL,
  validity_date         DATE,
  payment_terms         VARCHAR(300),
  customer_id           INT,
  -- Amounts
  subtotal              DECIMAL(18,2) DEFAULT 0,
  discount_amount       DECIMAL(18,2) DEFAULT 0,
  discount_percentage   DECIMAL(5,2)  DEFAULT 0,
  taxable_amount        DECIMAL(18,2) DEFAULT 0,
  vat_amount            DECIMAL(18,2) DEFAULT 0,
  total_amount          DECIMAL(18,2) DEFAULT 0,
  -- Content
  scope_of_work         TEXT,
  exclusions            TEXT,
  terms_conditions      TEXT,
  authorized_by         VARCHAR(100),
  notes                 TEXT,
  -- Workflow
  status                ENUM('draft','review','approved','submitted','accepted','rejected') DEFAULT 'draft',
  reviewed_by           INT,
  approved_by           INT,
  submitted_at          DATETIME,
  customer_response_at  DATETIME,
  rejection_reason      TEXT,
  revision_number       INT DEFAULT 1,
  created_by            INT,
  created_at            DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id)    REFERENCES projects(id)             ON DELETE CASCADE,
  FOREIGN KEY (estimation_id) REFERENCES project_estimations(id)  ON DELETE SET NULL,
  FOREIGN KEY (customer_id)   REFERENCES customers(id)            ON DELETE SET NULL,
  FOREIGN KEY (created_by)    REFERENCES users(id)                ON DELETE SET NULL,
  INDEX idx_quot_project (project_id),
  INDEX idx_quot_status  (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Quotation line items
CREATE TABLE IF NOT EXISTS project_quotation_items (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  quotation_id    INT          NOT NULL,
  category        VARCHAR(100) NOT NULL,
  description     TEXT         NOT NULL,
  quantity        DECIMAL(10,2) DEFAULT 1,
  unit            VARCHAR(50),
  unit_rate       DECIMAL(14,2) DEFAULT 0,
  amount          DECIMAL(14,2) DEFAULT 0,
  sort_order      INT          DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quotation_id) REFERENCES project_quotations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Central daily employee project allocations
CREATE TABLE IF NOT EXISTS employee_project_allocations (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  allocation_date       DATE          NOT NULL,
  employee_id           INT           NOT NULL,
  project_id            INT           NOT NULL,
  working_hours         DECIMAL(5,2)  DEFAULT 8.0,
  overtime_hours        DECIMAL(5,2)  DEFAULT 0,
  hourly_rate           DECIMAL(14,2) DEFAULT 0,
  calculated_cost       DECIMAL(14,2) DEFAULT 0,
  supervisor_remarks    TEXT,
  verification_status   ENUM('pending','verified','rejected') DEFAULT 'pending',
  verified_by           INT,
  verified_at           DATETIME,
  created_by            INT,
  created_at            DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT,
  FOREIGN KEY (project_id)  REFERENCES projects(id)  ON DELETE CASCADE,
  FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL,
  UNIQUE KEY uk_emp_project_date (allocation_date, employee_id, project_id),
  INDEX idx_alloc_date    (allocation_date),
  INDEX idx_alloc_emp     (employee_id),
  INDEX idx_alloc_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Project daily expenses
CREATE TABLE IF NOT EXISTS project_expenses (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  expense_date          DATE          NOT NULL,
  project_id            INT           NOT NULL,
  expense_category      VARCHAR(50)   NOT NULL,
  description           VARCHAR(300),
  quantity              DECIMAL(10,2) DEFAULT 1,
  unit_rate             DECIMAL(14,2) DEFAULT 0,
  total_amount          DECIMAL(14,2) DEFAULT 0,
  supplier_name         VARCHAR(200),
  invoice_number        VARCHAR(100),
  payment_method        ENUM('cash','bank_transfer','card','cheque','other') DEFAULT 'cash',
  payment_status        ENUM('unpaid','paid') DEFAULT 'unpaid',
  receipt_path          VARCHAR(500),
  submitted_by          INT,
  verified_by           INT,
  verification_status   ENUM('pending','verified','rejected') DEFAULT 'pending',
  notes                 TEXT,
  created_at            DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id)   REFERENCES projects(id)  ON DELETE CASCADE,
  FOREIGN KEY (submitted_by) REFERENCES users(id)     ON DELETE SET NULL,
  FOREIGN KEY (verified_by)  REFERENCES users(id)     ON DELETE SET NULL,
  INDEX idx_exp_project (project_id),
  INDEX idx_exp_date    (expense_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Daily work progress logs
CREATE TABLE IF NOT EXISTS project_progress_logs (
  id                      INT AUTO_INCREMENT PRIMARY KEY,
  log_date                DATE         NOT NULL,
  project_id              INT          NOT NULL,
  planned_activities      TEXT,
  completed_activities    TEXT,
  completion_percentage   DECIMAL(5,2) DEFAULT 0,
  manpower_deployed       INT          DEFAULT 0,
  delays                  TEXT,
  delay_reasons           TEXT,
  material_shortages      TEXT,
  site_issues             TEXT,
  safety_observations     TEXT,
  tomorrows_plan          TEXT,
  supervisor_comments     TEXT,
  verification_status     ENUM('pending','verified') DEFAULT 'pending',
  verified_by             INT,
  submitted_by            INT,
  created_at              DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at              DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id)   REFERENCES projects(id)  ON DELETE CASCADE,
  FOREIGN KEY (submitted_by) REFERENCES users(id)     ON DELETE SET NULL,
  FOREIGN KEY (verified_by)  REFERENCES users(id)     ON DELETE SET NULL,
  UNIQUE KEY uk_proj_log_date (project_id, log_date),
  INDEX idx_plog_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Project closures
CREATE TABLE IF NOT EXISTS project_closures (
  id                      INT AUTO_INCREMENT PRIMARY KEY,
  project_id              INT          NOT NULL UNIQUE,
  closure_date            DATE         NOT NULL,
  actual_start_date       DATE,
  actual_end_date         DATE,
  planned_duration_days   INT          DEFAULT 0,
  actual_duration_days    INT          DEFAULT 0,
  total_manpower_cost     DECIMAL(18,2) DEFAULT 0,
  total_expenses          DECIMAL(18,2) DEFAULT 0,
  total_project_cost      DECIMAL(18,2) DEFAULT 0,
  revenue                 DECIMAL(18,2) DEFAULT 0,
  actual_profit           DECIMAL(18,2) DEFAULT 0,
  profit_percentage       DECIMAL(6,2)  DEFAULT 0,
  original_estimated_cost DECIMAL(18,2) DEFAULT 0,
  approved_quotation_value DECIMAL(18,2) DEFAULT 0,
  cost_variance           DECIMAL(18,2) DEFAULT 0,
  lessons_learned         TEXT,
  additional_notes        TEXT,
  status                  ENUM('draft','approved') DEFAULT 'draft',
  prepared_by             INT,
  approved_by             INT,
  created_at              DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at              DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id)  REFERENCES projects(id)  ON DELETE CASCADE,
  FOREIGN KEY (prepared_by) REFERENCES users(id)     ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── Seed Data ─────────────────────────────────────────────────────────────────

-- Document sequences for auto-numbering
INSERT IGNORE INTO document_sequences (doc_type, prefix, current_number, padding_length, reset_yearly)
VALUES
  ('PROJ',  'PROJ',  0, 4, 0),
  ('PEST',  'EST',   0, 4, 0),
  ('PQUOT', 'PQ',    0, 4, 0);

-- Default project categories
INSERT IGNORE INTO project_categories (category_name, category_code, is_active, sort_order) VALUES
  ('Electrical Installation',   'ELEC',   1, 1),
  ('Mechanical Works',          'MECH',   1, 2),
  ('Civil Works',               'CIVIL',  1, 3),
  ('Instrumentation',           'INST',   1, 4),
  ('Oil & Gas Services',        'OILGAS', 1, 5),
  ('Maintenance Services',      'MAINT',  1, 6),
  ('Inspection Services',       'INSP',   1, 7),
  ('Commissioning',             'COMM',   1, 8),
  ('Fabrication',               'FAB',    1, 9),
  ('Other Services',            'OTHER',  1, 10);

-- Module permissions for project module
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order) VALUES
  ('PROJ', 'Project Management', NULL, 12);

INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_EST',   'Project Estimation',   id, 1  FROM modules WHERE module_code='PROJ';
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_QUOT',  'Quotation Management', id, 2  FROM modules WHERE module_code='PROJ';
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_EXEC',  'Project Execution',    id, 3  FROM modules WHERE module_code='PROJ';
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_ALLOC', 'Manpower Allocation',  id, 4  FROM modules WHERE module_code='PROJ';
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_EXP',   'Daily Expenses',       id, 5  FROM modules WHERE module_code='PROJ';
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_CTRL',  'Cost Control',         id, 6  FROM modules WHERE module_code='PROJ';
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_CLOSE', 'Project Closure',      id, 7  FROM modules WHERE module_code='PROJ';
INSERT IGNORE INTO modules (module_code, module_name, parent_module_id, sort_order)
  SELECT 'PROJ_RPT',   'Project Reports',      id, 8  FROM modules WHERE module_code='PROJ';
