import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getAttendanceMonthViewAPI, bulkMarkAttendanceAPI, clearAttendanceBulkAPI,
  getOvertimeRecordsAPI, upsertOvertimeRecordAPI, approveOvertimeRecordAPI,
} from '../../api/hr';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight, RefreshCw, Download, FileSpreadsheet, Plus, Check, Loader2, X, Users, Clock, BarChart2, TrendingUp, Trash2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

// ── Fallback codes ─────────────────────────────────────────────────────────────
const DEFAULT_CODES = [
  { code:'PR', description:'Present',               color_bg:'#bbf7d0', color_text:'#14532d', is_work_day:1 },
  { code:'WO', description:'Weekly Off',            color_bg:'#fef08a', color_text:'#713f12', is_work_day:0 },
  { code:'WH', description:'Work Holiday',          color_bg:'#bae6fd', color_text:'#0c4a6e', is_work_day:1 },
  { code:'SD', description:'Special Duty',          color_bg:'#fed7aa', color_text:'#7c2d12', is_work_day:1 },
  { code:'CO', description:'Compensate Off',        color_bg:'#fecaca', color_text:'#7f1d1d', is_work_day:0 },
  { code:'PL', description:'Planned Leave',         color_bg:'#e9d5ff', color_text:'#4c1d95', is_work_day:0, is_leave:1 },
  { code:'AL', description:'Annual Leave',          color_bg:'#fce7f3', color_text:'#831843', is_work_day:0, is_leave:1 },
  { code:'OD', description:'On Duty',               color_bg:'#99f6e4', color_text:'#134e4a', is_work_day:1 },
  { code:'RP', description:'Requested Permission',  color_bg:'#fef3c7', color_text:'#78350f', is_work_day:0 },
  { code:'SL', description:'Sick Leave',            color_bg:'#bfdbfe', color_text:'#1e3a8a', is_work_day:0, is_leave:1 },
  { code:'NH', description:'National Holiday',      color_bg:'#ede9fe', color_text:'#3b0764', is_work_day:0, is_holiday:1 },
  { code:'A',  description:'First Shift',           color_bg:'#86efac', color_text:'#14532d', is_work_day:1 },
  { code:'B',  description:'Second Shift',          color_bg:'#fdba74', color_text:'#7c2d12', is_work_day:1 },
  { code:'C',  description:'Night Shift',           color_bg:'#93c5fd', color_text:'#1e3a8a', is_work_day:1 },
];

