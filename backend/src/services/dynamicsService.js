/**
 * Microsoft Dynamics 365 Business Central Integration Service
 * Syncs: Customers, Vendors, Items, Purchase Orders, Invoices, Payments
 */
const axios = require('axios');
const { pool } = require('../config/database');

const TENANT_ID     = process.env.D365_TENANT_ID;
const CLIENT_ID     = process.env.D365_CLIENT_ID;
const CLIENT_SECRET = process.env.D365_CLIENT_SECRET;
const BC_ENV        = process.env.D365_ENVIRONMENT || 'production'; // or 'sandbox'
const BC_COMPANY    = process.env.D365_COMPANY_ID;  // GUID of your BC company

const TOKEN_URL = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`;
const BC_BASE   = `https://api.businesscentral.dynamics.com/v2.0/${TENANT_ID}/${BC_ENV}/api/v2.0/companies(${BC_COMPANY})`;

let _tokenCache = { token: null, expiresAt: 0 };

async function getAccessToken() {
  if (_tokenCache.token && Date.now() < _tokenCache.expiresAt - 60000) {
    return _tokenCache.token;
  }
  const params = new URLSearchParams({
    grant_type:    'client_credentials',
    client_id:     CLIENT_ID,
    client_secret: CLIENT_SECRET,
    scope:         'https://api.businesscentral.dynamics.com/.default',
  });
  const { data } = await axios.post(TOKEN_URL, params.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  _tokenCache = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

async function bcGet(path, params = {}) {
  const token = await getAccessToken();
  const { data } = await axios.get(`${BC_BASE}/${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    params,
  });
  return data.value ?? data;
}

async function bcPost(path, body) {
  const token = await getAccessToken();
  const { data } = await axios.post(`${BC_BASE}/${path}`, body, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  return data;
}

async function bcPatch(path, body, etag) {
  const token = await getAccessToken();
  const { data } = await axios.patch(`${BC_BASE}/${path}`, body, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'If-Match': etag || '*',
    },
  });
  return data;
}

// ─── PULL from D365 → RSP EXIM ───────────────────────────────────────────────

async function pullCustomers() {
  const customers = await bcGet('customers', { $top: 500 });
  let synced = 0;
  for (const c of customers) {
    await pool.query(`
      INSERT INTO parties (party_name, party_type, email, phone, address, bc_id, bc_synced_at)
      VALUES (?, 'customer', ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        party_name=VALUES(party_name), email=VALUES(email),
        phone=VALUES(phone), address=VALUES(address), bc_synced_at=NOW()
    `, [c.displayName, c.email ?? '', c.phoneNumber ?? '', c.address?.street ?? '', c.id]);
    synced++;
  }
  return { entity: 'customers', synced };
}

async function pullVendors() {
  const vendors = await bcGet('vendors', { $top: 500 });
  let synced = 0;
  for (const v of vendors) {
    await pool.query(`
      INSERT INTO parties (party_name, party_type, email, phone, address, bc_id, bc_synced_at)
      VALUES (?, 'vendor', ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        party_name=VALUES(party_name), email=VALUES(email),
        phone=VALUES(phone), address=VALUES(address), bc_synced_at=NOW()
    `, [v.displayName, v.email ?? '', v.phoneNumber ?? '', v.address?.street ?? '', v.id]);
    synced++;
  }
  return { entity: 'vendors', synced };
}

async function pullItems() {
  const items = await bcGet('items', { $top: 500 });
  let synced = 0;
  for (const item of items) {
    await pool.query(`
      INSERT INTO products (product_name, product_code, unit_price, bc_id, bc_synced_at)
      VALUES (?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        product_name=VALUES(product_name), unit_price=VALUES(unit_price), bc_synced_at=NOW()
    `, [item.displayName, item.number, item.unitPrice ?? 0, item.id]);
    synced++;
  }
  return { entity: 'items', synced };
}

async function pullPurchaseOrders() {
  const orders = await bcGet('purchaseOrders', { $top: 200, $expand: 'purchaseOrderLines' });
  let synced = 0;
  for (const po of orders) {
    await pool.query(`
      INSERT INTO bc_purchase_orders (bc_id, po_number, vendor_name, order_date, status, total_amount, bc_synced_at)
      VALUES (?, ?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        status=VALUES(status), total_amount=VALUES(total_amount), bc_synced_at=NOW()
    `, [po.id, po.number, po.vendorName, po.orderDate, po.status, po.totalAmountIncludingTax ?? 0]);
    synced++;
  }
  return { entity: 'purchaseOrders', synced };
}

async function pullInvoices() {
  const invoices = await bcGet('purchaseInvoices', { $top: 200 });
  let synced = 0;
  for (const inv of invoices) {
    await pool.query(`
      INSERT INTO bc_invoices (bc_id, invoice_number, vendor_name, invoice_date, due_date, status, total_amount, bc_synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        status=VALUES(status), total_amount=VALUES(total_amount), bc_synced_at=NOW()
    `, [inv.id, inv.number, inv.vendorName, inv.invoiceDate, inv.dueDate, inv.status, inv.totalAmountIncludingTax ?? 0]);
    synced++;
  }
  return { entity: 'purchaseInvoices', synced };
}

// ─── PUSH from RSP EXIM → D365 ───────────────────────────────────────────────

async function pushVendorToBC(vendorData) {
  return bcPost('vendors', {
    displayName: vendorData.party_name,
    email:       vendorData.email ?? '',
    phoneNumber: vendorData.phone ?? '',
  });
}

async function pushPurchaseOrderToBC(po) {
  return bcPost('purchaseOrders', {
    vendorNumber: po.vendor_code,
    orderDate:    po.po_date,
    requestedReceiptDate: po.expected_delivery_date ?? undefined,
  });
}

async function pushInvoiceToBC(inv) {
  return bcPost('purchaseInvoices', {
    vendorNumber: inv.vendor_code,
    invoiceDate:  inv.invoice_date,
    dueDate:      inv.due_date,
  });
}

// ─── Full sync runner ─────────────────────────────────────────────────────────

async function runFullSync() {
  if (!TENANT_ID || !CLIENT_ID || !CLIENT_SECRET || !BC_COMPANY) {
    throw new Error('D365 credentials not configured. Set D365_TENANT_ID, D365_CLIENT_ID, D365_CLIENT_SECRET, D365_COMPANY_ID in .env');
  }
  const results = await Promise.allSettled([
    pullCustomers(),
    pullVendors(),
    pullItems(),
    pullPurchaseOrders(),
    pullInvoices(),
  ]);
  return results.map(r => r.status === 'fulfilled' ? r.value : { error: r.reason?.message });
}

async function testConnection() {
  if (!TENANT_ID || !CLIENT_ID || !CLIENT_SECRET || !BC_COMPANY) {
    return { connected: false, message: 'D365 credentials not configured in environment variables.' };
  }
  try {
    const token = await getAccessToken();
    const companies = await axios.get(
      `https://api.businesscentral.dynamics.com/v2.0/${TENANT_ID}/${BC_ENV}/api/v2.0/companies`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return { connected: true, companies: companies.data.value?.map(c => ({ id: c.id, name: c.name })) };
  } catch (err) {
    return { connected: false, message: err.response?.data?.error?.message ?? err.message };
  }
}

module.exports = { runFullSync, testConnection, pullCustomers, pullVendors, pullItems, pullPurchaseOrders, pullInvoices, pushVendorToBC, pushPurchaseOrderToBC, pushInvoiceToBC };
