// Port of backend/src/controllers/assetController.js for SharePoint mode.
// Same routes and response shapes; data lives in SharePoint lists.
// Changes from the server version (depreciation now reaches the books):
//   • asset codes use the existing Fixed Asset number series (FA-00001)
//   • the schedule is monthly from the month after purchase. Straight line
//     spreads cost - salvage evenly (the last month takes the rounding);
//     declining balance uses the annual rate (default 2 ÷ life, "double
//     declining") and switches to straight line when that is more, so the
//     asset reaches its salvage value at the end of its life
//   • posting depreciation writes a journal entry: debit the depreciation
//     expense account, credit accumulated depreciation (by category, e.g.
//     Vehicles → 6540 / 1224). Months are posted in order: posting a month
//     also posts any earlier unposted months; future months cannot be posted
//   • "Run Depreciation" for all assets posts every unposted month up to the
//     chosen one in one journal entry
//   • editing cost, salvage, life or method rebuilds the unposted months from
//     the book value after the last posted month
//   • disposal books the sale: proceeds to Cash in Hand, the cost and its
//     accumulated depreciation out, the difference to Miscellaneous Income
//     (gain) or Miscellaneous Expenses (loss); unposted months are dropped.
//     It is a Finance step (it writes to the ledger)
//   • upcoming depreciation includes the asset id, so its Post button works
//   • the maintenance log works (the server database had no table for it)
import { ok, created, fail, paginate, like, num, round2, byId, nowIso, today } from '../core';
import { writeJournal, accountIdByCode } from './ledger';

const safeAll = (db, table, where) => db.all(table, where).catch(() => []);
const posted = (r) => num(r.is_posted) === 1;

// Ledger accounts per category: [cost, accumulated depreciation, expense]
const ACCOUNTS = {
  'Land & Building': ['1211', '1221', '6510'],
  'Furniture & Fixtures': ['1212', '1222', '6520'],
  'Office Equipment': ['1212', '1222', '6520'],
  'Computer & IT Equipment': ['1213', '1223', '6530'],
  'Communication Equipment': ['1213', '1223', '6530'],
  Vehicles: ['1214', '1224', '6540'],
};
const DEFAULT_ACCOUNTS = ['1215', '1225', '6550']; // Plant & Machinery
export const accountCodes = (category) => ACCOUNTS[category] || DEFAULT_ACCOUNTS;

// 'YYYY-MM-01' n months after the month of a date
function monthStart(date, n = 0) {
  const [y, m] = String(date).slice(0, 7).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}
const thisMonth = () => monthStart(today());
const monthsDiff = (a, b) => {
  const [ya, ma] = String(a).slice(0, 7).split('-').map(Number);
  const [yb, mb] = String(b).slice(0, 7).split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
};

// Annual rate in % (straight line 1 ÷ life; declining 2 ÷ life unless given)
function annualRate(method, life, rate) {
  if (method === 'straight_line') return life ? round2(100 / life) : 0;
  return num(rate) > 0 ? num(rate) : (life ? round2(200 / life) : 0);
}

// Monthly schedule from a starting book value over the months left
export function buildSchedule({ nbv, salvage, months, method, rate, firstPeriod, accumulated = 0 }) {
  const rows = [];
  let value = round2(nbv), accum = round2(accumulated);
  const floor = round2(salvage);
  if (value - floor <= 0.005 || months <= 0) return rows;
  const even = round2((value - floor) / months);
  for (let i = 0; i < months; i++) {
    const left = months - i;
    let amt;
    if (left === 1) amt = value - floor;
    else if (method === 'straight_line') amt = even;
    else amt = Math.max(value * (num(rate) / 100 / 12), (value - floor) / left);
    amt = round2(Math.min(amt, value - floor));
    if (amt <= 0.005) break;
    accum = round2(accum + amt);
    value = round2(value - amt);
    rows.push({ period_date: monthStart(firstPeriod, i), depreciation_amount: amt, accumulated_depreciation: accum, net_book_value: value });
  }
  return rows;
}

