-- ============================================================
-- Phase 15: Payroll Module Enhancements
-- ============================================================

-- 1. Add missing/extended columns to payroll_entries
ALTER TABLE payroll_entries
  ADD COLUMN IF NOT EXISTS ot_hours           DECIMAL(8,2)  DEFAULT 0    AFTER overtime_amount,
  ADD COLUMN IF NOT EXISTS present_days       DECIMAL(6,2)  DEFAULT 0    AFTER ot_hours,
  ADD COLUMN IF NOT EXISTS absent_days        DECIMAL(6,2)  DEFAULT 0    AFTER present_days,
  ADD COLUMN IF NOT EXISTS paid_leave_days    DECIMAL(6,2)  DEFAULT 0    AFTER absent_days,
  ADD COLUMN IF NOT EXISTS unpaid_days        DECIMAL(6,2)  DEFAULT 0    AFTER paid_leave_days,
  ADD COLUMN IF NOT EXISTS additional_earnings DECIMAL(14,2) DEFAULT 0   AFTER unpaid_days,
  ADD COLUMN IF NOT EXISTS attendance_pct     DECIMAL(5,2)  DEFAULT 0    AFTER additional_earnings,
  ADD COLUMN IF NOT EXISTS proration_method   VARCHAR(20)   DEFAULT '30day' AFTER attendance_pct;

-- 2. Add is_paid flag to attendance_codes (safe re-run with IF NOT EXISTS)
ALTER TABLE attendance_codes
  ADD COLUMN IF NOT EXISTS is_paid TINYINT(1) DEFAULT 1 AFTER is_holiday;

-- Set default: most codes are paid; RP (Requested Permission) is unpaid by default
UPDATE attendance_codes SET is_paid = 1 WHERE code IN ('PR','WO','WH','SD','CO','PL','AL','OD','SL','NH','A','B','C');
UPDATE attendance_codes SET is_paid = 0 WHERE code = 'RP';

-- 3. Payroll global configuration table
CREATE TABLE IF NOT EXISTS payroll_config (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  config_key   VARCHAR(50)  NOT NULL UNIQUE,
  config_value VARCHAR(500) NOT NULL DEFAULT '',
  description  VARCHAR(300),
  updated_by   INT,
  updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO payroll_config (config_key, config_value, description) VALUES
  ('proration_method',   '30day',    'Salary proration method: 30day | calendar | working_days'),
  ('proration_basis',    '30',       'Days denominator for 30-day method'),
  ('working_days_month', '26',       'Standard working days/month for working_days method'),
  ('working_hours_day',  '9',        'Standard working hours per day'),
  ('ot_rate_normal',     '1.50',     'Normal OT multiplier (1.5 = 150%)'),
  ('ot_rate_weekend',    '2.00',     'Weekend OT multiplier'),
  ('ot_rate_holiday',    '2.50',     'Public holiday OT multiplier'),
  ('ot_basis',           'basic',    'OT calculation basis: basic | gross'),
  ('weekend_days',       '0,6',      'Weekend day numbers (JS: 0=Sun, 6=Sat)'),
  ('company_name',       'RSP EXIM', 'Company name on payslips'),
  ('company_address',    '',         'Company address for payslips'),
  ('company_trn',        '',         'TRN / Tax registration number');

-- 4. Per-entry additional earnings (bonuses, incentives, reimbursements)
CREATE TABLE IF NOT EXISTS payroll_additional_earnings (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  period_id     INT NOT NULL,
  employee_id   INT NOT NULL,
  description   VARCHAR(200) NOT NULL,
  amount        DECIMAL(14,2) NOT NULL DEFAULT 0,
  earning_type  ENUM('performance','production','attendance','special','travel','reimbursement','other') DEFAULT 'other',
  remarks       TEXT,
  status        ENUM('pending','approved') DEFAULT 'approved',
  created_by    INT,
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (period_id)   REFERENCES payroll_periods(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id)       ON DELETE CASCADE,
  FOREIGN KEY (created_by)  REFERENCES users(id)           ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. Per-entry additional deductions (loans, advances, insurance, other)
CREATE TABLE IF NOT EXISTS payroll_deductions_detail (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  period_id       INT NOT NULL,
  employee_id     INT NOT NULL,
  description     VARCHAR(200) NOT NULL,
  amount          DECIMAL(14,2) NOT NULL DEFAULT 0,
  deduction_type  ENUM('advance','loan','unpaid_leave','insurance','other') DEFAULT 'other',
  remarks         TEXT,
  status          ENUM('pending','approved') DEFAULT 'approved',
  created_by      INT,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (period_id)   REFERENCES payroll_periods(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id)       ON DELETE CASCADE,
  FOREIGN KEY (created_by)  REFERENCES users(id)           ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
