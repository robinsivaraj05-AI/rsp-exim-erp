// Port of backend/src/controllers/inventoryController.js for SharePoint mode.
// Same routes, rules and response shapes; data lives in SharePoint lists.
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today } from '../core';
import { addMovement, findBalance, changeQuantity, childrenOf, groupBy } from './stock';

const nameOf = (names, id) => (id != null && names.get(id)) || null;

// SUM(quantity) and SUM(reserved_qty) of each product over all warehouses
async function stockByProduct(db) {
  const totals = new Map();
  for (const b of await db.all('stock_balances')) {
    const t = totals.get(b.product_id) || { qty: 0, reserved: 0 };
    t.qty += num(b.quantity); t.reserved += num(b.reserved_qty);
    totals.set(b.product_id, t);
  }
  return totals;
}

// ── Product categories ──────────────────────────────────────────────────────
async function getCategories({ db }) {
  const [cats, products] = await Promise.all([db.all('product_categories', {}, { orderBy: 'category_name' }), db.all('products')]);
  const counts = groupBy(products, 'category_id');
  return ok(cats.map((c) => ({ ...c, product_count: (counts.get(c.id) || []).length })));
}

async function createCategory({ db, body }) {
  const { category_code, category_name, parent_id, description } = body;
  if (!category_code || !category_name) fail(400, 'Code and name are required');
  if ((await db.all('product_categories', { category_code })).length) fail(400, `Category code ${category_code} already exists`);
  const row = await db.insert('product_categories', { category_code, category_name, parent_id: parent_id || null, description, created_at: nowIso() });
  return created(ok({ id: row.id }, 'Category created'));
}

// ── Products ────────────────────────────────────────────────────────────────
function withStock(p, cats, totals) {
  const t = totals.get(p.id) || { qty: 0, reserved: 0 };
  return {
    ...p, category_name: cats.get(p.category_id)?.category_name ?? null, unit_name: null,
    stock_qty: t.qty, reserved_qty: t.reserved, available_qty: t.qty - t.reserved,
  };
}

async function getProducts({ db, query }) {
  const { search = '', category_id = '', type = '', low_stock = '', page = 1, limit = 20 } = query;
  const where = {};
  if (category_id) where.category_id = category_id;
  let rows = await db.all('products', where, { orderBy: 'product_name' });
  if (type) rows = rows.filter((p) => p.product_type === type);
  if (search) rows = rows.filter((p) => [p.product_code, p.product_name, p.barcode].some((v) => like(v, search)));
  const [cats, totals] = await Promise.all([db.all('product_categories').then(byId), stockByProduct(db)]);
  rows = rows.map((p) => withStock(p, cats, totals));
  if (low_stock === 'true') rows = rows.filter((p) => num(p.track_inventory) === 1 && p.stock_qty <= num(p.reorder_level));
  return ok(paginate(rows, page, limit));
}

async function getProductById({ db, params }) {
  const p = await db.get('products', params.id);
  if (!p) fail(404, 'Product not found');
  const [cats, totals, balances, warehouses] = await Promise.all([
    db.all('product_categories').then(byId), stockByProduct(db), db.all('stock_balances', { product_id: p.id }), db.all('warehouses').then(byId),
  ]);
  const { reserved_qty, available_qty, ...base } = withStock(p, cats, totals);
  return ok({
    ...base,
    stock_balances: balances.filter((b) => warehouses.has(b.warehouse_id)).map((b) => ({
      ...b, available_qty: num(b.quantity) - num(b.reserved_qty), warehouse_name: warehouses.get(b.warehouse_id).warehouse_name, location_code: null,
    })),
  });
}

const PRODUCT_FIELDS = ['product_name', 'description', 'category_id', 'unit_id', 'barcode', 'hs_code', 'product_type', 'cost_price', 'selling_price',
  'track_inventory', 'reorder_level', 'reorder_qty', 'min_stock', 'max_stock', 'weight_kg', 'notes', 'is_active'];