const fullSchedule = (a) => buildSchedule({
  nbv: num(a.purchase_cost), salvage: num(a.salvage_value), months: Math.round(num(a.useful_life_years) * 12),
  method: a.depreciation_method, rate: a.depreciation_rate, firstPeriod: monthStart(a.purchase_date, 1),
});

async function scheduleOf(db, assetId) {
  return (await db.all('asset_depreciation_schedule', { asset_id: assetId }))
    .sort((a, b) => String(a.period_date).localeCompare(String(b.period_date)));
}

async function insertSchedule(db, assetId, rows) {
  for (const r of rows) await db.insert('asset_depreciation_schedule', { asset_id: assetId, ...r, is_posted: 0 });
}

// Assets made before 2.8 (Finance → Fixed Assets) have no schedule yet
async function ensureSchedule(db, asset) {
  const rows = await scheduleOf(db, asset.id);
  if (rows.length || asset.status === 'disposed' || !asset.purchase_date || !num(asset.useful_life_years)) return rows;
  await insertSchedule(db, asset.id, fullSchedule(asset));
  return scheduleOf(db, asset.id);
}

async function loadAsset(db, id) {
  const a = await db.get('fixed_assets', num(id));
  if (!a) fail(404, 'Asset not found');
  return a;
}

function readForm(body, current = {}) {
  const v = { ...current, ...body };
  const life = num(v.useful_life_years);
  const method = v.depreciation_method === 'declining_balance' ? 'declining_balance' : 'straight_line';
  const out = {
    asset_name: String(v.asset_name || '').trim(), asset_category: v.asset_category || null, asset_type: v.asset_type || 'tangible',
    purchase_date: v.purchase_date ? String(v.purchase_date).slice(0, 10) : null, purchase_cost: round2(num(v.purchase_cost)),
    salvage_value: round2(num(v.salvage_value)), useful_life_years: life, depreciation_method: method,
    depreciation_rate: annualRate(method, life, method === 'declining_balance' ? v.depreciation_rate : 0),
    location: v.location || null, department: v.department || null, assigned_to: v.assigned_to || null,
    serial_no: v.serial_no || null, warranty_expiry: v.warranty_expiry || null, purchase_ref: v.purchase_ref || null,
    supplier_id: num(v.supplier_id) || null, notes: v.notes || null,
  };
  if (!out.asset_name || !out.purchase_date || !(out.purchase_cost > 0) || !(life > 0)) fail(400, 'Asset name, purchase date, cost and useful life are required');
  if (life > 100) fail(400, 'Useful life cannot be more than 100 years');
  if (out.salvage_value < 0 || out.salvage_value >= out.purchase_cost) fail(400, 'Salvage value must be less than the purchase cost');
  return out;
}

// ── Stats ───────────────────────────────────────────────────────────────────
async function getStats({ db }) {
  const [assets, schedule] = await Promise.all([db.all('fixed_assets'), db.all('asset_depreciation_schedule')]);
  const t = today(), soon = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const summary = {
    total_assets: assets.length,
    total_cost: round2(assets.reduce((s, a) => s + num(a.purchase_cost), 0)),
    total_accum_dep: round2(assets.reduce((s, a) => s + num(a.accumulated_depreciation), 0)),
    total_nbv: round2(assets.filter((a) => a.status !== 'disposed').reduce((s, a) => s + num(a.net_book_value), 0)),
    active_count: assets.filter((a) => a.status === 'active').length,
    disposed_count: assets.filter((a) => a.status === 'disposed').length,
    fully_dep_count: assets.filter((a) => a.status === 'fully_depreciated').length,
    warranty_expiring: assets.filter((a) => a.status !== 'disposed' && a.warranty_expiry && a.warranty_expiry >= t && a.warranty_expiry <= soon).length,
  };
  const cats = new Map();
  for (const a of assets.filter((x) => x.status !== 'disposed')) {
    const c = cats.get(a.asset_category) || { asset_category: a.asset_category, count: 0, nbv: 0 };
    c.count++; c.nbv = round2(c.nbv + num(a.net_book_value));
    cats.set(a.asset_category, c);
  }
  const by_category = [...cats.values()].sort((a, b) => b.nbv - a.nbv).slice(0, 8);
  const A = byId(assets);
  const until = monthStart(t, 1);
  const upcoming_depreciation = schedule
    .filter((r) => !posted(r) && r.period_date <= until && A.get(r.asset_id)?.status === 'active')
    .sort((a, b) => String(a.period_date).localeCompare(String(b.period_date)) || a.asset_id - b.asset_id)
    .slice(0, 50)
    .map((r) => ({ asset_id: r.asset_id, asset_code: A.get(r.asset_id).asset_code, asset_name: A.get(r.asset_id).asset_name, period_date: r.period_date, depreciation_amount: r.depreciation_amount, net_book_value: r.net_book_value }));
  return ok({ summary, by_category, upcoming_depreciation });
}

