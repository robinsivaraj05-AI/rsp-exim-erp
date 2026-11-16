const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const migrations = [
  { file: '001_initial_schema.sql', label: 'Phase 1: Core schema' },
  { file: '002_seed_data.sql', label: 'Phase 1: Seed data' },
  { file: '003_finance_schema.sql', label: 'Phase 2: Finance schema' },
  { file: '004_finance_seed.sql', label: 'Phase 2: Finance seed data (COA, tax rates, periods)' },
  { file: '005_purchase_schema.sql', label: 'Phase 3: Purchase & Supplier schema' },
  { file: '006_purchase_seed.sql', label: 'Phase 3: Purchase & Supplier seed data' },
  { file: '007_inventory_schema.sql', label: 'Phase 4: Inventory & Warehouse schema' },
  { file: '008_sales_schema.sql', label: 'Phase 5: Sales, CRM & Customer schema' },
  { file: '009_logistics_production_schema.sql', label: 'Phase 6-7: Logistics & Production schema' },
  { file: '010_hr_seller_schema.sql', label: 'Phase 8-9: HR, Payroll & Seller schema' },
  { file: '011_all_seed.sql', label: 'Phases 4-9: Combined seed data' },
];

async function runMigrations() {
  let conn;
  try {
    conn = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      multipleStatements: true,
    });

    console.log('✅ Connected to MySQL server\n');

    for (const migration of migrations) {
      const filePath = path.join(__dirname, migration.file);
      if (!fs.existsSync(filePath)) {
        console.log(`⚠️  Skipping ${migration.file} (not found)`);
        continue;
      }
      const sql = fs.readFileSync(filePath, 'utf8');
      await conn.query(sql);
      console.log(`✅ ${migration.label}`);
    }

    // Set correct admin password hash
    const adminPassword = 'Admin@1234';
    const hash = await bcrypt.hash(adminPassword, 10);
    await conn.query(
      `UPDATE rsp_exim_erp.users SET password_hash = ? WHERE username = 'admin'`,
      [hash]
    );
    console.log('✅ Admin password set');

    console.log('\n🎉 Database setup complete!');
    console.log('   Database : rsp_exim_erp');
    console.log('   Admin    : admin / Admin@1234');
    console.log('   NOTE     : Change the admin password on first login.\n');
  } catch (err) {
    console.error('\n❌ Migration failed:', err.message);
    if (process.env.NODE_ENV !== 'production') console.error(err);
    process.exit(1);
  } finally {
    if (conn) await conn.end();
  }
}

runMigrations();
