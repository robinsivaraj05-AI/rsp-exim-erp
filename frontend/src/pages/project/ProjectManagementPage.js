import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Plus, Search, Calculator, FileSearch, Zap, Users, Receipt,
  BarChart2, Lock, PieChart, ChevronRight, FileText, ListChecks
} from 'lucide-react';
import { getProjectsAPI, createProjectAPI } from '../../api/project';
import { getCustomersAPI } from '../../api/sales';
import { getProjectCategoriesAPI } from '../../api/project';

import ProjectEstimationPage from './ProjectEstimationPage';
import QuotationManagementPage from './QuotationManagementPage';
import ProjectExecutionPage from './ProjectExecutionPage';
import ManpowerAllocationPage from './ManpowerAllocationPage';
import DailyExpensePage from './DailyExpensePage';
import ProjectCostControlPage from './ProjectCostControlPage';
import ProjectClosurePage from './ProjectClosurePage';
import ProjectReportsPage from './ProjectReportsPage';
import ProjectInvoicePage from './ProjectInvoicePage';
import InstallationStagesPage from './InstallationStagesPage';
import { useAuth } from '../../contexts/AuthContext';

const G = '#15803d'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const statusColors = {
  estimation: ['#64748b','#f9fafb'], quotation: ['#2563eb','#eff6ff'],
  active: [G,'#f0fdf4'], on_hold: [A,'#fffbeb'],
  completed: ['#7c3aed','#f5f3ff'], cancelled: ['#dc2626','#fef2f2']
};

