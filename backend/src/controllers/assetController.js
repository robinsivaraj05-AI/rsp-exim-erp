const { pool } = require('../config/database');
const { successResponse, errorResponse } = require('../utils/helpers');

// ── Helpers ────────────────────────────────────────────────────────────────────

function generateDocNumber(prefix, count) {
  return `${prefix}-${String(count + 1).padStart(5, '0')}`;
}

function buildDepreciationSchedule(asset) {
  const cost      = parseFloat(asset.purchase_cost || 0);
  const salvage   = parseFloat(asset.salvage_value  || 0);
  const years     = parseInt(asset.useful_life_years || 1);
  const method    = asset.depreciation_method || 'straight_line';
  const rate      = parseFloat(asset.depreciation_rate || 0) / 100;
  const months    = years * 12;

  if (cost <= salvage || months <= 0) return [];

  const start = new Date(asset.purchase_date);
  start.setDate(1);
  start.setMonth(start.getMonth() + 1);

  const rows = [];
  let nbv = cost;
  let accum = 0;

  for (let i = 0; i < months; i++) {
    const d = new Date(start);
    d.setMonth(start.getMonth() + i);

    let depAmt = 0;
    if (method === 'straight_line') {
      depAmt = (cost - salvage) / months;
    } else {
      const r = rate > 0 ? rate / 12 : (1 / months);
      depAmt = nbv * r;
    }

    depAmt = Math.min(depAmt, nbv - salvage);
    if (depAmt <= 0.005) break;

    accum += depAmt;
    nbv   -= depAmt;

    rows.push({
      period_date:              d.toISOString().slice(0, 10),
      depreciation_amount:      Math.round(depAmt * 100) / 100,
      accumulated_depreciation: Math.round(accum  * 100) / 100,
      net_book_value:           Math.round(nbv    * 100) / 100,
    });
  }
  return rows;
}

// ── Stats ──────────────────────────────────────────────────────────────────────

