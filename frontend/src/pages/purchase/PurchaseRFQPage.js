import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getRFQsAPI, getRFQByIdAPI, createRFQAPI, updateRFQAPI, deleteRFQAPI, updateRFQStatusAPI, getSuppliersListAPI, createPRFromRFQAPI } from '../../api/purchase';
import { getEmployeesAPI } from '../../api/hr';
import { Plus, Search, Eye, Send, X, Loader2, FileSearch, Trash2, CheckSquare, Download, Upload, FileText, Edit2 } from 'lucide-react';
import toast from 'react-hot-toast';

const STATUS_COLORS = { draft: 'badge-gray', sent: 'badge-blue', closed: 'badge-green', cancelled: 'badge-red' };
const EMPTY_LINE = { item_description: '', item_code: '', quantity: 1, technical_specs: '', estimated_price: '' };

const parseCSVRow = (row) => {
  const result = [];
  let inQuotes = false, current = '';
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '"') { inQuotes = !inQuotes; }
    else if (row[i] === ',' && !inQuotes) { result.push(current.trim()); current = ''; }
    else { current += row[i]; }
  }
  result.push(current.trim());
  return result;
};

export default function PurchaseRFQPage() {
  const [rfqs, setRFQs]           = useState([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [suppliers, setSuppliers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [modal, setModal]         = useState(null);
  const [viewRFQ, setViewRFQ]     = useState(null);
  const [form, setForm]           = useState({});
  const [lines, setLines]         = useState([{ ...EMPTY_LINE }]);
  const [selectedSuppliers, setSelectedSuppliers] = useState([]);
  const [saving, setSaving]       = useState(false);
  const [creatingPR, setCreatingPR] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const fileInputRef              = useRef(null);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getRFQsAPI({ search, status: statusFilter, page, limit: 20 });
      setRFQs(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, statusFilter]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => { getSuppliersListAPI().then(r => setSuppliers(r.data.data || [])).catch(() => {}); }, []);
  useEffect(() => { getEmployeesAPI({ limit: 500 }).then(r => setEmployees(r.data.data || [])).catch(() => {}); }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({ rfq_date: new Date().toISOString().slice(0, 10), valid_until: '', currency_code: 'AED', notes: '', raised_by: '' });
    setLines([{ ...EMPTY_LINE }]);
    setSelectedSuppliers([]);
    setModal('create');
  };

  const handleEdit = async (rfq) => {
    try {
      const { data } = await getRFQByIdAPI(rfq.id);
      const r = data.data;
      setEditingId(rfq.id);
      setForm({ rfq_date: r.rfq_date?.slice(0, 10) || '', valid_until: r.valid_until?.slice(0, 10) || '', currency_code: r.currency_code || 'AED', notes: r.notes || '', raised_by: r.raised_by || '' });
      setLines((r.lines || []).map(l => ({ item_description: l.item_description, item_code: l.item_code || '', quantity: l.quantity, technical_specs: l.notes || '', estimated_price: l.estimated_price || '' })));
      setSelectedSuppliers((r.suppliers || []).map(s => s.supplier_id));
      setModal('create');
    } catch { toast.error('Failed to load RFQ details'); }
  };

  const handleDelete = async (rfq) => {
    if (!window.confirm(`Delete RFQ ${rfq.rfq_number}?\n\nThis cannot be undone.`)) return;
    try {
      await deleteRFQAPI(rfq.id);
      toast.success(`RFQ ${rfq.rfq_number} deleted`);
      load(pagination.page || 1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to delete RFQ'); }
  };

  const openView = async (rfq) => {
    try { const { data } = await getRFQByIdAPI(rfq.id); setViewRFQ(data.data); setModal('view'); } catch {}
  };

  const addLine = () => setLines(p => [...p, { ...EMPTY_LINE }]);
  const removeLine = (i) => { if (lines.length > 1) setLines(p => p.filter((_, idx) => idx !== i)); };
  const updateLine = (i, f, v) => setLines(p => p.map((l, idx) => idx === i ? { ...l, [f]: v } : l));
  const toggleSupplier = (sid) => setSelectedSuppliers(p => p.includes(sid) ? p.filter(s => s !== sid) : [...p, sid]);

  // ── Download CSV Template ──────────────────────────────────────────────────
  const downloadTemplate = () => {
    const rows = [
      ['Item No', 'Item Description*', 'Item Code', 'Quantity*', 'Unit of Measure', 'Technical Specifications', 'Estimated Price (AED)', 'Remarks'],
      ['1', 'Steel Pipes 50mm', 'PIPE-50MM', '10', 'pcs', 'Galvanized, 6m length, Schedule 40', '120.00', 'Urgent'],
      ['2', 'Cement Bags 50kg', 'CEM-50KG', '50', 'bags', 'OPC Grade 43', '25.00', ''],
      ['3', '', '', '', '', '', '', ''],
    ];
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'RFQ_Template.csv'; a.click();
    URL.revokeObjectURL(url);
    toast.success('Template downloaded — fill in and upload it back');
  };

  // ── Upload & Parse CSV ─────────────────────────────────────────────────────
  const handleUploadCSV = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target.result;
        const rawRows = text.split(/\r?\n/).filter(r => r.trim());
        const dataRows = rawRows.slice(1); // skip header
        const parsedLines = dataRows
          .map(r => parseCSVRow(r))
          .filter(cols => cols.length >= 4 && cols[1] && cols[1].trim())
          .map(cols => ({
            item_description: cols[1] || '',
            item_code:        cols[2] || '',
            quantity:         parseFloat(cols[3]) || 1,
            technical_specs:  cols[5] || '',
            estimated_price:  cols[6] ? (parseFloat(cols[6]) || '') : '',
          }));
        if (!parsedLines.length) return toast.error('No valid item rows found — check columns match the template');
        setLines(parsedLines);
        setForm({ rfq_date: new Date().toISOString().slice(0, 10), valid_until: '', currency_code: 'AED', notes: '', raised_by: '' });
        setSelectedSuppliers([]);
        setModal('create');
        toast.success(`${parsedLines.length} items loaded from CSV`);
      } catch { toast.error('Failed to parse CSV — make sure it matches the template format'); }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (lines.some(l => !l.item_description || !l.quantity)) return toast.error('All lines need a description and quantity');
    setSaving(true);
    try {
      if (editingId) {
        await updateRFQAPI(editingId, { ...form, lines, supplier_ids: selectedSuppliers });
        toast.success('RFQ updated');
      } else {
        await createRFQAPI({ ...form, lines, supplier_ids: selectedSuppliers });
        toast.success('RFQ created');
      }
      setModal(null); setEditingId(null); load(1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to save RFQ'); }
    setSaving(false);
  };

  const handleUpdateStatus = async (id, status) => {
    try {
      await updateRFQStatusAPI(id, { status });
      toast.success(status === 'sent' ? 'RFQ sent to suppliers' : `RFQ marked as ${status}`);
      load(pagination.page || 1);
      if (modal === 'view') { const { data } = await getRFQByIdAPI(id); setViewRFQ(data.data); }
    } catch {}
  };

  const handleCreatePR = async () => {
    if (!viewRFQ) return;
    if (!window.confirm(`Create a Purchase Request from RFQ ${viewRFQ.rfq_number}?\n\nThis will generate a new PR with all ${viewRFQ.lines?.length || 0} items pre-filled.`)) return;
    setCreatingPR(true);
    try {
      const r = await createPRFromRFQAPI(viewRFQ.id, { purpose: `From RFQ ${viewRFQ.rfq_number}` });
      toast.success(`${r.data.data?.request_number || 'Purchase Request'} created — go to Purchase Requests to review`);
      setModal(null);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to create Purchase Request'); }
    setCreatingPR(false);
  };

  const handleConvertToPRRow = async (rfq) => {
    if (!window.confirm(`Convert RFQ ${rfq.rfq_number} to a Purchase Request?\n\nAll items and technical specs will be copied to a new PR.`)) return;
    try {
      const r = await createPRFromRFQAPI(rfq.id, { purpose: `From RFQ ${rfq.rfq_number}` });
      toast.success(`${r.data.data?.request_number || 'Purchase Request'} created successfully`);
      load(pagination.page || 1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to create Purchase Request'); }
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });

  return (
    <AppLayout title="Request for Quotation">

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Request for Quotation (RFQ)</h1>
          <p className="page-subtitle">Download template → fill requirements → upload → send to suppliers → create Purchase Request</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="btn btn-secondary" onClick={downloadTemplate}
            style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '7px 12px' }}>
            <Download size={14} /> Download Template
          </button>
          <input ref={fileInputRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={handleUploadCSV} />
          <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}
            style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '7px 12px', background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}>
            <Upload size={14} /> Upload CSV
          </button>
          <button className="btn btn-primary" onClick={openCreate}><Plus size={14} /> New RFQ</button>
        </div>
      </div>

      {/* Workflow hint */}
      <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 16px', marginBottom: 16, fontSize: 12, color: '#15803d', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 700 }}>Workflow:</span>
        {['1. Download Template', '→', '2. Team fills details', '→', '3. Upload CSV', '→', '4. Send to Suppliers', '→', '5. Create Purchase Request'].map((s, i) => (
          <span key={i} style={{ color: s.startsWith('→') ? '#86efac' : '#15803d', fontWeight: s.startsWith('→') ? 400 : 600 }}>{s}</span>
        ))}
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
        {[
          { label: 'Total RFQs', val: pagination.total || rfqs.length, color: '#6b7280' },
          { label: 'Draft', val: rfqs.filter(r => r.status === 'draft').length, color: '#d97706' },
          { label: 'Sent', val: rfqs.filter(r => r.status === 'sent').length, color: '#2563eb' },
          { label: 'Closed', val: rfqs.filter(r => r.status === 'closed').length, color: '#15803d' },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '12px 16px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '24px', fontWeight: 800, color: c.color, marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '200px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search RFQ number..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {['draft','sent','closed','cancelled'].map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
        ) : !rfqs.length ? (
          <div style={{ textAlign: 'center', padding: '60px', color: '#9ca3af' }}>
            <FileSearch size={48} style={{ margin: '0 auto 16px', display: 'block', opacity: 0.3 }} />
            <div style={{ fontWeight: 700, fontSize: 15, color: '#475569', marginBottom: 6 }}>No RFQs yet</div>
            <div style={{ fontSize: 13, marginBottom: 20, lineHeight: 1.7, color: '#94a3b8' }}>
              Download the template, have your team fill in item requirements<br/>and technical details, then upload the filled CSV to create an RFQ.
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button className="btn btn-secondary" onClick={downloadTemplate} style={{ fontSize: 12 }}><Download size={13} style={{ marginRight: 4 }} />Download Template</button>
              <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()} style={{ fontSize: 12 }}><Upload size={13} style={{ marginRight: 4 }} />Upload CSV</button>
            </div>
          </div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>RFQ # / Description</th><th>Raised By</th><th>Date</th><th>Approx. Budget</th><th>Suppliers</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {rfqs.map(r => {
                  const displayName = r.raised_by || r.created_by_name || 'Unknown';
                  const initials = displayName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                  const isExpired = r.valid_until && new Date(r.valid_until) < new Date() && r.status !== 'closed';
                  return (
                  <tr key={r.id}>
                    <td style={{ minWidth: '200px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '13px', color: '#7c3aed' }}>{r.rfq_number}</span>
                        {r.pr_number && (
                          <span style={{ fontSize: '11px', color: '#2563eb', fontWeight: 600 }}>PR: {r.pr_number}</span>
                        )}
                        {r.notes ? (
                          <span style={{ fontSize: '11.5px', color: '#374151', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.notes}>{r.notes}</span>
                        ) : (
                          <span style={{ fontSize: '11px', color: '#d1d5db', fontStyle: 'italic' }}>No description</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <div style={{ width: 30, height: 30, borderRadius: '50%', background: '#dcfce7', color: '#15803d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 800, flexShrink: 0 }}>
                          {initials}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                          <span style={{ fontSize: '12px', fontWeight: 500, color: '#111827' }}>{displayName}</span>
                          {r.raised_by && r.created_by_name && r.raised_by !== r.created_by_name && (
                            <span style={{ fontSize: '10px', color: '#9ca3af' }}>by {r.created_by_name}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ fontSize: '12px', color: '#374151' }}>{r.rfq_date?.slice(0, 10)}</td>
                    <td style={{ fontSize: '12px', color: '#374151', fontWeight: 600 }}>
                      {r.total_budget ? `${r.currency_code || 'AED'} ${Number(r.total_budget).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
                    </td>
                    <td style={{ minWidth: '130px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: '#1d4ed8' }}>{r.supplier_count || 0} supplier{r.supplier_count !== 1 ? 's' : ''}</div>
                      {r.supplier_names && <div style={{ fontSize: '11px', color: '#6b7280', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.supplier_names}>{r.supplier_names}</div>}
                    </td>
                    <td><span className={`badge ${STATUS_COLORS[r.status] || 'badge-gray'}`}>{r.status}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button className="btn btn-secondary btn-sm btn-icon" title="View details" onClick={() => openView(r)}><Eye size={13} /></button>
                        {r.status === 'draft' && (
                          <>
                            <button className="btn btn-secondary btn-sm btn-icon" title="Edit" onClick={() => handleEdit(r)}
                              style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}><Edit2 size={12} /></button>
                            <button className="btn btn-secondary btn-sm btn-icon" title="Delete" onClick={() => handleDelete(r)}
                              style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}><Trash2 size={12} /></button>
                            <button className="btn btn-primary btn-sm" style={{ fontSize: '11px' }} onClick={() => handleUpdateStatus(r.id, 'sent')}>
                              <Send size={11} style={{ marginRight: 3 }} /> Send
                            </button>
                          </>
                        )}
                        {r.status === 'sent' && (
                          <button className="btn btn-secondary btn-sm" style={{ fontSize: '11px', color: '#16a34a' }} onClick={() => handleUpdateStatus(r.id, 'closed')}>
                            Close
                          </button>
                        )}
                        {(r.status === 'sent' || r.status === 'closed') && (
                          <button className="btn btn-sm" style={{ fontSize: '11px', background: '#7c3aed', color: 'white', border: 'none', borderRadius: 7, padding: '4px 9px', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}
                            onClick={() => handleConvertToPRRow(r)} title="Convert to Purchase Request">
                            <FileText size={11} /> Convert to PR
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pagination.totalPages > 1 && (
          <div style={{ padding: '12px 16px', display: 'flex', gap: '8px', justifyContent: 'center' }}>
            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1).map(p => (
              <button key={p} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => load(p)}>{p}</button>
            ))}
          </div>
        )}
      </div>

      {/* ── Create / Edit Modal ─────────────────────────────────────────────── */}
      {modal === 'create' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: '72vw', maxWidth: '72vw', maxHeight: '92vh', overflow: 'auto' }}>
            <div className="card-header">
              <span className="card-title">{editingId ? 'Edit Request for Quotation' : 'New Request for Quotation'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => { setModal(null); setEditingId(null); }}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreate} style={{ padding: '20px' }}>

              {/* Header fields */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">RFQ Date</label>
                  <input {...inp('rfq_date', 'date')} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Valid Until</label>
                  <input {...inp('valid_until', 'date')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Currency</label>
                  <select className="form-input" value={form.currency_code || 'AED'} onChange={e => setForm(p => ({ ...p, currency_code: e.target.value }))}>
                    {['AED','USD','EUR','GBP'].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1 / 3' }}>
                  <label className="form-label">Notes / Special Requirements</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Delivery terms, quality standards, special conditions..." />
                </div>
                <div className="form-group">
                  <label className="form-label">Requested By</label>
                  <select className="form-input" value={form.raised_by || ''} onChange={e => setForm(p => ({ ...p, raised_by: e.target.value }))}>
                    <option value="">— Select Employee —</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.full_name}>
                        {emp.employee_code} · {emp.full_name}{emp.designation ? ` (${emp.designation})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Items table */}
              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: '12px', textTransform: 'uppercase', color: '#374151' }}>
                    Items Required <span style={{ fontWeight: 400, color: '#9ca3af', textTransform: 'none' }}>({lines.length} item{lines.length !== 1 ? 's' : ''})</span>
                  </div>
                  {lines.length > 0 && lines[0].item_description && (
                    <div style={{ fontSize: 11, color: '#64748b', background: '#f0fdf4', padding: '3px 10px', borderRadius: 20, border: '1px solid #bbf7d0' }}>
                      Loaded from template
                    </div>
                  )}
                </div>
                <div style={{ background: '#f8fafc', borderRadius: '8px', overflow: 'auto', border: '1px solid #e5e7eb' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: 760 }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, minWidth: 220 }}>Item Description *</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, width: 110 }}>Item Code</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, width: 85 }}>Qty *</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Technical Specifications</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, width: 120 }}>Est. Price (AED)</th>
                        <th style={{ width: 32 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #e5e7eb', background: i % 2 === 0 ? 'white' : '#fafafa' }}>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" style={{ padding: '4px 7px', fontSize: '12px' }}
                              value={l.item_description} onChange={e => updateLine(i, 'item_description', e.target.value)}
                              placeholder="Item description" required />
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" style={{ padding: '4px 7px', fontSize: '12px' }}
                              value={l.item_code} onChange={e => updateLine(i, 'item_code', e.target.value)}
                              placeholder="Part no / SKU" />
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" type="number" style={{ padding: '4px 7px', fontSize: '12px', textAlign: 'right' }}
                              value={l.quantity} min="0.0001" step="any"
                              onChange={e => updateLine(i, 'quantity', e.target.value)} required />
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" style={{ padding: '4px 7px', fontSize: '12px' }}
                              value={l.technical_specs} onChange={e => updateLine(i, 'technical_specs', e.target.value)}
                              placeholder="Grade, standard, dimensions..." />
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <input className="form-input" type="number" style={{ padding: '4px 7px', fontSize: '12px', textAlign: 'right' }}
                              value={l.estimated_price} min="0" step="0.01"
                              onChange={e => updateLine(i, 'estimated_price', e.target.value)}
                              placeholder="0.00" />
                          </td>
                          <td style={{ padding: '5px 8px', textAlign: 'center' }}>
                            <button type="button" onClick={() => removeLine(i)}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '2px' }}>
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div style={{ padding: '8px 10px' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={addLine}><Plus size={12} /> Add Item</button>
                  </div>
                </div>
              </div>

              {/* Suppliers */}
              <div style={{ marginBottom: '20px' }}>
                <div style={{ fontWeight: 700, fontSize: '12px', textTransform: 'uppercase', color: '#374151', marginBottom: '8px' }}>
                  Invite Suppliers <span style={{ fontWeight: 400, color: '#9ca3af', textTransform: 'none' }}>({selectedSuppliers.length} selected)</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px', maxHeight: '180px', overflow: 'auto', padding: '12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                  {suppliers.map(s => (
                    <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', padding: '7px 10px', background: selectedSuppliers.includes(s.id) ? '#eff6ff' : 'white', border: `1px solid ${selectedSuppliers.includes(s.id) ? '#93c5fd' : '#e5e7eb'}`, borderRadius: '6px', fontSize: '12px', fontWeight: 500 }}>
                      <input type="checkbox" checked={selectedSuppliers.includes(s.id)} onChange={() => toggleSupplier(s.id)} />
                      <span style={{ flex: 1 }}>{s.company_name}</span>
                      <span style={{ fontSize: '10px', color: '#9ca3af' }}>{s.supplier_code}</span>
                    </label>
                  ))}
                  {!suppliers.length && <div style={{ color: '#9ca3af', fontSize: '12px', gridColumn: '1/-1', textAlign: 'center', padding: '12px' }}>No active suppliers. Add suppliers first.</div>}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', borderTop: '1px solid #e5e7eb', paddingTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} style={{ marginRight: 5 }} />Saving...</> : editingId ? 'Update RFQ' : 'Create RFQ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── View Modal ──────────────────────────────────────────────────────── */}
      {modal === 'view' && viewRFQ && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ width: '72vw', maxWidth: '72vw', maxHeight: '92vh', overflow: 'auto' }}>
            <div className="card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="card-title">{viewRFQ.rfq_number}</span>
                <span className={`badge ${STATUS_COLORS[viewRFQ.status] || 'badge-gray'}`}>{viewRFQ.status}</span>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>

              {/* Meta */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '20px', fontSize: '13px', background: '#f8fafc', borderRadius: 8, padding: '12px 16px' }}>
                <div><span style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, textTransform: 'uppercase' }}>Date</span><div style={{ marginTop: 2 }}>{viewRFQ.rfq_date?.slice(0, 10)}</div></div>
                <div><span style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, textTransform: 'uppercase' }}>Valid Until</span><div style={{ marginTop: 2 }}>{viewRFQ.valid_until?.slice(0, 10) || '—'}</div></div>
                <div><span style={{ color: '#6b7280', fontSize: 11, fontWeight: 600, textTransform: 'uppercase' }}>Currency</span><div style={{ marginTop: 2 }}>{viewRFQ.currency_code}</div></div>
              </div>

              {/* Items */}
              <div style={{ fontWeight: 700, fontSize: '12px', textTransform: 'uppercase', color: '#374151', marginBottom: '8px' }}>
                Items ({(viewRFQ.lines || []).length})
              </div>
              <div style={{ overflow: 'auto', marginBottom: '20px', border: '1px solid #e5e7eb', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: 620 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e5e7eb' }}>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', width: 36 }}>#</th>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600, color: '#374151' }}>Description</th>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', width: 110 }}>Item Code</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: '#374151', width: 80 }}>Qty</th>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600, color: '#374151' }}>Technical Specs</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: '#374151', width: 120 }}>Est. Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewRFQ.lines || []).map((l, i) => (
                      <tr key={l.id} style={{ borderTop: i > 0 ? '1px solid #f1f5f9' : 'none' }}>
                        <td style={{ padding: '8px 10px', color: '#94a3b8', fontSize: 11 }}>{l.line_no}</td>
                        <td style={{ padding: '8px 10px', fontWeight: 500, color: '#1e293b' }}>{l.item_description}</td>
                        <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontSize: 11, color: '#6b7280' }}>{l.item_code || '—'}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{parseFloat(l.quantity).toFixed(2)}</td>
                        <td style={{ padding: '8px 10px', color: '#475569', fontSize: 11, lineHeight: 1.4 }}>{l.notes || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', fontSize: 11 }}>
                          {l.estimated_price ? `AED ${parseFloat(l.estimated_price).toLocaleString('en-AE', { minimumFractionDigits: 2 })}` : <span style={{ color: '#cbd5e1' }}>—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Invited Suppliers */}
              {(viewRFQ.suppliers || []).length > 0 && (
                <>
                  <div style={{ fontWeight: 700, fontSize: '12px', textTransform: 'uppercase', color: '#374151', marginBottom: '8px' }}>Invited Suppliers</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '8px', marginBottom: '20px' }}>
                    {viewRFQ.suppliers.map(s => (
                      <div key={s.id} style={{ display: 'flex', alignItems: 'center', padding: '8px 12px', background: '#f8fafc', borderRadius: '6px', fontSize: '13px', border: '1px solid #e5e7eb' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600 }}>{s.company_name}</div>
                          {s.email && <div style={{ fontSize: '11px', color: '#6b7280' }}>{s.email}</div>}
                        </div>
                        <span className={`badge ${s.status === 'responded' ? 'badge-green' : s.status === 'no_response' ? 'badge-red' : 'badge-gray'}`}>{s.status}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {viewRFQ.notes && (
                <div style={{ fontSize: '12px', color: '#78350f', marginBottom: '16px', padding: '10px 14px', background: '#fffbeb', borderRadius: '6px', border: '1px solid #fde68a' }}>
                  <strong>Notes:</strong> {viewRFQ.notes}
                </div>
              )}

              {/* Footer actions */}
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14, flexWrap: 'wrap' }}>
                {viewRFQ.status === 'draft' && (
                  <button className="btn btn-primary" onClick={() => handleUpdateStatus(viewRFQ.id, 'sent')}>
                    <Send size={14} style={{ marginRight: 5 }} /> Send to Suppliers
                  </button>
                )}
                {viewRFQ.status === 'sent' && (
                  <button className="btn btn-secondary" style={{ color: '#16a34a', borderColor: '#bbf7d0' }} onClick={() => handleUpdateStatus(viewRFQ.id, 'closed')}>
                    <CheckSquare size={14} style={{ marginRight: 5 }} /> Close RFQ
                  </button>
                )}
                {(viewRFQ.status === 'sent' || viewRFQ.status === 'closed') && (
                  <button onClick={handleCreatePR} disabled={creatingPR}
                    style={{ background: '#7c3aed', color: 'white', border: 'none', borderRadius: 7, padding: '8px 16px', fontSize: 13, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                    {creatingPR ? <><Loader2 size={14} /> Creating PR...</> : <><FileText size={14} /> Create Purchase Request</>}
                  </button>
                )}
                <button className="btn btn-secondary" onClick={() => setModal(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