async function createProduct({ db, body, user }) {
  if (!body.product_name) fail(400, 'Product name is required');
  const product_code = await db.docNumber('PROD_CODE');
  const row = {
    product_code, product_type: 'finished_good', cost_price: 0, selling_price: 0, currency_code: 'AED', track_inventory: 1,
    reorder_level: 0, reorder_qty: 0, min_stock: 0, max_stock: 0, is_active: 1,
  };
  for (const f of [...PRODUCT_FIELDS, 'currency_code']) if (body[f] !== undefined && body[f] !== '') row[f] = body[f];
  for (const f of ['category_id', 'unit_id', 'barcode', 'hs_code', 'weight_kg']) row[f] = body[f] || null;
  const rec = await db.insert('products', { ...row, created_by: user.id, created_at: nowIso(), updated_at: nowIso() });
  await db.audit(user, { action: 'create', module: 'products', recordId: rec.id, newValues: { product_code, product_name: row.product_name } });
  return created(ok({ id: rec.id, product_code }, 'Product created'));
}

async function updateProduct({ db, params, body }) {
  if (!(await db.get('products', params.id))) fail(404, 'Product not found');
  const patch = { updated_at: nowIso() };
  for (const f of PRODUCT_FIELDS) patch[f] = body[f] === undefined ? null : body[f];
  for (const f of ['category_id', 'unit_id', 'barcode', 'hs_code', 'weight_kg']) patch[f] = body[f] || null;
  await db.update('products', params.id, patch);
  return ok(null, 'Product updated');
}

async function getProductsList({ db }) {
  const rows = await db.all('products', { is_active: 1 }, { orderBy: 'product_name' });
  return ok(rows.map(({ id, product_code, product_name, unit_id, cost_price, selling_price, track_inventory }) =>
    ({ id, product_code, product_name, unit_id, cost_price, selling_price, track_inventory })));
}

// ── Warehouses ──────────────────────────────────────────────────────────────
async function getWarehouses({ db }) {
  const [rows, balances, names] = await Promise.all([db.all('warehouses', { is_active: 1 }, { orderBy: 'warehouse_name' }), db.all('stock_balances'), db.userNames()]);
  const byWh = groupBy(balances, 'warehouse_id');
  return ok(rows.map((w) => ({
    ...w, manager_name: nameOf(names, w.manager_id), location_count: 0,
    product_count: new Set((byWh.get(w.id) || []).map((b) => b.product_id)).size,
  })));
}

async function createWarehouse({ db, body }) {
  if (!body.warehouse_name) fail(400, 'Warehouse name is required');
  const code = await db.docNumber('WH');
  const { warehouse_name, warehouse_type = 'main', address, city, country_code, manager_id, notes } = body;
  const row = await db.insert('warehouses', {
    warehouse_code: code, warehouse_name, warehouse_type, address, city, country_code, manager_id: manager_id || null, notes, is_active: 1, created_at: nowIso(),
  });
  return created(ok({ id: row.id, warehouse_code: code }, 'Warehouse created'));
}

// ── Stock movements ─────────────────────────────────────────────────────────
async function getStockMovements({ db, query }) {
  const { product_id = '', warehouse_id = '', page = 1, limit = 20 } = query;
  let rows;
  if (warehouse_id) {
    const [a, b] = await Promise.all([db.all('stock_movements', { from_warehouse_id: warehouse_id }), db.all('stock_movements', { to_warehouse_id: warehouse_id })]);
    rows = [...new Map([...a, ...b].map((r) => [r.id, r])).values()];
    if (product_id) rows = rows.filter((r) => r.product_id === num(product_id));
  } else {
    rows = await db.all('stock_movements', product_id ? { product_id } : {});
  }
  rows.sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)) || y.id - x.id);
  const pageRows = paginate(rows, page, limit);
  const [products, warehouses, names] = await Promise.all([db.all('products').then(byId), db.all('warehouses').then(byId), db.userNames()]);
  pageRows.data = pageRows.data.map((m) => ({
    ...m, total_cost: round2(num(m.quantity) * num(m.unit_cost)),
    product_name: products.get(m.product_id)?.product_name ?? null, product_code: products.get(m.product_id)?.product_code ?? null,
    from_warehouse: warehouses.get(m.from_warehouse_id)?.warehouse_name ?? null, to_warehouse: warehouses.get(m.to_warehouse_id)?.warehouse_name ?? null,
    created_by_name: nameOf(names, m.created_by),
  }));
  return ok(pageRows);
}

