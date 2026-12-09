import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getBOMsAPI, createBOMAPI, getProductionOrdersAPI, createProductionOrderAPI, updateProductionStatusAPI, getProductionWarehousesAPI } from '../../api/production';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { OrderDetail, BOMDetail, CompleteOrder, NEXT_STATUS } from './ProductionDetails';
import { getProductsListAPI } from '../../api/inventory';
import { Plus, X, Loader2, Layers, Factory, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

const MFG_STATUS_COLORS = { draft: 'badge-gray', planned: 'badge-gray', released: 'badge-blue', in_progress: 'badge-orange', completed: 'badge-green', cancelled: 'badge-red' };

export default function ProductionPage() {
  const { user, hasPermission } = useAuth();
  const sp = !!user?.isSharePoint; // SharePoint version: stock moves, details and costs
  const location = useLocation();
  const [tab, setTab] = useState(location.pathname.includes('/bom') ? 'boms' : 'orders');
  // The menu opens orders and BOMs on the same page: follow the address
  useEffect(() => { setTab(location.pathname.includes('/bom') ? 'boms' : 'orders'); }, [location.pathname]);
  const [warehouses, setWarehouses] = useState([]);
  const [openOrder, setOpenOrder] = useState(null);
  const [openBOM, setOpenBOM] = useState(null);
  const [completing, setCompleting] = useState(null);
  const [orders, setOrders] = useState([]);
  const [boms, setBoms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState([]);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [bomLines, setBomLines] = useState([{ component_product_id: '', quantity_per_unit: 1, unit_of_measure: 'PCS', scrap_pct: 0 }]);
  const [saving, setSaving] = useState(false);

  const loadOrders = async () => { setLoading(true); try { const { data } = await getProductionOrdersAPI({}); setOrders(data.data || []); } catch {} setLoading(false); };
  const loadBOMs = async () => { setLoading(true); try { const { data } = await getBOMsAPI({}); setBoms(data.data || []); } catch {} setLoading(false); };

  useEffect(() => { if (tab === 'orders') loadOrders(); else loadBOMs(); }, [tab]);
  useEffect(() => { getProductsListAPI().then(r => setProducts(r.data.data || [])).catch(() => {}); }, []);
  // The order form picks a BOM and (SharePoint) a warehouse
  useEffect(() => { if (modal === 'order') getBOMsAPI({}).then(r => setBoms(r.data.data || [])).catch(() => {}); }, [modal]);
  useEffect(() => { if (sp) getProductionWarehousesAPI().then(r => setWarehouses(r.data.data || [])).catch(() => {}); }, [sp]);

  const openCreateOrder = () => { setForm({ product_id: '', bom_id: '', planned_qty: 1, planned_start: new Date().toISOString().slice(0, 10), planned_end: '', warehouse_id: warehouses[0]?.id || '', project_ref: '', notes: '' }); setModal('order'); };
  const openCreateBOM = () => { setForm({ product_id: '', bom_version: '1.0', quantity: 1, notes: '' }); setBomLines([{ component_id: '', quantity: 1, scrap_pct: 0 }]); setModal('bom'); };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createProductionOrderAPI(form);
      toast.success('Production order created');
      setModal(null); loadOrders();
    } catch {}
    setSaving(false);
  };

  const handleCreateBOM = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        product_id: form.product_id,
        bom_version: form.bom_version || '1.0',
        quantity: parseFloat(form.quantity || 1),
        notes: form.notes,
        lines: bomLines.filter(l => l.component_id).map(l => ({ component_id: l.component_id, quantity: parseFloat(l.quantity || 1), scrap_pct: parseFloat(l.scrap_pct || 0) }))
      };
      if (!payload.lines.length) return toast.error('Add at least one component');
      await createBOMAPI(payload);
      toast.success('BOM created');
      setModal(null); loadBOMs();
    } catch {}
    setSaving(false);
  };

  const handleUpdateStatus = async (id, status) => {
    if (sp && status === 'completed') { setCompleting(orders.find(o => o.id === id)); return; }
    if (sp && status === 'in_progress' && !window.confirm('Start production? The materials of this order will be issued from the warehouse.')) return;
    if (sp && status === 'cancelled' && !window.confirm('Cancel this production order? Materials already issued go back to the warehouse.')) return;
    try {
      await updateProductionStatusAPI(id, { status });
      toast.success('Status updated');
      loadOrders();
    } catch {}
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });
  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  const addBomLine = () => setBomLines(p => [...p, { component_id: '', quantity: 1, scrap_pct: 0 }]);
  const removeBomLine = (i) => setBomLines(p => p.filter((_, idx) => idx !== i));
  const updateBomLine = (i, f, v) => setBomLines(p => p.map((x, idx) => idx === i ? { ...x, [f]: v } : x));

  return (
    <AppLayout title="Production">
      <div className="page-header">
        <div>
          <h1 className="page-title">Production & Manufacturing</h1>
          <p className="page-subtitle">Manage Bills of Materials and production orders</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {tab === 'orders' ? (
            hasPermission('PROD_ORD', 'create') && <button className="btn btn-primary" onClick={openCreateOrder}><Plus size={16} /> New Production Order</button>
          ) : (
            hasPermission('PROD_BOM', 'create') && <button className="btn btn-primary" onClick={openCreateBOM}><Plus size={16} /> New BOM</button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0', marginBottom: '16px', borderBottom: '2px solid #e5e7eb' }}>
        {[{ key: 'orders', label: 'Production Orders', icon: <Factory size={14} /> }, { key: 'boms', label: 'Bill of Materials', icon: <Layers size={14} /> }].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 20px', background: 'none', border: 'none', borderBottom: tab === t.key ? '2px solid #16a34a' : '2px solid transparent', color: tab === t.key ? '#16a34a' : '#6b7280', fontWeight: tab === t.key ? 700 : 400, cursor: 'pointer', fontSize: '13px', marginBottom: '-2px' }}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
        ) : tab === 'orders' ? (
          !orders.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Factory size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No production orders found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>MFG #</th><th>Product</th><th>Status</th><th>Planned Qty</th><th>Actual Qty</th><th>Start</th><th>End</th>{sp && <th>Cost</th>}<th>Actions</th></tr>
                </thead>
                <tbody>
                  {orders.map(o => (
                    <tr key={o.id} onClick={() => sp && setOpenOrder(o.id)} style={sp ? { cursor: 'pointer' } : undefined}>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{o.order_number}</span>{o.project_ref && <div style={{ fontSize: '11px', color: '#6b7280' }}>{o.project_ref}</div>}</td>
                      <td style={{ fontWeight: 500 }}>{o.product_name}</td>
                      <td><span className={`badge ${MFG_STATUS_COLORS[o.status] || 'badge-gray'}`}>{o.status?.replace('_', ' ')}</span></td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{parseFloat(o.planned_qty).toFixed(2)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{parseFloat(o.produced_qty || 0).toFixed(2)}</td>
                      <td style={{ fontSize: '12px' }}>{o.planned_start?.slice(0, 10)}</td>
                      <td style={{ fontSize: '12px', color: o.overdue ? '#dc2626' : '#6b7280', fontWeight: o.overdue ? 700 : 400 }}>{o.actual_end?.slice(0, 10) || o.planned_end?.slice(0, 10) || '—'}</td>
                      {sp && <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{Number(o.total_cost) ? fmtAED(o.total_cost) : '—'}</td>}
                      <td onClick={e => e.stopPropagation()}>
                        {!['completed','cancelled'].includes(o.status) && hasPermission('PROD_ORD', 'edit') && (
                          <select className="form-input" style={{ fontSize: '11px', padding: '3px 6px', width: '130px' }} value="" onChange={e => e.target.value && handleUpdateStatus(o.id, e.target.value)}>
                            <option value="">Update status...</option>
                            {(sp ? NEXT_STATUS[o.status] || [] : ['released','in_progress','completed','cancelled']).filter(s => s !== o.status).map(s => <option key={s} value={s}>{s.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          !boms.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Layers size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No BOMs found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>BOM #</th><th>Finished Product</th><th>Version</th><th>Output Qty</th><th>Components</th>{sp && <th>Cost / unit</th>}<th>Status</th></tr>
                </thead>
                <tbody>
                  {boms.map(b => (
                    <tr key={b.id} onClick={() => sp && setOpenBOM(b.id)} style={sp ? { cursor: 'pointer' } : undefined}>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{b.bom_number}</span></td>
                      <td style={{ fontWeight: 500 }}>{b.product_name}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '12px' }}>v{b.bom_version}</td>
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '12px' }}>{parseFloat(b.quantity || 1).toFixed(2)}</td>
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '12px' }}>{b.component_count || 0}</td>
                      {sp && <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(b.unit_cost)}</td>}
                      <td><span className={`badge ${b.status === 'active' ? 'badge-green' : b.status === 'obsolete' ? 'badge-red' : 'badge-gray'}`}>{b.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {modal === 'order' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '500px' }}>
            <div className="card-header">
              <span className="card-title">New Production Order</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateOrder} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Finished Product</label>
                  <select className="form-input" value={form.product_id || ''} onChange={e => setForm(p => ({ ...p, product_id: e.target.value }))} required>
                    <option value="">Select product...</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.product_code} — {p.product_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Planned Quantity</label>
                  <input {...inp('planned_qty', 'number')} min="0.001" step="0.001" required />
                </div>
                <div className="form-group">
                  <label className="form-label">BOM (optional)</label>
                  <select className="form-input" value={form.bom_id || ''} onChange={e => setForm(p => ({ ...p, bom_id: e.target.value }))}>
                    <option value="">Use default BOM</option>
                    {boms.filter(b => !form.product_id || String(b.product_id) === String(form.product_id)).filter(b => b.status !== 'obsolete').map(b => <option key={b.id} value={b.id}>{b.bom_number} — {b.product_name} v{b.bom_version}</option>)}
                  </select>
                </div>
                {sp && (
                  <div className="form-group">
                    <label className="form-label">Warehouse (materials out, goods in)</label>
                    <select className="form-input" value={form.warehouse_id || ''} onChange={e => setForm(p => ({ ...p, warehouse_id: e.target.value }))}>
                      {warehouses.map(w => <option key={w.id} value={w.id}>{w.warehouse_name}</option>)}
                    </select>
                  </div>
                )}
                {sp && (
                  <div className="form-group">
                    <label className="form-label">Project / job reference</label>
                    <input {...inp('project_ref')} placeholder="e.g. PROJ-0001 Marina Heights" />
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Planned Start</label>
                  <input {...inp('planned_start', 'date')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Planned End</label>
                  <input {...inp('planned_end', 'date')} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Create Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'bom' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '700px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">New Bill of Materials</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateBOM} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Finished Product</label>
                  <select className="form-input" value={form.product_id || ''} onChange={e => setForm(p => ({ ...p, product_id: e.target.value }))} required>
                    <option value="">Select product...</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.product_code} — {p.product_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">BOM Version</label>
                  <input {...inp('bom_version')} placeholder="1.0" />
                </div>
                <div className="form-group">
                  <label className="form-label">Output Quantity</label>
                  <input {...inp('quantity', 'number')} min="0.0001" step="0.0001" placeholder="1.0" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>

              <div style={{ marginBottom: '12px', fontWeight: 700, fontSize: '13px', color: '#374151' }}>Components</div>
              <div style={{ border: '1px solid #e5e7eb', borderRadius: '6px', overflow: 'hidden', marginBottom: '12px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead style={{ background: '#f9fafb' }}>
                    <tr>
                      <th style={{ padding: '8px', textAlign: 'left' }}>Component Product</th>
                      <th style={{ padding: '8px', width: '100px' }}>Quantity</th>
                      <th style={{ padding: '8px', width: '80px' }}>Scrap %</th>
                      <th style={{ width: '32px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomLines.map((l, i) => (
                      <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                        <td style={{ padding: '6px' }}>
                          <select className="form-input" style={{ fontSize: '12px', padding: '4px 8px' }} value={l.component_id} onChange={e => updateBomLine(i, 'component_id', e.target.value)}>
                            <option value="">Select component...</option>
                            {products.map(p => <option key={p.id} value={p.id}>{p.product_name}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 6px' }} type="number" value={l.quantity} onChange={e => updateBomLine(i, 'quantity', e.target.value)} min="0.0001" step="0.0001" /></td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 6px' }} type="number" value={l.scrap_pct} onChange={e => updateBomLine(i, 'scrap_pct', e.target.value)} min="0" max="100" step="0.01" /></td>
                        <td style={{ padding: '4px' }}>{bomLines.length > 1 && <button type="button" onClick={() => removeBomLine(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={12} /></button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addBomLine}><Plus size={12} /> Add Component</button>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Create BOM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {openOrder && <OrderDetail id={openOrder} onClose={() => setOpenOrder(null)} />}
      {openBOM && <BOMDetail id={openBOM} canEdit={hasPermission('PROD_BOM', 'edit')} onClose={() => setOpenBOM(null)} onChanged={loadBOMs} />}
      {completing && <CompleteOrder order={completing} onClose={() => setCompleting(null)} onDone={() => { setCompleting(null); loadOrders(); }} />}
    </AppLayout>
  );
}