// ── Register ────────────────────────────────────────────────────────────────
async function getAssets({ db, query = {} }) {
  const { search = '', status = '', category = '', page = 1, limit = 20 } = query;
  const [assets, suppliers] = await Promise.all([db.all('fixed_assets'), safeAll(db, 'suppliers')]);
  const S = byId(suppliers);
  const t = today();
  const rows = assets
    .filter((a) => !search || like(a.asset_code, search) || like(a.asset_name, search) || like(a.serial_no, search))
    .filter((a) => !status || a.status === status)
    .filter((a) => !category || a.asset_category === category)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id)
    .map((a) => ({
      ...a, supplier_name: S.get(a.supplier_id)?.company_name || null,
      age_months: a.purchase_date ? Math.max(0, monthsDiff(a.purchase_date, t) - (t.slice(8) < String(a.purchase_date).slice(8, 10) ? 1 : 0)) : null,
      dep_pct: num(a.purchase_cost) ? Math.round((num(a.accumulated_depreciation) / num(a.purchase_cost)) * 1000) / 10 : 0,
    }));
  return ok(paginate(rows, page, limit));
}

async function getAssetById({ db, params }) {
  const asset = await loadAsset(db, params.id);
  const [schedule, maintenance, supplier] = await Promise.all([
    ensureSchedule(db, asset),
    db.all('asset_maintenance', { asset_id: asset.id }),
    asset.supplier_id ? db.get('suppliers', asset.supplier_id).catch(() => null) : null,
  ]);
  maintenance.sort((a, b) => String(b.maintenance_date).localeCompare(String(a.maintenance_date)) || b.id - a.id);
  return ok({ ...asset, supplier_name: supplier?.company_name || null, schedule, maintenance });
}

async function createAsset({ db, user, body }) {
  const f = readForm(body);
  const asset_code = await db.docNumber('FIXED_ASSET');
  const row = await db.insert('fixed_assets', {
    asset_code, ...f, accumulated_depreciation: 0, net_book_value: f.purchase_cost, status: 'active',
    created_by: user.id, created_at: nowIso(), updated_at: nowIso(),
  });
  await insertSchedule(db, row.id, fullSchedule(row));
  await db.audit(user, { action: 'CREATE', module: 'ASSET_REG', recordId: row.id, newValues: { asset_code, asset_name: f.asset_name, purchase_cost: f.purchase_cost } });
  return created(ok({ id: row.id, asset_code }, 'Asset created with depreciation schedule'));
}

