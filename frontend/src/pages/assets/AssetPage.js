import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getAssetsAPI, getAssetByIdAPI, createAssetAPI, updateAssetAPI, deleteAssetAPI,
  getAssetStatsAPI, runDepreciationAPI, runBulkDepreciationAPI, disposeAssetAPI,
  addMaintenanceAPI, deleteMaintenanceAPI, getDepreciationReportAPI,
} from '../../api/assets';
import { getSuppliersListAPI } from '../../api/purchase';
import {
  Plus, Search, Eye, Trash2, Edit2, X, Loader2, TrendingDown,
  Package, AlertTriangle, CheckCircle2, XCircle, Wrench,
  Calendar, DollarSign, BarChart3, FileText, ChevronDown, ChevronUp,
  PlayCircle, ArrowDownCircle, PlusCircle, Printer
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import BodyPortal from '../../components/common/BodyPortal';

// ── Constants ──────────────────────────────────────────────────────────────────
const ASSET_CATEGORIES = [
  'Land & Building', 'Machinery & Equipment', 'Vehicles', 'Furniture & Fixtures',
  'Computer & IT Equipment', 'Office Equipment', 'Tools & Instruments',
  'Electrical Equipment', 'Communication Equipment', 'Other',
];
const DEP_METHODS = [
  { value: 'straight_line',      label: 'Straight Line (SLM)' },
  { value: 'declining_balance',  label: 'Declining Balance (WDV)' },
];
const MAINT_TYPES = ['preventive', 'corrective', 'inspection', 'calibration'];
const STATUS_STYLE = {
  active:            { bg: '#f0fdf4', color: '#15803d', label: 'Active' },
  disposed:          { bg: '#fef2f2', color: '#dc2626', label: 'Disposed' },
  fully_depreciated: { bg: '#eff6ff', color: '#1d4ed8', label: 'Fully Depreciated' },
};
const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtN   = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

const EMPTY_FORM = {
  asset_name: '', asset_category: '', asset_type: 'tangible',
  purchase_date: new Date().toISOString().slice(0, 10),
  purchase_cost: '', salvage_value: '0', useful_life_years: '',
  depreciation_method: 'straight_line', depreciation_rate: '',
  location: '', department: '', assigned_to: '', serial_no: '',
  warranty_expiry: '', purchase_ref: '', supplier_id: '', notes: '',
};
const EMPTY_MAINT = {
  maintenance_date: new Date().toISOString().slice(0, 10),
  maintenance_type: 'preventive', description: '', cost: '0',
  performed_by: '', vendor: '', next_due_date: '', status: 'completed', notes: '',
};

// ── Sub-components ─────────────────────────────────────────────────────────────
function KpiCard({ icon: Icon, label, value, sub, color, bg }) {
  return (
    <div style={{ background: 'white', borderRadius: 12, padding: '16px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{label}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#111827' }}>{value}</div>
          {sub && <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3 }}>{sub}</div>}
        </div>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: bg || '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon size={19} color={color || '#15803d'} />
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }) {
  const s = STATUS_STYLE[status] || { bg: '#f1f5f9', color: '#6b7280', label: status };
  return (
    <span style={{ padding: '2px 10px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: s.bg, color: s.color }}>
      {s.label}
    </span>
  );
}

function DepProgress({ pct }) {
  const p = Math.min(100, Math.max(0, parseFloat(pct || 0)));
  const c = p >= 90 ? '#dc2626' : p >= 60 ? '#d97706' : '#15803d';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ flex: 1, height: 6, background: '#f1f5f9', borderRadius: 3, overflow: 'hidden', minWidth: 60 }}>
        <div style={{ width: `${p}%`, height: '100%', background: c, borderRadius: 3 }} />
      </div>
      <span style={{ fontSize: 11, color: c, fontWeight: 700, minWidth: 32 }}>{p.toFixed(0)}%</span>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function AssetPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('ASSET_REG', 'create');
  const canEdit   = hasPermission('ASSET_REG', 'edit');
  const canDelete = hasPermission('ASSET_REG', 'delete');
  const canPost   = hasPermission('ASSET_DEP', 'edit');
  const [assets, setAssets]       = useState([]);
  const [stats, setStats]         = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [activeTab, setActiveTab] = useState('register'); // register | depreciation | report
  const [modal, setModal]         = useState(null); // null | create | edit | view | depreciate | bulk | dispose | maintenance | report
  const [selected, setSelected]   = useState(null);
  const [form, setForm]           = useState({ ...EMPTY_FORM });
  const [maintForm, setMaintForm] = useState({ ...EMPTY_MAINT });
  const [depPeriod, setDepPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [disposeForm, setDisposeForm] = useState({ disposal_date: new Date().toISOString().slice(0, 10), disposal_amount: '', disposal_reason: '' });
  const [saving, setSaving]       = useState(false);
  const [depReport, setDepReport] = useState([]);
  const [repYear, setRepYear]     = useState(new Date().getFullYear());
  const [schedExpanded, setSchedExpanded] = useState(false);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getAssetsAPI({ search, status: statusFilter, category: categoryFilter, page, limit: 20 });
      setAssets(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, statusFilter, categoryFilter]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => {
    getAssetStatsAPI().then(r => setStats(r.data.data)).catch(() => {});
    getSuppliersListAPI().then(r => setSuppliers(r.data.data || [])).catch(() => {});
  }, []);

  const refreshStats = () => getAssetStatsAPI().then(r => setStats(r.data.data)).catch(() => {});

  const openCreate = () => { setForm({ ...EMPTY_FORM }); setModal('create'); };

  const openEdit = async (asset) => {
    try {
      const { data } = await getAssetByIdAPI(asset.id);
      const a = data.data;
      setSelected(a);
      setForm({
        asset_name: a.asset_name, asset_category: a.asset_category || '',
        asset_type: a.asset_type, purchase_date: a.purchase_date?.slice(0, 10) || '',
        purchase_cost: a.purchase_cost, salvage_value: a.salvage_value,
        useful_life_years: a.useful_life_years, depreciation_method: a.depreciation_method,
        depreciation_rate: a.depreciation_rate || '',
        location: a.location || '', department: a.department || '',
        assigned_to: a.assigned_to || '', serial_no: a.serial_no || '',
        warranty_expiry: a.warranty_expiry?.slice(0, 10) || '',
        purchase_ref: a.purchase_ref || '', supplier_id: a.supplier_id || '',
        notes: a.notes || '',
      });
      setModal('edit');
    } catch { toast.error('Failed to load asset'); }
  };

  const openView = async (asset) => {
    try {
      const { data } = await getAssetByIdAPI(asset.id);
      setSelected(data.data);
      setSchedExpanded(false);
      setModal('view');
    } catch { toast.error('Failed to load asset'); }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (modal === 'edit') {
        await updateAssetAPI(selected.id, form);
        toast.success('Asset updated');
      } else {
        await createAssetAPI(form);
        toast.success('Asset created with depreciation schedule');
      }
      setModal(null); load(1); refreshStats();
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to save asset'); }
    setSaving(false);
  };

  const handleDelete = async (asset) => {
    if (!window.confirm(`Delete asset ${asset.asset_code}?\n\nThis cannot be undone.`)) return;
    try {
      await deleteAssetAPI(asset.id);
      toast.success('Asset deleted'); load(1); refreshStats();
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to delete asset'); }
  };

  const handleDepreciate = async () => {
    if (!depPeriod) return toast.error('Select a period');
    setSaving(true);
    try {
      const r = await runDepreciationAPI(selected.id, { period: depPeriod });
      toast.success(r.data.message);
      setModal(null); load(1); refreshStats();
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to post depreciation'); }
    setSaving(false);
  };

  const handleBulkDepreciate = async () => {
    if (!depPeriod) return toast.error('Select a period');
    if (!window.confirm(`Post depreciation for ALL active assets for ${depPeriod}?`)) return;
    setSaving(true);
    try {
      const r = await runBulkDepreciationAPI({ period: depPeriod });
      toast.success(r.data.message);
      setModal(null); load(1); refreshStats();
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to bulk post'); }
    setSaving(false);
  };

  const handleDispose = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await disposeAssetAPI(selected.id, disposeForm);
      toast.success(r.data.message || 'Asset disposed');
      setModal(null); load(1); refreshStats();
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to dispose asset'); }
    setSaving(false);
  };

  const handleAddMaintenance = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await addMaintenanceAPI(selected.id, maintForm);
      toast.success('Maintenance record added');
      const { data } = await getAssetByIdAPI(selected.id);
      setSelected(data.data);
      setMaintForm({ ...EMPTY_MAINT });
      setModal('view');
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to add record'); }
    setSaving(false);
  };

  const handleDeleteMaintenance = async (mid) => {
    if (!window.confirm('Delete this maintenance record?')) return;
    try {
      await deleteMaintenanceAPI(selected.id, mid);
      toast.success('Deleted');
      const { data } = await getAssetByIdAPI(selected.id);
      setSelected(data.data);
    } catch { toast.error('Failed to delete'); }
  };

  const loadDepReport = async () => {
    try {
      const { data } = await getDepreciationReportAPI({ year: repYear });
      setDepReport(Array.isArray(data.data) ? data.data : (data.data?.data || []));
    } catch { toast.error('Failed to load report'); }
  };
  useEffect(() => { if (activeTab === 'report') loadDepReport(); }, [activeTab, repYear]);

  const inp = (f, type = 'text') => ({
    className: 'form-input', type,
    value: form[f] ?? '',
    onChange: e => setForm(p => ({ ...p, [f]: e.target.value })),
  });

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <AppLayout title="Asset Management">

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Asset Management</h1>
          <p className="page-subtitle">Track company assets, depreciation schedules and maintenance history</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {canPost && <button className="btn btn-secondary" style={{ fontSize: 12 }}
            onClick={() => { setDepPeriod(new Date().toISOString().slice(0, 7)); setModal('bulk'); }}>
            <TrendingDown size={14} style={{ marginRight: 4 }} />Run Depreciation
          </button>}
          {canCreate && <button className="btn btn-primary" onClick={openCreate}>
            <Plus size={14} style={{ marginRight: 4 }} />New Asset
          </button>}
        </div>
      </div>

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14, marginBottom: 20 }}>
        <KpiCard icon={Package}      label="Total Assets"         value={fmtN(stats?.summary?.total_assets)}  sub={`${stats?.summary?.active_count || 0} active`}      color="#15803d" bg="#f0fdf4" />
        <KpiCard icon={DollarSign}   label="Total Original Cost"  value={`AED ${fmtN(stats?.summary?.total_cost)}`}     color="#1d4ed8" bg="#eff6ff" />
        <KpiCard icon={TrendingDown} label="Accum. Depreciation"  value={`AED ${fmtN(stats?.summary?.total_accum_dep)}`} sub="all assets" color="#d97706" bg="#fffbeb" />
        <KpiCard icon={BarChart3}    label="Net Book Value"        value={`AED ${fmtN(stats?.summary?.total_nbv)}`}      color="#7c3aed" bg="#f5f3ff" />
        <KpiCard icon={XCircle}      label="Disposed"              value={stats?.summary?.disposed_count || 0}            color="#dc2626" bg="#fef2f2" />
        <KpiCard icon={AlertTriangle} label="Warranty Expiring"   value={stats?.summary?.warranty_expiring || 0}  sub="in 90 days"  color="#c2410c" bg="#fff7ed" />
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 2, marginBottom: 16, background: 'white', borderRadius: 10, padding: 4, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', border: '1px solid #f1f5f9', width: 'fit-content' }}>
        {[{ key: 'register', label: 'Asset Register', icon: Package },
          { key: 'depreciation', label: 'Depreciation Schedule', icon: TrendingDown },
          { key: 'report', label: 'Depreciation Report', icon: FileText },
        ].map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 16px', borderRadius: 7, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', background: activeTab === t.key ? '#1d4ed8' : 'transparent', color: activeTab === t.key ? 'white' : '#6b7280', transition: 'all 0.15s' }}>
            <t.icon size={13} />{t.label}
          </button>
        ))}
      </div>

      {/* ── Tab: Asset Register ─────────────────────────────────────────────── */}
      {activeTab === 'register' && (
        <div className="card">
          {/* Filters */}
          <div style={{ padding: '12px 16px', display: 'flex', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid #f1f5f9' }}>
            <div className="search-bar" style={{ flex: 1, minWidth: 200 }}>
              <Search size={15} color="#9ca3af" />
              <input placeholder="Search code, name, serial..." value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <select className="form-input" style={{ width: 150 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="fully_depreciated">Fully Depreciated</option>
              <option value="disposed">Disposed</option>
            </select>
            <select className="form-input" style={{ width: 200 }} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
              <option value="">All Categories</option>
              {ASSET_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: 48, color: '#9ca3af' }}>
              <Loader2 size={28} style={{ margin: '0 auto 10px', display: 'block', animation: 'spin 1s linear infinite' }} />Loading...
            </div>
          ) : !assets.length ? (
            <div style={{ textAlign: 'center', padding: '56px 24px', color: '#9ca3af' }}>
              <Package size={44} style={{ margin: '0 auto 12px', display: 'block', opacity: 0.3 }} />
              <div style={{ fontWeight: 700, fontSize: 15, color: '#475569', marginBottom: 6 }}>No assets found</div>
              <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 20 }}>Register company assets to track their value and depreciation</div>
              {canCreate && <button className="btn btn-primary" onClick={openCreate}><Plus size={14} style={{ marginRight: 4 }} />Add First Asset</button>}
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Asset</th><th>Category</th><th>Type</th>
                    <th style={{ textAlign: 'right' }}>Original Cost</th>
                    <th style={{ textAlign: 'right' }}>Accum. Dep.</th>
                    <th style={{ textAlign: 'right' }}>Net Book Value</th>
                    <th>Depreciated</th><th>Status</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {assets.map(a => (
                    <tr key={a.id}>
                      <td style={{ minWidth: 200 }}>
                        <div style={{ fontWeight: 700, fontSize: 12, color: '#111827' }}>{a.asset_name}</div>
                        <div style={{ fontSize: 10, color: '#7c3aed', fontFamily: 'monospace', fontWeight: 700 }}>{a.asset_code}</div>
                        {a.serial_no && <div style={{ fontSize: 10, color: '#9ca3af' }}>S/N: {a.serial_no}</div>}
                        {a.location && <div style={{ fontSize: 10, color: '#9ca3af' }}>{a.location}{a.department ? ` · ${a.department}` : ''}</div>}
                      </td>
                      <td style={{ fontSize: 12, color: '#374151' }}>{a.asset_category || '—'}</td>
                      <td><span style={{ fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: a.asset_type === 'tangible' ? '#f0fdf4' : '#f5f3ff', color: a.asset_type === 'tangible' ? '#15803d' : '#7c3aed', textTransform: 'capitalize' }}>{a.asset_type}</span></td>
                      <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600, color: '#111827' }}>AED {fmtAED(a.purchase_cost)}</td>
                      <td style={{ textAlign: 'right', fontSize: 12, color: '#d97706', fontWeight: 600 }}>AED {fmtAED(a.accumulated_depreciation)}</td>
                      <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#1d4ed8' }}>AED {fmtAED(a.net_book_value)}</td>
                      <td style={{ minWidth: 120 }}><DepProgress pct={a.dep_pct} /></td>
                      <td><StatusBadge status={a.status} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          <button className="btn btn-secondary btn-sm btn-icon" title="View" onClick={() => openView(a)}><Eye size={12} /></button>
                          {a.status === 'active' && <>
                            {canPost && <button className="btn btn-secondary btn-sm btn-icon" title="Run Depreciation"
                              style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#d97706' }}
                              onClick={() => { setSelected(a); setDepPeriod(new Date().toISOString().slice(0,7)); setModal('depreciate'); }}>
                              <TrendingDown size={12} />
                            </button>}
                            {canEdit && <button className="btn btn-secondary btn-sm btn-icon" title="Edit"
                              style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}
                              onClick={() => openEdit(a)}><Edit2 size={12} /></button>}
                            {canPost && <button className="btn btn-secondary btn-sm btn-icon" title="Dispose"
                              style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}
                              onClick={() => { setSelected(a); setDisposeForm({ disposal_date: new Date().toISOString().slice(0,10), disposal_amount: a.net_book_value, disposal_reason: '' }); setModal('dispose'); }}>
                              <XCircle size={12} />
                            </button>}
                          </>}
                          {canDelete && a.status !== 'disposed' && !(parseFloat(a.accumulated_depreciation) > 0) && (
                            <button className="btn btn-secondary btn-sm btn-icon" title="Delete"
                              style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}
                              onClick={() => handleDelete(a)}><Trash2 size={12} /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pagination.totalPages > 1 && (
            <div style={{ padding: '12px 16px', display: 'flex', gap: 6, justifyContent: 'center' }}>
              {Array.from({ length: pagination.totalPages }, (_, i) => i + 1).map(p => (
                <button key={p} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => load(p)}>{p}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Tab: Depreciation Schedule ──────────────────────────────────────── */}
      {activeTab === 'depreciation' && (
        <div className="card">
          <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: '#111827' }}>Upcoming Depreciation</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select className="form-input" style={{ width: 160 }} value={depPeriod} onChange={e => setDepPeriod(e.target.value)}>
                {Array.from({ length: 24 }, (_, i) => {
                  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
                  const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                  return <option key={val} value={val}>{val}</option>;
                })}
              </select>
              {canPost && <button className="btn btn-primary btn-sm" onClick={handleBulkDepreciate}>
                <PlayCircle size={13} style={{ marginRight: 4 }} />Post All up to {depPeriod}
              </button>}
            </div>
          </div>
          <div style={{ padding: 16 }}>
            {!stats?.upcoming_depreciation?.length ? (
              <div style={{ textAlign: 'center', padding: 32, color: '#9ca3af', fontSize: 13 }}>
                <TrendingDown size={28} style={{ margin: '0 auto 8px', display: 'block', opacity: 0.3 }} />
                No pending depreciation for this period
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr><th>Asset Code</th><th>Asset Name</th><th>Period</th><th style={{ textAlign: 'right' }}>Dep. Amount</th><th style={{ textAlign: 'right' }}>Net Book Value</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {stats.upcoming_depreciation.map((row, i) => (
                      <tr key={i}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12, color: '#7c3aed' }}>{row.asset_code}</td>
                        <td style={{ fontSize: 12 }}>{row.asset_name}</td>
                        <td style={{ fontSize: 12 }}>{row.period_date?.slice(0,7)}</td>
                        <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600, color: '#d97706' }}>AED {fmtAED(row.depreciation_amount)}</td>
                        <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#1d4ed8' }}>AED {fmtAED(row.net_book_value)}</td>
                        <td>
                          {canPost && row.asset_id && <button className="btn btn-secondary btn-sm" style={{ fontSize: 11 }}
                            onClick={() => { setSelected({ id: row.asset_id, asset_name: row.asset_name }); setDepPeriod(row.period_date?.slice(0,7)); setModal('depreciate'); }}>
                            <PlayCircle size={11} style={{ marginRight: 3 }} />Post
                          </button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Tab: Depreciation Report ────────────────────────────────────────── */}
      {activeTab === 'report' && (
        <div className="card">
          <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>Depreciation Report</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select className="form-input" style={{ width: 100 }} value={repYear} onChange={e => { setRepYear(parseInt(e.target.value)); }}>
                {[2023,2024,2025,2026,2027].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          </div>
          <div style={{ overflowX: 'auto', padding: 0 }}>
            {!depReport.length ? (
              <div style={{ textAlign: 'center', padding: 40, color: '#9ca3af', fontSize: 13 }}>No data for {repYear}</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Asset</th><th>Category</th><th>Method</th>
                    <th style={{ textAlign: 'right' }}>Original Cost</th>
                    <th style={{ textAlign: 'right' }}>Salvage Value</th>
                    <th style={{ textAlign: 'right' }}>{repYear} Depreciation</th>
                    <th style={{ textAlign: 'right' }}>Accum. Dep.</th>
                    <th style={{ textAlign: 'right' }}>Net Book Value</th>
                    <th>Life</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {depReport.map((r, i) => (
                    <tr key={i}>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{r.asset_name}</div>
                        <div style={{ fontSize: 10, color: '#7c3aed', fontFamily: 'monospace' }}>{r.asset_code}</div>
                      </td>
                      <td style={{ fontSize: 12 }}>{r.asset_category || '—'}</td>
                      <td style={{ fontSize: 11, color: '#374151' }}>{r.depreciation_method === 'straight_line' ? 'SLM' : 'WDV'}</td>
                      <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }}>AED {fmtAED(r.purchase_cost)}</td>
                      <td style={{ textAlign: 'right', fontSize: 12, color: '#6b7280' }}>AED {fmtAED(r.salvage_value)}</td>
                      <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#d97706' }}>AED {fmtAED(r.year_depreciation)}</td>
                      <td style={{ textAlign: 'right', fontSize: 12, color: '#dc2626' }}>AED {fmtAED(r.accumulated_depreciation)}</td>
                      <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#1d4ed8' }}>AED {fmtAED(r.net_book_value)}</td>
                      <td style={{ fontSize: 11, color: '#6b7280' }}>{r.useful_life_years}y · {r.posted_periods}/{r.total_periods}m</td>
                      <td><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                    <td colSpan={3} style={{ padding: '10px 12px', fontSize: 12 }}>TOTAL ({depReport.length} assets)</td>
                    <td style={{ textAlign: 'right', padding: '10px 12px', fontSize: 12 }}>AED {fmtAED(depReport.reduce((s, r) => s + parseFloat(r.purchase_cost || 0), 0))}</td>
                    <td style={{ textAlign: 'right', padding: '10px 12px', fontSize: 12 }}>AED {fmtAED(depReport.reduce((s, r) => s + parseFloat(r.salvage_value || 0), 0))}</td>
                    <td style={{ textAlign: 'right', padding: '10px 12px', fontSize: 12, color: '#d97706' }}>AED {fmtAED(depReport.reduce((s, r) => s + parseFloat(r.year_depreciation || 0), 0))}</td>
                    <td style={{ textAlign: 'right', padding: '10px 12px', fontSize: 12, color: '#dc2626' }}>AED {fmtAED(depReport.reduce((s, r) => s + parseFloat(r.accumulated_depreciation || 0), 0))}</td>
                    <td style={{ textAlign: 'right', padding: '10px 12px', fontSize: 12, color: '#1d4ed8' }}>AED {fmtAED(depReport.reduce((s, r) => s + parseFloat(r.net_book_value || 0), 0))}</td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MODALS
      ══════════════════════════════════════════════════════════════════════ */}
      <BodyPortal>

      {/* ── Create / Edit Modal ──────────────────────────────────────────────── */}
      {(modal === 'create' || modal === 'edit') && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: '72vw', maxWidth: 860, maxHeight: '92vh', overflow: 'auto' }}>
            <div className="card-header">
              <span className="card-title">{modal === 'edit' ? `Edit Asset — ${selected?.asset_code}` : 'Register New Asset'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: 20 }}>

              {/* Basic Info */}
              <div style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10, paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>Asset Information</div>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label className="form-label form-label-required">Asset Name</label>
                    <input {...inp('asset_name')} required placeholder="e.g. Toyota Land Cruiser 2024" />
                  </div>
                  <div className="form-group">
                    <label className="form-label form-label-required">Category</label>
                    <select className="form-input" value={form.asset_category} onChange={e => setForm(p => ({ ...p, asset_category: e.target.value }))} required>
                      <option value="">— Select —</option>
                      {ASSET_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Asset Type</label>
                    <select className="form-input" value={form.asset_type} onChange={e => setForm(p => ({ ...p, asset_type: e.target.value }))}>
                      <option value="tangible">Tangible</option>
                      <option value="intangible">Intangible</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Location</label>
                    <input {...inp('location')} placeholder="e.g. Main Office, Site A" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Department</label>
                    <input {...inp('department')} placeholder="e.g. Operations" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Assigned To</label>
                    <input {...inp('assigned_to')} placeholder="Employee name" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Serial / Model No.</label>
                    <input {...inp('serial_no')} placeholder="Serial number" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Purchase Reference</label>
                    <input {...inp('purchase_ref')} placeholder="PO or Invoice ref" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Warranty Expiry</label>
                    <input {...inp('warranty_expiry', 'date')} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Supplier</label>
                    <select className="form-input" value={form.supplier_id} onChange={e => setForm(p => ({ ...p, supplier_id: e.target.value }))}>
                      <option value="">— Select Supplier —</option>
                      {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ gridColumn: '1/-1' }}>
                    <label className="form-label">Notes</label>
                    <textarea className="form-input" rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Additional details..." />
                  </div>
                </div>
              </div>

              {/* Financial / Depreciation */}
              <div style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10, paddingBottom: 6, borderBottom: '1px solid #f1f5f9' }}>Financial & Depreciation</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                  <div className="form-group">
                    <label className="form-label form-label-required">Purchase Date</label>
                    <input {...inp('purchase_date', 'date')} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label form-label-required">Purchase Cost (AED)</label>
                    <input {...inp('purchase_cost', 'number')} required placeholder="0.00" min={0} step="0.01" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Salvage / Residual Value (AED)</label>
                    <input {...inp('salvage_value', 'number')} placeholder="0.00" min={0} step="0.01" />
                  </div>
                  <div className="form-group">
                    <label className="form-label form-label-required">Useful Life (Years)</label>
                    <input {...inp('useful_life_years', 'number')} required placeholder="e.g. 5" min={1} step={1} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Depreciation Method</label>
                    <select className="form-input" value={form.depreciation_method} onChange={e => setForm(p => ({ ...p, depreciation_method: e.target.value }))}>
                      {DEP_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                  {form.depreciation_method === 'declining_balance' && (
                    <div className="form-group">
                      <label className="form-label form-label-required">Annual Rate (%)</label>
                      <input {...inp('depreciation_rate', 'number')} placeholder="e.g. 20" min={1} max={100} step="0.01" />
                    </div>
                  )}
                </div>

                {/* Preview */}
                {form.purchase_cost && form.useful_life_years && (
                  <div style={{ background: '#f8fafc', borderRadius: 8, padding: '12px 16px', marginTop: 10, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 10, color: '#6b7280', textTransform: 'uppercase', fontWeight: 600 }}>Depreciable Amount</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>AED {fmtAED(parseFloat(form.purchase_cost || 0) - parseFloat(form.salvage_value || 0))}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#6b7280', textTransform: 'uppercase', fontWeight: 600 }}>Annual Dep. (SLM)</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#d97706' }}>
                        AED {fmtAED((parseFloat(form.purchase_cost || 0) - parseFloat(form.salvage_value || 0)) / parseFloat(form.useful_life_years || 1))}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#6b7280', textTransform: 'uppercase', fontWeight: 600 }}>Monthly Dep. (SLM)</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#1d4ed8' }}>
                        AED {fmtAED((parseFloat(form.purchase_cost || 0) - parseFloat(form.salvage_value || 0)) / parseFloat(form.useful_life_years || 1) / 12)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#6b7280', textTransform: 'uppercase', fontWeight: 600 }}>Schedule Periods</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#15803d' }}>{(parseInt(form.useful_life_years || 0) * 12)} months</div>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite', marginRight: 4 }} /> : null}
                  {modal === 'edit' ? 'Save Changes' : 'Register Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── View Asset Modal ──────────────────────────────────────────────────── */}
      {modal === 'view' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: '80vw', maxWidth: 960, maxHeight: '94vh', overflow: 'auto' }}>
            <div className="card-header">
              <div>
                <span className="card-title">{selected.asset_name}</span>
                <span style={{ marginLeft: 10, fontFamily: 'monospace', fontSize: 11, color: '#7c3aed', fontWeight: 700 }}>{selected.asset_code}</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <StatusBadge status={selected.status} />
                {selected.status !== 'disposed' && canCreate && (
                  <button className="btn btn-secondary btn-sm" style={{ fontSize: 11 }} onClick={() => { setMaintForm({ ...EMPTY_MAINT }); setModal('maintenance'); }}>
                    <Wrench size={11} style={{ marginRight: 3 }} />Add Maintenance
                  </button>
                )}
                <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
              </div>
            </div>
            <div style={{ padding: 20 }}>

              {/* Financial Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 20 }}>
                {[
                  { label: 'Original Cost',       val: `AED ${fmtAED(selected.purchase_cost)}`,          color: '#111827' },
                  { label: 'Salvage Value',        val: `AED ${fmtAED(selected.salvage_value)}`,          color: '#6b7280' },
                  { label: 'Accum. Depreciation',  val: `AED ${fmtAED(selected.accumulated_depreciation)}`, color: '#d97706' },
                  { label: 'Net Book Value',       val: `AED ${fmtAED(selected.net_book_value)}`,         color: '#1d4ed8' },
                ].map((c, i) => (
                  <div key={i} style={{ background: '#f8fafc', borderRadius: 10, padding: '12px 16px', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, color: '#6b7280', textTransform: 'uppercase', fontWeight: 600, marginBottom: 4 }}>{c.label}</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: c.color }}>{c.val}</div>
                  </div>
                ))}
              </div>

              {/* Details grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 18 }}>
                <div style={{ background: '#f8fafc', borderRadius: 10, padding: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', marginBottom: 10, textTransform: 'uppercase' }}>Asset Details</div>
                  {[
                    ['Category',    selected.asset_category],
                    ['Type',        selected.asset_type],
                    ['Location',    selected.location],
                    ['Department',  selected.department],
                    ['Assigned To', selected.assigned_to],
                    ['Serial No.',  selected.serial_no],
                    ['Supplier',    selected.supplier_name],
                    ['Purchase Ref', selected.purchase_ref],
                    ['Warranty Exp', selected.warranty_expiry?.slice(0,10)],
                    ['Disposed On', selected.disposal_date?.slice(0,10)],
                    ['Sale Amount', selected.status === 'disposed' ? `AED ${fmtAED(selected.disposal_amount)}` : null],
                    ['Gain / Loss', selected.disposal_gain_loss != null && selected.status === 'disposed' ? `AED ${fmtAED(selected.disposal_gain_loss)}` : null],
                    ['Disposal Reason', selected.status === 'disposed' ? selected.disposal_reason : null],
                  ].filter(([,v]) => v).map(([label, val], i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #f1f5f9', fontSize: 12 }}>
                      <span style={{ color: '#6b7280' }}>{label}</span>
                      <span style={{ fontWeight: 600, color: '#111827', textAlign: 'right', maxWidth: '55%' }}>{val}</span>
                    </div>
                  ))}
                </div>
                <div style={{ background: '#f8fafc', borderRadius: 10, padding: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', marginBottom: 10, textTransform: 'uppercase' }}>Depreciation Info</div>
                  {[
                    ['Purchase Date',   selected.purchase_date?.slice(0,10)],
                    ['Useful Life',     `${selected.useful_life_years} years`],
                    ['Method',          selected.depreciation_method === 'straight_line' ? 'Straight Line (SLM)' : 'Declining Balance (WDV)'],
                    ['Annual Rate',     selected.depreciation_rate ? `${selected.depreciation_rate}%` : 'Calculated'],
                    ['Monthly Dep.',    `AED ${fmtAED((selected.purchase_cost - selected.salvage_value) / (selected.useful_life_years * 12))}`],
                    ['Posted Periods',  `${(selected.schedule || []).filter(s => s.is_posted).length} / ${(selected.schedule || []).length}`],
                  ].map(([label, val], i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #f1f5f9', fontSize: 12 }}>
                      <span style={{ color: '#6b7280' }}>{label}</span>
                      <span style={{ fontWeight: 600, color: '#111827' }}>{val || '—'}</span>
                    </div>
                  ))}
                  <div style={{ marginTop: 10 }}>
                    <div style={{ fontSize: 10, color: '#6b7280', marginBottom: 4 }}>Depreciation Progress</div>
                    <DepProgress pct={((selected.accumulated_depreciation / (selected.purchase_cost - selected.salvage_value)) * 100).toFixed(1)} />
                  </div>
                </div>
              </div>

              {/* Depreciation Schedule */}
              <div style={{ marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, cursor: 'pointer' }}
                  onClick={() => setSchedExpanded(p => !p)}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Depreciation Schedule ({(selected.schedule || []).length} periods)
                  </div>
                  {schedExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
                {schedExpanded && (
                  <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 8 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                      <thead style={{ background: '#f8fafc', position: 'sticky', top: 0 }}>
                        <tr>
                          <th style={{ padding: '7px 12px', textAlign: 'left', fontWeight: 600, color: '#6b7280' }}>Period</th>
                          <th style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 600, color: '#6b7280' }}>Dep. Amount</th>
                          <th style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 600, color: '#6b7280' }}>Accum. Dep.</th>
                          <th style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 600, color: '#6b7280' }}>Net Book Value</th>
                          <th style={{ padding: '7px 12px', textAlign: 'center', fontWeight: 600, color: '#6b7280' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selected.schedule || []).map((row, i) => (
                          <tr key={i} style={{ background: row.is_posted ? '#f0fdf4' : i % 2 === 0 ? 'white' : '#fafafa', borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '5px 12px', fontWeight: 600, color: '#374151' }}>{row.period_date?.slice(0,7)}</td>
                            <td style={{ padding: '5px 12px', textAlign: 'right', color: '#d97706' }}>AED {fmtAED(row.depreciation_amount)}</td>
                            <td style={{ padding: '5px 12px', textAlign: 'right', color: '#dc2626' }}>AED {fmtAED(row.accumulated_depreciation)}</td>
                            <td style={{ padding: '5px 12px', textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>AED {fmtAED(row.net_book_value)}</td>
                            <td style={{ padding: '5px 12px', textAlign: 'center' }}>
                              {row.is_posted
                                ? <span style={{ color: '#15803d', fontSize: 10, fontWeight: 700 }}>✓ Posted</span>
                                : <span style={{ color: '#9ca3af', fontSize: 10 }}>Pending</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Maintenance History */}
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                  Maintenance History ({(selected.maintenance || []).length})
                </div>
                {!(selected.maintenance || []).length ? (
                  <div style={{ textAlign: 'center', padding: '20px', color: '#9ca3af', fontSize: 12, background: '#f8fafc', borderRadius: 8 }}>
                    No maintenance records yet
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(selected.maintenance || []).map((m, i) => (
                      <div key={i} style={{ background: '#f8fafc', borderRadius: 8, padding: '10px 14px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                        <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Wrench size={14} color="#0284c7" />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#111827', textTransform: 'capitalize' }}>{m.maintenance_type}</span>
                            <span style={{ fontSize: 11, color: '#6b7280' }}>{m.maintenance_date?.slice(0,10)}</span>
                          </div>
                          {m.description && <div style={{ fontSize: 11, color: '#374151', marginBottom: 2 }}>{m.description}</div>}
                          <div style={{ display: 'flex', gap: 12, fontSize: 10, color: '#9ca3af' }}>
                            {m.cost > 0 && <span>Cost: AED {fmtAED(m.cost)}</span>}
                            {m.performed_by && <span>By: {m.performed_by}</span>}
                            {m.vendor && <span>Vendor: {m.vendor}</span>}
                            {m.next_due_date && <span>Next: {m.next_due_date?.slice(0,10)}</span>}
                          </div>
                        </div>
                        {canEdit && <button className="btn btn-secondary btn-sm btn-icon" style={{ color: '#dc2626' }}
                          onClick={() => handleDeleteMaintenance(m.id)}><Trash2 size={11} /></button>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Run Depreciation Modal ───────────────────────────────────────────── */}
      {modal === 'depreciate' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: 440 }}>
            <div className="card-header">
              <span className="card-title">Post Depreciation</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: 24 }}>
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '10px 14px', marginBottom: 20, fontSize: 12, color: '#92400e' }}>
                <strong>{selected.asset_name}</strong><br/>
                This will post depreciation up to the selected month (with any earlier unposted months) as a journal entry, and update the Net Book Value.
              </div>
              <div className="form-group">
                <label className="form-label form-label-required">Depreciation Period</label>
                <input className="form-input" type="month" max={new Date().toISOString().slice(0, 7)} value={depPeriod} onChange={e => setDepPeriod(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button className="btn btn-primary" onClick={handleDepreciate} disabled={saving} style={{ background: '#d97706', borderColor: '#d97706' }}>
                  {saving ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite', marginRight: 4 }} /> : <TrendingDown size={13} style={{ marginRight: 4 }} />}
                  Post Depreciation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Depreciation Modal ──────────────────────────────────────────── */}
      {modal === 'bulk' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: 460 }}>
            <div className="card-header">
              <span className="card-title">Bulk Depreciation Run</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: 24 }}>
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '12px 14px', marginBottom: 20, fontSize: 12, color: '#1e40af' }}>
                This will post depreciation for <strong>ALL active assets</strong> up to the selected month in one journal entry, including any earlier months not yet posted.
              </div>
              <div className="form-group">
                <label className="form-label form-label-required">Period</label>
                <input className="form-input" type="month" max={new Date().toISOString().slice(0, 7)} value={depPeriod} onChange={e => setDepPeriod(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button className="btn btn-primary" onClick={handleBulkDepreciate} disabled={saving}>
                  {saving ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite', marginRight: 4 }} /> : <PlayCircle size={13} style={{ marginRight: 4 }} />}
                  Run for All Assets
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Dispose Modal ────────────────────────────────────────────────────── */}
      {modal === 'dispose' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: 460 }}>
            <div className="card-header">
              <span className="card-title">Dispose Asset — {selected.asset_code}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleDispose} style={{ padding: 24 }}>
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 14px', marginBottom: 20, fontSize: 12, color: '#991b1b' }}>
                <strong>{selected.asset_name}</strong> — NBV: AED {fmtAED(selected.net_book_value)}<br/>
                Disposing an asset is permanent. Future depreciation will be cancelled, and the sale and any gain or loss are posted to the ledger.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Disposal Date</label>
                  <input className="form-input" type="date" max={new Date().toISOString().slice(0, 10)} value={disposeForm.disposal_date} onChange={e => setDisposeForm(p => ({ ...p, disposal_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Disposal / Sale Amount (AED)</label>
                  <input className="form-input" type="number" min={0} step="0.01" value={disposeForm.disposal_amount} onChange={e => setDisposeForm(p => ({ ...p, disposal_amount: e.target.value }))} placeholder="0.00 if write-off" />
                </div>
                <div className="form-group">
                  <label className="form-label">Reason</label>
                  <textarea className="form-input" rows={2} value={disposeForm.disposal_reason} onChange={e => setDisposeForm(p => ({ ...p, disposal_reason: e.target.value }))} placeholder="e.g. Sold, Scrapped, Stolen, Write-off..." />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving} style={{ background: '#dc2626', borderColor: '#dc2626' }}>
                  {saving ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite', marginRight: 4 }} /> : <XCircle size={13} style={{ marginRight: 4 }} />}
                  Confirm Disposal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Add Maintenance Modal ────────────────────────────────────────────── */}
      {modal === 'maintenance' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal('view')}>
          <div className="modal-box" style={{ width: 500 }}>
            <div className="card-header">
              <span className="card-title">Add Maintenance — {selected.asset_code}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal('view')}><X size={14} /></button>
            </div>
            <form onSubmit={handleAddMaintenance} style={{ padding: 20 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Date</label>
                  <input className="form-input" type="date" value={maintForm.maintenance_date} onChange={e => setMaintForm(p => ({ ...p, maintenance_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Type</label>
                  <select className="form-input" value={maintForm.maintenance_type} onChange={e => setMaintForm(p => ({ ...p, maintenance_type: e.target.value }))}>
                    {MAINT_TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Description</label>
                  <textarea className="form-input" rows={2} value={maintForm.description} onChange={e => setMaintForm(p => ({ ...p, description: e.target.value }))} placeholder="What was done..." />
                </div>
                <div className="form-group">
                  <label className="form-label">Cost (AED)</label>
                  <input className="form-input" type="number" min={0} step="0.01" value={maintForm.cost} onChange={e => setMaintForm(p => ({ ...p, cost: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-input" value={maintForm.status} onChange={e => setMaintForm(p => ({ ...p, status: e.target.value }))}>
                    <option value="completed">Completed</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="in_progress">In Progress</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Performed By</label>
                  <input className="form-input" value={maintForm.performed_by} onChange={e => setMaintForm(p => ({ ...p, performed_by: e.target.value }))} placeholder="Technician / Employee" />
                </div>
                <div className="form-group">
                  <label className="form-label">Vendor / Contractor</label>
                  <input className="form-input" value={maintForm.vendor} onChange={e => setMaintForm(p => ({ ...p, vendor: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Next Due Date</label>
                  <input className="form-input" type="date" value={maintForm.next_due_date} onChange={e => setMaintForm(p => ({ ...p, next_due_date: e.target.value }))} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={maintForm.notes} onChange={e => setMaintForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal('view')}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite', marginRight: 4 }} /> : <Wrench size={13} style={{ marginRight: 4 }} />}
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      </BodyPortal>
    </AppLayout>
  );
}
