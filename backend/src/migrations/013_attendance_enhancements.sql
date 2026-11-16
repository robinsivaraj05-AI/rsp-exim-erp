-- Phase HR-EXT2: Attendance code table + migrate status column + overtime records

-- 1. Configurable attendance codes
CREATE TABLE IF NOT EXISTS attendance_codes (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(10)  NOT NULL,
  description VARCHAR(100) NOT NULL,
  color_bg    VARCHAR(20)  NOT NULL DEFAULT '#f1f5f9',
  color_text  VARCHAR(20)  NOT NULL DEFAULT '#1e293b',
  is_work_day TINYINT(1)   DEFAULT 1 COMMENT '1 = counts as a present/work day',
  is_leave    TINYINT(1)   DEFAULT 0,
  is_holiday  TINYINT(1)   DEFAULT 0,
  is_active   TINYINT(1)   DEFAULT 1,
  sort_order  INT          DEFAULT 0,
  UNIQUE KEY uq_att_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed default codes (INSERT IGNORE so safe to re-run)
INSERT IGNORE INTO attendance_codes
  (code, description, color_bg, color_text, is_work_day, is_leave, is_holiday, sort_order)
VALUES
  ('PR', 'Present',               '#bbf7d0', '#14532d', 1, 0, 0,  1),
  ('WO', 'Weekly Off',            '#fef08a', '#713f12', 0, 0, 0,  2),
  ('WH', 'Work Holiday',          '#bae6fd', '#0c4a6e', 1, 0, 1,  3),
  ('SD', 'Special Duty',          '#fed7aa', '#7c2d12', 1, 0, 0,  4),
  ('CO', 'Compensate Off',        '#fecaca', '#7f1d1d', 0, 0, 0,  5),
  ('PL', 'Planned Leave',         '#e9d5ff', '#4c1d95', 0, 1, 0,  6),
  ('AL', 'Annual Leave',          '#fce7f3', '#831843', 0, 1, 0,  7),
  ('OD', 'On Duty',               '#99f6e4', '#134e4a', 1, 0, 0,  8),
  ('RP', 'Requested Permission',  '#fef3c7', '#78350f', 0, 0, 0,  9),
  ('SL', 'Sick Leave',            '#bfdbfe', '#1e3a8a', 0, 1, 0, 10),
  ('NH', 'National Holiday',      '#ede9fe', '#3b0764', 0, 0, 1, 11),
  ('A',  'First Shift',           '#86efac', '#14532d', 1, 0, 0, 12),
  ('B',  'Second Shift',          '#fdba74', '#7c2d12', 1, 0, 0, 13),
  ('C',  'Night Shift',           '#93c5fd', '#1e3a8a', 1, 0, 0, 14);

-- 2. Widen attendance.status from ENUM to VARCHAR so new codes fit
ALTER TABLE attendance MODIFY COLUMN status VARCHAR(10) NOT NULL DEFAULT 'PR';

-- 3. Migrate old ENUM values → new codes
UPDATE attendance SET status = 'PR' WHERE status = 'present';
UPDATE attendance SET status = 'AL' WHERE status = 'absent';
UPDATE attendance SET status = 'PR' WHERE status = 'late';
UPDATE attendance SET status = 'SD' WHERE status = 'half_day';
UPDATE attendance SET status = 'NH' WHERE status = 'holiday';
UPDATE attendance SET status = 'WO' WHERE status = 'weekend';
-- Catch-all safety (any value not in new set → PR)
UPDATE attendance SET status = 'PR'
  WHERE status NOT IN ('PR','WO','WH','SD','CO','PL','AL','OD','RP','SL','NH','A','B','C');

-- 4. Overtime records (approval workflow separate from attendance.overtime_hrs)
CREATE TABLE IF NOT EXISTS overtime_records (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  employee_id  INT    NOT NULL,
  record_date  DATE   NOT NULL,
  normal_hours DECIMAL(5,2) DEFAULT 9.00,
  actual_hours DECIMAL(5,2) DEFAULT 0.00,
  ot_hours     DECIMAL(5,2) DEFAULT 0.00,
  ot_rate      DECIMAL(5,2) DEFAULT 1.50,
  ot_amount    DECIMAL(10,2) DEFAULT 0.00,
  status       ENUM('pending','approved','rejected') DEFAULT 'pending',
  notes        TEXT,
  created_by   INT NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ot_emp_date (employee_id, record_date),
  CONSTRAINT fk_ot_emp FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
