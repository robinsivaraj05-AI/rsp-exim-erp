import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import AppLayout from '../../components/layout/AppLayout';
import {
  getFullProfileAPI, updateEmployeeAPI, updateProfileExtendedAPI,
  downloadProfileTemplateAPI, importProfileTemplateAPI,
  saveEmergencyContactAPI, deleteEmergencyContactAPI,
  saveFamilyDetailsAPI,
  saveDocumentAPI, deleteDocumentAPI, uploadDocumentFileAPI, downloadDocumentFileAPI,
  saveExperienceAPI, deleteExperienceAPI,
  saveEducationAPI, deleteEducationAPI,
  saveSkillAPI, deleteSkillAPI,
  getSalaryComponentsAPI, saveSalaryComponentAPI, deleteSalaryComponentAPI,
  recordSalaryRevisionAPI, saveCompensationAPI,
  saveEmployeeExpenseAPI, updateExpenseStatusAPI, deleteEmployeeExpenseAPI,
  getEmployeeCostSummaryAPI,
} from '../../api/hr';
import toast from 'react-hot-toast';
import { ChevronLeft, Edit2, Save, Plus, Trash2, Check, X, AlertTriangle, User, Briefcase, DollarSign, FileText, BarChart2, Loader2, ChevronDown, ChevronUp, Upload, Download, Paperclip } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Legend } from 'recharts';

// ── Helpers ────────────────────────────────────────────────────────────────────
const aed = n => `AED ${parseFloat(n||0).toLocaleString('en-AE',{minimumFractionDigits:2})}`;
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-AE') : '—';
const calcExp = (start, end) => {
  if (!start) return '';
  const s = new Date(start), e = end ? new Date(end) : new Date();
  const months = (e.getFullYear()-s.getFullYear())*12 + (e.getMonth()-s.getMonth());
  return `${Math.floor(months/12)}y ${months%12}m`;
};

const EXP_CATEGORIES = [
  { value:'recruitment',         label:'Recruitment' },
  { value:'visa_immigration',    label:'Visa & Immigration' },
  { value:'medical_insurance',   label:'Medical & Insurance' },
  { value:'travel_mobilization', label:'Travel & Mobilization' },
  { value:'initial_setup',       label:'Initial Setup' },
  { value:'other',               label:'Other' },
];

const DOC_TYPES = ['Passport Copy','Photograph','National ID','Visa Copy','Education Certificate','Professional Certificate','Driving Licence','Medical Report','Employment Contract','Other'];
const SKILL_DEFAULTS = ['Electrical Maintenance','Instrumentation','PLC','SCADA','VFD','Automation','Project Management'];

const statusBadge = s => {
  const map = {
    active:     { bg:'#dcfce7', color:'#15803d' },
    inactive:   { bg:'#f3f4f6', color:'#4b5563' },
    resigned:   { bg:'#fef9c3', color:'#854d0e' },
    terminated: { bg:'#fee2e2', color:'#dc2626' },
  };
  const st = map[s] || { bg:'#f3f4f6', color:'#4b5563' };
  return <span style={{ display:'inline-flex', alignItems:'center', padding:'2px 10px', borderRadius:20, fontSize:11, fontWeight:700, background:st.bg, color:st.color, letterSpacing:'0.03em' }}>{(s||'').toUpperCase()}</span>;
};

const expStatusBadge = s => {
  const map = {
    draft:     { bg:'#f3f4f6', color:'#4b5563' },
    submitted: { bg:'#dbeafe', color:'#1d4ed8' },
    approved:  { bg:'#dcfce7', color:'#15803d' },
    rejected:  { bg:'#fee2e2', color:'#dc2626' },
    paid:      { bg:'#d1fae5', color:'#065f46' },
  };
  const st = map[s] || { bg:'#f3f4f6', color:'#4b5563' };
  return <span style={{ display:'inline-flex', padding:'2px 8px', borderRadius:20, fontSize:10, fontWeight:700, background:st.bg, color:st.color }}>{(s||'').toUpperCase()}</span>;
};

// ── Shared UI Components ────────────────────────────────────────────────────────
const SectionCard = ({ title, action, children }) => (
  <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e5e7eb', borderLeft:'3px solid #16a34a',
                boxShadow:'0 1px 3px rgba(0,0,0,0.07)', marginBottom:16, overflow:'hidden' }}>
    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px 20px',
                  borderBottom:'1px solid #f3f4f6', background:'#fafafa' }}>
      <span style={{ fontWeight:700, color:'#111827', fontSize:13 }}>{title}</span>
      {action}
    </div>
    <div style={{ padding:20 }}>{children}</div>
  </div>
);

const Field = ({ label, value }) => (
  <div style={{ padding:'4px 0' }}>
    <div style={{ fontSize:10, fontWeight:600, color:'#9ca3af', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:3 }}>{label}</div>
    <div style={{ fontSize:13, color:'#111827', fontWeight:500, lineHeight:1.4 }}>{value || <span style={{ color:'#d1d5db' }}>—</span>}</div>
  </div>
);

const IInput = ({ label, value, onChange, type='text', className }) => (
  <div>
    {label && <label style={{ display:'block', fontSize:11, fontWeight:600, color:'#6b7280', marginBottom:4, textTransform:'uppercase', letterSpacing:'0.04em' }}>{label}</label>}
    <input type={type} value={value||''} onChange={e=>onChange(e.target.value)}
           style={{ width:'100%', border:'1px solid #e5e7eb', borderRadius:7, padding:'7px 10px', fontSize:13,
                    color:'#111827', outline:'none', boxSizing:'border-box', background:'#fff', fontFamily:'inherit' }}
           onFocus={e=>e.target.style.borderColor='#16a34a'}
           onBlur={e=>e.target.style.borderColor='#e5e7eb'}/>
  </div>
);

const ISelect = ({ label, value, onChange, options }) => (
  <div>
    {label && <label style={{ display:'block', fontSize:11, fontWeight:600, color:'#6b7280', marginBottom:4, textTransform:'uppercase', letterSpacing:'0.04em' }}>{label}</label>}
    <select value={value||''} onChange={e=>onChange(e.target.value)}
            style={{ width:'100%', border:'1px solid #e5e7eb', borderRadius:7, padding:'7px 10px', fontSize:13,
                     color:'#111827', outline:'none', background:'#fff', cursor:'pointer', fontFamily:'inherit' }}>
      <option value="">— Select —</option>
      {options.map(o => <option key={o.value||o} value={o.value||o}>{o.label||o}</option>)}
    </select>
  </div>
);

const ITextarea = ({ label, value, onChange, rows=2 }) => (
  <div>
    {label && <label style={{ display:'block', fontSize:11, fontWeight:600, color:'#6b7280', marginBottom:4, textTransform:'uppercase', letterSpacing:'0.04em' }}>{label}</label>}
    <textarea rows={rows} value={value||''} onChange={e=>onChange(e.target.value)}
              style={{ width:'100%', border:'1px solid #e5e7eb', borderRadius:7, padding:'7px 10px', fontSize:13,
                       color:'#111827', outline:'none', resize:'vertical', fontFamily:'inherit', boxSizing:'border-box' }}
              onFocus={e=>e.target.style.borderColor='#16a34a'}
              onBlur={e=>e.target.style.borderColor='#e5e7eb'}/>
  </div>
);

