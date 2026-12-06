import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getQuotationsAPI, createQuotationAPI, getQuotationByIdAPI, updateQuotationStatusAPI, convertQuotationToSOAPI, getCustomersListAPI } from '../../api/sales';
import { getProductsListAPI } from '../../api/inventory';
import { Plus, Search, Eye, CheckCircle, X, Loader2, FileText, ArrowRight, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

const STATUS_COLORS = {
  draft: 'badge-gray', sent: 'badge-blue', accepted: 'badge-green',
  rejected: 'badge-red', expired: 'badge-orange', converted: 'badge-purple'
};

const EMPTY_LINE = { product_id: '', description: '', quantity: 1, unit_price: 0, discount_pct: 0 };

export default function SalesQuotationsPage() {
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [modal, setModal] = useState(null);
  const [viewQt, setViewQt] = useState(null);
  const [form, setForm] = useState({});
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getQuotationsAPI({ search, status: statusFilter, page, limit: 20 });
      setQuotations(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, statusFilter]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => {
    getCustomersListAPI().then(r => setCustomers(r.data.data || [])).catch(() => {});
    getProductsListAPI().then(r => setProducts(r.data.data || [])).catch(() => {});
  }, []);

  const openCreate = () => {
    setForm({ customer_id: '', quotation_date: new Date().toISOString().slice(0, 10), valid_until: '', currency_code: 'AED', discount_amount: 0, shipping_cost: 0, payment_terms: 30, delivery_terms: 'FOB', notes: '' });
    setLines([{ ...EMPTY_LINE }]);
    setModal('create');
  };

  const openView = async (q) => {
    try {
      const { data } = await getQuotationByIdAPI(q.id);
      setViewQt(data.data);
      setModal('view');
    } catch {}
  };

  const addLine = () => setLines(p => [...p, { ...EMPTY_LINE }]);
  const removeLine = (i) => { if (lines.length > 1) setLines(p => p.filter((_, idx) => idx !== i)); };
  const updateLine = (i, field, val) => setLines(p => p.map((l, idx) => idx === i ? { ...l, [field]: val } : l));

  const handleProductSelect = (i, productId) => {
    const prod = products.find(p => p.id === parseInt(productId));
    setLines(prev => prev.map((l, idx) => idx === i
      ? { ...l, product_id: productId, description: prod?.product_name || '', unit_price: prod?.selling_price || 0 }
      : l
    ));
  };

  const lineSubtotal = (l) => parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0) * (1 - parseFloat(l.discount_pct || 0) / 100);
  const linesTotal = lines.reduce((s, l) => s + lineSubtotal(l), 0);
  const grandTotal = linesTotal - parseFloat(form.discount_amount || 0) + parseFloat(form.shipping_cost || 0);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.customer_id) return toast.error('Customer is required');
    if (lines.some(l => !l.description || !l.quantity || !l.unit_price)) return toast.error('All line items need description, quantity and price');
    setSaving(true);
    try {
      await createQuotationAPI({ ...form, lines });
      toast.success('Quotation created');
      setModal(null); load(1);
    } catch {}
    setSaving(false);
  };

  const handleUpdateStatus = async (id, status) => {
    try {
      await updateQuotationStatusAPI(id, { status });
      toast.success(`Quotation marked as ${status}`);
      load(pagination.page || 1);
      if (modal === 'view') {
        const { data } = await getQuotationByIdAPI(id);
        setViewQt(data.data);
      }
    } catch {}
  };

  const handleConvert = async (id) => {
    setSaving(true);
    try {
      const { data } = await convertQuotationToSOAPI(id, {});
      toast.success(`Sales Order ${data.data.order_number} created`);
      setModal(null); load(1);
    } catch {}
    setSaving(false);
  };

  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });

  const totals = { active: quotations.filter(q => ['draft','sent'].includes(q.status)).length, accepted: quotations.filter(q => q.status === 'accepted').length, totalValue: quotations.filter(q => q.status !== 'rejected').reduce((s, q) => s + parseFloat(q.total_amount || 0), 0) };

  return (
    <AppLayout title="Sales Quotations">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales Quotations</h1>
          <p className="page-subtitle">Create and manage price quotations for customers</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> New Quotation</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Active Quotations', val: totals.active, color: '#16a34a' },
          { label: 'Accepted', val: totals.accepted, color: '#2563eb' },
          { label: 'Pipeline Value', val: `AED ${fmtAED(totals.totalValue)}`, color: '#7c3aed' },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: c.color, marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '200px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search quotation # or customer..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {['draft','sent','accepted','rejected','expired','converted'].map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
        ) : !quotations.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><FileText size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No quotations found.</div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Quotation #</th><th>Customer</th><th>Date</th><th>Valid Until</th><th>Status</th><th style={{ textAlign: 'right' }}>Total</th><th></th></tr>
              </thead>
              <tbody>
                {quotations.map(q => (
                  <tr key={q.id}>
                    <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12px' }}>{q.quotation_number}</span></td>
                    <td style={{ fontWeight: 500 }}>{q.customer_name}</td>
                    <td style={{ fontSize: '12px' }}>{q.quotation_date?.slice(0, 10)}</td>
                    <td style={{ fontSize: '12px', color: q.valid_until && new Date(q.valid_until) < new Date() && q.status === 'sent' ? '#dc2626' : '#6b7280' }}>
                      {q.valid_until?.slice(0, 10) || '—'}
                    </td>
                    <td><span className={`badge ${STATUS_COLORS[q.status] || 'badge-gray'}`}>{q.status}</span></td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, fontSize: '12px' }}>AED {fmtAED(q.total_amount)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn btn-secondary btn-sm btn-icon" onClick={() => openView(q)} title="View"><Eye size={13} /></button>
                        {q.status === 'draft' && <button className="btn btn-secondary btn-sm" style={{ fontSize: '11px' }} onClick={() => handleUpdateStatus(q.id, 'sent')}>Send</button>}
                        {q.status === 'sent' && <button className="btn btn-secondary btn-sm" style={{ fontSize: '11px', color: '#16a34a' }} onClick={() => handleUpdateStatus(q.id, 'accepted')}>Accept</button>}
                        {q.status === 'accepted' && <button className="btn btn-primary btn-sm" style={{ fontSize: '11px' }} onClick={() => handleConvert(q.id)}>→ Convert to SO</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pagination.totalPages > 1 && (
          <div style={{ padding: '12px 16px', display: 'flex', gap: '8px', justifyContent: 'center' }}>
            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1).map(p => (
              <button key={p} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => load(p)}>{p}</button>
            ))}
          </div>
        )}
      </div>

      {/* Create Modal */}
      {modal === 'create' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px', maxHeight: '90vh', overflow: 'auto' }}>
            <div className="card-header">
              <span className="card-title">New Quotation</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreate} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Customer</label>
                  <select className="form-input" value={form.customer_id || ''} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))} required>
                    <option value="">Select customer...</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Quotation Date</label>
                  <input {...inp('quotation_date', 'date')} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Valid Until</label>
                  <input {...inp('valid_until', 'date')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Terms (days)</label>
                  <input {...inp('payment_terms', 'number')} min="0" />
                </div>
                <div className="form-group">
                  <label className="form-label">Delivery Terms</label>
                  <select className="form-input" value={form.delivery_terms || ''} onChange={e => setForm(p => ({ ...p, delivery_terms: e.target.value }))}>
                    {['EXW','FCA','FAS','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP'].map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              {/* Line Items */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontWeight: 700, fontSize: '12px', textTransform: 'uppercase', color: '#374151', marginBottom: '8px' }}>Line Items</div>
                <div style={{ background: '#f8fafc', borderRadius: '8px', overflow: 'hidden', border: '1px solid #e5e7eb' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9' }}>
                        <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600 }}>Product</th>
                        <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600 }}>Description</th>
                        <th style={{ padding: '8px', textAlign: 'right', fontWeight: 600, width: '80px' }}>Qty</th>
                        <th style={{ padding: '8px', textAlign: 'right', fontWeight: 600, width: '110px' }}>Unit Price</th>
                        <th style={{ padding: '8px', textAlign: 'right', fontWeight: 600, width: '70px' }}>Disc%</th>
                        <th style={{ padding: '8px', textAlign: 'right', fontWeight: 600, width: '110px' }}>Subtotal</th>
                        <th style={{ width: '32px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '6px 8px' }}>
                            <select className="form-input" style={{ padding: '4px 6px', fontSize: '11px' }} value={l.product_id} onChange={e => handleProductSelect(i, e.target.value)}>
                              <option value="">—</option>
                              {products.map(p => <option key={p.id} value={p.id}>{p.product_code}</option>)}
                            </select>
                          </td>
                          <td style={{ padding: '6px 8px' }}>
                            <input className="form-input" style={{ padding: '4px 6px', fontSize: '11px' }} value={l.description} onChange={e => updateLine(i, 'description', e.target.value)} placeholder="Description" required />
                          </td>
                          <td style={{ padding: '6px 8px' }}>
                            <input className="form-input" type="number" style={{ padding: '4px 6px', fontSize: '11px', textAlign: 'right' }} value={l.quantity} min="0.0001" step="any" onChange={e => updateLine(i, 'quantity', e.target.value)} required />
                          </td>
                          <td style={{ padding: '6px 8px' }}>
                            <input className="form-input" type="number" style={{ padding: '4px 6px', fontSize: '11px', textAlign: 'right' }} value={l.unit_price} min="0" step="any" onChange={e => updateLine(i, 'unit_price', e.target.value)} required />
                          </td>
                          <td style={{ padding: '6px 8px' }}>
                            <input className="form-input" type="number" style={{ padding: '4px 6px', fontSize: '11px', textAlign: 'right' }} value={l.discount_pct} min="0" max="100" step="0.01" onChange={e => updateLine(i, 'discount_pct', e.target.value)} />
                          </td>
                          <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>
                            {fmtAED(lineSubtotal(l))}
                          </td>
                          <td style={{ padding: '6px 8px' }}>
                            <button type="button" onClick={() => removeLine(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={12} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={{ padding: '8px' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={addLine}><Plus size={12} /> Add Line</button>
                  </div>
                </div>
              </div>

              {/* Totals */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '16px' }}>
                <div className="form-group">
                  <label className="form-label">Discount Amount (AED)</label>
                  <input {...inp('discount_amount', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Shipping Cost (AED)</label>
                  <input {...inp('shipping_cost', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '12px', borderTop: '1px solid #e5e7eb' }}>
                <div style={{ fontWeight: 800, fontSize: '15px', color: '#111827' }}>
                  Total: <span style={{ color: '#16a34a', fontFamily: 'monospace' }}>AED {fmtAED(grandTotal)}</span>
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <><Loader2 size={14} /> Saving...</> : 'Create Quotation'}</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {modal === 'view' && viewQt && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '700px', maxHeight: '90vh', overflow: 'auto' }}>
            <div className="card-header">
              <div>
                <span className="card-title">{viewQt.quotation_number}</span>
                <span className={`badge ${STATUS_COLORS[viewQt.status] || 'badge-gray'}`} style={{ marginLeft: '8px' }}>{viewQt.status}</span>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '20px', fontSize: '13px' }}>
                <div><span style={{ color: '#6b7280' }}>Customer:</span> <strong>{viewQt.customer_name}</strong></div>
                <div><span style={{ color: '#6b7280' }}>Date:</span> {viewQt.quotation_date?.slice(0, 10)}</div>
                <div><span style={{ color: '#6b7280' }}>Valid Until:</span> {viewQt.valid_until?.slice(0, 10) || '—'}</div>
                <div><span style={{ color: '#6b7280' }}>Payment Terms:</span> {viewQt.payment_terms} days</div>
                <div><span style={{ color: '#6b7280' }}>Delivery Terms:</span> {viewQt.delivery_terms || '—'}</div>
                <div><span style={{ color: '#6b7280' }}>Currency:</span> {viewQt.currency_code}</div>
              </div>

              <div className="table-container" style={{ marginBottom: '16px' }}>
                <table className="data-table">
                  <thead><tr><th>#</th><th>Description</th><th>Product</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Price</th><th style={{ textAlign: 'right' }}>Disc%</th><th style={{ textAlign: 'right' }}>Subtotal</th></tr></thead>
                  <tbody>
                    {(viewQt.lines || []).map(l => (
                      <tr key={l.id}>
                        <td style={{ fontSize: '11px', color: '#9ca3af' }}>{l.line_no}</td>
                        <td style={{ fontWeight: 500 }}>{l.description}</td>
                        <td style={{ fontSize: '11px', color: '#6b7280' }}>{l.product_code || '—'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{parseFloat(l.quantity).toFixed(2)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(l.unit_price)}</td>
                        <td style={{ textAlign: 'right', fontSize: '11px' }}>{parseFloat(l.discount_pct || 0).toFixed(1)}%</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmtAED(l.line_subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
                <div style={{ width: '240px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6b7280' }}>Subtotal</span><span style={{ fontFamily: 'monospace' }}>AED {fmtAED(viewQt.subtotal)}</span></div>
                  {parseFloat(viewQt.discount_amount) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6b7280' }}>Discount</span><span style={{ fontFamily: 'monospace', color: '#dc2626' }}>-AED {fmtAED(viewQt.discount_amount)}</span></div>}
                  {parseFloat(viewQt.shipping_cost) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6b7280' }}>Shipping</span><span style={{ fontFamily: 'monospace' }}>AED {fmtAED(viewQt.shipping_cost)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '2px solid #e5e7eb', fontWeight: 800, fontSize: '15px' }}><span>Total</span><span style={{ fontFamily: 'monospace', color: '#16a34a' }}>AED {fmtAED(viewQt.total_amount)}</span></div>
                </div>
              </div>

              {viewQt.notes && <div style={{ fontSize: '12px', color: '#6b7280', marginBottom: '16px', padding: '10px 12px', background: '#f8fafc', borderRadius: '6px' }}>Notes: {viewQt.notes}</div>}

              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                {viewQt.status === 'draft' && <button className="btn btn-secondary" onClick={() => handleUpdateStatus(viewQt.id, 'sent')}>Mark as Sent</button>}
                {viewQt.status === 'sent' && <>
                  <button className="btn btn-secondary" style={{ color: '#dc2626' }} onClick={() => handleUpdateStatus(viewQt.id, 'rejected')}>Reject</button>
                  <button className="btn btn-secondary" style={{ color: '#16a34a' }} onClick={() => handleUpdateStatus(viewQt.id, 'accepted')}><CheckCircle size={14} /> Accept</button>
                </>}
                {viewQt.status === 'accepted' && (
                  <button className="btn btn-primary" disabled={saving} onClick={() => handleConvert(viewQt.id)}>
                    {saving ? <><Loader2 size={14} /> Converting...</> : <><ArrowRight size={14} /> Convert to Sales Order</>}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
