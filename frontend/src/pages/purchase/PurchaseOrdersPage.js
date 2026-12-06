import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getPurchaseOrdersAPI, getPurchaseOrderAPI, createPurchaseOrderAPI,
  updatePurchaseOrderAPI, deletePurchaseOrderAPI,
  actionPurchaseOrderAPI, getSuppliersListAPI
} from '../../api/purchase';
import { Plus, Search, Eye, CheckCircle, X, Loader2, ShoppingCart, FileText, Package, AlertCircle, Edit2, Trash2, Download } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { exportPurchaseOrderPDF } from '../../utils/pdfExport';
import toast from 'react-hot-toast';

const STATUS_COLORS = {
  draft: 'badge-gray', submitted: 'badge-blue', approved: 'badge-green',
  sent: 'badge-purple', partial: 'badge-orange', received: 'badge-green',
  invoiced: 'badge-blue', closed: 'badge-gray', cancelled: 'badge-red'
};

const EMPTY_FORM = {
  po_date: new Date().toISOString().slice(0, 10),
  delivery_date: '', supplier_id: '', currency_code: 'AED', exchange_rate: 1,
  discount_amount: 0, shipping_cost: 0, other_charges: 0, payment_terms: 30,
  notes: '', terms_conditions: ''
};

const EMPTY_LINE = { item_description: '', item_code: '', quantity: 1, unit_price: 0, discount_pct: 0, notes: '' };

