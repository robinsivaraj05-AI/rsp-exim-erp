import React, { useState, useEffect } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getWarehousesAPI, createWarehouseAPI } from '../../api/inventory';
import { Plus, X, Loader2, Warehouse } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY = { warehouse_code: '', warehouse_name: '', warehouse_type: 'main', address: '', city: 'Dubai', country_code: 'ARE', is_active: 1, notes: '' };

export default function WarehousesPage() {
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try { const { data } = await getWarehousesAPI(); setWarehouses(data.data || []); } catch {}
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.warehouse_code || !form.warehouse_name) return toast.error('Warehouse code and name are required');
    setSaving(true);
    try {
      await createWarehouseAPI(form);
      toast.success('Warehouse created');
      setModal(null); load();
    } catch {}
    setSaving(false);
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });

  return (
    <AppLayout title="Warehouses">
      <div className="page-header">
        <div>
          <h1 className="page-title">Warehouses & Locations</h1>
          <p className="page-subtitle">Manage warehouse and storage location setup</p>
        </div>
        <button className="btn btn-primary" onClick={() => { setForm(EMPTY); setModal('create'); }}>
          <Plus size={16} /> Add Warehouse
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
      ) : !warehouses.length ? (
        <div className="card" style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Warehouse size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No warehouses configured.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
          {warehouses.map(w => (
            <div key={w.id} className="card">
              <div style={{ padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: '#16a34a', marginBottom: '2px' }}>{w.warehouse_code}</div>
                    <div style={{ fontSize: '15px', fontWeight: 700, color: '#111827' }}>{w.warehouse_name}</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                    <span className={`badge ${w.is_active ? 'badge-green' : 'badge-red'}`}>{w.is_active ? 'Active' : 'Inactive'}</span>
                    {w.warehouse_type === 'bonded' ? <span className="badge badge-orange">Bonded</span> : null}
                  </div>
                </div>
                <div style={{ marginTop: '10px', fontSize: '12px', color: '#6b7280' }}>
                  <div>{w.warehouse_type?.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())} Warehouse</div>
                  {w.city && <div>{w.city}, {w.country_code}</div>}
                  {w.address && <div style={{ marginTop: '2px', fontSize: '11px', color: '#9ca3af' }}>{w.address}</div>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal === 'create' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '480px' }}>
            <div className="card-header">
              <span className="card-title">New Warehouse</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Warehouse Code</label>
                  <input {...inp('warehouse_code')} required placeholder="e.g. WH-003" style={{ textTransform: 'uppercase' }} />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Warehouse Name</label>
                  <input {...inp('warehouse_name')} required placeholder="Name / location" />
                </div>
                <div className="form-group">
                  <label className="form-label">Type</label>
                  <select className="form-input" value={form.warehouse_type} onChange={e => setForm(p => ({ ...p, warehouse_type: e.target.value }))}>
                    {['main','transit','bonded','cold_storage','external'].map(t => <option key={t} value={t}>{t.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">City</label>
                  <input {...inp('city')} placeholder="City" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Address</label>
                  <textarea className="form-input" rows={2} value={form.address || ''} onChange={e => setForm(p => ({ ...p, address: e.target.value }))} />
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input type="checkbox" id="wh_active" checked={!!form.is_active} onChange={e => setForm(p => ({ ...p, is_active: e.target.checked ? 1 : 0 }))} />
                  <label htmlFor="wh_active" style={{ fontSize: '13px', cursor: 'pointer' }}>Active</label>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Create Warehouse'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
