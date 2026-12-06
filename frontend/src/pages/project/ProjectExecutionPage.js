import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { LayoutDashboard, Calendar, TrendingUp, Users, DollarSign, Clock, Plus, X, AlertTriangle, CheckCircle2, ChevronRight, Edit2, Trash2 } from 'lucide-react';
import { getProjectsAPI, saveProgressLogAPI, updateProgressLogAPI, deleteProgressLogAPI, getProgressLogsAPI, getAllocationsAPI } from '../../api/project';
import { getCompanySettingsAPI } from '../../api/master';

const G = '#15803d'; const A = '#d97706'; const R = '#dc2626'; const B = '#2563eb';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtK = (n) => { const v = Number(n||0); return v >= 1000 ? (v/1000).toFixed(1)+'K' : v.toFixed(0); };

const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

const StatusBadge = ({ s }) => {
  const cfg = { estimation:['#6b7280','#f9fafb'], quotation:[B,'#eff6ff'], active:[G,'#f0fdf4'], on_hold:[A,'#fffbeb'], completed:['#374151','#f3f4f6'], cancelled:[R,'#fef2f2'] };
  const [c, bg] = cfg[s] || ['#6b7280','#f9fafb'];
  return <span style={{ background: bg, color: c, border: `1px solid ${c}30`, padding: '2px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>{s?.replace('_',' ')}</span>;
};

const Input = ({ label, ...p }) => (
  <div style={{ marginBottom: 12 }}>
    {label && <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>{label}</div>}
    <input style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, boxSizing: 'border-box' }} {...p} />
  </div>
);

const Textarea = ({ label, ...p }) => (
  <div style={{ marginBottom: 12 }}>
    {label && <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>{label}</div>}
    <textarea style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} rows={3} {...p} />
  </div>
);

