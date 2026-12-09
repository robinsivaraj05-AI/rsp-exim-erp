import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { TrendingUp, TrendingDown, AlertTriangle, CheckCircle, DollarSign, BarChart2, RefreshCw } from 'lucide-react';
import { getProjectsAPI, getCostControlAPI } from '../../api/project';

const G = '#15803d'; const O = '#ea580c'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (a, b) => b > 0 ? ((a/b)*100).toFixed(1)+'%' : '0%';

const alertStyles = { ok: { bg: '#f0fdf4', border: '#bbf7d0', color: G, icon: CheckCircle, label: 'On Budget' }, warning: { bg: '#fffbeb', border: '#fde68a', color: A, icon: AlertTriangle, label: '75% Budget Used' }, danger: { bg: '#fff7ed', border: '#fed7aa', color: O, icon: AlertTriangle, label: '90% Budget Used' }, critical: { bg: '#fef2f2', border: '#fecaca', color: '#dc2626', icon: AlertTriangle, label: 'Budget Exceeded!' } };

const CatRow = ({ label, estimated, actual, color }) => {
  const variance = parseFloat(estimated||0) - parseFloat(actual||0);
  const utilPct = estimated > 0 ? Math.min((actual/estimated)*100, 200) : 0;
  return (
    <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
      <td style={{ padding: '10px 14px', fontWeight: 500, color: '#374151' }}>{label}</td>
      <td style={{ padding: '10px 14px', textAlign: 'right' }}>AED {fmt(estimated)}</td>
      <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700 }}>AED {fmt(actual)}</td>
      <td style={{ padding: '10px 14px', textAlign: 'right', color: variance >= 0 ? G : '#dc2626', fontWeight: 700 }}>
        {variance >= 0 ? '+' : ''}{fmt(variance)}
      </td>
      <td style={{ padding: '10px 14px', width: 120 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ flex: 1, background: '#e2e8f0', borderRadius: 10, height: 8, overflow: 'hidden' }}>
            <div style={{ background: utilPct > 100 ? '#dc2626' : utilPct > 90 ? O : G, height: '100%', width: `${Math.min(utilPct, 100)}%`, borderRadius: 10 }} />
          </div>
          <span style={{ fontSize: 11, color: '#64748b', whiteSpace: 'nowrap' }}>{utilPct.toFixed(0)}%</span>
        </div>
      </td>
    </tr>
  );
};