// btn styles helpers
const btnPrimary = { padding:'6px 14px', borderRadius:7, border:'none', cursor:'pointer', fontSize:12, fontWeight:600, background:'#16a34a', color:'#fff', display:'inline-flex', alignItems:'center', gap:5 };
const btnSecondary = { padding:'6px 14px', borderRadius:7, border:'1px solid #e5e7eb', cursor:'pointer', fontSize:12, fontWeight:500, background:'#fff', color:'#374151', display:'inline-flex', alignItems:'center', gap:5 };
const btnDanger = { padding:'6px 14px', borderRadius:7, border:'1px solid #fca5a5', cursor:'pointer', fontSize:12, fontWeight:500, background:'#fff', color:'#dc2626', display:'inline-flex', alignItems:'center', gap:5 };
const btnSmBlue = { padding:'4px 10px', borderRadius:6, border:'none', cursor:'pointer', fontSize:11, fontWeight:600, background:'#dbeafe', color:'#1d4ed8', display:'inline-flex', alignItems:'center', gap:4 };
const btnSmGreen = { padding:'4px 10px', borderRadius:6, border:'none', cursor:'pointer', fontSize:11, fontWeight:600, background:'#dcfce7', color:'#15803d', display:'inline-flex', alignItems:'center', gap:4 };
const btnSmOrange = { padding:'4px 10px', borderRadius:6, border:'none', cursor:'pointer', fontSize:11, fontWeight:600, background:'#fef3c7', color:'#92400e', display:'inline-flex', alignItems:'center', gap:4 };
const iconBtn = { background:'none', border:'none', cursor:'pointer', display:'inline-flex', alignItems:'center', padding:3, borderRadius:4 };

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function EmployeeProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('personal');
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getFullProfileAPI(id);
      setProfile(data.data);
    } catch { toast.error('Failed to load employee profile'); }
    setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleDownloadTemplate = async () => {
    try {
      const res = await downloadProfileTemplateAPI(id);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a'); a.href = url;
      a.download = `Employee_Profile_Template_${id}.xlsx`;
      document.body.appendChild(a); a.click();
      document.body.removeChild(a); URL.revokeObjectURL(url);
    } catch { toast.error('Failed to download template'); }
  };

  const handleImportTemplate = async (file) => {
    if (!file) return;
    setImporting(true);
    try {
      await importProfileTemplateAPI(id, file);
      toast.success('Profile updated from template');
      load();
    } catch { toast.error('Failed to import template'); }
    setImporting(false);
  };

  if (loading) return (
    <AppLayout>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:300, gap:12, color:'#6b7280' }}>
        <Loader2 size={24} style={{ animation:'spin 1s linear infinite' }}/>
        <span style={{ fontSize:14 }}>Loading profile…</span>
      </div>
    </AppLayout>
  );

  if (!profile) return (
    <AppLayout>
      <div style={{ textAlign:'center', padding:'60px 20px', color:'#9ca3af' }}>
        <User size={48} style={{ margin:'0 auto 12px', display:'block', opacity:0.3 }}/>
        <div style={{ fontSize:16, fontWeight:600 }}>Employee not found</div>
        <button onClick={()=>navigate('/hr/employees')} style={{ ...btnSecondary, marginTop:16 }}>Back to Employees</button>
      </div>
    </AppLayout>
  );

  const emp = profile.employee;
  const cs  = profile.cost_summary || {};

  const tabs = [
    { key:'personal',   label:'Personal Information', icon:<User size={13}/> },
    { key:'employment', label:'Experience & Resume',   icon:<Briefcase size={13}/> },
    { key:'salary',     label:'Salary Structure',      icon:<DollarSign size={13}/> },
    { key:'expenses',   label:'Recruitment & Costs',   icon:<FileText size={13}/> },
    { key:'summary',    label:'Cost Summary',          icon:<BarChart2 size={13}/> },
  ];

  return (
    <AppLayout>
      <div style={{ display:'flex', flexDirection:'column', minHeight:'100%' }}>

        {/* ── Header ── */}
        <div style={{ background:'linear-gradient(135deg,#0f172a 0%,#1e3a5f 100%)', color:'#fff', padding:'0 24px', flexShrink:0 }}>
          <div style={{ display:'flex', alignItems:'center', gap:14, padding:'16px 0 12px' }}>
            <button onClick={()=>navigate('/hr/employees')} style={{ display:'flex', alignItems:'center', gap:4, background:'rgba(255,255,255,0.1)', border:'none', color:'rgba(255,255,255,0.85)', borderRadius:7, padding:'5px 11px', cursor:'pointer', fontSize:12, fontWeight:500 }}>
              <ChevronLeft size={14}/> Back
            </button>
            <div style={{ width:46, height:46, borderRadius:'50%', background:'linear-gradient(135deg,#16a34a,#15803d)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:19, fontWeight:800, flexShrink:0, color:'#fff' }}>
              {emp.full_name?.charAt(0)?.toUpperCase()}
            </div>
            <div style={{ flex:1 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                <span style={{ fontSize:19, fontWeight:800, letterSpacing:'-0.02em' }}>{emp.full_name}</span>
                {statusBadge(emp.employment_status || 'active')}
              </div>
              <div style={{ fontSize:12, color:'rgba(255,255,255,0.55)', marginTop:2 }}>
                {emp.employee_code} · {emp.designation || 'No Designation'} · {emp.dept_name || 'No Department'}
              </div>
            </div>
            <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
              {/* Template buttons */}
              <div style={{ display:'flex', flexDirection:'column', gap:5, borderRight:'1px solid rgba(255,255,255,0.15)', paddingRight:12, marginRight:4 }}>
                <button onClick={handleDownloadTemplate}
                  style={{ display:'flex', alignItems:'center', gap:5, background:'rgba(255,255,255,0.12)', border:'1px solid rgba(255,255,255,0.25)', color:'#fff', borderRadius:7, padding:'5px 12px', cursor:'pointer', fontSize:11, fontWeight:600, whiteSpace:'nowrap' }}>
                  <Download size={12}/> Download Template
                </button>
                <label style={{ display:'flex', alignItems:'center', gap:5, background: importing ? 'rgba(255,255,255,0.08)' : 'rgba(22,163,74,0.75)', border:'1px solid rgba(22,163,74,0.9)', color:'#fff', borderRadius:7, padding:'5px 12px', cursor:'pointer', fontSize:11, fontWeight:600, whiteSpace:'nowrap' }}>
                  {importing ? <><Loader2 size={11} style={{ animation:'spin 1s linear infinite' }}/> Importing…</> : <><Upload size={12}/> Import Filled Template</>}
                  <input type="file" accept=".xlsx,.xls" style={{ display:'none' }} disabled={importing}
                    onChange={e=>{ if(e.target.files[0]) handleImportTemplate(e.target.files[0]); e.target.value=''; }}/>
                </label>
              </div>
              {/* KPI cards */}
              {[
                { label:'Monthly Gross', value: aed(cs.gross_monthly_salary) },
                { label:'Annual Cost',   value: aed(cs.annual_cost) },
                { label:'Total Initial', value: aed(cs.total_initial_cost) },
              ].map(c => (
                <div key={c.label} style={{ background:'rgba(255,255,255,0.08)', borderRadius:9, padding:'8px 16px', textAlign:'center', border:'1px solid rgba(255,255,255,0.1)' }}>
                  <div style={{ fontSize:14, fontWeight:800, color:'#fff' }}>{c.value}</div>
                  <div style={{ fontSize:10, color:'rgba(255,255,255,0.5)', marginTop:1 }}>{c.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Tab bar */}
          <div style={{ display:'flex', gap:0, marginTop:4 }}>
            {tabs.map(t => (
              <button key={t.key} onClick={()=>setTab(t.key)} style={{
                display:'flex', alignItems:'center', gap:6, padding:'9px 18px',
                border:'none', cursor:'pointer', fontSize:12, fontWeight:600,
                background:'transparent', color: tab===t.key ? '#fff' : 'rgba(255,255,255,0.45)',
                borderBottom: tab===t.key ? '2.5px solid #16a34a' : '2.5px solid transparent',
                transition:'all .15s', letterSpacing:'0.01em',
              }}>
                {t.icon}{t.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Tab Content ── */}
        <div style={{ flex:1, overflowY:'auto', background:'#f1f5f9', padding:'20px 32px' }}>
          {tab === 'personal'   && <PersonalTab   profile={profile} empId={id} onReload={load} />}
          {tab === 'employment' && <EmploymentTab profile={profile} empId={id} onReload={load} />}
          {tab === 'salary'     && <SalaryTab     profile={profile} empId={id} onReload={load} />}
          {tab === 'expenses'   && <ExpensesTab   profile={profile} empId={id} onReload={load} />}
          {tab === 'summary'    && <CostSummaryTab profile={profile} />}
        </div>
      </div>
    </AppLayout>
  );
}

// ── TAB 1: Personal Information ───────────────────────────────────────────────
function PersonalTab({ profile, empId, onReload }) {
  const emp = profile.employee;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [contactForm, setContactForm] = useState({});
  const [docModal, setDocModal] = useState(null);
  const [docForm, setDocForm] = useState({});
  const [uploadingDoc, setUploadingDoc] = useState(null);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [familyForm, setFamilyForm] = useState({});

  useEffect(() => { setForm({ ...emp }); setFamilyForm(profile.family || {}); }, [emp, profile.family]);

  const f = k => v => setForm(p => ({ ...p, [k]: v }));

  const savePersonal = async () => {
    setSaving(true);
    try {
      await updateEmployeeAPI(empId, form);
      await updateProfileExtendedAPI(empId, {
        passport_issue_date: form.passport_issue_date,
        passport_issuing_country: form.passport_issuing_country,
        personal_email: form.personal_email,
        permanent_address: form.permanent_address,
        employment_status: form.employment_status,
        reporting_manager_id: form.reporting_manager_id,
      });
      toast.success('Personal information saved');
      setEditing(false); onReload();
    } catch { toast.error('Failed to save'); }
    setSaving(false);
  };

  const saveContact = async () => {
    if (!contactForm.contact_name) return toast.error('Contact name required');
    try { await saveEmergencyContactAPI(empId, contactForm); toast.success(contactForm.id ? 'Contact updated' : 'Contact added'); setContactForm({}); onReload(); }
    catch { toast.error('Failed to save contact'); }
  };

  const deleteContact = async (cid) => {
    if (!window.confirm('Remove this emergency contact?')) return;
    try { await deleteEmergencyContactAPI(empId, cid); toast.success('Contact removed'); onReload(); }
    catch { toast.error('Failed to remove'); }
  };

  const saveDoc = async () => {
    if (!docForm.doc_type) return toast.error('Document type required');
    try { await saveDocumentAPI(empId, docForm); toast.success(docForm.id ? 'Document updated' : 'Document saved'); setDocModal(null); onReload(); }
    catch { toast.error('Failed to save document'); }
  };

  const deleteDoc = async (did) => {
    if (!window.confirm('Remove this document?')) return;
    try { await deleteDocumentAPI(empId, did); toast.success('Removed'); onReload(); }
    catch { toast.error('Failed'); }
  };

  const uploadDocFile = async (did, file) => {
    setUploadingDoc(did);
    try {
      await uploadDocumentFileAPI(empId, did, file);
      toast.success('File uploaded');
      onReload();
    } catch { toast.error('File upload failed'); }
    setUploadingDoc(null);
  };

  const downloadDocFile = async (d) => {
    try {
      const res = await downloadDocumentFileAPI(empId, d.id);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = d.file_name || `document_${d.id}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch { toast.error('Download failed'); }
  };

  const saveFamily = async () => {
    try { await saveFamilyDetailsAPI(empId, familyForm); toast.success('Family details saved'); onReload(); }
    catch { toast.error('Failed to save'); }
  };

  const alertColor = level => ({
    expired:  { bg:'#fee2e2', color:'#dc2626', border:'#fca5a5' },
    critical: { bg:'#fee2e2', color:'#dc2626', border:'#fca5a5' },
    warning:  { bg:'#fff7ed', color:'#c2410c', border:'#fed7aa' },
    notice:   { bg:'#fef9c3', color:'#854d0e', border:'#fde68a' },
    ok:       { bg:'#dcfce7', color:'#15803d', border:'#bbf7d0' },
  }[level] || { bg:'#f9fafb', color:'#4b5563', border:'#e5e7eb' });

  // ── Excel-style table styles ───────────────────────────────────────────────
  const hdrTd = { background:'#FDDCB5', textAlign:'center', fontWeight:800, padding:'8px 12px', border:'1px solid #e0a870', letterSpacing:'0.08em', color:'#7c3a10', fontSize:12, textTransform:'uppercase' };
  const lTd   = { background:'#fafafa', fontSize:12, fontWeight:600, padding:'7px 14px', border:'1px solid #e2d6c8', width:'38%', color:'#374151', verticalAlign:'middle', lineHeight:1.5 };
  const vTd   = { background:'#fff', fontSize:13, padding: editing ? '5px 10px' : '7px 14px', border:'1px solid #e2d6c8', color:'#111827', verticalAlign:'middle' };
  const val   = (v) => v || <span style={{ color:'#d1d5db' }}>—</span>;

  return (
    <div style={{ maxWidth:'100%' }}>

      {/* ── Excel-style profile table ── */}
      <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e0a870', boxShadow:'0 1px 4px rgba(0,0,0,0.08)', marginBottom:16, overflow:'hidden' }}>

        {/* Top bar: title + edit/save */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 16px', background:'#fdf6ee', borderBottom:'1px solid #e0a870' }}>
          <span style={{ fontWeight:700, color:'#7c3a10', fontSize:13, letterSpacing:'0.03em' }}>Employee Profile</span>
          {editing
            ? <div style={{ display:'flex', gap:8 }}>
                <button onClick={()=>setEditing(false)} style={btnSecondary}>Cancel</button>
                <button onClick={savePersonal} disabled={saving} style={btnPrimary}>
                  {saving ? <Loader2 size={11} style={{ animation:'spin 1s linear infinite' }}/> : <Save size={11}/>} Save Changes
                </button>
              </div>
            : <button onClick={()=>setEditing(true)} style={btnSecondary}><Edit2 size={11}/> Edit</button>
          }
        </div>

        <table style={{ width:'100%', borderCollapse:'collapse' }}>
          <tbody>

            {/* ── PERSONAL INFORMATION ── */}
            <tr><td colSpan={2} style={hdrTd}>Personal Information</td></tr>
            <tr>
              <td style={lTd}>Full Name <span style={{ color:'#dc2626' }}>*</span></td>
              <td style={vTd}>{editing ? <IInput value={form.full_name} onChange={f('full_name')}/> : val(emp.full_name)}</td>
            </tr>
            <tr>
              <td style={lTd}>Arabic Name</td>
              <td style={vTd}>{editing ? <IInput value={form.arabic_name} onChange={f('arabic_name')}/> : val(emp.arabic_name)}</td>
            </tr>
            <tr>
              <td style={lTd}>Work Email</td>
              <td style={vTd}>{editing ? <IInput value={form.email} onChange={f('email')} type="email"/> : val(emp.email)}</td>
            </tr>
            <tr>
              <td style={lTd}>Personal Email</td>
              <td style={vTd}>{editing ? <IInput value={form.personal_email} onChange={f('personal_email')} type="email"/> : val(emp.personal_email)}</td>
            </tr>
            <tr>
              <td style={lTd}>Phone Number</td>
              <td style={vTd}>{editing ? <IInput value={form.phone} onChange={f('phone')}/> : val(emp.phone)}</td>
            </tr>
            <tr>
              <td style={lTd}>Mobile Number</td>
              <td style={vTd}>{editing ? <IInput value={form.mobile} onChange={f('mobile')}/> : val(emp.mobile)}</td>
            </tr>
            <tr>
              <td style={lTd}>Date of Birth</td>
              <td style={vTd}>{editing ? <IInput value={form.date_of_birth} onChange={f('date_of_birth')} type="date"/> : val(fmtDate(emp.date_of_birth))}</td>
            </tr>
            <tr>
              <td style={lTd}>Gender</td>
              <td style={vTd}>{editing ? <ISelect value={form.gender} onChange={f('gender')} options={['male','female','other']}/> : val(emp.gender ? emp.gender.charAt(0).toUpperCase()+emp.gender.slice(1) : '')}</td>
            </tr>
            <tr>
              <td style={lTd}>Nationality (3-letter code)</td>
              <td style={vTd}>{editing ? <IInput value={form.nationality} onChange={f('nationality')} /> : val(emp.nationality)}</td>
            </tr>
            <tr>
              <td style={lTd}>Marital Status</td>
              <td style={vTd}>{editing ? <ISelect value={form.marital_status} onChange={f('marital_status')} options={['single','married','divorced','widowed']}/> : val(emp.marital_status ? emp.marital_status.charAt(0).toUpperCase()+emp.marital_status.slice(1) : '')}</td>
            </tr>
            <tr>
              <td style={lTd}>City</td>
              <td style={vTd}>{editing ? <IInput value={form.city} onChange={f('city')}/> : val(emp.city)}</td>
            </tr>
            <tr>
              <td style={lTd}>Country</td>
              <td style={vTd}>{editing ? <IInput value={form.country_code} onChange={f('country_code')}/> : val(emp.country_code)}</td>
            </tr>

            {/* ── EMPLOYMENT DETAILS ── */}
            <tr><td colSpan={2} style={hdrTd}>Employment Details</td></tr>
            <tr>
              <td style={lTd}>Employee Code</td>
              <td style={{ ...vTd, fontFamily:'monospace', fontWeight:700, color:'#1d4ed8' }}>{emp.employee_code}</td>
            </tr>
            <tr>
              <td style={lTd}>Designation / Job Title</td>
              <td style={vTd}>{editing ? <IInput value={form.designation} onChange={f('designation')}/> : val(emp.designation)}</td>
            </tr>
            <tr>
              <td style={lTd}>Department</td>
              <td style={vTd}>{val(emp.dept_name)}</td>
            </tr>
            <tr>
              <td style={lTd}>Employment Type</td>
              <td style={vTd}>{editing ? <ISelect value={form.employment_type} onChange={f('employment_type')} options={[{value:'full_time',label:'Permanent'},{value:'part_time',label:'Part Time'},{value:'contract',label:'Contract'},{value:'intern',label:'Intern/Trainee'}]}/> : val(emp.employment_type?.replace('_',' ')?.replace(/\b\w/g,c=>c.toUpperCase()))}</td>
            </tr>
            <tr>
              <td style={lTd}>Employment Status</td>
              <td style={vTd}>{editing ? <ISelect value={form.employment_status} onChange={f('employment_status')} options={['active','inactive','resigned','terminated']}/> : statusBadge(emp.employment_status || 'active')}</td>
            </tr>
            <tr>
              <td style={lTd}>Hire Date / Joining Date</td>
              <td style={vTd}>{editing ? <IInput value={form.hire_date} onChange={f('hire_date')} type="date"/> : val(fmtDate(emp.hire_date))}</td>
            </tr>
            <tr>
              <td style={lTd}>Confirmation / Probation End</td>
              <td style={vTd}>{editing ? <IInput value={form.confirmation_date} onChange={f('confirmation_date')} type="date"/> : val(fmtDate(emp.confirmation_date))}</td>
            </tr>
            <tr>
              <td style={lTd}>Reporting Manager</td>
              <td style={vTd}>{val(emp.manager_name)}</td>
            </tr>

            {/* ── TRAVEL & IDENTITY DOCUMENTS ── */}
            <tr><td colSpan={2} style={hdrTd}>Travel &amp; Identity Documents</td></tr>
            <tr>
              <td style={lTd}>Emirates ID Number</td>
              <td style={vTd}>{editing ? <IInput value={form.emirates_id} onChange={f('emirates_id')}/> : val(emp.emirates_id)}</td>
            </tr>
            <tr>
              <td style={lTd}>Emirates ID Expiry Date</td>
              <td style={vTd}>{editing ? <IInput value={form.emirates_id_expiry} onChange={f('emirates_id_expiry')} type="date"/> : val(fmtDate(emp.emirates_id_expiry))}</td>
            </tr>
            <tr>
              <td style={lTd}>Passport Number</td>
              <td style={vTd}>{editing ? <IInput value={form.passport_no} onChange={f('passport_no')}/> : val(emp.passport_no)}</td>
            </tr>
            <tr>
              <td style={lTd}>Passport Issue Date</td>
              <td style={vTd}>{editing ? <IInput value={form.passport_issue_date} onChange={f('passport_issue_date')} type="date"/> : val(fmtDate(emp.passport_issue_date))}</td>
            </tr>
            <tr>
              <td style={lTd}>Passport Expiry Date</td>
              <td style={vTd}>{editing ? <IInput value={form.passport_expiry} onChange={f('passport_expiry')} type="date"/> : val(fmtDate(emp.passport_expiry))}</td>
            </tr>
            <tr>
              <td style={lTd}>Passport Issuing Country</td>
              <td style={vTd}>{editing ? <IInput value={form.passport_issuing_country} onChange={f('passport_issuing_country')}/> : val(emp.passport_issuing_country)}</td>
            </tr>
            <tr>
              <td style={lTd}>Visa Number</td>
              <td style={vTd}>{editing ? <IInput value={form.visa_no} onChange={f('visa_no')}/> : val(emp.visa_no)}</td>
            </tr>
            <tr>
              <td style={lTd}>Visa Expiry Date</td>
              <td style={vTd}>{editing ? <IInput value={form.visa_expiry} onChange={f('visa_expiry')} type="date"/> : val(fmtDate(emp.visa_expiry))}</td>
            </tr>

            {/* ── BANK INFORMATION ── */}
            <tr><td colSpan={2} style={hdrTd}>Bank Information</td></tr>
            <tr>
              <td style={lTd}>Bank Name</td>
              <td style={vTd}>{editing ? <IInput value={form.bank_name} onChange={f('bank_name')}/> : val(emp.bank_name)}</td>
            </tr>
            <tr>
              <td style={lTd}>Account Number</td>
              <td style={vTd}>{editing ? <IInput value={form.bank_account} onChange={f('bank_account')}/> : val(emp.bank_account)}</td>
            </tr>
            <tr>
              <td style={lTd}>IBAN</td>
              <td style={vTd}>{editing ? <IInput value={form.iban} onChange={f('iban')}/> : val(emp.iban)}</td>
            </tr>

            {/* ── ADDRESS ── */}
            <tr><td colSpan={2} style={hdrTd}>Address</td></tr>
            <tr>
              <td style={lTd}>Present Address</td>
              <td style={vTd}>{editing ? <ITextarea value={form.address} onChange={f('address')} rows={2}/> : val(emp.address)}</td>
            </tr>
            <tr>
              <td style={lTd}>Permanent Address</td>
              <td style={vTd}>{editing ? <ITextarea value={form.permanent_address} onChange={f('permanent_address')} rows={2}/> : val(emp.permanent_address)}</td>
            </tr>

          </tbody>
        </table>
      </div>

      {/* Document Alerts */}
      {profile.document_alerts?.length > 0 && (
        <SectionCard title={`Document Expiry Alerts (${profile.document_alerts.length})`}>
          <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
            {profile.document_alerts.map(d => {
              const ac = alertColor(d.alert_level);
              return (
                <div key={d.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', borderRadius:8, padding:'8px 14px', background:ac.bg, border:`1px solid ${ac.border}`, color:ac.color }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <AlertTriangle size={14}/>
                    <span style={{ fontWeight:700, fontSize:13 }}>{d.doc_type}</span>
                    <span style={{ fontSize:12, opacity:0.8 }}>{d.doc_name}</span>
                  </div>
                  <span style={{ fontSize:12, fontWeight:600 }}>
                    {d.days_to_expiry < 0 ? `Expired ${Math.abs(d.days_to_expiry)}d ago` : `Expires in ${d.days_to_expiry}d — ${fmtDate(d.expiry_date)}`}
                  </span>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}

      {/* Emergency Contacts — inline form */}
      <SectionCard title="Emergency Contacts">
        {profile.emergency_contacts?.length > 0 && (
          <div style={{ overflowX:'auto', marginBottom:16 }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
              <thead>
                <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                  {['Name','Relationship','Mobile','Alt Mobile','Email','Primary',''].map(h => (
                    <th key={h} style={{ padding:'8px 12px', textAlign:'left', fontWeight:600, color:'#6b7280', fontSize:11, textTransform:'uppercase', letterSpacing:'0.04em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {profile.emergency_contacts.map((c,i) => (
                  <tr key={c.id} style={{ borderBottom:'1px solid #f3f4f6', background: contactForm.id===c.id ? '#eff6ff' : i%2===0 ? '#fff' : '#fafafa' }}>
                    <td style={{ padding:'9px 12px', fontWeight:600, color:'#111827' }}>{c.contact_name}</td>
                    <td style={{ padding:'9px 12px', color:'#4b5563' }}>{c.relationship||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>{c.mobile||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>{c.alt_mobile||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>{c.email||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>{c.is_primary ? <span style={{ color:'#15803d', fontWeight:700, fontSize:11 }}>PRIMARY</span> : '—'}</td>
                    <td style={{ padding:'9px 12px' }}>
                      <div style={{ display:'flex', gap:4 }}>
                        <button onClick={()=>setContactForm({...c})} style={{ ...iconBtn, color:'#3b82f6' }} title="Edit"><Edit2 size={13}/></button>
                        <button onClick={()=>deleteContact(c.id)} style={{ ...iconBtn, color:'#ef4444' }} title="Delete"><Trash2 size={13}/></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {/* Inline add/edit form */}
        <div style={{ background:'#f8faff', border:'1px solid #dbeafe', borderRadius:8, padding:'14px 16px' }}>
          <div style={{ fontSize:11, fontWeight:700, color:'#1d4ed8', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:12 }}>
            {contactForm.id ? 'Editing Contact' : 'Add Emergency Contact'}
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:12, marginBottom:12 }}>
            <IInput label="Contact Name *"     value={contactForm.contact_name||''} onChange={v=>setContactForm(p=>({...p,contact_name:v}))} />
            <IInput label="Relationship"       value={contactForm.relationship||''} onChange={v=>setContactForm(p=>({...p,relationship:v}))} />
            <IInput label="Mobile *"           value={contactForm.mobile||''}       onChange={v=>setContactForm(p=>({...p,mobile:v}))} />
            <IInput label="Alternative Mobile" value={contactForm.alt_mobile||''}   onChange={v=>setContactForm(p=>({...p,alt_mobile:v}))} />
            <IInput label="Email" type="email" value={contactForm.email||''}        onChange={v=>setContactForm(p=>({...p,email:v}))} />
            <div style={{ display:'flex', flexDirection:'column', justifyContent:'flex-end', paddingBottom:4 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <input type="checkbox" id="primary_chk" checked={!!contactForm.is_primary} onChange={e=>setContactForm(p=>({...p,is_primary:e.target.checked?1:0}))} style={{ accentColor:'#16a34a', width:14, height:14 }}/>
                <label htmlFor="primary_chk" style={{ fontSize:12, color:'#374151', cursor:'pointer', fontWeight:500 }}>Primary Contact</label>
              </div>
            </div>
          </div>
          <div style={{ marginBottom:12 }}>
            <ITextarea label="Address" value={contactForm.address||''} onChange={v=>setContactForm(p=>({...p,address:v}))} />
          </div>
          <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
            {contactForm.id && (
              <button onClick={()=>setContactForm({})} style={btnSecondary}><X size={11}/> Cancel Edit</button>
            )}
            <button onClick={saveContact} style={btnPrimary}><Save size={11}/> {contactForm.id ? 'Update Contact' : 'Save Contact'}</button>
          </div>
        </div>
      </SectionCard>

      {/* Documents */}
      <SectionCard title="Documents"
        action={<button onClick={()=>{setDocForm({});setDocModal('new');}} style={btnSmBlue}><Plus size={11}/> Add Document</button>}>
        {!profile.documents?.length ? (
          <div style={{ textAlign:'center', padding:'24px 0', color:'#9ca3af', fontSize:13 }}>No documents uploaded</div>
        ) : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
              <thead>
                <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                  {['Type','Document Name','Issue Date','Expiry Date','Status','Source Document',''].map(h => (
                    <th key={h} style={{ padding:'8px 12px', textAlign:'left', fontWeight:600, color:'#6b7280', fontSize:11, textTransform:'uppercase', letterSpacing:'0.04em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {profile.documents.map((d,i) => {
                  const daysLeft = d.expiry_date ? Math.ceil((new Date(d.expiry_date)-new Date())/(1000*60*60*24)) : null;
                  const statusColor = daysLeft===null ? '#9ca3af' : daysLeft<0 ? '#dc2626' : daysLeft<=30 ? '#dc2626' : daysLeft<=90 ? '#d97706' : '#15803d';
                  return (
                    <tr key={d.id} style={{ borderBottom:'1px solid #f3f4f6', background: i%2===0 ? '#fff' : '#fafafa' }}>
                      <td style={{ padding:'9px 12px', fontWeight:600, color:'#111827' }}>{d.doc_type}</td>
                      <td style={{ padding:'9px 12px', color:'#4b5563' }}>{d.doc_name||'—'}</td>
                      <td style={{ padding:'9px 12px' }}>{fmtDate(d.issue_date)}</td>
                      <td style={{ padding:'9px 12px' }}>{fmtDate(d.expiry_date)}</td>
                      <td style={{ padding:'9px 12px', fontWeight:600, color:statusColor, fontSize:11 }}>
                        {daysLeft===null ? '—' : daysLeft<0 ? 'EXPIRED' : `${daysLeft}d left`}
                      </td>
                      <td style={{ padding:'9px 12px' }}>
                        {d.file_name ? (
                          <div style={{ display:'flex', alignItems:'center', gap:4 }}>
                            <Paperclip size={11} color="#16a34a"/>
                            <span style={{ fontSize:11, color:'#374151', maxWidth:120, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={d.file_name}>{d.file_name.replace(/^doc_\d+_\d+_/, '')}</span>
                            <button onClick={()=>downloadDocFile(d)} style={{ ...iconBtn, color:'#1d4ed8' }} title="Download"><Download size={12}/></button>
                            <label title="Replace file" style={{ ...iconBtn, color:'#d97706', cursor:'pointer' }}>
                              <Upload size={12}/>
                              <input type="file" style={{ display:'none' }} onChange={e=>e.target.files[0] && uploadDocFile(d.id, e.target.files[0])}/>
                            </label>
                          </div>
                        ) : uploadingDoc === d.id ? (
                          <span style={{ fontSize:11, color:'#9ca3af' }}><Loader2 size={11}/> Uploading…</span>
                        ) : (
                          <label style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 8px', borderRadius:5, background:'#eff6ff', color:'#1d4ed8', fontSize:11, fontWeight:600, cursor:'pointer', border:'1px solid #bfdbfe' }}>
                            <Upload size={11}/> Attach File
                            <input type="file" style={{ display:'none' }} onChange={e=>e.target.files[0] && uploadDocFile(d.id, e.target.files[0])}/>
                          </label>
                        )}
                      </td>
                      <td style={{ padding:'9px 12px' }}>
                        <div style={{ display:'flex', gap:4 }}>
                          <button onClick={()=>{setDocForm({...d});setDocModal('edit');}} style={{ ...iconBtn, color:'#3b82f6' }}><Edit2 size={13}/></button>
                          <button onClick={()=>deleteDoc(d.id)} style={{ ...iconBtn, color:'#ef4444' }}><Trash2 size={13}/></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Family Details */}
      <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e5e7eb', borderLeft:'3px solid #16a34a', boxShadow:'0 1px 3px rgba(0,0,0,0.07)', marginBottom:16, overflow:'hidden' }}>
        <button onClick={()=>setFamilyOpen(o=>!o)} style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px 20px', background:'#fafafa', border:'none', cursor:'pointer', borderBottom: familyOpen ? '1px solid #f3f4f6' : 'none' }}>
          <span style={{ fontWeight:700, color:'#111827', fontSize:13 }}>Family Details</span>
          {familyOpen ? <ChevronUp size={14} color="#6b7280"/> : <ChevronDown size={14} color="#6b7280"/>}
        </button>
        {familyOpen && (
          <div style={{ padding:20 }}>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14, marginBottom:14 }}>
              <IInput label="Spouse Name"         value={familyForm.spouse_name}      onChange={v=>setFamilyForm(p=>({...p,spouse_name:v}))} />
              <IInput label="Number of Children"  value={familyForm.num_children}     onChange={v=>setFamilyForm(p=>({...p,num_children:v}))} type="number" />
              <div style={{ gridColumn:'span 2' }}><ITextarea label="Children Details"       value={familyForm.children_details} onChange={v=>setFamilyForm(p=>({...p,children_details:v}))} /></div>
              <div style={{ gridColumn:'span 2' }}><ITextarea label="Dependent Information"  value={familyForm.dependent_info}   onChange={v=>setFamilyForm(p=>({...p,dependent_info:v}))} /></div>
            </div>
            <button onClick={saveFamily} style={btnPrimary}><Save size={11}/> Save Family Details</button>
          </div>
        )}
      </div>


      {/* Document Modal */}
      {docModal && (
        <Modal title={docModal==='new'?'Add Document':'Edit Document'} onClose={()=>setDocModal(null)} onSave={saveDoc}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
            <ISelect label="Document Type *"        value={docForm.doc_type}    onChange={v=>setDocForm(p=>({...p,doc_type:v}))} options={DOC_TYPES} />
            <IInput  label="Document Name / Ref"    value={docForm.doc_name}    onChange={v=>setDocForm(p=>({...p,doc_name:v}))} />
            <IInput  label="Issue Date" type="date" value={docForm.issue_date}  onChange={v=>setDocForm(p=>({...p,issue_date:v}))} />
            <IInput  label="Expiry Date" type="date"value={docForm.expiry_date} onChange={v=>setDocForm(p=>({...p,expiry_date:v}))} />
            <div style={{ gridColumn:'span 2' }}><IInput label="Notes" value={docForm.notes} onChange={v=>setDocForm(p=>({...p,notes:v}))} /></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── TAB 2: Experience & Resume ─────────────────────────────────────────────────
function EmploymentTab({ profile, empId, onReload }) {
  const [expModal, setExpModal] = useState(null);
  const [expForm, setExpForm] = useState({});
  const [eduModal, setEduModal] = useState(null);
  const [eduForm, setEduForm] = useState({});
  const [skillForm, setSkillForm] = useState({ skill_name:'', proficiency:'intermediate' });

  const ef   = k => v => setExpForm(p=>({...p,[k]:v}));
  const eduf = k => v => setEduForm(p=>({...p,[k]:v}));

  const saveExp = async () => {
    if (!expForm.company_name) return toast.error('Company name required');
    try { await saveExperienceAPI(empId, expForm); toast.success(expForm.id?'Updated':'Added'); setExpModal(null); onReload(); }
    catch { toast.error('Failed'); }
  };
  const deleteExp = async (xid) => {
    if (!window.confirm('Remove this experience record?')) return;
    try { await deleteExperienceAPI(empId, xid); toast.success('Removed'); onReload(); }
    catch { toast.error('Failed'); }
  };
  const saveEdu = async () => {
    try { await saveEducationAPI(empId, eduForm); toast.success(eduForm.id?'Updated':'Added'); setEduModal(null); onReload(); }
    catch { toast.error('Failed'); }
  };
  const deleteEdu = async (eid) => {
    if (!window.confirm('Remove?')) return;
    try { await deleteEducationAPI(empId, eid); toast.success('Removed'); onReload(); }
    catch { toast.error('Failed'); }
  };
  const addSkill = async () => {
    if (!skillForm.skill_name) return toast.error('Skill name required');
    try { await saveSkillAPI(empId, skillForm); toast.success('Skill added'); setSkillForm({ skill_name:'', proficiency:'intermediate' }); onReload(); }
    catch { toast.error('Failed'); }
  };
  const deleteSkill = async (sid) => {
    try { await deleteSkillAPI(empId, sid); toast.success('Removed'); onReload(); }
    catch { toast.error('Failed'); }
  };

  const totalExp = profile.experience?.reduce((s,e) => {
    if (!e.start_date) return s;
    const months = (new Date(e.end_date||new Date()).getFullYear()-new Date(e.start_date).getFullYear())*12 + (new Date(e.end_date||new Date()).getMonth()-new Date(e.start_date).getMonth());
    return s + months;
  }, 0) || 0;

  const profStyle = p => ({
    beginner:     { bg:'#f3f4f6', color:'#4b5563' },
    intermediate: { bg:'#dbeafe', color:'#1d4ed8' },
    advanced:     { bg:'#dcfce7', color:'#15803d' },
    expert:       { bg:'#f3e8ff', color:'#7c3aed' },
  }[p] || { bg:'#f3f4f6', color:'#4b5563' });

  return (
    <div style={{ maxWidth:'100%' }}>

      {totalExp > 0 && (
        <div style={{ display:'flex', alignItems:'center', gap:10, background:'#dbeafe', border:'1px solid #bfdbfe', borderRadius:9, padding:'10px 16px', marginBottom:16 }}>
          <Briefcase size={16} color="#1d4ed8"/>
          <span style={{ fontSize:13, fontWeight:600, color:'#1d4ed8' }}>Total Previous Experience: {Math.floor(totalExp/12)} years {totalExp%12} months</span>
        </div>
      )}

      {/* Previous Employment */}
      <SectionCard title="Previous Employment"
        action={<button onClick={()=>{setExpForm({currency_code:'AED'});setExpModal('new');}} style={btnSmGreen}><Plus size={11}/> Add</button>}>
        {!profile.experience?.length ? (
          <div style={{ textAlign:'center', padding:'24px 0', color:'#9ca3af', fontSize:13 }}>No previous employment records</div>
        ) : profile.experience.map(e => (
          <div key={e.id} style={{ border:'1px solid #e5e7eb', borderRadius:9, padding:16, marginBottom:10, background:'#fafafa' }}>
            <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between' }}>
              <div>
                <div style={{ fontWeight:700, fontSize:14, color:'#111827' }}>{e.company_name} <span style={{ color:'#9ca3af', fontWeight:400, fontSize:12 }}>· {e.country}</span></div>
                <div style={{ fontSize:13, color:'#1d4ed8', fontWeight:600, marginTop:3 }}>{e.designation}{e.department ? ` — ${e.department}` : ''}</div>
                <div style={{ fontSize:12, color:'#6b7280', marginTop:4 }}>
                  {fmtDate(e.start_date)} → {e.end_date ? fmtDate(e.end_date) : 'Present'} ·
                  <span style={{ fontWeight:600, color:'#374151', marginLeft:4 }}>{calcExp(e.start_date, e.end_date)}</span>
                  {e.industry && <span style={{ marginLeft:8 }}>· {e.industry}</span>}
                </div>
                {e.reason_for_leaving && <div style={{ fontSize:11, color:'#9ca3af', marginTop:3 }}>Reason for leaving: {e.reason_for_leaving}</div>}
              </div>
              <div style={{ display:'flex', gap:4 }}>
                <button onClick={()=>{setExpForm({...e});setExpModal('edit');}} style={{ ...iconBtn, color:'#3b82f6' }}><Edit2 size={13}/></button>
                <button onClick={()=>deleteExp(e.id)} style={{ ...iconBtn, color:'#ef4444' }}><Trash2 size={13}/></button>
              </div>
            </div>
            {e.job_responsibilities && <div style={{ marginTop:8, fontSize:12, color:'#4b5563', background:'#f3f4f6', borderRadius:6, padding:'6px 10px' }}>{e.job_responsibilities}</div>}
          </div>
        ))}
      </SectionCard>

      {/* Education */}
      <SectionCard title="Education"
        action={<button onClick={()=>{setEduForm({});setEduModal('new');}} style={btnSmBlue}><Plus size={11}/> Add</button>}>
        {!profile.education?.length ? (
          <div style={{ textAlign:'center', padding:'24px 0', color:'#9ca3af', fontSize:13 }}>No education records</div>
        ) : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
              <thead>
                <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                  {['Qualification','Specialization','Institution','Year','Grade',''].map(h => (
                    <th key={h} style={{ padding:'8px 12px', textAlign:'left', fontWeight:600, color:'#6b7280', fontSize:11, textTransform:'uppercase', letterSpacing:'0.04em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {profile.education.map((e,i) => (
                  <tr key={e.id} style={{ borderBottom:'1px solid #f3f4f6', background: i%2===0 ? '#fff' : '#fafafa' }}>
                    <td style={{ padding:'9px 12px', fontWeight:600, color:'#111827' }}>{e.qualification||'—'}</td>
                    <td style={{ padding:'9px 12px', color:'#4b5563' }}>{e.specialization||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>{e.institution||e.university||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>{e.passing_year||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>{e.grade_percentage||'—'}</td>
                    <td style={{ padding:'9px 12px' }}>
                      <div style={{ display:'flex', gap:4 }}>
                        <button onClick={()=>{setEduForm({...e});setEduModal('edit');}} style={{ ...iconBtn, color:'#3b82f6' }}><Edit2 size={13}/></button>
                        <button onClick={()=>deleteEdu(e.id)} style={{ ...iconBtn, color:'#ef4444' }}><Trash2 size={13}/></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Skills */}
      <SectionCard title="Skills & Competencies">
        <div style={{ display:'flex', flexWrap:'wrap', gap:8, marginBottom:16 }}>
          {profile.skills?.map(s => {
            const ps = profStyle(s.proficiency);
            return (
              <div key={s.id} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'4px 12px', borderRadius:20, fontSize:12, fontWeight:600, background:ps.bg, color:ps.color }}>
                {s.skill_name}
                <span style={{ opacity:0.6, fontSize:10 }}>({s.proficiency})</span>
                <button onClick={()=>deleteSkill(s.id)} style={{ ...iconBtn, color:'inherit', opacity:0.6, padding:1 }}><X size={10}/></button>
              </div>
            );
          })}
          {!profile.skills?.length && <span style={{ fontSize:13, color:'#9ca3af' }}>No skills recorded</span>}
        </div>
        <div style={{ display:'flex', gap:10, alignItems:'flex-end' }}>
          <div style={{ flex:1 }}><IInput label="Skill Name" value={skillForm.skill_name} onChange={v=>setSkillForm(p=>({...p,skill_name:v}))} /></div>
          <div style={{ width:150 }}><ISelect label="Proficiency" value={skillForm.proficiency} onChange={v=>setSkillForm(p=>({...p,proficiency:v}))} options={['beginner','intermediate','advanced','expert']} /></div>
          <button onClick={addSkill} style={{ ...btnPrimary, height:33, marginTop:0 }}><Plus size={11}/> Add</button>
        </div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:12 }}>
          <span style={{ fontSize:11, color:'#9ca3af', marginRight:4 }}>Quick add:</span>
          {SKILL_DEFAULTS.map(sk => (
            <button key={sk} onClick={()=>setSkillForm(p=>({...p,skill_name:sk}))} style={{ fontSize:11, padding:'2px 8px', borderRadius:5, border:'1px solid #e5e7eb', background:'#f9fafb', color:'#4b5563', cursor:'pointer' }}>{sk}</button>
          ))}
        </div>
      </SectionCard>

      {expModal && (
        <Modal title={expModal==='new'?'Add Previous Experience':'Edit Experience'} onClose={()=>setExpModal(null)} onSave={saveExp} wide>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
            <div style={{ gridColumn:'span 2' }}><IInput label="Company Name *" value={expForm.company_name} onChange={ef('company_name')} /></div>
            <IInput label="Country"       value={expForm.country}      onChange={ef('country')} />
            <IInput label="Location/City" value={expForm.location}     onChange={ef('location')} />
            <IInput label="Industry"      value={expForm.industry}     onChange={ef('industry')} />
            <IInput label="Designation"   value={expForm.designation}  onChange={ef('designation')} />
            <IInput label="Department"    value={expForm.department}   onChange={ef('department')} />
            <IInput label="Start Date" type="date" value={expForm.start_date} onChange={ef('start_date')} />
            <IInput label="End Date (blank = current)" type="date" value={expForm.end_date} onChange={ef('end_date')} />
            <IInput label="Last Drawn Salary" type="number" value={expForm.last_salary} onChange={ef('last_salary')} />
            <ISelect label="Currency" value={expForm.currency_code} onChange={ef('currency_code')} options={['AED','USD','EUR','GBP','INR','SAR','OMR']}/>
            <IInput label="Supervisor Name"    value={expForm.supervisor_name}    onChange={ef('supervisor_name')} />
            <IInput label="Supervisor Contact" value={expForm.supervisor_contact} onChange={ef('supervisor_contact')} />
            <div style={{ gridColumn:'span 2' }}><IInput label="Reason for Leaving" value={expForm.reason_for_leaving} onChange={ef('reason_for_leaving')} /></div>
            <div style={{ gridColumn:'span 2' }}><ITextarea label="Job Responsibilities" value={expForm.job_responsibilities} onChange={ef('job_responsibilities')} rows={3}/></div>
          </div>
        </Modal>
      )}

      {eduModal && (
        <Modal title={eduModal==='new'?'Add Education':'Edit Education'} onClose={()=>setEduModal(null)} onSave={saveEdu}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
            <IInput label="Qualification"        value={eduForm.qualification}  onChange={eduf('qualification')} />
            <IInput label="Specialization"       value={eduForm.specialization} onChange={eduf('specialization')} />
            <IInput label="Institution / College"value={eduForm.institution}    onChange={eduf('institution')} />
            <IInput label="University"           value={eduForm.university}     onChange={eduf('university')} />
            <IInput label="Country"              value={eduForm.country}        onChange={eduf('country')} />
            <IInput label="Passing Year" type="number" value={eduForm.passing_year} onChange={eduf('passing_year')} />
            <IInput label="Grade / Percentage"   value={eduForm.grade_percentage} onChange={eduf('grade_percentage')} />
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── TAB 3: Salary Structure ───────────────────────────────────────────────────
function SalaryTab({ profile, empId, onReload }) {
  const [components, setComponents] = useState(profile.salary_components || []);
  const [savingComp, setSavingComp] = useState(null);
  const [addComp, setAddComp] = useState({ component_name:'', component_type:'allowance', monthly_amount:'' });
  const [revModal, setRevModal] = useState(false);
  const [revForm, setRevForm] = useState({ revised_basic:'', revised_gross:'', reason:'', effective_date:'' });
  const [compensation, setComp] = useState(profile.compensation || {});
  const [savingComp2, setSavingComp2] = useState(false);
  const [editCompId, setEditCompId] = useState(null);
  const [editForm, setEditForm] = useState({});

  // On mount, fetch salary components via dedicated endpoint (triggers auto-seeding from employee record if none exist)
  useEffect(() => {
    getSalaryComponentsAPI(empId)
      .then(res => { if (res.data?.data) setComponents(res.data.data); })
      .catch(() => {});
  }, [empId]);

  const cb = compensation;
  const grossMonthly = components.filter(c=>c.is_active && c.component_type!=='deduction').reduce((s,c)=>s+parseFloat(c.monthly_amount||0),0);
  const deductions   = components.filter(c=>c.is_active && c.component_type==='deduction').reduce((s,c)=>s+parseFloat(c.monthly_amount||0),0);
  const netMonthly   = grossMonthly - deductions;
  const dailyRate    = cb.working_days_per_month > 0 ? grossMonthly / (cb.working_days_per_month || 26) : 0;
  const hourlyRate   = dailyRate > 0 ? dailyRate / (cb.working_hours_per_day || 9) : 0;
  const annualBenefits = parseFloat(cb.annual_bonus||0) + parseFloat(cb.performance_incentive||0) + parseFloat(cb.air_ticket_allowance||0) + parseFloat(cb.other_annual_benefits||0);
  const annualGross  = grossMonthly * 12;
  const totalAnnual  = annualGross + annualBenefits + parseFloat(cb.gratuity_provision||0);

  const startEdit = (c) => { setEditCompId(c.id); setEditForm({ ...c }); };
  const cancelEdit = () => { setEditCompId(null); setEditForm({}); };

  const saveEdit = async () => {
    if (!editForm.component_name) return toast.error('Component name required');
    setSavingComp(editCompId);
    try {
      await saveSalaryComponentAPI(empId, {
        id: editForm.id, component_name: editForm.component_name,
        component_type: editForm.component_type, monthly_amount: parseFloat(editForm.monthly_amount)||0, is_active: editForm.is_active,
      });
      setComponents(prev => prev.map(c => c.id === editCompId ? { ...c, ...editForm, monthly_amount: parseFloat(editForm.monthly_amount)||0 } : c));
      setEditCompId(null); setEditForm({});
    } catch { toast.error('Failed to save'); }
    setSavingComp(null);
  };

  const addComponent = async () => {
    if (!addComp.component_name) return toast.error('Component name required');
    try {
      await saveSalaryComponentAPI(empId, { ...addComp, monthly_amount: parseFloat(addComp.monthly_amount)||0 });
      toast.success('Component added');
      setAddComp({ component_name:'', component_type:'allowance', monthly_amount:'' });
      const res = await getSalaryComponentsAPI(empId);
      if (res.data?.data) setComponents(res.data.data);
    } catch { toast.error('Failed to add'); }
  };

  const removeComp = async (cid) => {
    if (!window.confirm('Remove this salary component?')) return;
    try {
      await deleteSalaryComponentAPI(empId, cid);
      setComponents(prev => prev.filter(c => c.id !== cid));
      toast.success('Removed');
    } catch { toast.error('Failed'); }
  };

  const saveRevision = async () => {
    if (!revForm.revised_basic) return toast.error('Revised basic salary required');
    try { await recordSalaryRevisionAPI(empId, revForm); toast.success('Salary revision recorded'); setRevModal(false); onReload(); }
    catch { toast.error('Failed'); }
  };

  const saveCompensation = async () => {
    setSavingComp2(true);
    try { await saveCompensationAPI(empId, compensation); toast.success('Compensation saved'); onReload(); }
    catch { toast.error('Failed'); }
    setSavingComp2(false);
  };

  const COMP_TYPES = [
    { value:'basic',              label:'Basic Salary',                 badge:'Basic' },
    { value:'hra',                label:'HRA (House Rent Allowance)',   badge:'HRA' },
    { value:'transport',          label:'Transport Allowance',          badge:'Transport' },
    { value:'convenience',        label:'Convenience Allowance',        badge:'Convenience' },
    { value:'food',               label:'Food Allowance',               badge:'Food' },
    { value:'child_allowance',    label:'Child Allowance',              badge:'Child Allow.' },
    { value:'special_allowance',  label:'Special Allowance',            badge:'Special' },
    { value:'allowance',          label:'Other Allowance',              badge:'Allowance' },
    { value:'deduction',          label:'Deduction',                    badge:'Deduction' },
    { value:'benefit',            label:'Benefit / Perk',              badge:'Benefit' },
  ];

  const typeStyle = t => ({
    basic:             { bg:'#dbeafe', color:'#1d4ed8' },
    hra:               { bg:'#d1fae5', color:'#065f46' },
    transport:         { bg:'#dcfce7', color:'#15803d' },
    convenience:       { bg:'#ecfdf5', color:'#047857' },
    food:              { bg:'#d1fae5', color:'#065f46' },
    child_allowance:   { bg:'#fef9c3', color:'#854d0e' },
    special_allowance: { bg:'#cffafe', color:'#0e7490' },
    allowance:         { bg:'#dcfce7', color:'#15803d' },
    deduction:         { bg:'#fee2e2', color:'#dc2626' },
    benefit:           { bg:'#f3e8ff', color:'#7c3aed' },
  }[t] || { bg:'#f3f4f6', color:'#4b5563' });

  const typeBadge = t => COMP_TYPES.find(c=>c.value===t)?.badge || t;

  const kpiCards = [
    { label:'Monthly Gross', value: aed(grossMonthly), bg:'#dbeafe', color:'#1d4ed8' },
    { label:'Net Monthly',   value: aed(netMonthly),   bg:'#dcfce7', color:'#15803d' },
    { label:'Annual Gross',  value: aed(annualGross),  bg:'#f0fdf4', color:'#15803d' },
    { label:'Daily Rate',    value: aed(dailyRate),    bg:'#fff7ed', color:'#c2410c' },
    { label:'Hourly Rate',   value: aed(hourlyRate),   bg:'#f3e8ff', color:'#7c3aed' },
  ];

  return (
    <div style={{ maxWidth:'100%' }}>

      {/* KPI Cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:12, marginBottom:16 }}>
        {kpiCards.map(c => (
          <div key={c.label} style={{ background:c.bg, borderRadius:9, padding:'14px 16px', border:'1px solid rgba(0,0,0,0.05)' }}>
            <div style={{ fontSize:16, fontWeight:800, color:c.color }}>{c.value}</div>
            <div style={{ fontSize:11, color:c.color, opacity:0.7, marginTop:3, fontWeight:500 }}>{c.label}</div>
          </div>
        ))}
      </div>

      {/* Salary Components */}
      <SectionCard title="Monthly Salary Breakup"
        action={<button onClick={()=>setRevModal(true)} style={btnSmOrange}><Edit2 size={11}/> Record Revision</button>}>
        <table style={{ width:'100%', borderCollapse:'collapse' }}>
          <thead>
            <tr style={{ borderBottom:'2px solid #e5e7eb' }}>
              <th style={{ padding:'8px 0', textAlign:'left', fontSize:11, fontWeight:600, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.04em' }}>Component</th>
              <th style={{ padding:'8px 0', textAlign:'left', fontSize:11, fontWeight:600, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.04em', width:140, whiteSpace:'nowrap' }}>Type</th>
              <th style={{ padding:'8px 0', textAlign:'right', fontSize:11, fontWeight:600, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.04em', width:160 }}>Monthly (AED)</th>
              <th style={{ width:32 }}></th>
            </tr>
          </thead>
          <tbody>
            {components.length === 0 && (
              <tr><td colSpan={4} style={{ padding:'24px 0', textAlign:'center', color:'#9ca3af', fontSize:13 }}>No salary components — loading defaults from employee record…</td></tr>
            )}
            {components.map((c,i) => {
              const ts = typeStyle(c.component_type);
              const isEditing = editCompId === c.id;
              const inp = { border:'1px solid #3b82f6', borderRadius:6, padding:'5px 8px', outline:'none', fontSize:12 };
              return (
                <tr key={c.id} style={{ borderBottom:'1px solid #f3f4f6', background: isEditing ? '#eff6ff' : i%2===0 ? '#fff' : '#fafafa', opacity: c.is_active ? 1 : 0.5 }}>
                  {isEditing ? (
                    <>
                      <td style={{ padding:'8px 0' }}>
                        <input value={editForm.component_name} onChange={e=>setEditForm(p=>({...p,component_name:e.target.value}))}
                               style={{ ...inp, width:'96%', fontWeight:600 }} placeholder="Component name" />
                      </td>
                      <td style={{ padding:'8px 0', textAlign:'center' }}>
                        <select value={editForm.component_type} onChange={e=>setEditForm(p=>({...p,component_type:e.target.value}))}
                                style={{ ...inp, fontSize:11 }}>
                          {COMP_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}
                        </select>
                      </td>
                      <td style={{ padding:'8px 0', textAlign:'right' }}>
                        <input type="number" value={editForm.monthly_amount} onChange={e=>setEditForm(p=>({...p,monthly_amount:e.target.value}))}
                               style={{ ...inp, width:120, textAlign:'right', fontFamily:'monospace', fontWeight:700, fontSize:13 }} />
                      </td>
                      <td style={{ padding:'8px 0', paddingLeft:8 }}>
                        <div style={{ display:'flex', gap:4 }}>
                          <button onClick={saveEdit} style={{ ...iconBtn, color:'#15803d' }} title="Save">
                            {savingComp===editCompId ? <Loader2 size={13}/> : <Check size={13}/>}
                          </button>
                          <button onClick={cancelEdit} style={{ ...iconBtn, color:'#6b7280' }} title="Cancel"><X size={13}/></button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td style={{ padding:'10px 0', fontWeight:600, color:'#111827', fontSize:13 }}>{c.component_name}</td>
                      <td style={{ padding:'10px 0', textAlign:'left', whiteSpace:'nowrap' }}>
                        <span style={{ fontSize:10, padding:'2px 8px', borderRadius:20, background:ts.bg, color:ts.color, fontWeight:600, whiteSpace:'nowrap', display:'inline-block' }}>{typeBadge(c.component_type)}</span>
                      </td>
                      <td style={{ padding:'10px 0', textAlign:'right', fontWeight:700, color: c.component_type==='deduction' ? '#dc2626' : '#111827', fontFamily:'monospace', fontSize:13 }}>
                        {c.component_type==='deduction' ? '- ' : ''}{parseFloat(c.monthly_amount||0).toLocaleString('en-AE',{minimumFractionDigits:2})}
                      </td>
                      <td style={{ padding:'10px 0', paddingLeft:8 }}>
                        <div style={{ display:'flex', gap:4 }}>
                          <button onClick={()=>startEdit(c)} style={{ ...iconBtn, color:'#3b82f6' }} title="Edit"><Edit2 size={12}/></button>
                          <button onClick={()=>removeComp(c.id)} style={{ ...iconBtn, color:'#ef4444' }} title="Delete"><Trash2 size={12}/></button>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
            {deductions > 0 && (
              <tr style={{ borderTop:'1px solid #e5e7eb', background:'#fff5f5' }}>
                <td colSpan={2} style={{ padding:'9px 0', fontWeight:600, color:'#dc2626', fontSize:12 }}>Total Deductions</td>
                <td style={{ padding:'9px 0', textAlign:'right', fontWeight:700, color:'#dc2626', fontFamily:'monospace' }}>- {parseFloat(deductions).toLocaleString('en-AE',{minimumFractionDigits:2})}</td>
                <td></td>
              </tr>
            )}
            <tr style={{ background:'#f0fdf4', borderTop:'2px solid #16a34a' }}>
              <td colSpan={2} style={{ padding:'12px 0', fontWeight:800, color:'#15803d', fontSize:13 }}>Gross Monthly Salary</td>
              <td style={{ padding:'12px 0', textAlign:'right', fontWeight:800, color:'#15803d', fontSize:15, fontFamily:'monospace' }}>{aed(grossMonthly)}</td>
              <td></td>
            </tr>
            {deductions > 0 && (
              <tr style={{ background:'#dbeafe', borderTop:'1px solid #bfdbfe' }}>
                <td colSpan={2} style={{ padding:'10px 0', fontWeight:800, color:'#1d4ed8', fontSize:13 }}>Net Monthly Salary</td>
                <td style={{ padding:'10px 0', textAlign:'right', fontWeight:800, color:'#1d4ed8', fontSize:15, fontFamily:'monospace' }}>{aed(netMonthly)}</td>
                <td></td>
              </tr>
            )}
          </tbody>
        </table>

        <div style={{ marginTop:16, paddingTop:14, borderTop:'1px dashed #e5e7eb', background:'#f8faff', borderRadius:8, padding:'14px 16px', border:'1px solid #dbeafe' }}>
          <div style={{ fontSize:11, fontWeight:700, color:'#1d4ed8', textTransform:'uppercase', marginBottom:10, letterSpacing:'0.06em' }}>Add New Component</div>
          <div style={{ display:'flex', gap:10, alignItems:'flex-end' }}>
            <div style={{ flex:1 }}><IInput label="Component Name *" value={addComp.component_name} onChange={v=>setAddComp(p=>({...p,component_name:v}))} /></div>
            <div style={{ width:150 }}>
              <ISelect label="Type" value={addComp.component_type} onChange={v=>setAddComp(p=>({...p,component_type:v}))} options={COMP_TYPES} />
            </div>
            <div style={{ width:150 }}><IInput label="Monthly Amount (AED)" type="number" value={addComp.monthly_amount} onChange={v=>setAddComp(p=>({...p,monthly_amount:v}))} /></div>
            <button onClick={addComponent} style={{ ...btnPrimary, height:35 }}><Plus size={11}/> Add Component</button>
          </div>
        </div>
      </SectionCard>

      {/* Annual Compensation */}
      <SectionCard title="Annual Compensation & Benefits"
        action={<button onClick={saveCompensation} disabled={savingComp2} style={btnPrimary}>
          {savingComp2 ? <Loader2 size={11} style={{ animation:'spin 1s linear infinite' }}/> : <Save size={11}/>} Save
        </button>}>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:14, marginBottom:16, maxWidth:'90%' }}>
          <IInput label="Annual Bonus (AED)"         type="number" value={compensation.annual_bonus}            onChange={v=>setComp(p=>({...p,annual_bonus:v}))} />
          <IInput label="Performance Incentive"      type="number" value={compensation.performance_incentive}   onChange={v=>setComp(p=>({...p,performance_incentive:v}))} />
          <IInput label="Air Ticket Allowance"       type="number" value={compensation.air_ticket_allowance}    onChange={v=>setComp(p=>({...p,air_ticket_allowance:v}))} />
          <IInput label="Other Annual Benefits"      type="number" value={compensation.other_annual_benefits}   onChange={v=>setComp(p=>({...p,other_annual_benefits:v}))} />
          <IInput label="Employer PF Contrib/Month"  type="number" value={compensation.employer_pf_contribution} onChange={v=>setComp(p=>({...p,employer_pf_contribution:v}))} />
          <IInput label="Gratuity Provision/Year"    type="number" value={compensation.gratuity_provision}      onChange={v=>setComp(p=>({...p,gratuity_provision:v}))} />
          <IInput label="Working Days/Month"         type="number" value={compensation.working_days_per_month||26} onChange={v=>setComp(p=>({...p,working_days_per_month:v}))} />
          <IInput label="Working Hours/Day"          type="number" value={compensation.working_hours_per_day||9}   onChange={v=>setComp(p=>({...p,working_hours_per_day:v}))} />
        </div>
        <div style={{ background:'#f0fdf4', border:'1px solid #bbf7d0', borderRadius:9, padding:'14px 18px', display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:14 }}>
          {[
            { label:'Annual Gross Salary',   value: aed(annualGross) },
            { label:'Annual Benefits Total', value: aed(annualBenefits) },
            { label:'Gratuity Provision',    value: aed(cb.gratuity_provision||0) },
            { label:'Total Annual CTC',      value: aed(totalAnnual) },
          ].map(c=>(
            <div key={c.label}>
              <div style={{ fontSize:11, color:'#4b5563', marginBottom:3 }}>{c.label}</div>
              <div style={{ fontWeight:800, color:'#15803d', fontSize:14 }}>{c.value}</div>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Salary History */}
      {profile.salary_history?.length > 0 && (
        <SectionCard title="Salary Revision History">
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
              <thead>
                <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                  {['Revision Date','Previous Basic','Revised Basic','Prev Gross','Revised Gross','Effective Date','Reason','Approved By'].map(h=>(
                    <th key={h} style={{ padding:'8px 10px', textAlign:'left', fontWeight:600, color:'#6b7280', fontSize:11, textTransform:'uppercase', whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {profile.salary_history.map((h,i)=>(
                  <tr key={h.id} style={{ borderBottom:'1px solid #f3f4f6', background: i%2===0 ? '#fff' : '#fafafa' }}>
                    <td style={{ padding:'9px 10px' }}>{fmtDate(h.revision_date)}</td>
                    <td style={{ padding:'9px 10px', color:'#dc2626', fontFamily:'monospace' }}>{aed(h.previous_basic)}</td>
                    <td style={{ padding:'9px 10px', color:'#15803d', fontWeight:700, fontFamily:'monospace' }}>{aed(h.revised_basic)}</td>
                    <td style={{ padding:'9px 10px', color:'#dc2626', fontFamily:'monospace' }}>{aed(h.previous_gross)}</td>
                    <td style={{ padding:'9px 10px', color:'#15803d', fontWeight:700, fontFamily:'monospace' }}>{aed(h.revised_gross)}</td>
                    <td style={{ padding:'9px 10px' }}>{fmtDate(h.effective_date)}</td>
                    <td style={{ padding:'9px 10px', color:'#6b7280', maxWidth:160, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{h.reason||'—'}</td>
                    <td style={{ padding:'9px 10px' }}>{h.approved_by_name||'—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {revModal && (
        <Modal title="Record Salary Revision" onClose={()=>setRevModal(false)} onSave={saveRevision}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
            <IInput label="Revised Basic Salary *" type="number" value={revForm.revised_basic}  onChange={v=>setRevForm(p=>({...p,revised_basic:v}))} />
            <IInput label="Revised Gross Salary"   type="number" value={revForm.revised_gross}  onChange={v=>setRevForm(p=>({...p,revised_gross:v}))} />
            <IInput label="Effective Date" type="date"           value={revForm.effective_date} onChange={v=>setRevForm(p=>({...p,effective_date:v}))} />
            <div/>
            <div style={{ gridColumn:'span 2' }}><ITextarea label="Reason for Revision" value={revForm.reason} onChange={v=>setRevForm(p=>({...p,reason:v}))} /></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── TAB 4: Expenses ───────────────────────────────────────────────────────────
function ExpensesTab({ profile, empId, onReload }) {
  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({ expense_category:'recruitment', currency_code:'AED', exchange_rate:1 });
  const [categoryFilter, setCategoryFilter] = useState('all');
  const ef = k => v => setExpForm(p=>({...p,[k]:v}));

  const expenses = profile.expenses || [];
  const filtered = categoryFilter === 'all' ? expenses : expenses.filter(e=>e.expense_category===categoryFilter);

  const totals = EXP_CATEGORIES.reduce((acc, cat) => {
    const paid = expenses.filter(e=>e.expense_category===cat.value && e.status==='paid').reduce((s,e)=>s+parseFloat(e.amount_base||e.amount),0);
    const all  = expenses.filter(e=>e.expense_category===cat.value).reduce((s,e)=>s+parseFloat(e.amount_base||e.amount),0);
    acc[cat.value] = { paid, all };
    return acc;
  }, {});
  const grandPaid = Object.values(totals).reduce((s,v)=>s+v.paid,0);
  const grandAll  = Object.values(totals).reduce((s,v)=>s+v.all,0);

  const saveExpense = async () => {
    if (!expForm.expense_category||!expForm.expense_description||!expForm.expense_date||!expForm.amount)
      return toast.error('Category, description, date and amount are required');
    try { await saveEmployeeExpenseAPI(empId, expForm); toast.success(expForm.id?'Expense updated':'Expense added'); setExpModal(false); onReload(); }
    catch { toast.error('Failed to save expense'); }
  };

  const changeStatus = async (eid, status) => {
    try { await updateExpenseStatusAPI(empId, eid, { status }); toast.success(`Expense ${status}`); onReload(); }
    catch { toast.error('Failed'); }
  };

  const deleteExp = async (eid) => {
    if (!window.confirm('Delete this expense?')) return;
    try { await deleteEmployeeExpenseAPI(empId, eid); toast.success('Deleted'); onReload(); }
    catch (err) { toast.error(err?.response?.data?.message || 'Cannot delete'); }
  };

  return (
    <div style={{ maxWidth:'100%' }}>

      {/* Category Summary Cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(6,1fr)', gap:10, marginBottom:16 }}>
        {EXP_CATEGORIES.map(cat => (
          <div key={cat.value} onClick={()=>setCategoryFilter(categoryFilter===cat.value?'all':cat.value)}
               style={{ background: categoryFilter===cat.value ? '#0f172a' : '#fff', borderRadius:9, border: categoryFilter===cat.value ? '1px solid #0f172a' : '1px solid #e5e7eb', padding:'12px 10px', textAlign:'center', cursor:'pointer', transition:'all .15s' }}>
            <div style={{ fontSize:13, fontWeight:800, color: categoryFilter===cat.value ? '#fff' : '#111827' }}>{aed(totals[cat.value]?.paid)}</div>
            <div style={{ fontSize:10, color: categoryFilter===cat.value ? 'rgba(255,255,255,0.65)' : '#6b7280', marginTop:3, lineHeight:1.3 }}>{cat.label}</div>
            {totals[cat.value]?.all > totals[cat.value]?.paid && (
              <div style={{ fontSize:10, color: categoryFilter===cat.value ? '#fde68a' : '#d97706', marginTop:3 }}>Budget: {aed(totals[cat.value]?.all)}</div>
            )}
          </div>
        ))}
      </div>

      {/* Total bar + Add button */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', background:'#dbeafe', border:'1px solid #bfdbfe', borderRadius:9, padding:'10px 16px', marginBottom:14 }}>
        <div style={{ fontSize:13, fontWeight:600, color:'#1e40af' }}>
          Total Paid: <span style={{ color:'#15803d', fontWeight:800 }}>{aed(grandPaid)}</span>
          <span style={{ marginLeft:20, color:'#1d4ed8' }}>Total Budget: <span style={{ fontWeight:700 }}>{aed(grandAll)}</span></span>
        </div>
        <button onClick={()=>{setExpForm({expense_category:'recruitment',currency_code:'AED',exchange_rate:1});setExpModal(true);}} style={btnPrimary}><Plus size={11}/> Add Expense</button>
      </div>

      {/* Filter tabs */}
      <div style={{ display:'flex', gap:6, marginBottom:12, flexWrap:'wrap' }}>
        {[{value:'all',label:'All Expenses'},...EXP_CATEGORIES].map(c => (
          <button key={c.value} onClick={()=>setCategoryFilter(c.value)}
                  style={{ fontSize:11, padding:'4px 12px', borderRadius:20, border:'1px solid #e5e7eb', cursor:'pointer', fontWeight:500,
                           background: categoryFilter===c.value ? '#0f172a' : '#fff', color: categoryFilter===c.value ? '#fff' : '#374151' }}>
            {c.label}
          </button>
        ))}
      </div>

      {/* Expense Table */}
      <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e5e7eb', boxShadow:'0 1px 3px rgba(0,0,0,0.07)', overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
            <thead>
              <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                {['Ref','Category','Description','Date','Amount','Currency','Payment Type','Expiry / Renewal','Supplier','Invoice','Status',''].map(h=>(
                  <th key={h} style={{ padding:'9px 12px', textAlign:'left', fontWeight:600, color:'#6b7280', fontSize:11, textTransform:'uppercase', letterSpacing:'0.03em', whiteSpace:'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length===0 && (
                <tr><td colSpan={12} style={{ textAlign:'center', padding:'32px', color:'#9ca3af', fontSize:13 }}>No expense records found</td></tr>
              )}
              {filtered.map((e,i) => (
                <tr key={e.id} style={{ borderBottom:'1px solid #f3f4f6', background: i%2===0 ? '#fff' : '#fafafa' }}>
                  <td style={{ padding:'9px 12px', fontFamily:'monospace', color:'#6b7280', fontSize:11 }}>{e.transaction_ref}</td>
                  <td style={{ padding:'9px 12px' }}><span style={{ background:'#f3f4f6', color:'#374151', fontSize:10, padding:'2px 8px', borderRadius:20, fontWeight:600 }}>{EXP_CATEGORIES.find(c=>c.value===e.expense_category)?.label}</span></td>
                  <td style={{ padding:'9px 12px', color:'#111827', maxWidth:160, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={e.expense_description}>{e.expense_description}</td>
                  <td style={{ padding:'9px 12px', whiteSpace:'nowrap' }}>{fmtDate(e.expense_date)}</td>
                  <td style={{ padding:'9px 12px', fontWeight:700, textAlign:'right', fontFamily:'monospace' }}>{parseFloat(e.amount_base||e.amount).toLocaleString('en-AE',{minimumFractionDigits:2})}</td>
                  <td style={{ padding:'9px 12px', color:'#6b7280' }}>{e.currency_code}{e.exchange_rate!=1?` @${e.exchange_rate}`:''}</td>
                  <td style={{ padding:'9px 12px' }}>
                    {e.payment_nature==='recurring' ? (
                      <span style={{ background:'#dbeafe', color:'#1d4ed8', fontSize:10, padding:'2px 8px', borderRadius:20, fontWeight:700 }}>
                        {{'monthly':'Monthly','quarterly':'Quarterly','annual':'Annual','biennial':'Every 2 Yrs'}[e.recurrence_period]||'Recurring'}
                      </span>
                    ) : (
                      <span style={{ background:'#f3f4f6', color:'#6b7280', fontSize:10, padding:'2px 8px', borderRadius:20, fontWeight:600 }}>One-Time</span>
                    )}
                  </td>
                  <td style={{ padding:'9px 12px', whiteSpace:'nowrap' }}>
                    {(() => {
                      if (!e.expiry_date) return <span style={{ color:'#9ca3af' }}>—</span>;
                      const days = Math.ceil((new Date(e.expiry_date)-new Date())/(1000*60*60*24));
                      const color = days<0?'#dc2626':days<=30?'#dc2626':days<=90?'#d97706':'#15803d';
                      const bg    = days<0?'#fee2e2':days<=30?'#fee2e2':days<=90?'#fff7ed':'#dcfce7';
                      return (
                        <span style={{ background:bg, color, fontSize:10, padding:'2px 8px', borderRadius:20, fontWeight:700 }}>
                          {days<0 ? 'RENEW NOW' : days<=90 ? `${days}d left` : fmtDate(e.expiry_date)}
                        </span>
                      );
                    })()}
                  </td>
                  <td style={{ padding:'9px 12px', color:'#4b5563', maxWidth:120, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.supplier_name||'—'}</td>
                  <td style={{ padding:'9px 12px', color:'#6b7280' }}>{e.invoice_number||'—'}</td>
                  <td style={{ padding:'9px 12px' }}>{expStatusBadge(e.status)}</td>
                  <td style={{ padding:'9px 12px' }}>
                    <div style={{ display:'flex', gap:4, alignItems:'center' }}>
                      {e.status==='draft'     && <button onClick={()=>changeStatus(e.id,'submitted')} style={{ ...btnSmBlue, fontSize:10 }}>Submit</button>}
                      {e.status==='submitted' && <button onClick={()=>changeStatus(e.id,'approved')} style={{ ...btnSmGreen, fontSize:10 }}>Approve</button>}
                      {e.status==='approved'  && <button onClick={()=>changeStatus(e.id,'paid')} style={{ ...btnSmGreen, fontSize:10 }}>Mark Paid</button>}
                      {['draft','submitted'].includes(e.status) && <button onClick={()=>{setExpForm({...e});setExpModal(true);}} style={{ ...iconBtn, color:'#3b82f6' }}><Edit2 size={12}/></button>}
                      {['draft','rejected'].includes(e.status)  && <button onClick={()=>deleteExp(e.id)} style={{ ...iconBtn, color:'#ef4444' }}><Trash2 size={12}/></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {expModal && (
        <Modal title={expForm.id?'Edit Expense':'Add Expense Record'} onClose={()=>setExpModal(false)} onSave={saveExpense} wide>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
            <div style={{ gridColumn:'span 2' }}><ISelect label="Category *" value={expForm.expense_category} onChange={ef('expense_category')} options={EXP_CATEGORIES} /></div>
            <div style={{ gridColumn:'span 2' }}><IInput  label="Description *" value={expForm.expense_description} onChange={ef('expense_description')} /></div>
            <IInput label="Expense Date *" type="date" value={expForm.expense_date}  onChange={ef('expense_date')}/>
            <IInput label="Amount *" type="number"       value={expForm.amount}       onChange={ef('amount')}/>
            <ISelect label="Currency" value={expForm.currency_code} onChange={ef('currency_code')} options={['AED','USD','EUR','GBP','INR','SAR','OMR']}/>
            <IInput  label="Exchange Rate (to AED)" type="number" value={expForm.exchange_rate} onChange={ef('exchange_rate')}/>

            {/* Payment Type & Renewal */}
            <div style={{ gridColumn:'span 2', borderTop:'1px dashed #e5e7eb', paddingTop:12, marginTop:4 }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#374151', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:10 }}>Payment Nature & Renewal</div>
            </div>
            <ISelect label="Payment Type *" value={expForm.payment_nature||'one_time'} onChange={ef('payment_nature')}
              options={[{value:'one_time',label:'One-Time (single payment)'},{value:'recurring',label:'Recurring (repeats)'}]} />
            {(expForm.payment_nature||'one_time')==='recurring' ? (
              <ISelect label="Repeats Every" value={expForm.recurrence_period||'annual'} onChange={ef('recurrence_period')}
                options={[{value:'monthly',label:'Monthly'},{value:'quarterly',label:'Quarterly (every 3 months)'},{value:'annual',label:'Annual (every year)'},{value:'biennial',label:'Every 2 Years'}]} />
            ) : (
              <div />
            )}
            <IInput  label="Expiry / Renewal Date" type="date" value={expForm.expiry_date||''} onChange={ef('expiry_date')}/>
            <div style={{ display:'flex', alignItems:'center', fontSize:11, color:'#6b7280', lineHeight:1.5, paddingTop:16 }}>
              Set the date when this expense expires or needs to be renewed. You'll see a warning badge when it's approaching.
            </div>

            <div style={{ gridColumn:'span 2', borderTop:'1px dashed #e5e7eb', paddingTop:12, marginTop:4 }}>
              <div style={{ fontSize:11, fontWeight:700, color:'#374151', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:10 }}>Supplier & Payment Details</div>
            </div>
            <IInput  label="Supplier / Provider"    value={expForm.supplier_name}       onChange={ef('supplier_name')}/>
            <IInput  label="Invoice Number"         value={expForm.invoice_number}      onChange={ef('invoice_number')}/>
            <IInput  label="Payment Reference"      value={expForm.payment_reference}   onChange={ef('payment_reference')}/>
            <IInput  label="Paid By"                value={expForm.paid_by}             onChange={ef('paid_by')}/>
            <div style={{ gridColumn:'span 2' }}><ITextarea label="Remarks" value={expForm.remarks} onChange={ef('remarks')} /></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── TAB 5: Cost Summary ───────────────────────────────────────────────────────
function CostSummaryTab({ profile }) {
  const cs  = profile.cost_summary || {};
  const emp = profile.employee;

  // All expenses by category (any status)
  const CAT_LABELS = {
    recruitment:'Recruitment', visa_immigration:'Visa & Immigration',
    medical_insurance:'Medical & Insurance', travel_mobilization:'Travel & Mobilization',
    initial_setup:'Initial Setup', other:'Other',
  };

  const expRows = Object.entries(cs.by_category || {})
    .filter(([,v]) => v > 0)
    .map(([k,v]) => ({
      label: CAT_LABELS[k] || k,
      total: v,
      paid:  cs.by_category_paid?.[k] || 0,
    }));

  const pieColors = ['#3b82f6','#8b5cf6','#ec4899','#f97316','#14b8a6','#6b7280'];
  const components = profile.salary_components || [];
  const salPieData = components.filter(c=>c.is_active && c.component_type!=='deduction').map(c=>({ name:c.component_name, value:parseFloat(c.monthly_amount) }));

  const pendingCount = cs.pending_expense_count || 0;

  const kpiCards = [
    { label:'Total Committed',  value: aed(cs.total_initial_cost),    bg:'#dbeafe', color:'#1d4ed8', sub:'All expense records' },
    { label:'Total Paid',       value: aed(cs.total_paid_cost),       bg:'#dcfce7', color:'#15803d', sub:'Paid & settled' },
    { label:'Monthly Cost',     value: aed(cs.monthly_employer_cost), bg:'#f3e8ff', color:'#7c3aed', sub:'Salary + benefits' },
    { label:'Annual CTC',       value: aed(cs.annual_cost),           bg:'#fff7ed', color:'#c2410c', sub:'Full year cost' },
    { label:'First-Year Total', value: aed(cs.first_year_total),      bg:'#ccfbf1', color:'#0f766e', sub:'Annual + initial' },
  ];

  return (
    <div style={{ maxWidth:'100%' }}>

      {/* Header Banner */}
      <div style={{ background:'linear-gradient(135deg,#0f172a,#1e3a5f)', borderRadius:10, padding:'16px 20px', marginBottom:16, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div style={{ fontSize:10, color:'rgba(255,255,255,0.4)', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:6 }}>Employee Cost Summary</div>
          <div style={{ fontSize:19, fontWeight:800, color:'#fff' }}>{emp.full_name}</div>
          <div style={{ fontSize:12, color:'rgba(255,255,255,0.5)', marginTop:3 }}>{emp.employee_code} · {emp.dept_name || '—'} · {emp.designation || '—'}</div>
        </div>
        {pendingCount > 0 && (
          <div style={{ background:'rgba(251,191,36,0.15)', border:'1px solid rgba(251,191,36,0.3)', borderRadius:8, padding:'8px 14px', textAlign:'center' }}>
            <div style={{ fontSize:18, fontWeight:800, color:'#fbbf24' }}>{pendingCount}</div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.5)' }}>Pending approval</div>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:12, marginBottom:20 }}>
        {kpiCards.map(c => (
          <div key={c.label} style={{ background:c.bg, borderRadius:9, padding:'14px 16px', border:'1px solid rgba(0,0,0,0.05)' }}>
            <div style={{ fontSize:15, fontWeight:800, color:c.color }}>{c.value}</div>
            <div style={{ fontSize:11, fontWeight:600, color:c.color, marginTop:3 }}>{c.label}</div>
            <div style={{ fontSize:10, color:c.color, opacity:0.6, marginTop:1 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* Recruitment Cost Breakdown */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16, marginBottom:16 }}>
        <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e5e7eb', overflow:'hidden', boxShadow:'0 1px 3px rgba(0,0,0,0.07)' }}>
          <div style={{ padding:'12px 20px', borderBottom:'1px solid #f3f4f6', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
            <span style={{ fontWeight:700, color:'#111827', fontSize:13 }}>Recruitment Cost Breakdown</span>
            <span style={{ fontSize:10, color:'#6b7280', background:'#f3f4f6', padding:'2px 8px', borderRadius:20 }}>All statuses included</span>
          </div>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead>
              <tr style={{ background:'#f9fafb', borderBottom:'1px solid #e5e7eb' }}>
                <th style={{ padding:'7px 20px', textAlign:'left', fontSize:11, fontWeight:600, color:'#6b7280', textTransform:'uppercase' }}>Category</th>
                <th style={{ padding:'7px 12px', textAlign:'right', fontSize:11, fontWeight:600, color:'#15803d', textTransform:'uppercase' }}>Paid</th>
                <th style={{ padding:'7px 20px', textAlign:'right', fontSize:11, fontWeight:600, color:'#1d4ed8', textTransform:'uppercase' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {expRows.length === 0 && (
                <tr><td colSpan={3} style={{ textAlign:'center', padding:'24px', color:'#9ca3af', fontSize:12 }}>No expense records yet</td></tr>
              )}
              {expRows.map(r => (
                <tr key={r.label} style={{ borderBottom:'1px solid #f3f4f6' }}>
                  <td style={{ padding:'9px 20px', color:'#374151', fontSize:13 }}>{r.label}</td>
                  <td style={{ padding:'9px 12px', textAlign:'right', fontWeight:600, color:'#15803d', fontSize:12, fontFamily:'monospace' }}>{aed(r.paid)}</td>
                  <td style={{ padding:'9px 20px', textAlign:'right', fontWeight:700, color:'#111827', fontSize:13, fontFamily:'monospace' }}>{aed(r.total)}</td>
                </tr>
              ))}
              <tr style={{ background:'#dbeafe', borderTop:'2px solid #bfdbfe' }}>
                <td style={{ padding:'11px 20px', fontWeight:800, color:'#1d4ed8', fontSize:13 }}>Total Investment</td>
                <td style={{ padding:'11px 12px', textAlign:'right', fontWeight:800, color:'#15803d', fontFamily:'monospace' }}>{aed(cs.total_paid_cost)}</td>
                <td style={{ padding:'11px 20px', textAlign:'right', fontWeight:800, color:'#1d4ed8', fontFamily:'monospace' }}>{aed(cs.total_initial_cost)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e5e7eb', padding:16, boxShadow:'0 1px 3px rgba(0,0,0,0.07)' }}>
          <div style={{ fontWeight:700, color:'#111827', fontSize:13, marginBottom:12 }}>Monthly Salary Distribution</div>
          {salPieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={210}>
              <PieChart>
                <Pie data={salPieData} cx="50%" cy="50%" outerRadius={78} dataKey="value"
                     label={({name,percent})=>`${name} ${(percent*100).toFixed(0)}%`} labelLine={false} fontSize={9}>
                  {salPieData.map((_,i)=><Cell key={i} fill={pieColors[i%pieColors.length]}/>)}
                </Pie>
                <Tooltip formatter={v=>aed(v)}/>
              </PieChart>
            </ResponsiveContainer>
          ) : <div style={{ textAlign:'center', padding:'40px 0', color:'#9ca3af', fontSize:12 }}>No salary components defined</div>}
        </div>
      </div>

      {/* Annual cost calculation */}
      <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e5e7eb', overflow:'hidden', boxShadow:'0 1px 3px rgba(0,0,0,0.07)' }}>
        <div style={{ padding:'12px 20px', borderBottom:'1px solid #f3f4f6', fontWeight:700, color:'#111827', fontSize:13 }}>Annual Employment Cost Calculation</div>
        <table style={{ width:'100%', borderCollapse:'collapse' }}>
          <tbody>
            {[
              { label:'Monthly Gross Salary',            value: cs.gross_monthly_salary,                      bold:false },
              { label:'Annual Gross Salary (×12)',        value:(cs.gross_monthly_salary||0)*12,               bold:false },
              { label:'Annual Bonus & Incentives',        value: cs.annual_benefits,                           bold:false },
              { label:'Gratuity Provision',               value: profile.compensation?.gratuity_provision||0,  bold:false },
              { label:'Total Annual Employment Cost',     value: cs.annual_cost,       bold:true, bg:'#dbeafe', color:'#1d4ed8' },
              { label:'Initial Recruitment Investment (All Records)', value: cs.total_initial_cost, bold:false },
              { label:'First-Year Total Cost',            value: cs.first_year_total,  bold:true, bg:'#dcfce7', color:'#15803d' },
            ].map(r => (
              <tr key={r.label} style={{ borderBottom:'1px solid #f3f4f6', background: r.bg || '#fff' }}>
                <td style={{ padding:'10px 20px', fontWeight: r.bold ? 800 : 400, color: r.color || (r.bold ? '#111827' : '#374151'), fontSize:13 }}>{r.label}</td>
                <td style={{ padding:'10px 20px', textAlign:'right', fontWeight: r.bold ? 800 : 600, color: r.color || '#374151', fontFamily:'monospace', fontSize:13 }}>{aed(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Shared Modal ───────────────────────────────────────────────────────────────
function Modal({ title, onClose, onSave, children, wide = false }) {
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.55)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div style={{ background:'#fff', borderRadius:14, width:'100%', maxWidth: wide ? 700 : 500, maxHeight:'90vh', overflow:'auto', boxShadow:'0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:'1px solid #f3f4f6', background:'#fafafa', borderRadius:'14px 14px 0 0' }}>
          <span style={{ fontWeight:700, color:'#0f172a', fontSize:14 }}>{title}</span>
          <button onClick={onClose} style={{ ...iconBtn, color:'#6b7280' }}><X size={18}/></button>
        </div>
        <div style={{ padding:20 }}>{children}</div>
        <div style={{ display:'flex', justifyContent:'flex-end', gap:8, padding:'12px 20px', borderTop:'1px solid #f3f4f6', background:'#fafafa', borderRadius:'0 0 14px 14px' }}>
          <button onClick={onClose} style={btnSecondary}>Cancel</button>
          <button onClick={onSave} style={btnPrimary}><Check size={13}/> Save</button>
        </div>
      </div>
    </div>
  );
}
