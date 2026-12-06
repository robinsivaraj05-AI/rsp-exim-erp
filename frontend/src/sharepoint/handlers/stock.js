// Stock bookkeeping shared by Purchase (goods receipts) and Inventory.
// Port of upsertStockBalance / createStockMovement in purchaseController.js
// and inventoryController.js.
import { num, nowIso, parallel } from '../core';

const IN_TYPES = ['receipt', 'transfer_in', 'return_in', 'opening', 'adjustment'];
const OUT_TYPES = ['issue', 'transfer_out', 'return_out'];

const round4 = (v) => parseFloat(Number(v).toFixed(4));

// The balance row of a product in a warehouse (no bin location)
export async function findBalance(db, productId, warehouseId) {
  const rows = await db.all('stock_balances', { product_id: num(productId), warehouse_id: num(warehouseId) });
  return rows.find((b) => b.location_id == null) || rows[0] || null;
}

// Add or remove stock; receipts update the weighted average cost
export async function upsertStockBalance(db, productId, warehouseId, qtyDelta, unitCost) {
  const delta = num(qtyDelta), cost = num(unitCost);
  const existing = await findBalance(db, productId, warehouseId);
  if (existing) {
    const newQty = num(existing.quantity) + delta;
    let avg = num(existing.avg_cost);
    if (delta > 0 && cost > 0 && newQty > 0) avg = (num(existing.quantity) * num(existing.avg_cost) + delta * cost) / newQty;
    await db.update('stock_balances', existing.id, { quantity: Math.max(0, round4(newQty)), avg_cost: round4(avg), last_movement: nowIso() });
  } else if (delta > 0) {
    await db.insert('stock_balances', {
      product_id: num(productId), warehouse_id: num(warehouseId), location_id: null,
      quantity: round4(delta), reserved_qty: 0, avg_cost: round4(cost), last_movement: nowIso(),
    });
  }
}

// Change the quantity of an existing balance only (issue slips and their returns)
export async function changeQuantity(db, productId, warehouseId, qtyDelta) {
  const existing = await findBalance(db, productId, warehouseId);
  if (!existing) return;
  await db.update('stock_balances', existing.id, { quantity: round4(num(existing.quantity) + num(qtyDelta)), last_movement: nowIso() });
}

// Record a stock movement and update the balances
export async function addMovement(db, user, m) {
  const movement_number = await db.docNumber('MOV');
  const row = await db.insert('stock_movements', {
    movement_number,
    movement_date: m.movement_date || nowIso(),
    movement_type: m.movement_type,
    product_id: num(m.product_id),
    from_warehouse_id: m.from_warehouse_id || null,
    to_warehouse_id: m.to_warehouse_id || null,
    quantity: num(m.quantity),
    unit_cost: num(m.unit_cost),
    batch_number: m.batch_number || null,
    expiry_date: m.expiry_date || null,
    reference_type: m.reference_type || null,
    reference_id: m.reference_id || null,
    reference_number: m.reference_number || null,
    notes: m.notes || null,
    created_by: user.id,
    created_at: nowIso(),
  });
  if (m.updateBalance !== false) {
    if (IN_TYPES.includes(m.movement_type) && m.to_warehouse_id) {
      await upsertStockBalance(db, m.product_id, m.to_warehouse_id, m.quantity, m.unit_cost);
    }
    if (OUT_TYPES.includes(m.movement_type) && m.from_warehouse_id) {
      await upsertStockBalance(db, m.product_id, m.from_warehouse_id, -num(m.quantity), m.unit_cost);
    }
  }
  return { id: row.id, movement_number };
}

// Rows of a child list for several parents (SharePoint filters at most 15 ids at once)
export async function childrenOf(db, table, fk, ids) {
  const unique = [...new Set(ids.filter((x) => x != null).map(Number))];
  if (!unique.length) return [];
  const chunks = [];
  for (let i = 0; i < unique.length; i += 15) chunks.push(unique.slice(i, i + 15));
  return (await parallel(chunks, (c) => db.all(table, { [fk]: c }), 4)).flat();
}

export const groupBy = (rows, key) => {
  const m = new Map();
  for (const r of rows) { const k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
};