async function createStockMovement({ db, body, user }) {
  const { movement_date, movement_type, product_id, from_warehouse_id, to_warehouse_id, quantity, unit_cost = 0, batch_number, reference_type, reference_number, notes } = body;
  if (!product_id || !quantity || !movement_type) fail(400, 'Product, quantity and movement type are required');
  const r = await addMovement(db, user, {
    movement_date: movement_date || nowIso(), movement_type, product_id, from_warehouse_id, to_warehouse_id, quantity, unit_cost,
    batch_number, reference_type, reference_number, notes,
  });
  return created(ok(r, 'Stock movement recorded'));
}

// ── Stock balances ──────────────────────────────────────────────────────────
async function getStockBalances({ db, query }) {
  const { product_id = '', warehouse_id = '', low_stock = '', search = '' } = query;
  const where = {};
  if (product_id) where.product_id = product_id;
  if (warehouse_id) where.warehouse_id = warehouse_id;
  const [balances, allBalances, products, warehouses, movements] = await Promise.all([
    db.all('stock_balances', where), db.all('stock_balances'), db.all('products').then(byId), db.all('warehouses').then(byId), db.all('stock_movements'),
  ]);
  // Latest movement with a note, per product and warehouse
  const lastNote = new Map();
  for (const m of [...movements].sort((a, b) => a.id - b.id)) {
    if (!m.notes) continue;
    lastNote.set(`${m.product_id}:${m.to_warehouse_id ?? m.from_warehouse_id}`, m);
  }
  let rows = balances
    .filter((b) => num(b.quantity) > 0 && products.has(b.product_id) && warehouses.has(b.warehouse_id))
    .map((b) => {
      const p = products.get(b.product_id), w = warehouses.get(b.warehouse_id), lm = lastNote.get(`${b.product_id}:${b.warehouse_id}`);
      return {
        id: b.id, product_id: b.product_id, warehouse_id: b.warehouse_id, quantity: b.quantity, reserved_qty: b.reserved_qty,
        available_qty: num(b.quantity) - num(b.reserved_qty), avg_cost: b.avg_cost, stock_value: round2(num(b.quantity) * num(b.avg_cost)),
        last_movement: b.last_movement, product_code: p.product_code, product_name: p.product_name, product_type: p.product_type,
        reorder_level: p.reorder_level, min_stock: p.min_stock, unit_name: null, warehouse_code: w.warehouse_code, warehouse_name: w.warehouse_name,
        last_remarks: lm?.notes ?? null, last_movement_type: lm?.movement_type ?? null,
      };
    });
  if (low_stock === 'true') rows = rows.filter((r) => num(r.reorder_level) > 0 && num(r.quantity) <= num(r.reorder_level));
  if (search) rows = rows.filter((r) => like(r.product_code, search) || like(r.product_name, search));
  rows.sort((a, b) => String(a.product_name).localeCompare(String(b.product_name)) || String(a.warehouse_name).localeCompare(String(b.warehouse_name)));
  const positive = allBalances.filter((b) => num(b.quantity) > 0 && products.has(b.product_id));
  const totals = {
    line_count: positive.length,
    total_qty: positive.length ? positive.reduce((s, b) => s + num(b.quantity), 0) : null,
    total_value: positive.length ? positive.reduce((s, b) => s + num(b.quantity) * num(b.avg_cost), 0) : null,
  };
  return ok({ data: rows, totals });
}

async function getStockAdjustments({ db }) {
  const [rows, warehouses, names] = await Promise.all([db.all('stock_adjustments', {}, { orderBy: 'created_at', desc: true }), db.all('warehouses').then(byId), db.userNames()]);
  return ok(rows.slice(0, 50).map((a) => ({ ...a, warehouse_name: warehouses.get(a.warehouse_id)?.warehouse_name ?? null, created_by_name: nameOf(names, a.created_by) })));
}

