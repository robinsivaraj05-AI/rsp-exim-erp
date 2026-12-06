import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Plus, Search, ChevronRight, Calculator, Users, Truck, Coffee,
  Home, Package, Wrench, MoreHorizontal, Trash2, Edit2, CheckCircle,
  XCircle, Save, RefreshCw, Eye, FileText, ChevronDown
} from 'lucide-react';
import {
  getProjectsAPI, createProjectAPI, updateProjectAPI, deleteProjectAPI,
  getEstimationAPI, updateEstimationConfigAPI,
  addManpowerItemAPI, updateManpowerItemAPI, deleteManpowerItemAPI,
  addLineItemAPI, updateLineItemAPI, deleteLineItemAPI, approveEstimationAPI,
  getProjectCategoriesAPI
} from '../../api/project';
import { getEmployeesAPI } from '../../api/hr';
import { getCustomersAPI } from '../../api/sales';
import { getCompanySettingsAPI } from '../../api/master';

const G = '#15803d'; const O = '#ea580c'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const COST_CATEGORIES = [
  { code: 'transportation', label: 'Transportation', icon: Truck, color: '#2563eb', perDayDefault: true },
  { code: 'food', label: 'Food & Meals', icon: Coffee, color: '#16a34a', perDayDefault: true },
  { code: 'accommodation', label: 'Accommodation', icon: Home, color: '#7c3aed', perDayDefault: true },
  { code: 'materials', label: 'Materials', icon: Package, color: '#d97706', perDayDefault: false },
  { code: 'equipment', label: 'Equipment & Tools', icon: Wrench, color: '#dc2626', perDayDefault: false },
  { code: 'other', label: 'Other Expenses', icon: MoreHorizontal, color: '#6b7280', perDayDefault: false },
];

const StatusBadge = ({ status }) => {
  const cfg = { draft: ['#f59e0b','#fffbeb'], review: ['#3b82f6','#eff6ff'], approved: ['#15803d','#f0fdf4'], rejected: ['#dc2626','#fef2f2'], estimation: ['#6b7280','#f9fafb'], quotation: ['#2563eb','#eff6ff'], active: ['#15803d','#f0fdf4'], completed: ['#374151','#f3f4f6'], on_hold: ['#d97706','#fffbeb'], cancelled: ['#dc2626','#fef2f2'] };
  const [c, bg] = cfg[status] || ['#6b7280','#f9fafb'];
  return <span style={{ background: bg, color: c, border: `1px solid ${c}30`, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{status?.replace('_',' ')}</span>;
};

const Input = ({ label, ...p }) => (
  <div style={{ marginBottom: 12 }}>
    {label && <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>{label}</div>}
    <input style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, boxSizing: 'border-box', outline: 'none' }} {...p} />
  </div>
);

const Select = ({ label, options, ...p }) => (
  <div style={{ marginBottom: 12 }}>
    {label && <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>{label}</div>}
    <select style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, boxSizing: 'border-box', outline: 'none', background: 'white' }} {...p}>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </div>
);

const Textarea = ({ label, ...p }) => (
  <div style={{ marginBottom: 12 }}>
    {label && <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>{label}</div>}
    <textarea style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, boxSizing: 'border-box', outline: 'none', resize: 'vertical' }} rows={3} {...p} />
  </div>
);

