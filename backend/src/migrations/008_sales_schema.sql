-- ============================================================
-- Phase 5: Sales, CRM & Customer Management Schema
-- ============================================================

CREATE TABLE IF NOT EXISTS customers (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  customer_code   VARCHAR(20) NOT NULL UNIQUE,
  company_name    VARCHAR(200) NOT NULL,
  contact_person  VARCHAR(100),
  email           VARCHAR(150),
  phone           VARCHAR(30),
  mobile          VARCHAR(30),
  website         VARCHAR(200),
  address_line1   VARCHAR(200),
  address_line2   VARCHAR(200),
  city            VARCHAR(100),
  state_province  VARCHAR(100),
  postal_code     VARCHAR(20),
  country_code    CHAR(3),
  tax_id          VARCHAR(50),
  currency_code   CHAR(3) DEFAULT 'AED',
  payment_terms   INT DEFAULT 30,
  credit_limit    DECIMAL(18,2) DEFAULT 0,
  customer_type   ENUM('retail','wholesale','distributor','government','other') DEFAULT 'retail',
  rating          TINYINT DEFAULT 3,
  bank_name       VARCHAR(150),
  bank_account    VARCHAR(50),
  iban            VARCHAR(34),
  is_active       TINYINT(1) DEFAULT 1,
  notes           TEXT,
  created_by      INT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- CRM Leads
CREATE TABLE IF NOT EXISTS crm_leads (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  lead_number     VARCHAR(30) NOT NULL UNIQUE,
  company_name    VARCHAR(200),
  contact_name    VARCHAR(100) NOT NULL,
  email           VARCHAR(150),
  phone           VARCHAR(30),
  country_code    CHAR(3),
  source          ENUM('website','referral','cold_call','exhibition','social','other') DEFAULT 'other',
  industry        VARCHAR(100),
  estimated_value DECIMAL(18,2),
  currency_code   CHAR(3) DEFAULT 'AED',
  status          ENUM('new','contacted','qualified','proposal','negotiation','won','lost','unqualified') DEFAULT 'new',
  assigned_to     INT,
  expected_close  DATE,
  probability     TINYINT DEFAULT 50 COMMENT 'percent',
  lost_reason     VARCHAR(300),
  converted_to_customer_id INT,
  notes           TEXT,
  created_by      INT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (converted_to_customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- CRM Activities (calls, emails, meetings)
CREATE TABLE IF NOT EXISTS crm_activities (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  lead_id         INT,
  customer_id     INT,
  activity_type   ENUM('call','email','meeting','demo','follow_up','note') NOT NULL,
  subject         VARCHAR(200),
  description     TEXT,
  activity_date   DATETIME NOT NULL,
  duration_min    INT,
  outcome         VARCHAR(300),
  next_action     VARCHAR(300),
  created_by      INT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (lead_id) REFERENCES crm_leads(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sales Quotations
CREATE TABLE IF NOT EXISTS sales_quotations (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  quotation_number  VARCHAR(30) NOT NULL UNIQUE,
  quotation_date    DATE NOT NULL,
  valid_until       DATE,
  customer_id       INT NOT NULL,
  currency_code     CHAR(3) DEFAULT 'AED',
  exchange_rate     DECIMAL(14,6) DEFAULT 1.000000,
  subtotal          DECIMAL(18,2) DEFAULT 0,
  discount_amount   DECIMAL(18,2) DEFAULT 0,
  tax_amount        DECIMAL(18,2) DEFAULT 0,
  shipping_cost     DECIMAL(18,2) DEFAULT 0,
  total_amount      DECIMAL(18,2) DEFAULT 0,
  payment_terms     INT DEFAULT 30,
  delivery_terms    VARCHAR(100) COMMENT 'Incoterms: FOB, CIF, EXW, etc.',
  status            ENUM('draft','sent','accepted','rejected','expired','converted') DEFAULT 'draft',
  notes             TEXT,
  terms_conditions  TEXT,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sales_quotation_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  quotation_id    INT NOT NULL,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  product_id      INT,
  description     VARCHAR(300) NOT NULL,
  quantity        DECIMAL(18,4) NOT NULL,
  unit_id         INT,
  unit_price      DECIMAL(18,4) NOT NULL DEFAULT 0,
  discount_pct    DECIMAL(6,2) DEFAULT 0,
  tax_rate_id     INT,
  tax_amount      DECIMAL(18,2) DEFAULT 0,
  line_subtotal   DECIMAL(18,2) GENERATED ALWAYS AS (quantity * unit_price * (1 - discount_pct/100)) STORED,
  notes           TEXT,
  FOREIGN KEY (quotation_id) REFERENCES sales_quotations(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sales Orders
CREATE TABLE IF NOT EXISTS sales_orders (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  order_number      VARCHAR(30) NOT NULL UNIQUE,
  order_date        DATE NOT NULL,
  delivery_date     DATE,
  customer_id       INT NOT NULL,
  quotation_id      INT,
  ship_to_address   TEXT,
  currency_code     CHAR(3) DEFAULT 'AED',
  exchange_rate     DECIMAL(14,6) DEFAULT 1.000000,
  subtotal          DECIMAL(18,2) DEFAULT 0,
  discount_amount   DECIMAL(18,2) DEFAULT 0,
  tax_amount        DECIMAL(18,2) DEFAULT 0,
  shipping_cost     DECIMAL(18,2) DEFAULT 0,
  total_amount      DECIMAL(18,2) DEFAULT 0,
  amount_invoiced   DECIMAL(18,2) DEFAULT 0,
  amount_paid       DECIMAL(18,2) DEFAULT 0,
  payment_terms     INT DEFAULT 30,
  delivery_terms    VARCHAR(100),
  warehouse_id      INT,
  status            ENUM('draft','confirmed','processing','shipped','delivered','cancelled','closed') DEFAULT 'draft',
  notes             TEXT,
  terms_conditions  TEXT,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (quotation_id) REFERENCES sales_quotations(id) ON DELETE SET NULL,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sales_order_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  order_id        INT NOT NULL,
  quotation_line_id INT,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  product_id      INT,
  description     VARCHAR(300) NOT NULL,
  quantity        DECIMAL(18,4) NOT NULL,
  quantity_shipped DECIMAL(18,4) DEFAULT 0,
  unit_id         INT,
  unit_price      DECIMAL(18,4) NOT NULL DEFAULT 0,
  discount_pct    DECIMAL(6,2) DEFAULT 0,
  tax_rate_id     INT,
  tax_amount      DECIMAL(18,2) DEFAULT 0,
  line_subtotal   DECIMAL(18,2) GENERATED ALWAYS AS (quantity * unit_price * (1 - discount_pct/100)) STORED,
  notes           TEXT,
  FOREIGN KEY (order_id) REFERENCES sales_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sales Invoices (AR Invoice)
CREATE TABLE IF NOT EXISTS sales_invoices (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  invoice_number    VARCHAR(30) NOT NULL UNIQUE,
  invoice_date      DATE NOT NULL,
  due_date          DATE NOT NULL,
  customer_id       INT NOT NULL,
  order_id          INT,
  currency_code     CHAR(3) DEFAULT 'AED',
  exchange_rate     DECIMAL(14,6) DEFAULT 1.000000,
  subtotal          DECIMAL(18,2) DEFAULT 0,
  discount_amount   DECIMAL(18,2) DEFAULT 0,
  tax_amount        DECIMAL(18,2) DEFAULT 0,
  total_amount      DECIMAL(18,2) DEFAULT 0,
  amount_paid       DECIMAL(18,2) DEFAULT 0,
  balance_due       DECIMAL(18,2) GENERATED ALWAYS AS (total_amount - amount_paid) STORED,
  status            ENUM('draft','posted','partial','paid','overdue','cancelled') DEFAULT 'draft',
  journal_entry_id  INT,
  notes             TEXT,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (order_id) REFERENCES sales_orders(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sales_invoice_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id      INT NOT NULL,
  order_line_id   INT,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  product_id      INT,
  description     VARCHAR(300) NOT NULL,
  quantity        DECIMAL(18,4) NOT NULL,
  unit_id         INT,
  unit_price      DECIMAL(18,4) NOT NULL DEFAULT 0,
  discount_pct    DECIMAL(6,2) DEFAULT 0,
  tax_rate_id     INT,
  tax_amount      DECIMAL(18,2) DEFAULT 0,
  line_subtotal   DECIMAL(18,2) GENERATED ALWAYS AS (quantity * unit_price * (1 - discount_pct/100)) STORED,
  account_id      INT,
  FOREIGN KEY (invoice_id) REFERENCES sales_invoices(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE SET NULL,
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Customer Payments (AR receipts)
CREATE TABLE IF NOT EXISTS customer_payments (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  payment_number  VARCHAR(30) NOT NULL UNIQUE,
  payment_date    DATE NOT NULL,
  customer_id     INT NOT NULL,
  bank_account_id INT,
  currency_code   CHAR(3) DEFAULT 'AED',
  amount          DECIMAL(18,2) NOT NULL,
  payment_method  ENUM('bank_transfer','cheque','cash','card','online') DEFAULT 'bank_transfer',
  reference_no    VARCHAR(100),
  cheque_no       VARCHAR(50),
  status          ENUM('draft','posted','cleared','returned','cancelled') DEFAULT 'posted',
  journal_entry_id INT,
  notes           TEXT,
  created_by      INT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS customer_payment_allocations (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  payment_id      INT NOT NULL,
  invoice_id      INT NOT NULL,
  allocated_amount DECIMAL(18,2) NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_alloc (payment_id, invoice_id),
  FOREIGN KEY (payment_id) REFERENCES customer_payments(id) ON DELETE CASCADE,
  FOREIGN KEY (invoice_id) REFERENCES sales_invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
