import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getStockMovementsAPI, getStockBalancesAPI,
  getIssueSlipsAPI, getIssueSlipByIdAPI, createIssueSlipAPI,
  returnIssueSlipAPI, updateIssueSlipAPI, deleteIssueSlipAPI,
  getWarehousesAPI, getProductsListAPI
} from '../../api/inventory';
import { getEmployeesAPI } from '../../api/hr';
import { Plus, Search, X, Loader2, ArrowUpDown, Package, FileText, Eye, Printer, AlertTriangle, ArrowDown, ArrowUp, RefreshCw, RotateCcw, Trash2, Pencil } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

const fmtAED = n => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const fmtQty = n => parseFloat(n || 0).toFixed(3).replace(/\.?0+$/, '') || '0';

const MOV_COLORS = { receipt: 'badge-green', issue: 'badge-red', transfer_out: 'badge-orange', transfer_in: 'badge-blue', adjustment: 'badge-purple', return_in: 'badge-green', return_out: 'badge-orange', opening: 'badge-gray' };
const ISS_COLORS = { issued: 'badge-green', draft: 'badge-gray', cancelled: 'badge-red', returned: 'badge-blue' };

const EMPTY_LINE = { product_id: '', quantity: 1 };

export default function StockPage() {
  const { isSuperAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('balance');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });

  // Reference data
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [employees, setEmployees] = useState([]);

  // Stock balances
  const [balances, setBalances] = useState([]);
  const [balanceTotals, setBalanceTotals] = useState({});
  const [lowStockFilter, setLowStockFilter] = useState(false);

  // Issue slips
  const [slips, setSlips] = useState([]);
  const [issForm, setIssForm] = useState({
    issue_date: new Date().toISOString().slice(0, 10),
    issued_to: '', department: '', purpose: '', warehouse_id: '',
    project_ref: '', authorized_by: '', notes: ''
  });
  const [issLines, setIssLines] = useState([{ ...EMPTY_LINE }]);
  const [viewSlip, setViewSlip] = useState(null);
  const [returnModal, setReturnModal] = useState({ open: false, slip: null, remarks: '' });
  const [editModal, setEditModal] = useState({ open: false, slip: null, form: {} });
  const printRef = useRef();

  // Movements
  const [movements, setMovements] = useState([]);
  const [movTypeFilter, setMovTypeFilter] = useState('');

  // ── Loaders ──────────────────────────────────────────────────────────────────
  const loadBalances = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getStockBalancesAPI({ search, warehouse_id: warehouseFilter, low_stock: lowStockFilter ? 'true' : '' });
      setBalances(data.data || []);
      setBalanceTotals(data.totals || {});
    } catch {}
    setLoading(false);
  }, [search, warehouseFilter, lowStockFilter]);

  const loadSlips = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getIssueSlipsAPI({ search, page, limit: 15 });
      setSlips(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search]);

  const loadMovements = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getStockMovementsAPI({ product_id: productFilter, warehouse_id: warehouseFilter, movement_type: movTypeFilter, page, limit: 20 });
      setMovements(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [productFilter, warehouseFilter, movTypeFilter]);

  useEffect(() => {
    if (activeTab === 'balance') loadBalances();
    else if (activeTab === 'issue') loadSlips(1);
    else loadMovements(1);
  }, [activeTab, loadBalances, loadSlips, loadMovements]);

  // Always keep balances and slip count loaded — Issue Slip form needs available qty regardless of active tab
  useEffect(() => {
    loadBalances();
    loadSlips(1);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    getWarehousesAPI().then(r => setWarehouses(r.data.data || [])).catch(() => {});
    getProductsListAPI().then(r => setProducts(r.data.data || [])).catch(() => {});
    getEmployeesAPI({ limit: 500 }).then(r => setEmployees(r.data.data || [])).catch(() => {});
  }, []);

  // ── Stock balance helpers ──────────────────────────────────────────────────
  const grouped = Object.values(balances.reduce((acc, b) => {
    const key = b.product_id;
    if (!acc[key]) acc[key] = { ...b, quantity: 0, reserved_qty: 0, available_qty: 0, stock_value: 0, _warehouses: [] };
    acc[key].quantity += parseFloat(b.quantity);
    acc[key].reserved_qty += parseFloat(b.reserved_qty || 0);
    acc[key].available_qty += parseFloat(b.available_qty || 0);
    acc[key].stock_value += parseFloat(b.stock_value || 0);
    acc[key]._warehouses.push({ warehouse_name: b.warehouse_name, quantity: b.quantity, available_qty: b.available_qty, last_remarks: b.last_remarks, last_movement_type: b.last_movement_type });
    if (!acc[key].last_remarks && b.last_remarks) { acc[key].last_remarks = b.last_remarks; acc[key].last_movement_type = b.last_movement_type; }
    return acc;
  }, {}));

  const getAvailableForProduct = (productId) => {
    if (!issForm.warehouse_id) return null;
    const bal = balances.find(b => b.product_id === parseInt(productId) && b.warehouse_id === parseInt(issForm.warehouse_id));
    return bal ? parseFloat(bal.available_qty || 0) : 0;
  };

  const getWarehouseStockForProduct = (productId) =>
    balances.filter(b => b.product_id === parseInt(productId) && parseFloat(b.available_qty) > 0);

  // ── Issue slip handlers ───────────────────────────────────────────────────
  const handleOpenIssue = (prefillProduct = null) => {
    // Auto-select the warehouse that has available stock for the prefilled product
    let defaultWarehouse = warehouses[0]?.id || '';
    if (prefillProduct) {
      const withStock = balances.find(b => b.product_id === parseInt(prefillProduct) && parseFloat(b.available_qty) > 0);
      if (withStock) defaultWarehouse = withStock.warehouse_id;
    }
    setIssForm({ issue_date: new Date().toISOString().slice(0, 10), issued_to: '', department: '', purpose: '', warehouse_id: String(defaultWarehouse), project_ref: '', authorized_by: '', notes: '' });
    setIssLines(prefillProduct ? [{ product_id: String(prefillProduct), quantity: 1 }] : [{ ...EMPTY_LINE }]);
    setModal('create_iss');
  };

  const handleCreateIssue = async (e) => {
    e.preventDefault();
    if (!issForm.issued_to.trim()) return toast.error('Issued To is required');
    if (!issForm.warehouse_id) return toast.error('Select a warehouse');
    if (!issLines.some(l => l.product_id)) return toast.error('Add at least one product');
    const validLines = issLines.filter(l => l.product_id && parseFloat(l.quantity) > 0);
    setSaving(true);
    try {
      const { data } = await createIssueSlipAPI({ ...issForm, lines: validLines });
      toast.success(`${data.data?.issue_number} issued — stock updated`);
      setModal(null);
      loadBalances();
      loadSlips(1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to create issue slip'); }
    setSaving(false);
  };

  const handleViewSlip = async (slip) => {
    try {
      const { data } = await getIssueSlipByIdAPI(slip.id);
      setViewSlip(data.data);
      setModal('view_iss');
    } catch { toast.error('Failed to load issue slip'); }
  };

  const handlePrint = () => {
    const content = printRef.current?.innerHTML;
    if (!content) return;
    const w = window.open('', '_blank');
    w.document.write(`<html><head><title>Issue Slip - ${viewSlip?.issue_number}</title>
      <style>body{font-family:Arial,sans-serif;font-size:12px;padding:20px}
      table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:6px 10px;text-align:left}
      th{background:#f3f4f6;font-weight:600}h2{margin:0 0 4px}
      .header{display:flex;justify-content:space-between;margin-bottom:16px}
      .meta{display:grid;grid-template-columns:1fr 1fr;gap:4px 20px;margin-bottom:16px;font-size:12px}
      .meta .label{color:#666;font-size:10px;text-transform:uppercase;font-weight:600}
      .total{text-align:right;margin-top:12px;font-size:13px;font-weight:700}
      .footer{margin-top:40px;display:flex;justify-content:space-between}
      @media print{button{display:none}}</style></head>
      <body>${content}<script>window.print();window.close();</script></body></html>`);
    w.document.close();
  };

  const handleReturn = async () => {
    if (!returnModal.remarks.trim()) return toast.error('Return remarks are required');
    setSaving(true);
    try {
      await returnIssueSlipAPI(returnModal.slip.id, { remarks: returnModal.remarks });
      toast.success('Materials returned to stock');
      setReturnModal({ open: false, slip: null, remarks: '' });
      loadBalances();
      loadSlips(1);
    } catch (err) { toast.error(err.response?.data?.message || 'Return failed'); }
    setSaving(false);
  };

  const handleUpdateSlip = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateIssueSlipAPI(editModal.slip.id, editModal.form);
      toast.success('Issue slip updated');
      setEditModal({ open: false, slip: null, form: {} });
      loadSlips(1);
    } catch (err) { toast.error(err.response?.data?.message || 'Update failed'); }
    setSaving(false);
  };

  const handleDelete = async (slip) => {
    if (!window.confirm(`Delete ${slip.issue_number}? ${slip.status === 'issued' ? 'Stock will be restored.' : ''}`)) return;
    try {
      await deleteIssueSlipAPI(slip.id);
      toast.success('Issue slip deleted');
      loadBalances();
      loadSlips(1);
    } catch (err) { toast.error(err.response?.data?.message || 'Delete failed'); }
  };

  const lowStockCount = balances.filter(b => parseFloat(b.quantity) <= parseFloat(b.reorder_level || 0) && parseFloat(b.reorder_level || 0) > 0).length;
  const totalStockValue = parseFloat(balanceTotals.total_value || 0);

  return (
    <AppLayout title="Stock Management">
      <div className="page-header">
        <div>
          <h1 className="page-title">Stock Management</h1>
          <p className="page-subtitle">View stock levels, issue materials, and track all movements</p>
        </div>
        {activeTab === 'issue' && (
          <button className="btn btn-primary" onClick={() => handleOpenIssue()}>
            <Plus size={16} /> New Issue Slip
          </button>
        )}
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Total SKUs', val: balanceTotals.line_count || grouped.length || 0, color: '#16a34a', icon: <Package size={18} /> },
          { label: 'Total Stock Value', val: `AED ${fmtAED(totalStockValue)}`, color: '#7c3aed', small: true },
          { label: 'Low Stock Items', val: lowStockCount, color: lowStockCount > 0 ? '#dc2626' : '#6b7280' },
          { label: 'Issue Slips', val: slips.length || pagination.total || 0, color: '#d97706' },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: c.small ? '14px' : '22px', fontWeight: 800, color: c.color, marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '2px solid #e5e7eb', marginBottom: '16px' }}>
        {[
          ['balance', 'Stock Balance', Package],
          ['issue', 'Issue Slips', FileText],
          ['movements', 'Movement History', ArrowUpDown],
        ].map(([t, l, Icon]) => (
          <button key={t} onClick={() => { setActiveTab(t); setSearch(''); setMovTypeFilter(''); }}
            style={{ padding: '10px 20px', fontSize: '13px', fontWeight: activeTab === t ? 700 : 400, color: activeTab === t ? '#15803d' : '#6b7280', background: 'none', border: 'none', borderBottom: activeTab === t ? '2px solid #15803d' : '2px solid transparent', cursor: 'pointer', marginBottom: '-2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Icon size={14} />{l}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '200px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder={activeTab === 'balance' ? 'Search product code or name...' : activeTab === 'issue' ? 'Search issue #, issued to, project...' : 'Search product...'} value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '180px' }} value={warehouseFilter} onChange={e => setWarehouseFilter(e.target.value)}>
            <option value="">All Warehouses</option>
            {warehouses.map(w => <option key={w.id} value={w.id}>{w.warehouse_name}</option>)}
          </select>
          {activeTab === 'balance' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
              <input type="checkbox" checked={lowStockFilter} onChange={e => setLowStockFilter(e.target.checked)} />
              Low Stock Only
            </label>
          )}
          {activeTab === 'movements' && (
            <select className="form-input" style={{ width: '160px' }} value={movTypeFilter} onChange={e => setMovTypeFilter(e.target.value)}>
              <option value="">All Types</option>
              {['receipt','issue','transfer_out','transfer_in','adjustment','return_in','return_out','opening'].map(t => (
                <option key={t} value={t}>{t.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>
              ))}
            </select>
          )}
          <button className="btn btn-secondary btn-sm btn-icon" title="Refresh" onClick={() => activeTab === 'balance' ? loadBalances() : activeTab === 'issue' ? loadSlips(1) : loadMovements(1)}>
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* ══ STOCK BALANCE TAB ══════════════════════════════════════════════════ */}
      {activeTab === 'balance' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading stock...</div>
          ) : !grouped.length ? (
            <div style={{ textAlign: 'center', padding: '60px', color: '#9ca3af' }}>
              <Package size={48} style={{ margin: '0 auto 16px', display: 'block', opacity: 0.3 }} />
              <div style={{ fontWeight: 700, fontSize: 15, color: '#475569', marginBottom: 6 }}>No stock on hand</div>
              <div style={{ fontSize: 13 }}>Confirm GRNs to populate inventory</div>
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th style={{ textAlign: 'right' }}>On Hand</th>
                    <th style={{ textAlign: 'right' }}>Reserved</th>
                    <th style={{ textAlign: 'right' }}>Available</th>
                    <th style={{ textAlign: 'right' }}>Avg Cost</th>
                    <th style={{ textAlign: 'right' }}>Stock Value</th>
                    <th>Location</th>
                    <th>Last Remarks</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {grouped.map((b, i) => {
                    const isLow = parseFloat(b.quantity) <= parseFloat(b.reorder_level || 0) && parseFloat(b.reorder_level || 0) > 0;
                    const isOut = parseFloat(b.quantity) <= 0;
                    return (
                      <tr key={i} style={{ background: isOut ? '#fff1f2' : isLow ? '#fffbeb' : 'white' }}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            {(isLow || isOut) && <AlertTriangle size={13} color={isOut ? '#dc2626' : '#d97706'} />}
                            <div>
                              <div style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, color: '#16a34a' }}>{b.product_code}</div>
                              <div style={{ fontWeight: 600, fontSize: '13px' }}>{b.product_name}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, fontSize: '13px', color: isOut ? '#dc2626' : '#111827' }}>{fmtQty(b.quantity)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: '#d97706' }}>{fmtQty(b.reserved_qty)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '14px', fontWeight: 800, color: parseFloat(b.available_qty) > 0 ? '#15803d' : '#dc2626' }}>
                          {fmtQty(b.available_qty)}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: '#6b7280' }}>{fmtAED(b.avg_cost)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, fontSize: '12px' }}>AED {fmtAED(b.stock_value)}</td>
                        <td>
                          <div style={{ fontSize: '11px', color: '#6b7280' }}>
                            {(b._warehouses || []).map((w, wi) => (
                              <div key={wi}>{w.warehouse_name}: <strong style={{ color: '#374151' }}>{fmtQty(w.quantity)}</strong></div>
                            ))}
                          </div>
                        </td>
                        <td style={{ maxWidth: '180px' }}>
                          {b.last_remarks ? (
                            <div>
                              <span style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', color: b.last_movement_type === 'return_in' ? '#1d4ed8' : '#6b7280', display: 'block', marginBottom: 2 }}>
                                {(b.last_movement_type || '').replace('_', ' ')}
                              </span>
                              <span style={{ fontSize: '11px', color: '#374151', wordBreak: 'break-word' }}>{b.last_remarks}</span>
                            </div>
                          ) : <span style={{ color: '#d1d5db', fontSize: '11px' }}>—</span>}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {isOut ? <span className="badge badge-red">Out of Stock</span>
                            : isLow ? <span className="badge badge-orange">Low Stock</span>
                            : <span className="badge badge-green">In Stock</span>}
                        </td>
                        <td>
                          <button className="btn btn-primary btn-sm"
                            style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: 4 }}
                            disabled={isOut}
                            onClick={() => handleOpenIssue(b.product_id)}
                            title={isOut ? 'No stock available' : 'Create issue slip for this item'}>
                            <ArrowUp size={11} /> Issue
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f8fafc' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 700, fontSize: '12px' }}>Total ({grouped.length} products)</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{fmtQty(balanceTotals.total_qty)}</td>
                    <td colSpan={2} />
                    <td />
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: '#7c3aed', fontSize: '13px' }}>AED {fmtAED(totalStockValue)}</td>
                    <td colSpan={4} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ══ ISSUE SLIPS TAB ═══════════════════════════════════════════════════ */}
      {activeTab === 'issue' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading issue slips...</div>
          ) : !slips.length ? (
            <div style={{ textAlign: 'center', padding: '60px', color: '#9ca3af' }}>
              <FileText size={48} style={{ margin: '0 auto 16px', display: 'block', opacity: 0.3 }} />
              <div style={{ fontWeight: 700, fontSize: 15, color: '#475569', marginBottom: 6 }}>No issue slips yet</div>
              <div style={{ fontSize: 13, marginBottom: 16 }}>Create an issue slip to take material out of inventory</div>
              <button className="btn btn-primary" onClick={() => handleOpenIssue()}><Plus size={14} /> Create First Issue Slip</button>
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Issue #</th><th>Date</th><th>Issued To</th><th>Department</th><th>Project Ref</th><th>Warehouse</th><th>Items</th><th>Total Value</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {slips.map(s => (
                    <tr key={s.id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px', color: '#7c3aed' }}>{s.issue_number}</span></td>
                      <td style={{ fontSize: '12px' }}>{s.issue_date?.slice(0, 10)}</td>
                      <td style={{ fontWeight: 500, fontSize: '13px' }}>{s.issued_to}</td>
                      <td style={{ fontSize: '12px', color: '#6b7280' }}>{s.department || '—'}</td>
                      <td style={{ fontSize: '12px', color: '#6b7280' }}>{s.project_ref || '—'}</td>
                      <td style={{ fontSize: '12px' }}>{s.warehouse_name}</td>
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>{s.line_count}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>AED {fmtAED(s.total_value)}</td>
                      <td><span className={`badge ${ISS_COLORS[s.status] || 'badge-gray'}`}>{s.status}</span></td>
                      <td style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {s.status === 'issued' && (
                          <button className="btn btn-sm btn-icon" title="Return to Stock" onClick={() => setReturnModal({ open: true, slip: s, remarks: '' })}
                            style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}><RotateCcw size={12} /></button>
                        )}
                        {s.status !== 'returned' && (
                          <button className="btn btn-secondary btn-sm btn-icon" title="Edit" onClick={() => setEditModal({ open: true, slip: s, form: { issued_to: s.issued_to, department: s.department || '', project_ref: s.project_ref || '', purpose: s.purpose || '', authorized_by: s.authorized_by || '', notes: s.notes || '' } })}><Pencil size={12} /></button>
                        )}
                        <button className="btn btn-secondary btn-sm btn-icon" title="View" onClick={() => handleViewSlip(s)}><Eye size={12} /></button>
                        <button className="btn btn-secondary btn-sm btn-icon" title="Print" onClick={async () => { await handleViewSlip(s); setTimeout(handlePrint, 300); }}><Printer size={12} /></button>
                        {isSuperAdmin() && (
                          <button className="btn btn-sm btn-icon" title="Delete" onClick={() => handleDelete(s)}
                            style={{ background: '#fff1f2', color: '#dc2626', border: '1px solid #fecaca' }}><Trash2 size={12} /></button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ══ MOVEMENT HISTORY TAB ══════════════════════════════════════════════ */}
      {activeTab === 'movements' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading movements...</div>
          ) : !movements.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><ArrowUpDown size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No stock movements found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Ref #</th><th>Date</th><th>Type</th><th>Product</th><th>From</th><th>To</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Unit Cost</th><th style={{ textAlign: 'right' }}>Total</th><th>Reference</th></tr>
                </thead>
                <tbody>
                  {movements.map(m => {
                    const isOut = ['issue','transfer_out','return_out','adjustment'].includes(m.movement_type);
                    return (
                      <tr key={m.id}>
                        <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{m.movement_number}</span></td>
                        <td style={{ fontSize: '12px' }}>{m.movement_date?.slice(0, 10)}</td>
                        <td>
                          <span className={`badge ${MOV_COLORS[m.movement_type] || 'badge-gray'}`} style={{ fontSize: '10px', display: 'flex', alignItems: 'center', gap: 3, width: 'fit-content' }}>
                            {isOut ? <ArrowUp size={9} /> : <ArrowDown size={9} />}
                            {m.movement_type?.replace('_', ' ')}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontSize: '13px', fontWeight: 500 }}>{m.product_name}</div>
                          <div style={{ fontSize: '11px', color: '#9ca3af' }}>{m.product_code}</div>
                        </td>
                        <td style={{ fontSize: '12px', color: '#6b7280' }}>{m.from_warehouse || '—'}</td>
                        <td style={{ fontSize: '12px', color: '#6b7280' }}>{m.to_warehouse || '—'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: isOut ? '#dc2626' : '#15803d' }}>
                          {isOut ? '-' : '+'}{parseFloat(m.quantity).toFixed(3)}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(m.unit_cost)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>AED {fmtAED(m.total_cost)}</td>
                        <td style={{ fontSize: '11px', color: '#6b7280' }}>
                          {m.reference_type && <span style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>{m.reference_type}</span>}
                          {m.reference_number && <div style={{ marginTop: 2, fontFamily: 'monospace', fontWeight: 600 }}>{m.reference_number}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ══ RETURN ISSUE SLIP MODAL ══════════════════════════════════════════ */}
      {returnModal.open && returnModal.slip && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setReturnModal({ open: false, slip: null, remarks: '' })}>
          <div className="modal-box" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title" style={{ color: '#1d4ed8' }}>Return Materials to Stock</h3>
                <p style={{ fontSize: '12px', color: '#6b7280', marginTop: 2 }}>{returnModal.slip.issue_number} · {returnModal.slip.issued_to} · {returnModal.slip.warehouse_name}</p>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setReturnModal({ open: false, slip: null, remarks: '' })}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '12px 16px', marginBottom: 16, fontSize: '13px', color: '#1e40af' }}>
                <strong>{returnModal.slip.line_count} item(s)</strong> will be returned to <strong>{returnModal.slip.warehouse_name}</strong> and stock balance will be updated.
              </div>
              <div className="form-group">
                <label className="form-label form-label-required">Return Remarks</label>
                <textarea className="form-input" rows={3} placeholder="Reason for return, condition of materials, project completion notes..." value={returnModal.remarks} onChange={e => setReturnModal(p => ({ ...p, remarks: e.target.value }))} style={{ resize: 'vertical', fontFamily: 'inherit' }} />
                <div style={{ fontSize: '11px', color: '#6b7280', marginTop: 4 }}>Remarks are saved to movement history and stock balance.</div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button className="btn btn-secondary" onClick={() => setReturnModal({ open: false, slip: null, remarks: '' })}>Cancel</button>
                <button className="btn btn-primary" onClick={handleReturn} disabled={saving} style={{ background: '#1d4ed8', borderColor: '#1d4ed8' }}>
                  {saving ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />} Confirm Return
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ EDIT ISSUE SLIP MODAL ════════════════════════════════════════════ */}
      {editModal.open && editModal.slip && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setEditModal({ open: false, slip: null, form: {} })}>
          <div className="modal-box" style={{ maxWidth: '560px' }}>
            <div className="modal-header">
              <h3 className="modal-title">Edit Issue Slip — {editModal.slip.issue_number}</h3>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setEditModal({ open: false, slip: null, form: {} })}><X size={14} /></button>
            </div>
            <form onSubmit={handleUpdateSlip} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Issued To</label>
                  <select className="form-select" value={editModal.form.issued_to || ''} onChange={e => setEditModal(p => ({ ...p, form: { ...p.form, issued_to: e.target.value } }))} required style={{ width: '100%' }}>
                    <option value="">— Select Employee —</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.full_name}>{emp.employee_code} · {emp.full_name}{emp.designation ? ` (${emp.designation})` : ''}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <input className="form-input" value={editModal.form.department || ''} onChange={e => setEditModal(p => ({ ...p, form: { ...p.form, department: e.target.value } }))} placeholder="Dept / Cost Centre" />
                </div>
                <div className="form-group">
                  <label className="form-label">Project Reference</label>
                  <input className="form-input" value={editModal.form.project_ref || ''} onChange={e => setEditModal(p => ({ ...p, form: { ...p.form, project_ref: e.target.value } }))} placeholder="Project # or name" />
                </div>
                <div className="form-group">
                  <label className="form-label">Authorized By</label>
                  <input className="form-input" value={editModal.form.authorized_by || ''} onChange={e => setEditModal(p => ({ ...p, form: { ...p.form, authorized_by: e.target.value } }))} placeholder="Approving manager name" />
                </div>
                <div className="form-group">
                  <label className="form-label">Purpose</label>
                  <input className="form-input" value={editModal.form.purpose || ''} onChange={e => setEditModal(p => ({ ...p, form: { ...p.form, purpose: e.target.value } }))} placeholder="Why these materials are needed" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={editModal.form.notes || ''} onChange={e => setEditModal(p => ({ ...p, form: { ...p.form, notes: e.target.value } }))} style={{ resize: 'vertical' }} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditModal({ open: false, slip: null, form: {} })}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <Loader2 size={14} className="spin" /> : null} Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ CREATE ISSUE SLIP MODAL ═══════════════════════════════════════════ */}
      {modal === 'create_iss' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">New Material Issue Slip</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateIssue} style={{ padding: '20px' }}>

              {/* Header fields */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Issue Date</label>
                  <input className="form-input" type="date" value={issForm.issue_date} onChange={e => setIssForm(p => ({ ...p, issue_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Issue From Warehouse</label>
                  <select className="form-input" value={issForm.warehouse_id} onChange={e => setIssForm(p => ({ ...p, warehouse_id: e.target.value }))} required>
                    <option value="">Select warehouse...</option>
                    {warehouses.map(w => {
                      const totalAvail = balances.filter(b => b.warehouse_id === w.id && parseFloat(b.available_qty) > 0).length;
                      return <option key={w.id} value={w.id}>{w.warehouse_name}{totalAvail > 0 ? ` (${totalAvail} SKU${totalAvail !== 1 ? 's' : ''} in stock)` : ' — no stock'}</option>;
                    })}
                  </select>
                  {issForm.warehouse_id && (() => {
                    const skusInWh = balances.filter(b => b.warehouse_id === parseInt(issForm.warehouse_id) && parseFloat(b.available_qty) > 0).length;
                    return <div style={{ fontSize: '11px', marginTop: 4, color: skusInWh > 0 ? '#15803d' : '#dc2626', fontWeight: 600 }}>
                      {skusInWh > 0 ? `✓ ${skusInWh} product${skusInWh !== 1 ? 's' : ''} available in this warehouse` : '⚠ No stock in this warehouse'}
                    </div>;
                  })()}
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Issued To (Person/Team)</label>
                  <select className="form-select" value={issForm.issued_to} onChange={e => setIssForm(p => ({ ...p, issued_to: e.target.value }))} required style={{ width: '100%' }}>
                    <option value="">— Select Employee —</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.full_name}>
                        {emp.employee_code} · {emp.full_name}{emp.designation ? ` (${emp.designation})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <input className="form-input" value={issForm.department} onChange={e => setIssForm(p => ({ ...p, department: e.target.value }))} placeholder="Dept / Cost Centre" />
                </div>
                <div className="form-group">
                  <label className="form-label">Project Reference</label>
                  <input className="form-input" value={issForm.project_ref} onChange={e => setIssForm(p => ({ ...p, project_ref: e.target.value }))} placeholder="Project # or name" />
                </div>
                <div className="form-group">
                  <label className="form-label">Authorized By</label>
                  <input className="form-input" value={issForm.authorized_by} onChange={e => setIssForm(p => ({ ...p, authorized_by: e.target.value }))} placeholder="Approving manager name" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Purpose / Reason</label>
                  <input className="form-input" value={issForm.purpose} onChange={e => setIssForm(p => ({ ...p, purpose: e.target.value }))} placeholder="Why these materials are needed..." />
                </div>
              </div>

              {/* Items */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>Materials to Issue</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIssLines(p => [...p, { ...EMPTY_LINE }])}><Plus size={12} /> Add Item</button>
                </div>
                <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: 580 }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>#</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Product *</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: 90 }}>Quantity *</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: 110 }}>Available</th>
                        <th style={{ padding: '8px 10px', width: 28 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {issLines.map((l, i) => {
                        const avail = l.product_id ? getAvailableForProduct(l.product_id) : null;
                        const qty = parseFloat(l.quantity) || 0;
                        const overIssue = avail !== null && qty > avail;
                        return (
                          <tr key={i} style={{ borderTop: i > 0 ? '1px solid #f1f5f9' : 'none', background: overIssue ? '#fff1f2' : 'white' }}>
                            <td style={{ padding: '6px 10px', color: '#9ca3af' }}>{i + 1}</td>
                            <td style={{ padding: '4px 6px' }}>
                              <select className="form-input" style={{ padding: '5px 8px', fontSize: '12px' }} value={l.product_id}
                                onChange={e => setIssLines(p => p.map((x, idx) => idx === i ? { ...x, product_id: e.target.value } : x))}>
                                <option value="">Select product...</option>
                                {products.map(p => <option key={p.id} value={p.id}>{p.product_code} · {p.product_name}</option>)}
                              </select>
                            </td>
                            <td style={{ padding: '4px 6px' }}>
                              <input type="number" className="form-input" min="0.001" step="0.001"
                                style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '80px', borderColor: overIssue ? '#dc2626' : undefined }}
                                value={l.quantity}
                                onChange={e => setIssLines(p => p.map((x, idx) => idx === i ? { ...x, quantity: e.target.value } : x))} />
                            </td>
                            <td style={{ padding: '6px 10px', textAlign: 'right', minWidth: 130 }}>
                              {avail !== null ? (
                                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: avail <= 0 ? '#dc2626' : overIssue ? '#dc2626' : '#15803d', fontSize: 13 }}>
                                  {fmtQty(avail)}
                                  {overIssue && <div style={{ fontSize: '10px', color: '#dc2626', fontWeight: 700 }}>Exceeds available!</div>}
                                  {avail <= 0 && l.product_id && (() => {
                                    const otherWh = getWarehouseStockForProduct(l.product_id);
                                    return otherWh.length > 0
                                      ? <div style={{ fontSize: '10px', color: '#d97706', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                          Stock in: {otherWh.map(b => b.warehouse_name?.split(' ')[0]).join(', ')}
                                        </div>
                                      : <div style={{ fontSize: '10px', color: '#dc2626' }}>No stock anywhere</div>;
                                  })()}
                                </span>
                              ) : <span style={{ color: '#9ca3af', fontSize: '11px' }}>{issForm.warehouse_id ? '0' : '← Select warehouse'}</span>}
                            </td>
                            <td style={{ padding: '4px 4px' }}>
                              {issLines.length > 1 && <button type="button" onClick={() => setIssLines(p => p.filter((_, idx) => idx !== i))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '4px' }}><X size={12} /></button>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!issForm.warehouse_id && (
                  <div style={{ marginTop: 8, fontSize: '12px', color: '#d97706', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={12} /> Select a warehouse above to see available quantities per product.
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Issuing...</> : <><ArrowUp size={14} /> Issue Material</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ VIEW ISSUE SLIP MODAL ══════════════════════════════════════════════ */}
      {modal === 'view_iss' && viewSlip && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '760px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <div>
                <span className="card-title">{viewSlip.issue_number}</span>
                <span className={`badge ${ISS_COLORS[viewSlip.status]}`} style={{ marginLeft: 10 }}>{viewSlip.status}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-secondary btn-sm" onClick={handlePrint}><Printer size={13} /> Print</button>
                <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
              </div>
            </div>

            <div style={{ padding: '20px' }} ref={printRef}>
              {/* Print header */}
              <div style={{ textAlign: 'center', marginBottom: 20, borderBottom: '2px solid #e5e7eb', paddingBottom: 16 }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#111827' }}>MATERIAL ISSUE SLIP</div>
                <div style={{ fontSize: '24px', fontWeight: 900, color: '#15803d', letterSpacing: 2, marginTop: 4 }}>{viewSlip.issue_number}</div>
              </div>

              {/* Meta grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 32px', marginBottom: 20, fontSize: '13px' }}>
                {[
                  ['Issue Date', viewSlip.issue_date?.slice(0, 10)],
                  ['Issued To', viewSlip.issued_to],
                  ['Department', viewSlip.department || '—'],
                  ['Project Reference', viewSlip.project_ref || '—'],
                  ['Issued From', viewSlip.warehouse_name],
                  ['Authorized By', viewSlip.authorized_by || '—'],
                  ['Purpose', viewSlip.purpose || '—'],
                  ['Prepared By', viewSlip.created_by_name],
                  ...(viewSlip.status === 'returned' ? [['Return Remarks', viewSlip.return_remarks || '—'], ['Returned At', viewSlip.returned_at ? new Date(viewSlip.returned_at).toLocaleString() : '—']] : []),
                ].map(([label, val]) => (
                  <div key={label}>
                    <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', color: '#6b7280', marginBottom: 1 }}>{label}</div>
                    <div style={{ fontWeight: 500 }}>{val}</div>
                  </div>
                ))}
              </div>

              {/* Items table */}
              <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden', marginBottom: 16 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e5e7eb' }}>
                      <th style={{ padding: '9px 12px', textAlign: 'left', fontWeight: 700 }}>#</th>
                      <th style={{ padding: '9px 12px', textAlign: 'left', fontWeight: 700 }}>Product Code</th>
                      <th style={{ padding: '9px 12px', textAlign: 'left', fontWeight: 700 }}>Product Name</th>
                      <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 700 }}>Quantity</th>
                      <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 700 }}>Unit Cost</th>
                      <th style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 700 }}>Total Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewSlip.lines || []).map((l, i) => (
                      <tr key={i} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '9px 12px', color: '#9ca3af' }}>{i + 1}</td>
                        <td style={{ padding: '9px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#15803d' }}>{l.product_code}</td>
                        <td style={{ padding: '9px 12px', fontWeight: 500 }}>{l.product_name}</td>
                        <td style={{ padding: '9px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#dc2626' }}>{fmtQty(l.quantity)} {l.unit_name || ''}</td>
                        <td style={{ padding: '9px 12px', textAlign: 'right', fontFamily: 'monospace' }}>{fmtAED(l.unit_cost)}</td>
                        <td style={{ padding: '9px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>AED {fmtAED(parseFloat(l.quantity) * parseFloat(l.unit_cost))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f8fafc' }}>
                      <td colSpan={5} style={{ padding: '10px 12px', fontWeight: 700, textAlign: 'right' }}>Total Value</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, fontSize: '14px', color: '#dc2626' }}>AED {fmtAED(viewSlip.total_value)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Signatures */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 20, marginTop: 32, paddingTop: 16, borderTop: '1px solid #e5e7eb' }}>
                {['Issued By', 'Received By', 'Authorized By'].map(sig => (
                  <div key={sig} style={{ textAlign: 'center', fontSize: '12px' }}>
                    <div style={{ borderBottom: '1px solid #374151', marginBottom: 6, paddingBottom: 24 }}></div>
                    <div style={{ fontWeight: 600, color: '#374151' }}>{sig}</div>
                    <div style={{ color: '#9ca3af', fontSize: '10px', marginTop: 2 }}>Signature & Date</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ padding: '0 20px 20px', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn btn-secondary" onClick={() => setModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
