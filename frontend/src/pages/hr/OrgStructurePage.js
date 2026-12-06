import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getOrgNodesAPI, getOrgDepartmentsAPI, createOrgNodeAPI, updateOrgNodeAPI,
  deleteOrgNodeAPI, toggleOrgStatusAPI, uploadOrgPhotoAPI,
  importOrgExcelAPI, exportOrgExcelAPI, downloadOrgTemplateAPI,
  getHREmployeesAPI, syncOrgNodeFromHRAPI, syncAllFromHRAPI,
} from '../../api/orgChart';
import toast from 'react-hot-toast';
import {
  Plus, Edit2, Trash2, Search, Download, Upload, FileSpreadsheet,
  UserCheck, UserX, ChevronDown, X, Camera, Users, Building2,
  Network, Loader2, AlertTriangle, RefreshCw, Link2,
} from 'lucide-react';

// ── Constants ──────────────────────────────────────────────────────────────────
const DEPARTMENTS = [
  'Management','Human Resources','Finance','Information Technology',
  'Administration','Electrical','Instrumentation','Mechanical',
  'Production','Sales','Logistics','Procurement','Quality',
];

const EMPTY_FORM = {
  employee_id: '', employee_name: '', designation: '', department: '',
  email: '', contact_number: '', reporting_manager_id: '', employee_status: 'active', sort_order: 0,
  hr_employee_id: '',
};

const getDeptColor = (dept) => {
  const map = {
    'Management':'#0f172a','Human Resources':'#3b82f6','Finance':'#8b5cf6',
    'Information Technology':'#06b6d4','IT':'#06b6d4','Administration':'#10b981',
    'Electrical':'#f97316','Instrumentation':'#ec4899','Mechanical':'#6366f1',
    'Production':'#ef4444','Sales':'#f59e0b','Logistics':'#14b8a6',
    'Procurement':'#84cc16','Quality':'#a855f7',
  };
  return map[dept] || '#6b7280';
};

const photoUrl = (node) => {
  if (!node?.employee_photo) return null;
  return /^(https?:|blob:|data:)/.test(node.employee_photo) ? node.employee_photo : `http://localhost:5000${node.employee_photo}`;
};