// ── Helpers ────────────────────────────────────────────────────────────────────
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
const getDayInfo  = (y, m, d) => {
  const dow = new Date(y, m - 1, d).getDay();
  return { dow, letter: ['S','M','T','W','T','F','S'][dow], isSun: dow === 0, isSat: dow === 6 };
};
const fmtDate = (y, m, d) =>
  `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;

// ── Status Picker (floating popup) ────────────────────────────────────────────
const StatusPicker = ({ x, y, codes, onSelect, onClose }) => {
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    setTimeout(() => document.addEventListener('mousedown', handler), 0);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const left = Math.min(x - 110, window.innerWidth - 240);
  const top  = y + 4 + 230 > window.innerHeight ? y - 234 : y + 4;

  return (
    <div ref={ref} style={{
      position: 'fixed', left: Math.max(4, left), top, zIndex: 2000, width: 232,
      background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', padding: 12,
      boxShadow: '0 20px 40px rgba(0,0,0,0.18)',
    }}>
      <div style={{ fontSize: 10, fontWeight: 600, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
        Select Status
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
        {codes.map(c => (
          <button key={c.code} onClick={() => onSelect(c.code)} title={c.description}
                  style={{ background: c.color_bg, color: c.color_text, borderRadius: 4, padding: '6px 4px', fontSize: 11, fontWeight: 700, textAlign: 'center', border: 'none', cursor: 'pointer', lineHeight: 1 }}>
            {c.code}
          </button>
        ))}
      </div>
      <button onClick={() => onSelect(null)}
              style={{ marginTop: 8, width: '100%', borderRadius: 4, background: '#f3f4f6', color: '#6b7280', fontSize: 10, fontWeight: 600, padding: '6px 0', border: 'none', cursor: 'pointer' }}>
        ✕ Clear Cell
      </button>
    </div>
  );
};

// ── Bulk Action Bar ────────────────────────────────────────────────────────────
const BulkActionBar = ({ count, codes, onApply, onClearSelection, onClose }) => (
  <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50, background: '#0f172a', borderTop: '1px solid #1e293b', boxShadow: '0 -10px 30px rgba(0,0,0,0.3)' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 24px', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.6)', whiteSpace: 'nowrap', marginRight: 4 }}>
        Apply to {count} cell{count !== 1 ? 's' : ''}:
      </span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1 }}>
        {codes.map(c => (
          <button key={c.code} onClick={() => onApply(c.code)} title={c.description}
                  style={{ background: c.color_bg, color: c.color_text, padding: '4px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
            {c.code}
          </button>
        ))}
        <button onClick={() => onApply(null)}
                style={{ padding: '4px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700, background: '#7f1d1d', color: '#fecaca', border: 'none', cursor: 'pointer' }}>
          Clear
        </button>
      </div>
      <button onClick={onClearSelection}
              style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', background: 'none', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap' }}>
        Clear Selection
      </button>
      <button onClick={onClose}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.4)', display: 'flex', padding: 4 }}>
        <X size={14} />
      </button>
    </div>
  </div>
);

// ── Work Summary Tab ───────────────────────────────────────────────────────────
const WorkSummaryTab = ({ employees, grid, codes, year, month, totalDays, departments }) => {
  const codeMap = useMemo(() => Object.fromEntries(codes.map(c => [c.code, c])), [codes]);
  const [selectedEmp, setSelectedEmp]   = useState(null);
  const [detailTab,   setDetailTab]     = useState('monthly');
  const [yearData,    setYearData]      = useState(null);
  const [yearLoading, setYearLoading]   = useState(false);

  const computeStats = useCallback((emp, g, yr, mo, dCount) => {
    let present=0, wo=0, leave=0, holiday=0, absent=0, otHrs=0;
    const breakdown = {};
    for (let d=1; d<=dCount; d++) {
      const rec = g[`${emp.id}_${d}`];
      const { isSat, isSun } = getDayInfo(yr, mo, d);
      if (!rec) { if (isSat || isSun) { wo++; breakdown['WO']=(breakdown['WO']||0)+1; } else absent++; continue; }
      const c = codeMap[rec.status] || {};
      breakdown[rec.status] = (breakdown[rec.status] || 0) + 1;
      if (c.is_work_day) present++;
      else if (c.is_leave) leave++;
      else if (c.is_holiday || rec.status === 'NH') holiday++;
      else if (rec.status === 'WO') wo++;
      else absent++;
      otHrs += parseFloat(rec.overtime_hrs || 0);
    }
    const totalWork = dCount - wo - holiday;
    const pct = totalWork > 0 ? Math.round((present / totalWork) * 100) : 0;
    return { present, wo, leave, holiday, absent, otHrs: parseFloat(otHrs.toFixed(2)), pct, breakdown };
  }, [codeMap]);

  const empStats = useMemo(() => employees.map(emp => ({
    ...emp, ...computeStats(emp, grid, year, month, totalDays),
  })), [employees, grid, year, month, totalDays, computeStats]);

  const deptStats = useMemo(() => {
    const map = {};
    for (const e of empStats) {
      const k = e.dept_name || 'General';
      if (!map[k]) map[k] = { dept: k, total: 0, present: 0, absent: 0, leave: 0, pct: 0 };
      map[k].total++;
      map[k].present += e.present > 0 ? 1 : 0;
      map[k].absent  += e.absent  > 0 ? 1 : 0;
      map[k].leave   += e.leave   > 0 ? 1 : 0;
    }
    for (const k of Object.keys(map)) map[k].pct = Math.round((map[k].present / map[k].total) * 100);
    return Object.values(map);
  }, [empStats]);

  const totals = useMemo(() => empStats.reduce((acc, e) => ({
    present: acc.present + e.present, wo: acc.wo + e.wo,
    leave:   acc.leave + e.leave, absent: acc.absent + e.absent, otHrs: acc.otHrs + e.otHrs,
  }), { present: 0, wo: 0, leave: 0, absent: 0, otHrs: 0 }), [empStats]);

  const totalEmployeeDays = employees.length * totalDays;
  const overallPct = totalEmployeeDays > 0 ? Math.round((totals.present / (totalEmployeeDays - totals.wo)) * 100) : 0;
  const monthLabel = new Date(year, month-1, 1).toLocaleDateString('en-AE', { month: 'long', year: 'numeric' });
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const pieData = [
    { name:'Present',    value: totals.present, fill:'#22c55e' },
    { name:'Leave',      value: totals.leave,   fill:'#a78bfa' },
    { name:'Weekly Off', value: totals.wo,       fill:'#fbbf24' },
    { name:'Absent',     value: totals.absent,   fill:'#f87171' },
  ].filter(d => d.value > 0);

  const topBarData = empStats.slice(0,12).map(e => ({
    name: e.full_name.split(' ')[0], Present: e.present, Leave: e.leave, Absent: e.absent,
  }));

  const badge = (v, bg, color) => (
    <span style={{ padding:'2px 8px', background:bg, color, borderRadius:9999, fontWeight:600, fontSize:11 }}>{v}</span>
  );

  const pctBadge = (p) => (
    <span style={{ padding:'2px 8px', borderRadius:9999, fontWeight:600, fontSize:11,
      background: p>=90?'#dcfce7': p>=70?'#fef9c3':'#fee2e2',
      color:      p>=90?'#15803d': p>=70?'#a16207':'#dc2626' }}>{p}%</span>
  );

  // ── Open employee detail + load yearly data ──────────────────────────────────
  const openEmpDetail = async (emp) => {
    setSelectedEmp(emp);
    setDetailTab('monthly');
    setYearData(null);
    setYearLoading(true);
    try {
      const promises = Array.from({ length: 12 }, (_, i) => {
        const mo = i + 1;
        return getAttendanceMonthViewAPI({ month: `${year}-${String(mo).padStart(2,'0')}` });
      });
      const results = await Promise.all(promises);
      const monthly = results.map((res, i) => {
        const mo = i + 1;
        const { attendance = [] } = res.data?.data || {};
        const empAtt = attendance.filter(r => r.employee_id === emp.id);
        const dCount  = daysInMonth(year, mo);
        const g = {};
        for (const r of empAtt) {
          const d = new Date(r.attendance_date).getDate();
          g[`${emp.id}_${d}`] = { status: r.status, overtime_hrs: r.overtime_hrs };
        }
        for (let d = 1; d <= dCount; d++) {
          if (!g[`${emp.id}_${d}`]) {
            const { isSat, isSun } = getDayInfo(year, mo, d);
            if (isSat || isSun) g[`${emp.id}_${d}`] = { status: 'WO' };
          }
        }
        return { mo, daysInM: dCount, ...computeStats(emp, g, year, mo, dCount) };
      });
      setYearData(monthly);
    } catch { toast.error('Failed to load yearly data'); }
    setYearLoading(false);
  };

  // ── PDF: monthly summary ─────────────────────────────────────────────────────
  const exportMonthlySummaryPDF = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const doc = new jsPDF({ orientation:'landscape', unit:'mm', format:'a4' });
      doc.setFontSize(14); doc.text(`RSP EXIM — Work Summary Report`, 14, 14);
      doc.setFontSize(10); doc.setTextColor(100);
      doc.text(monthLabel, 14, 20);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-AE')}`, 14, 25);
      autoTable(doc, {
        head: [['#','Employee','Emp ID','Dept','Present','Weekly Off','Leave','Holiday','Absent','OT Hrs','Att %']],
        body: empStats.map((e,i) => [i+1, e.full_name, e.employee_code, e.dept_name||'—', e.present, e.wo, e.leave, e.holiday, e.absent, e.otHrs||0, e.pct+'%']),
        foot: [['','Total','','', totals.present, totals.wo, totals.leave,'—', totals.absent, totals.otHrs.toFixed(1), overallPct+'%']],
        startY: 30,
        styles: { fontSize:9, cellPadding:3 },
        headStyles: { fillColor:[15,23,42], textColor:255 },
        footStyles: { fillColor:[240,249,255], textColor:[15,23,42], fontStyle:'bold' },
      });
      doc.save(`Work_Summary_${monthLabel.replace(' ','_')}.pdf`);
      toast.success('PDF downloaded');
    } catch (err) { toast.error('PDF failed: '+err.message); }
  };

  // ── PDF: employee yearly report ──────────────────────────────────────────────
  const exportEmployeePDF = async () => {
    if (!selectedEmp || !yearData) return;
    try {
      const { jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const doc = new jsPDF({ orientation:'portrait', unit:'mm', format:'a4' });
      doc.setFontSize(14); doc.text(`Employee Attendance Report — ${year}`, 14, 14);
      doc.setFontSize(11); doc.setTextColor(50);
      doc.text(`${selectedEmp.full_name}  |  ${selectedEmp.employee_code}  |  ${selectedEmp.designation||''}`, 14, 21);
      doc.setFontSize(9); doc.setTextColor(100);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-AE')}`, 14, 27);
      // Monthly summary table
      autoTable(doc, {
        head: [['Month','Working Days','Present','Weekly Off','Leave','Holiday','Absent','OT Hrs','Att %']],
        body: yearData.map(r => [
          MONTHS[r.mo-1], r.daysInM||'—', r.present, r.wo, r.leave, r.holiday, r.absent, r.otHrs||0, r.pct+'%',
        ]),
        foot: [['Year Total','',
          yearData.reduce((s,r)=>s+r.present,0), yearData.reduce((s,r)=>s+r.wo,0),
          yearData.reduce((s,r)=>s+r.leave,0), yearData.reduce((s,r)=>s+r.holiday,0),
          yearData.reduce((s,r)=>s+r.absent,0), yearData.reduce((s,r)=>s+(r.otHrs||0),0).toFixed(1),'',
        ]],
        startY: 32,
        styles: { fontSize:9, cellPadding:3 },
        headStyles: { fillColor:[15,23,42], textColor:255 },
        footStyles: { fillColor:[240,249,255], fontStyle:'bold' },
      });
      doc.save(`${selectedEmp.employee_code}_Attendance_${year}.pdf`);
      toast.success('Employee report downloaded');
    } catch (err) { toast.error('PDF failed: '+err.message); }
  };

  // ── Monthly code breakdown for selected employee ─────────────────────────────
  const selStats = useMemo(() => {
    if (!selectedEmp) return null;
    return empStats.find(e => e.id === selectedEmp.id) || null;
  }, [selectedEmp, empStats]);

  return (
    <div style={{ padding:24, display:'flex', flexDirection:'column', gap:24 }}>
      {/* Header with PDF export */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>Work Summary</div>
          <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>{monthLabel} — Click any employee row to view yearly &amp; monthly detail</div>
        </div>
        <button onClick={exportMonthlySummaryPDF}
                style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 16px', background:'#1e40af', color:'#fff', border:'none', borderRadius:8, fontSize:12, fontWeight:600, cursor:'pointer' }}>
          <Download size={14}/> Download PDF Report
        </button>
      </div>

      {/* KPI cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:12 }}>
        {[
          { label:'Employees',          value:employees.length, bg:'#eff6ff', tc:'#1d4ed8', bc:'#dbeafe' },
          { label:'Total Present Days', value:totals.present,   bg:'#f0fdf4', tc:'#15803d', bc:'#dcfce7' },
          { label:'Leave Days',         value:totals.leave,     bg:'#faf5ff', tc:'#7e22ce', bc:'#f3e8ff' },
          { label:'Absent Days',        value:totals.absent,    bg:'#fef2f2', tc:'#dc2626', bc:'#fee2e2' },
          { label:'Attendance %',       value:overallPct+'%',   bg:'#ecfdf5', tc:'#047857', bc:'#d1fae5' },
        ].map(c => (
          <div key={c.label} style={{ background:c.bg, border:`1px solid ${c.bc}`, borderRadius:12, padding:16 }}>
            <div style={{ fontSize:24, fontWeight:700, color:c.tc }}>{c.value}</div>
            <div style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>{c.label}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:24 }}>
        <div style={{ background:'#fff', borderRadius:12, border:'1px solid #e5e7eb', padding:16 }}>
          <div style={{ fontSize:13, fontWeight:600, color:'#374151', marginBottom:12 }}>Employee Attendance — {monthLabel}</div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={topBarData} margin={{ top:0, right:0, bottom:20, left:-20 }}>
              <XAxis dataKey="name" tick={{ fontSize:10 }} angle={-45} textAnchor="end"/>
              <YAxis tick={{ fontSize:10 }}/>
              <Tooltip/>
              <Legend wrapperStyle={{ fontSize:10 }}/>
              <Bar dataKey="Present" fill="#22c55e" radius={[2,2,0,0]}/>
              <Bar dataKey="Leave"   fill="#a78bfa" radius={[2,2,0,0]}/>
              <Bar dataKey="Absent"  fill="#f87171" radius={[2,2,0,0]}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div style={{ background:'#fff', borderRadius:12, border:'1px solid #e5e7eb', padding:16 }}>
          <div style={{ fontSize:13, fontWeight:600, color:'#374151', marginBottom:12 }}>Monthly Distribution — {monthLabel}</div>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" outerRadius={80} dataKey="value"
                   label={({ name, percent }) => `${name} ${(percent*100).toFixed(0)}%`} labelLine={false} fontSize={10}>
                {pieData.map((e,i) => <Cell key={i} fill={e.fill}/>)}
              </Pie>
              <Tooltip/>
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Employee-wise table (clickable rows) */}
      <div style={{ background:'#fff', borderRadius:12, border:'1px solid #e5e7eb', boxShadow:'0 1px 3px rgba(0,0,0,0.08)', overflow:'hidden' }}>
        <div style={{ padding:'12px 20px', borderBottom:'1px solid #f3f4f6', fontWeight:600, color:'#374151', fontSize:13 }}>
          Employee-wise Monthly Summary
          <span style={{ fontSize:11, fontWeight:400, color:'#9ca3af', marginLeft:8 }}>Click a row to view full detail</span>
        </div>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', fontSize:12, borderCollapse:'collapse' }}>
            <thead style={{ background:'#f9fafb' }}>
              <tr>
                {['#','Employee','Emp ID','Dept','Present','Weekly Off','Leave','Holiday','Absent','OT Hrs','Att %'].map(h => (
                  <th key={h} style={{ padding:'10px 12px', textAlign:'left', fontWeight:600, color:'#4b5563', borderBottom:'1px solid #f3f4f6', whiteSpace:'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {empStats.map((e, i) => (
                <tr key={e.id} onClick={() => openEmpDetail(e)}
                    style={{ background: selectedEmp?.id === e.id ? '#eff6ff' : i%2===0 ? '#fff' : '#f9fafb', cursor:'pointer', transition:'background .1s' }}
                    onMouseEnter={el => el.currentTarget.style.background='#f0f9ff'}
                    onMouseLeave={el => el.currentTarget.style.background = selectedEmp?.id===e.id ? '#eff6ff' : i%2===0 ? '#fff' : '#f9fafb'}>
                  <td style={{ padding:'9px 12px', color:'#9ca3af' }}>{i+1}</td>
                  <td style={{ padding:'9px 12px', fontWeight:600, color:'#1d4ed8' }}>{e.full_name}</td>
                  <td style={{ padding:'9px 12px', color:'#6b7280' }}>{e.employee_code}</td>
                  <td style={{ padding:'9px 12px', color:'#6b7280' }}>{e.dept_name||'—'}</td>
                  <td style={{ padding:'9px 12px', textAlign:'center' }}>{badge(e.present, '#dcfce7','#15803d')}</td>
                  <td style={{ padding:'9px 12px', textAlign:'center' }}>{badge(e.wo,      '#fef9c3','#a16207')}</td>
                  <td style={{ padding:'9px 12px', textAlign:'center' }}>{badge(e.leave,   '#f3e8ff','#7e22ce')}</td>
                  <td style={{ padding:'9px 12px', textAlign:'center' }}>{badge(e.holiday, '#dbeafe','#1d4ed8')}</td>
                  <td style={{ padding:'9px 12px', textAlign:'center' }}>{badge(e.absent,  '#fee2e2','#dc2626')}</td>
                  <td style={{ padding:'9px 12px', textAlign:'center', color:'#ea580c', fontWeight:600 }}>{e.otHrs||'—'}</td>
                  <td style={{ padding:'9px 12px', textAlign:'center' }}>{pctBadge(e.pct)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot style={{ background:'#f9fafb' }}>
              <tr>
                <td colSpan={4} style={{ padding:'10px 12px', fontWeight:700, color:'#374151', fontSize:12 }}>Total</td>
                <td style={{ padding:'10px 12px', textAlign:'center', fontWeight:700, color:'#15803d' }}>{totals.present}</td>
                <td style={{ padding:'10px 12px', textAlign:'center', fontWeight:700, color:'#a16207' }}>{totals.wo}</td>
                <td style={{ padding:'10px 12px', textAlign:'center', fontWeight:700, color:'#7e22ce' }}>{totals.leave}</td>
                <td style={{ padding:'10px 12px', textAlign:'center', fontWeight:700, color:'#1d4ed8' }}>—</td>
                <td style={{ padding:'10px 12px', textAlign:'center', fontWeight:700, color:'#dc2626' }}>{totals.absent}</td>
                <td style={{ padding:'10px 12px', textAlign:'center', fontWeight:700, color:'#ea580c' }}>{totals.otHrs.toFixed(1)}</td>
                <td style={{ padding:'10px 12px', textAlign:'center', fontWeight:700, color:'#047857' }}>{overallPct}%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Department-wise */}
      <div style={{ background:'#fff', borderRadius:12, border:'1px solid #e5e7eb', boxShadow:'0 1px 3px rgba(0,0,0,0.08)', overflow:'hidden' }}>
        <div style={{ padding:'12px 20px', borderBottom:'1px solid #f3f4f6', fontWeight:600, color:'#374151' }}>Department-wise Summary</div>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', fontSize:12, borderCollapse:'collapse' }}>
            <thead style={{ background:'#f9fafb' }}>
              <tr>
                {['Department','Total','Present','Absent','On Leave','Att %'].map(h => (
                  <th key={h} style={{ padding:'10px 16px', textAlign:'left', fontWeight:600, color:'#4b5563', borderBottom:'1px solid #f3f4f6' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {deptStats.map((d,i) => (
                <tr key={d.dept} style={{ background: i%2===0 ? '#fff' : '#f9fafb' }}>
                  <td style={{ padding:'10px 16px', fontWeight:500, color:'#1f2937' }}>{d.dept}</td>
                  <td style={{ padding:'10px 16px', color:'#4b5563' }}>{d.total}</td>
                  <td style={{ padding:'10px 16px' }}>{badge(d.present,'#dcfce7','#15803d')}</td>
                  <td style={{ padding:'10px 16px' }}>{badge(d.absent, '#fee2e2','#dc2626')}</td>
                  <td style={{ padding:'10px 16px' }}>{badge(d.leave,  '#f3e8ff','#7e22ce')}</td>
                  <td style={{ padding:'10px 16px' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <div style={{ flex:1, background:'#e5e7eb', borderRadius:9999, height:6 }}>
                        <div style={{ background:'#22c55e', borderRadius:9999, height:6, width:`${d.pct}%` }}/>
                      </div>
                      <span style={{ fontWeight:600, color:'#374151', width:32, fontSize:12 }}>{d.pct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Employee Detail Modal ── */}
      {selectedEmp && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(15,23,42,0.55)', display:'flex', alignItems:'center', justifyContent:'center', padding:24 }}
             onClick={e => { if (e.target === e.currentTarget) setSelectedEmp(null); }}>
          <div style={{ background:'#fff', borderRadius:16, width:'100%', maxWidth:860, maxHeight:'88vh', overflow:'hidden', display:'flex', flexDirection:'column', boxShadow:'0 25px 60px rgba(0,0,0,0.3)' }}>

            {/* Modal header */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 24px', background:'#0f172a', borderRadius:'16px 16px 0 0' }}>
              <div>
                <div style={{ fontSize:15, fontWeight:700, color:'#fff' }}>{selectedEmp.full_name}</div>
                <div style={{ fontSize:12, color:'rgba(255,255,255,0.5)', marginTop:2 }}>
                  {selectedEmp.employee_code} &nbsp;·&nbsp; {selectedEmp.designation||'Employee'} &nbsp;·&nbsp; {selectedEmp.dept_name||'—'} &nbsp;·&nbsp; Year {year}
                </div>
              </div>
              <div style={{ display:'flex', gap:8 }}>
                {yearData && (
                  <button onClick={exportEmployeePDF}
                          style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 14px', background:'#1e40af', color:'#fff', border:'none', borderRadius:8, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                    <Download size={13}/> Download PDF
                  </button>
                )}
                <button onClick={() => setSelectedEmp(null)}
                        style={{ background:'rgba(255,255,255,0.1)', border:'none', borderRadius:8, color:'#fff', cursor:'pointer', padding:'7px 10px', display:'flex' }}>
                  <X size={16}/>
                </button>
              </div>
            </div>

            {/* Sub-tabs */}
            <div style={{ display:'flex', gap:0, background:'#f8fafc', borderBottom:'1px solid #e5e7eb' }}>
              {[{ key:'monthly', label:`Monthly Detail — ${monthLabel}` }, { key:'yearly', label:`Yearly Summary — ${year}` }].map(t => (
                <button key={t.key} onClick={() => setDetailTab(t.key)}
                        style={{ padding:'12px 24px', border:'none', cursor:'pointer', fontSize:13, fontWeight:600, background:'transparent',
                          color: detailTab===t.key ? '#1d4ed8' : '#6b7280',
                          borderBottom: detailTab===t.key ? '2px solid #1d4ed8' : '2px solid transparent' }}>
                  {t.label}
                </button>
              ))}
            </div>

            {/* Modal body */}
            <div style={{ flex:1, overflowY:'auto', padding:24 }}>

              {/* ── Monthly detail ── */}
              {detailTab === 'monthly' && selStats && (
                <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
                  {/* KPI row */}
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:10 }}>
                    {[
                      { label:'Present',    value:selStats.present, bg:'#f0fdf4', tc:'#15803d', bc:'#dcfce7' },
                      { label:'Weekly Off', value:selStats.wo,      bg:'#fefce8', tc:'#a16207', bc:'#fef9c3' },
                      { label:'Leave',      value:selStats.leave,   bg:'#faf5ff', tc:'#7e22ce', bc:'#f3e8ff' },
                      { label:'Absent',     value:selStats.absent,  bg:'#fef2f2', tc:'#dc2626', bc:'#fee2e2' },
                      { label:'Att %',      value:selStats.pct+'%', bg:'#ecfdf5', tc:'#047857', bc:'#d1fae5' },
                    ].map(c => (
                      <div key={c.label} style={{ background:c.bg, border:`1px solid ${c.bc}`, borderRadius:10, padding:'12px 14px', textAlign:'center' }}>
                        <div style={{ fontSize:22, fontWeight:800, color:c.tc }}>{c.value}</div>
                        <div style={{ fontSize:11, color:'#6b7280', marginTop:2 }}>{c.label}</div>
                      </div>
                    ))}
                  </div>
                  {/* Code breakdown */}
                  <div style={{ background:'#f9fafb', borderRadius:10, border:'1px solid #e5e7eb', padding:16 }}>
                    <div style={{ fontSize:13, fontWeight:600, color:'#374151', marginBottom:12 }}>Attendance Code Breakdown — {monthLabel}</div>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:10 }}>
                      {Object.entries(selStats.breakdown||{}).sort((a,b)=>b[1]-a[1]).map(([code, count]) => {
                        const c = codeMap[code] || { color_bg:'#f3f4f6', color_text:'#374151', description:code };
                        return (
                          <div key={code} style={{ display:'flex', alignItems:'center', gap:8, background:c.color_bg, border:`1px solid ${c.color_bg}`, borderRadius:8, padding:'8px 14px' }}>
                            <span style={{ fontWeight:800, fontSize:14, color:c.color_text }}>{code}</span>
                            <span style={{ fontSize:12, color:c.color_text, opacity:0.8 }}>{c.description}</span>
                            <span style={{ background:'rgba(0,0,0,0.12)', borderRadius:9999, padding:'1px 8px', fontSize:12, fontWeight:700, color:c.color_text, marginLeft:4 }}>{count}d</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {/* OT if any */}
                  {selStats.otHrs > 0 && (
                    <div style={{ background:'#fff7ed', border:'1px solid #fed7aa', borderRadius:10, padding:'12px 16px', display:'flex', alignItems:'center', gap:12 }}>
                      <Clock size={18} style={{ color:'#ea580c' }}/>
                      <span style={{ fontWeight:600, color:'#c2410c' }}>Overtime this month: {selStats.otHrs} hrs</span>
                    </div>
                  )}
                </div>
              )}

              {/* ── Yearly detail ── */}
              {detailTab === 'yearly' && (
                yearLoading ? (
                  <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:12, padding:'40px 0' }}>
                    <Loader2 size={32} style={{ animation:'spin 1s linear infinite', color:'#3b82f6' }}/>
                    <span style={{ color:'#6b7280', fontSize:13 }}>Loading all 12 months…</span>
                  </div>
                ) : yearData ? (
                  <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
                    {/* Yearly KPIs */}
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:10 }}>
                      {[
                        { label:'Annual Present',    value:yearData.reduce((s,r)=>s+r.present,0), bg:'#f0fdf4', tc:'#15803d', bc:'#dcfce7' },
                        { label:'Annual Leave',      value:yearData.reduce((s,r)=>s+r.leave,0),   bg:'#faf5ff', tc:'#7e22ce', bc:'#f3e8ff' },
                        { label:'Annual Absent',     value:yearData.reduce((s,r)=>s+r.absent,0),  bg:'#fef2f2', tc:'#dc2626', bc:'#fee2e2' },
                        { label:'Total OT Hrs',      value:yearData.reduce((s,r)=>s+(r.otHrs||0),0).toFixed(1), bg:'#fff7ed', tc:'#c2410c', bc:'#fed7aa' },
                        { label:'Avg Att %',         value:Math.round(yearData.reduce((s,r)=>s+r.pct,0)/12)+'%', bg:'#ecfdf5', tc:'#047857', bc:'#d1fae5' },
                      ].map(c => (
                        <div key={c.label} style={{ background:c.bg, border:`1px solid ${c.bc}`, borderRadius:10, padding:'12px 14px', textAlign:'center' }}>
                          <div style={{ fontSize:22, fontWeight:800, color:c.tc }}>{c.value}</div>
                          <div style={{ fontSize:11, color:'#6b7280', marginTop:2 }}>{c.label}</div>
                        </div>
                      ))}
                    </div>
                    {/* Month-by-month table */}
                    <div style={{ background:'#fff', borderRadius:10, border:'1px solid #e5e7eb', overflow:'hidden' }}>
                      <div style={{ padding:'10px 16px', background:'#f9fafb', borderBottom:'1px solid #e5e7eb', fontSize:13, fontWeight:600, color:'#374151' }}>
                        Month-by-Month Breakdown — {year}
                      </div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <thead style={{ background:'#0f172a' }}>
                          <tr>
                            {['Month','Working Days','Present','Weekly Off','Leave','Holiday','Absent','OT Hrs','Att %'].map(h => (
                              <th key={h} style={{ padding:'9px 12px', textAlign:'center', fontWeight:600, color:'#fff', whiteSpace:'nowrap', fontSize:11 }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {yearData.map((r, i) => {
                            const isCurMonth = r.mo === month;
                            return (
                              <tr key={r.mo} style={{ background: isCurMonth ? '#eff6ff' : i%2===0 ? '#fff' : '#f9fafb' }}>
                                <td style={{ padding:'8px 12px', fontWeight: isCurMonth?700:500, color: isCurMonth?'#1d4ed8':'#374151', textAlign:'center' }}>
                                  {MONTHS[r.mo-1]}{isCurMonth && <span style={{ marginLeft:4, fontSize:9, background:'#1d4ed8', color:'#fff', borderRadius:4, padding:'1px 5px' }}>NOW</span>}
                                </td>
                                <td style={{ padding:'8px 12px', textAlign:'center', color:'#6b7280' }}>{r.daysInM}</td>
                                <td style={{ padding:'8px 12px', textAlign:'center' }}>{badge(r.present,'#dcfce7','#15803d')}</td>
                                <td style={{ padding:'8px 12px', textAlign:'center' }}>{badge(r.wo,     '#fef9c3','#a16207')}</td>
                                <td style={{ padding:'8px 12px', textAlign:'center' }}>{badge(r.leave,  '#f3e8ff','#7e22ce')}</td>
                                <td style={{ padding:'8px 12px', textAlign:'center' }}>{badge(r.holiday,'#dbeafe','#1d4ed8')}</td>
                                <td style={{ padding:'8px 12px', textAlign:'center' }}>{badge(r.absent, '#fee2e2','#dc2626')}</td>
                                <td style={{ padding:'8px 12px', textAlign:'center', color:'#ea580c', fontWeight:600 }}>{r.otHrs||'—'}</td>
                                <td style={{ padding:'8px 12px', textAlign:'center' }}>{pctBadge(r.pct)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot style={{ background:'#f1f5f9' }}>
                          <tr>
                            <td style={{ padding:'9px 12px', fontWeight:700, color:'#374151', textAlign:'center' }}>Total</td>
                            <td style={{ padding:'9px 12px', textAlign:'center', color:'#6b7280', fontWeight:600 }}>
                              {yearData.reduce((s,r)=>s+(r.daysInM||0),0)}
                            </td>
                            <td style={{ padding:'9px 12px', textAlign:'center', fontWeight:700, color:'#15803d' }}>{yearData.reduce((s,r)=>s+r.present,0)}</td>
                            <td style={{ padding:'9px 12px', textAlign:'center', fontWeight:700, color:'#a16207' }}>{yearData.reduce((s,r)=>s+r.wo,0)}</td>
                            <td style={{ padding:'9px 12px', textAlign:'center', fontWeight:700, color:'#7e22ce' }}>{yearData.reduce((s,r)=>s+r.leave,0)}</td>
                            <td style={{ padding:'9px 12px', textAlign:'center', fontWeight:700, color:'#1d4ed8' }}>{yearData.reduce((s,r)=>s+r.holiday,0)}</td>
                            <td style={{ padding:'9px 12px', textAlign:'center', fontWeight:700, color:'#dc2626' }}>{yearData.reduce((s,r)=>s+r.absent,0)}</td>
                            <td style={{ padding:'9px 12px', textAlign:'center', fontWeight:700, color:'#ea580c' }}>{yearData.reduce((s,r)=>s+(r.otHrs||0),0).toFixed(1)}</td>
                            <td style={{ padding:'9px 12px', textAlign:'center', fontWeight:700, color:'#047857' }}>
                              {Math.round(yearData.reduce((s,r)=>s+r.pct,0)/12)}%
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ) : null
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ── Overtime Report Tab ────────────────────────────────────────────────────────
const OvertimeTab = ({ employees, grid, year, month, totalDays }) => {
  const [otRecords,   setOtRecords]   = useState({});
  const [saving,      setSaving]      = useState(null);
  const [editCell,    setEditCell]    = useState(null);
  const [editValue,   setEditValue]   = useState('');
  const [deletingRow, setDeletingRow] = useState(null);
  const editInputRef = useRef(null);

  useEffect(() => {
    if (editCell && editInputRef.current) editInputRef.current.select();
  }, [editCell]);

  const otEmps = useMemo(() => employees.map(emp => {
    let otHrs = 0;
    const days = [];
    for (let d = 1; d <= totalDays; d++) {
      const rec = grid[`${emp.id}_${d}`];
      if (rec?.status === 'PR' || rec?.status === 'A' || rec?.status === 'B' || rec?.status === 'C') {
        const oh = parseFloat(otRecords[`${emp.id}_${d}`] ?? rec?.overtime_hrs ?? 0);
        if (oh > 0) { otHrs += oh; days.push({ day: d, otHrs: oh }); }
      }
    }
    const dailyRate = emp.basic_salary ? (parseFloat(emp.basic_salary) / 26 / 9) : 0;
    const otAmount  = parseFloat((otHrs * dailyRate * 1.5).toFixed(2));
    return { ...emp, totalOtHrs: parseFloat(otHrs.toFixed(2)), otAmount, days };
  }), [employees, grid, totalDays, otRecords]);

  const grandOT  = otEmps.reduce((s, e) => s + e.totalOtHrs, 0);
  const grandAmt = otEmps.reduce((s, e) => s + e.otAmount, 0);
  const aed = n => `AED ${(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}`;

  const updateOT = async (empId, day, otHrs) => {
    const key = `${empId}_${day}`;
    setOtRecords(prev => ({ ...prev, [key]: otHrs }));
    setSaving(key);
    try {
      await upsertOvertimeRecordAPI({
        employee_id:  empId,
        record_date:  fmtDate(year, month, day),
        normal_hours: 9,
        actual_hours: 9 + parseFloat(otHrs || 0),
        ot_hours:     parseFloat(otHrs || 0),
        ot_rate:      1.5,
      });
      toast.success('OT record saved');
    } catch { toast.error('Failed to save OT'); }
    finally   { setSaving(null); }
  };

  const startEdit = (empId, day, currentOt) => {
    setEditCell({ empId, day });
    setEditValue(String(currentOt || '0'));
  };

  const commitEdit = async () => {
    if (!editCell) return;
    const { empId, day } = editCell;
    const val = parseFloat(editValue) || 0;
    setEditCell(null); setEditValue('');
    await updateOT(empId, day, val);
  };

  const cancelEdit = () => { setEditCell(null); setEditValue(''); };

  const deleteEmpOT = async (emp) => {
    if (!emp.days.length) { toast('No OT recorded for this employee this month'); return; }
    setDeletingRow(emp.id);
    try {
      await Promise.all(emp.days.map(({ day }) =>
        upsertOvertimeRecordAPI({
          employee_id:  emp.id,
          record_date:  fmtDate(year, month, day),
          normal_hours: 9, actual_hours: 9, ot_hours: 0, ot_rate: 1.5,
        })
      ));
      setOtRecords(prev => {
        const next = { ...prev };
        emp.days.forEach(({ day }) => { next[`${emp.id}_${day}`] = 0; });
        return next;
      });
      toast.success(`OT cleared for ${emp.full_name}`);
    } catch { toast.error('Failed to clear OT'); }
    setDeletingRow(null);
  };

  const exportOTExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const wsData = [
        [`RSP EXIM — Overtime Report — ${monthLabel}`], [],
        ['SL', 'Employee Name', 'Emp ID', 'Designation', 'Total OT Hours', 'OT Amount (AED)'],
        ...otEmps.filter(e => e.totalOtHrs > 0).map((emp, idx) => [
          idx + 1, emp.full_name, emp.employee_code, emp.designation || '', emp.totalOtHrs, emp.otAmount,
        ]),
        [],
        ['', '', '', 'Grand Total', grandOT.toFixed(2), grandAmt.toFixed(2)],
      ];
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      ws['!cols'] = [{ wch:4 }, { wch:25 }, { wch:12 }, { wch:20 }, { wch:14 }, { wch:16 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'OT Report');
      XLSX.writeFile(wb, `OT_Report_${monthLabel.replace(' ', '_')}.xlsx`);
      toast.success('OT Report exported');
    } catch (err) { toast.error('Export failed: ' + err.message); }
  };

  const monthLabel = new Date(year, month-1, 1).toLocaleDateString('en-AE', { month: 'long', year: 'numeric' });

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* KPI cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        {[
          { label: 'Employees with OT',               value: otEmps.filter(e => e.totalOtHrs > 0).length },
          { label: `Total OT Hours — ${monthLabel}`,  value: grandOT.toFixed(2) + ' hrs' },
          { label: 'Total OT Cost',                   value: aed(grandAmt) },
        ].map(c => (
          <div key={c.label} style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#c2410c' }}>{c.value}</div>
            <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>{c.label}</div>
          </div>
        ))}
      </div>

      {/* OT Register */}
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.08)', overflow: 'hidden' }}>
        <div style={{ padding: '12px 20px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600, color: '#374151', fontSize: 14 }}>Overtime Register — {monthLabel}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 11, color: '#9ca3af' }}>Click cell to edit · 9 hrs/day · Rate: 1.5×</span>
            <button onClick={exportOTExcel} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: '#ecfdf5', color: '#15803d', border: '1px solid #bbf7d0', borderRadius: 8, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
              <FileSpreadsheet size={13} /> Download OT Report
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ fontSize: 12, borderCollapse: 'collapse', minWidth: `${340 + totalDays * 32}px` }}>
            <thead style={{ background: '#f9fafb' }}>
              <tr>
                <th style={{ position: 'sticky', left: 0, zIndex: 2, background: '#f9fafb', padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#4b5563', borderBottom: '1px solid #e5e7eb', minWidth: 160, whiteSpace: 'nowrap' }}>Employee</th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, color: '#4b5563', borderBottom: '1px solid #e5e7eb', width: 80, whiteSpace: 'nowrap' }}>Emp ID</th>
                {Array.from({ length: totalDays }, (_, i) => i + 1).map(d => {
                  const { isSun, isSat } = getDayInfo(year, month, d);
                  return (
                    <th key={d} style={{ padding: '10px 0', textAlign: 'center', fontWeight: 600, color: isSun ? '#dc2626' : isSat ? '#16a34a' : '#9ca3af', borderBottom: '1px solid #e5e7eb', width: 32, fontSize: 11 }}>
                      {d}
                    </th>
                  );
                })}
                <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#c2410c', background: '#fff7ed', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>OT Hrs</th>
                <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#c2410c', background: '#fff7ed', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>OT Amount</th>
                <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#4b5563', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {otEmps.map((emp, ri) => (
                <tr key={emp.id} style={{ background: ri % 2 === 0 ? '#fff' : '#fafafa' }}>
                  <td style={{ position: 'sticky', left: 0, zIndex: 1, background: ri % 2 === 0 ? '#fff' : '#fafafa', padding: '8px 12px', minWidth: 160, borderBottom: '1px solid #f3f4f6' }}>
                    <div style={{ fontWeight: 600, color: '#1f2937', fontSize: 12 }}>{emp.full_name}</div>
                    <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1 }}>{emp.designation || emp.dept_name || ''}</div>
                  </td>
                  <td style={{ padding: '8px 12px', color: '#6b7280', borderBottom: '1px solid #f3f4f6', whiteSpace: 'nowrap' }}>{emp.employee_code}</td>

                  {Array.from({ length: totalDays }, (_, i) => i + 1).map(d => {
                    const rec         = grid[`${emp.id}_${d}`];
                    const isPresent   = ['PR','A','B','C','OD','SD','WH'].includes(rec?.status);
                    const ot          = parseFloat(otRecords[`${emp.id}_${d}`] ?? rec?.overtime_hrs ?? 0);
                    const isEditing   = editCell?.empId === emp.id && editCell?.day === d;
                    const isSavingCell = saving === `${emp.id}_${d}`;
                    return (
                      <td key={d} style={{ padding: '4px 1px', textAlign: 'center', width: 32, borderBottom: '1px solid #f3f4f6', verticalAlign: 'middle' }}>
                        {isEditing ? (
                          <input
                            ref={editInputRef}
                            type="number" step="0.5" min="0" max="12"
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') cancelEdit(); }}
                            onBlur={commitEdit}
                            style={{ width: 36, fontSize: 11, textAlign: 'center', border: '2px solid #f97316', borderRadius: 4, padding: '2px 1px', background: '#fff7ed', outline: 'none' }}
                          />
                        ) : isSavingCell ? (
                          <span style={{ color: '#f97316', fontSize: 10 }}>…</span>
                        ) : isPresent ? (
                          ot > 0 ? (
                            <span
                              title="Click to edit OT hours"
                              onClick={() => startEdit(emp.id, d, ot)}
                              style={{ color: '#ea580c', fontWeight: 700, cursor: 'pointer', fontSize: 11, borderBottom: '1px dotted #ea580c' }}
                            >{ot}</span>
                          ) : (
                            <span
                              title="Click to add OT hours"
                              onClick={() => startEdit(emp.id, d, 0)}
                              style={{ color: '#22c55e', fontSize: 10, cursor: 'pointer', opacity: 0.8 }}
                            >PR</span>
                          )
                        ) : rec?.status ? (
                          <span style={{ color: '#d1d5db', fontSize: 10 }}>{rec.status}</span>
                        ) : (
                          <span style={{ color: '#e5e7eb' }}>·</span>
                        )}
                      </td>
                    );
                  })}

                  <td style={{ padding: '8px 12px', textAlign: 'center', background: '#fff7ed', fontWeight: 700, color: '#c2410c', borderBottom: '1px solid #f3f4f6', whiteSpace: 'nowrap' }}>
                    {emp.totalOtHrs > 0 ? emp.totalOtHrs : '—'}
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'center', background: '#fff7ed', fontWeight: 600, color: '#c2410c', fontFamily: 'monospace', borderBottom: '1px solid #f3f4f6', whiteSpace: 'nowrap' }}>
                    {emp.otAmount > 0 ? aed(emp.otAmount) : '—'}
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'center', borderBottom: '1px solid #f3f4f6' }}>
                    {deletingRow === emp.id ? (
                      <Loader2 size={14} style={{ animation: 'spin 1s linear infinite', color: '#9ca3af' }} />
                    ) : emp.totalOtHrs > 0 ? (
                      <button
                        title={`Clear all OT for ${emp.full_name} this month`}
                        onClick={() => deleteEmpOT(emp)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 6, fontSize: 10, fontWeight: 600, cursor: 'pointer' }}
                      >
                        <Trash2 size={11} /> Clear OT
                      </button>
                    ) : (
                      <span style={{ color: '#d1d5db', fontSize: 10 }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
              {otEmps.every(e => e.totalOtHrs === 0) && (
                <tr>
                  <td colSpan={99} style={{ textAlign: 'center', padding: '40px 24px', color: '#9ca3af', fontSize: 13 }}>
                    No OT recorded this month. Click a PR cell to enter OT hours.
                  </td>
                </tr>
              )}
            </tbody>
            {otEmps.some(e => e.totalOtHrs > 0) && (
              <tfoot style={{ background: '#fff7ed' }}>
                <tr>
                  <td colSpan={2 + totalDays} style={{ padding: '10px 12px', fontWeight: 700, color: '#374151', fontSize: 12 }}>Grand Total</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: '#c2410c' }}>{grandOT.toFixed(2)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: '#c2410c', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{aed(grandAmt)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};

// ── Main Attendance Page ───────────────────────────────────────────────────────
export default function AttendancePage() {
  const today = new Date();
  const [year,  setYear]  = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [tab,   setTab]   = useState('sheet');

  const [employees,  setEmployees]  = useState([]);
  const [grid,       setGrid]       = useState({});
  const [codes,      setCodes]      = useState(DEFAULT_CODES);
  const [depts,      setDepts]      = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [saveStatus, setSaveStatus] = useState('saved');
  const [deptFilter, setDeptFilter] = useState('all');

  const [selected,        setSelected]        = useState(new Set());
  const [lastClickEmpIdx, setLastClickEmpIdx] = useState(null);
  const [lastClickDay,    setLastClickDay]    = useState(null);
  const [picker,          setPicker]          = useState(null);
  const [showBulkBar,     setShowBulkBar]     = useState(false);

  const pendingRef = useRef(new Map());
  const saveTimer  = useRef(null);
  const gridRef    = useRef({});

  const totalDays = daysInMonth(year, month);
  const days = useMemo(() => Array.from({ length: totalDays }, (_, i) => i + 1), [totalDays]);
  const monthLabel = new Date(year, month-1, 1).toLocaleDateString('en-AE', { month: 'long', year: 'numeric' });

  useEffect(() => { gridRef.current = grid; }, [grid]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAttendanceMonthViewAPI({
        month: `${year}-${String(month).padStart(2,'0')}`,
        ...(deptFilter !== 'all' ? { dept: deptFilter } : {}),
      });
      const { employees: emps = [], attendance = [], codes: apiCodes = [], departments: apiDepts = [] } = res.data?.data || {};
      setEmployees(emps);
      if (apiCodes.length) setCodes(apiCodes);
      setDepts(apiDepts);

      const g = {};
      for (const r of attendance) {
        const d = new Date(r.attendance_date).getDate();
        g[`${r.employee_id}_${d}`] = { status: r.status, check_in: r.check_in, check_out: r.check_out, overtime_hrs: parseFloat(r.overtime_hrs || 0), leave_request_id: r.leave_request_id || null };
      }
      for (const emp of emps) {
        for (let d = 1; d <= daysInMonth(year, month); d++) {
          const key = `${emp.id}_${d}`;
          if (!g[key]) {
            const { isSat, isSun } = getDayInfo(year, month, d);
            if (isSat || isSun) g[key] = { status: 'WO', auto: true };
          }
        }
      }
      setGrid(g);
    } catch { toast.error('Failed to load attendance data'); }
    finally   { setLoading(false); }
  }, [year, month, deptFilter]);

  useEffect(() => { loadData(); }, [loadData]);

  const triggerSave = useCallback(() => {
    setSaveStatus('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const pending = [...pendingRef.current.entries()];
      if (!pending.length) { setSaveStatus('saved'); return; }
      pendingRef.current.clear();
      const toSave  = pending.filter(([, s]) => s !== null);
      const toClear = pending.filter(([, s]) => s === null);
      try {
        if (toSave.length) {
          const records = toSave.map(([key, status]) => {
            const [empId, day] = key.split('_');
            const existing = gridRef.current[key] || {};
            return { employee_id: parseInt(empId), attendance_date: fmtDate(year, month, parseInt(day)), status, check_in: existing.check_in || null, check_out: existing.check_out || null, overtime_hrs: existing.overtime_hrs || 0 };
          });
          await bulkMarkAttendanceAPI({ records });
        }
        if (toClear.length) {
          const records = toClear.map(([key]) => {
            const [empId, day] = key.split('_');
            return { employee_id: parseInt(empId), attendance_date: fmtDate(year, month, parseInt(day)) };
          });
          await clearAttendanceBulkAPI({ records });
        }
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
        toast.error('Auto-save failed — please refresh');
      }
    }, 900);
  }, [year, month]);

  const applyStatus = useCallback((status) => {
    const keys = picker ? [picker.key] : [...selected];
    if (!keys.length) return;
    setGrid(prev => {
      const next = { ...prev };
      for (const key of keys) {
        if (status === null) delete next[key];
        else next[key] = { ...(prev[key] || {}), status, auto: false };
      }
      return next;
    });
    for (const key of keys) pendingRef.current.set(key, status);
    triggerSave();
    if (picker) setPicker(null);
    if (selected.size) { setSelected(new Set()); setShowBulkBar(false); }
  }, [picker, selected, triggerSave]);

  const handleCellClick = useCallback((e, empId, day, empIdx) => {
    e.stopPropagation();
    const key = `${empId}_${day}`;
    // Block editing leave-locked cells
    if (gridRef.current[key]?.leave_request_id) {
      toast('This date is locked by an approved leave.\nTo change it, go to Leave Management.', { icon:'🔒', duration:3000 });
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      setSelected(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
      setLastClickEmpIdx(empIdx); setLastClickDay(day);
      setShowBulkBar(true); setPicker(null); return;
    }
    if (e.shiftKey && lastClickEmpIdx !== null) {
      const es = Math.min(lastClickEmpIdx, empIdx), ee = Math.max(lastClickEmpIdx, empIdx);
      const ds = Math.min(lastClickDay || day, day), de = Math.max(lastClickDay || day, day);
      const n = new Set(selected);
      for (let ei = es; ei <= ee; ei++)
        for (let d = ds; d <= de; d++) n.add(`${employees[ei].id}_${d}`);
      setSelected(n); setShowBulkBar(true); setPicker(null); return;
    }
    setSelected(new Set()); setShowBulkBar(false);
    setLastClickEmpIdx(empIdx); setLastClickDay(day);
    const rect = e.currentTarget.getBoundingClientRect();
    setPicker({ key, x: rect.left + rect.width / 2, y: rect.bottom });
  }, [lastClickEmpIdx, lastClickDay, selected, employees]);

  const handleRowHeaderClick = useCallback((empId, empIdx) => {
    const n = new Set();
    for (let d = 1; d <= totalDays; d++) n.add(`${empId}_${d}`);
    setSelected(n); setShowBulkBar(true); setPicker(null);
    setLastClickEmpIdx(empIdx);
  }, [totalDays]);

  const handleColHeaderClick = useCallback((day) => {
    const n = new Set();
    for (const emp of employees) n.add(`${emp.id}_${day}`);
    setSelected(n); setShowBulkBar(true); setPicker(null);
    setLastClickDay(day);
  }, [employees]);

  const exportPDF = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
      doc.setFontSize(14); doc.setTextColor(15, 23, 42);
      doc.text('RSP EXIM — Attendance Sheet', 14, 14);
      doc.setFontSize(10); doc.setTextColor(100, 116, 139);
      doc.text(monthLabel, 14, 20);
      doc.text(`Generated: ${new Date().toLocaleDateString('en-AE')}`, 14, 25);
      const head = [['SL','Employee','Emp ID',...days.map(d => `${d}\n${getDayInfo(year,month,d).letter}`)]];
      const body = employees.map((emp, idx) => [
        idx+1, `${emp.full_name}\n${emp.designation||''}`, emp.employee_code,
        ...days.map(d => grid[`${emp.id}_${d}`]?.status || ''),
      ]);
      autoTable(doc, {
        head, body, startY: 30,
        styles: { fontSize: 6, cellPadding: 1.5, valign: 'middle', halign: 'center' },
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7 },
        columnStyles: { 0: { cellWidth: 8 }, 1: { cellWidth: 36, halign: 'left' }, 2: { cellWidth: 16 } },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index > 2) {
            const st = data.cell.raw;
            const c = codes.find(x => x.code === st);
            if (c) {
              const bg = c.color_bg.replace('#','');
              const r = parseInt(bg.slice(0,2),16), g = parseInt(bg.slice(2,4),16), b = parseInt(bg.slice(4,6),16);
              data.cell.styles.fillColor = [r, g, b];
              const ft = c.color_text.replace('#','');
              data.cell.styles.textColor = [parseInt(ft.slice(0,2),16), parseInt(ft.slice(2,4),16), parseInt(ft.slice(4,6),16)];
            }
          }
        },
        didDrawPage: (data) => {
          const pg = doc.internal.getNumberOfPages();
          doc.setFontSize(8); doc.setTextColor(150);
          doc.text(`Page ${pg}`, data.settings.margin.left, doc.internal.pageSize.height - 8);
          doc.text('Prepared by: ____________  Approved by: ____________', doc.internal.pageSize.width - 100, doc.internal.pageSize.height - 8);
        },
      });
      doc.save(`Attendance_${monthLabel.replace(' ','_')}.pdf`);
      toast.success('PDF exported');
    } catch (err) { toast.error('PDF export failed: ' + err.message); }
  };

  const exportExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const wsData = [
        [`RSP EXIM — Attendance Sheet — ${monthLabel}`], [],
        ['SL','Employee Name','Designation','Emp ID','Department',...days.map(d => `${d} (${getDayInfo(year,month,d).letter})`), 'Total Present','Total OT Hrs'],
        ...employees.map((emp, idx) => {
          let present = 0, otHrs = 0;
          const statusRow = days.map(d => {
            const rec = grid[`${emp.id}_${d}`];
            if (rec?.status) {
              const c = codes.find(x => x.code === rec.status);
              if (c?.is_work_day) { present++; otHrs += rec.overtime_hrs || 0; }
            }
            return rec?.status || '';
          });
          return [idx+1, emp.full_name, emp.designation||'', emp.employee_code, emp.dept_name||'', ...statusRow, present, otHrs.toFixed(2)];
        }),
      ];
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      ws['!cols'] = [{ wch:4 }, { wch:25 }, { wch:20 }, { wch:12 }, { wch:15 }, ...days.map(() => ({ wch:4 })), { wch:10 }, { wch:8 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
      XLSX.writeFile(wb, `Attendance_${monthLabel.replace(' ','_')}.xlsx`);
      toast.success('Excel exported');
    } catch (err) { toast.error('Excel export failed: ' + err.message); }
  };

  const codeMap = useMemo(() => Object.fromEntries(codes.map(c => [c.code, c])), [codes]);

  const renderCell = (emp, day, empIdx) => {
    const key    = `${emp.id}_${day}`;
    const rec    = grid[key];
    const status = rec?.status || '';
    const cfg    = codeMap[status];
    const isSelected      = selected.has(key);
    const isPickerTarget  = picker?.key === key;
    const { isSat, isSun } = getDayInfo(year, month, day);
    const isLeaveLocked   = !!rec?.leave_request_id;

    let bg = '#fff';
    if (isSat || isSun) bg = isSun ? 'rgba(254,226,226,0.35)' : 'rgba(254,243,199,0.35)';
    if (cfg) bg = cfg.color_bg;

    return (
      <td key={day}
          onClick={e => handleCellClick(e, emp.id, day, empIdx)}
          title={isLeaveLocked
            ? `${cfg?.code||status} — Locked by approved leave (edit in Leave Management)`
            : cfg ? `${cfg.code} — ${cfg.description}` : `Day ${day} — not marked`}
          style={{
            background:    bg,
            color:         cfg ? cfg.color_text : '#cbd5e1',
            outline:       isSelected || isPickerTarget ? '2px solid #3b82f6' : 'none',
            outlineOffset: '-1px',
            cursor:        isLeaveLocked ? 'not-allowed' : 'pointer',
            userSelect:    'none',
            borderRight:   '1px solid #e2e8f0',
            borderBottom:  '1px solid #e2e8f0',
            minWidth: 38, height: 50,
            textAlign: 'center', verticalAlign: 'middle',
            fontSize: 10, fontWeight: 700,
            transition: 'outline 0.05s',
            position: 'relative',
            opacity: isLeaveLocked ? 0.85 : 1,
          }}>
        {cfg ? cfg.code : '·'}
        {isLeaveLocked && (
          <div style={{ position:'absolute', top:1, right:2, fontSize:7, color: cfg?.color_text || '#6b7280', opacity:0.7 }}>🔒</div>
        )}
        {parseFloat(rec?.overtime_hrs || 0) > 0 && status === 'PR' && (
          <div style={{ fontSize: 8, color: '#f97316', fontWeight: 400, lineHeight: 1, marginTop: 1 }}>
            +{rec.overtime_hrs}h
          </div>
        )}
      </td>
    );
  };

  const filteredEmployees = useMemo(() => {
    if (deptFilter === 'all') return employees;
    return employees.filter(e => String(e.department_id) === String(deptFilter));
  }, [employees, deptFilter]);

  const empWorkStats = useMemo(() => {
    const result = {};
    for (const emp of filteredEmployees) {
      let present=0, wo=0, holiday=0;
      for (let d=1; d<=totalDays; d++) {
        const rec = grid[`${emp.id}_${d}`];
        if (!rec) continue;
        const c = codeMap[rec.status] || {};
        if (c.is_work_day)                             present++;
        else if (rec.status === 'WO')                  wo++;
        else if (c.is_holiday || rec.status === 'NH')  holiday++;
      }
      const totalWork = totalDays - wo - holiday;
      const pct = totalWork > 0 ? Math.round((present / totalWork) * 100) : 0;
      result[emp.id] = { present, totalWork, pct };
    }
    return result;
  }, [filteredEmployees, grid, totalDays, codeMap]);

  return (
    <AppLayout>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', userSelect: 'none' }}
           onClick={() => { setPicker(null); }}>

        {/* Toolbar */}
        <div style={{ background: '#fff', borderBottom: '1px solid #e2e8f0', padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', flexShrink: 0 }}>
          <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 10, padding: 3, gap: 2 }}>
            {[
              { key: 'sheet',    icon: <Users size={13}/>,    label: 'Attendance Sheet' },
              { key: 'summary',  icon: <BarChart2 size={13}/>, label: 'Work Summary'    },
              { key: 'overtime', icon: <Clock size={13}/>,    label: 'Overtime Report'  },
            ].map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} style={{
                display: 'flex', alignItems: 'center', gap: 5, padding: '6px 14px',
                borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                background: tab === t.key ? '#fff' : 'transparent',
                color:      tab === t.key ? '#0f172a' : '#64748b',
                boxShadow:  tab === t.key ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                transition: 'all .15s',
              }}>
                {t.icon}{t.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, border: '1px solid #e2e8f0', borderRadius: 10, padding: '4px 10px', background: '#f8fafc', marginLeft: 'auto' }}>
            <button onClick={() => { if (month === 1) { setYear(y => y-1); setMonth(12); } else setMonth(m => m-1); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', display: 'flex' }}>
              <ChevronLeft size={15}/>
            </button>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', minWidth: 130, textAlign: 'center' }}>{monthLabel}</span>
            <button onClick={() => { if (month === 12) { setYear(y => y+1); setMonth(1); } else setMonth(m => m+1); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', display: 'flex' }}>
              <ChevronRight size={15}/>
            </button>
          </div>

          <div style={{
            fontSize: 11, fontWeight: 600, padding: '5px 12px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 5,
            background: saveStatus === 'saved' ? '#f0fdf4' : saveStatus === 'saving' ? '#fefce8' : '#fef2f2',
            color:      saveStatus === 'saved' ? '#15803d' : saveStatus === 'saving' ? '#a16207' : '#dc2626',
          }}>
            {saveStatus === 'saved'  && <><Check size={12}/> All Saved</>}
            {saveStatus === 'saving' && <><Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }}/> Saving…</>}
            {saveStatus === 'error'  && 'Error — Retry'}
          </div>

          <button onClick={loadData} title="Refresh" style={btnStyle('#f1f5f9','#475569')}><RefreshCw size={14}/></button>
          <button onClick={exportPDF}   style={btnStyle('#dbeafe','#1e40af')}><Download size={14}/> <span style={{ fontSize: 11, fontWeight: 600 }}>PDF</span></button>
          <button onClick={exportExcel} style={btnStyle('#dcfce7','#15803d')}><FileSpreadsheet size={14}/> <span style={{ fontSize: 11, fontWeight: 600 }}>Excel</span></button>

          {depts.length > 0 && tab === 'sheet' && (
            <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)}
                    style={{ fontSize: 11, border: '1px solid #e2e8f0', borderRadius: 8, padding: '5px 8px', background: '#f8fafc', color: '#374151', cursor: 'pointer' }}>
              <option value="all">All Departments</option>
              {depts.map(d => <option key={d.id} value={d.id}>{d.dept_name}</option>)}
            </select>
          )}
        </div>

        {/* Legend */}
        {tab === 'sheet' && (
          <div style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', padding: '6px 20px', display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', flexShrink: 0 }}>
            {codes.map(c => (
              <span key={c.code} style={{ background: c.color_bg, color: c.color_text, fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4, cursor: 'default' }}
                    title={c.description}>
                {c.code}
              </span>
            ))}
            <span style={{ fontSize: 10, color: '#94a3b8', marginLeft: 6 }}>· = not marked</span>
            {selected.size > 0 && (
              <span style={{ marginLeft: 'auto', fontSize: 11, color: '#3b82f6', fontWeight: 600 }}>
                {selected.size} cell{selected.size !== 1 ? 's' : ''} selected
              </span>
            )}
          </div>
        )}

        {/* Main content */}
        {loading ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Loader2 size={26} style={{ animation: 'spin 1s linear infinite', color: '#22c55e' }}/>
            <span style={{ color: '#64748b' }}>Loading attendance data…</span>
          </div>
        ) : tab !== 'sheet' ? (
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {tab === 'summary' && (
              <WorkSummaryTab employees={filteredEmployees} grid={grid} codes={codes} year={year} month={month} totalDays={totalDays} departments={depts} />
            )}
            {tab === 'overtime' && (
              <OvertimeTab employees={filteredEmployees} grid={grid} year={year} month={month} totalDays={totalDays} />
            )}
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
            <Users size={40} style={{ opacity: .3, marginBottom: 12 }}/>
            <div>No active employees found</div>
          </div>
        ) : (
          <div style={{ flex: 1, overflow: 'auto', position: 'relative' }} onClick={e => e.stopPropagation()}>
            <table style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%', tableLayout: 'fixed' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                <tr>
                  <th style={{ ...stickyCell(0), ...hdr, width: 36, minWidth: 36, borderRight: '1px solid #1e293b', borderBottom: '1px solid #1e293b' }}>#</th>
                  <th onClick={e => e.stopPropagation()}
                      style={{ ...stickyCell(36), ...hdr, width: 180, minWidth: 180, textAlign: 'left', paddingLeft: 10, borderRight: '1px solid #1e293b', borderBottom: '1px solid #1e293b' }}>
                    Employee
                  </th>
                  <th style={{ ...stickyCell(216), ...hdr, width: 76, minWidth: 76, borderRight: '2px solid #374151', borderBottom: '1px solid #1e293b', boxShadow: '4px 0 8px -2px rgba(0,0,0,0.3)' }}>Emp ID</th>
                  {days.map(d => {
                    const { isSun, isSat, letter } = getDayInfo(year, month, d);
                    return (
                      <th key={d}
                          onClick={e => { e.stopPropagation(); handleColHeaderClick(d); }}
                          title="Click to select entire column"
                          style={{
                            ...hdr, minWidth: 38, cursor: 'pointer',
                            color:  isSun ? '#fca5a5' : isSat ? '#86efac' : '#fff',
                            background: isSun || isSat ? '#1a2744' : '#0f172a',
                            borderRight: '1px solid #1e293b', borderBottom: '1px solid #334155',
                            fontSize: 11, fontWeight: 700, lineHeight: 1, paddingTop: 5, verticalAlign: 'top',
                          }}>
                        <div>{d}</div>
                        <div style={{ fontSize: 9, opacity: .6, marginTop: 2, fontWeight: 400 }}>{letter}</div>
                      </th>
                    );
                  })}
                  <th style={{ ...hdr, minWidth: 72, width: 72, background: '#1e3a5f', borderLeft: '2px solid #374151', borderBottom: '1px solid #1e293b', fontSize: 10, fontWeight: 700, lineHeight: 1.3 }}>
                    <div>Working</div>
                    <div style={{ fontSize: 9, opacity: 0.7, fontWeight: 400 }}>Days</div>
                  </th>
                  <th style={{ ...hdr, minWidth: 64, width: 64, background: '#1e3a5f', borderRight: '1px solid #1e293b', borderBottom: '1px solid #1e293b', fontSize: 10, fontWeight: 700, lineHeight: 1.3 }}>
                    <div>Att %</div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp, idx) => (
                  <tr key={emp.id} style={{ background: idx % 2 === 0 ? '#fff' : '#f8fafc' }}>
                    <td style={{ ...stickyCell(0), background: idx % 2 === 0 ? '#fff' : '#f8fafc', textAlign: 'center', fontSize: 10, color: '#94a3b8', fontWeight: 500, borderRight: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', height: 50, verticalAlign: 'middle' }}>
                      {idx + 1}
                    </td>
                    <td style={{ ...stickyCell(36), background: idx % 2 === 0 ? '#fff' : '#f8fafc', borderRight: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', height: 50, verticalAlign: 'middle', paddingLeft: 10, cursor: 'pointer' }}
                        onClick={e => { e.stopPropagation(); handleRowHeaderClick(emp.id, idx); }}
                        title="Click to select entire row">
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 }}>{emp.full_name}</div>
                      <div style={{ fontSize: 10, color: '#94a3b8', lineHeight: 1.2, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 }}>
                        {emp.designation ? `${emp.designation}` : ''}{emp.designation && emp.dept_name ? ' · ' : ''}{emp.dept_name || ''}
                      </div>
                    </td>
                    <td style={{ ...stickyCell(216), background: idx % 2 === 0 ? '#fff' : '#f8fafc', borderRight: '2px solid #cbd5e1', borderBottom: '1px solid #e2e8f0', height: 50, verticalAlign: 'middle', textAlign: 'center', fontSize: 10, fontWeight: 600, color: '#475569', boxShadow: '4px 0 8px -4px rgba(0,0,0,0.1)' }}>
                      {emp.employee_code}
                    </td>
                    {days.map(d => renderCell(emp, d, idx))}
                    {(() => {
                      const st = empWorkStats[emp.id] || { present:0, totalWork:0, pct:0 };
                      return (
                        <>
                          <td style={{ background: idx%2===0 ? '#f0f9ff' : '#e0f2fe', borderLeft: '2px solid #bae6fd', borderBottom: '1px solid #e2e8f0', textAlign: 'center', verticalAlign: 'middle', minWidth: 72, whiteSpace: 'nowrap', padding: '0 6px' }}>
                            <span style={{ fontSize: 11, fontWeight: 700, color: '#0369a1' }}>{st.present}</span>
                            <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 400 }}>/{st.totalWork}</span>
                          </td>
                          <td style={{ background: idx%2===0 ? '#f0f9ff' : '#e0f2fe', borderRight: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', textAlign: 'center', verticalAlign: 'middle', minWidth: 64 }}>
                            <span style={{
                              display: 'inline-block', padding: '2px 7px', borderRadius: 9999, fontWeight: 700, fontSize: 11,
                              background: st.pct>=90 ? '#dcfce7' : st.pct>=70 ? '#fef9c3' : '#fee2e2',
                              color:      st.pct>=90 ? '#15803d' : st.pct>=70 ? '#a16207' : '#dc2626',
                            }}>{st.pct}%</span>
                          </td>
                        </>
                      );
                    })()}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {picker && (
          <StatusPicker x={picker.x} y={picker.y} codes={codes}
            onSelect={applyStatus} onClose={() => setPicker(null)} />
        )}

        {showBulkBar && selected.size > 0 && !picker && (
          <BulkActionBar
            count={selected.size} codes={codes}
            onApply={applyStatus}
            onClearSelection={() => { setSelected(new Set()); }}
            onClose={() => { setSelected(new Set()); setShowBulkBar(false); }}
          />
        )}
      </div>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </AppLayout>
  );
}

// ── Style helpers ──────────────────────────────────────────────────────────────
const stickyCell = (left) => ({ position: 'sticky', left, zIndex: 2 });
const hdr = {
  background: '#0f172a', color: '#fff', textAlign: 'center',
  padding: '0 4px', height: 42, verticalAlign: 'middle',
  whiteSpace: 'nowrap', fontSize: 11, fontWeight: 600,
};
const btnStyle = (bg, color) => ({
  display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px',
  borderRadius: 8, border: 'none', cursor: 'pointer', background: bg, color,
  fontSize: 11, fontWeight: 600, transition: 'opacity .15s',
});
