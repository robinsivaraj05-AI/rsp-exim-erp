-- ============================================================
-- Phase 16: Final Settlement / Exit Management
-- ============================================================

CREATE TABLE IF NOT EXISTS final_settlements (
  id                        INT AUTO_INCREMENT PRIMARY KEY,
  settlement_number         VARCHAR(30) NOT NULL UNIQUE,
  employee_id               INT NOT NULL,

  -- Exit details
  last_working_day          DATE NOT NULL,
  exit_reason               ENUM('resignation','termination','end_of_contract','retirement','mutual_agreement','other') DEFAULT 'resignation',
  exit_remarks              TEXT,

  -- Employee snapshot at settlement
  joining_date              DATE,
  basic_salary              DECIMAL(14,2) DEFAULT 0,
  housing_allowance         DECIMAL(14,2) DEFAULT 0,
  transport_allowance       DECIMAL(14,2) DEFAULT 0,
  other_allowance           DECIMAL(14,2) DEFAULT 0,
  monthly_gross             DECIMAL(14,2) DEFAULT 0,
  daily_rate                DECIMAL(14,2) DEFAULT 0,

  -- Service duration
  service_years             INT           DEFAULT 0,
  service_months            INT           DEFAULT 0,
  service_days_rem          INT           DEFAULT 0,
  total_service_days        INT           DEFAULT 0,

  -- Gratuity (UAE Labour Law)
  gratuity_eligible_days    DECIMAL(10,2) DEFAULT 0,
  gratuity_rate_pct         DECIMAL(5,2)  DEFAULT 100,
  gratuity_amount           DECIMAL(14,2) DEFAULT 0,

  -- Leave settlement
  pending_leave_days        DECIMAL(6,2)  DEFAULT 0,
  leave_encashment          DECIMAL(14,2) DEFAULT 0,

  -- Notice period
  notice_period_days        INT           DEFAULT 0,
  notice_period_pay         DECIMAL(14,2) DEFAULT 0,

  -- Last month unpaid salary (partial month)
  unpaid_salary_days        DECIMAL(6,2)  DEFAULT 0,
  unpaid_salary_amount      DECIMAL(14,2) DEFAULT 0,

  -- Manual additional earnings
  other_earnings            DECIMAL(14,2) DEFAULT 0,
  other_earnings_remarks    TEXT,

  -- Total company spend (from paid payroll)
  total_salary_paid         DECIMAL(14,2) DEFAULT 0,
  total_payroll_months      INT           DEFAULT 0,

  -- Deductions
  advance_deduction         DECIMAL(14,2) DEFAULT 0,
  loan_deduction            DECIMAL(14,2) DEFAULT 0,
  other_deduction           DECIMAL(14,2) DEFAULT 0,
  deduction_remarks         TEXT,
  total_deductions          DECIMAL(14,2) DEFAULT 0,

  -- Final totals
  total_earnings            DECIMAL(14,2) DEFAULT 0,
  net_settlement            DECIMAL(14,2) DEFAULT 0,

  -- Status
  status                    ENUM('draft','approved','paid') DEFAULT 'draft',
  created_by                INT,
  approved_by               INT,
  paid_at                   DATETIME,
  created_at                DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at                DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_fs_employee (employee_id),
  INDEX idx_fs_status   (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Line items for extra earnings / deductions in a settlement
CREATE TABLE IF NOT EXISTS final_settlement_items (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  settlement_id   INT NOT NULL,
  item_type       ENUM('earning','deduction') NOT NULL,
  description     VARCHAR(200) NOT NULL,
  amount          DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (settlement_id) REFERENCES final_settlements(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
