-- ============================================================
-- Phase 6: Logistics & Shipment Management Schema
-- ============================================================

CREATE TABLE IF NOT EXISTS shipping_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  code            VARCHAR(20) NOT NULL UNIQUE,
  name            VARCHAR(150) NOT NULL,
  contact_email   VARCHAR(150),
  contact_phone   VARCHAR(30),
  website         VARCHAR(200),
  is_active       TINYINT(1) DEFAULT 1,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS shipments (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  shipment_number     VARCHAR(30) NOT NULL UNIQUE,
  shipment_type       ENUM('import','export') NOT NULL,
  shipment_date       DATE NOT NULL,
  eta_date            DATE,
  atd_date            DATE COMMENT 'actual departure',
  ata_date            DATE COMMENT 'actual arrival',
  -- Parties
  supplier_id         INT COMMENT 'for imports',
  customer_id         INT COMMENT 'for exports',
  shipping_line_id    INT,
  freight_forwarder   VARCHAR(150),
  customs_broker      VARCHAR(150),
  -- Transport
  transport_mode      ENUM('sea','air','land','multimodal') DEFAULT 'sea',
  vessel_name         VARCHAR(100),
  voyage_number       VARCHAR(50),
  flight_number       VARCHAR(30),
  container_number    VARCHAR(50),
  container_type      VARCHAR(30) COMMENT '20GP, 40HC, etc.',
  bl_number           VARCHAR(80) COMMENT 'Bill of Lading / AWB',
  -- Ports
  port_of_loading     VARCHAR(100),
  port_of_discharge   VARCHAR(100),
  country_of_origin   CHAR(3),
  country_of_dest     CHAR(3),
  -- Commercial
  currency_code       CHAR(3) DEFAULT 'AED',
  exchange_rate       DECIMAL(14,6) DEFAULT 1.000000,
  cargo_value         DECIMAL(18,2) DEFAULT 0,
  freight_cost        DECIMAL(18,2) DEFAULT 0,
  insurance_cost      DECIMAL(18,2) DEFAULT 0,
  customs_duty        DECIMAL(18,2) DEFAULT 0,
  other_charges       DECIMAL(18,2) DEFAULT 0,
  total_landed_cost   DECIMAL(18,2) DEFAULT 0,
  incoterms           VARCHAR(10) COMMENT 'FOB, CIF, EXW, DDP, etc.',
  -- References
  po_id               INT,
  so_id               INT,
  invoice_ref         VARCHAR(100),
  -- Status
  status              ENUM('draft','booked','in_transit','arrived','cleared','delivered','cancelled') DEFAULT 'draft',
  notes               TEXT,
  created_by          INT NOT NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  FOREIGN KEY (shipping_line_id) REFERENCES shipping_lines(id) ON DELETE SET NULL,
  FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE SET NULL,
  FOREIGN KEY (so_id) REFERENCES sales_orders(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS shipment_items (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  shipment_id     INT NOT NULL,
  product_id      INT,
  description     VARCHAR(300) NOT NULL,
  hs_code         VARCHAR(20),
  quantity        DECIMAL(18,4) NOT NULL,
  unit_id         INT,
  unit_weight_kg  DECIMAL(10,4),
  total_weight_kg DECIMAL(10,4),
  packages        INT,
  declared_value  DECIMAL(18,2),
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS shipment_documents (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  shipment_id     INT NOT NULL,
  document_type   VARCHAR(60) NOT NULL COMMENT 'bl, invoice, packing_list, coo, lc, customs_entry',
  document_name   VARCHAR(200) NOT NULL,
  document_number VARCHAR(100),
  issue_date      DATE,
  expiry_date     DATE,
  file_path       VARCHAR(500),
  notes           TEXT,
  uploaded_by     INT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ============================================================
-- Phase 7: Production & Bill of Materials Schema
-- ============================================================

CREATE TABLE IF NOT EXISTS bill_of_materials (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  bom_number      VARCHAR(30) NOT NULL UNIQUE,
  product_id      INT NOT NULL COMMENT 'finished product',
  bom_version     VARCHAR(10) DEFAULT '1.0',
  quantity        DECIMAL(18,4) NOT NULL DEFAULT 1 COMMENT 'output quantity',
  unit_id         INT,
  status          ENUM('draft','active','obsolete') DEFAULT 'draft',
  notes           TEXT,
  created_by      INT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bom_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  bom_id          INT NOT NULL,
  line_no         SMALLINT NOT NULL DEFAULT 1,
  component_id    INT NOT NULL COMMENT 'raw material or semi-finished product',
  quantity        DECIMAL(18,6) NOT NULL,
  unit_id         INT,
  scrap_pct       DECIMAL(6,2) DEFAULT 0,
  notes           TEXT,
  FOREIGN KEY (bom_id) REFERENCES bill_of_materials(id) ON DELETE CASCADE,
  FOREIGN KEY (component_id) REFERENCES products(id),
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS production_orders (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  order_number        VARCHAR(30) NOT NULL UNIQUE,
  order_date          DATE NOT NULL,
  planned_start       DATE,
  planned_end         DATE,
  actual_start        DATE,
  actual_end          DATE,
  product_id          INT NOT NULL,
  bom_id              INT,
  planned_qty         DECIMAL(18,4) NOT NULL,
  produced_qty        DECIMAL(18,4) DEFAULT 0,
  rejected_qty        DECIMAL(18,4) DEFAULT 0,
  warehouse_id        INT,
  status              ENUM('draft','released','in_progress','completed','cancelled') DEFAULT 'draft',
  total_material_cost DECIMAL(18,2) DEFAULT 0,
  total_labour_cost   DECIMAL(18,2) DEFAULT 0,
  total_overhead_cost DECIMAL(18,2) DEFAULT 0,
  total_cost          DECIMAL(18,2) DEFAULT 0,
  sales_order_id      INT,
  notes               TEXT,
  created_by          INT NOT NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (bom_id) REFERENCES bill_of_materials(id) ON DELETE SET NULL,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE SET NULL,
  FOREIGN KEY (sales_order_id) REFERENCES sales_orders(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS production_material_issues (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  production_id   INT NOT NULL,
  product_id      INT NOT NULL,
  bom_line_id     INT,
  planned_qty     DECIMAL(18,4) NOT NULL,
  issued_qty      DECIMAL(18,4) DEFAULT 0,
  unit_cost       DECIMAL(18,4) DEFAULT 0,
  issue_date      DATE,
  FOREIGN KEY (production_id) REFERENCES production_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (bom_line_id) REFERENCES bom_lines(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
