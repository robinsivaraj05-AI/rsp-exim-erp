-- ============================================================
-- Phase 4: Inventory & Warehouse Management Schema
-- ============================================================

CREATE TABLE IF NOT EXISTS product_categories (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  category_code VARCHAR(20) NOT NULL UNIQUE,
  category_name VARCHAR(100) NOT NULL,
  parent_id     INT,
  description   TEXT,
  is_active     TINYINT(1) DEFAULT 1,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (parent_id) REFERENCES product_categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  product_code    VARCHAR(30) NOT NULL UNIQUE,
  product_name    VARCHAR(200) NOT NULL,
  description     TEXT,
  category_id     INT,
  unit_id         INT,
  barcode         VARCHAR(50),
  hs_code         VARCHAR(20) COMMENT 'Harmonized System code for trade',
  product_type    ENUM('raw_material','finished_good','semi_finished','consumable','service','asset') DEFAULT 'finished_good',
  -- Pricing
  cost_price      DECIMAL(18,4) DEFAULT 0,
  selling_price   DECIMAL(18,4) DEFAULT 0,
  currency_code   CHAR(3) DEFAULT 'AED',
  -- Stock control
  track_inventory TINYINT(1) DEFAULT 1,
  reorder_level   DECIMAL(18,4) DEFAULT 0,
  reorder_qty     DECIMAL(18,4) DEFAULT 0,
  min_stock       DECIMAL(18,4) DEFAULT 0,
  max_stock       DECIMAL(18,4) DEFAULT 0,
  -- Dimensions / weight
  weight_kg       DECIMAL(10,4),
  length_cm       DECIMAL(10,2),
  width_cm        DECIMAL(10,2),
  height_cm       DECIMAL(10,2),
  -- Accounts
  inventory_account_id  INT,
  cogs_account_id       INT,
  revenue_account_id    INT,
  -- Meta
  is_active       TINYINT(1) DEFAULT 1,
  image_url       VARCHAR(500),
  notes           TEXT,
  created_by      INT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES product_categories(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES units_of_measure(id) ON DELETE SET NULL,
  FOREIGN KEY (inventory_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (cogs_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (revenue_account_id) REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS warehouses (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  warehouse_code  VARCHAR(20) NOT NULL UNIQUE,
  warehouse_name  VARCHAR(100) NOT NULL,
  warehouse_type  ENUM('main','transit','bonded','cold_storage','external') DEFAULT 'main',
  address         TEXT,
  city            VARCHAR(100),
  country_code    CHAR(3),
  manager_id      INT,
  is_active       TINYINT(1) DEFAULT 1,
  notes           TEXT,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS warehouse_locations (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  warehouse_id    INT NOT NULL,
  location_code   VARCHAR(30) NOT NULL,
  location_name   VARCHAR(100),
  location_type   ENUM('rack','bin','shelf','floor','dock') DEFAULT 'rack',
  aisle           VARCHAR(10),
  bay             VARCHAR(10),
  level_no        VARCHAR(10),
  is_active       TINYINT(1) DEFAULT 1,
  UNIQUE KEY uk_loc (warehouse_id, location_code),
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_balances (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  product_id      INT NOT NULL,
  warehouse_id    INT NOT NULL,
  location_id     INT,
  quantity        DECIMAL(18,4) NOT NULL DEFAULT 0,
  reserved_qty    DECIMAL(18,4) DEFAULT 0,
  available_qty   DECIMAL(18,4) GENERATED ALWAYS AS (quantity - reserved_qty) STORED,
  avg_cost        DECIMAL(18,4) DEFAULT 0,
  last_movement   DATETIME,
  UNIQUE KEY uk_stock (product_id, warehouse_id, location_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE CASCADE,
  FOREIGN KEY (location_id) REFERENCES warehouse_locations(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_movements (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  movement_number     VARCHAR(30) NOT NULL UNIQUE,
  movement_date       DATETIME NOT NULL,
  movement_type       ENUM('receipt','issue','transfer_out','transfer_in','adjustment','return_in','return_out','opening') NOT NULL,
  product_id          INT NOT NULL,
  from_warehouse_id   INT,
  to_warehouse_id     INT,
  from_location_id    INT,
  to_location_id      INT,
  quantity            DECIMAL(18,4) NOT NULL,
  unit_cost           DECIMAL(18,4) DEFAULT 0,
  total_cost          DECIMAL(18,2) GENERATED ALWAYS AS (quantity * unit_cost) STORED,
  batch_number        VARCHAR(50),
  expiry_date         DATE,
  reference_type      VARCHAR(50) COMMENT 'grn, so, production_order, adjustment, etc.',
  reference_id        INT,
  reference_number    VARCHAR(50),
  notes               TEXT,
  created_by          INT NOT NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (from_warehouse_id) REFERENCES warehouses(id) ON DELETE SET NULL,
  FOREIGN KEY (to_warehouse_id) REFERENCES warehouses(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  adjustment_number VARCHAR(30) NOT NULL UNIQUE,
  adjustment_date   DATE NOT NULL,
  warehouse_id      INT NOT NULL,
  reason            VARCHAR(200),
  status            ENUM('draft','posted','cancelled') DEFAULT 'draft',
  total_variance    DECIMAL(18,2) DEFAULT 0,
  journal_entry_id  INT,
  approved_by       INT,
  approved_at       DATETIME,
  notes             TEXT,
  created_by        INT NOT NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id),
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_adjustment_lines (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  adjustment_id   INT NOT NULL,
  product_id      INT NOT NULL,
  location_id     INT,
  system_qty      DECIMAL(18,4) NOT NULL,
  actual_qty      DECIMAL(18,4) NOT NULL,
  variance_qty    DECIMAL(18,4) GENERATED ALWAYS AS (actual_qty - system_qty) STORED,
  unit_cost       DECIMAL(18,4) DEFAULT 0,
  variance_value  DECIMAL(18,2) GENERATED ALWAYS AS ((actual_qty - system_qty) * unit_cost) STORED,
  notes           TEXT,
  FOREIGN KEY (adjustment_id) REFERENCES stock_adjustments(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id),
  FOREIGN KEY (location_id) REFERENCES warehouse_locations(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
