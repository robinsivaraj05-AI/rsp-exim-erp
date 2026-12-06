import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Download, FileText, BarChart2, RefreshCw, Filter } from 'lucide-react';
import { getProjectsAPI, getCostReportAPI, getManpowerReportAPI, getProfitabilityReportAPI } from '../../api/project';
import api from '../../api/axios';

const G = '#15803d'; const O = '#ea580c'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const statusColors = { estimation: '#94a3b8', quotation: '#3b82f6', active: G, on_hold: A, completed: '#7c3aed', cancelled: '#dc2626' };

const REPORTS = [
  { id: 'cost_summary', label: 'Project Cost Summary', desc: 'Budget vs actual comparison for all projects', icon: BarChart2 },
  { id: 'manpower_allocation', label: 'Manpower Allocation Report', desc: 'Employee allocation by project and date range', icon: FileText },
  { id: 'expense_detail', label: 'Expense Detail Report', desc: 'All expenses with payment status and categories', icon: FileText },
  { id: 'project_profitability', label: 'Project Profitability', desc: 'Revenue, cost, and margin per project', icon: BarChart2 },
];

export default function ProjectReportsPage({ embedded = false, externalProject = null }) {
  const [projects, setProjects] = useState([]);
  const [selectedReport, setSelectedReport] = useState('cost_summary');
  const [filters, setFilters] = useState({ project_id: '', status: '', date_from: '', date_to: '' });
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getProjectsAPI({ limit: 200 }).then(r => setProjects(r.data.data||[])).catch(()=>{});
  }, []);

  useEffect(() => {
    if (externalProject?.id) setFilters(f => ({ ...f, project_id: externalProject.id.toString() }));
  }, [externalProject?.id]);

  const runReport = async () => {
    setLoading(true);
    try {
      let rows = [], columns = [], summary = null;
      if (selectedReport === 'cost_summary') {
        const r = await getCostReportAPI(filters);
        rows = (r.data.data||[]).map(row => ({ ...row, actual_total: (parseFloat(row.actual_manpower||0)+parseFloat(row.actual_expenses||0)).toFixed(2), variance: (parseFloat(row.approved_budget||0)-(parseFloat(row.actual_manpower||0)+parseFloat(row.actual_expenses||0))).toFixed(2) }));
        columns = [
          { key: 'project_number', label: 'Project #' },
          { key: 'project_name', label: 'Project Name' },
          { key: 'customer_name', label: 'Customer' },
          { key: 'status', label: 'Status', type: 'status' },
          { key: 'total_estimated_cost', label: 'Estimated', type: 'currency', align: 'right' },
          { key: 'approved_budget', label: 'Budget', type: 'currency', align: 'right' },
          { key: 'actual_manpower', label: 'Actual Labour', type: 'currency', align: 'right' },
          { key: 'actual_expenses', label: 'Actual Expenses', type: 'currency', align: 'right' },
          { key: 'actual_total', label: 'Total Actual', type: 'currency', align: 'right' },
          { key: 'variance', label: 'Variance', type: 'currency', align: 'right' },
        ];
        const total_budget = rows.reduce((s,r)=>s+parseFloat(r.approved_budget||0),0);
        const total_actual = rows.reduce((s,r)=>s+parseFloat(r.actual_total||0),0);
        summary = { total_projects: rows.length, active_projects: rows.filter(r=>r.status==='active').length, completed_projects: rows.filter(r=>r.status==='completed').length, total_budget, total_actual, total_variance: total_budget - total_actual };
      } else if (selectedReport === 'manpower_allocation') {
        const r = await getManpowerReportAPI(filters);
        rows = r.data.data||[];
        columns = [
          { key: 'employee_code', label: 'Emp Code' },
          { key: 'full_name', label: 'Employee Name' },
          { key: 'designation', label: 'Designation' },
          { key: 'project_number', label: 'Project #' },
          { key: 'project_name', label: 'Project' },
          { key: 'working_days', label: 'Days', align: 'right' },
          { key: 'total_hours', label: 'Hours', align: 'right' },
          { key: 'total_ot_hours', label: 'OT Hours', align: 'right' },
          { key: 'total_cost', label: 'Total Cost', type: 'currency', align: 'right' },
        ];
        const total_budget = 0, total_actual = rows.reduce((s,r)=>s+parseFloat(r.total_cost||0),0);
        summary = { total_projects: new Set(rows.map(r=>r.project_number)).size, active_projects: 0, completed_projects: 0, total_budget, total_actual, total_variance: 0 };
      } else if (selectedReport === 'expense_detail') {
        const r = await api.get('/projects/expenses', { params: filters });
        rows = r.data.data||[];
        columns = [
          { key: 'project_name', label: 'Project' },
          { key: 'expense_date', label: 'Date' },
          { key: 'expense_category', label: 'Category' },
          { key: 'description', label: 'Description' },
          { key: 'supplier_name', label: 'Supplier' },
          { key: 'invoice_number', label: 'Invoice #' },
          { key: 'total_amount', label: 'Amount', type: 'currency', align: 'right' },
          { key: 'payment_status', label: 'Status', type: 'status' },
        ];
        const total_actual = rows.reduce((s,r)=>s+parseFloat(r.total_amount||0),0);
        summary = { total_projects: new Set(rows.map(r=>r.project_id)).size, active_projects: 0, completed_projects: 0, total_budget: 0, total_actual, total_variance: 0 };
      } else if (selectedReport === 'project_profitability') {
        const r = await getProfitabilityReportAPI();
        rows = r.data.data||[];
        columns = [
          { key: 'project_number', label: 'Project #' },
          { key: 'project_name', label: 'Project' },
          { key: 'customer_name', label: 'Customer' },
          { key: 'status', label: 'Status', type: 'status' },
          { key: 'revenue', label: 'Revenue', type: 'currency', align: 'right' },
          { key: 'actual_cost', label: 'Actual Cost', type: 'currency', align: 'right' },
          { key: 'actual_profit', label: 'Profit', type: 'currency', align: 'right' },
          { key: 'profit_pct', label: 'Margin %', type: 'pct', align: 'right' },
          { key: 'completion_percentage', label: 'Complete %', align: 'right' },
        ];
        const total_budget = rows.reduce((s,r)=>s+parseFloat(r.revenue||0),0);
        const total_actual = rows.reduce((s,r)=>s+parseFloat(r.actual_cost||0),0);
        summary = { total_projects: rows.length, active_projects: rows.filter(r=>r.status==='active').length, completed_projects: rows.filter(r=>r.status==='completed').length, total_budget, total_actual, total_variance: total_budget - total_actual };
      }
      setReportData({ summary, rows, columns });
    } catch (e) {
      toast.error(e.response?.data?.message || 'Failed to generate report');
    } finally { setLoading(false); }
  };

  const exportPDF = async () => {
    if (!reportData) return;
    try {
      const { default: jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      doc.setFontSize(16); doc.setFont('helvetica','bold');
      doc.text('RSP EXIM ERP — Project Report', 14, 18);
      doc.setFontSize(10); doc.setFont('helvetica','normal');
      doc.text(`Report: ${REPORTS.find(r=>r.id===selectedReport)?.label}  |  Generated: ${new Date().toLocaleDateString()}`, 14, 25);
      if (reportData.summary) {
        const s = reportData.summary;
        doc.text(`Total Projects: ${s.total_projects}  |  Active: ${s.active_projects}  |  Total Budget: AED ${fmt(s.total_budget)}  |  Total Actual: AED ${fmt(s.total_actual)}`, 14, 32);
      }
      if (reportData.rows?.length) {
        const cols = Object.keys(reportData.rows[0]).map(k => ({ header: k.replace(/_/g,' ').toUpperCase(), dataKey: k }));
        autoTable(doc, { startY: 38, columns: cols, body: reportData.rows, theme: 'grid', headStyles: { fillColor: [21,128,61], textColor: 255, fontStyle: 'bold', fontSize: 8 }, bodyStyles: { fontSize: 8 }, alternateRowStyles: { fillColor: [245,255,245] } });
      }
      doc.save(`project-report-${selectedReport}-${new Date().toISOString().slice(0,10)}.pdf`);
      toast.success('PDF exported');
    } catch { toast.error('PDF export failed'); }
  };

  const exportExcel = () => {
    if (!reportData?.rows?.length) return;
    try {
      const rows = reportData.rows;
      const headers = Object.keys(rows[0]);
      const csv = [headers.join(','), ...rows.map(r => headers.map(h => `"${(r[h]??'').toString().replace(/"/g,'""')}"`).join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url;
      a.download = `project-report-${selectedReport}-${new Date().toISOString().slice(0,10)}.csv`;
      a.click(); URL.revokeObjectURL(url);
      toast.success('CSV exported');
    } catch { toast.error('Export failed'); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>
      {/* Header */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px' }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: '#1e293b' }}>Project Reports</div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Generate and export project management reports</div>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Left: Report Types */}
        <div style={{ width: 260, background: 'white', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '12px 14px', borderBottom: '1px solid #e2e8f0', fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Report Type</div>
          {REPORTS.map(r => {
            const Icon = r.icon;
            return (
              <div key={r.id} onClick={() => { setSelectedReport(r.id); setReportData(null); }}
                style={{ padding: '12px 14px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', background: selectedReport===r.id?'#f0fdf4':'transparent', borderLeft: selectedReport===r.id?`3px solid ${G}`:'3px solid transparent' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                  <Icon size={15} color={selectedReport===r.id?G:'#94a3b8'} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: selectedReport===r.id?G:'#374151' }}>{r.label}</span>
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', paddingLeft: 23 }}>{r.desc}</div>
              </div>
            );
          })}
        </div>

        {/* Right: Filters + Results */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Filter Bar */}
          <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>Project</div>
              <select value={filters.project_id} onChange={e=>setFilters(f=>({...f,project_id:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 7, padding: '7px 10px', fontSize: 12, minWidth: 220, background: 'white' }}>
                <option value=''>All Projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.project_number} — {p.project_name}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>Status</div>
              <select value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 7, padding: '7px 10px', fontSize: 12, background: 'white' }}>
                <option value=''>All Statuses</option>
                {['estimation','quotation','active','on_hold','completed','cancelled'].map(s=><option key={s} value={s}>{s.replace('_',' ').toUpperCase()}</option>)}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>Date From</div>
              <input type='date' value={filters.date_from} onChange={e=>setFilters(f=>({...f,date_from:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 7, padding: '7px 10px', fontSize: 12 }} />
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>Date To</div>
              <input type='date' value={filters.date_to} onChange={e=>setFilters(f=>({...f,date_to:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 7, padding: '7px 10px', fontSize: 12 }} />
            </div>
            <button onClick={runReport} style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '8px 18px', cursor: 'pointer', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <RefreshCw size={14} />Run Report
            </button>
            {reportData?.rows?.length > 0 && (
              <>
                <button onClick={exportPDF} style={{ background: '#dc2626', color: 'white', border: 'none', borderRadius: 7, padding: '8px 14px', cursor: 'pointer', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Download size={14} />PDF
                </button>
                <button onClick={exportExcel} style={{ background: '#0369a1', color: 'white', border: 'none', borderRadius: 7, padding: '8px 14px', cursor: 'pointer', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Download size={14} />Excel / CSV
                </button>
              </>
            )}
          </div>

          {/* Results */}
          <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
            {loading && <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>Generating report...</div>}

            {!loading && !reportData && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 60, color: '#94a3b8' }}>
                <BarChart2 size={48} color="#e2e8f0" />
                <div style={{ marginTop: 12 }}>Configure filters and click "Run Report" to generate</div>
              </div>
            )}

            {!loading && reportData && (
              <>
                {/* Summary Boxes */}
                {reportData.summary && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
                    {[
                      ['Total Projects', reportData.summary.total_projects, '#374151'],
                      ['Active', reportData.summary.active_projects, G],
                      ['Completed', reportData.summary.completed_projects, '#7c3aed'],
                      ['Total Budget', 'AED '+fmt(reportData.summary.total_budget), '#374151'],
                      ['Total Actual', 'AED '+fmt(reportData.summary.total_actual), O],
                      ['Budget Variance', 'AED '+fmt(reportData.summary.total_variance), reportData.summary.total_variance>=0?G:'#dc2626'],
                    ].map(([lbl,val,clr]) => (
                      <div key={lbl} style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: '12px 14px' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>{lbl}</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: clr }}>{val}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Data Table */}
                {reportData.rows?.length > 0 && (
                  <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                    <div style={{ padding: '10px 16px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }}>{REPORTS.find(r=>r.id===selectedReport)?.label}</span>
                      <span style={{ fontSize: 12, color: '#64748b' }}>{reportData.rows.length} records</span>
                    </div>
                    <div style={{ overflow: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            {reportData.columns?.map(col => (
                              <th key={col.key} style={{ padding: '9px 12px', textAlign: col.align||'left', fontSize: 11, fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>{col.label}</th>
                            )) || Object.keys(reportData.rows[0]).map(k => (
                              <th key={k} style={{ padding: '9px 12px', fontSize: 11, fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>{k.replace(/_/g,' ').toUpperCase()}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {reportData.rows.map((row, i) => (
                            <tr key={i} style={{ borderBottom: '1px solid #f1f5f9', background: i%2===0?'white':'#fafafa' }}>
                              {reportData.columns ? reportData.columns.map(col => (
                                <td key={col.key} style={{ padding: '9px 12px', textAlign: col.align||'left' }}>
                                  {col.type==='currency' ? `AED ${fmt(row[col.key])}` :
                                   col.type==='status' ? <span style={{ fontSize: 10, fontWeight: 700, color: statusColors[row[col.key]]||'#94a3b8', textTransform: 'uppercase' }}>{row[col.key]}</span> :
                                   col.type==='pct' ? `${fmt(row[col.key])}%` : (row[col.key]??'—')}
                                </td>
                              )) : Object.keys(row).map(k => (
                                <td key={k} style={{ padding: '9px 12px' }}>{row[k]??'—'}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                {reportData.rows?.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>No data found for the selected filters</div>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
