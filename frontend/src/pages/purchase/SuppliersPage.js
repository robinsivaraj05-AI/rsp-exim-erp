import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getSuppliersAPI, createSupplierAPI, updateSupplierAPI, toggleSupplierAPI, getSupplierByIdAPI, deleteSupplierAPI
} from '../../api/purchase';
import {
  Plus, Search, Edit2, Eye, ToggleLeft, ToggleRight, Trash2, X, Loader2,
  Building2, Mail, Phone, Globe, MapPin, Star, TrendingUp
} from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY_FORM = {
  company_name: '', contact_person: '', email: '', phone: '', mobile: '', website: '',
  address_line1: '', address_line2: '', city: '', state_province: '', postal_code: '', country_code: '',
  tax_id: '', currency_code: 'AED', payment_terms: 30, credit_limit: 0,
  bank_name: '', bank_account: '', iban: '', swift_code: '',
  supplier_type: 'trader', rating: 3, notes: '', is_active: 1
};

const TYPE_LABELS = { local: 'Local', international: 'International', manufacturer: 'Manufacturer', trader: 'Trader', service: 'Service' };
const TYPE_COLORS = { local: 'badge-green', international: 'badge-blue', manufacturer: 'badge-purple', trader: 'badge-orange', service: 'badge-gray' };

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [modal, setModal] = useState(null); // 'create' | 'edit' | 'view'
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('info');

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getSuppliersAPI({ search, type: typeFilter, status: statusFilter, page, limit: 15 });
      setSuppliers(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, typeFilter, statusFilter]);

  useEffect(() => { load(1); }, [load]);

  const openCreate = () => { setForm(EMPTY_FORM); setSelected(null); setActiveTab('info'); setModal('form'); };
  const openEdit = (s) => {
    setSelected(s);
    setForm({ ...EMPTY_FORM, ...s });
    setActiveTab('info');
    setModal('form');
  };
  const openView = async (s) => {
    setSelected(null);
    setModal('view');
    try {
      const { data } = await getSupplierByIdAPI(s.id);
      setSelected(data.data || data);
    } catch { setModal(null); }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (selected?.id) {
        await updateSupplierAPI(selected.id, form);
        toast.success('Supplier updated');
      } else {
        await createSupplierAPI(form);
        toast.success('Supplier created');
      }
      setModal(null);
      load(pagination.page || 1);
    } catch {}
    setSaving(false);
  };

  const handleToggle = async (s) => {
    try {
      await toggleSupplierAPI(s.id);
      toast.success(`Supplier ${s.is_active ? 'deactivated' : 'activated'}`);
      load(pagination.page || 1);
    } catch {}
  };

  const handleDelete = async (s) => {
    if (!window.confirm(`Delete "${s.company_name}"? This cannot be undone.\n\nNote: suppliers with purchase orders or invoices cannot be deleted — deactivate them instead.`)) return;
    try {
      await deleteSupplierAPI(s.id);
      toast.success(`Supplier "${s.company_name}" deleted`);
      load(pagination.page || 1);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed to delete supplier'); }
  };

  const inp = (field, type = 'text') => ({
    className: 'form-input',
    type,
    value: form[field] ?? '',
    onChange: e => setForm(p => ({ ...p, [field]: e.target.value }))
  });

  const stars = (n) => Array.from({ length: 5 }, (_, i) => (
    <Star key={i} size={12} fill={i < n ? '#f59e0b' : 'none'} color={i < n ? '#f59e0b' : '#d1d5db'} />
  ));

  return (
    <AppLayout title="Suppliers">
      <div className="page-header">
        <div>
          <h1 className="page-title">Supplier Management</h1>
          <p className="page-subtitle">Manage supplier profiles, contacts, and performance</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add Supplier</button>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Total Suppliers', val: suppliers.length, sub: 'active' },
          { label: 'Local', val: suppliers.filter(s => s.supplier_type === 'local').length, sub: 'type' },
          { label: 'International', val: suppliers.filter(s => s.supplier_type === 'international').length, sub: 'type' },
          { label: 'Manufacturers', val: suppliers.filter(s => s.supplier_type === 'manufacturer').length, sub: 'type' },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#111827', marginTop: '4px' }}>{c.val}</div>
            <div style={{ fontSize: '11px', color: '#9ca3af' }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search supplier name, email, code..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '150px' }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All Types</option>
            {Object.entries(TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className="form-input" style={{ width: '130px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="all">All</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}>
            <div className="spinner" style={{ margin: '0 auto 12px' }} />Loading suppliers...
          </div>
        ) : !suppliers.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}>
            <Building2 size={40} style={{ margin: '0 auto 12px', display: 'block' }} />
            No suppliers found. Add your first supplier.
          </div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th><th>Supplier</th><th>Type</th><th>Contact</th>
                  <th>Country</th><th>Currency</th><th>Rating</th>
                  <th>Outstanding</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map(s => (
                  <tr key={s.id}>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{s.supplier_code}</span></td>
                    <td>
                      <div style={{ fontWeight: 600, color: '#111827' }}>{s.company_name}</div>
                      {s.contact_person && <div style={{ fontSize: '12px', color: '#6b7280' }}>{s.contact_person}</div>}
                    </td>
                    <td><span className={`badge ${TYPE_COLORS[s.supplier_type] || 'badge-gray'}`}>{TYPE_LABELS[s.supplier_type]}</span></td>
                    <td>
                      {s.email && <div style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}><Mail size={11} color="#9ca3af" />{s.email}</div>}
                      {s.phone && <div style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}><Phone size={11} color="#9ca3af" />{s.phone}</div>}
                    </td>
                    <td>{s.country_name || s.country_code || '—'}</td>
                    <td>{s.currency_code}</td>
                    <td><div style={{ display: 'flex', gap: '1px' }}>{stars(s.rating || 0)}</div></td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: parseFloat(s.outstanding_balance || 0) > 0 ? '#dc2626' : '#6b7280' }}>
                      {parseFloat(s.outstanding_balance || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}
                    </td>
                    <td><span className={`badge ${s.is_active ? 'badge-green' : 'badge-red'}`}>{s.is_active ? 'Active' : 'Inactive'}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button className="btn btn-secondary btn-sm btn-icon" title="View" onClick={() => openView(s)}><Eye size={12} /></button>
                        <button className="btn btn-secondary btn-sm btn-icon" title="Edit" onClick={() => openEdit(s)}><Edit2 size={12} /></button>
                        <button className="btn btn-secondary btn-sm btn-icon" title={s.is_active ? 'Deactivate' : 'Activate'} onClick={() => handleToggle(s)}>
                          {s.is_active ? <ToggleRight size={12} color="#15803d" /> : <ToggleLeft size={12} />}
                        </button>
                        <button style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 4, padding: '3px 6px', cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="Delete" onClick={() => handleDelete(s)}>
                          <Trash2 size={12} color="#dc2626" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #f3f4f6' }}>
            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1).map(p => (
              <button key={p} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => load(p)}>{p}</button>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modal === 'form' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: '70vw', maxWidth: '70vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">{selected?.id ? 'Edit Supplier' : 'New Supplier'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            {/* Tabs */}
            <div style={{ display: 'flex', borderBottom: '1px solid #e5e7eb', padding: '0 20px', gap: '0' }}>
              {[['info', 'Company Info'], ['address', 'Address'], ['banking', 'Banking']].map(([t, l]) => (
                <button key={t} onClick={() => setActiveTab(t)}
                  style={{ padding: '10px 16px', fontSize: '13px', fontWeight: activeTab === t ? 700 : 400, color: activeTab === t ? '#15803d' : '#6b7280', background: 'none', border: 'none', borderBottom: activeTab === t ? '2px solid #15803d' : '2px solid transparent', cursor: 'pointer', marginBottom: '-1px' }}>
                  {l}
                </button>
              ))}
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              {activeTab === 'info' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="form-group" style={{ gridColumn: '1/-1' }}>
                    <label className="form-label form-label-required">Company Name</label>
                    <input {...inp('company_name')} required placeholder="Full legal company name" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Contact Person</label>
                    <input {...inp('contact_person')} placeholder="Primary contact name" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email</label>
                    <input {...inp('email', 'email')} placeholder="supplier@company.com" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Phone</label>
                    <input {...inp('phone')} placeholder="+971-4-xxx-xxxx" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Mobile</label>
                    <input {...inp('mobile')} placeholder="+971-50-xxx-xxxx" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Website</label>
                    <input {...inp('website')} placeholder="https://company.com" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Tax ID / VAT No.</label>
                    <input {...inp('tax_id')} placeholder="VAT registration number" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Supplier Type</label>
                    <select className="form-input" value={form.supplier_type} onChange={e => setForm(p => ({ ...p, supplier_type: e.target.value }))}>
                      {Object.entries(TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
                    <input {...inp('payment_terms', 'number')} min="0" max="365" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Credit Limit (AED)</label>
                    <input {...inp('credit_limit', 'number')} min="0" step="0.01" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Rating</label>
                    <select className="form-input" value={form.rating} onChange={e => setForm(p => ({ ...p, rating: parseInt(e.target.value) }))}>
                      {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} Star{n > 1 ? 's' : ''}</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ gridColumn: '1/-1' }}>
                    <label className="form-label">Notes</label>
                    <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Internal notes about this supplier" />
                  </div>
                </div>
              )}

              {activeTab === 'address' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="form-group" style={{ gridColumn: '1/-1' }}>
                    <label className="form-label">Address Line 1</label>
                    <input {...inp('address_line1')} placeholder="Street address, P.O. Box" />
                  </div>
                  <div className="form-group" style={{ gridColumn: '1/-1' }}>
                    <label className="form-label">Address Line 2</label>
                    <input {...inp('address_line2')} placeholder="Building, floor, suite" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">City</label>
                    <input {...inp('city')} placeholder="City" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">State / Province</label>
                    <input {...inp('state_province')} placeholder="Emirate / State" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Postal Code</label>
                    <input {...inp('postal_code')} placeholder="Postal / ZIP code" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Country Code</label>
                    <input {...inp('country_code')} placeholder="UAE / IND / CHN" maxLength={3} style={{ textTransform: 'uppercase' }} />
                  </div>
                </div>
              )}

              {activeTab === 'banking' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div className="form-group" style={{ gridColumn: '1/-1' }}>
                    <label className="form-label">Bank Name</label>
                    <input {...inp('bank_name')} placeholder="e.g. Emirates NBD" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Account Number</label>
                    <input {...inp('bank_account')} placeholder="Bank account number" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">IBAN</label>
                    <input {...inp('iban')} placeholder="AE12 0340 0040 1234 5678 901" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">SWIFT / BIC Code</label>
                    <input {...inp('swift_code')} placeholder="EBILAEAD" />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                {activeTab !== 'banking' && (
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveTab(activeTab === 'info' ? 'address' : 'banking')}>Next →</button>
                )}
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : selected?.id ? 'Update Supplier' : 'Create Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {modal === 'view' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header">
              <span className="card-title">Supplier Profile</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            {!selected ? (
              <div style={{ textAlign: 'center', padding: '40px' }}><div className="spinner" style={{ margin: 'auto' }} /></div>
            ) : (
              <div style={{ padding: '20px' }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', marginBottom: '20px' }}>
                  <div style={{ width: '52px', height: '52px', borderRadius: '12px', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Building2 size={24} color="#15803d" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>{selected.company_name}</h3>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '12px', background: '#f3f4f6', padding: '2px 8px', borderRadius: '4px' }}>{selected.supplier_code}</span>
                      <span className={`badge ${TYPE_COLORS[selected.supplier_type] || 'badge-gray'}`}>{TYPE_LABELS[selected.supplier_type]}</span>
                      <span className={`badge ${selected.is_active ? 'badge-green' : 'badge-red'}`}>{selected.is_active ? 'Active' : 'Inactive'}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '2px', marginTop: '6px' }}>{stars(selected.rating || 0)}</div>
                  </div>
                </div>

                {/* Info grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                  {[
                    ['Contact', selected.contact_person],
                    ['Email', selected.email],
                    ['Phone', selected.phone],
                    ['Currency', selected.currency_code],
                    ['Payment Terms', selected.payment_terms ? `${selected.payment_terms} days` : null],
                    ['Country', selected.country_name || selected.country_code],
                    ['Tax ID', selected.tax_id],
                    ['Credit Limit', selected.credit_limit ? `AED ${parseFloat(selected.credit_limit).toLocaleString()}` : null],
                  ].filter(([, v]) => v).map(([label, value]) => (
                    <div key={label}>
                      <div style={{ fontSize: '11px', color: '#9ca3af', textTransform: 'uppercase', fontWeight: 700 }}>{label}</div>
                      <div style={{ fontSize: '13px', color: '#374151', marginTop: '2px' }}>{value}</div>
                    </div>
                  ))}
                </div>

                {/* Performance */}
                {selected.total_orders > 0 && (
                  <>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <TrendingUp size={13} /> Performance
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '16px' }}>
                      {[
                        ['Orders', selected.total_orders],
                        ['Order Value', `AED ${parseFloat(selected.total_order_value || 0).toLocaleString('en-AE', { minimumFractionDigits: 0 })}`],
                        ['Outstanding', `AED ${parseFloat(selected.outstanding_balance || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}`],
                      ].map(([l, v]) => (
                        <div key={l} style={{ background: '#f9fafb', borderRadius: '8px', padding: '10px 12px' }}>
                          <div style={{ fontSize: '11px', color: '#9ca3af' }}>{l}</div>
                          <div style={{ fontSize: '14px', fontWeight: 700, color: '#111827' }}>{v}</div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* Contacts */}
                {selected.contacts?.length > 0 && (
                  <>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginBottom: '10px' }}>Contacts</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {selected.contacts.map(c => (
                        <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#f9fafb', borderRadius: '8px' }}>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '13px' }}>{c.full_name} {c.is_primary ? <span className="badge badge-green" style={{ fontSize: '10px' }}>Primary</span> : ''}</div>
                            {c.designation && <div style={{ fontSize: '11px', color: '#6b7280' }}>{c.designation}</div>}
                          </div>
                          <div style={{ fontSize: '12px', color: '#6b7280', textAlign: 'right' }}>
                            {c.email && <div>{c.email}</div>}
                            {c.phone && <div>{c.phone}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {selected.notes && (
                  <div style={{ marginTop: '16px', padding: '12px', background: '#fffbeb', borderRadius: '8px', fontSize: '13px', color: '#92400e' }}>
                    <strong>Notes:</strong> {selected.notes}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px' }}>
                  <button className="btn btn-secondary" onClick={() => { openEdit(selected); }}>Edit Supplier</button>
                  <button className="btn btn-primary" onClick={() => setModal(null)}>Close</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