async function updateAsset({ db, user, params, body }) {
  const asset = await loadAsset(db, params.id);
  if (asset.status === 'disposed') fail(400, 'Cannot edit a disposed asset');
  const f = readForm(body, asset);
  const rows = await scheduleOf(db, asset.id);
  const done = rows.filter(posted);
  const last = done[done.length - 1];
  const accum = round2(num(asset.accumulated_depreciation));
  if (done.length && f.purchase_date !== asset.purchase_date) fail(400, 'The purchase date cannot change once depreciation has been posted');
  if (f.purchase_cost - accum < f.salvage_value - 0.005) fail(400, `Cost less salvage value cannot be below the depreciation already posted (AED ${accum.toFixed(2)})`);
  const changed = ['purchase_cost', 'salvage_value', 'useful_life_years', 'depreciation_method', 'depreciation_rate', 'purchase_date']
    .some((k) => String(f[k] ?? '') !== String(asset[k] ?? ''));
  const patch = { ...f, updated_at: nowIso() };
  if (changed || !rows.length) {
    for (const r of rows.filter((x) => !posted(x))) await db.remove('asset_depreciation_schedule', r.id);
    const nbv = round2(f.purchase_cost - accum);
    const monthsLeft = Math.round(f.useful_life_years * 12) - done.length;
    await insertSchedule(db, asset.id, buildSchedule({
      nbv, salvage: f.salvage_value, months: monthsLeft, method: f.depreciation_method, rate: f.depreciation_rate,
      firstPeriod: last ? monthStart(last.period_date, 1) : monthStart(f.purchase_date, 1), accumulated: accum,
    }));
    patch.net_book_value = nbv;
    patch.status = nbv <= f.salvage_value + 0.005 && done.length ? 'fully_depreciated' : 'active';
  }
  await db.update('fixed_assets', asset.id, patch);
  await db.audit(user, { action: 'UPDATE', module: 'ASSET_REG', recordId: asset.id, oldValues: { purchase_cost: asset.purchase_cost, useful_life_years: asset.useful_life_years }, newValues: { purchase_cost: f.purchase_cost, useful_life_years: f.useful_life_years } });
  return ok(null, changed ? 'Asset updated; depreciation schedule rebuilt' : 'Asset updated');
}

async function deleteAsset({ db, user, params }) {
  const asset = await loadAsset(db, params.id);
  const rows = await scheduleOf(db, asset.id);
  if (rows.some(posted) || num(asset.accumulated_depreciation) > 0) fail(400, 'Cannot delete asset with posted depreciation. Use Dispose instead.');
  if (asset.disposal_journal_id) fail(400, 'Cannot delete an asset whose disposal is in the books.');
  await db.removeWhere('asset_depreciation_schedule', { asset_id: asset.id });
  await db.removeWhere('asset_maintenance', { asset_id: asset.id });
  await db.remove('fixed_assets', asset.id);
  await db.audit(user, { action: 'DELETE', module: 'ASSET_REG', recordId: asset.id, oldValues: { asset_code: asset.asset_code } });
  return ok(null, 'Asset deleted');
}

// ── Depreciation ────────────────────────────────────────────────────────────
function checkPeriod(period) {
  if (!/^\d{4}-\d{2}$/.test(String(period || ''))) fail(400, 'Period (YYYY-MM) is required');
  const date = `${period}-01`;
  if (date > thisMonth()) fail(400, `${period} has not started yet: depreciation can be posted up to ${thisMonth().slice(0, 7)}`);
  return date;
}

async function accountsFor(db, asset) {
  const [, accCode, expCode] = accountCodes(asset.asset_category);
  const accumId = num(asset.coa_accumulated_account_id) || await accountIdByCode(db, accCode);
  const expenseId = num(asset.coa_depreciation_account_id) || await accountIdByCode(db, expCode);
  if (!accumId || !expenseId) fail(400, `Accounts ${expCode} and ${accCode} are missing from the chart of accounts.`);
  return { accumId, expenseId };
}

// Post the given schedule rows of several assets as one journal entry
async function postRows(db, user, items, { description, entryDate, referenceNo, referenceId }) {
  const totals = new Map();
  for (const { asset, rows } of items) {
    const { accumId, expenseId } = await accountsFor(db, asset);
    const amt = round2(rows.reduce((s, r) => s + num(r.depreciation_amount), 0));
    for (const [id, side] of [[expenseId, 'debit_amount'], [accumId, 'credit_amount']]) {
      const cur = totals.get(`${id}:${side}`) || { account_id: id, debit_amount: 0, credit_amount: 0 };
      cur[side] = round2(cur[side] + amt);
      totals.set(`${id}:${side}`, cur);
    }
  }
  const lines = [...totals.values()].sort((a, b) => b.debit_amount - a.debit_amount)
    .map((l) => ({ ...l, description: l.debit_amount ? 'Depreciation expense' : 'Accumulated depreciation' }));
  const journal = await writeJournal(db, user, {
    entry_date: entryDate, entry_type: 'depreciation', reference_type: 'fixed_asset', reference_id: referenceId || null,
    reference_no: referenceNo, description, status: 'posted', lines,
  });
  for (const { asset, rows } of items) {
    for (const r of rows) await db.update('asset_depreciation_schedule', r.id, { is_posted: 1, journal_entry_id: journal.id, posted_by: user.id, posted_at: nowIso() });
    const last = rows[rows.length - 1];
    const accum = round2(num(asset.accumulated_depreciation) + rows.reduce((s, r) => s + num(r.depreciation_amount), 0));
    const nbv = round2(num(asset.purchase_cost) - accum);
    const remaining = (await scheduleOf(db, asset.id)).some((r) => !posted(r) && r.period_date > last.period_date);
    await db.update('fixed_assets', asset.id, {
      accumulated_depreciation: accum, net_book_value: nbv,
      status: !remaining || nbv <= num(asset.salvage_value) + 0.01 ? 'fully_depreciated' : 'active', updated_at: nowIso(),
    });
  }
  return journal;
}

