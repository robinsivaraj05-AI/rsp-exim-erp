import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getSellersAPI, createSellerAPI, updateSellerAPI, getSellerSalesAPI, recordSellerSaleAPI, getSellerDashboardAPI } from '../../api/sellers';
import { Plus, Search, Edit2, X, Loader2, Users, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY_SELLER = { company_name: '', contact_person: '', email: '', phone: '', commission_pct: 5, territory: '', seller_type: 'agent', is_active: 1, notes: '' };
const EMPTY_SALE = { seller_id: '', sale_date: new Date().toISOString().slice(0, 10), amount: '', commission_pct: '', notes: '' };

export default function SellersPage() {
  const [sellers, setSellers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState({});
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('sellers');
  const [sales, setSales] = useState([]);
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_SELLER);
  const [saleForm, setSaleForm] = useState(EMPTY_SALE);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getSellersAPI({ search });
      setSellers(data.data || []);
    } catch {}
    setLoading(false);
  }, [search]);

  const loadSales = async () => {
    setLoading(true);
    try { const { data } = await getSellerSalesAPI({}); setSales(data.data || []); } catch {}
    setLoading(false);
  };

  useEffect(() => { if (tab === 'sellers') load(); else loadSales(); }, [tab, load]);
  useEffect(() => {
    getSellerDashboardAPI().then(r => setDashboard(r.data.data || {})).catch(() => {});
  }, []);

  const openCreate = () => { setForm(EMPTY_SELLER); setSelected(null); setModal('seller'); };
  const openEdit = (s) => { setSelected(s); setForm({ ...EMPTY_SELLER, ...s }); setModal('seller'); };

  const handleSaveSeller = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (selected?.id) { await updateSellerAPI(selected.id, form); toast.success('Seller updated'); }
      else { await createSellerAPI(form); toast.success('Seller created'); }
      setModal(null); load();
    } catch {}
    setSaving(false);
  };

  const handleRecordSale = async (e) => {
    e.preventDefault();
    if (!saleForm.seller_id || !saleForm.amount) return toast.error('Seller and amount are required');
    setSaving(true);
    try {
      await recordSellerSaleAPI({ ...saleForm, amount: parseFloat(saleForm.amount), commission_pct: parseFloat(saleForm.commission_pct || 0) });
      toast.success('Sale recorded');
      setModal(null); loadSales();
    } catch {}
    setSaving(false);
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });
  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  const stats = dashboard.stats || {};
  const commStats = dashboard.commission_stats || {};

  return (
    <AppLayout title="Sellers">
      <div className="page-header">
        <div>
          <h1 className="page-title">Seller Management</h1>
          <p className="page-subtitle">Manage sales agents, commissions and performance tracking</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {tab === 'sellers' ? (
            <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add Seller</button>
          ) : (
            <button className="btn btn-primary" onClick={() => { setSaleForm(EMPTY_SALE); setModal('sale'); }}>
              <Plus size={16} /> Record Sale
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Active Sellers', val: stats.active || sellers.filter(s => s.is_active).length },
          { label: 'Total Sales', val: `AED ${fmtAED(commStats.total_sales)}` },
          { label: 'Total Commissions', val: `AED ${fmtAED(commStats.total_commissions)}` },
          { label: 'Pending Commissions', val: `AED ${fmtAED(commStats.pending_commissions)}` },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '13px', fontWeight: 800, color: '#111827', marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '0', marginBottom: '16px', borderBottom: '2px solid #e5e7eb' }}>
        {[{ key: 'sellers', label: 'Sellers', icon: <Users size={14} /> }, { key: 'sales', label: 'Sales Records', icon: <TrendingUp size={14} /> }].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 20px', background: 'none', border: 'none', borderBottom: tab === t.key ? '2px solid #16a34a' : '2px solid transparent', color: tab === t.key ? '#16a34a' : '#6b7280', fontWeight: tab === t.key ? 700 : 400, cursor: 'pointer', fontSize: '13px', marginBottom: '-2px' }}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {tab === 'sellers' && (
        <div className="card" style={{ marginBottom: '12px' }}>
          <div className="card-body" style={{ padding: '12px 16px' }}>
            <div className="search-bar">
              <Search size={15} color="#9ca3af" />
              <input placeholder="Search seller name, code..." value={search} onChange={e => setSearch(e.target.value)} />
            </div>
          </div>
        </div>
      )}

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
        ) : tab === 'sellers' ? (
          !sellers.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Users size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No sellers found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Code</th><th>Company Name</th><th>Contact</th><th>Territory</th><th>Commission %</th><th>Total Sales</th><th>Total Commission</th><th>Status</th><th></th></tr>
                </thead>
                <tbody>
                  {sellers.map(s => (
                    <tr key={s.id}>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{s.seller_code}</span></td>
                      <td style={{ fontWeight: 600 }}>{s.company_name}</td>
                      <td style={{ fontSize: '12px', color: '#6b7280' }}>{s.contact_person || '—'}</td>
                      <td style={{ fontSize: '12px', color: '#6b7280' }}>{s.territory || '—'}</td>
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>{parseFloat(s.commission_pct || 0).toFixed(1)}%</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(s.total_sales)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: '#15803d', fontWeight: 600 }}>{fmtAED(s.total_commission)}</td>
                      <td><span className={`badge ${s.is_active ? 'badge-green' : 'badge-red'}`}>{s.is_active ? 'Active' : 'Inactive'}</span></td>
                      <td><button className="btn btn-secondary btn-sm btn-icon" onClick={() => openEdit(s)}><Edit2 size={12} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          !sales.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><TrendingUp size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No sales records found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Date</th><th>Seller</th><th>Amount</th><th>Commission %</th><th>Commission Amount</th><th>Notes</th></tr>
                </thead>
                <tbody>
                  {sales.map(s => (
                    <tr key={s.id}>
                      <td style={{ fontSize: '12px' }}>{s.sale_date?.slice(0, 10)}</td>
                      <td style={{ fontWeight: 500 }}>{s.seller_name}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{fmtAED(s.amount)}</td>
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '12px' }}>{parseFloat(s.commission_pct || 0).toFixed(1)}%</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: '#15803d', fontWeight: 600 }}>{fmtAED(s.commission_amount)}</td>
                      <td style={{ fontSize: '11px', color: '#6b7280' }}>{s.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {modal === 'seller' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '480px' }}>
            <div className="card-header">
              <span className="card-title">{selected?.id ? 'Edit Seller' : 'New Seller'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSaveSeller} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Company / Agent Name</label>
                  <input {...inp('company_name')} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Contact Person</label>
                  <input {...inp('contact_person')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Seller Type</label>
                  <select className="form-input" value={form.seller_type || 'agent'} onChange={e => setForm(p => ({ ...p, seller_type: e.target.value }))}>
                    {['agent','distributor','broker','direct'].map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input {...inp('email', 'email')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input {...inp('phone')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Commission % (default)</label>
                  <input {...inp('commission_pct', 'number')} min="0" max="100" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Territory</label>
                  <input {...inp('territory')} placeholder="Region or area" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input type="checkbox" id="slr_active" checked={!!form.is_active} onChange={e => setForm(p => ({ ...p, is_active: e.target.checked ? 1 : 0 }))} />
                  <label htmlFor="slr_active" style={{ fontSize: '13px', cursor: 'pointer' }}>Active</label>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : selected?.id ? 'Update Seller' : 'Create Seller'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'sale' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '460px' }}>
            <div className="card-header">
              <span className="card-title">Record Seller Sale</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleRecordSale} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Seller</label>
                  <select className="form-input" value={saleForm.seller_id} onChange={e => setSaleForm(p => ({ ...p, seller_id: e.target.value }))} required>
                    <option value="">Select seller...</option>
                    {sellers.filter(s => s.is_active).map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Sale Date</label>
                  <input className="form-input" type="date" value={saleForm.sale_date} onChange={e => setSaleForm(p => ({ ...p, sale_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Sale Amount (AED)</label>
                  <input className="form-input" type="number" value={saleForm.amount} onChange={e => setSaleForm(p => ({ ...p, amount: e.target.value }))} min="0" step="0.01" required />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Commission % (overrides seller default)</label>
                  <input className="form-input" type="number" value={saleForm.commission_pct} onChange={e => setSaleForm(p => ({ ...p, commission_pct: e.target.value }))} min="0" max="100" step="0.01" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={saleForm.notes || ''} onChange={e => setSaleForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Record Sale'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
