import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getPurchaseRequestsAPI, getPurchaseRequestByIdAPI, createPurchaseRequestAPI,
  updatePurchaseRequestAPI, deletePurchaseRequestAPI, actionPurchaseRequestAPI,
  getGRNsAPI, createGRNAPI, deleteGRNAPI, getPurchaseOrdersAPI, getPOLinesAPI,
  getSuppliersListAPI, createPOFromPRAPI
} from '../../api/purchase';
import { getWarehousesAPI } from '../../api/inventory';
import { Plus, Search, CheckCircle, X, Loader2, ClipboardList, Truck, AlertCircle, Edit2, Trash2, ShoppingCart } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

const PR_STATUS_COLORS = {
  draft: 'badge-gray', submitted: 'badge-blue', approved: 'badge-green',
  rejected: 'badge-red', converted: 'badge-purple', cancelled: 'badge-red'
};
const GRN_STATUS_COLORS = { draft: 'badge-gray', confirmed: 'badge-green', returned: 'badge-red' };

const EMPTY_PR = {
  request_date: new Date().toISOString().slice(0, 10),
  required_date: '', purpose: '', priority: 'normal', currency_code: 'AED', notes: ''
};
const EMPTY_PR_LINE = { item_description: '', item_code: '', quantity: 1, estimated_price: 0 };

const EMPTY_GRN = {
  grn_date: new Date().toISOString().slice(0, 10),
  po_id: '', warehouse_id: 1, delivery_note: '', invoice_ref: '', notes: ''
};