const lastDay = (periodDate) => {
  const d = new Date(Date.UTC(Number(periodDate.slice(0, 4)), Number(periodDate.slice(5, 7)), 0));
  return d.toISOString().slice(0, 10);
};
const entryDateFor = (periodDate) => (lastDay(periodDate) < today() ? lastDay(periodDate) : today());

async function runDepreciation({ db, user, params, body = {} }) {
  const periodDate = checkPeriod(body.period);
  const asset = await loadAsset(db, params.id);
  if (asset.status !== 'active') fail(400, 'Only active assets can be depreciated');
  const rows = await ensureSchedule(db, asset);
  const sched = rows.find((r) => r.period_date === periodDate);
  if (!sched) fail(404, `No depreciation schedule found for period ${body.period}`);
  if (posted(sched)) fail(400, 'Depreciation already posted for this period');
  const due = rows.filter((r) => !posted(r) && r.period_date <= periodDate);
  const journal = await postRows(db, user, [{ asset, rows: due }], {
    description: `Depreciation ${asset.asset_code} ${asset.asset_name} up to ${body.period}`,
    entryDate: entryDateFor(periodDate), referenceNo: asset.asset_code, referenceId: asset.id,
  });
  const after = await db.get('fixed_assets', asset.id);
  const amount = round2(due.reduce((s, r) => s + num(r.depreciation_amount), 0));
  const months = due.length > 1 ? ` (${due.length} months, from ${due[0].period_date.slice(0, 7)})` : '';
  return ok({
    depreciation_amount: amount, accumulated_depreciation: after.accumulated_depreciation, net_book_value: after.net_book_value,
    status: after.status, journal_entry_id: journal.id, entry_no: journal.entry_no, periods: due.length,
  }, `Depreciation posted for ${body.period}${months}: AED ${amount.toFixed(2)}, journal ${journal.entry_no}`);
}

async function runBulkDepreciation({ db, user, body = {} }) {
  const periodDate = checkPeriod(body.period);
  const assets = (await db.all('fixed_assets', { status: 'active' })).sort((a, b) => String(a.asset_code).localeCompare(String(b.asset_code)));
  const items = [];
  let skipped = 0;
  for (const asset of assets) {
    const rows = (await ensureSchedule(db, asset)).filter((r) => !posted(r) && r.period_date <= periodDate);
    if (rows.length) items.push({ asset, rows }); else skipped++;
  }
  if (!items.length) return ok({ posted: 0, skipped, total: assets.length, periods: 0 }, `Nothing to post up to ${body.period}: all active assets are up to date`);
  const journal = await postRows(db, user, items, {
    description: `Depreciation of fixed assets up to ${body.period}`, entryDate: entryDateFor(periodDate), referenceNo: `DEP-${body.period}`,
  });
  const periods = items.reduce((s, i) => s + i.rows.length, 0);
  const amount = round2(items.reduce((s, i) => s + i.rows.reduce((t, r) => t + num(r.depreciation_amount), 0), 0));
  return ok({ posted: items.length, skipped, total: assets.length, periods, amount, journal_entry_id: journal.id, entry_no: journal.entry_no },
    `Depreciation posted up to ${body.period}: ${items.length} assets, AED ${amount.toFixed(2)}, journal ${journal.entry_no}`);
}