export default function ProjectEstimationPage({ embedded = false, externalProject = null }) {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [selected, setSelected] = useState(null);
  const [estimation, setEstimation] = useState(null);
  const [activeTab, setActiveTab] = useState('details');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [categories, setCategories] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({});
  const [manpowerForm, setManpowerForm] = useState({});
  const [lineForm, setLineForm] = useState({ category_code: 'transportation' });
  const [configForm, setConfigForm] = useState({});
  const [editingManpower, setEditingManpower] = useState(null);
  const [editingLine, setEditingLine] = useState(null);
  const [showManpowerModal, setShowManpowerModal] = useState(false);
  const [showLineModal, setShowLineModal] = useState(false);
  const [activeCatTab, setActiveCatTab] = useState('transportation');
  const [masterRates, setMasterRates]   = useState(null);
  const [qcPeople,    setQcPeople]      = useState('');
  const [qcDays,      setQcDays]        = useState('');
  const [qcSaving,    setQcSaving]      = useState(false);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getProjectsAPI({ search });
      setProjects(r.data.data || []);
    } catch { } finally { setLoading(false); }
  }, [search]);

  useEffect(() => { loadProjects(); }, [loadProjects]);

  useEffect(() => {
    getProjectCategoriesAPI().then(r => setCategories(r.data.data||[])).catch(()=>{});
    getEmployeesAPI({ limit: 200 }).then(r => setEmployees(r.data.data||[])).catch(()=>{});
    getCustomersAPI({ limit: 200 }).then(r => setCustomers(r.data.data||[])).catch(()=>{});
    getCompanySettingsAPI().then(r => setMasterRates(r.data.data || null)).catch(()=>{});
  }, []);

  // Reset quick-calc inputs when project or category changes
  useEffect(() => {
    if (selected && estimation) {
      const headcount = estimation.manpower_items?.reduce((s, m) => s + (parseInt(m.quantity)||1), 0) || 0;
      setQcPeople(String(headcount || ''));
      setQcDays(String(selected.total_working_days || ''));
    }
  }, [selected?.id, activeCatTab]);

  const selectProject = async (p) => {
    setSelected(p);
    setActiveTab('details');
    setEstimation(null);
    try {
      const r = await getEstimationAPI(p.id);
      setEstimation(r.data.data);
      setConfigForm({ markup_type: r.data.data.markup_type||'markup_on_cost', markup_percentage: r.data.data.markup_percentage||0, contingency_percentage: r.data.data.contingency_percentage||0, overhead_percentage: r.data.data.overhead_percentage||0, vat_percentage: r.data.data.vat_percentage||5, apply_vat: r.data.data.apply_vat||0 });
    } catch { }
  };

  useEffect(() => {
    if (externalProject?.id && externalProject.id !== selected?.id) selectProject(externalProject);
  }, [externalProject?.id]);

  const handleCreateProject = async () => {
    if (!form.project_name) return toast.error('Project name is required');
    try {
      const r = await createProjectAPI(form);
      toast.success('Project created');
      setShowForm(false);
      setForm({});
      await loadProjects();
      const newProj = { id: r.data.data.id, ...form, project_number: r.data.data.project_number, status: 'estimation' };
      selectProject(newProj);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleSaveDetails = async () => {
    if (!selected) return;
    try {
      await updateProjectAPI(selected.id, { ...selected, ...form });
      toast.success('Project details saved');
      await loadProjects();
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleSaveConfig = async () => {
    if (!selected) return;
    try {
      await updateEstimationConfigAPI(selected.id, configForm);
      const r = await getEstimationAPI(selected.id);
      setEstimation(r.data.data);
      toast.success('Estimation settings saved');
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleAddManpower = async () => {
    if (!manpowerForm.designation) return toast.error('Designation is required');
    const payload = {
      ...manpowerForm,
      quantity:    parseFloat(manpowerForm.quantity)    || 1,
      working_days: parseFloat(manpowerForm.working_days) || 0,
      hours_per_day: parseFloat(manpowerForm.hours_per_day) || 8,
      daily_rate:  parseFloat(manpowerForm.daily_rate)  || 0,
      employee_id: manpowerForm.employee_id || null,
    };
    try {
      if (editingManpower) {
        await updateManpowerItemAPI(selected.id, editingManpower, payload);
        toast.success('Updated');
      } else {
        await addManpowerItemAPI(selected.id, payload);
        toast.success('Added');
      }
      setShowManpowerModal(false); setManpowerForm({}); setEditingManpower(null);
      const r = await getEstimationAPI(selected.id); setEstimation(r.data.data);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleDeleteManpower = async (itemId) => {
    if (!window.confirm('Delete this manpower item?')) return;
    try {
      await deleteManpowerItemAPI(selected.id, itemId);
      toast.success('Deleted');
      const r = await getEstimationAPI(selected.id); setEstimation(r.data.data);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleAddLineItem = async () => {
    if (!lineForm.description) return toast.error('Description is required');
    const payload = {
      ...lineForm,
      category_code: lineForm.category_code || activeCatTab,
      quantity:  parseFloat(lineForm.quantity)   || 1,
      unit_rate: parseFloat(lineForm.unit_rate)  || 0,
      is_per_day: lineForm.is_per_day ? 1 : 0,
    };
    try {
      if (editingLine) {
        await updateLineItemAPI(selected.id, editingLine, payload);
        toast.success('Updated');
      } else {
        await addLineItemAPI(selected.id, payload);
        toast.success('Added');
      }
      setShowLineModal(false); setLineForm({ category_code: activeCatTab }); setEditingLine(null);
      const r = await getEstimationAPI(selected.id); setEstimation(r.data.data);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleDeleteLine = async (itemId) => {
    if (!window.confirm('Delete this item?')) return;
    try {
      await deleteLineItemAPI(selected.id, itemId);
      const r = await getEstimationAPI(selected.id); setEstimation(r.data.data);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleApproveEstimation = async (action) => {
    const notes = action === 'reject' ? window.prompt('Rejection reason:') : '';
    if (action === 'reject' && notes === null) return;
    try {
      await approveEstimationAPI(selected.id, { action, notes });
      toast.success(`Estimation ${action}d`);
      const r = await getEstimationAPI(selected.id); setEstimation(r.data.data);
      await loadProjects();
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleQuickAdd = async () => {
    const people = parseFloat(qcPeople) || 0;
    const days   = parseFloat(qcDays)   || 0;
    if (!people || !days) return toast.error('Enter valid worker count and number of days');
    if (!masterRates) return;
    let payload;
    if (activeCatTab === 'food') {
      const rate = parseFloat(masterRates.food_rate_per_person_per_day || 0);
      if (!rate) return toast.error('Food rate not set. Configure it in Settings → Master Cost Rates.');
      payload = {
        description: `Food & Meals — ${people} person${people>1?'s':''} × ${days} days @ AED ${fmt(rate)}/day`,
        category_code: 'food',
        sub_category: 'Master Rate',
        quantity: 1,
        unit: 'Fixed',
        unit_rate: people * days * rate,
        is_per_day: 0,
      };
    } else {
      const monthlyTotal = parseFloat(masterRates.accommodation_monthly_total || 0);
      const totalHead    = Math.max(parseFloat(masterRates.accommodation_total_headcount || 1), 1);
      if (!monthlyTotal) return toast.error('Accommodation rate not set. Configure it in Settings → Master Cost Rates.');
      const perPersonDay = monthlyTotal / totalHead / 30;
      payload = {
        description: `Accommodation — ${people} person${people>1?'s':''} × ${days} days @ AED ${fmt(perPersonDay)}/day`,
        category_code: 'accommodation',
        sub_category: 'Master Rate',
        quantity: 1,
        unit: 'Fixed',
        unit_rate: people * days * perPersonDay,
        is_per_day: 0,
      };
    }
    setQcSaving(true);
    try {
      await addLineItemAPI(selected.id, payload);
      toast.success('Cost item added from master rate');
      const r = await getEstimationAPI(selected.id);
      setEstimation(r.data.data);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
    setQcSaving(false);
  };

  const filteredProjects = projects.filter(p => !search || p.project_name?.toLowerCase().includes(search.toLowerCase()) || p.project_number?.toLowerCase().includes(search.toLowerCase()));

  const tabs = [
    { id: 'details', label: 'Project Details' },
    { id: 'manpower', label: 'Manpower' },
    { id: 'costs', label: 'Cost Items' },
    { id: 'summary', label: 'Summary' },
  ];

  const catItems = estimation?.line_items?.filter(i => i.category_code === activeCatTab) || [];
  const activeCatConfig = COST_CATEGORIES.find(c => c.code === activeCatTab) || COST_CATEGORIES[0];

  const empOptions = [{ value: '', label: '-- Select Employee (optional) --' }, ...employees.map(e => ({ value: e.id, label: `${e.full_name} (${e.designation||''})`}))];
  const custOptions = [{ value: '', label: '-- Select Customer --' }, ...customers.map(c => ({ value: c.id, label: c.company_name }))];
  const catOptions = [{ value: '', label: '-- Select Category --' }, ...categories.map(c => ({ value: c.id, label: c.category_name }))];
  const pmOptions = [{ value: '', label: '-- Select Project Manager --' }, ...employees.map(e => ({ value: e.id, label: e.full_name }))];

  return (
    <div style={{ display: 'flex', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>

      {!embedded && (
      <div style={{ width: 280, background: 'white', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
        <div style={{ padding: '16px 14px 12px', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>Projects</span>
            <button onClick={() => { setShowForm(true); setForm({}); }} style={{ background: G, color: 'white', border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Plus size={13} /> New
            </button>
          </div>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 8, top: 8, color: '#9ca3af' }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search projects..." style={{ width: '100%', paddingLeft: 28, border: '1px solid #e2e8f0', borderRadius: 6, padding: '7px 7px 7px 28px', fontSize: 12, boxSizing: 'border-box', outline: 'none' }} />
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {loading ? <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 13 }}>Loading...</div>
            : filteredProjects.length === 0 ? <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 13 }}>No projects yet</div>
            : filteredProjects.map(p => (
              <div key={p.id} onClick={() => selectProject(p)} style={{ padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', background: selected?.id === p.id ? '#f0fdf4' : 'white', borderLeft: selected?.id === p.id ? `3px solid ${G}` : '3px solid transparent' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: G }}>{p.project_number}</div>
                  <StatusBadge status={p.status} />
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', margin: '2px 0', lineHeight: 1.3 }}>{p.project_name}</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>{p.customer_name || 'No customer'}</div>
                {p.final_quotation_amount > 0 && <div style={{ fontSize: 11, color: G, marginTop: 2 }}>AED {fmt(p.final_quotation_amount)}</div>}
              </div>
            ))
          }
        </div>
      </div>
      )}

      {/* Main Content */}
      {!selected ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
          <Calculator size={48} color="#cbd5e1" />
          <div style={{ color: '#94a3b8', fontSize: 15 }}>Select a project or create a new one</div>
          <button onClick={() => { setShowForm(true); setForm({}); }} style={{ background: G, color: 'white', border: 'none', borderRadius: 8, padding: '10px 20px', fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Plus size={16} /> Create New Project
          </button>
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Header */}
          <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>{selected.project_number}</span>
                <ChevronRight size={12} color="#94a3b8" />
                <span style={{ fontSize: 15, fontWeight: 700, color: '#1e293b' }}>{selected.project_name}</span>
                <StatusBadge status={selected.status} />
                {estimation && <StatusBadge status={estimation.status + ' est.'} />}
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{selected.customer_name} {selected.site_location ? `· ${selected.site_location}` : ''}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {estimation?.status === 'draft' && (
                <button onClick={() => handleApproveEstimation('approve')} style={{ background: G, color: 'white', border: 'none', borderRadius: 6, padding: '7px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle size={14} /> Approve Estimation
                </button>
              )}
              {selected.status === 'quotation' && (
                <button onClick={() => navigate('/project/quotation')} style={{ background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, padding: '7px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <FileText size={14} /> Generate Quotation
                </button>
              )}
            </div>
          </div>

          {/* Tabs */}
          <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', display: 'flex', padding: '0 20px' }}>
            {tabs.map(t => (
              <button key={t.id} onClick={() => setActiveTab(t.id)} style={{ background: 'none', border: 'none', borderBottom: activeTab === t.id ? `2px solid ${G}` : '2px solid transparent', color: activeTab === t.id ? G : '#64748b', padding: '10px 16px', fontSize: 13, fontWeight: activeTab === t.id ? 600 : 400, cursor: 'pointer' }}>
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>

            {/* PROJECT DETAILS TAB */}
            {activeTab === 'details' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, maxWidth: 900 }}>
                <div style={{ background: 'white', borderRadius: 10, padding: 20, border: '1px solid #e2e8f0' }}>
                  <h3 style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 700, color: '#1e293b' }}>Project Information</h3>
                  <Input label="Project Name *" value={form.project_name ?? selected.project_name ?? ''} onChange={e => setForm(f=>({...f, project_name: e.target.value}))} />
                  <Select label="Customer" value={form.customer_id ?? selected.customer_id ?? ''} onChange={e => setForm(f=>({...f, customer_id: e.target.value}))} options={custOptions} />
                  <Input label="Site Location" value={form.site_location ?? selected.site_location ?? ''} onChange={e => setForm(f=>({...f, site_location: e.target.value}))} />
                  <Select label="Project Category" value={form.project_category_id ?? selected.project_category_id ?? ''} onChange={e => setForm(f=>({...f, project_category_id: e.target.value}))} options={catOptions} />
                  <Select label="Project Manager" value={form.project_manager_id ?? selected.project_manager_id ?? ''} onChange={e => setForm(f=>({...f, project_manager_id: e.target.value}))} options={pmOptions} />
                </div>
                <div style={{ background: 'white', borderRadius: 10, padding: 20, border: '1px solid #e2e8f0' }}>
                  <h3 style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 700, color: '#1e293b' }}>Schedule & Duration</h3>
                  <Input label="Planned Start Date" type="date" value={form.planned_start_date ?? selected.planned_start_date?.slice(0,10) ?? ''} onChange={e => setForm(f=>({...f, planned_start_date: e.target.value}))} />
                  <Input label="Estimated End Date" type="date" value={form.estimated_end_date ?? selected.estimated_end_date?.slice(0,10) ?? ''} onChange={e => setForm(f=>({...f, estimated_end_date: e.target.value}))} />
                  <Input label="Total Working Days" type="number" value={form.total_working_days ?? selected.total_working_days ?? ''} onChange={e => setForm(f=>({...f, total_working_days: e.target.value}))} />
                  <Input label="Working Hours/Day" type="number" step="0.5" value={form.working_hours_per_day ?? selected.working_hours_per_day ?? 8} onChange={e => setForm(f=>({...f, working_hours_per_day: e.target.value}))} />
                  <Input label="Holidays / Non-working Days" type="number" value={form.holidays_non_working ?? selected.holidays_non_working ?? 0} onChange={e => setForm(f=>({...f, holidays_non_working: e.target.value}))} />
                </div>
                <div style={{ background: 'white', borderRadius: 10, padding: 20, border: '1px solid #e2e8f0', gridColumn: '1/-1' }}>
                  <h3 style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 700, color: '#1e293b' }}>Scope & Description</h3>
                  <Textarea label="Scope of Work" value={form.scope_of_work ?? selected.scope_of_work ?? ''} onChange={e => setForm(f=>({...f, scope_of_work: e.target.value}))} rows={4} />
                  <Textarea label="Project Description" value={form.project_description ?? selected.project_description ?? ''} onChange={e => setForm(f=>({...f, project_description: e.target.value}))} rows={3} />
                  <Textarea label="Project Exclusions" value={form.project_exclusions ?? selected.project_exclusions ?? ''} onChange={e => setForm(f=>({...f, project_exclusions: e.target.value}))} rows={2} />
                  <button onClick={handleSaveDetails} style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '9px 20px', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Save size={14} /> Save Details
                  </button>
                </div>
              </div>
            )}

            {/* MANPOWER TAB */}
            {activeTab === 'manpower' && (
              <div>
                <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Users size={16} color={G} />
                      <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>Manpower Estimation</span>
                    </div>
                    <button disabled={estimation?.status==='approved'} onClick={() => { setShowManpowerModal(true); setManpowerForm({ quantity: 1, working_days: selected?.total_working_days || 0, hours_per_day: 8, daily_rate: 0 }); setEditingManpower(null); }} style={{ background: G, color: 'white', border: 'none', borderRadius: 6, padding: '6px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, opacity: estimation?.status==='approved'?0.5:1 }}>
                      <Plus size={13} /> Add Manpower
                    </button>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
                    <colgroup>
                      <col style={{ width: '22%' }} />
                      <col style={{ width: '20%' }} />
                      <col style={{ width: '7%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '5%' }} />
                    </colgroup>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                        <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Designation</th>
                        <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Employee</th>
                        <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Qty</th>
                        <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Working Days</th>
                        <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Hrs/Day</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Daily Rate (AED)</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Total Cost (AED)</th>
                        <th style={{ padding: '10px 14px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {!estimation?.manpower_items?.length ? (
                        <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>No manpower items. Add designations to estimate labour cost.</td></tr>
                      ) : estimation.manpower_items.map(item => (
                        <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '10px 14px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.designation}</td>
                          <td style={{ padding: '10px 14px', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.employee_name || '—'}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'center' }}>{item.quantity}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'center' }}>{item.working_days}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'center' }}>{item.hours_per_day}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmt(item.daily_rate)}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, color: G }}>{fmt(item.total_cost)}</td>
                          <td style={{ padding: '10px 8px' }}>
                            {estimation?.status !== 'approved' && (
                              <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                                <button onClick={() => { setEditingManpower(item.id); setManpowerForm({ designation: item.designation, employee_id: item.employee_id||'', quantity: item.quantity, working_days: item.working_days, hours_per_day: item.hours_per_day, daily_rate: item.daily_rate, notes: item.notes||'' }); setShowManpowerModal(true); }} style={{ background: '#f1f5f9', border: 'none', borderRadius: 4, padding: '4px 7px', cursor: 'pointer' }}><Edit2 size={12} /></button>
                                <button onClick={() => handleDeleteManpower(item.id)} style={{ background: '#fef2f2', border: 'none', borderRadius: 4, padding: '4px 7px', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={12} /></button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {estimation?.manpower_items?.length > 0 && (
                      <tfoot>
                        <tr style={{ background: '#f0fdf4', borderTop: '2px solid #bbf7d0' }}>
                          <td colSpan={6} style={{ padding: '12px 14px', fontWeight: 700, fontSize: 13, color: '#1e293b' }}>Total Manpower Cost</td>
                          <td style={{ padding: '12px 14px', fontWeight: 800, fontSize: 14, color: G, textAlign: 'right' }}>AED {fmt(estimation.total_manpower_cost)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {/* COST ITEMS TAB */}
            {activeTab === 'costs' && (
              <div>
                {/* Category Sub-tabs */}
                <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
                  {COST_CATEGORIES.map(cat => {
                    const catTotal = estimation?.line_items?.filter(i=>i.category_code===cat.code).reduce((s,i)=>s+parseFloat(i.total_cost||0),0) || 0;
                    const Icon = cat.icon;
                    return (
                      <button key={cat.code} onClick={() => setActiveCatTab(cat.code)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', border: activeCatTab===cat.code ? `2px solid ${cat.color}` : '2px solid #e2e8f0', borderRadius: 8, background: activeCatTab===cat.code ? cat.color+'18' : 'white', cursor: 'pointer', fontSize: 12, fontWeight: activeCatTab===cat.code ? 700 : 500, color: activeCatTab===cat.code ? cat.color : '#374151' }}>
                        <Icon size={14} />
                        {cat.label}
                        {catTotal > 0 && <span style={{ background: cat.color, color: 'white', borderRadius: 10, padding: '1px 6px', fontSize: 10 }}>{fmt(catTotal)}</span>}
                      </button>
                    );
                  })}
                </div>
                {/* ── Quick Calculate from Master Rate (food + accommodation only) ── */}
                {(activeCatTab === 'food' || activeCatTab === 'accommodation') && masterRates && estimation?.status !== 'approved' && (() => {
                  const iFood = activeCatTab === 'food';
                  const foodRate = parseFloat(masterRates.food_rate_per_person_per_day || 0);
                  const monthlyTotal = parseFloat(masterRates.accommodation_monthly_total || 0);
                  const totalHead = Math.max(parseFloat(masterRates.accommodation_total_headcount || 1), 1);
                  const perPersonDay = monthlyTotal / totalHead / 30;
                  const hasRate = iFood ? foodRate > 0 : monthlyTotal > 0;
                  const rateDisplay = iFood
                    ? `AED ${fmt(foodRate)} / person / day`
                    : `AED ${fmt(monthlyTotal)} / month ÷ ${totalHead} people = AED ${fmt(perPersonDay)} / person / day`;
                  const people = parseFloat(qcPeople) || 0;
                  const days   = parseFloat(qcDays)   || 0;
                  const computedTotal = iFood ? people * days * foodRate : people * days * perPersonDay;
                  const accentColor = iFood ? '#16a34a' : '#7c3aed';
                  const bgColor     = iFood ? '#f0fdf4' : '#f5f3ff';
                  const borderColor = iFood ? '#bbf7d0' : '#ddd6fe';
                  return (
                    <div style={{ background: bgColor, border: `1px solid ${borderColor}`, borderRadius: 10, padding: '14px 18px', marginBottom: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: accentColor, marginBottom: 4 }}>
                            ⚡ Quick Calculate from Master Rate
                          </div>
                          {hasRate ? (
                            <div style={{ fontSize: 12, color: '#374151', marginBottom: 10 }}>
                              Master rate: <strong>{rateDisplay}</strong>
                            </div>
                          ) : (
                            <div style={{ fontSize: 12, color: '#dc2626', marginBottom: 10 }}>
                              Master rate not set. Go to <strong>Settings → Master Cost Rates</strong> to configure it first.
                            </div>
                          )}
                          {hasRate && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <div>
                                <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600, marginBottom: 3 }}>Workers on this project</div>
                                <input type="number" min="1" value={qcPeople} onChange={e => setQcPeople(e.target.value)}
                                  style={{ width: 70, border: `1px solid ${borderColor}`, borderRadius: 6, padding: '5px 8px', fontSize: 13, fontWeight: 700, textAlign: 'center', outline: 'none' }} />
                              </div>
                              <div style={{ fontSize: 16, color: '#94a3b8', paddingTop: 14 }}>×</div>
                              <div>
                                <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600, marginBottom: 3 }}>Working Days</div>
                                <input type="number" min="1" value={qcDays} onChange={e => setQcDays(e.target.value)}
                                  style={{ width: 70, border: `1px solid ${borderColor}`, borderRadius: 6, padding: '5px 8px', fontSize: 13, fontWeight: 700, textAlign: 'center', outline: 'none' }} />
                              </div>
                              <div style={{ paddingTop: 14, fontSize: 13, color: '#64748b' }}>=</div>
                              <div style={{ paddingTop: 10 }}>
                                <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600, marginBottom: 3 }}>Total</div>
                                <div style={{ fontSize: 16, fontWeight: 900, color: accentColor }}>AED {fmt(computedTotal)}</div>
                              </div>
                            </div>
                          )}
                        </div>
                        {hasRate && people > 0 && days > 0 && (
                          <button onClick={handleQuickAdd} disabled={qcSaving}
                            style={{ background: accentColor, color: 'white', border: 'none', borderRadius: 7, padding: '10px 18px', fontSize: 13, cursor: 'pointer', fontWeight: 700, alignSelf: 'flex-end', flexShrink: 0 }}>
                            {qcSaving ? 'Adding…' : '+ Add This Amount'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <activeCatConfig.icon size={16} color={activeCatConfig.color} />
                      <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>{activeCatConfig.label}</span>
                    </div>
                    <button disabled={estimation?.status==='approved'} onClick={() => { setShowLineModal(true); setLineForm({ category_code: activeCatTab, description: '', quantity: 1, unit: 'Day', unit_rate: 0, is_per_day: activeCatConfig.perDayDefault ? 1 : 0 }); setEditingLine(null); }} style={{ background: activeCatConfig.color, color: 'white', border: 'none', borderRadius: 6, padding: '6px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, opacity: estimation?.status==='approved'?0.5:1 }}>
                      <Plus size={13} /> Add Item
                    </button>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
                    <colgroup>
                      <col style={{ width: '30%' }} />
                      <col style={{ width: '18%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '16%' }} />
                      <col style={{ width: '13%' }} />
                      <col style={{ width: '5%' }} />
                    </colgroup>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                        <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Description</th>
                        <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Sub-Category</th>
                        <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Qty</th>
                        <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Unit</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Unit Rate (AED)</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Total (AED)</th>
                        <th style={{ padding: '10px 14px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {!catItems.length ? (
                        <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>No items in this category yet.</td></tr>
                      ) : catItems.map(item => (
                        <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '10px 14px', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.description}
                            {item.is_per_day ? <span style={{ marginLeft: 6, background: '#eff6ff', color: '#2563eb', fontSize: 10, fontWeight: 700, padding: '1px 5px', borderRadius: 8 }}>×{selected?.total_working_days||0}d</span> : null}
                          </td>
                          <td style={{ padding: '10px 14px', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.sub_category||'—'}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'center' }}>{item.quantity}</td>
                          <td style={{ padding: '10px 14px', color: '#64748b' }}>{item.unit||'—'}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right' }}>{fmt(item.unit_rate)}</td>
                          <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, color: activeCatConfig.color }}>{fmt(item.total_cost)}</td>
                          <td style={{ padding: '10px 8px' }}>
                            {estimation?.status !== 'approved' && (
                              <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                                <button onClick={() => { setEditingLine(item.id); setLineForm({ ...item }); setShowLineModal(true); }} style={{ background: '#f1f5f9', border: 'none', borderRadius: 4, padding: '4px 7px', cursor: 'pointer' }}><Edit2 size={12} /></button>
                                <button onClick={() => handleDeleteLine(item.id)} style={{ background: '#fef2f2', border: 'none', borderRadius: 4, padding: '4px 7px', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={12} /></button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUMMARY TAB */}
            {activeTab === 'summary' && estimation && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, maxWidth: 900 }}>
                <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                  <div style={{ padding: '12px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: 14, color: '#1e293b' }}>Cost Breakdown</div>
                  {[['Manpower', estimation.total_manpower_cost], ['Transportation', estimation.total_transportation_cost], ['Food & Meals', estimation.total_food_cost], ['Accommodation', estimation.total_accommodation_cost], ['Materials', estimation.total_material_cost], ['Equipment & Tools', estimation.total_equipment_cost], ['Other Expenses', estimation.total_other_cost]].map(([label, val]) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 16px', borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                      <span style={{ color: '#374151' }}>{label}</span>
                      <span style={{ fontWeight: 600 }}>AED {fmt(val)}</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '11px 16px', background: '#f0fdf4', borderTop: '2px solid #bbf7d0', fontWeight: 700, fontSize: 14 }}>
                    <span>Direct Cost</span><span style={{ color: G }}>AED {fmt(estimation.direct_cost)}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Config */}
                  <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b', marginBottom: 12 }}>Calculation Settings</div>
                    <Select label="Markup Type" value={configForm.markup_type||'markup_on_cost'} onChange={e=>setConfigForm(f=>({...f,markup_type:e.target.value}))} options={[{value:'markup_on_cost',label:'Markup on Cost'},{value:'target_margin',label:'Target Profit Margin'}]} />
                    <Input label={configForm.markup_type==='target_margin' ? 'Target Margin %' : 'Markup %'} type="number" step="0.1" value={configForm.markup_percentage||''} onChange={e=>setConfigForm(f=>({...f,markup_percentage:e.target.value}))} />
                    <Input label="Contingency %" type="number" step="0.1" value={configForm.contingency_percentage||''} onChange={e=>setConfigForm(f=>({...f,contingency_percentage:e.target.value}))} />
                    <Input label="Overhead %" type="number" step="0.1" value={configForm.overhead_percentage||''} onChange={e=>setConfigForm(f=>({...f,overhead_percentage:e.target.value}))} />
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <input type="checkbox" id="vat" checked={!!configForm.apply_vat} onChange={e=>setConfigForm(f=>({...f,apply_vat:e.target.checked?1:0}))} />
                      <label htmlFor="vat" style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Apply VAT</label>
                      {configForm.apply_vat ? <Input style={{ width: 70, marginBottom: 0 }} type="number" step="0.1" value={configForm.vat_percentage||5} onChange={e=>setConfigForm(f=>({...f,vat_percentage:e.target.value}))} /> : null}
                    </div>
                    <button disabled={estimation?.status==='approved'} onClick={handleSaveConfig} style={{ background: G, color: 'white', border: 'none', borderRadius: 6, padding: '8px 16px', fontSize: 13, cursor: 'pointer', width: '100%', opacity: estimation?.status==='approved'?0.5:1 }}>
                      <RefreshCw size={13} style={{ marginRight: 6 }} />Recalculate
                    </button>
                  </div>
                  {/* Final Summary */}
                  <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                    <div style={{ padding: '12px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: 14 }}>Final Pricing</div>
                    {[['Total Estimated Cost', estimation.total_estimated_cost, false], ['Contingency', estimation.contingency_amount, false], ['Overhead', estimation.overhead_amount, false], ['Profit / Margin', estimation.profit_amount, false], ['Selling Price', estimation.selling_price, true], ['VAT', estimation.vat_amount, false]].map(([l,v,bold]) => (
                      <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 16px', borderBottom: '1px solid #f1f5f9', fontSize: 13, background: bold?'#fffbeb':'' }}>
                        <span style={{ color: '#374151', fontWeight: bold?700:400 }}>{l}</span>
                        <span style={{ fontWeight: bold?700:600, color: bold?A:'#1e293b' }}>AED {fmt(v)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 16px', background: '#f0fdf4', fontWeight: 800, fontSize: 15 }}>
                      <span>Final Quotation Amount</span>
                      <span style={{ color: G }}>AED {fmt(estimation.final_quotation_amount)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Project Modal */}
      {showForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 28, width: '100%', maxWidth: 520 }}>
            <h2 style={{ margin: '0 0 20px', fontSize: 17, fontWeight: 700 }}>Create New Project</h2>
            <Input label="Project Name *" placeholder="Enter project name" value={form.project_name||''} onChange={e=>setForm(f=>({...f,project_name:e.target.value}))} />
            <Select label="Customer" value={form.customer_id||''} onChange={e=>setForm(f=>({...f,customer_id:e.target.value}))} options={custOptions} />
            <Input label="Site Location" placeholder="Project site address" value={form.site_location||''} onChange={e=>setForm(f=>({...f,site_location:e.target.value}))} />
            <Select label="Project Category" value={form.project_category_id||''} onChange={e=>setForm(f=>({...f,project_category_id:e.target.value}))} options={catOptions} />
            <Select label="Project Manager" value={form.project_manager_id||''} onChange={e=>setForm(f=>({...f,project_manager_id:e.target.value}))} options={pmOptions} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Input label="Planned Start" type="date" value={form.planned_start_date||''} onChange={e=>setForm(f=>({...f,planned_start_date:e.target.value}))} />
              <Input label="Est. End Date" type="date" value={form.estimated_end_date||''} onChange={e=>setForm(f=>({...f,estimated_end_date:e.target.value}))} />
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button onClick={handleCreateProject} style={{ flex: 1, background: G, color: 'white', border: 'none', borderRadius: 7, padding: '10px', fontSize: 14, cursor: 'pointer', fontWeight: 600 }}>Create Project</button>
              <button onClick={() => setShowForm(false)} style={{ flex: 1, background: '#f1f5f9', color: '#374151', border: 'none', borderRadius: 7, padding: '10px', fontSize: 14, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Add Manpower Modal */}
      {showManpowerModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 24, width: '100%', maxWidth: 440 }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 700 }}>{editingManpower ? 'Edit' : 'Add'} Manpower Item</h3>
            <Select label="Employee (optional)" value={manpowerForm.employee_id||''} onChange={e => {
              const emp = employees.find(em => em.id.toString() === e.target.value);
              setManpowerForm(f => ({ ...f, employee_id: e.target.value, ...(emp?.designation ? { designation: emp.designation } : {}) }));
            }} options={empOptions} />
            <Input label="Designation *" placeholder="e.g. Electrical Engineer" value={manpowerForm.designation||''} onChange={e=>setManpowerForm(f=>({...f,designation:e.target.value}))} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Input label="Quantity" type="number" min="1" value={manpowerForm.quantity||1} onChange={e=>setManpowerForm(f=>({...f,quantity:e.target.value}))} />
              <Input label="Working Days" type="number" min="0" value={manpowerForm.working_days||0} onChange={e=>setManpowerForm(f=>({...f,working_days:e.target.value}))} />
              <Input label="Hours/Day" type="number" step="0.5" value={manpowerForm.hours_per_day||8} onChange={e=>setManpowerForm(f=>({...f,hours_per_day:e.target.value}))} />
              <Input label="Daily Rate (AED)" type="number" step="0.01" value={manpowerForm.daily_rate||0} onChange={e=>setManpowerForm(f=>({...f,daily_rate:e.target.value}))} />
            </div>
            {manpowerForm.daily_rate && manpowerForm.working_days && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 7, padding: '8px 12px', marginBottom: 12, fontSize: 13, fontWeight: 600, color: G }}>
                Total = {fmt(manpowerForm.daily_rate * (manpowerForm.quantity||1) * manpowerForm.working_days)} AED
              </div>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={handleAddManpower} style={{ flex: 1, background: G, color: 'white', border: 'none', borderRadius: 7, padding: '9px', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>Save</button>
              <button onClick={() => { setShowManpowerModal(false); setManpowerForm({}); setEditingManpower(null); }} style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: 7, padding: '9px', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Add Line Item Modal */}
      {showLineModal && (() => {
        const projDays = parseFloat(selected?.total_working_days) || 0;
        const qty = parseFloat(lineForm.quantity) || 1;
        const rate = parseFloat(lineForm.unit_rate) || 0;
        const isPerDay = !!lineForm.is_per_day;
        const lineTotal = qty * rate * (isPerDay ? projDays : 1);
        return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 24, width: '100%', maxWidth: 460 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>{editingLine ? 'Edit' : 'Add'} {activeCatConfig.label} Item</h3>
            <p style={{ margin: '0 0 16px', fontSize: 12, color: '#64748b' }}>Project: {selected?.project_number} · {projDays} working days</p>

            {/* Per Day Toggle */}
            <div style={{ background: isPerDay ? '#eff6ff' : '#f8fafc', border: `1px solid ${isPerDay ? '#93c5fd' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 14px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: isPerDay ? '#1d4ed8' : '#374151' }}>
                  {isPerDay ? '📅 Per Day Cost' : '🔢 Fixed / One-time Cost'}
                </div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                  {isPerDay
                    ? `Rate × Qty × ${projDays} days = project total`
                    : 'Rate × Qty = fixed cost regardless of duration'}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>Per Day</span>
                <div onClick={() => setLineForm(f => ({ ...f, is_per_day: f.is_per_day ? 0 : 1 }))}
                  style={{ width: 44, height: 24, background: isPerDay ? '#2563eb' : '#d1d5db', borderRadius: 12, cursor: 'pointer', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                  <div style={{ position: 'absolute', top: 2, left: isPerDay ? 22 : 2, width: 20, height: 20, background: 'white', borderRadius: '50%', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                </div>
              </div>
            </div>

            <Input label="Description *" placeholder="Describe the item" value={lineForm.description||''} onChange={e=>setLineForm(f=>({...f,description:e.target.value}))} />
            <Input label="Sub-Category" placeholder="Optional sub-category" value={lineForm.sub_category||''} onChange={e=>setLineForm(f=>({...f,sub_category:e.target.value}))} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <Input label="Quantity" type="number" step="0.01" min="0" value={lineForm.quantity??1} onChange={e=>setLineForm(f=>({...f,quantity:e.target.value}))} />
              <Input label="Unit" placeholder="Day, Nos, Kg" value={lineForm.unit||''} onChange={e=>setLineForm(f=>({...f,unit:e.target.value}))} />
              <Input label="Rate / Unit (AED)" type="number" step="0.01" min="0" value={lineForm.unit_rate??0} onChange={e=>setLineForm(f=>({...f,unit_rate:e.target.value}))} />
            </div>

            {/* Total Preview */}
            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
              {isPerDay ? (
                <div style={{ fontSize: 12, color: '#374151', marginBottom: 4 }}>
                  {qty} × AED {fmt(rate)} × {projDays} days
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#374151', marginBottom: 4 }}>
                  {qty} × AED {fmt(rate)}
                </div>
              )}
              <div style={{ fontSize: 15, fontWeight: 800, color: G }}>
                Total = AED {fmt(lineTotal)}
              </div>
              {isPerDay && projDays === 0 && (
                <div style={{ fontSize: 11, color: '#d97706', marginTop: 4 }}>⚠ Set project working days in Project Details first</div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={handleAddLineItem} style={{ flex: 1, background: activeCatConfig.color, color: 'white', border: 'none', borderRadius: 7, padding: '9px', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>Save</button>
              <button onClick={() => { setShowLineModal(false); setLineForm({ category_code: activeCatTab }); setEditingLine(null); }} style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: 7, padding: '9px', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
