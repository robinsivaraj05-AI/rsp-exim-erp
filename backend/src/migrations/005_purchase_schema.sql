-- ============================================================
-- Phase 3: Purchase & Supplier Management Schema
-- RSP EXIM ERP
-- ============================================================

-- Suppliers master
CREATE TABLE IF NOT EXISTS suppliers (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  supplier_code   VARCHAR(20) NOT NULL UNIQUE,
  company_name    VARCHAR(200) NOT NULL,
  contact_person  VARCHAR(100),
  email           VARCHAR(150),
  phone           VARCHAR(30),
  mobile          VARCHAR(30),
  website         VARCHAR(200),
  -- Address
  address_line1   VARCHAR(200),
  address_line2   VARCHAR(200),
  city            VARCHAR(100),
  state_province  VARCHAR(100),
  postal_code     VARCHAR(20),
  country_code    CHAR(3),
  -- Business
  tax_id          VARCHAR(50),
  currency_code   CHAR(3) NOT NULL DEFAULT 'AED',
  payment_terms   INT NOT NULL DEFAULT 30 COMMENT 'days',
  credit_limit    DECIMAL(18,2) DEFAULT 0,
  -- Banking
  bank_name       VARCHAR(150),
  bank_account    VARCHAR(50),
  iban            VARCHAR(34),
  swift_code      VARCHAR(11),
  -- Supplier classification
  supplier_type   ENUM('local','international','manufacturer','trader','service') DEFAULT 'trader',
  rating          TINYINT DEFAULT 3 COMMENT '1-5',
  -- Meta
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  notes           TEXT,
  created_by      INT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier contacts (multiple contacts per supplier)
CREATE TABLE IF NOT EXISTS supplier_contacts (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  supplier_id   INT NOT NULL,
  full_name     VARCHAR(100) NOT NULL,
  designation   VARCHAR(100),
  email         VARCHAR(150),
  phone         VARCHAR(30),
  mobile        VARCHAR(30),
  is_primary    TINYINT(1) DEFAULT 0,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier documents / attachments metadata
CREATE TABLE IF NOT EXISTS supplier_documents (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  supplier_id     INT NOT NULL,
  document_type   VARCHAR(60) NOT NULL COMMENT 'trade_license, vat_cert, bank_letter, other',
  document_name   VARCHAR(200) NOT NULL,
  file_path       VARCHAR(500),
  expiry_date     DATE,
  notes           TEXT,
  uploaded_by     INT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Purchase Requests (internal requests before PO)
CREATE TABLE IF NOT EXISTS purchase_requests (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  request_number    VARCHAR(30) NOT NULL UNIQUE,
  request_date      DATE NOT NULL,
  required_date     DATE,
  department_id     INT,
  requested_by      INT NOT NULL,
  purpose           TEXT,
  priority          ENUM('low','normal','high','urgent') DEFAULT 'normal',
  status            ENUM('draft','submitted','approved','rejected','converted','cancelled') DEFAULT 'draft',
  total_amount      DECIMAL(18,2) DEFAULT 0,
  currency_code     CHAR(3) NOT NULL DEFAULT 'AED',
  approved_by       INT,
  approved_at       DATETIME,
  rejection_reason  TEXT,
  notes             TEXT,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  FOREIGN KEY (requested_by) REFERENCES users(id),
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Purchase Request Lines
CREATE TABLE IF NOT EXISTS purchase_request_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  request_id      INT NOT NULL,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  item_description VARCHAR(300) NOT NULL,
  item_code       VARCHAR(50),
  quantity        DECIMAL(18,4) NOT NULL,
  unit_id         INT,
  estimated_price DECIMAL(18,4) DEFAULT 0,
  line_total      DECIMAL(18,2) GENERATED ALWAYS AS (quantity * estimated_price) STORED,
  notes           TEXT,
  FOREIGN KEY (request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Request for Quotations (RFQ)
CREATE TABLE IF NOT EXISTS rfqs (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  rfq_number      VARCHAR(30) NOT NULL UNIQUE,
  rfq_date        DATE NOT NULL,
  valid_until     DATE,
  request_id      INT COMMENT 'linked PR if any',
  currency_code   CHAR(3) NOT NULL DEFAULT 'AED',
  status          ENUM('draft','sent','closed','cancelled') DEFAULT 'draft',
  notes           TEXT,
  created_by      INT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (request_id) REFERENCES purchase_requests(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- RFQ Lines
CREATE TABLE IF NOT EXISTS rfq_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  rfq_id          INT NOT NULL,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  item_description VARCHAR(300) NOT NULL,
  item_code       VARCHAR(50),
  quantity        DECIMAL(18,4) NOT NULL,
  unit_id         INT,
  notes           TEXT,
  FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- RFQ Supplier invitations
CREATE TABLE IF NOT EXISTS rfq_suppliers (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  rfq_id        INT NOT NULL,
  supplier_id   INT NOT NULL,
  sent_at       DATETIME,
  responded_at  DATETIME,
  status        ENUM('pending','responded','no_response') DEFAULT 'pending',
  UNIQUE KEY uk_rfq_supplier (rfq_id, supplier_id),
  FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier Quotations
CREATE TABLE IF NOT EXISTS supplier_quotations (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  quotation_number  VARCHAR(30) NOT NULL UNIQUE,
  quotation_date    DATE NOT NULL,
  valid_until       DATE,
  supplier_id       INT NOT NULL,
  rfq_id            INT,
  currency_code     CHAR(3) NOT NULL DEFAULT 'AED',
  exchange_rate     DECIMAL(14,6) DEFAULT 1.000000,
  subtotal          DECIMAL(18,2) DEFAULT 0,
  discount_amount   DECIMAL(18,2) DEFAULT 0,
  tax_amount        DECIMAL(18,2) DEFAULT 0,
  total_amount      DECIMAL(18,2) DEFAULT 0,
  payment_terms     INT DEFAULT 30 COMMENT 'days',
  delivery_days     INT,
  status            ENUM('draft','submitted','awarded','rejected','expired') DEFAULT 'draft',
  notes             TEXT,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier Quotation Lines
CREATE TABLE IF NOT EXISTS supplier_quotation_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  quotation_id    INT NOT NULL,
  rfq_line_id     INT,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  item_description VARCHAR(300) NOT NULL,
  item_code       VARCHAR(50),
  quantity        DECIMAL(18,4) NOT NULL,
  unit_id         INT,
  unit_price      DECIMAL(18,4) NOT NULL DEFAULT 0,
  discount_pct    DECIMAL(6,2) DEFAULT 0,
  tax_rate_id     INT,
  line_subtotal   DECIMAL(18,2) GENERATED ALWAYS AS (quantity * unit_price * (1 - discount_pct/100)) STORED,
  notes           TEXT,
  FOREIGN KEY (quotation_id) REFERENCES supplier_quotations(id) ON DELETE CASCADE,
  FOREIGN KEY (rfq_line_id) REFERENCES rfq_lines(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Purchase Orders
CREATE TABLE IF NOT EXISTS purchase_orders (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  po_number         VARCHAR(30) NOT NULL UNIQUE,
  po_date           DATE NOT NULL,
  delivery_date     DATE,
  supplier_id       INT NOT NULL,
  quotation_id      INT,
  request_id        INT,
  ship_to_address   TEXT,
  currency_code     CHAR(3) NOT NULL DEFAULT 'AED',
  exchange_rate     DECIMAL(14,6) DEFAULT 1.000000,
  subtotal          DECIMAL(18,2) NOT NULL DEFAULT 0,
  discount_amount   DECIMAL(18,2) DEFAULT 0,
  tax_amount        DECIMAL(18,2) DEFAULT 0,
  shipping_cost     DECIMAL(18,2) DEFAULT 0,
  other_charges     DECIMAL(18,2) DEFAULT 0,
  total_amount      DECIMAL(18,2) NOT NULL DEFAULT 0,
  amount_received   DECIMAL(18,2) DEFAULT 0 COMMENT 'GRN received value',
  amount_billed     DECIMAL(18,2) DEFAULT 0 COMMENT 'invoice matched value',
  amount_paid       DECIMAL(18,2) DEFAULT 0,
  payment_terms     INT DEFAULT 30,
  status            ENUM('draft','submitted','approved','sent','partial','received','invoiced','closed','cancelled') DEFAULT 'draft',
  approval_status   ENUM('pending','approved','rejected') DEFAULT 'pending',
  approved_by       INT,
  approved_at       DATETIME,
  notes             TEXT,
  terms_conditions  TEXT,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY (quotation_id) REFERENCES supplier_quotations(id) ON DELETE SET NULL,
  FOREIGN KEY (request_id) REFERENCES purchase_requests(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Purchase Order Lines
CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  po_id           INT NOT NULL,
  quotation_line_id INT,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  item_description VARCHAR(300) NOT NULL,
  item_code       VARCHAR(50),
  quantity        DECIMAL(18,4) NOT NULL,
  quantity_received DECIMAL(18,4) DEFAULT 0,
  quantity_billed DECIMAL(18,4) DEFAULT 0,
  unit_id         INT,
  unit_price      DECIMAL(18,4) NOT NULL DEFAULT 0,
  discount_pct    DECIMAL(6,2) DEFAULT 0,
  tax_rate_id     INT,
  tax_amount      DECIMAL(18,2) DEFAULT 0,
  line_subtotal   DECIMAL(18,2) GENERATED ALWAYS AS (quantity * unit_price * (1 - discount_pct/100)) STORED,
  account_id      INT COMMENT 'expense / asset account',
  cost_center_id  INT,
  notes           TEXT,
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (quotation_line_id) REFERENCES supplier_quotation_lines(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE SET NULL,
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (cost_center_id) REFERENCES cost_centers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Goods Receipt Notes (GRN)
CREATE TABLE IF NOT EXISTS goods_receipts (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  grn_number      VARCHAR(30) NOT NULL UNIQUE,
  grn_date        DATE NOT NULL,
  po_id           INT NOT NULL,
  supplier_id     INT NOT NULL,
  received_by     INT NOT NULL,
  warehouse_id    INT COMMENT 'future link to warehouses table',
  delivery_note   VARCHAR(100),
  invoice_ref     VARCHAR(100),
  total_received  DECIMAL(18,2) DEFAULT 0,
  status          ENUM('draft','confirmed','returned') DEFAULT 'draft',
  notes           TEXT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY (received_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- GRN Lines
CREATE TABLE IF NOT EXISTS goods_receipt_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  grn_id          INT NOT NULL,
  po_line_id      INT NOT NULL,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  item_description VARCHAR(300) NOT NULL,
  item_code       VARCHAR(50),
  quantity_ordered DECIMAL(18,4) NOT NULL,
  quantity_received DECIMAL(18,4) NOT NULL,
  quantity_rejected DECIMAL(18,4) DEFAULT 0,
  unit_id         INT,
  unit_price      DECIMAL(18,4) DEFAULT 0,
  line_total      DECIMAL(18,2) GENERATED ALWAYS AS (quantity_received * unit_price) STORED,
  batch_number    VARCHAR(50),
  expiry_date     DATE,
  condition_notes TEXT,
  FOREIGN KEY (grn_id) REFERENCES goods_receipts(id) ON DELETE CASCADE,
  FOREIGN KEY (po_line_id) REFERENCES purchase_order_lines(id),
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier Invoices (AP Invoice / Bill)
CREATE TABLE IF NOT EXISTS supplier_invoices (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  invoice_number    VARCHAR(30) NOT NULL UNIQUE COMMENT 'internal AP ref',
  supplier_inv_no   VARCHAR(100) NOT NULL COMMENT 'supplier original invoice number',
  invoice_date      DATE NOT NULL,
  due_date          DATE NOT NULL,
  supplier_id       INT NOT NULL,
  po_id             INT,
  grn_id            INT,
  currency_code     CHAR(3) NOT NULL DEFAULT 'AED',
  exchange_rate     DECIMAL(14,6) DEFAULT 1.000000,
  subtotal          DECIMAL(18,2) NOT NULL DEFAULT 0,
  discount_amount   DECIMAL(18,2) DEFAULT 0,
  tax_amount        DECIMAL(18,2) DEFAULT 0,
  total_amount      DECIMAL(18,2) NOT NULL DEFAULT 0,
  amount_paid       DECIMAL(18,2) DEFAULT 0,
  balance_due       DECIMAL(18,2) GENERATED ALWAYS AS (total_amount - amount_paid) STORED,
  status            ENUM('draft','posted','partial','paid','overdue','disputed','cancelled') DEFAULT 'draft',
  journal_entry_id  INT,
  notes             TEXT,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE SET NULL,
  FOREIGN KEY (grn_id) REFERENCES goods_receipts(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier Invoice Lines
CREATE TABLE IF NOT EXISTS supplier_invoice_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id      INT NOT NULL,
  po_line_id      INT,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  item_description VARCHAR(300) NOT NULL,
  item_code       VARCHAR(50),
  quantity        DECIMAL(18,4) NOT NULL,
  unit_id         INT,
  unit_price      DECIMAL(18,4) NOT NULL DEFAULT 0,
  discount_pct    DECIMAL(6,2) DEFAULT 0,
  tax_rate_id     INT,
  tax_amount      DECIMAL(18,2) DEFAULT 0,
  line_subtotal   DECIMAL(18,2) GENERATED ALWAYS AS (quantity * unit_price * (1 - discount_pct/100)) STORED,
  account_id      INT,
  cost_center_id  INT,
  FOREIGN KEY (invoice_id) REFERENCES supplier_invoices(id) ON DELETE CASCADE,
  FOREIGN KEY (po_line_id) REFERENCES purchase_order_lines(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rates(id) ON DELETE SET NULL,
  FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (cost_center_id) REFERENCES cost_centers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier Payments (AP payments; ties to Finance payment_vouchers)
CREATE TABLE IF NOT EXISTS supplier_payments (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  payment_number  VARCHAR(30) NOT NULL UNIQUE,
  payment_date    DATE NOT NULL,
  supplier_id     INT NOT NULL,
  bank_account_id INT,
  currency_code   CHAR(3) NOT NULL DEFAULT 'AED',
  exchange_rate   DECIMAL(14,6) DEFAULT 1.000000,
  amount          DECIMAL(18,2) NOT NULL,
  payment_method  ENUM('bank_transfer','cheque','cash','card','online') DEFAULT 'bank_transfer',
  reference_no    VARCHAR(100),
  cheque_no       VARCHAR(50),
  status          ENUM('draft','posted','cleared','returned','cancelled') DEFAULT 'draft',
  journal_entry_id INT,
  notes           TEXT,
  created_by      INT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Payment-to-Invoice allocation (many payments can cover many invoices)
CREATE TABLE IF NOT EXISTS supplier_payment_allocations (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  payment_id      INT NOT NULL,
  invoice_id      INT NOT NULL,
  allocated_amount DECIMAL(18,2) NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_alloc (payment_id, invoice_id),
  FOREIGN KEY (payment_id) REFERENCES supplier_payments(id) ON DELETE CASCADE,
  FOREIGN KEY (invoice_id) REFERENCES supplier_invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Supplier performance metrics (auto-updated by triggers / API)
CREATE TABLE IF NOT EXISTS supplier_performance (
  id                      INT AUTO_INCREMENT PRIMARY KEY,
  supplier_id             INT NOT NULL UNIQUE,
  total_orders            INT DEFAULT 0,
  total_order_value       DECIMAL(18,2) DEFAULT 0,
  on_time_deliveries      INT DEFAULT 0,
  late_deliveries         INT DEFAULT 0,
  rejected_items          INT DEFAULT 0,
  avg_lead_time_days      DECIMAL(6,2),
  last_order_date         DATE,
  last_payment_date       DATE,
  outstanding_balance     DECIMAL(18,2) DEFAULT 0,
  updated_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
