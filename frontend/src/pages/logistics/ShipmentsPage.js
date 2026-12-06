import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getShipmentsAPI, createShipmentAPI, updateShipmentStatusAPI, getLogisticsDashboardAPI as getShipmentDashboardAPI, getShippingLinesAPI } from '../../api/logistics';
import { getCustomersListAPI } from '../../api/sales';
import { getProductsListAPI } from '../../api/inventory';
import { Plus, X, Loader2, Ship, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

const STATUS_COLORS = { draft: 'badge-gray', booked: 'badge-blue', in_transit: 'badge-purple', arrived: 'badge-orange', cleared: 'badge-green', delivered: 'badge-green', cancelled: 'badge-red' };
const INCOTERMS = ['EXW','FCA','FAS','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP'];
const EMPTY_ITEM = { product_id: '', quantity: 1, unit: 'PCS', gross_weight_kg: 0, volume_cbm: 0, description: '' };

export default function ShipmentsPage() {
  const [tab, setTab] = useState('list');
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState({});
  const [shippingLines, setShippingLines] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [items, setItems] = useState([{ ...EMPTY_ITEM }]);
  const [saving, setSaving] = useState(false);
  const [directionFilter, setDirectionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getShipmentsAPI({ type: directionFilter, status: statusFilter });
      setShipments(data.data || []);
    } catch {}
    setLoading(false);
  }, [directionFilter, statusFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getShipmentDashboardAPI().then(r => setDashboard(r.data.data?.stats || {})).catch(() => {});
    getShippingLinesAPI().then(r => setShippingLines(r.data.data || [])).catch(() => {});
    getCustomersListAPI().then(r => setCustomers(r.data.data || [])).catch(() => {});
    getProductsListAPI().then(r => setProducts(r.data.data || [])).catch(() => {});
  }, []);

  const openCreate = () => {
    setForm({ shipment_type: 'export', shipment_date: new Date().toISOString().slice(0, 10), incoterms: 'FOB', port_of_loading: '', port_of_discharge: '', vessel_name: '', voyage_number: '', bl_number: '', container_number: '', container_type: '20GP', freight_cost: 0, insurance_cost: 0, customs_duty: 0, other_charges: 0, customer_id: '', shipping_line_id: '', notes: '' });
    setItems([{ ...EMPTY_ITEM }]);
    setModal('create');
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createShipmentAPI({ ...form, items: items.filter(i => i.product_id) });
      toast.success('Shipment created');
      setModal(null); load();
    } catch {}
    setSaving(false);
  };

  const handleUpdateStatus = async (id, status) => {
    try {
      await updateShipmentStatusAPI(id, { status });
      toast.success('Status updated');
      load();
    } catch {}
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });
  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  const addItem = () => setItems(p => [...p, { ...EMPTY_ITEM }]);
  const removeItem = (i) => setItems(p => p.filter((_, idx) => idx !== i));
  const updateItem = (i, f, v) => setItems(p => p.map((x, idx) => idx === i ? { ...x, [f]: v } : x));

  const stats = [
    { label: 'Total Shipments', val: dashboard.total || 0 },
    { label: 'In Transit', val: dashboard.in_transit || 0 },
    { label: 'Imports', val: dashboard.imports || 0 },
    { label: 'Exports', val: dashboard.exports || 0 },
  ];

  return (
    <AppLayout title="Shipments">
      <div className="page-header">
        <div>
          <h1 className="page-title">Logistics & Shipments</h1>
          <p className="page-subtitle">Track import/export shipments, B/L, containers and landed costs</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> New Shipment</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {stats.map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#111827', marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <select className="form-input" style={{ width: '150px' }} value={directionFilter} onChange={e => setDirectionFilter(e.target.value)}>
            <option value="">Import & Export</option>
            <option value="import">Import</option>
            <option value="export">Export</option>
          </select>
          <select className="form-input" style={{ width: '170px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {Object.keys(STATUS_COLORS).map(s => <option key={s} value={s}>{s.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
          </select>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading shipments...</div>
        ) : !shipments.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Ship size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No shipments found.</div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Shipment #</th><th>Dir</th><th>Date</th><th>Status</th><th>Route</th><th>B/L</th><th>Container</th><th>Incoterms</th><th>Landed Cost</th><th></th></tr>
              </thead>
              <tbody>
                {shipments.map(s => (
                  <tr key={s.id}>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{s.shipment_number}</span></td>
                    <td><span className={`badge ${s.shipment_type === 'export' ? 'badge-blue' : 'badge-orange'}`} style={{ fontSize: '10px' }}>{s.shipment_type}</span></td>
                    <td style={{ fontSize: '12px' }}>{s.shipment_date?.slice(0, 10)}</td>
                    <td><span className={`badge ${STATUS_COLORS[s.status] || 'badge-gray'}`} style={{ fontSize: '10px' }}>{s.status?.replace('_', ' ')}</span></td>
                    <td style={{ fontSize: '11px' }}>{s.port_of_loading || '—'} → {s.port_of_discharge || '—'}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '11px', color: '#6b7280' }}>{s.bl_number || '—'}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '11px', color: '#6b7280' }}>{s.container_number || '—'}</td>
                    <td style={{ fontSize: '11px', fontWeight: 600 }}>{s.incoterms || '—'}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>{fmtAED(s.total_landed_cost)}</td>
                    <td>
                      {!['completed','cancelled'].includes(s.status) && (
                        <select className="form-input" style={{ fontSize: '11px', padding: '3px 6px', width: '130px' }} value="" onChange={e => e.target.value && handleUpdateStatus(s.id, e.target.value)}>
                          <option value="">Update status...</option>
                          {Object.keys(STATUS_COLORS).filter(x => x !== s.status && x !== 'draft').map(x => <option key={x} value={x}>{x.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                        </select>
                      )}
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
              <span className="card-title">New Shipment</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreate} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Direction</label>
                  <select className="form-input" value={form.shipment_type} onChange={e => setForm(p => ({ ...p, shipment_type: e.target.value }))}>
                    <option value="export">Export</option>
                    <option value="import">Import</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Shipment Date</label>
                  <input {...inp('shipment_date', 'date')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Incoterms</label>
                  <select className="form-input" value={form.incoterms} onChange={e => setForm(p => ({ ...p, incoterms: e.target.value }))}>
                    {INCOTERMS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Origin Port</label>
                  <input {...inp('port_of_loading')} placeholder="e.g. AEDXB" />
                </div>
                <div className="form-group">
                  <label className="form-label">Destination Port</label>
                  <input {...inp('port_of_discharge')} placeholder="e.g. CNSHA" />
                </div>
                <div className="form-group">
                  <label className="form-label">Shipping Line</label>
                  <select className="form-input" value={form.shipping_line_id || ''} onChange={e => setForm(p => ({ ...p, shipping_line_id: e.target.value }))}>
                    <option value="">Select shipping line...</option>
                    {shippingLines.map(sl => <option key={sl.id} value={sl.id}>{sl.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Vessel Name</label>
                  <input {...inp('vessel_name')} />
                </div>
                <div className="form-group">
                  <label className="form-label">B/L Number</label>
                  <input {...inp('bl_number')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Container Number</label>
                  <input {...inp('container_number')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Container Type</label>
                  <select className="form-input" value={form.container_type || '20GP'} onChange={e => setForm(p => ({ ...p, container_type: e.target.value }))}>
                    {['20GP','40GP','40HC','LCL','Bulk','Air'].map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Customer / Consignee</label>
                  <select className="form-input" value={form.customer_id || ''} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
                    <option value="">Select customer...</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Freight Cost (AED)</label>
                  <input {...inp('freight_cost', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Insurance (AED)</label>
                  <input {...inp('insurance_cost', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Customs Duty (AED)</label>
                  <input {...inp('customs_duty', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Other Charges (AED)</label>
                  <input {...inp('other_charges', 'number')} min="0" step="0.01" />
                </div>
              </div>

              <div style={{ marginBottom: '12px', fontWeight: 700, fontSize: '13px', color: '#374151' }}>Cargo Items</div>
              <div style={{ border: '1px solid #e5e7eb', borderRadius: '6px', overflow: 'hidden', marginBottom: '12px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead style={{ background: '#f9fafb' }}>
                    <tr>
                      <th style={{ padding: '8px', textAlign: 'left' }}>Product</th>
                      <th style={{ padding: '8px', width: '70px' }}>Qty</th>
                      <th style={{ padding: '8px', width: '60px' }}>Unit</th>
                      <th style={{ padding: '8px', width: '90px' }}>Gross Wt (kg)</th>
                      <th style={{ padding: '8px', width: '80px' }}>CBM</th>
                      <th style={{ width: '32px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it, i) => (
                      <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                        <td style={{ padding: '6px' }}>
                          <select className="form-input" style={{ fontSize: '12px', padding: '4px 8px' }} value={it.product_id} onChange={e => updateItem(i, 'product_id', e.target.value)}>
                            <option value="">Select product...</option>
                            {products.map(p => <option key={p.id} value={p.id}>{p.product_name}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 6px' }} type="number" value={it.quantity} onChange={e => updateItem(i, 'quantity', e.target.value)} min="0" /></td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 6px' }} value={it.unit} onChange={e => updateItem(i, 'unit', e.target.value)} /></td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 6px' }} type="number" value={it.gross_weight_kg} onChange={e => updateItem(i, 'gross_weight_kg', e.target.value)} min="0" step="0.001" /></td>
                        <td style={{ padding: '6px' }}><input className="form-input" style={{ fontSize: '12px', padding: '4px 6px' }} type="number" value={it.volume_cbm} onChange={e => updateItem(i, 'volume_cbm', e.target.value)} min="0" step="0.0001" /></td>
                        <td style={{ padding: '4px' }}>{items.length > 1 && <button type="button" onClick={() => removeItem(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={12} /></button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addItem}><Plus size={12} /> Add Item</button>

              <div className="form-group" style={{ marginTop: '14px' }}>
                <label className="form-label">Notes</label>
                <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Create Shipment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