// ── Dashboard ───────────────────────────────────────────────────────────────
async function getInventoryDashboard({ db }) {
  const [products, balances, warehouses] = await Promise.all([db.all('products'), db.all('stock_balances'), db.all('warehouses', { is_active: 1 })]);
  const positive = balances.filter((b) => num(b.quantity) > 0);
  const qtyBy = new Map();
  for (const b of balances) qtyBy.set(b.product_id, (qtyBy.get(b.product_id) || 0) + num(b.quantity));
  const lowStock = products
    .filter((p) => num(p.track_inventory) === 1 && num(p.reorder_level) > 0 && (qtyBy.get(p.id) || 0) <= num(p.reorder_level))
    .map((p) => ({ product_code: p.product_code, product_name: p.product_name, reorder_level: p.reorder_level, stock_qty: qtyBy.get(p.id) || 0 }))
    .sort((a, b) => a.stock_qty - b.stock_qty).slice(0, 10);
  const byWh = groupBy(balances, 'warehouse_id');
  return ok({
    product_stats: { total_products: products.length, active_products: products.filter((p) => num(p.is_active) === 1).length },
    stock_stats: { stocked_items: new Set(positive.map((b) => b.product_id)).size, total_value: positive.length ? positive.reduce((s, b) => s + num(b.quantity) * num(b.avg_cost), 0) : null },
    low_stock_items: lowStock,
    warehouse_values: warehouses.map((w) => {
      const bs = byWh.get(w.id) || [];
      return { warehouse_name: w.warehouse_name, products: new Set(bs.map((b) => b.product_id)).size, total_value: bs.length ? bs.reduce((s, b) => s + num(b.quantity) * num(b.avg_cost), 0) : null };
    }),
  });
}

// ── Issue slips ─────────────────────────────────────────────────────────────
async function getIssueSlips({ db, query }) {
  const { search = '', status = '', page = 1, limit = 20 } = query;
  let rows = await db.all('issue_slips', status ? { status } : {});
  if (search) rows = rows.filter((s) => [s.issue_number, s.issued_to, s.department, s.project_ref].some((v) => like(v, search)));
  rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
  const pageRows = paginate(rows, page, limit);
  const [warehouses, names, lines] = await Promise.all([
    db.all('warehouses').then(byId), db.userNames(), childrenOf(db, 'issue_slip_lines', 'slip_id', pageRows.data.map((s) => s.id)),
  ]);
  const lineCount = groupBy(lines, 'slip_id');
  pageRows.data = pageRows.data.map((s) => ({
    ...s, warehouse_name: warehouses.get(s.warehouse_id)?.warehouse_name ?? null, created_by_name: nameOf(names, s.created_by),
    line_count: (lineCount.get(s.id) || []).length,
  }));
  return ok(pageRows);
}

async function getIssueSlipById({ db, params }) {
  const slip = await db.get('issue_slips', params.id);
  if (!slip) fail(404, 'Issue slip not found');
  const [warehouses, names, lines, products] = await Promise.all([
    db.all('warehouses').then(byId), db.userNames(), db.all('issue_slip_lines', { slip_id: slip.id }, { orderBy: 'line_no' }), db.all('products').then(byId),
  ]);
  const out = [];
  for (const l of lines) {
    const p = products.get(l.product_id);
    if (!p) continue;
    const bal = await findBalance(db, l.product_id, slip.warehouse_id);
    out.push({ ...l, product_code: p.product_code, product_name: p.product_name, unit_name: null, available_qty: bal ? num(bal.quantity) - num(bal.reserved_qty) : 0 });
  }
  return ok({ ...slip, warehouse_name: warehouses.get(slip.warehouse_id)?.warehouse_name ?? null, created_by_name: nameOf(names, slip.created_by), lines: out });
}

