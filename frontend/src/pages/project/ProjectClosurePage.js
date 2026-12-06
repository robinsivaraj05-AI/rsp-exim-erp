import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { CheckSquare, AlertTriangle, Lock, FileText, RefreshCw, ChevronRight } from 'lucide-react';
import { getProjectsAPI, getCostControlAPI, saveProjectClosureAPI, closeProjectAPI } from '../../api/project';
import api from '../../api/axios';

const G = '#15803d'; const O = '#ea580c'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const statusColors = { estimation: '#94a3b8', quotation: '#3b82f6', active: G, on_hold: A, completed: '#7c3aed', cancelled: '#dc2626' };

const CheckItem = ({ label, done, note }) => (
  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
    <div style={{ width: 20, height: 20, borderRadius: '50%', background: done ? '#dcfce7' : '#fee2e2', border: `2px solid ${done?G:'#fca5a5'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
      {done ? <span style={{ fontSize: 11, color: G, fontWeight: 800 }}>✓</span> : <span style={{ fontSize: 11, color: '#dc2626', fontWeight: 800 }}>✗</span>}
    </div>
    <div>
      <div style={{ fontSize: 13, fontWeight: 600, color: done ? '#374151' : '#6b7280' }}>{label}</div>
      {note && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>{note}</div>}
    </div>
  </div>
);

export default function ProjectClosurePage({ embedded = false, externalProject = null }) {
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [costData, setCostData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [closureData, setClosureData] = useState({ remarks: '', final_completion_pct: 100, client_signoff: false, all_invoices_paid: false, final_report_ready: false });
  const [submitting, setSubmitting] = useState(false);
  const [existingClosure, setExistingClosure] = useState(null);

  useEffect(() => {
    getProjectsAPI({ limit: 100 }).then(r => setProjects(r.data.data||[])).catch(()=>{});
  }, []);

  useEffect(() => {
    if (externalProject?.id && externalProject.id !== selectedProject?.id) loadProject(externalProject);
  }, [externalProject?.id]);

  const loadProject = async (proj) => {
    setSelectedProject(proj);
    setLoading(true);
    try {
      const [costR, closureR] = await Promise.allSettled([
        getCostControlAPI(proj.id),
        api.get(`/projects/${proj.id}/closure`)
      ]);
      if (costR.status === 'fulfilled') setCostData(costR.value.data.data);
      if (closureR.status === 'fulfilled' && closureR.value.data.data) setExistingClosure(closureR.value.data.data);
      else setExistingClosure(null);
    } finally { setLoading(false); }
  };

  const handleClose = async () => {
    if (!selectedProject) return;
    if (!window.confirm(`Confirm closure of project "${selectedProject.project_name}"? This action is irreversible.`)) return;
    setSubmitting(true);
    try {
      await saveProjectClosureAPI(selectedProject.id, { lessons_learned: closureData.remarks, closure_date: new Date().toISOString().slice(0,10) });
      await closeProjectAPI(selectedProject.id);
      toast.success('Project closed successfully');
      const proj = { ...selectedProject, status: 'completed' };
      setSelectedProject(proj);
      setProjects(prev => prev.map(p => p.id === proj.id ? proj : p));
      loadProject(proj);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Failed to close project');
    } finally { setSubmitting(false); }
  };

  const p = selectedProject;
  const checks = p && costData ? [
    { label: 'Project has approved budget (quotation accepted)', done: !!p.accepted_quotation_id || p.status==='active'||p.status==='completed', note: 'Quotation must be accepted before closure' },
    { label: 'All budget categories within forecast', done: (costData.utilization_pct||0) <= 110, note: `Current utilization: ${fmt(costData.utilization_pct)}%` },
    { label: 'At least one progress log recorded', done: (p.total_logs||0) > 0, note: 'Daily execution log required' },
    { label: 'Client sign-off confirmed', done: closureData.client_signoff, note: 'Toggle checkbox below' },
    { label: 'All invoices paid / reconciled', done: closureData.all_invoices_paid, note: `Unpaid: AED ${fmt(costData.unpaid_expenses)}` },
    { label: 'Final report prepared', done: closureData.final_report_ready, note: 'Generate from Project Reports page' },
  ] : [];

  const readyToClose = p && checks.length > 0 && checks.filter(c=>c.done).length >= 4 && p.status==='active';

  return (
    <div style={{ display: 'flex', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>
      {!embedded && (
      <div style={{ width: 280, background: 'white', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: '#1e293b' }}>Project Closure</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Verify & close completed projects</div>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
          {projects.map(proj => (
            <div key={proj.id} onClick={() => loadProject(proj)}
              style={{ padding: '10px 12px', borderRadius: 8, cursor: 'pointer', marginBottom: 4, background: selectedProject?.id===proj.id?'#f0fdf4':'transparent', border: selectedProject?.id===proj.id?`1px solid #bbf7d0`:'1px solid transparent' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>{proj.project_number}</div>
                <span style={{ fontSize: 10, fontWeight: 700, color: statusColors[proj.status]||'#94a3b8', textTransform: 'uppercase' }}>{proj.status}</span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2, lineHeight: 1.3 }}>{proj.project_name}</div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Main content */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {!selectedProject ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 10 }}>
            <Lock size={40} color="#cbd5e1" />
            <div style={{ color: '#94a3b8' }}>Select a project to begin closure process</div>
          </div>
        ) : loading ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>Loading project data...</div>
        ) : (
          <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
            {/* Header */}
            <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 20, marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 18, color: '#1e293b' }}>{p.project_number} — {p.project_name}</div>
                  <div style={{ color: '#64748b', fontSize: 13, marginTop: 2 }}>{p.client_name} | {p.project_location}</div>
                  <div style={{ marginTop: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: statusColors[p.status], background: statusColors[p.status]+'20', padding: '3px 10px', borderRadius: 20, textTransform: 'uppercase' }}>{p.status}</span>
                  </div>
                </div>
                {existingClosure ? (
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 16px', textAlign: 'center' }}>
                    <CheckSquare size={24} color={G} />
                    <div style={{ fontSize: 12, fontWeight: 700, color: G, marginTop: 4 }}>Project Closed</div>
                    <div style={{ fontSize: 11, color: '#64748b' }}>{existingClosure.closure_date ? new Date(existingClosure.closure_date).toLocaleDateString() : ''}</div>
                  </div>
                ) : p.status !== 'active' ? (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 16px' }}>
                    <div style={{ fontSize: 12, color: '#dc2626', fontWeight: 600 }}>Project must be "active"<br/>to initiate closure</div>
                  </div>
                ) : null}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {/* Closure Checklist */}
              <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 20 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', marginBottom: 14 }}>Closure Checklist</div>
                {checks.map((c,i) => <CheckItem key={i} {...c} />)}
                <div style={{ marginTop: 14, padding: '10px 14px', background: '#f8fafc', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>Checklist Progress</span>
                  <span style={{ fontWeight: 800, color: readyToClose?G:A }}>{checks.filter(c=>c.done).length}/{checks.length} complete</span>
                </div>
              </div>

              {/* Financial Summary */}
              <div>
                {costData && (
                  <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 20, marginBottom: 16 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', marginBottom: 12 }}>Final Financial Summary</div>
                    {[
                      ['Approved Budget', costData.approved_budget, '#374151'],
                      ['Total Actual Cost', costData.actual?.total_cost, '#dc2626'],
                      ['Remaining Budget', costData.remaining_budget, costData.remaining_budget>=0?G:'#dc2626'],
                      ['Paid Expenses', costData.paid_expenses, G],
                      ['Unpaid / Outstanding', costData.unpaid_expenses, A],
                      ['Final Profit / Loss', costData.actual_profit, costData.actual_profit>=0?G:'#dc2626'],
                    ].map(([lbl, val, clr]) => (
                      <div key={lbl} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                        <span style={{ color: '#64748b' }}>{lbl}</span>
                        <span style={{ fontWeight: 700, color: clr }}>{val<0?'-':''}AED {fmt(Math.abs(val))}</span>
                      </div>
                    ))}
                    <div style={{ marginTop: 10, background: '#f8fafc', borderRadius: 8, padding: '8px 12px', display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>Profit Margin</span>
                      <span style={{ fontWeight: 800, color: costData.actual_profit>=0?G:'#dc2626' }}>{fmt(costData.profit_pct)}%</span>
                    </div>
                  </div>
                )}

                {/* Closure Form */}
                {!existingClosure && p.status === 'active' && (
                  <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 20 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', marginBottom: 12 }}>Closure Confirmation</div>
                    <div style={{ marginBottom: 12 }}>
                      <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Final Completion %</label>
                      <input type="number" min="0" max="100" value={closureData.final_completion_pct} onChange={e=>setClosureData(p=>({...p,final_completion_pct:e.target.value}))}
                        style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: 7, padding: '8px 12px', fontSize: 13, boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ marginBottom: 12 }}>
                      <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Closure Remarks</label>
                      <textarea value={closureData.remarks} onChange={e=>setClosureData(p=>({...p,remarks:e.target.value}))} rows={3}
                        placeholder="Project completion notes, issues, lessons learned..."
                        style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: 7, padding: '8px 12px', fontSize: 13, resize: 'vertical', boxSizing: 'border-box' }} />
                    </div>
                    {[
                      ['client_signoff', 'Client sign-off received'],
                      ['all_invoices_paid', 'All invoices paid / reconciled'],
                      ['final_report_ready', 'Final report prepared and filed'],
                    ].map(([key, lbl]) => (
                      <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '5px 0' }}>
                        <input type="checkbox" checked={closureData[key]} onChange={e=>setClosureData(p=>({...p,[key]:e.target.checked}))} />
                        <span style={{ fontSize: 13, color: '#374151' }}>{lbl}</span>
                      </label>
                    ))}
                    <button onClick={handleClose} disabled={submitting || !readyToClose}
                      style={{ marginTop: 16, width: '100%', padding: '10px', borderRadius: 8, border: 'none', cursor: readyToClose&&!submitting?'pointer':'not-allowed', background: readyToClose?G:'#e2e8f0', color: readyToClose?'white':'#94a3b8', fontWeight: 700, fontSize: 14 }}>
                      {submitting ? 'Closing...' : 'Close Project'}
                    </button>
                    {!readyToClose && <div style={{ fontSize: 11, color: A, textAlign: 'center', marginTop: 6 }}>Complete at least 4 checklist items to enable closure</div>}
                  </div>
                )}
              </div>
            </div>

            {/* Existing closure record */}
            {existingClosure && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: 20, marginTop: 16 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: G, marginBottom: 12 }}>Closure Record</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, fontSize: 13 }}>
                  <div><span style={{ color: '#64748b' }}>Closed by: </span><strong>{existingClosure.closed_by_name||'—'}</strong></div>
                  <div><span style={{ color: '#64748b' }}>Closure date: </span><strong>{existingClosure.closure_date?new Date(existingClosure.closure_date).toLocaleDateString():'—'}</strong></div>
                  <div><span style={{ color: '#64748b' }}>Completion: </span><strong>{existingClosure.final_completion_pct}%</strong></div>
                </div>
                {existingClosure.remarks && <div style={{ marginTop: 10, fontSize: 13, color: '#374151', background: 'white', borderRadius: 7, padding: 12 }}>{existingClosure.remarks}</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
