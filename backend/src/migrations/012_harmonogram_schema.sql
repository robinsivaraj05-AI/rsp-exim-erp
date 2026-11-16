-- Phase HR-EXT: Staff Harmonogram (Position Planning)
-- Tracks defined positions (filled / vacant / frozen) separate from employees table

CREATE TABLE IF NOT EXISTS staff_positions (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  department_id   INT NULL,
  position_title  VARCHAR(100) NOT NULL,
  position_grade  ENUM('executive','senior','mid','junior','operator','trainee') NOT NULL DEFAULT 'mid',
  employee_id     INT NULL,
  budgeted_ctc    DECIMAL(10,2) DEFAULT 0 COMMENT 'Monthly budget CTC (AED)',
  status          ENUM('filled','vacant','frozen') NOT NULL DEFAULT 'vacant',
  sort_order      INT DEFAULT 0,
  notes           TEXT NULL,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sp_dept FOREIGN KEY (department_id) REFERENCES departments(id)  ON DELETE SET NULL,
  CONSTRAINT fk_sp_emp  FOREIGN KEY (employee_id)   REFERENCES employees(id)    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