// ── Disposal ────────────────────────────────────────────────────────────────
async function disposeAsset({ db, user, params, body = {} }) {
  const { disposal_date, disposal_reason } = body;
  if (!disposal_date) fail(400, 'Disposal date is required');
  if (disposal_date > today()) fail(400, 'The disposal date cannot be in the future');
  const proceeds = round2(num(body.disposal_amount));
  if (proceeds < 0) fail(400, 'The sale amount cannot be negative');
  const asset = await loadAsset(db, params.id);
  if (asset.status === 'disposed') fail(400, 'Asset already disposed');
  if (asset.purchase_date && disposal_date < asset.purchase_date) fail(400, 'The disposal date is before the purchase date');
  const rows = await scheduleOf(db, asset.id);
  const lastPosted = rows.filter(posted).pop();
  if (lastPosted && disposal_date < lastPosted.period_date) fail(400, `Depreciation is posted up to ${lastPosted.period_date.slice(0, 7)}: the disposal date cannot be earlier`);

  const cost = round2(num(asset.purchase_cost));
  const accum = round2(num(asset.accumulated_depreciation));
  const nbv = round2(cost - accum);
  const gain = round2(proceeds - nbv);
  const [costCode, accCode] = accountCodes(asset.asset_category);
  const ids = {
    cost: num(asset.coa_asset_account_id) || await accountIdByCode(db, costCode),
    accum: num(asset.coa_accumulated_account_id) || await accountIdByCode(db, accCode),
    cash: await accountIdByCode(db, '1112'), income: await accountIdByCode(db, '4240'), expense: await accountIdByCode(db, '6660'),
  };
  if (Object.values(ids).some((v) => !v)) fail(400, `Accounts ${costCode}, ${accCode}, 1112, 4240 and 6660 are needed in the chart of accounts.`);
  const lines = [
    { account_id: ids.accum, description: 'Accumulated depreciation written off', debit_amount: accum, credit_amount: 0 },
    { account_id: ids.cash, description: 'Sale proceeds', debit_amount: proceeds, credit_amount: 0 },
    { account_id: ids.expense, description: 'Loss on disposal', debit_amount: gain < 0 ? -gain : 0, credit_amount: 0 },
    { account_id: ids.cost, description: 'Asset cost written off', debit_amount: 0, credit_amount: cost },
    { account_id: ids.income, description: 'Gain on disposal', debit_amount: 0, credit_amount: gain > 0 ? gain : 0 },
  ].filter((l) => l.debit_amount > 0.001 || l.credit_amount > 0.001);
  const journal = await writeJournal(db, user, {
    entry_date: disposal_date, entry_type: 'asset_disposal', reference_type: 'fixed_asset', reference_id: asset.id, reference_no: asset.asset_code,
    description: `Disposal of ${asset.asset_code} ${asset.asset_name}${disposal_reason ? `: ${disposal_reason}` : ''}`, status: 'posted', lines,
  });
  for (const r of rows.filter((x) => !posted(x))) await db.remove('asset_depreciation_schedule', r.id);
  await db.update('fixed_assets', asset.id, {
    status: 'disposed', disposal_date, disposal_amount: proceeds, disposal_reason: disposal_reason || 'Disposed',
    disposal_gain_loss: gain, disposal_journal_id: journal.id, net_book_value: 0, updated_at: nowIso(),
  });
  await db.audit(user, { action: 'DISPOSE', module: 'ASSET_REG', recordId: asset.id, newValues: { disposal_date, proceeds, gain } });
  const result = gain > 0 ? `gain AED ${gain.toFixed(2)}` : gain < 0 ? `loss AED ${(-gain).toFixed(2)}` : 'no gain or loss';
  return ok({ book_value: nbv, proceeds, gain_loss: gain, journal_entry_id: journal.id, entry_no: journal.entry_no }, `Asset disposed: ${result}, journal ${journal.entry_no}`);
}

// ── Maintenance ─────────────────────────────────────────────────────────────
const MAINT_TYPES = ['preventive', 'corrective', 'inspection', 'calibration'];
const MAINT_STATUSES = ['completed', 'scheduled', 'in_progress', 'cancelled'];

