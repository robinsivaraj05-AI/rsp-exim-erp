import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getAccountsAPI, createAccountAPI, updateAccountAPI } from '../../api/finance';
import { Plus, Search, Edit2, ChevronRight, ChevronDown, BookOpen, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

const TYPE_COLORS = {
  asset: 'badge-blue', liability: 'badge-red',
  equity: 'badge-purple', revenue: 'badge-green', expense: 'badge-orange'
};

const EMPTY_FORM = {
  account_code: '', account_name: '', account_type: 'asset',
  account_subtype: '', parent_account_id: '', normal_balance: 'debit',
  is_header: false, description: '', currency_code: 'AED'
};

export default function ChartOfAccountsPage() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [includeHeader, setIncludeHeader] = useState(true);
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(new Set(['asset', 'liability', 'equity', 'revenue', 'expense']));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getAccountsAPI({ search, type: typeFilter, include_header: includeHeader ? 'true' : 'false', is_active: 'all' });
      setAccounts(data.data || []);
    } catch {}
    setLoading(false);
  }, [search, typeFilter, includeHeader]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setForm(EMPTY_FORM); setSelected(null); setModal('form'); };
  const openEdit = (a) => {
    setSelected(a);
    setForm({ account_code: a.account_code, account_name: a.account_name, account_type: a.account_type, account_subtype: a.account_subtype || '', parent_account_id: a.parent_account_id || '', normal_balance: a.normal_balance, is_header: !!a.is_header, description: a.description || '', currency_code: a.currency_code || 'AED' });
    setModal('form');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (selected) {
        await updateAccountAPI(selected.id, { account_name: form.account_name, account_subtype: form.account_subtype, description: form.description, is_active: 1 });
        toast.success('Account updated');
      } else {
        await createAccountAPI(form);
        toast.success('Account created');
      }
      setModal(null);
      load();
    } catch {}
    setSaving(false);
  };

  // Auto-set normal balance based on type
  const handleTypeChange = (type) => {
    const nb = ['asset', 'expense'].includes(type) ? 'debit' : 'credit';
    setForm(p => ({ ...p, account_type: type, normal_balance: nb }));
  };

  const inp = (field) => ({ className: 'form-input', value: form[field] || '', onChange: e => setForm(p => ({ ...p, [field]: e.target.value })) });

  // Group by type
  const grouped = ['asset', 'liability', 'equity', 'revenue', 'expense'].map(type => ({
    type, label: type.charAt(0).toUpperCase() + type.slice(1),
    items: accounts.filter(a => a.account_type === type)
  })).filter(g => g.items.length > 0);

  const toggleGroup = (type) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      next.has(type) ? next.delete(type) : next.add(type);
      return next;
    });
  };

  return (
    <AppLayout title="Chart of Accounts">
      <div className="page-header">
        <div>
          <h1 className="page-title">Chart of Accounts</h1>
          <p className="page-subtitle">Manage your company's account structure for double-entry bookkeeping</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add Account</button>
      </div>

      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {['asset','liability','equity','revenue','expense'].map(type => {
          const count = accounts.filter(a => a.account_type === type && a.allow_direct_posting).length;
          return (
            <div key={type} className="stat-card" style={{ padding: '14px 18px', cursor: 'pointer', border: typeFilter === type ? '2px solid #15803d' : '' }}
              onClick={() => setTypeFilter(typeFilter === type ? '' : type)}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{type}</div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#111827', marginTop: '4px' }}>{count}</div>
              <div style={{ fontSize: '11px', color: '#9ca3af' }}>accounts</div>
            </div>
          );
        })}
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search by code or name..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All Types</option>
            <option value="asset">Asset</option>
            <option value="liability">Liability</option>
            <option value="equity">Equity</option>
            <option value="revenue">Revenue</option>
            <option value="expense">Expense</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
            <input type="checkbox" checked={includeHeader} onChange={e => setIncludeHeader(e.target.checked)} />
            Show header accounts
          </label>
        </div>
      </div>

      {/* Accounts Table */}
      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}>
            <div className="spinner" style={{ margin: '0 auto 12px' }} />
            Loading chart of accounts...
          </div>
        ) : (
          <div className="table-container">
            {grouped.map(group => (
              <div key={group.type}>
                {/* Group header */}
                <div
                  onClick={() => toggleGroup(group.type)}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', background: '#f8fafc', cursor: 'pointer', borderBottom: '1px solid #e5e7eb', userSelect: 'none' }}
                >
                  {expandedGroups.has(group.type) ? <ChevronDown size={16} color="#6b7280" /> : <ChevronRight size={16} color="#6b7280" />}
                  <span style={{ fontWeight: 700, color: '#374151', fontSize: '13px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{group.label}</span>
                  <span className={`badge ${TYPE_COLORS[group.type]}`} style={{ marginLeft: '4px' }}>{group.items.length}</span>
                </div>

                {expandedGroups.has(group.type) && (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Account Name</th>
                        <th>Subtype</th>
                        <th>Normal Balance</th>
                        <th>Balance (AED)</th>
                        <th>Type</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map(a => (
                        <tr key={a.id} style={{ background: a.is_header ? '#fafafa' : 'white' }}>
                          <td>
                            <span style={{
                              fontFamily: 'monospace', fontSize: '12.5px', fontWeight: 700,
                              color: '#374151',
                              paddingLeft: `${(a.level - 1) * 16}px`,
                              display: 'block'
                            }}>
                              {a.account_code}
                            </span>
                          </td>
                          <td style={{ paddingLeft: `${(a.level - 1) * 20 + 14}px`, fontWeight: a.is_header ? 700 : 400 }}>
                            {a.is_header && <BookOpen size={12} style={{ marginRight: '5px', color: '#9ca3af', display: 'inline' }} />}
                            {a.account_name}
                          </td>
                          <td style={{ color: '#6b7280', fontSize: '12px' }}>{a.account_subtype || '—'}</td>
                          <td>
                            <span className={`badge ${a.normal_balance === 'debit' ? 'badge-blue' : 'badge-orange'}`}>
                              {a.normal_balance}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '13px', color: parseFloat(a.current_balance) < 0 ? '#dc2626' : '#111827' }}>
                            {parseFloat(a.current_balance || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}
                          </td>
                          <td>{a.is_header ? <span className="badge badge-gray">Header</span> : <span className="badge badge-green">Posting</span>}</td>
                          <td><span className={`badge ${a.is_active ? 'badge-green' : 'badge-red'}`}>{a.is_active ? 'Active' : 'Inactive'}</span></td>
                          <td>
                            <button className="btn btn-secondary btn-sm btn-icon" onClick={() => openEdit(a)}><Edit2 size={12} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modal === 'form' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '540px' }}>
            <div className="card-header">
              <span className="card-title">{selected ? 'Edit Account' : 'New Account'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Account Code</label>
                  <input {...inp('account_code')} required disabled={!!selected} placeholder="e.g. 1130" />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Account Type</label>
                  <select className="form-input" value={form.account_type} onChange={e => handleTypeChange(e.target.value)} disabled={!!selected} required>
                    <option value="asset">Asset</option>
                    <option value="liability">Liability</option>
                    <option value="equity">Equity</option>
                    <option value="revenue">Revenue</option>
                    <option value="expense">Expense</option>
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Account Name</label>
                  <input {...inp('account_name')} required placeholder="e.g. Trade Receivables" />
                </div>
                <div className="form-group">
                  <label className="form-label">Subtype</label>
                  <input {...inp('account_subtype')} placeholder="e.g. receivable" />
                </div>
                <div className="form-group">
                  <label className="form-label">Normal Balance</label>
                  <select className="form-input" value={form.normal_balance} onChange={e => setForm(p => ({ ...p, normal_balance: e.target.value }))} disabled={!!selected}>
                    <option value="debit">Debit</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Currency</label>
                  <select {...inp('currency_code')} className="form-input" disabled={!!selected}>
                    <option value="AED">AED</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '20px' }}>
                  <input type="checkbox" id="is_header" checked={form.is_header} onChange={e => setForm(p => ({ ...p, is_header: e.target.checked }))} disabled={!!selected} />
                  <label htmlFor="is_header" style={{ fontSize: '13px', cursor: 'pointer' }}>Header account (no direct postings)</label>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Description</label>
                  <textarea {...inp('description')} rows={2} placeholder="Optional description" />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : selected ? 'Update Account' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
