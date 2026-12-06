import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getLeadsAPI, createLeadAPI, updateLeadStatusAPI } from '../../api/sales';
import { Plus, X, Loader2, TrendingUp, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';

const STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost'];
const STATUS_COLORS = { new: 'badge-gray', contacted: 'badge-blue', qualified: 'badge-orange', proposal: 'badge-purple', negotiation: 'badge-orange', won: 'badge-green', lost: 'badge-red' };
const SOURCES = ['website', 'referral', 'cold_call', 'exhibition', 'social', 'other'];
const EMPTY = { contact_name: '', company_name: '', email: '', phone: '', source: 'other', estimated_value: 0, currency_code: 'AED', expected_close: '', probability: 50, notes: '' };

export default function CRMPage() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [actionLead, setActionLead] = useState(null);
  const [newStatus, setNewStatus] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getLeadsAPI({ status: statusFilter });
      setLeads(data.data || []);
    } catch {}
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.contact_name) return toast.error('Contact name is required');
    setSaving(true);
    try {
      await createLeadAPI(form);
      toast.success('Lead created');
      setModal(null); load();
    } catch {}
    setSaving(false);
  };

  const handleUpdateStatus = async () => {
    if (!actionLead || !newStatus) return;
    setSaving(true);
    try {
      await updateLeadStatusAPI(actionLead.id, { status: newStatus });
      toast.success('Lead status updated');
      setModal(null); setActionLead(null); load();
    } catch {}
    setSaving(false);
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });
  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 0 });

  const totalValue = leads.filter(l => !['lost'].includes(l.status)).reduce((s, l) => s + parseFloat(l.estimated_value || 0), 0);

  return (
    <AppLayout title="CRM">
      <div className="page-header">
        <div>
          <h1 className="page-title">CRM — Lead Pipeline</h1>
          <p className="page-subtitle">Track sales leads from initial contact through to close</p>
        </div>
        <button className="btn btn-primary" onClick={() => { setForm(EMPTY); setModal('create'); }}>
          <Plus size={16} /> Add Lead
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Total Leads', val: leads.length },
          { label: 'Active Leads', val: leads.filter(l => !['won','lost'].includes(l.status)).length },
          { label: 'Won', val: leads.filter(l => l.status === 'won').length },
          { label: 'Pipeline Value', val: `AED ${fmtAED(totalValue)}` },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: typeof c.val === 'string' ? '14px' : '22px', fontWeight: 800, color: '#111827', marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '10px 16px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button className={`btn btn-sm ${statusFilter === '' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStatusFilter('')}>All</button>
          {STATUSES.map(s => (
            <button key={s} className={`btn btn-sm ${statusFilter === s ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStatusFilter(s)}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading leads...</div>
      ) : !leads.length ? (
        <div className="card" style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><TrendingUp size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No leads found.</div>
      ) : (
        <div className="card">
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Lead #</th><th>Contact</th><th>Company</th><th>Source</th><th>Status</th><th>Probability</th><th>Est. Value</th><th>Close Date</th><th></th></tr>
              </thead>
              <tbody>
                {leads.map(l => (
                  <tr key={l.id}>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{l.lead_number}</span></td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.contact_name}</div>
                      {l.email && <div style={{ fontSize: '11px', color: '#9ca3af' }}>{l.email}</div>}
                    </td>
                    <td style={{ fontSize: '13px' }}>{l.company_name || '—'}</td>
                    <td style={{ fontSize: '12px', color: '#6b7280' }}>{l.source}</td>
                    <td><span className={`badge ${STATUS_COLORS[l.status] || 'badge-gray'}`}>{l.status}</span></td>
                    <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '12px' }}>{l.probability}%</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(l.estimated_value)}</td>
                    <td style={{ fontSize: '11px', color: '#6b7280' }}>{l.expected_close?.slice(0, 10) || '—'}</td>
                    <td>
                      <button className="btn btn-secondary btn-sm" onClick={() => { setActionLead(l); setNewStatus(l.status); setModal('status'); }}>
                        <ChevronRight size={12} /> Move
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal === 'create' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '540px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">New Lead</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreate} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Contact Name</label>
                  <input {...inp('contact_name')} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Company Name</label>
                  <input {...inp('company_name')} />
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
                  <label className="form-label">Lead Source</label>
                  <select className="form-input" value={form.source} onChange={e => setForm(p => ({ ...p, source: e.target.value }))}>
                    {SOURCES.map(s => <option key={s} value={s}>{s.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Probability (%)</label>
                  <input {...inp('probability', 'number')} min="0" max="100" />
                </div>
                <div className="form-group">
                  <label className="form-label">Estimated Value (AED)</label>
                  <input {...inp('estimated_value', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Expected Close Date</label>
                  <input {...inp('expected_close', 'date')} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'status' && actionLead && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '380px' }}>
            <div className="card-header">
              <span className="card-title">Move Lead Stage</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>
              <div style={{ marginBottom: '12px', fontSize: '13px', color: '#374151' }}>
                <strong>{actionLead.contact_name}</strong>{actionLead.company_name ? ` — ${actionLead.company_name}` : ''}<br />
                <span style={{ color: '#6b7280' }}>Current: <span className={`badge ${STATUS_COLORS[actionLead.status]}`}>{actionLead.status}</span></span>
              </div>
              <div className="form-group">
                <label className="form-label">New Status</label>
                <select className="form-input" value={newStatus} onChange={e => setNewStatus(e.target.value)}>
                  {STATUSES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button className="btn btn-primary" onClick={handleUpdateStatus} disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Updating...</> : 'Update Status'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