const StatusBadge = ({ status }) => {
  const [c, bg] = statusColors[status] || ['#64748b','#f9fafb'];
  return (
    <span style={{ background: bg, color: c, border: `1px solid ${c}30`, padding: '2px 8px', borderRadius: 20, fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>
      {status?.replace('_',' ')}
    </span>
  );
};

const TABS = [
  { id: 'manpower',     label: 'Manpower',      Icon: Users },
  { id: 'estimation',   label: 'Estimation',    Icon: Calculator },
  { id: 'quotation',    label: 'Quotations',    Icon: FileSearch },
  { id: 'execution',    label: 'Execution',     Icon: Zap },
  { id: 'expenses',     label: 'Expenses',      Icon: Receipt },
  { id: 'invoices',     label: 'Invoices',      Icon: FileText },
  { id: 'cost-control', label: 'Cost Control',  Icon: BarChart2 },
  { id: 'closure',      label: 'Closure',       Icon: Lock },
  { id: 'reports',      label: 'Reports',       Icon: PieChart },
];

// Installation stages run in the SharePoint version only
const STAGES_TAB = { id: 'stages', label: 'Stages', Icon: ListChecks };

export default function ProjectManagementPage() {
  const { user } = useAuth();
  const tabs = user?.isSharePoint ? [...TABS.slice(0, 3), STAGES_TAB, ...TABS.slice(3)] : TABS;
  const [projects, setProjects] = useState([]);
  const [selected, setSelected] = useState(null);
  const [activeTab, setActiveTab] = useState('manpower');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({});
  const [customers, setCustomers] = useState([]);
  const [categories, setCategories] = useState([]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getProjectsAPI({ search, limit: 200 });
      setProjects(r.data.data || []);
    } catch {} finally { setLoading(false); }
  }, [search]);

  useEffect(() => { loadProjects(); }, [loadProjects]);

  useEffect(() => {
    getCustomersAPI({ limit: 200 }).then(r => setCustomers(r.data.data||[])).catch(()=>{});
    getProjectCategoriesAPI().then(r => setCategories(r.data.data||[])).catch(()=>{});
  }, []);

  const handleCreateProject = async () => {
    if (!createForm.project_name) return toast.error('Project name is required');
    try {
      const r = await createProjectAPI(createForm);
      toast.success(`Project ${r.data.data.project_number} created`);
      setShowCreate(false);
      setCreateForm({});
      await loadProjects();
      setSelected({ id: r.data.data.id, project_number: r.data.data.project_number, status: 'estimation', ...createForm });
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed to create project'); }
  };

  const filteredProjects = search
    ? projects.filter(p => p.project_name?.toLowerCase().includes(search.toLowerCase()) || p.project_number?.toLowerCase().includes(search.toLowerCase()) || p.customer_name?.toLowerCase().includes(search.toLowerCase()))
    : projects;

  const ipt = { border: '1px solid #d1d5db', borderRadius: 7, padding: '8px 11px', fontSize: 13, width: '100%', boxSizing: 'border-box', outline: 'none' };

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>

      {/* ── LEFT SIDEBAR: Shared Project List ─────────────────────────────── */}
      <div style={{ width: 250, background: 'white', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
        {/* Sidebar header */}
        <div style={{ padding: '14px 12px', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontWeight: 800, fontSize: 14, color: '#1e293b' }}>Projects</span>
            <button onClick={() => { setShowCreate(true); setCreateForm({}); }}
              style={{ background: G, color: 'white', border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
              <Plus size={12} /> New
            </button>
          </div>
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 8, top: 8, color: '#9ca3af' }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search..." style={{ ...ipt, paddingLeft: 28, fontSize: 12, padding: '7px 7px 7px 28px' }} />
          </div>
        </div>

        {/* Project list */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 12 }}>Loading...</div>
          ) : filteredProjects.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 12 }}>
              {search ? 'No matches' : 'No projects yet'}
            </div>
          ) : filteredProjects.map(p => (
            <div key={p.id} onClick={() => setSelected(p)}
              style={{ padding: '10px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', background: selected?.id === p.id ? '#f0fdf4' : 'white', borderLeft: selected?.id === p.id ? `3px solid ${G}` : '3px solid transparent', transition: 'background 0.1s' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 2 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: G }}>{p.project_number}</span>
                <StatusBadge status={p.status} />
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b', lineHeight: 1.3 }}>{p.project_name}</div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>{p.customer_name || '—'}</div>
              {p.final_quotation_amount > 0 && (
                <div style={{ fontSize: 11, color: G, marginTop: 2 }}>AED {fmt(p.final_quotation_amount)}</div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── RIGHT: Tab bar + Content ───────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Tab bar */}
        <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', display: 'flex', overflowX: 'auto', flexShrink: 0 }}>
          {tabs.map(({ id, label, Icon }) => (
            <button key={id} onClick={() => setActiveTab(id)}
              style={{ padding: '11px 16px', border: 'none', background: 'transparent', cursor: 'pointer', borderBottom: activeTab === id ? `3px solid ${G}` : '3px solid transparent', color: activeTab === id ? G : '#64748b', fontWeight: activeTab === id ? 700 : 500, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', outline: 'none', flexShrink: 0 }}>
              <Icon size={14} />
              {label}
            </button>
          ))}
          {selected && (
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', paddingRight: 16, gap: 6, flexShrink: 0 }}>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Viewing:</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: G }}>{selected.project_number}</span>
              <ChevronRight size={12} color="#94a3b8" />
              <span style={{ fontSize: 12, fontWeight: 600, color: '#374151', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.project_name}</span>
              <StatusBadge status={selected.status} />
            </div>
          )}
        </div>

        {/* Tab content — Manpower is attendance-driven and needs no project selection */}
        {activeTab === 'manpower' ? (
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <ManpowerAllocationPage embedded={true} />
          </div>
        ) : !selected ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, background: '#f1f5f9' }}>
            <div style={{ width: 60, height: 60, background: '#e2e8f0', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Calculator size={28} color="#94a3b8" />
            </div>
            <div style={{ color: '#64748b', fontSize: 15, fontWeight: 600 }}>Select a project from the sidebar</div>
            <div style={{ color: '#94a3b8', fontSize: 13 }}>or create a new project to get started</div>
            <button onClick={() => { setShowCreate(true); setCreateForm({}); }}
              style={{ marginTop: 4, background: G, color: 'white', border: 'none', borderRadius: 8, padding: '10px 20px', fontSize: 14, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plus size={16} /> Create New Project
            </button>
          </div>
        ) : (
          <div style={{ flex: 1, overflow: 'hidden' }}>
            {activeTab === 'estimation'   && <ProjectEstimationPage   embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'quotation'    && <QuotationManagementPage embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'stages'       && <InstallationStagesPage  embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'execution'    && <ProjectExecutionPage    embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'expenses'     && <DailyExpensePage        embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'invoices'     && <ProjectInvoicePage      embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'cost-control' && <ProjectCostControlPage  embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'closure'      && <ProjectClosurePage      embedded={true} externalProject={selected} key={selected.id} />}
            {activeTab === 'reports'      && <ProjectReportsPage      embedded={true} externalProject={selected} key={selected.id} />}
          </div>
        )}
      </div>

      {/* ── CREATE PROJECT MODAL ──────────────────────────────────────────── */}
      {showCreate && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'white', borderRadius: 14, padding: 28, width: '100%', maxWidth: 540, maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ margin: '0 0 20px', fontSize: 17, fontWeight: 800, color: '#1e293b' }}>Create New Project</h2>

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Project Name *</div>
              <input placeholder="e.g. Electrical Installation — ADNOC Terminal" value={createForm.project_name||''} onChange={e=>setCreateForm(f=>({...f,project_name:e.target.value}))} style={ipt} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Customer</div>
                <select value={createForm.customer_id||''} onChange={e=>setCreateForm(f=>({...f,customer_id:e.target.value}))} style={ipt}>
                  <option value=''>Select customer</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.company_name||c.full_name}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Project Category</div>
                <select value={createForm.category_id||''} onChange={e=>setCreateForm(f=>({...f,category_id:e.target.value}))} style={ipt}>
                  <option value=''>Select category</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.category_name}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Site / Location</div>
                <input placeholder="e.g. ADNOC, Ruwais" value={createForm.site_location||''} onChange={e=>setCreateForm(f=>({...f,site_location:e.target.value}))} style={ipt} />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Total Working Days</div>
                <input type="number" placeholder="30" value={createForm.total_working_days||''} onChange={e=>setCreateForm(f=>({...f,total_working_days:e.target.value}))} style={ipt} />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Planned Start Date</div>
                <input type="date" value={createForm.planned_start_date||''} onChange={e=>setCreateForm(f=>({...f,planned_start_date:e.target.value}))} style={ipt} />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Estimated End Date</div>
                <input type="date" value={createForm.estimated_end_date||''} onChange={e=>setCreateForm(f=>({...f,estimated_end_date:e.target.value}))} style={ipt} />
              </div>
            </div>

            <div style={{ marginBottom: 12, marginTop: 2 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Project Description</div>
              <textarea placeholder="Brief description of scope of work..." value={createForm.description||''} onChange={e=>setCreateForm(f=>({...f,description:e.target.value}))} rows={3} style={{ ...ipt, resize: 'vertical' }} />
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <button onClick={handleCreateProject} style={{ flex: 1, background: G, color: 'white', border: 'none', borderRadius: 8, padding: '10px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Create Project</button>
              <button onClick={() => setShowCreate(false)} style={{ flex: 1, background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px', fontSize: 14, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
