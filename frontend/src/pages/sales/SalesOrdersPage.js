import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getSalesOrdersAPI, getSalesOrderAPI as getSalesOrderByIdAPI, createSalesOrderAPI, updateOrderStatusAPI, getCustomersListAPI } from '../../api/sales';
import { getProductsListAPI } from '../../api/inventory';
import { Plus, X, Loader2, Eye, ShoppingCart, Trash2 } from 'lucide-react';
import DocumentHistory from '../../components/DocumentHistory';
import toast from 'react-hot-toast';

const STATUS_COLORS = { draft: 'badge-gray', confirmed: 'badge-blue', in_progress: 'badge-orange', shipped: 'badge-purple', delivered: 'badge-green', cancelled: 'badge-red', invoiced: 'badge-green' };
const EMPTY_LINE = { product_id: '', description: '', quantity: 1, unit_price: 0, discount_pct: 0, tax_pct: 5 };

export default function SalesOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [modal, setModal] = useState(null);
  const [viewOrder, setViewOrder] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({ customer_id: '', order_date: new Date().toISOString().slice(0, 10), delivery_date: '', payment_terms: 30, ship_to_address: '', notes: '' });
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getSalesOrdersAPI({ search, status: statusFilter, page, limit: 20 });
      setOrders(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, statusFilter]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => {
    getCustomersListAPI().then(r => setCustomers(r.data.data || [])).catch(() => {});
    getProductsListAPI().then(r => setProducts(r.data.data || [])).catch(() => {});
  }, []);

  const openView = async (ord) => {
    try {
      const { data } = await getSalesOrderByIdAPI(ord.id);
      setViewOrder(data.data);
      setModal('view');
    } catch {}
  };

  const addLine = () => setLines(prev => [...prev, { ...EMPTY_LINE }]);
  const removeLine = (i) => setLines(prev => prev.filter((_, idx) => idx !== i));
  const updateLine = (i, field, val) => setLines(prev => prev.map((l, idx) => idx === i ? { ...l, [field]: val } : l));

  const lineTotal = (l) => {
    const sub = parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0);
    const disc = sub * parseFloat(l.discount_pct || 0) / 100;
    const tax = (sub - disc) * parseFloat(l.tax_pct || 0) / 100;
    return sub - disc + tax;
  };
  const grandTotal = lines.reduce((s, l) => s + lineTotal(l), 0);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.customer_id) return toast.error('Customer is required');
    if (lines.some(l => !l.product_id || !l.quantity || !l.unit_price)) return toast.error('All line items must have product, quantity and price');
    setSaving(true);
    try {
      await createSalesOrderAPI({ ...form, lines });
      toast.success('Sales order created');
      setModal(null); load(1);
    } catch {}
    setSaving(false);
  };

  const handleUpdateStatus = async (ordId, status) => {
    try {
      await updateOrderStatusAPI(ordId, { status });
      toast.success('Status updated');
      if (modal === 'view') {
        const { data } = await getSalesOrderByIdAPI(ordId);
        setViewOrder(data.data);
      }
      load(pagination.page || 1);
    } catch {}
  };

  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  return (
    <AppLayout title="Sales Orders">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales Orders</h1>
          <p className="page-subtitle">Manage customer orders from confirmation to delivery</p>
        </div>
        <button className="btn btn-primary" onClick={() => { setForm({ customer_id: '', order_date: new Date().toISOString().slice(0, 10), delivery_date: '', payment_terms: 30, ship_to_address: '', currency_code: 'AED', notes: '' }); setLines([{ ...EMPTY_LINE }]); setModal('create'); }}>
          <Plus size={16} /> New Sales Order
        </button>
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input className="form-input" style={{ width: '220px' }} placeholder="Search order number, customer..." value={search} onChange={e => setSearch(e.target.value)} />
          <select className="form-input" style={{ width: '170px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {Object.keys(STATUS_COLORS).map(s => <option key={s} value={s}>{s.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
          </select>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading orders...</div>
        ) : !orders.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><ShoppingCart size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No sales orders found.</div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Order #</th><th>Customer</th><th>Date</th><th>Status</th><th>Total Amount</th><th>Invoiced</th><th>Delivery</th><th></th></tr>
              </thead>
              <tbody>
                {orders.map(o => (
                  <tr key={o.id}>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{o.order_number}</span></td>
                    <td style={{ fontWeight: 500 }}>{o.customer_name}</td>
                    <td style={{ fontSize: '12px' }}>{o.order_date?.slice(0, 10)}</td>
                    <td><span className={`badge ${STATUS_COLORS[o.status] || 'badge-gray'}`}>{o.status?.replace('_', ' ')}</span></td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>{fmtAED(o.total_amount)}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(o.amount_invoiced)}</td>
                    <td style={{ fontSize: '11px', color: '#6b7280' }}>{o.delivery_date?.slice(0, 10) || '—'}</td>
                    <td>
                      <button className="btn btn-secondary btn-sm btn-icon" onClick={() => openView(o)}><Eye size={12} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal === 'create' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">New Sales Order</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreate} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Customer</label>
                  <select className="form-input" value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))} required>
                    <option value="">Select customer...</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.company_name || c.customer_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Order Date</label>
                  <input className="form-input" type="date" value={form.order_date} onChange={e => setForm(p => ({ ...p, order_date: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Delivery Date</label>
                  <input className="form-input" type="date" value={form.delivery_date} onChange={e => setForm(p => ({ ...p, delivery_date: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Terms (days)</label>
                  <input className="form-input" type="number" value={form.payment_terms} onChange={e => setForm(p => ({ ...p, payment_terms: e.target.value }))} min="0" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Shipping Address</label>
                  <textarea className="form-input" rows={2} value={form.ship_to_address || ''} onChange={e => setForm(p => ({ ...p, ship_to_address: e.target.value }))} />
                </div>
              </div>

              <div style={{ marginBottom: '12px', fontWeight: 700, fontSize: '13px', color: '#374151' }}>Order Lines</div>
              <div style={{ border: '1px solid #e5e7eb', borderRadius: '6px', overflow: 'hidden', marginBottom: '12px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead style={{ background: '#f9fafb' }}>
                    <tr>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600, color: '#374151' }}>Product</th>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600, width: '80px' }}>Qty</th>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600, width: '100px' }}>Unit Price</th>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600, width: '70px' }}>Disc%</th>
                      <th style={{ padding: '8px', textAlign: 'left', fontWeight: 600, width: '70px' }}>VAT%</th>
                      <th style={{ padding: '8px', textAlign: 'right', fontWeight: 600, width: '110px' }}>Total</th>
                      <th style={{ width: '32px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                        <td style={{ padding: '6px' }}>
                          <select className="form-input" style={{ fontSize: '12px', padding: '4px 8px' }} value={l.product_id} onChange={e => {
                            const p = products.find(x => String(x.id) === e.target.value);
                            updateLine(i, 'product_id', e.target.value);
                            if (p) updateLine(i, 'unit_price', p.selling_price || p.cost_price || 0);
                          }}>
                            <option value="">Select...</option>
                            {products.map(p => <option key={p.id} value={p.id}>{p.product_name}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 8px' }} type="number" value={l.quantity} onChange={e => updateLine(i, 'quantity', e.target.value)} min="0.001" step="0.001" /></td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 8px' }} type="number" value={l.unit_price} onChange={e => updateLine(i, 'unit_price', e.target.value)} min="0" step="0.01" /></td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 8px' }} type="number" value={l.discount_pct} onChange={e => updateLine(i, 'discount_pct', e.target.value)} min="0" max="100" /></td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 8px' }} type="number" value={l.tax_pct} onChange={e => updateLine(i, 'tax_pct', e.target.value)} min="0" /></td>
                        <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{lineTotal(l).toLocaleString('en-AE', { minimumFractionDigits: 2 })}</td>
                        <td style={{ padding: '4px' }}>{lines.length > 1 && <button type="button" onClick={() => removeLine(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={12} /></button>}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot style={{ background: '#f9fafb', borderTop: '2px solid #e5e7eb' }}>
                    <tr>
                      <td colSpan={5} style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>Grand Total (AED)</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, fontSize: '14px' }}>{grandTotal.toLocaleString('en-AE', { minimumFractionDigits: 2 })}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addLine}><Plus size={12} /> Add Line</button>

              <div className="form-group" style={{ marginTop: '14px' }}>
                <label className="form-label">Notes</label>
                <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Confirm Sales Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'view' && viewOrder && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '700px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <div>
                <span className="card-title">{viewOrder.order_number}</span>
                <span className={`badge ${STATUS_COLORS[viewOrder.status]}`} style={{ marginLeft: '8px' }}>{viewOrder.status}</span>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '16px', fontSize: '13px' }}>
                <div><span style={{ color: '#6b7280' }}>Customer:</span> <strong>{viewOrder.customer_name}</strong></div>
                <div><span style={{ color: '#6b7280' }}>Order Date:</span> {viewOrder.order_date?.slice(0, 10)}</div>
                <div><span style={{ color: '#6b7280' }}>Total Amount:</span> <strong>AED {fmtAED(viewOrder.total_amount)}</strong></div>
                <div><span style={{ color: '#6b7280' }}>Invoiced:</span> AED {fmtAED(viewOrder.amount_invoiced)}</div>
              </div>
              {viewOrder.lines?.length > 0 && (
                <div style={{ border: '1px solid #e5e7eb', borderRadius: '6px', overflow: 'hidden', marginBottom: '16px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead style={{ background: '#f9fafb' }}>
                      <tr>
                        <th style={{ padding: '8px', textAlign: 'left' }}>Product</th>
                        <th style={{ padding: '8px', textAlign: 'right' }}>Qty</th>
                        <th style={{ padding: '8px', textAlign: 'right' }}>Unit Price</th>
                        <th style={{ padding: '8px', textAlign: 'right' }}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewOrder.lines.map((l, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '8px' }}>{l.product_name || l.description}</td>
                          <td style={{ padding: '8px', textAlign: 'right', fontFamily: 'monospace' }}>{parseFloat(l.quantity).toFixed(2)}</td>
                          <td style={{ padding: '8px', textAlign: 'right', fontFamily: 'monospace' }}>{fmtAED(l.unit_price)}</td>
                          <td style={{ padding: '8px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{fmtAED(l.line_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!['invoiced','cancelled','delivered'].includes(viewOrder.status) && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {viewOrder.status === 'confirmed' && <button className="btn btn-primary btn-sm" onClick={() => handleUpdateStatus(viewOrder.id, 'in_progress')}>Mark In Progress</button>}
                  {viewOrder.status === 'in_progress' && <button className="btn btn-primary btn-sm" onClick={() => handleUpdateStatus(viewOrder.id, 'shipped')}>Mark Shipped</button>}
                  {viewOrder.status === 'shipped' && <button className="btn btn-primary btn-sm" onClick={() => handleUpdateStatus(viewOrder.id, 'delivered')}>Mark Delivered</button>}
                  <button className="btn btn-secondary btn-sm" style={{ color: '#dc2626' }} onClick={() => handleUpdateStatus(viewOrder.id, 'cancelled')}>Cancel Order</button>
                </div>
              )}
              <DocumentHistory module="sales_orders" recordId={viewOrder.id} style={{ marginTop: 16 }} />
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