export default function ProjectCostControlPage({ embedded = false, externalProject = null }) {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getProjectsAPI({ limit: 100 }).then(r => {
      const list = r.data.data||[];
      setProjects(list);
      // Keep the project chosen outside (the project list) once it is set
      if (list.length > 0 && !externalProject?.id) setSelectedProjectId((cur) => cur || list[0].id.toString());
    }).catch(()=>{});
  }, []);

  useEffect(() => {
    if (externalProject?.id) setSelectedProjectId(externalProject.id.toString());
  }, [externalProject?.id]);

  useEffect(() => {
    if (!selectedProjectId) return;
    setLoading(true);
    getCostControlAPI(selectedProjectId).then(r => { setData(r.data.data); })
      .catch(() => toast.error('Failed to load cost control data'))
      .finally(() => setLoading(false));
  }, [selectedProjectId]);

  if (!data && !loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', flexDirection: 'column', gap: 12, background: '#f1f5f9' }}>
      <BarChart2 size={48} color="#cbd5e1" />
      <div style={{ color: '#94a3b8' }}>Select a project to view cost control data</div>
      <select onChange={e=>setSelectedProjectId(e.target.value)} style={{ border: '1px solid #e2e8f0', borderRadius: 7, padding: '8px 14px', fontSize: 14, minWidth: 300, background: 'white' }}>
        <option value=''>-- Select Project --</option>
        {projects.map(p=><option key={p.id} value={p.id}>{p.project_number} — {p.project_name}</option>)}
      </select>
    </div>
  );

  const alert = data?.alert || 'ok';
  const alertCfg = alertStyles[alert];
  const AlertIcon = alertCfg.icon;
  const p = data?.project;
  const est = data?.estimated || {};
  const actual = data?.actual || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>
      {/* Header */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b' }}>Project Cost Control</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Estimated vs Actual cost comparison with real-time budget tracking</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <select value={selectedProjectId} onChange={e=>setSelectedProjectId(e.target.value)} style={{ border: '1px solid #e2e8f0', borderRadius: 7, padding: '8px 14px', fontSize: 13, background: 'white', minWidth: 280 }}>
            <option value=''>-- Select Project --</option>
            {projects.map(p=><option key={p.id} value={p.id}>{p.project_number} — {p.project_name}</option>)}
          </select>
          <button onClick={() => { if (selectedProjectId) { setLoading(true); getCostControlAPI(selectedProjectId).then(r=>setData(r.data.data)).finally(()=>setLoading(false)); }}} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 7, padding: '8px 12px', cursor: 'pointer' }}><RefreshCw size={15} /></button>
        </div>
      </div>

      {loading ? <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>Loading cost data...</div> : data && (
        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          {/* Alert Banner */}
          <div style={{ background: alertCfg.bg, border: `1px solid ${alertCfg.border}`, borderRadius: 10, padding: '12px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertIcon size={18} color={alertCfg.color} />
            <span style={{ fontWeight: 700, color: alertCfg.color }}>{alertCfg.label}</span>
            <span style={{ color: alertCfg.color, fontSize: 13 }}>— {fmt(data.utilization_pct)}% of approved budget utilized</span>
          </div>

          {/* Top KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14, marginBottom: 20 }}>
            {[
              ['Approved Budget', data.approved_budget, G, '100% = quota value'],
              ['Total Actual Cost', actual.total_cost, '#dc2626', `${fmt(data.utilization_pct)}% of budget`],
              ['Remaining Budget', data.remaining_budget, data.remaining_budget>=0?G:'#dc2626', 'Budget − Actual'],
              ['Paid Expenses', data.paid_expenses, '#374151', 'Confirmed payments'],
              ['Unpaid Expenses', data.unpaid_expenses, A, 'Outstanding commitments'],
              ['Actual Profit', data.actual_profit, data.actual_profit>=0?G:'#dc2626', `${fmt(data.profit_pct)}% margin`],
            ].map(([label, value, color, sub]) => (
              <div key={label} style={{ background: 'white', borderRadius: 10, padding: '14px 16px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>
                <div style={{ fontSize: 17, fontWeight: 800, color }}>{value < 0 ? '-' : ''}AED {fmt(Math.abs(value))}</div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{sub}</div>
              </div>
            ))}
          </div>

          {/* Budget Progress */}
          <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 20, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>Budget Utilization</span>
              <span style={{ fontWeight: 800, fontSize: 16, color: alertCfg.color }}>{fmt(data.utilization_pct)}%</span>
            </div>
            <div style={{ background: '#e2e8f0', borderRadius: 10, height: 18, overflow: 'hidden', position: 'relative' }}>
              <div style={{ background: `linear-gradient(90deg, ${G}, ${data.utilization_pct>100?'#dc2626':G})`, height: '100%', width: `${Math.min(data.utilization_pct,100)}%`, borderRadius: 10, transition: 'width 0.5s' }} />
              {[75, 90].map(threshold => (
                <div key={threshold} style={{ position: 'absolute', top: 0, bottom: 0, left: `${threshold}%`, width: 2, background: threshold===90?O:A, opacity: 0.7 }} />
              ))}
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 6, fontSize: 11 }}>
              <span style={{ color: A }}>⚠ 75% threshold</span>
              <span style={{ color: O }}>⚠ 90% threshold</span>
              <span style={{ color: '#dc2626' }}>🚨 100% = budget exceeded</span>
            </div>
          </div>

          {/* Category Comparison Table */}
          <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <div style={{ padding: '12px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: 14, color: '#1e293b' }}>
              Category-wise: Estimated vs Actual
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  {['Category','Estimated (AED)','Actual (AED)','Variance (AED)','Utilization'].map(h=>(
                    <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: '#64748b' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <CatRow label="Manpower" estimated={est.manpower} actual={actual.manpower} />
                <CatRow label="Transportation" estimated={est.transportation} actual={actual.transportation} />
                <CatRow label="Food & Meals" estimated={est.food} actual={actual.food} />
                <CatRow label="Accommodation" estimated={est.accommodation||0} actual={actual.accommodation} />
                <CatRow label="Materials" estimated={est.material} actual={actual.material} />
                <CatRow label="Equipment & Tools" estimated={est.equipment} actual={actual.equipment} />
                <CatRow label="Other Expenses" estimated={est.other} actual={actual.other} />
              </tbody>
              <tfoot>
                <tr style={{ background: '#f0fdf4', borderTop: '2px solid #bbf7d0' }}>
                  <td style={{ padding: '12px 14px', fontWeight: 800, fontSize: 14 }}>TOTAL</td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 700 }}>AED {fmt(est.total)}</td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800, color: '#dc2626' }}>AED {fmt(actual.total_cost)}</td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800, color: data.remaining_budget>=0?G:'#dc2626' }}>
                    {data.remaining_budget>=0?'+':''}{fmt(parseFloat(est.total||0)-parseFloat(actual.total_cost||0))}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <span style={{ fontWeight: 800, color: alertCfg.color }}>{fmt(data.utilization_pct)}%</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Expense by Category (actual) */}
          {data.expense_by_category?.length > 0 && (
            <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden', marginTop: 16 }}>
              <div style={{ padding: '12px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: 14, color: '#1e293b' }}>Actual Expense Details</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    {['Category','Total Amount','Paid','Outstanding'].map(h=>(
                      <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: '#64748b' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.expense_by_category.map(r => (
                    <tr key={r.expense_category} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '9px 14px', textTransform: 'capitalize', fontWeight: 500 }}>{r.expense_category?.replace('_',' ')}</td>
                      <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 700 }}>AED {fmt(r.cat_total)}</td>
                      <td style={{ padding: '9px 14px', textAlign: 'right', color: G }}>AED {fmt(r.paid_total)}</td>
                      <td style={{ padding: '9px 14px', textAlign: 'right', color: '#dc2626' }}>AED {fmt(parseFloat(r.cat_total)-parseFloat(r.paid_total))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
