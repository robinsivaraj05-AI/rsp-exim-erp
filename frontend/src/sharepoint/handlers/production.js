// Port of backend/src/controllers/productionController.js for SharePoint mode.
// Same routes and response shapes; data lives in SharePoint lists.
// Changes from the server version (the workshop now moves stock):
//   • a BOM needs a product, at least one component and positive quantities;
//     a product cannot be its own component, and a version is not repeated
//   • new BOMs are active; an older version can be made obsolete
//   • an order with no BOM chosen uses the product's latest active BOM
//     ("Use default BOM" on the screen); with no warehouse it uses the first
//   • the status moves forward only: draft → released → in progress →
//     completed, or cancelled before completion
//   • starting an order (in progress) issues its materials from the
//     warehouse at their average cost; there must be enough stock
//   • completing it receives the good quantity into the warehouse at its
//     cost (materials + labour + overhead ÷ good quantity); a completed
//     order keeps the dates and quantities it was given
//   • cancelling an order in progress returns its materials
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today } from '../core';
import { addMovement, findBalance } from './stock';

const STATUSES = ['draft', 'released', 'in_progress', 'completed', 'cancelled'];
const NEXT = {
  draft: ['released', 'in_progress', 'completed', 'cancelled'],
  released: ['draft', 'in_progress', 'completed', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};
const round4 = (v) => parseFloat(Number(v).toFixed(4));
const safeAll = (db, table, where) => db.all(table, where).catch(() => []);
const fullName = (u) => (u ? `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email : null);

// Cost of one output unit from the components' cost prices
function bomUnitCost(bom, lines, P) {
  const total = lines.reduce((s, l) => s + num(l.quantity) * (1 + num(l.scrap_pct) / 100) * num(P.get(l.component_id)?.cost_price), 0);
  return round2(total / (num(bom.quantity) || 1));
}

// ── Bill of Materials ───────────────────────────────────────────────────────
async function getBOMs({ db, query = {} }) {
  const [boms, lines, products] = await Promise.all([db.all('bill_of_materials'), db.all('bom_lines'), safeAll(db, 'products')]);
  const P = byId(products);
  let rows = boms.map((b) => {
    const mine = lines.filter((l) => l.bom_id === b.id);
    return {
      ...b, product_name: P.get(b.product_id)?.product_name || null, product_code: P.get(b.product_id)?.product_code || null,
      component_count: mine.length, unit_cost: bomUnitCost(b, mine, P),
    };
  });
  if (query.product_id) rows = rows.filter((b) => b.product_id === num(query.product_id));
  if (query.status) rows = rows.filter((b) => b.status === query.status);
  rows.sort((a, b) => String(a.product_name).localeCompare(String(b.product_name)) || String(b.bom_version).localeCompare(String(a.bom_version), undefined, { numeric: true }));
  return ok(rows);
}

async function getBOMById({ db, params }) {
  const b = await db.get('bill_of_materials', num(params.id));
  if (!b) fail(404, 'BOM not found');
  const [lines, products] = await Promise.all([db.all('bom_lines', { bom_id: b.id }), safeAll(db, 'products')]);
  const P = byId(products);
  return ok({
    ...b, product_name: P.get(b.product_id)?.product_name || null, product_code: P.get(b.product_id)?.product_code || null, unit_cost: bomUnitCost(b, lines, P),
    lines: lines.sort((x, y) => num(x.line_no) - num(y.line_no)).map((l) => {
      const p = P.get(l.component_id);
      const qty = num(l.quantity) * (1 + num(l.scrap_pct) / 100);
      return { ...l, product_name: p?.product_name || null, product_code: p?.product_code || null, cost_price: num(p?.cost_price), line_cost: round2(qty * num(p?.cost_price)) };
    }),
  });
}

async function createBOM({ db, body, user }) {
  const { product_id, bom_version = '1.0', quantity = 1, unit_id, notes, lines = [] } = body;
  if (!num(product_id)) fail(400, 'Product is required');
  const valid = (Array.isArray(lines) ? lines : []).filter((l) => num(l.component_id));
  if (!valid.length) fail(400, 'At least one component is required');
  if (num(quantity) <= 0) fail(400, 'Output quantity must be more than 0');
  if (!(await db.get('products', num(product_id)).catch(() => null))) fail(400, 'Product not found');
  for (const l of valid) {
    if (num(l.component_id) === num(product_id)) fail(400, 'A product cannot be a component of itself');
    if (num(l.quantity) <= 0) fail(400, 'Every component needs a quantity');
    if (num(l.scrap_pct) < 0 || num(l.scrap_pct) >= 100) fail(400, 'Scrap % must be from 0 to under 100');
  }
  const version = String(bom_version || '1.0').trim();
  if ((await db.all('bill_of_materials', { product_id: num(product_id) })).some((b) => String(b.bom_version) === version)) {
    fail(400, `Version ${version} of this product's BOM already exists`);
  }
  const bom_number = await db.docNumber('BOM');
  const row = await db.insert('bill_of_materials', {
    bom_number, product_id: num(product_id), bom_version: version, quantity: num(quantity), unit_id: num(unit_id) || null,
    status: 'active', notes: notes || null, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  for (let i = 0; i < valid.length; i++) {
    const l = valid[i];
    await db.insert('bom_lines', { bom_id: row.id, line_no: i + 1, component_id: num(l.component_id), quantity: num(l.quantity), unit_id: num(l.unit_id) || null, scrap_pct: num(l.scrap_pct), notes: l.notes || null });
  }
  await db.audit(user, { action: 'create', module: 'PROD_BOM', recordId: row.id, newValues: { bom_number, product_id } });
  return created(ok({ id: row.id, bom_number }, 'BOM created'));
}

async function updateBOMStatus({ db, params, body }) {
  const b = await db.get('bill_of_materials', num(params.id));
  if (!b) fail(404, 'BOM not found');
  if (!['draft', 'active', 'obsolete'].includes(body.status)) fail(400, 'Status must be draft, active or obsolete');
  await db.update('bill_of_materials', b.id, { status: body.status, updated_at: nowIso() });
  return ok(null, 'BOM updated');
}

// ── Production Orders ───────────────────────────────────────────────────────
async function orderLookups(db) {
  const [products, warehouses, users] = await Promise.all([safeAll(db, 'products'), safeAll(db, 'warehouses'), safeAll(db, 'users')]);
  return { P: byId(products), W: byId(warehouses), U: byId(users, 'sp_user_id') };
}
const withNames = (o, l) => ({
  ...o, product_name: l.P.get(o.product_id)?.product_name || null, product_code: l.P.get(o.product_id)?.product_code || null,
  warehouse_name: l.W.get(o.warehouse_id)?.warehouse_name || null, created_by_name: fullName(l.U.get(o.created_by)),
  overdue: !['completed', 'cancelled'].includes(o.status) && !!o.planned_end && o.planned_end < today(),
});

async function getProductionOrders({ db, query }) {
  const { search = '', status = '', page = 1, limit = 20 } = query;
  let rows = await db.all('production_orders', status ? { status } : undefined);
  const l = await orderLookups(db);
  if (search) rows = rows.filter((o) => like(o.order_number, search) || like(l.P.get(o.product_id)?.product_name, search) || like(o.project_ref, search));
  rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
  const res = paginate(rows, page, limit);
  return ok({ data: res.data.map((o) => withNames(o, l)), pagination: res.pagination });
}

async function getProductionOrderById({ db, params }) {
  const o = await db.get('production_orders', num(params.id));
  if (!o) fail(404, 'Production order not found');
  const [l, mats, bom] = await Promise.all([orderLookups(db), db.all('production_material_issues', { production_id: o.id }), o.bom_id ? db.get('bill_of_materials', o.bom_id) : null]);
  const materials = [];
  for (const m of mats.sort((a, b) => a.id - b.id)) {
    const bal = o.warehouse_id ? await findBalance(db, m.product_id, o.warehouse_id) : null;
    const p = l.P.get(m.product_id);
    materials.push({
      ...m, product_name: p?.product_name || null, product_code: p?.product_code || null,
      available_qty: bal ? num(bal.quantity) : 0, avg_cost: bal ? num(bal.avg_cost) : num(p?.cost_price),
      short: o.status !== 'in_progress' && o.status !== 'completed' && o.status !== 'cancelled' && (bal ? num(bal.quantity) : 0) < num(m.planned_qty),
    });
  }
  return ok({ ...withNames(o, l), bom_number: bom?.bom_number || null, bom_version: bom?.bom_version || null, materials });
}

// Planned materials for a quantity, from the BOM lines (scrap included)
async function planMaterials(db, orderId, bom, plannedQty) {
  await db.removeWhere('production_material_issues', { production_id: orderId });
  if (!bom) return;
  const lines = await db.all('bom_lines', { bom_id: bom.id });
  const multiplier = num(plannedQty) / (num(bom.quantity) || 1);
  for (const line of lines.sort((a, b) => num(a.line_no) - num(b.line_no))) {
    await db.insert('production_material_issues', {
      production_id: orderId, product_id: line.component_id, bom_line_id: line.id,
      planned_qty: round4(num(line.quantity) * multiplier * (1 + num(line.scrap_pct) / 100)), issued_qty: 0, returned_qty: 0, unit_cost: 0,
    });
  }
}

async function createProductionOrder({ db, body, user }) {
  const { order_date, planned_start, planned_end, product_id, bom_id, planned_qty, warehouse_id, sales_order_id, project_ref, notes } = body;
  if (!num(product_id) || !num(planned_qty)) fail(400, 'Product and quantity are required');
  if (num(planned_qty) < 0) fail(400, 'Quantity must be more than 0');
  if (planned_start && planned_end && planned_end < planned_start) fail(400, 'The planned end is before the planned start');
  let bom = null;
  if (num(bom_id)) {
    bom = await db.get('bill_of_materials', num(bom_id));
    if (!bom) fail(400, 'BOM not found');
    if (bom.product_id !== num(product_id)) fail(400, 'The BOM chosen is for another product');
  } else {
    bom = (await db.all('bill_of_materials', { product_id: num(product_id), status: 'active' }))
      .sort((a, b) => String(b.bom_version).localeCompare(String(a.bom_version), undefined, { numeric: true }) || b.id - a.id)[0] || null;
  }
  let wh = num(warehouse_id) || null;
  if (!wh) wh = (await safeAll(db, 'warehouses', { is_active: 1 })).sort((a, b) => a.id - b.id)[0]?.id || null;
  const order_number = await db.docNumber('MFG');
  const row = await db.insert('production_orders', {
    order_number, order_date: order_date || today(), planned_start: planned_start || null, planned_end: planned_end || null,
    product_id: num(product_id), bom_id: bom?.id || null, planned_qty: num(planned_qty), produced_qty: 0, rejected_qty: 0, warehouse_id: wh,
    status: 'draft', total_material_cost: 0, total_labour_cost: 0, total_overhead_cost: 0, total_cost: 0,
    sales_order_id: num(sales_order_id) || null, project_ref: project_ref || null, notes: notes || null, created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  await planMaterials(db, row.id, bom, planned_qty);
  await db.audit(user, { action: 'create', module: 'PROD_ORD', recordId: row.id, newValues: { order_number, product_id: num(product_id) } });
  return created(ok({ id: row.id, order_number, bom_id: bom?.id || null }, 'Production order created'));
}

// Take the planned materials out of the warehouse
async function issueMaterials(db, user, o, date) {
  const mats = (await db.all('production_material_issues', { production_id: o.id })).filter((m) => num(m.issued_qty) < num(m.planned_qty));
  if (mats.length && !o.warehouse_id) fail(400, 'Choose the warehouse the materials come from');
  const products = byId(await safeAll(db, 'products'));
  const balances = new Map();
  for (const m of mats) {
    const bal = await findBalance(db, m.product_id, o.warehouse_id);
    const need = round4(num(m.planned_qty) - num(m.issued_qty));
    if (!bal || num(bal.quantity) + 1e-9 < need) {
      fail(400, `Not enough ${products.get(m.product_id)?.product_name || 'material'} in stock: ${need} needed, ${bal ? num(bal.quantity) : 0} available`);
    }
    balances.set(m.id, { bal, need });
  }
  let cost = 0;
  for (const m of mats) {
    const { bal, need } = balances.get(m.id);
    const unit_cost = num(bal.avg_cost) || num(products.get(m.product_id)?.cost_price);
    await addMovement(db, user, {
      movement_date: `${date}T00:00:00.000Z`, movement_type: 'issue', product_id: m.product_id, from_warehouse_id: o.warehouse_id, quantity: need, unit_cost,
      reference_type: 'production_order', reference_id: o.id, reference_number: o.order_number, notes: `Material for ${o.order_number}`,
    });
    await db.update('production_material_issues', m.id, { issued_qty: round4(num(m.issued_qty) + need), unit_cost: round4(unit_cost), issue_date: date });
    cost += need * unit_cost;
  }
  const all = await db.all('production_material_issues', { production_id: o.id });
  return round2(all.reduce((s, m) => s + (num(m.issued_qty) - num(m.returned_qty)) * num(m.unit_cost), 0)) || round2(cost);
}

// Put the issued materials back (an order cancelled in progress)
async function returnMaterials(db, user, o) {
  for (const m of await db.all('production_material_issues', { production_id: o.id })) {
    const back = round4(num(m.issued_qty) - num(m.returned_qty));
    if (back <= 0) continue;
    await addMovement(db, user, {
      movement_type: 'return_in', product_id: m.product_id, to_warehouse_id: o.warehouse_id, quantity: back, unit_cost: m.unit_cost,
      reference_type: 'production_order', reference_id: o.id, reference_number: o.order_number, notes: `Returned from cancelled ${o.order_number}`,
    });
    await db.update('production_material_issues', m.id, { returned_qty: round4(num(m.returned_qty) + back) });
  }
}

async function updateProductionStatus({ db, params, body, user }) {
  const o = await db.get('production_orders', num(params.id));
  if (!o) fail(404, 'Production order not found');
  const { status } = body;
  if (!STATUSES.includes(status)) fail(400, `Status must be one of: ${STATUSES.join(', ')}`);
  if (status === o.status) return ok(null, 'Production order updated');
  if (!NEXT[o.status]?.includes(status)) fail(400, `A ${o.status.replace('_', ' ')} order cannot be moved to ${status.replace('_', ' ')}`);
  const patch = { status, updated_at: nowIso() };

  // Check the completion figures before any stock moves
  const start = body.actual_start || o.actual_start || today();
  let produced = 0, rejected = 0, end = null;
  if (status === 'completed') {
    produced = body.produced_qty !== undefined && body.produced_qty !== '' ? num(body.produced_qty) : num(o.planned_qty);
    rejected = num(body.rejected_qty);
    if (produced < 0 || rejected < 0) fail(400, 'Quantities cannot be negative');
    if (produced <= 0) fail(400, 'Enter the good quantity produced (or cancel the order)');
    end = body.actual_end || today();
    if (end < start) fail(400, 'The end date is before the start date');
    if (!o.warehouse_id) fail(400, 'Choose the warehouse the finished goods go to');
  }
  if (status === 'in_progress' || status === 'completed') {
    patch.actual_start = start;
    patch.total_material_cost = await issueMaterials(db, user, o, start);
  }
  if (status === 'completed') {
    const labour = round2(num(body.total_labour_cost ?? o.total_labour_cost));
    const overhead = round2(num(body.total_overhead_cost ?? o.total_overhead_cost));
    const total = round2(patch.total_material_cost + labour + overhead);
    const unit_cost = round4(total / produced);
    await addMovement(db, user, {
      movement_date: `${end}T00:00:00.000Z`, movement_type: 'receipt', product_id: o.product_id, to_warehouse_id: o.warehouse_id, quantity: produced, unit_cost,
      reference_type: 'production_order', reference_id: o.id, reference_number: o.order_number, notes: `Produced by ${o.order_number}`,
    });
    Object.assign(patch, { actual_end: end, produced_qty: produced, rejected_qty: rejected, total_labour_cost: labour, total_overhead_cost: overhead, total_cost: total, unit_cost });
  }
  if (status === 'cancelled' && o.status === 'in_progress') await returnMaterials(db, user, o);
  await db.update('production_orders', o.id, patch);
  await db.audit(user, { action: 'update', module: 'PROD_ORD', recordId: o.id, oldValues: { status: o.status }, newValues: { status } });
  const msg = { in_progress: 'Production started: materials issued from stock', completed: `Production completed: ${patch.produced_qty} added to stock`, cancelled: 'Production order cancelled' }[status];
  return ok(null, msg || 'Production order updated');
}

// Change a draft or released order (quantity, dates, warehouse, BOM)
async function updateProductionOrder({ db, params, body }) {
  const o = await db.get('production_orders', num(params.id));
  if (!o) fail(404, 'Production order not found');
  if (!['draft', 'released'].includes(o.status)) fail(400, 'Only a draft or released order can be changed');
  const patch = { updated_at: nowIso() };
  for (const f of ['planned_start', 'planned_end', 'notes', 'project_ref']) if (body[f] !== undefined) patch[f] = body[f] || null;
  if (body.warehouse_id !== undefined) patch.warehouse_id = num(body.warehouse_id) || null;
  if (body.planned_qty !== undefined) { if (num(body.planned_qty) <= 0) fail(400, 'Quantity must be more than 0'); patch.planned_qty = num(body.planned_qty); }
  let bom = o.bom_id ? await db.get('bill_of_materials', o.bom_id) : null;
  if (body.bom_id !== undefined) {
    bom = num(body.bom_id) ? await db.get('bill_of_materials', num(body.bom_id)) : null;
    if (num(body.bom_id) && (!bom || bom.product_id !== o.product_id)) fail(400, 'The BOM chosen is for another product');
    patch.bom_id = bom?.id || null;
  }
  await db.update('production_orders', o.id, patch);
  if (patch.planned_qty !== undefined || patch.bom_id !== undefined) await planMaterials(db, o.id, bom, patch.planned_qty ?? o.planned_qty);
  return ok(null, 'Production order updated');
}

async function getProductionDashboard({ db }) {
  const rows = await db.all('production_orders');
  const live = rows.filter((o) => o.status !== 'cancelled');
  const stats = {
    total: live.length,
    in_progress: live.filter((o) => o.status === 'in_progress').length,
    completed: live.filter((o) => o.status === 'completed').length,
    planned: live.filter((o) => o.status === 'draft' || o.status === 'released').length,
    total_planned: live.length ? round4(live.reduce((s, o) => s + num(o.planned_qty), 0)) : null,
    total_produced: live.length ? round4(live.reduce((s, o) => s + num(o.produced_qty), 0)) : null,
    overdue: live.filter((o) => !['completed'].includes(o.status) && o.planned_end && o.planned_end < today()).length,
  };
  const P = byId(await safeAll(db, 'products'));
  const recent_orders = [...rows].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id).slice(0, 8)
    .map((o) => ({ order_number: o.order_number, order_date: o.order_date, status: o.status, planned_qty: o.planned_qty, produced_qty: o.produced_qty, product_name: P.get(o.product_id)?.product_name || null }));
  return ok({ stats, recent_orders });
}

// Warehouses to pick on an order (names only)
async function getWarehousesList({ db }) {
  const rows = await db.all('warehouses', { is_active: 1 });
  return ok(rows.sort((a, b) => a.id - b.id).map(({ id, warehouse_code, warehouse_name }) => ({ id, warehouse_code, warehouse_name })));
}

export default {
  getBOMs, getBOMById, createBOM, updateBOMStatus,
  getProductionOrders, getProductionOrderById, createProductionOrder, updateProductionOrder, updateProductionStatus, getProductionDashboard, getWarehousesList,
};