async function getMaintenance({ db, params }) {
  await loadAsset(db, params.id);
  const rows = await db.all('asset_maintenance', { asset_id: num(params.id) });
  return ok(rows.sort((a, b) => String(b.maintenance_date).localeCompare(String(a.maintenance_date)) || b.id - a.id));
}

async function addMaintenance({ db, user, params, body = {} }) {
  const asset = await loadAsset(db, params.id);
  if (asset.status === 'disposed') fail(400, 'This asset has been disposed');
  const { maintenance_date, maintenance_type, description, cost, performed_by, vendor, next_due_date, status, notes } = body;
  if (!maintenance_date) fail(400, 'Maintenance date is required');
  if (num(cost) < 0) fail(400, 'The cost cannot be negative');
  if (next_due_date && next_due_date < maintenance_date) fail(400, 'The next due date is before the maintenance date');
  const row = await db.insert('asset_maintenance', {
    asset_id: asset.id, maintenance_date, maintenance_type: MAINT_TYPES.includes(maintenance_type) ? maintenance_type : 'preventive',
    description: description || null, cost: round2(num(cost)), performed_by: performed_by || null, vendor: vendor || null,
    next_due_date: next_due_date || null, status: MAINT_STATUSES.includes(status) ? status : 'completed', notes: notes || null,
    created_by: user.id, created_at: nowIso(),
  });
  return created(ok({ id: row.id }, 'Maintenance record added'));
}

async function deleteMaintenance({ db, params }) {
  const row = await db.get('asset_maintenance', num(params.mid));
  if (!row || num(row.asset_id) !== num(params.id)) fail(404, 'Maintenance record not found');
  await db.remove('asset_maintenance', row.id);
  return ok(null, 'Maintenance record deleted');
}

// ── Reports ─────────────────────────────────────────────────────────────────
async function getDepreciationReport({ db, query = {} }) {
  const year = String(parseInt(query.year, 10) || new Date().getFullYear());
  const [assets, schedule] = await Promise.all([db.all('fixed_assets'), db.all('asset_depreciation_schedule')]);
  const per = new Map();
  for (const r of schedule) {
    const p = per.get(r.asset_id) || { year_depreciation: 0, posted_periods: 0, total_periods: 0 };
    p.total_periods++;
    if (posted(r)) {
      p.posted_periods++;
      if (String(r.period_date).startsWith(year)) p.year_depreciation = round2(p.year_depreciation + num(r.depreciation_amount));
    }
    per.set(r.asset_id, p);
  }
  const rows = assets
    .sort((a, b) => String(a.asset_category || '').localeCompare(String(b.asset_category || '')) || String(a.asset_name).localeCompare(String(b.asset_name)))
    .map((a) => ({
      id: a.id, asset_code: a.asset_code, asset_name: a.asset_name, asset_category: a.asset_category, purchase_cost: a.purchase_cost,
      salvage_value: a.salvage_value, useful_life_years: a.useful_life_years, depreciation_method: a.depreciation_method,
      accumulated_depreciation: a.accumulated_depreciation, net_book_value: a.net_book_value, status: a.status,
      ...(per.get(a.id) || { year_depreciation: 0, posted_periods: 0, total_periods: 0 }),
    }));
  return ok({ data: rows, year: Number(year) });
}

async function getCategories({ db }) {
  const cats = new Map();
  for (const a of await db.all('fixed_assets')) {
    if (!a.asset_category) continue;
    const c = cats.get(a.asset_category) || { category: a.asset_category, count: 0, nbv: 0 };
    c.count++; c.nbv = round2(c.nbv + num(a.net_book_value));
    cats.set(a.asset_category, c);
  }
  return ok([...cats.values()].sort((a, b) => a.category.localeCompare(b.category)));
}

export default {
  getStats, getAssets, getAssetById, createAsset, updateAsset, deleteAsset,
  runDepreciation, runBulkDepreciation, disposeAsset,
  getMaintenance, addMaintenance, deleteMaintenance,
  getDepreciationReport, getCategories,
};