export default function PurchaseOrdersPage() {
  const { isSuperAdmin } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [suppliers, setSuppliers] = useState([]);
  const [modal, setModal] = useState(null); // 'create' | 'view' | 'approve'
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [saving, setSaving] = useState(false);
  const [approveAction, setApproveAction] = useState('approve');
  const [editingPOId, setEditingPOId] = useState(null);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getPurchaseOrdersAPI({ search, status: statusFilter, page, limit: 15 });
      setOrders(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, statusFilter]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => {
    getSuppliersListAPI().then(r => setSuppliers(r.data.data || [])).catch(() => {});
  }, []);

  const openCreate = () => {
    setEditingPOId(null);
    setForm({ ...EMPTY_FORM, po_date: new Date().toISOString().slice(0, 10) });
    setLines([{ ...EMPTY_LINE }]);
    setModal('create');
  };

  const handleEditPO = async (order) => {
    try {
      const { data } = await getPurchaseOrderAPI(order.id);
      const po = data.data || data;
      setEditingPOId(order.id);
      setForm({
        po_date: po.po_date?.slice(0, 10) || '',
        delivery_date: po.delivery_date?.slice(0, 10) || '',
        supplier_id: po.supplier_id || '',
        currency_code: po.currency_code || 'AED',
        exchange_rate: po.exchange_rate || 1,
        discount_amount: po.discount_amount || 0,
        shipping_cost: po.shipping_cost || 0,
        other_charges: po.other_charges || 0,
        payment_terms: po.payment_terms || 30,
        notes: po.notes || '',
        terms_conditions: po.terms_conditions || ''
      });
      setLines((po.lines || []).map(l => ({
        item_description: l.item_description,
        item_code: l.item_code || '',
        quantity: l.quantity,
        unit_price: l.unit_price,
        discount_pct: l.discount_pct || 0,
        notes: l.notes || ''
      })));
      setModal('create');
    } catch { toast.error('Failed to load purchase order details'); }
  };

  const handleDeletePO = async (order) => {
    if (!window.confirm(`Delete purchase order ${order.po_number}?\n\nThis cannot be undone.`)) return;
    try {
      await deletePurchaseOrderAPI(order.id);
      toast.success(`Purchase order ${order.po_number} deleted`);
      load(pagination.page || 1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to delete purchase order'); }
  };

  const openView = async (order) => {
    setSelected(null);
    setModal('view');
    try {
      const { data } = await getPurchaseOrderAPI(order.id);
      setSelected(data.data || data);
    } catch { setModal(null); }
  };

  const openApprove = (order) => { setSelected(order); setApproveAction('approve'); setModal('approve'); };

  const addLine = () => setLines(p => [...p, { ...EMPTY_LINE }]);
  const removeLine = (i) => setLines(p => p.filter((_, idx) => idx !== i));
  const updateLine = (i, field, value) => setLines(p => p.map((l, idx) => idx === i ? { ...l, [field]: value } : l));

  const lineSubtotal = (l) => parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0) * (1 - parseFloat(l.discount_pct || 0) / 100);
  const orderSubtotal = lines.reduce((s, l) => s + lineSubtotal(l), 0);
  const orderTotal = orderSubtotal - parseFloat(form.discount_amount || 0) + parseFloat(form.shipping_cost || 0) + parseFloat(form.other_charges || 0);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.supplier_id) return toast.error('Select a supplier');
    if (lines.some(l => !l.item_description)) return toast.error('All lines must have a description');
    setSaving(true);
    try {
      if (editingPOId) {
        await updatePurchaseOrderAPI(editingPOId, { ...form, lines });
        toast.success('Purchase order updated');
      } else {
        const { data } = await createPurchaseOrderAPI({ ...form, lines });
        toast.success(`Purchase Order ${data.data?.po_number || ''} created`);
      }
      setModal(null); setEditingPOId(null);
      load(1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to save purchase order'); }
    setSaving(false);
  };

  const handleApprove = async () => {
    setSaving(true);
    try {
      await actionPurchaseOrderAPI(selected.id, { action: approveAction });
      toast.success(`Purchase order ${approveAction === 'approve' ? 'approved' : 'rejected'}`);
      setModal(null);
      load(pagination.page || 1);
    } catch {}
    setSaving(false);
  };

  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  return (
    <AppLayout title="Purchase Orders">
      <div className="page-header">
        <div>
          <h1 className="page-title">Purchase Orders</h1>
          <p className="page-subtitle">Create and manage purchase orders with supplier approval workflow</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> New PO</button>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Total Orders', val: orders.length, color: '#374151' },
          { label: 'Pending Approval', val: orders.filter(o => o.approval_status === 'pending' && !['cancelled','closed'].includes(o.status)).length, color: '#d97706' },
          { label: 'In Progress', val: orders.filter(o => ['approved','sent','partial'].includes(o.status)).length, color: '#2563eb' },
          { label: 'Received', val: orders.filter(o => o.status === 'received').length, color: '#15803d' },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: c.color, marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search PO number or supplier..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {['draft','submitted','approved','sent','partial','received','invoiced','closed','cancelled'].map(s => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading purchase orders...</div>
        ) : !orders.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}>
            <ShoppingCart size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No purchase orders found.
          </div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>PO Number</th><th>Date</th><th>Supplier</th><th>Lines</th>
                  <th>Total (AED)</th><th>Delivery</th><th>Payment Status</th><th>Approval</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map(o => {
                  const invoicedAmt  = parseFloat(o.invoiced_amount || 0);
                  const paidAmt      = parseFloat(o.amount_paid || 0);
                  const balanceDue   = parseFloat(o.balance_due || 0);
                  const totalAmt     = parseFloat(o.total_amount || 0);
                  const statuses     = (o.invoice_statuses || '').split(',').filter(Boolean);
                  const allPaid      = statuses.length > 0 && statuses.every(s => s === 'paid');
                  const anyPartial   = statuses.some(s => s === 'partial');
                  const anyPosted    = statuses.some(s => s === 'posted');
                  const payBadgeColor = allPaid ? '#15803d' : anyPartial ? '#d97706' : anyPosted ? '#2563eb' : '#6b7280';
                  const payBadgeBg   = allPaid ? '#d1fae5' : anyPartial ? '#fef3c7' : anyPosted ? '#eff6ff' : '#f3f4f6';
                  const payLabel     = allPaid ? 'Paid' : anyPartial ? 'Partial' : anyPosted ? 'Invoiced' : invoicedAmt > 0 ? 'Pending' : '—';
                  return (
                  <tr key={o.id}>
                    <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px' }}>{o.po_number}</span></td>
                    <td style={{ fontSize: '12px' }}>{o.po_date?.slice(0, 10)}</td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '13px' }}>{o.supplier_name}</div>
                      <div style={{ fontSize: '11px', color: '#9ca3af' }}>{o.currency_code}</div>
                    </td>
                    <td style={{ textAlign: 'center' }}>{o.line_count}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '13px', fontWeight: 600 }}>{fmtAED(o.total_amount)}</td>
                    <td style={{ fontSize: '12px', color: '#6b7280' }}>{o.delivery_date?.slice(0, 10) || '—'}</td>
                    <td>
                      {invoicedAmt > 0 ? (
                        <div>
                          <span style={{ background: payBadgeBg, color: payBadgeColor, padding: '2px 8px', borderRadius: 20, fontSize: '11px', fontWeight: 700 }}>{payLabel}</span>
                          <div style={{ fontSize: '11px', color: '#6b7280', marginTop: 3 }}>
                            Paid: <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#15803d' }}>{fmtAED(paidAmt)}</span>
                          </div>
                          {balanceDue > 0.01 && (
                            <div style={{ fontSize: '11px', color: '#dc2626', marginTop: 1 }}>
                              Due: <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{fmtAED(balanceDue)}</span>
                            </div>
                          )}
                          {o.invoice_numbers && (
                            <div style={{ fontSize: '10px', color: '#9ca3af', marginTop: 2, fontFamily: 'monospace' }}>{o.invoice_numbers}</div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: '#9ca3af', fontSize: '12px' }}>Not invoiced</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${o.approval_status === 'approved' ? 'badge-green' : o.approval_status === 'rejected' ? 'badge-red' : 'badge-orange'}`}>
                        {o.approval_status}
                      </span>
                    </td>
                    <td><span className={`badge ${STATUS_COLORS[o.status] || 'badge-gray'}`}>{o.status}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button className="btn btn-secondary btn-sm btn-icon" title="View" onClick={() => openView(o)}><Eye size={12} /></button>
                        {o.status === 'draft' && (
                          <>
                            <button className="btn btn-secondary btn-sm btn-icon" title="Edit" onClick={() => handleEditPO(o)}
                              style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}><Edit2 size={12} /></button>
                            {isSuperAdmin() && (
                              <button className="btn btn-secondary btn-sm btn-icon" title="Delete" onClick={() => handleDeletePO(o)}
                                style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}><Trash2 size={12} /></button>
                            )}
                          </>
                        )}
                        {o.approval_status === 'pending' && !['cancelled','closed'].includes(o.status) && (
                          <button className="btn btn-primary btn-sm btn-icon" title="Approve/Reject" onClick={() => openApprove(o)}><CheckCircle size={12} /></button>
                        )}
                        <button
                          title="Export PDF"
                          onClick={() => exportPurchaseOrderPDF({ ...o, po_no: o.po_number })}
                          style={{ background: 'none', border: '1px solid #e5e7eb', cursor: 'pointer', color: '#6b7280', padding: '4px 6px', borderRadius: '6px', display: 'flex', alignItems: 'center' }}
                          onMouseEnter={e => { e.currentTarget.style.background = '#f0fdf4'; e.currentTarget.style.color = '#15803d'; e.currentTarget.style.borderColor = '#86efac'; }}
                          onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = '#6b7280'; e.currentTarget.style.borderColor = '#e5e7eb'; }}
                        >
                          <Download size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pagination.totalPages > 1 && (
          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #f3f4f6' }}>
            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1).map(p => (
              <button key={p} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => load(p)}>{p}</button>
            ))}
          </div>
        )}
      </div>

      {/* Create PO Modal */}
      {modal === 'create' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">{editingPOId ? 'Edit Purchase Order' : 'New Purchase Order'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => { setModal(null); setEditingPOId(null); }}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreate} style={{ padding: '20px' }}>
              {/* Header fields */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">PO Date</label>
                  <input className="form-input" type="date" value={form.po_date} onChange={e => setForm(p => ({ ...p, po_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Expected Delivery</label>
                  <input className="form-input" type="date" value={form.delivery_date} onChange={e => setForm(p => ({ ...p, delivery_date: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Supplier</label>
                  <select className="form-input" value={form.supplier_id} onChange={e => {
                    const sup = suppliers.find(s => s.id === parseInt(e.target.value));
                    setForm(p => ({ ...p, supplier_id: e.target.value, currency_code: sup?.currency_code || 'AED', payment_terms: sup?.payment_terms || 30 }));
                  }} required>
                    <option value="">Select supplier...</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Currency</label>
                  <select className="form-input" value={form.currency_code} onChange={e => setForm(p => ({ ...p, currency_code: e.target.value }))}>
                    {['AED', 'USD', 'EUR', 'GBP', 'INR', 'CNY', 'SAR'].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Terms (days)</label>
                  <input className="form-input" type="number" min="0" value={form.payment_terms} onChange={e => setForm(p => ({ ...p, payment_terms: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Shipping Cost</label>
                  <input className="form-input" type="number" min="0" step="0.01" value={form.shipping_cost} onChange={e => setForm(p => ({ ...p, shipping_cost: e.target.value }))} />
                </div>
              </div>

              {/* Lines */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#374151' }}>Order Lines</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addLine}><Plus size={12} /> Add Line</button>
                </div>
                <div style={{ background: '#f8fafc', borderRadius: '8px', overflow: 'hidden', border: '1px solid #e5e7eb' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700 }}>#</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700 }}>Description *</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>Qty</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>Unit Price</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>Disc%</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>Subtotal</th>
                        <th style={{ padding: '8px 4px', width: '28px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '6px 10px', color: '#9ca3af' }}>{i + 1}</td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" style={{ padding: '5px 8px', fontSize: '12px' }}
                              value={l.item_description} onChange={e => updateLine(i, 'item_description', e.target.value)}
                              placeholder="Item description" required />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0.001" step="0.001" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '70px' }}
                              value={l.quantity} onChange={e => updateLine(i, 'quantity', e.target.value)} />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0" step="0.0001" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '90px' }}
                              value={l.unit_price} onChange={e => updateLine(i, 'unit_price', e.target.value)} />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0" max="100" step="0.01" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '60px' }}
                              value={l.discount_pct} onChange={e => updateLine(i, 'discount_pct', e.target.value)} />
                          </td>
                          <td style={{ padding: '6px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>
                            {lineSubtotal(l).toLocaleString('en-AE', { minimumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: '4px 4px' }}>
                            {lines.length > 1 && (
                              <button type="button" onClick={() => removeLine(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '4px' }}>
                                <X size={12} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totals */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
                <div style={{ width: '260px', background: '#f8fafc', borderRadius: '8px', padding: '12px 16px' }}>
                  {[
                    ['Subtotal', orderSubtotal],
                    ['Discount', -parseFloat(form.discount_amount || 0)],
                    ['Shipping', parseFloat(form.shipping_cost || 0)],
                    ['Other Charges', parseFloat(form.other_charges || 0)],
                  ].map(([l, v]) => (
                    <div key={l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                      <span style={{ color: '#6b7280' }}>{l}</span>
                      <span style={{ fontFamily: 'monospace' }}>{v.toLocaleString('en-AE', { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                  <div style={{ borderTop: '1px solid #d1d5db', marginTop: '8px', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 700 }}>
                    <span>Total ({form.currency_code})</span>
                    <span style={{ fontFamily: 'monospace', color: '#15803d' }}>{orderTotal.toLocaleString('en-AE', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label">Notes</label>
                <textarea className="form-input" rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Delivery instructions, special requirements..." />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : editingPOId ? 'Update Purchase Order' : 'Create Purchase Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {modal === 'view' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header">
              <span className="card-title">Purchase Order Detail</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            {!selected ? (
              <div style={{ textAlign: 'center', padding: '40px' }}><div className="spinner" style={{ margin: 'auto' }} /></div>
            ) : (
              <div style={{ padding: '20px' }}>
                {/* Header */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                  <div>
                    <div style={{ fontSize: '20px', fontWeight: 800, fontFamily: 'monospace', color: '#15803d' }}>{selected.po_number}</div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>Date: {selected.po_date?.slice(0, 10)}</div>
                    {selected.delivery_date && <div style={{ fontSize: '12px', color: '#6b7280' }}>Delivery: {selected.delivery_date?.slice(0, 10)}</div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span className={`badge ${STATUS_COLORS[selected.status] || 'badge-gray'}`} style={{ fontSize: '12px' }}>{selected.status}</span>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '4px' }}>Approval: {selected.approval_status}</div>
                  </div>
                </div>

                <div style={{ background: '#f8fafc', borderRadius: '8px', padding: '12px 16px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', marginBottom: '6px' }}>Supplier</div>
                  <div style={{ fontWeight: 700 }}>{selected.supplier_name}</div>
                  {selected.supplier_email && <div style={{ fontSize: '12px', color: '#6b7280' }}>{selected.supplier_email}</div>}
                </div>

                {/* Lines table */}
                {selected.lines && (
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginBottom: '8px' }}>Order Lines</div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#f1f5f9' }}>
                          <th style={{ padding: '8px 10px', textAlign: 'left' }}>#</th>
                          <th style={{ padding: '8px 10px', textAlign: 'left' }}>Description</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Qty</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Rcvd</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Unit Price</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selected.lines.map(l => (
                          <tr key={l.id} style={{ borderTop: '1px solid #e5e7eb' }}>
                            <td style={{ padding: '8px 10px', color: '#9ca3af' }}>{l.line_no}</td>
                            <td style={{ padding: '8px 10px' }}>
                              <div>{l.item_description}</div>
                              {l.item_code && <div style={{ fontSize: '11px', color: '#9ca3af' }}>{l.item_code}</div>}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{parseFloat(l.quantity).toFixed(2)}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', color: parseFloat(l.quantity_received) >= parseFloat(l.quantity) ? '#15803d' : '#d97706' }}>
                              {parseFloat(l.quantity_received || 0).toFixed(2)}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{fmtAED(l.unit_price)}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmtAED(l.line_subtotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Totals */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
                  <div style={{ width: '260px', background: '#f8fafc', borderRadius: '8px', padding: '12px 16px' }}>
                    {[
                      ['Subtotal', selected.subtotal],
                      ['Discount', -(selected.discount_amount || 0)],
                      ['Tax', selected.tax_amount],
                      ['Shipping', selected.shipping_cost],
                    ].map(([l, v]) => (
                      <div key={l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                        <span style={{ color: '#6b7280' }}>{l}</span>
                        <span style={{ fontFamily: 'monospace' }}>{fmtAED(v)}</span>
                      </div>
                    ))}
                    <div style={{ borderTop: '1px solid #d1d5db', marginTop: '8px', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                      <span>Total</span>
                      <span style={{ fontFamily: 'monospace', color: '#15803d', fontSize: '15px' }}>{fmtAED(selected.total_amount)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginTop: '6px', color: '#6b7280' }}>
                      <span>Received</span><span style={{ fontFamily: 'monospace' }}>{fmtAED(selected.amount_received)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#6b7280' }}>
                      <span>Billed</span><span style={{ fontFamily: 'monospace' }}>{fmtAED(selected.amount_billed)}</span>
                    </div>
                  </div>
                </div>

                {selected.notes && <div style={{ padding: '10px 14px', background: '#fffbeb', borderRadius: '8px', fontSize: '13px', color: '#92400e', marginBottom: '16px' }}>{selected.notes}</div>}

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                  {selected.approval_status === 'pending' && (
                    <button className="btn btn-primary" onClick={() => { setModal(null); setTimeout(() => openApprove(selected), 100); }}>
                      <CheckCircle size={14} /> Approve / Reject
                    </button>
                  )}
                  <button className="btn btn-secondary" onClick={() => setModal(null)}>Close</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Approve Modal */}
      {modal === 'approve' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '420px' }}>
            <div className="card-header">
              <span className="card-title">Approve Purchase Order</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', marginBottom: '20px' }}>
                <AlertCircle size={20} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 600 }}>{selected.po_number}</div>
                  <div style={{ fontSize: '13px', color: '#6b7280' }}>{selected.supplier_name} — AED {fmtAED(selected.total_amount)}</div>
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
                <button className={`btn ${approveAction === 'approve' ? 'btn-primary' : 'btn-danger'}`} onClick={handleApprove} disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Processing...</> : approveAction === 'approve' ? 'Approve PO' : 'Reject PO'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