// ── Avatar ──────────────────────────────────────────────────────────────────────
const Avatar = ({ node, size = 36 }) => {
  const src = photoUrl(node);
  const initials = (node?.employee_name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const color = getDeptColor(node?.department);
  if (src) return <img src={src} alt={node.employee_name} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />;
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.33, fontWeight: 700, flexShrink: 0 }}>
      {initials}
    </div>
  );
};

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function OrgStructurePage() {
  const [nodes,       setNodes]       = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [search,      setSearch]      = useState('');
  const [deptFilter,  setDeptFilter]  = useState('');
  const [statusFilter,setStatusFilter]= useState('');
  const [modal,       setModal]       = useState(null); // null | 'add' | 'edit' | 'delete' | 'delete_confirm'
  const [form,        setForm]        = useState(EMPTY_FORM);
  const [editId,      setEditId]      = useState(null);
  const [deleteTarget,setDeleteTarget]= useState(null);
  const [reassignTo,  setReassignTo]  = useState('');
  const [saving,      setSaving]      = useState(false);
  const [photoNode,   setPhotoNode]   = useState(null);
  const [hrEmployees, setHREmployees] = useState([]);
  const [syncingNode, setSyncingNode] = useState(null);
  const photoInputRef  = useRef(null);
  const importInputRef = useRef(null);

  // ── Load data ─────────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (search)      params.search = search;
      if (deptFilter)  params.dept   = deptFilter;
      if (statusFilter)params.status = statusFilter;
      const [nodesRes, deptsRes] = await Promise.all([
        getOrgNodesAPI(params),
        getOrgDepartmentsAPI(),
      ]);
      setNodes(nodesRes.data?.data || []);
      setDepartments(deptsRes.data?.data || []);
    } catch { toast.error('Failed to load organization data'); }
    setLoading(false);
  }, [search, deptFilter, statusFilter]);

  useEffect(() => { load(); }, [load]);

  // Load HR employees once on mount for the picker
  useEffect(() => {
    getHREmployeesAPI().then(r => setHREmployees(r.data?.data || [])).catch(() => {});
  }, []);

  // ── Handlers ──────────────────────────────────────────────────────────────────
  const openAdd  = () => { setForm(EMPTY_FORM); setEditId(null); setModal('add'); };
  const openEdit = (node) => {
    setForm({
      employee_id:          node.employee_id || '',
      employee_name:        node.employee_name || '',
      designation:          node.designation || '',
      department:           node.department || '',
      email:                node.email || '',
      contact_number:       node.contact_number || '',
      reporting_manager_id: node.reporting_manager_id || '',
      employee_status:      node.employee_status || 'active',
      sort_order:           node.sort_order || 0,
      hr_employee_id:       node.hr_employee_id || '',
    });
    setEditId(node.id);
    setModal('edit');
  };
  const closeModal = () => { setModal(null); setEditId(null); setForm(EMPTY_FORM); setDeleteTarget(null); setReassignTo(''); };

  const handleSave = async () => {
    if (!form.employee_name.trim()) return toast.error('Employee name is required');
    setSaving(true);
    try {
      const payload = {
        ...form,
        reporting_manager_id: form.reporting_manager_id || null,
        sort_order: parseInt(form.sort_order) || 0,
      };
      if (editId) {
        await updateOrgNodeAPI(editId, payload);
        toast.success('Employee updated');
      } else {
        await createOrgNodeAPI(payload);
        toast.success('Employee added to org chart');
      }
      closeModal();
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    }
    setSaving(false);
  };

  const handleDelete = async (node) => {
    setDeleteTarget(node);
    if (node.direct_reports > 0) {
      setModal('delete_confirm');
    } else {
      setModal('delete');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const params = {};
      if (deleteTarget.direct_reports > 0) params.reassign_to = reassignTo || '0';
      await deleteOrgNodeAPI(deleteTarget.id, params);
      toast.success('Employee removed from org chart');
      closeModal();
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Delete failed'); }
    setSaving(false);
  };

  const handleToggleStatus = async (node) => {
    const newStatus = node.employee_status === 'active' ? 'inactive' : 'active';
    try {
      await toggleOrgStatusAPI(node.id, { status: newStatus });
      toast.success(`${node.employee_name} marked ${newStatus}`);
      load();
    } catch { toast.error('Status update failed'); }
  };

  const handlePhotoUpload = async (file, nodeId) => {
    if (!file) return;
    try {
      await uploadOrgPhotoAPI(nodeId, file);
      toast.success('Photo updated');
      load();
    } catch { toast.error('Photo upload failed'); }
    setPhotoNode(null);
  };

  const handleImport = async (file) => {
    if (!file) return;
    try {
      const res = await importOrgExcelAPI(file);
      const { created, updated } = res.data?.data || {};
      toast.success(`Imported: ${created} created, ${updated} updated`);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Import failed'); }
  };

  const handleExport = async () => {
    try {
      const res = await exportOrgExcelAPI();
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a'); a.href = url; a.download = 'OrgChart_Export.xlsx';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch { toast.error('Export failed'); }
  };

  const handleTemplate = async () => {
    try {
      const res = await downloadOrgTemplateAPI();
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a'); a.href = url; a.download = 'OrgChart_Import_Template.xlsx';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch { toast.error('Template download failed'); }
  };

  const handleSyncNode = async (node) => {
    setSyncingNode(node.id);
    try {
      await syncOrgNodeFromHRAPI(node.id);
      toast.success(`${node.employee_name} synced from HR`);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Sync failed'); }
    setSyncingNode(null);
  };

  const handleSyncAll = async () => {
    setSaving(true);
    try {
      const res = await syncAllFromHRAPI();
      const { synced } = res.data?.data || {};
      toast.success(synced > 0 ? `${synced} employee(s) synced from HR` : 'No linked employees to sync');
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Sync all failed'); }
    setSaving(false);
  };

  // When HR employee is selected in modal, auto-fill all form fields
  const handleHREmployeeSelect = (hrId) => {
    if (!hrId) { setF('hr_employee_id', ''); return; }
    const emp = hrEmployees.find(e => String(e.id) === String(hrId));
    if (!emp) return;
    setForm(f => ({
      ...f,
      hr_employee_id:   emp.id,
      employee_id:      emp.employee_code || f.employee_id,
      employee_name:    emp.full_name     || f.employee_name,
      designation:      emp.designation   || f.designation,
      department:       emp.department    || f.department,
      email:            emp.email         || f.email,
      contact_number:   emp.mobile        || f.contact_number,
    }));
  };

  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // ── Stats ─────────────────────────────────────────────────────────────────────
  const stats = {
    total:    nodes.length,
    active:   nodes.filter(n => n.employee_status === 'active').length,
    inactive: nodes.filter(n => n.employee_status === 'inactive').length,
    depts:    new Set(nodes.map(n => n.department).filter(Boolean)).size,
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  const sharedInputStyle = {
    width: '100%', padding: '8px 10px', fontSize: 13, border: '1px solid #d1d5db',
    borderRadius: 8, outline: 'none', background: '#fff', color: '#1f2937', boxSizing: 'border-box',
  };
  const labelStyle = { fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4, display: 'block' };

  return (
    <AppLayout>
      <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <div style={{ background: 'linear-gradient(135deg,#22c55e,#15803d)', borderRadius: 10, padding: '8px', display: 'flex' }}>
                <Network size={20} color="#fff" />
              </div>
              <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', margin: 0 }}>Organization Structure</h1>
            </div>
            <p style={{ color: '#6b7280', fontSize: 13, margin: 0 }}>
              Manage employees, designations, and reporting relationships.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={handleTemplate} style={btnStyle('#f0fdf4','#15803d','#bbf7d0')}><Download size={13}/> Template</button>
            <button onClick={() => importInputRef.current?.click()} style={btnStyle('#eff6ff','#1d4ed8','#bfdbfe')}><Upload size={13}/> Import</button>
            <button onClick={handleExport} style={btnStyle('#f5f3ff','#7c3aed','#ddd6fe')}><FileSpreadsheet size={13}/> Export</button>
            <button onClick={handleSyncAll} disabled={saving} title="Re-pull latest data from HR Employee records for all linked employees" style={btnStyle('#fff7ed','#c2410c','#fed7aa')}>
              <RefreshCw size={13} style={saving ? { animation:'spin 1s linear infinite' } : {}}/> Sync from HR
            </button>
            <button onClick={openAdd} style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 16px', background:'linear-gradient(135deg,#22c55e,#15803d)', color:'#fff', border:'none', borderRadius:8, fontSize:13, fontWeight:600, cursor:'pointer' }}>
              <Plus size={15}/> Add Employee
            </button>
          </div>
          <input ref={importInputRef} type="file" accept=".xlsx,.xls" style={{ display:'none' }} onChange={e => { handleImport(e.target.files[0]); e.target.value=''; }} />
          <input ref={photoInputRef}  type="file" accept="image/*"     style={{ display:'none' }} onChange={e => { if (photoNode) handlePhotoUpload(e.target.files[0], photoNode); e.target.value=''; }} />
        </div>

        {/* KPI cards */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12, marginBottom:20 }}>
          {[
            { label:'Total Employees', value:stats.total,    bg:'#eff6ff', tc:'#1d4ed8', bc:'#dbeafe', icon:<Users size={18} color="#1d4ed8"/> },
            { label:'Active',          value:stats.active,   bg:'#f0fdf4', tc:'#15803d', bc:'#dcfce7', icon:<UserCheck size={18} color="#15803d"/> },
            { label:'Inactive',        value:stats.inactive, bg:'#fef2f2', tc:'#dc2626', bc:'#fee2e2', icon:<UserX size={18} color="#dc2626"/> },
            { label:'Departments',     value:stats.depts,    bg:'#faf5ff', tc:'#7c3aed', bc:'#f3e8ff', icon:<Building2 size={18} color="#7c3aed"/> },
          ].map(c => (
            <div key={c.label} style={{ background:c.bg, border:`1px solid ${c.bc}`, borderRadius:12, padding:'14px 16px', display:'flex', alignItems:'center', gap:12 }}>
              <div style={{ background:'#fff', borderRadius:8, padding:8, boxShadow:'0 1px 3px rgba(0,0,0,0.08)' }}>{c.icon}</div>
              <div>
                <div style={{ fontSize:22, fontWeight:700, color:c.tc, lineHeight:1 }}>{c.value}</div>
                <div style={{ fontSize:11, color:'#6b7280', marginTop:2 }}>{c.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div style={{ background:'#fff', borderRadius:12, border:'1px solid #e5e7eb', padding:'12px 16px', marginBottom:16, display:'flex', gap:10, flexWrap:'wrap', alignItems:'center' }}>
          <div style={{ position:'relative', flex:1, minWidth:200 }}>
            <Search size={14} style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', color:'#9ca3af' }}/>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, ID, designation…"
              style={{ ...sharedInputStyle, paddingLeft:32 }} />
          </div>
          <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)} style={{ ...sharedInputStyle, width:'auto', minWidth:160 }}>
            <option value="">All Departments</option>
            {departments.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...sharedInputStyle, width:'auto', minWidth:130 }}>
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          {(search||deptFilter||statusFilter) && (
            <button onClick={() => { setSearch(''); setDeptFilter(''); setStatusFilter(''); }}
              style={{ ...btnStyle('#f9fafb','#374151','#e5e7eb'), fontSize:11 }}>
              <X size={12}/> Clear
            </button>
          )}
        </div>

        {/* Table */}
        <div style={{ background:'#fff', borderRadius:12, border:'1px solid #e5e7eb', boxShadow:'0 1px 3px rgba(0,0,0,0.06)', overflow:'hidden' }}>
          {loading ? (
            <div style={{ display:'flex', alignItems:'center', justifyContent:'center', padding:60, gap:10 }}>
              <Loader2 size={22} style={{ animation:'spin 1s linear infinite', color:'#22c55e' }}/>
              <span style={{ color:'#6b7280' }}>Loading organization data…</span>
            </div>
          ) : (
            <div style={{ overflowX:'auto' }}>
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
                <thead style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                  <tr>
                    {['#','Photo','Emp ID','Name / Designation','Department','Reporting To','Reports','Status','Actions'].map(h => (
                      <th key={h} style={{ padding:'10px 12px', textAlign:'left', fontWeight:600, color:'#4b5563', whiteSpace:'nowrap', fontSize:12 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {nodes.length === 0 && (
                    <tr><td colSpan={9} style={{ textAlign:'center', padding:'48px 24px', color:'#9ca3af' }}>
                      <Network size={36} style={{ opacity:.25, marginBottom:8, display:'block', margin:'0 auto 8px' }}/>
                      No employees found. Add your first employee to build the org chart.
                    </td></tr>
                  )}
                  {nodes.map((node, i) => (
                    <tr key={node.id} style={{ borderBottom:'1px solid #f3f4f6', background: node.employee_status === 'inactive' ? '#fafafa' : '#fff' }}>
                      <td style={{ padding:'10px 12px', color:'#9ca3af', fontSize:11 }}>{i+1}</td>
                      <td style={{ padding:'10px 12px' }}>
                        <div style={{ position:'relative', display:'inline-block' }}>
                          <Avatar node={node} size={36} />
                          <button
                            onClick={() => { setPhotoNode(node.id); photoInputRef.current?.click(); }}
                            title="Upload photo"
                            style={{ position:'absolute', bottom:-2, right:-2, width:16, height:16, borderRadius:'50%', background:'#22c55e', border:'2px solid #fff', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer' }}>
                            <Camera size={8} color="#fff"/>
                          </button>
                        </div>
                      </td>
                      <td style={{ padding:'10px 12px' }}>
                        <div style={{ fontFamily:'monospace', color:'#374151', fontSize:12, fontWeight:600 }}>{node.employee_id}</div>
                        {node.hr_employee_id && (
                          <div style={{ display:'flex', alignItems:'center', gap:3, marginTop:2 }}>
                            <Link2 size={9} style={{ color:'#0891b2' }}/>
                            <span style={{ fontSize:10, color:'#0891b2', fontWeight:600 }}>HR Linked</span>
                          </div>
                        )}
                      </td>
                      <td style={{ padding:'10px 12px' }}>
                        <div style={{ fontWeight:600, color: node.employee_status==='inactive' ? '#9ca3af' : '#1f2937' }}>{node.employee_name}</div>
                        <div style={{ fontSize:11, color:'#6b7280', marginTop:1 }}>{node.designation || '—'}</div>
                      </td>
                      <td style={{ padding:'10px 12px' }}>
                        {node.department ? (
                          <span style={{ background: getDeptColor(node.department)+'22', color: getDeptColor(node.department), padding:'3px 8px', borderRadius:6, fontSize:11, fontWeight:600, whiteSpace:'nowrap' }}>
                            {node.department}
                          </span>
                        ) : '—'}
                      </td>
                      <td style={{ padding:'10px 12px' }}>
                        {node.manager_name ? (
                          <div>
                            <div style={{ color:'#374151', fontWeight:500 }}>{node.manager_name}</div>
                            <div style={{ fontSize:11, color:'#9ca3af' }}>{node.manager_designation || ''}</div>
                          </div>
                        ) : <span style={{ color:'#22c55e', fontWeight:600, fontSize:11 }}>Top Level</span>}
                      </td>
                      <td style={{ padding:'10px 12px', textAlign:'center' }}>
                        {node.direct_reports > 0
                          ? <span style={{ background:'#dbeafe', color:'#1d4ed8', padding:'2px 8px', borderRadius:9999, fontSize:11, fontWeight:600 }}>{node.direct_reports}</span>
                          : <span style={{ color:'#d1d5db' }}>—</span>}
                      </td>
                      <td style={{ padding:'10px 12px' }}>
                        <span style={{
                          padding:'3px 8px', borderRadius:6, fontSize:11, fontWeight:600,
                          background: node.employee_status==='active' ? '#f0fdf4' : '#fef2f2',
                          color:      node.employee_status==='active' ? '#15803d' : '#dc2626',
                        }}>{node.employee_status==='active' ? 'Active' : 'Inactive'}</span>
                      </td>
                      <td style={{ padding:'10px 12px' }}>
                        <div style={{ display:'flex', gap:4 }}>
                          <button onClick={() => openEdit(node)} title="Edit" style={iconBtn('#f0fdf4','#15803d')}><Edit2 size={13}/></button>
                          {node.hr_employee_id && (
                            <button onClick={() => handleSyncNode(node)} title="Sync latest data from HR Employee record"
                              style={iconBtn('#eff6ff','#0891b2')} disabled={syncingNode === node.id}>
                              <RefreshCw size={13} style={syncingNode===node.id ? { animation:'spin 1s linear infinite' } : {}}/>
                            </button>
                          )}
                          <button onClick={() => handleToggleStatus(node)} title={node.employee_status==='active'?'Deactivate':'Activate'}
                            style={iconBtn(node.employee_status==='active'?'#fef2f2':'#f0fdf4', node.employee_status==='active'?'#dc2626':'#15803d')}>
                            {node.employee_status==='active' ? <UserX size={13}/> : <UserCheck size={13}/>}
                          </button>
                          <button onClick={() => handleDelete(node)} title="Delete" style={iconBtn('#fef2f2','#dc2626')}><Trash2 size={13}/></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── Add / Edit Modal ─────────────────────────────────────────────────── */}
      {(modal === 'add' || modal === 'edit') && (
        <ModalOverlay onClose={closeModal}>
          <div style={{ background:'#fff', borderRadius:16, padding:28, width:'100%', maxWidth:600, maxHeight:'90vh', overflowY:'auto' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:20 }}>
              <h2 style={{ fontSize:17, fontWeight:700, color:'#0f172a', margin:0 }}>{editId ? 'Edit Employee' : 'Add Employee to Org Chart'}</h2>
              <button onClick={closeModal} style={{ background:'none', border:'none', cursor:'pointer', color:'#6b7280', display:'flex' }}><X size={20}/></button>
            </div>

            {/* HR Employee quick-fill */}
            <div style={{ background: form.hr_employee_id ? '#f0f9ff' : '#f8fafc', border:`1px solid ${form.hr_employee_id ? '#bae6fd' : '#e5e7eb'}`, borderRadius:10, padding:'12px 14px', marginBottom:16 }}>
              <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:8 }}>
                <Link2 size={13} color={form.hr_employee_id ? '#0891b2' : '#9ca3af'}/>
                <span style={{ fontSize:12, fontWeight:700, color: form.hr_employee_id ? '#0891b2' : '#6b7280' }}>
                  {form.hr_employee_id ? 'Linked to HR Employee — data auto-syncs' : 'Quick Fill from HR Employee (optional)'}
                </span>
                {form.hr_employee_id && (
                  <button onClick={() => setF('hr_employee_id', '')} title="Unlink from HR" style={{ marginLeft:'auto', background:'none', border:'none', cursor:'pointer', color:'#9ca3af', display:'flex' }}><X size={13}/></button>
                )}
              </div>
              <select
                value={form.hr_employee_id}
                onChange={e => handleHREmployeeSelect(e.target.value)}
                style={{ ...sharedInputStyle, background: form.hr_employee_id ? '#fff' : '#fff', borderColor: form.hr_employee_id ? '#7dd3fc' : '#d1d5db' }}
              >
                <option value="">— Select an HR employee to auto-fill fields —</option>
                {hrEmployees.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.employee_code} · {e.full_name}{e.designation ? ` — ${e.designation}` : ''}{e.department ? ` (${e.department})` : ''}
                  </option>
                ))}
              </select>
              {hrEmployees.length === 0 && (
                <div style={{ fontSize:11, color:'#9ca3af', marginTop:5 }}>No active HR employees found. Add employees in the Employees module first.</div>
              )}
            </div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
              <div>
                <label style={labelStyle}>Employee ID <span style={{ color:'#9ca3af', fontWeight:400 }}>(auto if blank)</span></label>
                <input value={form.employee_id} onChange={e => setF('employee_id', e.target.value)} placeholder="EMP-0001" style={sharedInputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Employee Name <span style={{ color:'#dc2626' }}>*</span></label>
                <input value={form.employee_name} onChange={e => setF('employee_name', e.target.value)} placeholder="Full name" style={sharedInputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Designation / Position</label>
                <input value={form.designation} onChange={e => setF('designation', e.target.value)} placeholder="e.g., General Manager" style={sharedInputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Department</label>
                <select value={form.department} onChange={e => setF('department', e.target.value)} style={sharedInputStyle}>
                  <option value="">Select department</option>
                  {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  {departments.filter(d => !DEPARTMENTS.includes(d)).map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Email Address</label>
                <input type="email" value={form.email} onChange={e => setF('email', e.target.value)} placeholder="email@company.com" style={sharedInputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Contact Number</label>
                <input value={form.contact_number} onChange={e => setF('contact_number', e.target.value)} placeholder="+971-50-0000000" style={sharedInputStyle} />
              </div>
              <div style={{ gridColumn:'1/-1' }}>
                <label style={labelStyle}>Reporting Manager</label>
                <select value={form.reporting_manager_id} onChange={e => setF('reporting_manager_id', e.target.value)} style={sharedInputStyle}>
                  <option value="">— None (Top Level) —</option>
                  {nodes.filter(n => n.id !== editId).map(n => (
                    <option key={n.id} value={n.id}>{n.employee_name} — {n.designation || n.department || 'No Title'}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Status</label>
                <select value={form.employee_status} onChange={e => setF('employee_status', e.target.value)} style={sharedInputStyle}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Sort Order</label>
                <input type="number" value={form.sort_order} onChange={e => setF('sort_order', e.target.value)} placeholder="0" style={sharedInputStyle} />
              </div>
            </div>

            <div style={{ display:'flex', justifyContent:'flex-end', gap:8, marginTop:20 }}>
              <button onClick={closeModal} style={btnStyle('#f9fafb','#374151','#e5e7eb')}>Cancel</button>
              <button onClick={handleSave} disabled={saving}
                style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 20px', background:'linear-gradient(135deg,#22c55e,#15803d)', color:'#fff', border:'none', borderRadius:8, fontSize:13, fontWeight:600, cursor:saving?'not-allowed':'pointer', opacity:saving?.6:1 }}>
                {saving ? <><Loader2 size={14} style={{ animation:'spin 1s linear infinite' }}/> Saving…</> : editId ? 'Save Changes' : 'Add Employee'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* ── Delete Confirmation Modal ─────────────────────────────────────────── */}
      {(modal === 'delete' || modal === 'delete_confirm') && deleteTarget && (
        <ModalOverlay onClose={closeModal}>
          <div style={{ background:'#fff', borderRadius:16, padding:28, width:'100%', maxWidth:460 }}>
            <div style={{ display:'flex', gap:12, marginBottom:16 }}>
              <div style={{ background:'#fef2f2', borderRadius:10, padding:10, flexShrink:0 }}><AlertTriangle size={22} color="#dc2626"/></div>
              <div>
                <div style={{ fontWeight:700, color:'#1f2937', fontSize:16 }}>Remove Employee</div>
                <div style={{ color:'#6b7280', fontSize:13, marginTop:4 }}>
                  Remove <strong>{deleteTarget.employee_name}</strong> from the org chart?
                </div>
              </div>
            </div>

            {deleteTarget.direct_reports > 0 && (
              <div style={{ background:'#fff7ed', border:'1px solid #fed7aa', borderRadius:10, padding:14, marginBottom:16 }}>
                <p style={{ margin:'0 0 8px', fontSize:13, color:'#92400e', fontWeight:600 }}>
                  This employee has {deleteTarget.direct_reports} direct report(s).
                </p>
                <p style={{ margin:'0 0 8px', fontSize:12, color:'#78350f' }}>Reassign their reports to:</p>
                <select value={reassignTo} onChange={e => setReassignTo(e.target.value)}
                  style={{ width:'100%', padding:'7px 10px', fontSize:13, border:'1px solid #fed7aa', borderRadius:7, background:'#fff' }}>
                  <option value="">Make them Top Level</option>
                  {nodes.filter(n => n.id !== deleteTarget.id).map(n => (
                    <option key={n.id} value={n.id}>{n.employee_name} — {n.designation||''}</option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display:'flex', justifyContent:'flex-end', gap:8 }}>
              <button onClick={closeModal} style={btnStyle('#f9fafb','#374151','#e5e7eb')}>Cancel</button>
              <button onClick={confirmDelete} disabled={saving}
                style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 20px', background:'#dc2626', color:'#fff', border:'none', borderRadius:8, fontSize:13, fontWeight:600, cursor:saving?'not-allowed':'pointer' }}>
                {saving ? <><Loader2 size={14} style={{ animation:'spin 1s linear infinite' }}/> Deleting…</> : 'Remove Employee'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </AppLayout>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────────
const ModalOverlay = ({ children, onClose }) => (
  <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.45)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
    <div onClick={e => e.stopPropagation()} style={{ width:'100%', maxWidth:620 }}>{children}</div>
  </div>
);

const btnStyle = (bg, color, border) => ({
  display:'flex', alignItems:'center', gap:5, padding:'7px 12px', background:bg, color,
  border:`1px solid ${border||bg}`, borderRadius:8, fontSize:12, fontWeight:600, cursor:'pointer',
});

const iconBtn = (bg, color) => ({
  display:'flex', alignItems:'center', justifyContent:'center', width:28, height:28,
  background:bg, color, border:'none', borderRadius:6, cursor:'pointer',
});