export default function PurchaseRequestsPage() {
  const { isSuperAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('pr');
  const [prs, setPRs] = useState([]);
  const [grns, setGRNs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [approvedPOs, setApprovedPOs] = useState([]);
  const [poLines, setPOLines] = useState([]);
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_PR);
  const [prLines, setPRLines] = useState([{ ...EMPTY_PR_LINE }]);
  const [grnForm, setGrnForm] = useState(EMPTY_GRN);
  const [grnLines, setGrnLines] = useState([]);
  const [saving, setSaving] = useState(false);
  const [approveAction, setApproveAction] = useState('approve');
  const [editingPRId, setEditingPRId] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [conversionPR, setConversionPR] = useState(null);
  const [conversionForm, setConversionForm] = useState({ supplier_id: '', po_date: new Date().toISOString().slice(0, 10), delivery_date: '', payment_terms: 30, currency_code: 'AED', notes: '' });
  const [conversionLines, setConversionLines] = useState([]);

  const loadPRs = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getPurchaseRequestsAPI({ search, status: statusFilter, page, limit: 15 });
      setPRs(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, statusFilter]);

  const loadGRNs = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getGRNsAPI({ search, page, limit: 15 });
      setGRNs(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search]);

  useEffect(() => { activeTab === 'pr' ? loadPRs(1) : loadGRNs(1); }, [activeTab, loadPRs, loadGRNs]);

  // Load approved POs for GRN creation
  useEffect(() => {
    getPurchaseOrdersAPI({ status: 'approved', limit: 100 }).then(r => setApprovedPOs(r.data.data || [])).catch(() => {});
  }, []);

  // Load active suppliers for PO conversion, and warehouses for GRN
  useEffect(() => {
    getSuppliersListAPI().then(r => setSuppliers(r.data.data || [])).catch(() => {});
    getWarehousesAPI().then(r => setWarehouses(r.data.data || [])).catch(() => {});
  }, []);

  const loadPOLines = async (poId) => {
    if (!poId) { setPOLines([]); setGrnLines([]); return; }
    try {
      const { data } = await getPOLinesAPI(poId);
      const lines = data.data || [];
      setPOLines(lines);
      setGrnLines(lines.map(l => ({
        po_line_id: l.id,
        item_description: l.item_description,
        item_code: l.item_code,
        quantity_ordered: parseFloat(l.quantity),
        quantity_received: parseFloat(l.pending_qty || 0),
        quantity_rejected: 0,
        unit_id: l.unit_id,
        unit_price: l.unit_price,
        batch_number: '', expiry_date: '', condition_notes: ''
      })));
    } catch {}
  };

  // PR handlers
  const addPRLine = () => setPRLines(p => [...p, { ...EMPTY_PR_LINE }]);
  const removePRLine = (i) => setPRLines(p => p.filter((_, idx) => idx !== i));
  const updatePRLine = (i, f, v) => setPRLines(p => p.map((l, idx) => idx === i ? { ...l, [f]: v } : l));

  const handleEditPR = async (pr) => {
    try {
      const { data } = await getPurchaseRequestByIdAPI(pr.id);
      const r = data.data;
      setEditingPRId(pr.id);
      setForm({ request_date: r.request_date?.slice(0, 10) || '', required_date: r.required_date?.slice(0, 10) || '', purpose: r.purpose || '', priority: r.priority || 'normal', currency_code: r.currency_code || 'AED', notes: r.notes || '' });
      setPRLines((r.lines || []).map(l => ({ item_description: l.item_description, item_code: l.item_code || '', quantity: l.quantity, estimated_price: l.estimated_price || 0 })));
      setModal('create_pr');
    } catch { toast.error('Failed to load purchase request details'); }
  };

  const handleDeletePR = async (pr) => {
    if (!window.confirm(`Delete purchase request ${pr.request_number}?\n\nThis cannot be undone.`)) return;
    try {
      await deletePurchaseRequestAPI(pr.id);
      toast.success(`Purchase request ${pr.request_number} deleted`);
      loadPRs(pagination.page || 1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to delete purchase request'); }
  };

  const handleDeleteGRN = async (grn) => {
    if (!window.confirm(`Delete GRN ${grn.grn_number}?\n\nThis will reverse the received quantities on the linked purchase order.`)) return;
    try {
      await deleteGRNAPI(grn.id);
      toast.success(`GRN ${grn.grn_number} deleted`);
      loadGRNs(pagination.page || 1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to delete GRN'); }
  };

  const handleCreatePR = async (e) => {
    e.preventDefault();
    if (!prLines.some(l => l.item_description)) return toast.error('Add at least one line item');
    setSaving(true);
    try {
      if (editingPRId) {
        await updatePurchaseRequestAPI(editingPRId, { ...form, lines: prLines });
        toast.success('Purchase request updated');
      } else {
        const { data } = await createPurchaseRequestAPI({ ...form, lines: prLines });
        toast.success(`Purchase request ${data.data?.request_number || ''} created`);
      }
      setModal(null); setEditingPRId(null);
      loadPRs(1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to save purchase request'); }
    setSaving(false);
  };

  const handleConvertToPO = async (pr) => {
    try {
      const { data } = await getPurchaseRequestByIdAPI(pr.id);
      const r = data.data;
      setConversionPR(r);
      setConversionForm({ supplier_id: '', po_date: new Date().toISOString().slice(0, 10), delivery_date: '', payment_terms: 30, currency_code: r.currency_code || 'AED', notes: r.purpose || '' });
      setConversionLines((r.lines || []).map(l => ({ item_description: l.item_description, item_code: l.item_code || '', quantity: l.quantity, unit_price: l.estimated_price || 0, notes: l.notes || '' })));
      setModal('convert_to_po');
    } catch { toast.error('Failed to load purchase request details'); }
  };

  const handleSubmitConversion = async (e) => {
    e.preventDefault();
    if (!conversionForm.supplier_id) return toast.error('Please select a supplier');
    if (!conversionLines.some(l => l.item_description)) return toast.error('At least one item is required');
    setSaving(true);
    try {
      const { data } = await createPOFromPRAPI(conversionPR.id, { ...conversionForm, lines: conversionLines });
      toast.success(`${data.data?.po_number || 'Purchase Order'} created successfully`);
      setModal(null); setConversionPR(null);
      loadPRs(pagination.page || 1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to create Purchase Order'); }
    setSaving(false);
  };

  const handleApprovePR = async () => {
    setSaving(true);
    try {
      await actionPurchaseRequestAPI(selected.id, { action: approveAction });
      toast.success(`Request ${approveAction === 'approve' ? 'approved' : 'rejected'}`);
      setModal(null);
      loadPRs(pagination.page || 1);
    } catch {}
    setSaving(false);
  };

  // GRN handlers
  const updateGrnLine = (i, f, v) => setGrnLines(p => p.map((l, idx) => idx === i ? { ...l, [f]: v } : l));

  const handleCreateGRN = async (e) => {
    e.preventDefault();
    if (!grnForm.po_id) return toast.error('Select a purchase order');
    if (!grnLines.some(l => l.quantity_received > 0)) return toast.error('At least one line must have received quantity');
    setSaving(true);
    try {
      const { data } = await createGRNAPI({ ...grnForm, lines: grnLines.filter(l => l.quantity_received > 0) });
      toast.success(`GRN ${data.data?.grn_number || ''} created`);
      setModal(null);
      loadGRNs(1);
    } catch {}
    setSaving(false);
  };

  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  return (
    <AppLayout title="Purchase Requests & GRN">
      <div className="page-header">
        <div>
          <h1 className="page-title">Purchase Requests & Goods Receipts</h1>
          <p className="page-subtitle">Manage internal purchase requests and record goods receipt notes</p>
        </div>
        <button className="btn btn-primary" onClick={() => { setEditingPRId(null); setForm({ ...EMPTY_PR, request_date: new Date().toISOString().slice(0, 10) }); setPRLines([{ ...EMPTY_PR_LINE }]); setModal(activeTab === 'pr' ? 'create_pr' : 'create_grn'); }}>
          <Plus size={16} /> {activeTab === 'pr' ? 'New Request' : 'New GRN'}
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '2px solid #e5e7eb', marginBottom: '20px', gap: '0' }}>
        {[['pr', 'Purchase Requests', ClipboardList], ['grn', 'Goods Receipts (GRN)', Truck]].map(([t, l, Icon]) => (
          <button key={t} onClick={() => { setActiveTab(t); setSearch(''); setStatusFilter(''); }}
            style={{ padding: '10px 20px', fontSize: '13px', fontWeight: activeTab === t ? 700 : 400, color: activeTab === t ? '#15803d' : '#6b7280', background: 'none', border: 'none', borderBottom: activeTab === t ? '2px solid #15803d' : '2px solid transparent', cursor: 'pointer', marginBottom: '-2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Icon size={14} />{l}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder={activeTab === 'pr' ? 'Search request number, purpose...' : 'Search GRN number, supplier...'} value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          {activeTab === 'pr' && (
            <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              {['draft','submitted','approved','rejected','converted','cancelled'].map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* PR Table */}
      {activeTab === 'pr' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
          ) : !prs.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><ClipboardList size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No purchase requests found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Number</th><th>Date</th><th>Requested By</th><th>Purpose</th><th>Priority</th><th>Lines</th><th>Est. Total</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {prs.map(r => (
                    <tr key={r.id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px' }}>{r.request_number}</span></td>
                      <td style={{ fontSize: '12px' }}>{r.request_date?.slice(0, 10)}</td>
                      <td style={{ fontSize: '13px' }}>{r.requested_by_name}</td>
                      <td style={{ fontSize: '12px', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.purpose || '—'}</td>
                      <td>
                        <span className={`badge ${r.priority === 'urgent' ? 'badge-red' : r.priority === 'high' ? 'badge-orange' : 'badge-gray'}`}>
                          {r.priority}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>{r.line_count}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(r.total_amount)}</td>
                      <td><span className={`badge ${PR_STATUS_COLORS[r.status] || 'badge-gray'}`}>{r.status}</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          {r.status === 'draft' && (
                            <>
                              <button className="btn btn-secondary btn-sm btn-icon" title="Edit" onClick={() => handleEditPR(r)}
                                style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}><Edit2 size={12} /></button>
                              {isSuperAdmin() && (
                                <button className="btn btn-secondary btn-sm btn-icon" title="Delete" onClick={() => handleDeletePR(r)}
                                  style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}><Trash2 size={12} /></button>
                              )}
                            </>
                          )}
                          {['draft', 'submitted'].includes(r.status) && (
                            <button className="btn btn-primary btn-sm btn-icon" title="Approve/Reject"
                              onClick={() => { setSelected(r); setApproveAction('approve'); setModal('approve_pr'); }}>
                              <CheckCircle size={12} />
                            </button>
                          )}
                          {r.status === 'approved' && (
                            <button className="btn btn-sm btn-icon" title="Convert to Purchase Order"
                              style={{ background: '#7c3aed', color: 'white', border: 'none', borderRadius: 7, padding: '4px 9px', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4, fontSize: '11px' }}
                              onClick={() => handleConvertToPO(r)}>
                              <ShoppingCart size={12} /> Convert to PO
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* GRN Table */}
      {activeTab === 'grn' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
          ) : !grns.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Truck size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No goods receipt notes found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>GRN Number</th><th>Date</th><th>PO Number</th><th>Supplier</th><th>Received By</th><th>Total Received</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {grns.map(g => (
                    <tr key={g.id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px' }}>{g.grn_number}</span></td>
                      <td style={{ fontSize: '12px' }}>{g.grn_date?.slice(0, 10)}</td>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px' }}>{g.po_number}</span></td>
                      <td style={{ fontSize: '13px' }}>{g.supplier_name}</td>
                      <td style={{ fontSize: '12px' }}>{g.received_by_name}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>{fmtAED(g.total_received)}</td>
                      <td><span className={`badge ${GRN_STATUS_COLORS[g.status] || 'badge-gray'}`}>{g.status}</span></td>
                      <td>
                        {isSuperAdmin() && (
                          <button className="btn btn-secondary btn-sm btn-icon" title="Delete GRN" onClick={() => handleDeleteGRN(g)}
                            style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}><Trash2 size={12} /></button>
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

      {/* Create PR Modal */}
      {modal === 'create_pr' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '680px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">{editingPRId ? 'Edit Purchase Request' : 'New Purchase Request'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => { setModal(null); setEditingPRId(null); }}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreatePR} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Request Date</label>
                  <input className="form-input" type="date" value={form.request_date} onChange={e => setForm(p => ({ ...p, request_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Required By</label>
                  <input className="form-input" type="date" value={form.required_date} onChange={e => setForm(p => ({ ...p, required_date: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-input" value={form.priority} onChange={e => setForm(p => ({ ...p, priority: e.target.value }))}>
                    {['low','normal','high','urgent'].map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Currency</label>
                  <select className="form-input" value={form.currency_code} onChange={e => setForm(p => ({ ...p, currency_code: e.target.value }))}>
                    {['AED','USD','EUR'].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Purpose / Justification</label>
                  <textarea className="form-input" rows={2} value={form.purpose} onChange={e => setForm(p => ({ ...p, purpose: e.target.value }))} placeholder="Describe what you need and why..." />
                </div>
              </div>

              {/* Lines */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>Items Required</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addPRLine}><Plus size={12} /> Add Item</button>
                </div>
                <div style={{ background: '#f8fafc', borderRadius: '8px', overflow: 'hidden', border: '1px solid #e5e7eb' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>#</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Description *</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Qty</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Est. Price</th>
                        <th style={{ padding: '8px 4px', width: '28px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {prLines.map((l, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '6px 10px', color: '#9ca3af' }}>{i + 1}</td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" style={{ padding: '5px 8px', fontSize: '12px' }} value={l.item_description} onChange={e => updatePRLine(i, 'item_description', e.target.value)} placeholder="Item description" required />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0.001" step="0.001" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '80px' }} value={l.quantity} onChange={e => updatePRLine(i, 'quantity', e.target.value)} />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0" step="0.01" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '100px' }} value={l.estimated_price} onChange={e => updatePRLine(i, 'estimated_price', e.target.value)} />
                          </td>
                          <td style={{ padding: '4px 4px' }}>
                            {prLines.length > 1 && <button type="button" onClick={() => removePRLine(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '4px' }}><X size={12} /></button>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ textAlign: 'right', marginTop: '8px', fontSize: '13px', fontWeight: 600, color: '#374151' }}>
                  Estimated Total: {prLines.reduce((s, l) => s + parseFloat(l.quantity || 0) * parseFloat(l.estimated_price || 0), 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })} {form.currency_code}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : editingPRId ? 'Update Request' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approve PR Modal */}
      {modal === 'approve_pr' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '420px' }}>
            <div className="card-header">
              <span className="card-title">Review Purchase Request</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', marginBottom: '16px' }}>
                <AlertCircle size={20} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 600 }}>{selected.request_number}</div>
                  <div style={{ fontSize: '13px', color: '#6b7280' }}>By {selected.requested_by_name}</div>
                  {selected.purpose && <div style={{ fontSize: '12px', color: '#9ca3af', marginTop: '4px' }}>{selected.purpose}</div>}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Action</label>
                <select className="form-input" value={approveAction} onChange={e => setApproveAction(e.target.value)}>
                  <option value="approve">Approve</option>
                  <option value="reject">Reject</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button className={`btn ${approveAction === 'approve' ? 'btn-primary' : 'btn-danger'}`} onClick={handleApprovePR} disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Processing...</> : approveAction === 'approve' ? 'Approve' : 'Reject'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create GRN Modal */}
      {modal === 'create_grn' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">New Goods Receipt Note</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateGRN} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Receipt Date</label>
                  <input className="form-input" type="date" value={grnForm.grn_date} onChange={e => setGrnForm(p => ({ ...p, grn_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Purchase Order</label>
                  <select className="form-input" value={grnForm.po_id} onChange={e => { setGrnForm(p => ({ ...p, po_id: e.target.value })); loadPOLines(e.target.value); }} required>
                    <option value="">Select approved PO...</option>
                    {approvedPOs.map(p => <option key={p.id} value={p.id}>{p.po_number} — {p.supplier_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Receiving Warehouse</label>
                  <select className="form-input" value={grnForm.warehouse_id} onChange={e => setGrnForm(p => ({ ...p, warehouse_id: e.target.value }))} required>
                    {warehouses.length === 0 && <option value={1}>Main Warehouse</option>}
                    {warehouses.map(w => <option key={w.id} value={w.id}>{w.warehouse_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Delivery Note #</label>
                  <input className="form-input" value={grnForm.delivery_note} onChange={e => setGrnForm(p => ({ ...p, delivery_note: e.target.value }))} placeholder="Supplier delivery note no." />
                </div>
                <div className="form-group">
                  <label className="form-label">Supplier Invoice Ref</label>
                  <input className="form-input" value={grnForm.invoice_ref} onChange={e => setGrnForm(p => ({ ...p, invoice_ref: e.target.value }))} placeholder="Supplier invoice number" />
                </div>
                <div className="form-group" style={{ gridColumn: '2/-1' }}>
                  <label className="form-label">Notes</label>
                  <input className="form-input" value={grnForm.notes} onChange={e => setGrnForm(p => ({ ...p, notes: e.target.value }))} placeholder="Any notes about this receipt..." />
                </div>
              </div>

              {/* GRN Lines */}
              {grnLines.length > 0 ? (
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px' }}>Items to Receive</div>
                  <div style={{ background: '#f8fafc', borderRadius: '8px', overflow: 'hidden', border: '1px solid #e5e7eb' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#f1f5f9' }}>
                          <th style={{ padding: '8px 10px', textAlign: 'left' }}>Description</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Ordered</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Received</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Rejected</th>
                          <th style={{ padding: '8px 10px', textAlign: 'left' }}>Batch #</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grnLines.map((l, i) => (
                          <tr key={i} style={{ borderTop: '1px solid #e5e7eb' }}>
                            <td style={{ padding: '8px 10px' }}>
                              <div>{l.item_description}</div>
                              {l.item_code && <div style={{ fontSize: '11px', color: '#9ca3af' }}>{l.item_code}</div>}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{l.quantity_ordered.toFixed(2)}</td>
                            <td style={{ padding: '4px 6px' }}>
                              <input className="form-input" type="number" min="0" max={l.quantity_ordered} step="0.001" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '80px' }}
                                value={l.quantity_received} onChange={e => updateGrnLine(i, 'quantity_received', parseFloat(e.target.value))} />
                            </td>
                            <td style={{ padding: '4px 6px' }}>
                              <input className="form-input" type="number" min="0" step="0.001" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '80px' }}
                                value={l.quantity_rejected} onChange={e => updateGrnLine(i, 'quantity_rejected', parseFloat(e.target.value))} />
                            </td>
                            <td style={{ padding: '4px 6px' }}>
                              <input className="form-input" style={{ padding: '5px 8px', fontSize: '12px', width: '100px' }}
                                value={l.batch_number} onChange={e => updateGrnLine(i, 'batch_number', e.target.value)} placeholder="Batch / Lot #" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : grnForm.po_id ? (
                <div style={{ textAlign: 'center', padding: '24px', color: '#9ca3af', background: '#f9fafb', borderRadius: '8px' }}>
                  All items on this PO have already been received.
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '24px', color: '#9ca3af', background: '#f9fafb', borderRadius: '8px' }}>
                  Select an approved purchase order to load items.
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving || !grnLines.length}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Confirm Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Convert to PO Modal */}
      {modal === 'convert_to_po' && conversionPR && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <div>
                <span className="card-title">Convert to Purchase Order</span>
                <div style={{ fontSize: '12px', color: '#6b7280', marginTop: 2 }}>From PR: <strong>{conversionPR.request_number}</strong></div>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSubmitConversion} style={{ padding: '20px' }}>
              {/* PO Header */}
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '12px 16px', marginBottom: 20, fontSize: 12, color: '#15803d' }}>
                Review and confirm the details below. Enter the agreed supplier and unit prices before creating the Purchase Order.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Supplier</label>
                  <select className="form-input" value={conversionForm.supplier_id} onChange={e => setConversionForm(p => ({ ...p, supplier_id: e.target.value }))} required>
                    <option value="">Select supplier...</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name} ({s.supplier_code})</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">PO Date</label>
                  <input className="form-input" type="date" value={conversionForm.po_date} onChange={e => setConversionForm(p => ({ ...p, po_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Delivery Date</label>
                  <input className="form-input" type="date" value={conversionForm.delivery_date} onChange={e => setConversionForm(p => ({ ...p, delivery_date: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Terms (days)</label>
                  <input className="form-input" type="number" min="0" value={conversionForm.payment_terms} onChange={e => setConversionForm(p => ({ ...p, payment_terms: e.target.value }))} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">PO Notes</label>
                  <textarea className="form-input" rows={2} value={conversionForm.notes} onChange={e => setConversionForm(p => ({ ...p, notes: e.target.value }))} placeholder="Delivery terms, special conditions..." />
                </div>
              </div>

              {/* Line Items */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>Line Items</span>
                  <span style={{ fontSize: '12px', color: '#6b7280' }}>Review and edit quantities / unit prices</span>
                </div>
                <div style={{ background: '#f8fafc', borderRadius: '8px', overflow: 'auto', border: '1px solid #e5e7eb' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: 700 }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Description</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, width: 100 }}>Item Code</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, width: 80 }}>Qty</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, width: 110 }}>Unit Price</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Technical Specs</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, width: 110 }}>Line Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {conversionLines.map((l, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" style={{ padding: '4px 7px', fontSize: '12px' }}
                              value={l.item_description} onChange={e => setConversionLines(p => p.map((x, idx) => idx === i ? { ...x, item_description: e.target.value } : x))} />
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" style={{ padding: '4px 7px', fontSize: '12px' }}
                              value={l.item_code} onChange={e => setConversionLines(p => p.map((x, idx) => idx === i ? { ...x, item_code: e.target.value } : x))} placeholder="Code" />
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" type="number" min="0.001" step="any" style={{ padding: '4px 7px', fontSize: '12px', textAlign: 'right', width: '70px' }}
                              value={l.quantity} onChange={e => setConversionLines(p => p.map((x, idx) => idx === i ? { ...x, quantity: e.target.value } : x))} />
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" type="number" min="0" step="0.01" style={{ padding: '4px 7px', fontSize: '12px', textAlign: 'right', width: '90px' }}
                              value={l.unit_price} onChange={e => setConversionLines(p => p.map((x, idx) => idx === i ? { ...x, unit_price: e.target.value } : x))} placeholder="0.00" />
                          </td>
                          <td style={{ padding: '5px 8px', fontSize: '11px', color: '#475569' }}>{l.notes || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, fontSize: '12px' }}>
                            {(parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0)).toLocaleString('en-AE', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f8fafc' }}>
                        <td colSpan={5} style={{ padding: '8px 10px', fontWeight: 700, textAlign: 'right', fontSize: '13px' }}>Total:</td>
                        <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 700, textAlign: 'right', fontSize: '13px', color: '#168447' }}>
                          {conversionLines.reduce((s, l) => s + parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0), 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })} {conversionForm.currency_code}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Creating PO...</> : <><ShoppingCart size={14} /> Create Purchase Order</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
