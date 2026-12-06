import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getJournalEntriesAPI, getJournalEntryByIdAPI, createJournalEntryAPI, postJournalEntryAPI, reverseJournalEntryAPI, getAccountsAPI, getCostCentersAPI } from '../../api/finance';
import { Plus, Search, Eye, CheckCircle, RotateCcw, X, Loader2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

const STATUS_BADGES = { draft: 'badge-yellow', posted: 'badge-green', reversed: 'badge-red' };
const EMPTY_LINE = { account_id: '', description: '', debit_amount: '', credit_amount: '', cost_center_id: '' };

export default function JournalEntriesPage() {
  const [entries, setEntries] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [entryDetail, setEntryDetail] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ entry_date: new Date().toISOString().split('T')[0], description: '', currency_code: 'AED', exchange_rate: 1, reference_no: '' });
  const [lines, setLines] = useState([{ ...EMPTY_LINE }, { ...EMPTY_LINE }]);
  const [reverseForm, setReverseForm] = useState({ reversal_date: '', description: '' });

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getJournalEntriesAPI({ page, limit: 20, search, status: statusFilter });
      setEntries(data.data.entries);
      setPagination(data.data.pagination);
    } catch {}
    setLoading(false);
  }, [search, statusFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getAccountsAPI({ include_header: 'false', is_active: '1' }).then(r => setAccounts(r.data.data || [])).catch(() => {});
    getCostCentersAPI().then(r => setCostCenters(r.data.data || [])).catch(() => {});
  }, []);

  const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit_amount || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit_amount || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;

  const addLine = () => setLines(p => [...p, { ...EMPTY_LINE }]);
  const removeLine = (i) => { if (lines.length > 2) setLines(p => p.filter((_, idx) => idx !== i)); };
  const updateLine = (i, field, val) => setLines(p => p.map((l, idx) => idx === i ? { ...l, [field]: val } : l));

  const openView = async (e) => {
    setSelected(e);
    setModal('view');
    try {
      const { data } = await getJournalEntryByIdAPI(e.id);
      setEntryDetail(data.data);
    } catch {}
  };

  const openCreate = () => {
    setForm({ entry_date: new Date().toISOString().split('T')[0], description: '', currency_code: 'AED', exchange_rate: 1, reference_no: '' });
    setLines([{ ...EMPTY_LINE }, { ...EMPTY_LINE }]);
    setModal('create');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!isBalanced) { toast.error('Entry is not balanced. Debit must equal Credit.'); return; }
    const validLines = lines.filter(l => l.account_id && (parseFloat(l.debit_amount) > 0 || parseFloat(l.credit_amount) > 0));
    if (validLines.length < 2) { toast.error('At least 2 lines with account and amount are required.'); return; }
    setSaving(true);
    try {
      await createJournalEntryAPI({ ...form, lines: validLines });
      toast.success('Journal entry created');
      setModal(null);
      load();
    } catch {}
    setSaving(false);
  };

  const handlePost = async (entry) => {
    if (!window.confirm(`Post entry ${entry.entry_no}? This cannot be undone.`)) return;
    try {
      await postJournalEntryAPI(entry.id);
      toast.success('Entry posted to General Ledger');
      load();
      if (modal === 'view') setModal(null);
    } catch {}
  };

  const handleReverse = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await reverseJournalEntryAPI(selected.id, reverseForm);
      toast.success('Reversal entry created');
      setModal(null);
      load();
    } catch {}
    setSaving(false);
  };

  return (
    <AppLayout title="Journal Entries">
      <div className="page-header">
        <div>
          <h1 className="page-title">Journal Entries</h1>
          <p className="page-subtitle">Record double-entry accounting transactions in the General Ledger</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> New Entry</button>
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1 }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search by entry no, description..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All Status</option>
            <option value="draft">Draft</option>
            <option value="posted">Posted</option>
            <option value="reversed">Reversed</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="card">
        <div className="table-container">
          <table className="data-table">
            <thead><tr>
              <th>Entry No</th><th>Date</th><th>Type</th><th>Description</th>
              <th>Reference</th><th style={{ textAlign: 'right' }}>Debit</th>
              <th style={{ textAlign: 'right' }}>Credit</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '40px' }}><div className="spinner" style={{ margin: '0 auto' }} /></td></tr>
              ) : entries.length === 0 ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '40px', color: '#9ca3af' }}>No journal entries found</td></tr>
              ) : entries.map(e => (
                <tr key={e.id}>
                  <td><span style={{ fontFamily: 'monospace', fontSize: '12.5px', fontWeight: 700, color: '#1d4ed8' }}>{e.entry_no}</span></td>
                  <td style={{ color: '#374151' }}>{new Date(e.entry_date).toLocaleDateString('en-AE')}</td>
                  <td><span className="badge badge-gray">{e.entry_type}</span></td>
                  <td style={{ maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.description}</td>
                  <td style={{ color: '#6b7280', fontSize: '12px' }}>{e.reference_no || '—'}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{parseFloat(e.total_debit).toLocaleString('en-AE', { minimumFractionDigits: 2 })}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{parseFloat(e.total_credit).toLocaleString('en-AE', { minimumFractionDigits: 2 })}</td>
                  <td><span className={`badge ${STATUS_BADGES[e.status]}`}>{e.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button className="btn btn-secondary btn-sm btn-icon" title="View" onClick={() => openView(e)}><Eye size={12} /></button>
                      {e.status === 'draft' && <button className="btn btn-primary btn-sm btn-icon" title="Post" onClick={() => handlePost(e)}><CheckCircle size={12} /></button>}
                      {e.status === 'posted' && <button className="btn btn-warning btn-sm btn-icon" title="Reverse" onClick={() => { setSelected(e); setReverseForm({ reversal_date: new Date().toISOString().split('T')[0], description: `Reversal of ${e.entry_no}` }); setModal('reverse'); }}><RotateCcw size={12} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid #f1f5f9' }}>
          <span style={{ fontSize: '13px', color: '#6b7280' }}>{pagination.total} entries</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            {Array.from({ length: Math.min(pagination.totalPages, 5) }, (_, i) => i + 1).map(p => (
              <button key={p} onClick={() => load(p)} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`}>{p}</button>
            ))}
          </div>
        </div>
      </div>

      {/* Create Modal */}
      {modal === 'create' && (
        <div className="modal-overlay">
          <div className="modal-box" style={{ maxWidth: '880px' }}>
            <div className="card-header">
              <span className="card-title">New Journal Entry</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              {/* Header */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label form-label-required">Entry Date</label>
                  <input className="form-input" type="date" value={form.entry_date} onChange={e => setForm(p => ({ ...p, entry_date: e.target.value }))} required />
                </div>
                <div className="form-group" style={{ marginBottom: 0, gridColumn: 'span 2' }}>
                  <label className="form-label form-label-required">Description / Narration</label>
                  <input className="form-input" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} required placeholder="e.g. Office rent payment for November 2024" />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Reference No.</label>
                  <input className="form-input" value={form.reference_no} onChange={e => setForm(p => ({ ...p, reference_no: e.target.value }))} placeholder="Inv#, PO#, etc." />
                </div>
              </div>

              {/* Lines */}
              <div style={{ marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontWeight: 700, fontSize: '13px', color: '#374151' }}>Entry Lines</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={addLine}><Plus size={12} /> Add Line</button>
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, fontSize: '11px', color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Account</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, fontSize: '11px', color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Description</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, fontSize: '11px', color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb', width: '100px' }}>Cost Center</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, fontSize: '11px', color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb', width: '130px' }}>Debit (AED)</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, fontSize: '11px', color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb', width: '130px' }}>Credit (AED)</th>
                      <th style={{ width: '36px', borderBottom: '1px solid #e5e7eb' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line, i) => (
                      <tr key={i}>
                        <td style={{ padding: '5px 6px', borderBottom: '1px solid #f1f5f9' }}>
                          <select className="form-input" style={{ padding: '6px 8px', fontSize: '12.5px' }} value={line.account_id} onChange={e => updateLine(i, 'account_id', e.target.value)}>
                            <option value="">Select account...</option>
                            {accounts.map(a => <option key={a.id} value={a.id}>{a.account_code} — {a.account_name}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '5px 6px', borderBottom: '1px solid #f1f5f9' }}>
                          <input className="form-input" style={{ padding: '6px 8px', fontSize: '12.5px' }} value={line.description} onChange={e => updateLine(i, 'description', e.target.value)} placeholder="Line description..." />
                        </td>
                        <td style={{ padding: '5px 6px', borderBottom: '1px solid #f1f5f9' }}>
                          <select className="form-input" style={{ padding: '6px 8px', fontSize: '12.5px' }} value={line.cost_center_id} onChange={e => updateLine(i, 'cost_center_id', e.target.value)}>
                            <option value="">None</option>
                            {costCenters.map(c => <option key={c.id} value={c.id}>{c.cc_code}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '5px 6px', borderBottom: '1px solid #f1f5f9' }}>
                          <input className="form-input" style={{ padding: '6px 8px', fontSize: '12.5px', textAlign: 'right' }} type="number" step="0.01" min="0" value={line.debit_amount} onChange={e => { updateLine(i, 'debit_amount', e.target.value); if (e.target.value) updateLine(i, 'credit_amount', ''); }} placeholder="0.00" />
                        </td>
                        <td style={{ padding: '5px 6px', borderBottom: '1px solid #f1f5f9' }}>
                          <input className="form-input" style={{ padding: '6px 8px', fontSize: '12.5px', textAlign: 'right' }} type="number" step="0.01" min="0" value={line.credit_amount} onChange={e => { updateLine(i, 'credit_amount', e.target.value); if (e.target.value) updateLine(i, 'debit_amount', ''); }} placeholder="0.00" />
                        </td>
                        <td style={{ padding: '5px 4px', borderBottom: '1px solid #f1f5f9' }}>
                          <button type="button" onClick={() => removeLine(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '2px' }}><Trash2 size={13} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc' }}>
                      <td colSpan={3} style={{ padding: '10px 10px', fontWeight: 700, fontSize: '13px', color: '#374151' }}>Totals</td>
                      <td style={{ padding: '10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, fontSize: '14px', color: '#1d4ed8' }}>{totalDebit.toFixed(2)}</td>
                      <td style={{ padding: '10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, fontSize: '14px', color: '#1d4ed8' }}>{totalCredit.toFixed(2)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
                {totalDebit > 0 && !isBalanced && (
                  <div style={{ marginTop: '8px', padding: '8px 12px', background: '#fef2f2', borderRadius: '8px', fontSize: '13px', color: '#dc2626', fontWeight: 600 }}>
                    ⚠ Entry is not balanced. Difference: {Math.abs(totalDebit - totalCredit).toFixed(2)} AED
                  </div>
                )}
                {isBalanced && (
                  <div style={{ marginTop: '8px', padding: '8px 12px', background: '#f0fdf4', borderRadius: '8px', fontSize: '13px', color: '#15803d', fontWeight: 600 }}>
                    ✓ Entry is balanced
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving || !isBalanced}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Save as Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {modal === 'view' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px' }}>
            <div className="card-header">
              <div>
                <span className="card-title">{selected.entry_no}</span>
                <span className={`badge ${STATUS_BADGES[selected.status]}`} style={{ marginLeft: '10px' }}>{selected.status}</span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                {selected.status === 'draft' && <button className="btn btn-primary btn-sm" onClick={() => handlePost(selected)}><CheckCircle size={13} /> Post Entry</button>}
                <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
              </div>
            </div>
            {entryDetail ? (
              <div style={{ padding: '20px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                  {[['Date', new Date(entryDetail.entry_date).toLocaleDateString('en-AE')], ['Type', entryDetail.entry_type], ['Reference', entryDetail.reference_no || '—'], ['Description', entryDetail.description], ['Currency', entryDetail.currency_code], ['Exchange Rate', entryDetail.exchange_rate]].map(([k, v]) => (
                    <div key={k}><div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginBottom: '2px' }}>{k}</div><div style={{ fontSize: '13.5px', color: '#111827' }}>{v}</div></div>
                  ))}
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      {['Account', 'Description', 'Debit', 'Credit'].map(h => <th key={h} style={{ padding: '8px 12px', textAlign: h === 'Debit' || h === 'Credit' ? 'right' : 'left', fontWeight: 700, fontSize: '11px', color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {(entryDetail.lines || []).map((l, i) => (
                      <tr key={i}>
                        <td style={{ padding: '10px 12px', borderBottom: '1px solid #f1f5f9' }}>
                          <div style={{ fontWeight: 600, fontSize: '13px' }}>{l.account_name}</div>
                          <div style={{ fontSize: '11px', color: '#6b7280', fontFamily: 'monospace' }}>{l.account_code}</div>
                        </td>
                        <td style={{ padding: '10px 12px', borderBottom: '1px solid #f1f5f9', color: '#6b7280', fontSize: '12.5px' }}>{l.description || '—'}</td>
                        <td style={{ padding: '10px 12px', borderBottom: '1px solid #f1f5f9', textAlign: 'right', fontFamily: 'monospace', color: '#1d4ed8', fontWeight: 600 }}>{parseFloat(l.debit_amount) > 0 ? parseFloat(l.debit_amount).toFixed(2) : ''}</td>
                        <td style={{ padding: '10px 12px', borderBottom: '1px solid #f1f5f9', textAlign: 'right', fontFamily: 'monospace', color: '#15803d', fontWeight: 600 }}>{parseFloat(l.credit_amount) > 0 ? parseFloat(l.credit_amount).toFixed(2) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc' }}>
                      <td colSpan={2} style={{ padding: '10px 12px', fontWeight: 700 }}>Total</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, fontSize: '14px' }}>{parseFloat(entryDetail.total_debit).toFixed(2)}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, fontSize: '14px' }}>{parseFloat(entryDetail.total_credit).toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : <div style={{ textAlign: 'center', padding: '40px' }}><div className="spinner" style={{ margin: '0 auto' }} /></div>}
          </div>
        </div>
      )}

      {/* Reverse Modal */}
      {modal === 'reverse' && selected && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '420px' }}>
            <div className="card-header">
              <span className="card-title">Reverse Entry — {selected.entry_no}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleReverse} style={{ padding: '20px' }}>
              <div className="form-group">
                <label className="form-label form-label-required">Reversal Date</label>
                <input className="form-input" type="date" value={reverseForm.reversal_date} onChange={e => setReverseForm(p => ({ ...p, reversal_date: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Reversal Description</label>
                <textarea className="form-input" value={reverseForm.description} onChange={e => setReverseForm(p => ({ ...p, description: e.target.value }))} rows={2} />
              </div>
              <p style={{ fontSize: '12px', color: '#6b7280', marginBottom: '16px' }}>This will create a new draft journal entry with all debit/credit amounts swapped. The original entry will be marked as reversed.</p>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-warning" disabled={saving}>{saving ? 'Creating...' : 'Create Reversal'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