export default function ProjectExecutionPage({ embedded = false, externalProject = null }) {
  const [projects, setProjects]           = useState([]);
  const [selected, setSelected]           = useState(null);
  const [progressLogs, setProgressLogs]   = useState([]);
  const [loading, setLoading]             = useState(false);
  const [logForm, setLogForm]             = useState({ log_date: localDate(), completion_percentage: 0 });
  const [showLogForm, setShowLogForm]     = useState(false);
  const [allocatedWorkers, setAllocatedWorkers] = useState([]);
  const [allocLoading, setAllocLoading]   = useState(false);
  const [masterRates, setMasterRates]     = useState({});
  const [editingLogId, setEditingLogId]   = useState(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try { const r = await getProjectsAPI({ status: 'active', limit: 100 }); setProjects(r.data.data||[]); }
    catch { } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadProjects(); }, [loadProjects]);
  useEffect(() => { getCompanySettingsAPI().then(r => setMasterRates(r.data.data || {})).catch(() => {}); }, []);

  const selectProject = async (p) => {
    setSelected(p);
    try {
      const r = await getProgressLogsAPI(p.id, { limit: 100 });
      setProgressLogs(r.data.data||[]);
    } catch { }
  };

  useEffect(() => {
    if (!showLogForm || !selected?.id || !logForm.log_date) { setAllocatedWorkers([]); return; }
    setAllocLoading(true);
    getAllocationsAPI({ date: logForm.log_date, project_id: selected.id, limit: 100 })
      .then(r => setAllocatedWorkers(r.data.data || []))
      .catch(() => setAllocatedWorkers([]))
      .finally(() => setAllocLoading(false));
  }, [showLogForm, selected?.id, logForm.log_date]);

  const dailyLabourCost = allocatedWorkers.reduce((s, a) => s + parseFloat(a.calculated_cost||0), 0);

  const handleSaveLog = async () => {
    if (!logForm.log_date) return toast.error('Log date required');
    try {
      const deployed = allocatedWorkers.map(a => ({
        employee_id:   a.employee_id,
        employee_name: a.employee_name,
        hours:         parseFloat(a.working_hours) + parseFloat(a.overtime_hours) * 1.5,
        daily_rate:    parseFloat(a.hourly_rate) * 8,
      }));
      if (editingLogId) {
        await updateProgressLogAPI(selected.id, editingLogId, { ...logForm, deployed_employees: deployed });
        toast.success('Progress log updated');
      } else {
        await saveProgressLogAPI(selected.id, { ...logForm, deployed_employees: deployed });
        toast.success('Progress log saved');
      }
      setShowLogForm(false);
      setEditingLogId(null);
      setLogForm({ log_date: localDate(), completion_percentage: 0 });
      setAllocatedWorkers([]);
      const r = await getProgressLogsAPI(selected.id, { limit: 100 });
      setProgressLogs(r.data.data||[]);
      await loadProjects();
    } catch (e) { toast.error(e?.response?.data?.message||'Failed'); }
  };

  const handleEditLog = (log) => {
    setEditingLogId(log.id);
    setLogForm({
      log_date:              log.log_date,
      completion_percentage: log.completion_percentage,
      planned_activities:    log.planned_activities || '',
      completed_activities:  log.completed_activities || '',
      delays:                log.delays || '',
      delay_reasons:         log.delay_reasons || '',
      material_shortages:    log.material_shortages || '',
      site_issues:           log.site_issues || '',
      safety_observations:   log.safety_observations || '',
      tomorrows_plan:        log.tomorrows_plan || '',
      supervisor_comments:   log.supervisor_comments || '',
    });
    setShowLogForm(true);
  };

  const handleDeleteLog = async (log) => {
    if (!window.confirm(`Delete progress log for ${log.log_date}? This cannot be undone.`)) return;
    try {
      await deleteProgressLogAPI(selected.id, log.id);
      toast.success('Progress log deleted');
      const r = await getProgressLogsAPI(selected.id, { limit: 100 });
      setProgressLogs(r.data.data||[]);
      await loadProjects();
    } catch (e) { toast.error(e?.response?.data?.message||'Failed to delete'); }
  };

  const closeModal = () => { setShowLogForm(false); setEditingLogId(null); setAllocatedWorkers([]); setLogForm({ log_date: localDate(), completion_percentage: 0 }); };

  useEffect(() => {
    if (externalProject?.id && externalProject.id !== selected?.id) selectProject(externalProject);
  }, [externalProject?.id]);

  // ── Derived metrics ──
  const latestLog       = progressLogs[0];
  const pct             = parseFloat(latestLog?.completion_percentage || selected?.completion_percentage || 0);
  const approvedBudget  = parseFloat(selected?.approved_budget || selected?.quotation_value || 0);
  const totalWorkDays   = parseInt(selected?.total_working_days || 0);
  const hrsPerDay       = parseFloat(selected?.working_hours_per_day || 8);

  // Master cost rates for food + accommodation
  const foodRatePerDay     = parseFloat(masterRates?.food_rate_per_person_per_day || 0);
  const accomMonthly       = parseFloat(masterRates?.accommodation_monthly_total || 0);
  const accomHeadcount     = Math.max(parseFloat(masterRates?.accommodation_total_headcount || 1), 1);
  const accomRatePerPersonDay = accomMonthly / accomHeadcount / 30;
  const hasMasterRates     = foodRatePerDay > 0 || accomRatePerPersonDay > 0;

  // Build cumulative view: oldest→newest to accumulate all costs, then reverse for display
  const logsWithMeta = (() => {
    const asc = [...progressLogs].reverse();
    let cumCost = 0;
    return asc.map((log, idx) => {
      const labourCost = parseFloat(log.daily_labour_cost || 0);
      const workers    = parseInt(log.manpower_deployed || (log.deployed_employees?.length || 0));
      const foodCost   = workers * foodRatePerDay;
      const accomCost  = workers * accomRatePerPersonDay;
      const dayTotal   = labourCost + foodCost + accomCost;
      cumCost += dayTotal;
      return { ...log, dayNumber: idx + 1, cumCost, labourCost, foodCost, accomCost, dayTotal };
    }).reverse();
  })();

  const totalProjectCost  = logsWithMeta[0]?.cumCost || 0;
  const daysLogged        = progressLogs.length;
  const budgetRemaining   = approvedBudget - totalProjectCost;
  const budgetBurnPct     = approvedBudget > 0 ? Math.min((totalProjectCost / approvedBudget) * 100, 100) : 0;
  const daysUsedPct       = totalWorkDays  > 0 ? Math.min((daysLogged / totalWorkDays) * 100, 100) : 0;
  const daysRemaining     = totalWorkDays  > 0 ? Math.max(0, totalWorkDays - daysLogged) : null;

  const calDaysLeft = (() => {
    if (!selected?.estimated_end_date) return null;
    return Math.ceil((new Date(selected.estimated_end_date) - new Date()) / 86400000);
  })();

  return (
    <div style={{ display: 'flex', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>

      {/* ── Sidebar (standalone mode only) ── */}
      {!embedded && (
        <div style={{ width: 260, background: 'white', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '16px 14px 12px', borderBottom: '1px solid #e2e8f0' }}>
            <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>Active Projects</span>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
            {loading ? <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 13 }}>Loading...</div>
            : projects.length === 0 ? <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 13 }}>No active projects</div>
            : projects.map(p => {
              const p2 = parseFloat(p.completion_percentage)||0;
              return (
                <div key={p.id} onClick={() => selectProject(p)} style={{ padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', background: selected?.id === p.id ? '#f0fdf4' : 'white', borderLeft: selected?.id === p.id ? `3px solid ${G}` : '3px solid transparent' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: G, marginBottom: 2 }}>{p.project_number}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', lineHeight: 1.3 }}>{p.project_name}</div>
                  <div style={{ fontSize: 11, color: '#64748b', margin: '2px 0' }}>{p.customer_name}</div>
                  <div style={{ background: '#e2e8f0', borderRadius: 10, height: 5, marginTop: 6 }}>
                    <div style={{ background: p2 >= 100 ? G : p2 >= 75 ? A : B, borderRadius: 10, height: '100%', width: `${Math.min(p2,100)}%` }} />
                  </div>
                  <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>{p2}% complete</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Main area ── */}
      {!selected ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
          <LayoutDashboard size={48} color="#cbd5e1" />
          <div style={{ color: '#94a3b8', fontSize: 15 }}>Select an active project to view execution details</div>
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

          {/* ── Header ── */}
          <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: '#1e293b' }}>{selected.project_name}</span>
                <StatusBadge s={selected.status} />
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{selected.project_number} · {selected.customer_name} · {selected.site_location}</div>
            </div>
            <button onClick={() => { setShowLogForm(true); setLogForm({ log_date: localDate(), completion_percentage: parseFloat(pct)||0 }); }}
              style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '8px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
              <Plus size={14} /> Add Progress Log
            </button>
          </div>

          {/* ── Scrollable body ── */}
          <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>

            {/* ── KPI cards ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginBottom: 14 }}>

              {/* Work Completion */}
              <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 }}>Work Progress</div>
                  <TrendingUp size={15} color={pct >= 100 ? G : pct >= 75 ? A : B} />
                </div>
                <div style={{ fontSize: 24, fontWeight: 900, color: pct >= 100 ? G : pct >= 75 ? A : B, lineHeight: 1 }}>{pct}%</div>
                <div style={{ background: '#f1f5f9', borderRadius: 6, height: 6, marginTop: 8, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(pct, 100)}%`, height: '100%', background: `linear-gradient(90deg, ${pct >= 100 ? G : pct >= 75 ? A : B}, ${pct >= 100 ? '#22c55e' : pct >= 75 ? '#fbbf24' : '#60a5fa'})`, borderRadius: 6, transition: 'width 0.5s' }} />
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4 }}>Overall project completion</div>
              </div>

              {/* Total Cost vs Budget */}
              <div style={{ background: 'white', borderRadius: 10, border: `1px solid ${budgetBurnPct > 90 ? '#fecaca' : '#e2e8f0'}`, padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 }}>Total Cost</div>
                  <DollarSign size={15} color={budgetBurnPct > 90 ? R : G} />
                </div>
                <div style={{ fontSize: 20, fontWeight: 900, color: budgetBurnPct > 90 ? R : '#1e293b', lineHeight: 1 }}>AED {fmtK(totalProjectCost)}</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>of AED {fmtK(approvedBudget)} budget</div>
                <div style={{ background: '#f1f5f9', borderRadius: 6, height: 6, marginTop: 8, overflow: 'hidden' }}>
                  <div style={{ width: `${budgetBurnPct}%`, height: '100%', background: budgetBurnPct > 90 ? R : budgetBurnPct > 60 ? A : G, borderRadius: 6, transition: 'width 0.5s' }} />
                </div>
                <div style={{ fontSize: 10, color: budgetRemaining < 0 ? R : '#94a3b8', marginTop: 4, fontWeight: budgetRemaining < 0 ? 700 : 400 }}>
                  {budgetRemaining < 0 ? `⚠ Over budget by AED ${fmt(Math.abs(budgetRemaining))}` : `AED ${fmtK(budgetRemaining)} remaining`}
                </div>
              </div>

              {/* Working Days */}
              <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 }}>Working Days</div>
                  <Calendar size={15} color={B} />
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <div style={{ fontSize: 24, fontWeight: 900, color: B, lineHeight: 1 }}>{daysLogged}</div>
                  <div style={{ fontSize: 13, color: '#94a3b8' }}>of {totalWorkDays || '—'}</div>
                </div>
                <div style={{ background: '#f1f5f9', borderRadius: 6, height: 6, marginTop: 8, overflow: 'hidden' }}>
                  <div style={{ width: `${daysUsedPct}%`, height: '100%', background: B, borderRadius: 6, transition: 'width 0.5s' }} />
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4 }}>
                  {daysRemaining !== null ? `${daysRemaining} working days remaining` : `${hrsPerDay}h per day schedule`}
                </div>
              </div>

              {/* Calendar countdown */}
              <div style={{ background: calDaysLeft !== null && calDaysLeft < 0 ? '#fef2f2' : 'white', borderRadius: 10, border: `1px solid ${calDaysLeft !== null && calDaysLeft < 0 ? '#fecaca' : '#e2e8f0'}`, padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 }}>Deadline</div>
                  <Clock size={15} color={calDaysLeft !== null && calDaysLeft < 0 ? R : A} />
                </div>
                <div style={{ fontSize: 24, fontWeight: 900, color: calDaysLeft !== null && calDaysLeft < 0 ? R : calDaysLeft !== null && calDaysLeft <= 7 ? A : '#1e293b', lineHeight: 1 }}>
                  {calDaysLeft !== null ? `${calDaysLeft < 0 ? Math.abs(calDaysLeft) : calDaysLeft}d` : '—'}
                </div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                  {calDaysLeft !== null && calDaysLeft < 0 ? 'Overdue' : 'until deadline'}
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 6 }}>End: {selected.estimated_end_date?.slice(0,10)||'Not set'}</div>
              </div>
            </div>

            {/* ── Budget Burn Bar ── */}
            <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: '16px 20px', marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Budget vs Labour Cost</div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  <span style={{ color: budgetBurnPct > 90 ? R : G, fontWeight: 700 }}>{budgetBurnPct.toFixed(1)}%</span> consumed
                </div>
              </div>

              {/* Stacked bar */}
              <div style={{ background: '#f1f5f9', borderRadius: 8, height: 20, overflow: 'hidden', display: 'flex', marginBottom: 10 }}>
                {budgetBurnPct > 0 && (
                  <div style={{ width: `${budgetBurnPct}%`, height: '100%', background: budgetBurnPct > 90 ? R : budgetBurnPct > 60 ? A : G, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'width 0.5s', minWidth: budgetBurnPct > 10 ? 0 : 'none' }}>
                    {budgetBurnPct > 12 && <span style={{ fontSize: 10, color: 'white', fontWeight: 700 }}>AED {fmtK(totalProjectCost)}</span>}
                  </div>
                )}
              </div>

              {/* Three stat boxes */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <div style={{ background: '#f0fdf4', borderRadius: 8, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: 3 }}>Approved Budget</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: G }}>AED {fmt(approvedBudget)}</div>
                  <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>from quotation</div>
                </div>
                <div style={{ background: budgetBurnPct > 90 ? '#fef2f2' : '#fff7ed', borderRadius: 8, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: 3 }}>Total Cost to Date</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: budgetBurnPct > 90 ? R : A }}>AED {fmt(totalProjectCost)}</div>
                  {hasMasterRates && daysLogged > 0 && (() => {
                    const totalLabour = logsWithMeta.reduce((s, l) => s + (l.labourCost||0), 0);
                    const totalFood   = logsWithMeta.reduce((s, l) => s + (l.foodCost||0), 0);
                    const totalAccom  = logsWithMeta.reduce((s, l) => s + (l.accomCost||0), 0);
                    return (
                      <div style={{ marginTop: 4 }}>
                        {totalLabour > 0 && <div style={{ fontSize: 9, color: '#64748b' }}>Labour: AED {fmtK(totalLabour)}</div>}
                        {totalFood > 0   && <div style={{ fontSize: 9, color: '#64748b' }}>Food: AED {fmtK(totalFood)}</div>}
                        {totalAccom > 0  && <div style={{ fontSize: 9, color: '#64748b' }}>Accom: AED {fmtK(totalAccom)}</div>}
                      </div>
                    );
                  })()}
                </div>
                <div style={{ background: budgetRemaining < 0 ? '#fef2f2' : '#f8fafc', borderRadius: 8, padding: '10px 12px' }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: 3 }}>Remaining Budget</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: budgetRemaining < 0 ? R : '#1e293b' }}>AED {fmt(budgetRemaining)}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{(100 - budgetBurnPct).toFixed(1)}% left</div>
                </div>
              </div>

              {/* Days burn bar (secondary) */}
              {totalWorkDays > 0 && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #f1f5f9' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748b', marginBottom: 6 }}>
                    <span style={{ fontWeight: 600, color: '#374151' }}>Days Logged vs Scheduled</span>
                    <span><strong style={{ color: B }}>{daysLogged} of {totalWorkDays} days</strong> used ({daysUsedPct.toFixed(0)}%)</span>
                  </div>
                  <div style={{ background: '#f1f5f9', borderRadius: 6, height: 10, overflow: 'hidden', display: 'flex' }}>
                    <div style={{ width: `${daysUsedPct}%`, height: '100%', background: B, borderRadius: 6, transition: 'width 0.5s' }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#94a3b8', marginTop: 4 }}>
                    <span>Start: {selected.actual_start_date?.slice(0,10) || selected.planned_start_date?.slice(0,10) || '—'}</span>
                    {daysRemaining !== null && <span style={{ color: daysRemaining === 0 ? R : '#94a3b8' }}>{daysRemaining} day{daysRemaining !== 1 ? 's' : ''} to go</span>}
                    <span>Target: {selected.estimated_end_date?.slice(0,10) || '—'}</span>
                  </div>
                </div>
              )}
            </div>

            {/* ── Daily Log Timeline ── */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>Daily Progress Log</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>{daysLogged} entr{daysLogged !== 1 ? 'ies' : 'y'} · most recent first</div>
            </div>

            {logsWithMeta.length === 0 ? (
              <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 40, textAlign: 'center' }}>
                <Calendar size={40} color="#cbd5e1" style={{ display: 'block', margin: '0 auto 12px' }} />
                <div style={{ fontSize: 15, fontWeight: 700, color: '#475569', marginBottom: 6 }}>No progress logs yet</div>
                <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 20, lineHeight: 1.6 }}>
                  Add your first daily log to start tracking manpower, cost, and progress for this project.
                </div>
                <button onClick={() => { setShowLogForm(true); setLogForm({ log_date: localDate(), completion_percentage: 0 }); }}
                  style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '9px 20px', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>
                  <Plus size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} /> Add First Log
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {logsWithMeta.map((log) => {
                  const dayCost = parseFloat(log.daily_labour_cost || 0);
                  const workers = parseInt(log.manpower_deployed || (log.deployed_employees?.length || 0));
                  return (
                    <div key={log.id} style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>

                      {/* Log header row */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap' }}>
                        {/* Day number chip */}
                        <div style={{ background: B, color: 'white', borderRadius: 8, padding: '4px 10px', fontSize: 11, fontWeight: 800, flexShrink: 0 }}>
                          Day {log.dayNumber}
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>{log.log_date}</span>

                        {/* Completion % */}
                        <span style={{ background: parseFloat(log.completion_percentage) >= 100 ? '#f0fdf4' : '#eff6ff', color: parseFloat(log.completion_percentage) >= 100 ? G : B, padding: '2px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
                          {log.completion_percentage}% complete
                        </span>

                        {/* Workers */}
                        <span style={{ background: '#f8fafc', color: '#374151', padding: '2px 10px', borderRadius: 20, fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Users size={11} /> {workers} worker{workers !== 1 ? 's' : ''}
                        </span>

                        {/* Daily labour cost */}
                        {dayCost > 0 && (
                          <span style={{ background: '#fffbeb', color: '#92400e', padding: '2px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
                            AED {fmt(dayCost)} labour
                          </span>
                        )}
                        {/* Food cost */}
                        {log.foodCost > 0 && (
                          <span style={{ background: '#f0fdf4', color: '#15803d', padding: '2px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                            🍽 AED {fmt(log.foodCost)} food
                          </span>
                        )}
                        {/* Accommodation cost */}
                        {log.accomCost > 0 && (
                          <span style={{ background: '#f5f3ff', color: '#7c3aed', padding: '2px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600 }}>
                            🏠 AED {fmt(log.accomCost)} accom
                          </span>
                        )}

                        {/* Spacer */}
                        <div style={{ flex: 1 }} />

                        {/* Cumulative total cost so far */}
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontSize: 10, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 }}>Cumulative total</div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: log.cumCost > approvedBudget * 0.9 ? R : '#1e293b' }}>AED {fmt(log.cumCost)}</div>
                          {hasMasterRates && log.dayTotal > dayCost && (
                            <div style={{ fontSize: 9, color: '#94a3b8', marginTop: 1 }}>day total: AED {fmt(log.dayTotal)}</div>
                          )}
                        </div>

                        <span style={{ fontSize: 11, color: '#94a3b8', flexShrink: 0 }}>by {log.submitted_by_name}</span>
                        <button onClick={() => handleEditLog(log)} title="Edit log"
                          style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 6, padding: '4px 7px', cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                          <Edit2 size={13} color="#2563eb" />
                        </button>
                        <button onClick={() => handleDeleteLog(log)} title="Delete log"
                          style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '4px 7px', cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                          <Trash2 size={13} color="#dc2626" />
                        </button>
                      </div>

                      {/* Worker pills */}
                      {log.deployed_employees?.length > 0 && (
                        <div style={{ padding: '8px 16px', background: '#f8fafc', borderBottom: '1px solid #f1f5f9', display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginRight: 4 }}>Workers:</span>
                          {log.deployed_employees.map(e => (
                            <span key={e.employee_id} style={{ background: 'white', border: '1px solid #e2e8f0', color: '#374151', padding: '2px 8px', borderRadius: 20, fontSize: 11 }}>
                              {e.employee_name}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Log body */}
                      {(log.completed_activities || log.planned_activities || log.site_issues || log.delays || log.tomorrows_plan || log.supervisor_comments) && (
                        <div style={{ padding: '10px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {log.planned_activities && (
                            <div style={{ fontSize: 12, color: '#374151' }}>
                              <span style={{ fontWeight: 700, color: '#64748b', fontSize: 10, textTransform: 'uppercase', marginRight: 6 }}>Planned</span>
                              {log.planned_activities}
                            </div>
                          )}
                          {log.completed_activities && (
                            <div style={{ fontSize: 12, color: '#374151', display: 'flex', gap: 6 }}>
                              <CheckCircle2 size={13} color={G} style={{ flexShrink: 0, marginTop: 1 }} />
                              <span><strong style={{ color: G }}>Done:</strong> {log.completed_activities}</span>
                            </div>
                          )}
                          {(log.site_issues || log.delays) && (
                            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, padding: '6px 10px', fontSize: 12, color: '#dc2626', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                              <span>{log.site_issues || log.delays}</span>
                            </div>
                          )}
                          {log.tomorrows_plan && (
                            <div style={{ fontSize: 12, color: '#374151', display: 'flex', gap: 6 }}>
                              <ChevronRight size={13} color={B} style={{ flexShrink: 0, marginTop: 1 }} />
                              <span><strong style={{ color: B }}>Tomorrow:</strong> {log.tomorrows_plan}</span>
                            </div>
                          )}
                          {log.supervisor_comments && (
                            <div style={{ background: '#f8fafc', borderRadius: 6, padding: '6px 10px', fontSize: 12, color: '#374151' }}>
                              💬 {log.supervisor_comments}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Mini progress bar at bottom */}
                      <div style={{ height: 4, background: '#f1f5f9', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(parseFloat(log.completion_percentage), 100)}%`, height: '100%', background: parseFloat(log.completion_percentage) >= 100 ? G : B }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Daily Progress Log Modal ── */}
      {showLogForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 50, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20, overflowY: 'auto' }}>
          <div style={{ background: 'white', borderRadius: 14, width: '100%', maxWidth: 820, margin: '20px auto', display: 'flex', flexDirection: 'column', maxHeight: '92vh' }}>

            <div style={{ padding: '18px 24px 14px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b' }}>{editingLogId ? 'Edit Progress Log' : 'Daily Progress Report'}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{selected?.project_number} — {selected?.project_name}</div>
              </div>
              <button onClick={closeModal} style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, padding: '6px 10px', cursor: 'pointer' }}><X size={16} /></button>
            </div>

            <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

              {/* LEFT: Form */}
              <div style={{ flex: 1, padding: 20, overflowY: 'auto', borderRight: '1px solid #e2e8f0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 4 }}>
                  <Input label="Date *" type="date" value={logForm.log_date} onChange={e=>setLogForm(f=>({...f,log_date:e.target.value}))} />
                  <Input label="Completion %" type="number" min="0" max="100" value={logForm.completion_percentage} onChange={e=>setLogForm(f=>({...f,completion_percentage:e.target.value}))} />
                </div>
                <Textarea label="Planned Activities" placeholder="What was planned for today" value={logForm.planned_activities||''} onChange={e=>setLogForm(f=>({...f,planned_activities:e.target.value}))} rows={2} />
                <Textarea label="Completed Activities" placeholder="What was actually completed today" value={logForm.completed_activities||''} onChange={e=>setLogForm(f=>({...f,completed_activities:e.target.value}))} rows={2} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <Textarea label="Delays / Issues" value={logForm.delays||''} onChange={e=>setLogForm(f=>({...f,delays:e.target.value}))} rows={2} />
                  <Textarea label="Site Issues" value={logForm.site_issues||''} onChange={e=>setLogForm(f=>({...f,site_issues:e.target.value}))} rows={2} />
                  <Textarea label="Safety Observations" value={logForm.safety_observations||''} onChange={e=>setLogForm(f=>({...f,safety_observations:e.target.value}))} rows={2} />
                  <Textarea label="Material Shortages" value={logForm.material_shortages||''} onChange={e=>setLogForm(f=>({...f,material_shortages:e.target.value}))} rows={2} />
                </div>
                <Textarea label="Tomorrow's Planned Work" value={logForm.tomorrows_plan||''} onChange={e=>setLogForm(f=>({...f,tomorrows_plan:e.target.value}))} rows={2} />
                <Textarea label="Supervisor Comments" value={logForm.supervisor_comments||''} onChange={e=>setLogForm(f=>({...f,supervisor_comments:e.target.value}))} rows={2} />
              </div>

              {/* RIGHT: Workers from Manpower Allocation */}
              <div style={{ width: 300, display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                <div style={{ padding: '12px 16px', background: '#f0fdf4', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>Workers on Site</div>
                    <span style={{ background: G, color: 'white', borderRadius: 20, padding: '2px 10px', fontSize: 13, fontWeight: 800 }}>{allocatedWorkers.length}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: '#64748b' }}>Labour</span>
                      <span style={{ fontWeight: 700, color: G }}>AED {fmt(dailyLabourCost)}</span>
                    </div>
                    {foodRatePerDay > 0 && allocatedWorkers.length > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span style={{ color: '#64748b' }}>🍽 Food ({allocatedWorkers.length} × AED {fmt(foodRatePerDay)})</span>
                        <span style={{ fontWeight: 700, color: '#16a34a' }}>AED {fmt(allocatedWorkers.length * foodRatePerDay)}</span>
                      </div>
                    )}
                    {accomRatePerPersonDay > 0 && allocatedWorkers.length > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span style={{ color: '#64748b' }}>🏠 Accom ({allocatedWorkers.length} × AED {fmt(accomRatePerPersonDay)})</span>
                        <span style={{ fontWeight: 700, color: '#7c3aed' }}>AED {fmt(allocatedWorkers.length * accomRatePerPersonDay)}</span>
                      </div>
                    )}
                    {hasMasterRates && allocatedWorkers.length > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, borderTop: '1px solid #bbf7d0', paddingTop: 4, marginTop: 2 }}>
                        <span style={{ fontWeight: 700, color: '#1e293b' }}>Total Daily Cost</span>
                        <span style={{ fontWeight: 800, color: '#1e293b', fontSize: 13 }}>
                          AED {fmt(dailyLabourCost + allocatedWorkers.length * foodRatePerDay + allocatedWorkers.length * accomRatePerPersonDay)}
                        </span>
                      </div>
                    )}
                    {!hasMasterRates && (
                      <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>from Manpower tab · set food/accom rates in Settings</div>
                    )}
                  </div>
                </div>
                <div style={{ padding: '8px 12px', background: '#fffbeb', borderBottom: '1px solid #fde68a', flexShrink: 0 }}>
                  <div style={{ fontSize: 11, color: '#92400e', lineHeight: 1.4 }}>
                    Workers are auto-loaded from the <strong>Manpower</strong> tab. To change workers, update the Manpower assignment first.
                  </div>
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {allocLoading ? (
                    <div style={{ padding: 24, textAlign: 'center', color: '#94a3b8', fontSize: 12 }}>Loading workers…</div>
                  ) : allocatedWorkers.length === 0 ? (
                    <div style={{ padding: 20, textAlign: 'center' }}>
                      <Users size={32} color="#cbd5e1" style={{ display: 'block', margin: '8px auto 10px' }} />
                      <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.6 }}>
                        No workers allocated to this project on <strong>{logForm.log_date}</strong>.<br/>
                        Go to the <strong>Manpower</strong> tab → assign workers to this project.
                      </div>
                    </div>
                  ) : allocatedWorkers.map(a => (
                    <div key={a.id} style={{ padding: '10px 14px', borderBottom: '1px solid #f1f5f9' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>{a.employee_name}</div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>{a.designation}</div>
                          <div style={{ fontSize: 10, color: '#94a3b8' }}>{a.employee_code}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 11, color: '#374151' }}>
                            {a.working_hours}h{parseFloat(a.overtime_hours) > 0 ? ` + ${a.overtime_hours}h OT` : ''}
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: G }}>AED {fmt(a.calculated_cost)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ padding: '14px 24px', borderTop: '1px solid #e2e8f0', display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0 }}>
              <div style={{ flex: 1, fontSize: 12, color: '#64748b' }}>
                {allocatedWorkers.length > 0 ? (() => {
                  const modalFood  = allocatedWorkers.length * foodRatePerDay;
                  const modalAccom = allocatedWorkers.length * accomRatePerPersonDay;
                  const modalTotal = dailyLabourCost + modalFood + modalAccom;
                  return (
                    <span>
                      <strong style={{ color: '#1e293b' }}>{allocatedWorkers.length} workers</strong>
                      {' · Labour: '}<strong style={{ color: G }}>AED {fmt(dailyLabourCost)}</strong>
                      {modalFood > 0 && <span style={{ color: '#16a34a' }}>{' · Food: AED '}{fmt(modalFood)}</span>}
                      {modalAccom > 0 && <span style={{ color: '#7c3aed' }}>{' · Accom: AED '}{fmt(modalAccom)}</span>}
                      {hasMasterRates && <strong style={{ color: '#1e293b' }}>{' = AED '}{fmt(modalTotal)}</strong>}
                    </span>
                  );
                })()
                : <span style={{ color: '#94a3b8' }}>No workers allocated to this project today</span>}
              </div>
              <button onClick={handleSaveLog} style={{ background: G, color: 'white', border: 'none', borderRadius: 8, padding: '10px 24px', fontSize: 14, cursor: 'pointer', fontWeight: 700 }}>{editingLogId ? 'Update Log' : 'Save Log'}</button>
              <button onClick={closeModal} style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, padding: '10px 20px', fontSize: 14, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
