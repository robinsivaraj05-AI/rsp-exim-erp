import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getCustomersAPI, createCustomerAPI, updateCustomerAPI } from '../../api/sales';
import { Plus, Search, Edit2, X, Loader2, Users } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY = { company_name: '', customer_type: 'retail', tax_id: '', payment_terms: 30, credit_limit: 0, currency_code: 'AED', address_line1: '', city: '', country_code: 'ARE', email: '', phone: '', contact_person: '', is_active: 1, notes: '' };

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getCustomersAPI({ search, page, limit: 20 });
      setCustomers(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search]);

  useEffect(() => { load(1); }, [load]);

  const openCreate = () => { setForm(EMPTY); setSelected(null); setModal('form'); };
  const openEdit = (c) => { setSelected(c); setForm({ ...EMPTY, ...c }); setModal('form'); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (selected?.id) { await updateCustomerAPI(selected.id, form); toast.success('Customer updated'); }
      else { await createCustomerAPI(form); toast.success('Customer created'); }
      setModal(null); load(pagination.page || 1);
    } catch {}
    setSaving(false);
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });
  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  return (
    <AppLayout title="Customers">
      <div className="page-header">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-subtitle">Manage customer accounts, credit limits and contact details</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add Customer</button>
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px' }}>
          <div className="search-bar">
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search customer name, code, TRN..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading customers...</div>
        ) : !customers.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Users size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No customers found.</div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Code</th><th>Customer Name</th><th>Type</th><th>Contact</th><th>TRN</th><th>Credit Limit</th><th>Outstanding</th><th>Terms</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {customers.map(c => (
                  <tr key={c.id}>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{c.customer_code}</span></td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.company_name}</div>
                      {c.email && <div style={{ fontSize: '11px', color: '#9ca3af' }}>{c.email}</div>}
                    </td>
                    <td><span className="badge badge-blue" style={{ fontSize: '10px' }}>{c.customer_type}</span></td>
                    <td style={{ fontSize: '12px' }}>{c.contact_person || c.phone || '—'}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '11px', color: '#6b7280' }}>{c.tax_id || '—'}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(c.credit_limit)}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: parseFloat(c.outstanding_balance) > 0 ? '#dc2626' : '#6b7280' }}>{fmtAED(c.outstanding_balance)}</td>
                    <td style={{ fontSize: '12px', color: '#6b7280' }}>{c.payment_terms}d</td>
                    <td><span className={`badge ${c.is_active ? 'badge-green' : 'badge-red'}`}>{c.is_active ? 'Active' : 'Inactive'}</span></td>
                    <td><button className="btn btn-secondary btn-sm btn-icon" onClick={() => openEdit(c)}><Edit2 size={12} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pagination.totalPages > 1 && (
          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #f3f4f6' }}>
            {Array.from({ length: Math.min(pagination.totalPages, 5) }, (_, i) => i + 1).map(p => (
              <button key={p} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => load(p)}>{p}</button>
            ))}
          </div>
        )}
      </div>

      {modal === 'form' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">{selected?.id ? 'Edit Customer' : 'New Customer'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Company / Customer Name</label>
                  <input {...inp('company_name')} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Customer Type</label>
                  <select className="form-input" value={form.customer_type} onChange={e => setForm(p => ({ ...p, customer_type: e.target.value }))}>
                    <option value="retail">Retail</option>
                    <option value="wholesale">Wholesale</option>
                    <option value="distributor">Distributor</option>
                    <option value="government">Government</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Tax ID / TRN</label>
                  <input {...inp('tax_id')} placeholder="UAE TRN" />
                </div>
                <div className="form-group">
                  <label className="form-label">Contact Person</label>
                  <input {...inp('contact_person')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input {...inp('phone')} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Email</label>
                  <input {...inp('email', 'email')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Terms (days)</label>
                  <input {...inp('payment_terms', 'number')} min="0" />
                </div>
                <div className="form-group">
                  <label className="form-label">Credit Limit (AED)</label>
                  <input {...inp('credit_limit', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">City</label>
                  <input {...inp('city')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Country Code (ISO)</label>
                  <input {...inp('country_code')} placeholder="ARE / GBR / USA" maxLength={3} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Address</label>
                  <textarea className="form-input" rows={2} value={form.address_line1 || ''} onChange={e => setForm(p => ({ ...p, address_line1: e.target.value }))} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input type="checkbox" id="cust_active" checked={!!form.is_active} onChange={e => setForm(p => ({ ...p, is_active: e.target.checked ? 1 : 0 }))} />
                  <label htmlFor="cust_active" style={{ fontSize: '13px', cursor: 'pointer' }}>Active customer</label>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : selected?.id ? 'Update Customer' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
