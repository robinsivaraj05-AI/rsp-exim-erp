// Port of backend/src/controllers/logisticsController.js for SharePoint mode.
// Same routes, rules and response shapes; data lives in SharePoint lists.
// Changes from the server version:
//   • the status must be one of the shipment statuses
//   • a status change keeps the departure / arrival dates already recorded
//     (the server cleared them when the form did not send them); moving to
//     in transit records today's departure, arriving records today's arrival
//   • item lines keep the unit, gross weight and volume the screen sends;
//     a line with no description takes the product name
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today } from '../core';

export const STATUSES = ['draft', 'booked', 'in_transit', 'arrived', 'cleared', 'delivered', 'cancelled'];
const TYPES = ['import', 'export'];
const MODES = ['sea', 'air', 'land', 'multimodal'];

const newestFirst = (a, b) => String(b.shipment_date || '').localeCompare(String(a.shipment_date || '')) || b.id - a.id;
const fullName = (u) => (u ? `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email : null);

// Logistics may read suppliers and customers; anyone else without access gets no names
const safeAll = (db, table) => db.all(table).catch(() => []);

async function lookups(db) {
  const [lines, suppliers, customers, users] = await Promise.all([
    safeAll(db, 'shipping_lines'), safeAll(db, 'suppliers'), safeAll(db, 'customers'), safeAll(db, 'users'),
  ]);
  return { lines: byId(lines), suppliers: byId(suppliers), customers: byId(customers), users: byId(users, 'sp_user_id') };
}

const withNames = (s, l) => ({
  ...s,
  shipping_line_name: l.lines.get(s.shipping_line_id)?.name || null,
  supplier_name: l.suppliers.get(s.supplier_id)?.company_name || null,
  customer_name: l.customers.get(s.customer_id)?.company_name || null,
  created_by_name: fullName(l.users.get(s.created_by)),
});

async function getShipments({ db, query }) {
  const { search = '', type = '', status = '', page = 1, limit = 20 } = query;
  const where = {};
  if (type) where.shipment_type = type;
  if (status) where.status = status;
  let rows = await db.all('shipments', where);
  if (search) rows = rows.filter((s) => like(s.shipment_number, search) || like(s.bl_number, search) || like(s.container_number, search));
  rows.sort(newestFirst);
  const l = await lookups(db);
  const res = paginate(rows, page, limit);
  return ok({ data: res.data.map((s) => withNames(s, l)), pagination: res.pagination });
}

async function getShipmentById({ db, params }) {
  const s = await db.get('shipments', num(params.id));
  if (!s) fail(404, 'Shipment not found');
  const [l, items, docs, products] = await Promise.all([
    lookups(db), db.all('shipment_items', { shipment_id: s.id }), db.all('shipment_documents', { shipment_id: s.id }),
    safeAll(db, 'products'),
  ]);
  const prod = byId(products);
  return ok({
    ...withNames(s, l),
    items: items.sort((a, b) => a.id - b.id).map((i) => ({ ...i, product_name: prod.get(i.product_id)?.product_name || null, product_code: prod.get(i.product_id)?.product_code || null })),
    documents: docs.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
  });
}

const textOrNull = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
const idOrNull = (v) => (num(v) ? num(v) : null);

async function createShipment({ db, body, user }) {
  const b = body;
  if (!b.shipment_type || !b.shipment_date) fail(400, 'Shipment type and date are required');
  if (!TYPES.includes(b.shipment_type)) fail(400, 'Shipment type must be import or export');
  const transport_mode = b.transport_mode || 'sea';
  if (!MODES.includes(transport_mode)) fail(400, 'Unknown transport mode');
  const costs = ['cargo_value', 'freight_cost', 'insurance_cost', 'customs_duty', 'other_charges'];
  const amounts = Object.fromEntries(costs.map((k) => [k, round2(num(b[k]))]));
  const total_landed_cost = round2(costs.reduce((s, k) => s + amounts[k], 0));
  const items = Array.isArray(b.items) ? b.items : [];
  const products = items.some((i) => i.product_id) ? byId(await safeAll(db, 'products')) : new Map();

  const shipment_number = await db.docNumber('SHP');
  const row = await db.insert('shipments', {
    shipment_number, shipment_type: b.shipment_type, shipment_date: b.shipment_date, eta_date: b.eta_date || null,
    supplier_id: idOrNull(b.supplier_id), customer_id: idOrNull(b.customer_id), shipping_line_id: idOrNull(b.shipping_line_id),
    freight_forwarder: textOrNull(b.freight_forwarder), customs_broker: textOrNull(b.customs_broker), transport_mode,
    vessel_name: textOrNull(b.vessel_name), voyage_number: textOrNull(b.voyage_number), flight_number: textOrNull(b.flight_number),
    container_number: textOrNull(b.container_number), container_type: textOrNull(b.container_type), bl_number: textOrNull(b.bl_number),
    port_of_loading: textOrNull(b.port_of_loading), port_of_discharge: textOrNull(b.port_of_discharge),
    country_of_origin: textOrNull(b.country_of_origin), country_of_dest: textOrNull(b.country_of_dest),
    currency_code: b.currency_code || 'AED', exchange_rate: num(b.exchange_rate) || 1, ...amounts, total_landed_cost,
    incoterms: textOrNull(b.incoterms), po_id: idOrNull(b.po_id), so_id: idOrNull(b.so_id), invoice_ref: textOrNull(b.invoice_ref),
    status: 'draft', notes: textOrNull(b.notes), created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  for (const it of items) {
    const description = textOrNull(it.description) || products.get(num(it.product_id))?.product_name || 'Item';
    await db.insert('shipment_items', {
      shipment_id: row.id, product_id: idOrNull(it.product_id), description, hs_code: textOrNull(it.hs_code),
      quantity: num(it.quantity), unit_id: idOrNull(it.unit_id), unit: textOrNull(it.unit),
      unit_weight_kg: it.unit_weight_kg != null ? num(it.unit_weight_kg) : null,
      total_weight_kg: it.total_weight_kg != null ? num(it.total_weight_kg) : it.gross_weight_kg != null ? num(it.gross_weight_kg) : null,
      volume_cbm: it.volume_cbm != null ? num(it.volume_cbm) : null, packages: it.packages != null ? num(it.packages) : null,
      declared_value: it.declared_value != null ? round2(num(it.declared_value)) : null,
    });
  }
  await db.audit(user, { action: 'create', module: 'LOG_IMP', recordId: row.id, newValues: { shipment_number, shipment_type: b.shipment_type } });
  return created(ok({ id: row.id, shipment_number }, 'Shipment created'));
}

async function updateShipmentStatus({ db, params, body, user }) {
  const s = await db.get('shipments', num(params.id));
  if (!s) fail(404, 'Shipment not found');
  const { status } = body;
  if (!STATUSES.includes(status)) fail(400, `Status must be one of: ${STATUSES.join(', ')}`);
  const patch = { status, updated_at: nowIso() };
  if (body.atd_date) patch.atd_date = body.atd_date;
  else if (status === 'in_transit' && !s.atd_date) patch.atd_date = today();
  if (body.ata_date) patch.ata_date = body.ata_date;
  else if (status === 'arrived' && !s.ata_date) patch.ata_date = today();
  await db.update('shipments', s.id, patch);
  await db.audit(user, { action: 'update', module: 'LOG_IMP', recordId: s.id, oldValues: { status: s.status }, newValues: { status } });
  return ok(null, 'Shipment status updated');
}

async function getShipmentDashboard({ db }) {
  const rows = await db.all('shipments');
  const live = rows.filter((s) => s.status !== 'cancelled');
  const count = (f) => live.filter(f).length;
  const stats = {
    total: live.length,
    imports: count((s) => s.shipment_type === 'import'),
    exports: count((s) => s.shipment_type === 'export'),
    in_transit: count((s) => s.status === 'in_transit'),
    pending: count((s) => s.status === 'draft' || s.status === 'booked'),
    total_value: live.length ? round2(live.reduce((t, s) => t + num(s.total_landed_cost), 0)) : null,
  };
  const lines = byId(await safeAll(db, 'shipping_lines'));
  const recent_shipments = [...rows]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
    .slice(0, 8)
    .map((s) => ({
      shipment_number: s.shipment_number, shipment_type: s.shipment_type, shipment_date: s.shipment_date, eta_date: s.eta_date,
      status: s.status, total_landed_cost: s.total_landed_cost, shipping_line: lines.get(s.shipping_line_id)?.name || null,
    }));
  return ok({ stats, recent_shipments });
}

async function getShippingLines({ db }) {
  const rows = await db.all('shipping_lines', { is_active: 1 });
  return ok(rows.sort((a, b) => String(a.name).localeCompare(String(b.name))));
}

export default { getShipments, getShipmentById, createShipment, updateShipmentStatus, getShipmentDashboard, getShippingLines };