async function createIssueSlip({ db, body, user }) {
  const { issue_date, issued_to, department, purpose, warehouse_id, project_ref, authorized_by, notes, lines = [] } = body;
  if (!issued_to) fail(400, 'Issued To is required');
  if (!lines.length) fail(400, 'At least one item is required');
  if (!warehouse_id) fail(400, 'Warehouse is required');

  // Check stock first, so nothing is written if an item is short
  const balances = [];
  for (const l of lines) {
    const qty = num(l.quantity);
    if (qty <= 0) fail(400, `Invalid quantity for line ${l.line_no}`);
    const bal = await findBalance(db, l.product_id, warehouse_id);
    const available = bal ? num(bal.quantity) - num(bal.reserved_qty) : 0;
    if (available < qty) {
      const prod = await db.get('products', l.product_id);
      fail(400, `Insufficient stock for ${prod?.product_name}: available ${available}, requested ${qty}`);
    }
    balances.push(bal);
  }

  const issue_number = await db.docNumber('ISS');
  const slip = await db.insert('issue_slips', {
    issue_number, issue_date: issue_date || today(), issued_to, department: department || null, purpose: purpose || null,
    warehouse_id: num(warehouse_id), project_ref: project_ref || null, authorized_by: authorized_by || null, notes: notes || null,
    status: 'issued', total_value: 0, created_by: user.id, created_at: nowIso(),
  });
  let totalValue = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], qty = num(l.quantity);
    const unitCost = num(balances[i]?.avg_cost || l.unit_cost || 0);
    totalValue += qty * unitCost;
    const mov = await addMovement(db, user, {
      movement_type: 'issue', product_id: l.product_id, from_warehouse_id: num(warehouse_id), quantity: qty, unit_cost: unitCost,
      reference_type: 'ISS', reference_id: slip.id, reference_number: issue_number,
      notes: `Issued to: ${issued_to}${department ? ` / ${department}` : ''}`, updateBalance: false,
    });
    await changeQuantity(db, l.product_id, warehouse_id, -qty);
    await db.insert('issue_slip_lines', { slip_id: slip.id, line_no: i + 1, product_id: num(l.product_id), quantity: qty, unit_cost: unitCost, movement_id: mov.id });
  }
  await db.update('issue_slips', slip.id, { total_value: round2(totalValue) });
  return created(ok({ id: slip.id, issue_number }, `Issue Slip ${issue_number} created`));
}

async function returnIssueSlip({ db, params, body, user }) {
  const slip = await db.get('issue_slips', params.id);
  if (!slip) fail(404, 'Issue slip not found');
  if (slip.status === 'returned') fail(400, 'Already returned to stock');
  const remarks = body.remarks || '';
  for (const line of await db.all('issue_slip_lines', { slip_id: slip.id })) {
    await addMovement(db, user, {
      movement_type: 'return_in', product_id: line.product_id, to_warehouse_id: slip.warehouse_id, quantity: line.quantity, unit_cost: line.unit_cost || 0,
      reference_type: 'ISS', reference_id: slip.id, reference_number: slip.issue_number, notes: remarks || `Return of ${slip.issue_number}`, updateBalance: false,
    });
    await changeQuantity(db, line.product_id, slip.warehouse_id, num(line.quantity));
  }
  await db.update('issue_slips', slip.id, { status: 'returned', return_remarks: remarks || null, returned_at: nowIso(), returned_by: user.id });
  return ok({ id: params.id }, 'Materials returned to stock successfully');
}

async function updateIssueSlip({ db, params, body }) {
  const slip = await db.get('issue_slips', params.id);
  if (!slip) fail(404, 'Issue slip not found');
  if (slip.status === 'returned') fail(400, 'Cannot edit a returned slip');
  const { issued_to, department, project_ref, purpose, authorized_by, notes } = body;
  if (!issued_to) fail(400, 'Issued To is required');
  await db.update('issue_slips', slip.id, {
    issued_to, department: department || null, project_ref: project_ref || null, purpose: purpose || null, authorized_by: authorized_by || null, notes: notes || null,
  });
  return ok({ id: params.id }, 'Issue slip updated');
}

async function deleteIssueSlip({ db, params }) {
  const slip = await db.get('issue_slips', params.id);
  if (!slip) fail(404, 'Issue slip not found');
  const lines = await db.all('issue_slip_lines', { slip_id: slip.id });
  if (slip.status === 'issued') {
    for (const line of lines) await changeQuantity(db, line.product_id, slip.warehouse_id, num(line.quantity));
  }
  for (const line of lines) await db.remove('issue_slip_lines', line.id);
  await db.remove('issue_slips', slip.id);
  return ok({ id: params.id }, 'Issue slip deleted');
}

export default {
  getCategories, createCategory, getProducts, getProductById, createProduct, updateProduct, getProductsList,
  getWarehouses, createWarehouse, getStockMovements, createStockMovement, getStockBalances, getStockAdjustments,
  getInventoryDashboard, getIssueSlips, getIssueSlipById, createIssueSlip, returnIssueSlip, updateIssueSlip, deleteIssueSlip,
};