exports.getStats = async (req, res) => {
  try {
    const [[s]] = await pool.query(`
      SELECT
        COUNT(*) AS total_assets,
        SUM(purchase_cost) AS total_cost,
        SUM(accumulated_depreciation) AS total_accum_dep,
        SUM(net_book_value) AS total_nbv,
        SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active_count,
        SUM(CASE WHEN status='disposed' THEN 1 ELSE 0 END) AS disposed_count,
        SUM(CASE WHEN status='fully_depreciated' THEN 1 ELSE 0 END) AS fully_dep_count,
        SUM(CASE WHEN warranty_expiry IS NOT NULL AND warranty_expiry BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 90 DAY) THEN 1 ELSE 0 END) AS warranty_expiring
      FROM fixed_assets WHERE status != 'disposed' OR status = 'disposed'
    `);
    const [byCategory] = await pool.query(`
      SELECT asset_category, COUNT(*) AS count, SUM(net_book_value) AS nbv
      FROM fixed_assets GROUP BY asset_category ORDER BY nbv DESC LIMIT 8
    `);
    const [upcoming] = await pool.query(`
      SELECT fa.asset_code, fa.asset_name, ads.period_date, ads.depreciation_amount, ads.net_book_value
      FROM asset_depreciation_schedule ads
      JOIN fixed_assets fa ON fa.id = ads.asset_id
      WHERE ads.is_posted = 0 AND ads.period_date <= DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 1 MONTH),'%Y-%m-01')
        AND fa.status = 'active'
      ORDER BY ads.period_date ASC LIMIT 10
    `);
    res.json(successResponse({ summary: s, by_category: byCategory, upcoming_depreciation: upcoming }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── List Assets ────────────────────────────────────────────────────────────────

exports.getAssets = async (req, res) => {
  try {
    const { search = '', status = '', category = '', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const where = []; const params = [];
    if (search)   { where.push('(fa.asset_code LIKE ? OR fa.asset_name LIKE ? OR fa.serial_no LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    if (status)   { where.push('fa.status = ?');        params.push(status); }
    if (category) { where.push('fa.asset_category = ?'); params.push(category); }
    const wc = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM fixed_assets fa ${wc}`, params);
    const [rows] = await pool.query(
      `SELECT fa.*, s.company_name AS supplier_name,
              TIMESTAMPDIFF(MONTH, fa.purchase_date, CURDATE()) AS age_months,
              ROUND((fa.accumulated_depreciation / NULLIF(fa.purchase_cost,0)) * 100, 1) AS dep_pct
       FROM fixed_assets fa
       LEFT JOIN suppliers s ON s.id = fa.supplier_id
       ${wc} ORDER BY fa.created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );
    const totalPages = Math.ceil(total / parseInt(limit));
    res.json(successResponse({ data: rows, pagination: { total, page: parseInt(page), limit: parseInt(limit), totalPages } }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Get Asset by ID ────────────────────────────────────────────────────────────

exports.getAssetById = async (req, res) => {
  try {
    const [[asset]] = await pool.query(
      `SELECT fa.*, s.company_name AS supplier_name
       FROM fixed_assets fa LEFT JOIN suppliers s ON s.id = fa.supplier_id
       WHERE fa.id = ?`, [req.params.id]
    );
    if (!asset) return res.status(404).json(errorResponse('Asset not found'));
    const [schedule] = await pool.query(
      `SELECT * FROM asset_depreciation_schedule WHERE asset_id = ? ORDER BY period_date ASC`,
      [req.params.id]
    );
    const [maintenance] = await pool.query(
      `SELECT * FROM asset_maintenance WHERE asset_id = ? ORDER BY maintenance_date DESC`,
      [req.params.id]
    );
    res.json(successResponse({ ...asset, schedule, maintenance }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Create Asset ───────────────────────────────────────────────────────────────

exports.createAsset = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const {
      asset_name, asset_category, asset_type = 'tangible',
      purchase_date, purchase_cost, salvage_value = 0,
      useful_life_years, depreciation_method = 'straight_line', depreciation_rate,
      location, department, assigned_to, serial_no, warranty_expiry,
      purchase_ref, supplier_id, notes,
      coa_asset_account_id, coa_depreciation_account_id, coa_accumulated_account_id,
    } = req.body;

    if (!asset_name || !purchase_date || !purchase_cost || !useful_life_years)
      return res.status(400).json(errorResponse('Asset name, purchase date, cost and useful life are required'));

    const [[{ cnt }]] = await conn.query('SELECT COUNT(*) AS cnt FROM fixed_assets');
    const asset_code = generateDocNumber('AST', cnt);

    const nbv = parseFloat(purchase_cost);
    const [result] = await conn.query(
      `INSERT INTO fixed_assets (asset_code, asset_name, asset_category, asset_type,
        purchase_date, purchase_cost, salvage_value, useful_life_years,
        depreciation_method, depreciation_rate, accumulated_depreciation, net_book_value,
        location, department, assigned_to, serial_no, warranty_expiry, purchase_ref,
        supplier_id, notes, coa_asset_account_id, coa_depreciation_account_id,
        coa_accumulated_account_id, status, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?,?,?,?,?,  'active',?)`,
      [asset_code, asset_name, asset_category || null, asset_type,
       purchase_date, parseFloat(purchase_cost), parseFloat(salvage_value), parseInt(useful_life_years),
       depreciation_method, depreciation_rate ? parseFloat(depreciation_rate) : null, nbv,
       location || null, department || null, assigned_to || null,
       serial_no || null, warranty_expiry || null, purchase_ref || null,
       supplier_id || null, notes || null,
       coa_asset_account_id || null, coa_depreciation_account_id || null,
       coa_accumulated_account_id || null, req.user.id]
    );
    const assetId = result.insertId;

    // Generate full depreciation schedule
    const schedule = buildDepreciationSchedule({
      purchase_date, purchase_cost, salvage_value, useful_life_years,
      depreciation_method, depreciation_rate,
    });
    for (const row of schedule) {
      await conn.query(
        `INSERT INTO asset_depreciation_schedule (asset_id, period_date, depreciation_amount, accumulated_depreciation, net_book_value, is_posted)
         VALUES (?,?,?,?,?,0)`,
        [assetId, row.period_date, row.depreciation_amount, row.accumulated_depreciation, row.net_book_value]
      );
    }

    await conn.commit();
    res.status(201).json(successResponse({ id: assetId, asset_code }, 'Asset created with depreciation schedule'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ── Update Asset ───────────────────────────────────────────────────────────────

exports.updateAsset = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[asset]] = await conn.query('SELECT * FROM fixed_assets WHERE id = ?', [req.params.id]);
    if (!asset) return res.status(404).json(errorResponse('Asset not found'));
    if (asset.status === 'disposed') return res.status(400).json(errorResponse('Cannot edit a disposed asset'));

    const {
      asset_name, asset_category, asset_type,
      purchase_date, purchase_cost, salvage_value,
      useful_life_years, depreciation_method, depreciation_rate,
      location, department, assigned_to, serial_no, warranty_expiry,
      purchase_ref, supplier_id, notes,
    } = req.body;

    // If financial params changed, regenerate schedule (only unposted rows)
    const financialChanged = (
      parseFloat(purchase_cost) !== parseFloat(asset.purchase_cost) ||
      parseFloat(salvage_value)  !== parseFloat(asset.salvage_value)  ||
      parseInt(useful_life_years) !== parseInt(asset.useful_life_years) ||
      depreciation_method !== asset.depreciation_method
    );

    await conn.query(
      `UPDATE fixed_assets SET asset_name=?, asset_category=?, asset_type=?,
        purchase_date=?, purchase_cost=?, salvage_value=?, useful_life_years=?,
        depreciation_method=?, depreciation_rate=?,
        location=?, department=?, assigned_to=?, serial_no=?, warranty_expiry=?,
        purchase_ref=?, supplier_id=?, notes=?
       WHERE id=?`,
      [asset_name, asset_category || null, asset_type || asset.asset_type,
       purchase_date, parseFloat(purchase_cost), parseFloat(salvage_value || 0), parseInt(useful_life_years),
       depreciation_method, depreciation_rate ? parseFloat(depreciation_rate) : null,
       location || null, department || null, assigned_to || null,
       serial_no || null, warranty_expiry || null, purchase_ref || null,
       supplier_id || null, notes || null, req.params.id]
    );

    if (financialChanged) {
      await conn.query('DELETE FROM asset_depreciation_schedule WHERE asset_id = ? AND is_posted = 0', [req.params.id]);
      const [[{ accum }]] = await conn.query(
        'SELECT COALESCE(MAX(accumulated_depreciation),0) AS accum FROM asset_depreciation_schedule WHERE asset_id = ? AND is_posted = 1',
        [req.params.id]
      );
      const [[{ last_nbv }]] = await conn.query(
        'SELECT COALESCE(MIN(net_book_value), ?) AS last_nbv FROM asset_depreciation_schedule WHERE asset_id = ? AND is_posted = 1',
        [purchase_cost, req.params.id]
      );
      const [[{ last_period }]] = await conn.query(
        'SELECT MAX(period_date) AS last_period FROM asset_depreciation_schedule WHERE asset_id = ? AND is_posted = 1',
        [req.params.id]
      );

      const newSchedule = buildDepreciationSchedule({
        purchase_date: last_period ? new Date(last_period).toISOString().slice(0,10) : purchase_date,
        purchase_cost: last_nbv,
        salvage_value: salvage_value || 0,
        useful_life_years: Math.max(1, parseInt(useful_life_years) - Math.round(parseFloat(accum) / ((parseFloat(purchase_cost) - parseFloat(salvage_value || 0)) / (parseInt(useful_life_years) * 12)) / 12)),
        depreciation_method,
        depreciation_rate,
      });

      for (const row of newSchedule) {
        await conn.query(
          `INSERT INTO asset_depreciation_schedule (asset_id, period_date, depreciation_amount, accumulated_depreciation, net_book_value, is_posted)
           VALUES (?,?,?,?,?,0)`,
          [req.params.id, row.period_date,
           row.depreciation_amount,
           parseFloat(accum) + row.accumulated_depreciation,
           row.net_book_value]
        );
      }
      await conn.query('UPDATE fixed_assets SET net_book_value=? WHERE id=?', [last_nbv, req.params.id]);
    }

    await conn.commit();
    res.json(successResponse(null, 'Asset updated'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ── Delete Asset ───────────────────────────────────────────────────────────────

exports.deleteAsset = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[asset]] = await conn.query('SELECT * FROM fixed_assets WHERE id = ?', [req.params.id]);
    if (!asset) return res.status(404).json(errorResponse('Asset not found'));
    const [[{ posted }]] = await conn.query(
      'SELECT COUNT(*) AS posted FROM asset_depreciation_schedule WHERE asset_id = ? AND is_posted = 1',
      [req.params.id]
    );
    if (posted > 0) return res.status(400).json(errorResponse('Cannot delete asset with posted depreciation. Use Dispose instead.'));
    await conn.query('DELETE FROM asset_depreciation_schedule WHERE asset_id = ?', [req.params.id]);
    await conn.query('DELETE FROM asset_maintenance WHERE asset_id = ?', [req.params.id]);
    await conn.query('DELETE FROM fixed_assets WHERE id = ?', [req.params.id]);
    await conn.commit();
    res.json(successResponse(null, 'Asset deleted'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ── Post Depreciation for a Period ────────────────────────────────────────────

exports.runDepreciation = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { period } = req.body; // 'YYYY-MM' format
    if (!period) return res.status(400).json(errorResponse('Period (YYYY-MM) is required'));

    const periodDate = `${period}-01`;
    const [[asset]] = await conn.query('SELECT * FROM fixed_assets WHERE id = ?', [req.params.id]);
    if (!asset) return res.status(404).json(errorResponse('Asset not found'));
    if (asset.status !== 'active') return res.status(400).json(errorResponse('Only active assets can be depreciated'));

    const [[sched]] = await conn.query(
      `SELECT * FROM asset_depreciation_schedule WHERE asset_id = ? AND period_date = ?`,
      [req.params.id, periodDate]
    );
    if (!sched) return res.status(404).json(errorResponse(`No depreciation schedule found for period ${period}`));
    if (sched.is_posted) return res.status(400).json(errorResponse('Depreciation already posted for this period'));

    await conn.query(
      'UPDATE asset_depreciation_schedule SET is_posted = 1 WHERE id = ?',
      [sched.id]
    );
    const newAccum = parseFloat(asset.accumulated_depreciation) + parseFloat(sched.depreciation_amount);
    const newNBV   = parseFloat(asset.purchase_cost) - newAccum;
    const newStatus = newNBV <= parseFloat(asset.salvage_value || 0) + 0.01 ? 'fully_depreciated' : 'active';

    await conn.query(
      'UPDATE fixed_assets SET accumulated_depreciation=?, net_book_value=?, status=? WHERE id=?',
      [newAccum, Math.max(newNBV, parseFloat(asset.salvage_value || 0)), newStatus, req.params.id]
    );

    await conn.commit();
    res.json(successResponse({
      depreciation_amount: sched.depreciation_amount,
      accumulated_depreciation: newAccum,
      net_book_value: Math.max(newNBV, parseFloat(asset.salvage_value || 0)),
      status: newStatus,
    }, `Depreciation posted for ${period}`));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ── Run Depreciation for ALL assets for a period ──────────────────────────────

exports.runBulkDepreciation = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { period } = req.body;
    if (!period) return res.status(400).json(errorResponse('Period (YYYY-MM) is required'));
    const periodDate = `${period}-01`;

    const [assets] = await conn.query(
      `SELECT fa.id, fa.asset_code, fa.asset_name, fa.purchase_cost, fa.salvage_value,
              fa.accumulated_depreciation, fa.net_book_value
       FROM fixed_assets fa
       WHERE fa.status = 'active'`
    );

    let posted = 0, skipped = 0;
    for (const asset of assets) {
      const [[sched]] = await conn.query(
        `SELECT * FROM asset_depreciation_schedule WHERE asset_id = ? AND period_date = ? AND is_posted = 0`,
        [asset.id, periodDate]
      );
      if (!sched) { skipped++; continue; }

      await conn.query('UPDATE asset_depreciation_schedule SET is_posted = 1 WHERE id = ?', [sched.id]);
      const newAccum = parseFloat(asset.accumulated_depreciation) + parseFloat(sched.depreciation_amount);
      const newNBV   = parseFloat(asset.purchase_cost) - newAccum;
      const newStatus = newNBV <= parseFloat(asset.salvage_value || 0) + 0.01 ? 'fully_depreciated' : 'active';
      await conn.query(
        'UPDATE fixed_assets SET accumulated_depreciation=?, net_book_value=?, status=? WHERE id=?',
        [newAccum, Math.max(newNBV, parseFloat(asset.salvage_value || 0)), newStatus, asset.id]
      );
      posted++;
    }

    await conn.commit();
    res.json(successResponse({ posted, skipped, total: assets.length }, `Bulk depreciation posted for ${period}: ${posted} assets processed`));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ── Dispose Asset ──────────────────────────────────────────────────────────────

exports.disposeAsset = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { disposal_date, disposal_amount, disposal_reason } = req.body;
    if (!disposal_date) return res.status(400).json(errorResponse('Disposal date is required'));

    const [[asset]] = await conn.query('SELECT * FROM fixed_assets WHERE id = ?', [req.params.id]);
    if (!asset) return res.status(404).json(errorResponse('Asset not found'));
    if (asset.status === 'disposed') return res.status(400).json(errorResponse('Asset already disposed'));

    await conn.query(
      `UPDATE fixed_assets SET status='disposed', disposal_date=?, disposal_amount=?, notes=CONCAT(COALESCE(notes,''),' | Disposal: ',?) WHERE id=?`,
      [disposal_date, parseFloat(disposal_amount || 0), disposal_reason || 'Disposed', req.params.id]
    );
    await conn.query(
      'UPDATE asset_depreciation_schedule SET is_posted=0 WHERE asset_id=? AND is_posted=0 AND period_date > ?',
      [req.params.id, disposal_date]
    );
    await conn.commit();
    res.json(successResponse(null, 'Asset disposed successfully'));
  } catch (err) {
    await conn.rollback();
    res.status(500).json(errorResponse(err.message));
  } finally { conn.release(); }
};

// ── Maintenance Records ────────────────────────────────────────────────────────

exports.getMaintenance = async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM asset_maintenance WHERE asset_id = ? ORDER BY maintenance_date DESC',
      [req.params.id]
    );
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.addMaintenance = async (req, res) => {
  try {
    const [[asset]] = await pool.query('SELECT id FROM fixed_assets WHERE id = ?', [req.params.id]);
    if (!asset) return res.status(404).json(errorResponse('Asset not found'));
    const { maintenance_date, maintenance_type, description, cost, performed_by, vendor, next_due_date, status, notes } = req.body;
    if (!maintenance_date) return res.status(400).json(errorResponse('Maintenance date is required'));

    const [result] = await pool.query(
      `INSERT INTO asset_maintenance (asset_id, maintenance_date, maintenance_type, description, cost, performed_by, vendor, next_due_date, status, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [req.params.id, maintenance_date, maintenance_type || 'preventive',
       description || null, parseFloat(cost || 0), performed_by || null,
       vendor || null, next_due_date || null, status || 'completed',
       notes || null, req.user.id]
    );
    res.status(201).json(successResponse({ id: result.insertId }, 'Maintenance record added'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

exports.deleteMaintenance = async (req, res) => {
  try {
    await pool.query('DELETE FROM asset_maintenance WHERE id = ? AND asset_id = ?', [req.params.mid, req.params.id]);
    res.json(successResponse(null, 'Maintenance record deleted'));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Depreciation Report ────────────────────────────────────────────────────────

exports.getDepreciationReport = async (req, res) => {
  try {
    const { year = new Date().getFullYear() } = req.query;
    const [rows] = await pool.query(
      `SELECT fa.asset_code, fa.asset_name, fa.asset_category, fa.purchase_cost,
              fa.salvage_value, fa.useful_life_years, fa.depreciation_method,
              fa.accumulated_depreciation, fa.net_book_value, fa.status,
              SUM(CASE WHEN YEAR(ads.period_date)=? AND ads.is_posted=1 THEN ads.depreciation_amount ELSE 0 END) AS year_depreciation,
              COUNT(CASE WHEN ads.is_posted=1 THEN 1 END) AS posted_periods,
              COUNT(ads.id) AS total_periods
       FROM fixed_assets fa
       LEFT JOIN asset_depreciation_schedule ads ON ads.asset_id = fa.id
       GROUP BY fa.id ORDER BY fa.asset_category, fa.asset_name`,
      [parseInt(year)]
    );
    res.json(successResponse({ data: rows, year: parseInt(year) }));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};

// ── Category list ──────────────────────────────────────────────────────────────

exports.getCategories = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT asset_category AS category, COUNT(*) AS count, SUM(net_book_value) AS nbv
       FROM fixed_assets WHERE asset_category IS NOT NULL
       GROUP BY asset_category ORDER BY asset_category`
    );
    res.json(successResponse(rows));
  } catch (err) { res.status(500).json(errorResponse(err.message)); }
};
