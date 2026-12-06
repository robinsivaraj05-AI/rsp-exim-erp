import React, { useState, useEffect, useCallback, useMemo } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getPayrollPeriodsAPI, createPayrollPeriodAPI, deletePayrollPeriodAPI,
  getPayrollConfigAPI, updatePayrollConfigAPI,
  getPayrollEntriesAPI, approvePayrollAPI, payPayrollAPI, recalculatePayrollAPI,
  getPayrollEntryDetailAPI, addPayrollEarningAPI, deletePayrollEarningAPI,
  addPayrollDeductionAPI, deletePayrollDeductionAPI,
} from '../../api/hr';
import {
  Plus, X, Loader2, DollarSign, ChevronRight, CheckCircle, CreditCard,
  AlertCircle, Download, FileSpreadsheet, RefreshCw, Settings, Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmtAED  = (n) => `AED ${parseFloat(n||0).toLocaleString('en-AE',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const fmt     = (n) => parseFloat(n||0).toLocaleString('en-AE',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtN    = (n) => parseFloat(n||0).toFixed(1);
const STATUS_COLORS  = { draft:'badge-gray', processing:'badge-orange', approved:'badge-blue', paid:'badge-green', cancelled:'badge-red' };
const STATUS_LABELS  = { draft:'Draft', processing:'Processing', approved:'Approved', paid:'Paid', cancelled:'Cancelled' };

const amountToWords = (amount) => {
  if (!amount || amount <= 0) return 'Zero Dirhams Only';
  const ones = ['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine',
                 'Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const tens = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const conv = (n) => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n/10)] + (n%10 ? ' '+ones[n%10] : '');
    return ones[Math.floor(n/100)]+' Hundred'+(n%100 ? ' '+conv(n%100) : '');
  };
  const int = Math.floor(amount);
  const dec = Math.round((amount - int)*100);
  let res = '';
  if (int >= 1000000) res += conv(Math.floor(int/1000000))+' Million ';
  if (int % 1000000 >= 1000) res += conv(Math.floor((int%1000000)/1000))+' Thousand ';
  res += conv(int%1000);
  res = res.trim() + ' Dirhams';
  if (dec > 0) res += ' and '+conv(dec)+' Fils';
  return res + ' Only';
};

// ── PDF Payslip generator ─────────────────────────────────────────────────────
const generatePayslipPDF = async (entry, period, earnings, deductions, config) => {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation:'portrait', unit:'mm', format:'a4' });
  const W = 210, margin = 14;

  // Header
  doc.setFillColor(30, 58, 95);
  doc.rect(0, 0, W, 32, 'F');
  doc.setFontSize(16); doc.setFont('helvetica','bold'); doc.setTextColor(255,255,255);
  doc.text(config?.company_name || 'RSP EXIM', margin, 14);
  doc.setFontSize(9); doc.setFont('helvetica','normal');
  if (config?.company_address) doc.text(config.company_address, margin, 20);
  doc.setFontSize(14); doc.setFont('helvetica','bold'); doc.setTextColor(255,220,100);
  doc.text('SALARY SLIP', W - margin, 13, { align:'right' });
  doc.setFontSize(9); doc.setFont('helvetica','normal'); doc.setTextColor(255,255,255);
  doc.text(period?.period_name || '', W - margin, 20, { align:'right' });
  doc.text(`Period: ${period?.start_date?.slice(0,10)||''} to ${period?.end_date?.slice(0,10)||''}`, W - margin, 26, { align:'right' });

  // Employee info box
  doc.setTextColor(30,30,30); doc.setFontSize(10);
  let y = 40;
  doc.setFillColor(240,246,255);
  doc.rect(margin, y-4, W-2*margin, 32, 'F');
  doc.setFont('helvetica','bold'); doc.text('Employee Information', margin+2, y+1);
  doc.setFont('helvetica','normal'); doc.setFontSize(9);
  const col2 = W/2 + 10;
  y += 6;
  const infoRows = [
    ['Name', entry.employee_name || entry.full_name,'Employee ID', entry.employee_code],
    ['Designation', entry.designation||'—', 'Department', entry.dept_name||'—'],
    ['Joining Date', entry.hire_date?.slice(0,10)||'—', 'Bank', entry.bank_name||'—'],
    ['Account', entry.bank_account ? '****'+String(entry.bank_account).slice(-4) : '—', 'Email', entry.email||'—'],
  ];
  for (const [l1,v1,l2,v2] of infoRows) {
    doc.setFont('helvetica','bold'); doc.text(l1+':', margin+2, y);
    doc.setFont('helvetica','normal'); doc.text(String(v1), margin+34, y);
    doc.setFont('helvetica','bold'); doc.text(l2+':', col2, y);
    doc.setFont('helvetica','normal'); doc.text(String(v2), col2+30, y);
    y += 5.5;
  }

  y = 80;
  // Earnings table
  const earningsBody = [
    ['Basic Salary', fmt(entry.basic_salary)],
    ['Housing Allowance', fmt(entry.housing_allowance)],
    ['Transport Allowance', fmt(entry.transport_allowance)],
    ...(parseFloat(entry.other_allowance)>0 ? [['Other Allowance', fmt(entry.other_allowance)]] : []),
    ...(parseFloat(entry.overtime_amount)>0 ? [[`Overtime (${fmtN(entry.ot_hours)} hrs)`, fmt(entry.overtime_amount)]] : []),
    ...(earnings||[]).map(e => [e.description, fmt(e.amount)]),
  ];
  const baseGross = parseFloat(entry.basic_salary||0)+parseFloat(entry.housing_allowance||0)+
                    parseFloat(entry.transport_allowance||0)+parseFloat(entry.other_allowance||0)+
                    parseFloat(entry.overtime_amount||0);
  const addEarn   = (earnings||[]).reduce((s,e)=>s+parseFloat(e.amount||0),0);
  earningsBody.push(['Total Earnings', fmt(baseGross + addEarn)]);

  autoTable(doc, {
    head: [['Description','Amount (AED)']],
    body: earningsBody,
    startY: y, margin: { left: margin, right: margin },
    styles: { fontSize:9, cellPadding:3 },
    headStyles: { fillColor:[30,58,95], textColor:255, fontStyle:'bold' },
    columnStyles: { 0:{ cellWidth:'auto' }, 1:{ cellWidth:45, halign:'right', fontStyle:'bold' } },
    didParseCell: (d) => {
      if (d.section==='body' && d.row.index===earningsBody.length-1)
        d.cell.styles.fontStyle='bold';
    },
  });

  y = doc.lastAutoTable.finalY + 6;

  // Attendance summary
  const attBody = [
    ['Calendar Days', String(parseFloat(entry.present_days||0)+parseFloat(entry.absent_days||0)+parseFloat(entry.paid_leave_days||0)+parseFloat(entry.unpaid_days||0))],
    ['Present Days', fmtN(entry.present_days)],
    ['Weekly Off', fmtN(entry.unpaid_days) === fmtN(0) ? '—' : '—'],
    ['Paid Leave', fmtN(entry.paid_leave_days)],
    ['Absent (Unpaid)', fmtN(entry.absent_days)],
    ['OT Hours', fmtN(entry.ot_hours)],
    ['Attendance %', (entry.attendance_pct||0)+'%'],
  ];

  autoTable(doc, {
    head: [['Attendance Summary','']],
    body: attBody,
    startY: y, margin: { left: margin, right: margin },
    styles: { fontSize:9, cellPadding:3 },
    headStyles: { fillColor:[22,101,52], textColor:255, fontStyle:'bold' },
    columnStyles: { 0:{ cellWidth:'auto' }, 1:{ cellWidth:45, halign:'right' } },
  });

  y = doc.lastAutoTable.finalY + 6;

  // Deductions table
  const deductBody = [];
  if (parseFloat(entry.absent_deduction)>0) deductBody.push(['Absent Day Deduction', fmt(entry.absent_deduction)]);
  if (parseFloat(entry.advance_deduction)>0) deductBody.push(['Advance Recovery', fmt(entry.advance_deduction)]);
  if (parseFloat(entry.late_deduction)>0) deductBody.push(['Late Deduction', fmt(entry.late_deduction)]);
  if (parseFloat(entry.other_deduction)>0) deductBody.push(['Other Deduction', fmt(entry.other_deduction)]);
  (deductions||[]).forEach(d => deductBody.push([d.description, fmt(d.amount)]));

  if (deductBody.length) {
    deductBody.push(['Total Deductions', fmt(entry.total_deductions)]);
    autoTable(doc, {
      head: [['Deductions','Amount (AED)']],
      body: deductBody,
      startY: y, margin: { left: margin, right: margin },
      styles: { fontSize:9, cellPadding:3 },
      headStyles: { fillColor:[153,27,27], textColor:255, fontStyle:'bold' },
      columnStyles: { 0:{ cellWidth:'auto' }, 1:{ cellWidth:45, halign:'right', fontStyle:'bold' } },
    });
    y = doc.lastAutoTable.finalY + 6;
  }

  // Net salary box
  if (y > 240) { doc.addPage(); y = 20; }
  doc.setFillColor(21,128,61);
  doc.rect(margin, y, W-2*margin, 20, 'F');
  doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(255,255,255);
  doc.text('NET SALARY PAYABLE', margin+4, y+8);
  doc.setFontSize(14);
  doc.text(fmtAED(entry.net_salary), W-margin-4, y+8, { align:'right' });
  doc.setFontSize(8); doc.setFont('helvetica','italic');
  doc.text(amountToWords(parseFloat(entry.net_salary||0)), margin+4, y+16);

  y += 28;
  // Signature lines
  doc.setTextColor(30,30,30); doc.setFont('helvetica','normal'); doc.setFontSize(9);
  const sigCols = [margin, W/4, W/2, W*0.72];
  const sigLabels = ['Prepared By','Verified By','Approved By','Employee Signature'];
  for (let i=0;i<4;i++) {
    doc.line(sigCols[i], y+8, sigCols[i]+40, y+8);
    doc.text(sigLabels[i], sigCols[i], y+13);
  }
  doc.setFontSize(7); doc.setTextColor(120);
  doc.text(`Generated: ${new Date().toLocaleString('en-AE')}  |  This is a system-generated payslip.`, W/2, y+22, { align:'center' });

  doc.save(`Payslip_${entry.employee_code}_${(period?.period_name||'').replace(/\s+/g,'_')}.pdf`);
};

// ── Excel export ──────────────────────────────────────────────────────────────
const exportExcel = async (entries, period) => {
  const { utils, writeFile } = await import('xlsx');
  const rows = [
    ['#','Employee','Emp ID','Department','Basic','Housing','Transport','Other','OT Hrs','OT Amount',
     'Additional','Gross','Absent Days','Leave Days','Deductions','Net Pay','Att %','Status'],
    ...entries.map((e,i) => [
      i+1, e.employee_name||e.full_name, e.employee_code, e.dept_name||'',
      parseFloat(e.basic_salary||0), parseFloat(e.housing_allowance||0),
      parseFloat(e.transport_allowance||0), parseFloat(e.other_allowance||0),
      parseFloat(e.ot_hours||0), parseFloat(e.overtime_amount||0),
      parseFloat(e.additional_earnings||0), parseFloat(e.gross_salary||0),
      parseFloat(e.absent_days||0), parseFloat(e.paid_leave_days||0),
      parseFloat(e.total_deductions||0), parseFloat(e.net_salary||0),
      (e.attendance_pct||0)+'%', 'processed',
    ]),
    ['','TOTAL','','',
     entries.reduce((s,e)=>s+parseFloat(e.basic_salary||0),0),
     entries.reduce((s,e)=>s+parseFloat(e.housing_allowance||0),0),
     entries.reduce((s,e)=>s+parseFloat(e.transport_allowance||0),0),
     entries.reduce((s,e)=>s+parseFloat(e.other_allowance||0),0),'',
     entries.reduce((s,e)=>s+parseFloat(e.overtime_amount||0),0),
     entries.reduce((s,e)=>s+parseFloat(e.additional_earnings||0),0),
     entries.reduce((s,e)=>s+parseFloat(e.gross_salary||0),0),'','',
     entries.reduce((s,e)=>s+parseFloat(e.total_deductions||0),0),
     entries.reduce((s,e)=>s+parseFloat(e.net_salary||0),0),'','',
    ],
  ];
  const ws = utils.aoa_to_sheet(rows);
  ws['!cols'] = [3,20,10,15,10,10,10,8,8,10,10,12,8,8,10,12,8,10].map(w=>({wch:w}));
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, 'Payroll');
  writeFile(wb, `Payroll_${(period?.period_name||'export').replace(/\s+/g,'_')}.xlsx`);
};

// ── Main Component ────────────────────────────────────────────────────────────
export default function PayrollPage() {
  const [periods, setPeriods]           = useState([]);
  const [loading, setLoading]           = useState(true);
  const [selected, setSelected]         = useState(null);
  const [entries, setEntries]           = useState([]);
  const [loadingEnt, setLoadingEnt]     = useState(false);
  const [config, setConfig]             = useState({});
  const [codes, setCodes]               = useState([]);
  const [activeTab, setActiveTab]       = useState('employees');
  const [modal, setModal]               = useState(null); // 'create' | 'entry' | 'config'
  const [entryDetail, setEntryDetail]   = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving]             = useState(false);
  const [working, setWorking]           = useState(false);
  const [generating, setGenerating]     = useState(false);
  const [cfgEdits, setCfgEdits]         = useState({});
  const [earnForm, setEarnForm]         = useState({ description:'', amount:'', earning_type:'other', remarks:'' });
  const [dedForm,  setDedForm]          = useState({ description:'', amount:'', deduction_type:'other', remarks:'' });

  const now = new Date();
  const [form, setForm] = useState({
    period_name: `Payroll ${now.toLocaleString('en',{month:'long'})} ${now.getFullYear()}`,
    start_date: new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0,10),
    end_date:   new Date(now.getFullYear(), now.getMonth()+1, 0).toISOString().slice(0,10),
    payment_date: new Date(now.getFullYear(), now.getMonth()+1, 0).toISOString().slice(0,10),
  });

  const loadPeriods = useCallback(async () => {
    setLoading(true);
    try { const { data } = await getPayrollPeriodsAPI(); setPeriods(data.data||[]); } catch {}
    setLoading(false);
  }, []);

  const loadConfig = useCallback(async () => {
    try { const { data } = await getPayrollConfigAPI(); setConfig(data.data?.config||{}); setCodes(data.data?.codes||[]); } catch {}
  }, []);

  useEffect(() => { loadPeriods(); loadConfig(); }, [loadPeriods, loadConfig]);

  const handleDeletePeriod = async (p, e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete "${p.period_name}"?\n\nStatus: ${p.status}\n\nAll payroll entries for this period will be permanently removed.`)) return;
    try {
      await deletePayrollPeriodAPI(p.id);
      toast.success('Payroll period deleted');
      if (selected?.id === p.id) { setSelected(null); setEntries([]); }
      loadPeriods();
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to delete payroll period'); }
  };

  const selectPeriod = async (p) => {
    setSelected(p); setEntries([]); setActiveTab('employees');
    setLoadingEnt(true);
    try { const { data } = await getPayrollEntriesAPI(p.id); setEntries(data.data||[]); } catch {}
    setLoadingEnt(false);
  };

  const openEntryDetail = async (entry) => {
    setLoadingDetail(true); setModal('entry'); setEntryDetail(null);
    setEarnForm({ description:'', amount:'', earning_type:'other', remarks:'' });
    setDedForm({ description:'', amount:'', deduction_type:'other', remarks:'' });
    try {
      const { data } = await getPayrollEntryDetailAPI(selected.id, entry.id);
      setEntryDetail(data.data);
    } catch { toast.error('Could not load payroll detail'); setModal(null); }
    setLoadingDetail(false);
  };

  const handleCreate = async (e) => {
    e.preventDefault(); setSaving(true);
    try {
      await createPayrollPeriodAPI(form);
      toast.success('Payroll period created and calculated');
      setModal(null); loadPeriods();
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to create payroll'); }
    setSaving(false);
  };

  const handleApprove = async () => {
    if (!window.confirm('Approve this payroll period?')) return;
    setWorking(true);
    try { await approvePayrollAPI(selected.id); toast.success('Payroll approved'); loadPeriods(); setSelected(p=>({...p,status:'approved'})); }
    catch (err) { toast.error(err?.response?.data?.message||'Approval failed'); }
    setWorking(false);
  };

  const handlePay = async () => {
    if (!window.confirm('Process payment and post to Finance? This cannot be undone.')) return;
    setWorking(true);
    try {
      const { data } = await payPayrollAPI(selected.id);
      toast.success(data.message || 'Payroll paid and posted to Finance');
      loadPeriods(); setSelected(p=>({...p,status:'paid'}));
    } catch (err) { toast.error(err?.response?.data?.message||'Payment failed'); }
    setWorking(false);
  };

  const handleRecalculate = async () => {
    if (!window.confirm('Recalculate all entries from attendance? Existing manual adjustments will be lost.')) return;
    setWorking(true);
    try {
      await recalculatePayrollAPI(selected.id);
      toast.success('Payroll recalculated');
      const { data } = await getPayrollEntriesAPI(selected.id);
      setEntries(data.data||[]); loadPeriods();
    } catch (err) { toast.error(err?.response?.data?.message||'Recalculation failed'); }
    setWorking(false);
  };

  const handleAddEarning = async (e) => {
    e.preventDefault(); if (!entryDetail) return;
    setSaving(true);
    try {
      await addPayrollEarningAPI(selected.id, entryDetail.entry.id, earnForm);
      toast.success('Earning added');
      const { data } = await getPayrollEntryDetailAPI(selected.id, entryDetail.entry.id);
      setEntryDetail(data.data);
      setEarnForm({ description:'', amount:'', earning_type:'other', remarks:'' });
      const { data: ed } = await getPayrollEntriesAPI(selected.id); setEntries(ed.data||[]);
    } catch (err) { toast.error(err?.response?.data?.message||'Failed'); }
    setSaving(false);
  };

  const handleDeleteEarning = async (earnId) => {
    if (!window.confirm('Remove this earning?')) return;
    try {
      await deletePayrollEarningAPI(selected.id, earnId);
      toast.success('Earning removed');
      const { data } = await getPayrollEntryDetailAPI(selected.id, entryDetail.entry.id);
      setEntryDetail(data.data);
      const { data: ed } = await getPayrollEntriesAPI(selected.id); setEntries(ed.data||[]);
    } catch { toast.error('Failed to remove earning'); }
  };

  const handleAddDeduction = async (e) => {
    e.preventDefault(); if (!entryDetail) return;
    setSaving(true);
    try {
      await addPayrollDeductionAPI(selected.id, entryDetail.entry.id, dedForm);
      toast.success('Deduction added');
      const { data } = await getPayrollEntryDetailAPI(selected.id, entryDetail.entry.id);
      setEntryDetail(data.data);
      setDedForm({ description:'', amount:'', deduction_type:'other', remarks:'' });
      const { data: ed } = await getPayrollEntriesAPI(selected.id); setEntries(ed.data||[]);
    } catch (err) { toast.error(err?.response?.data?.message||'Failed'); }
    setSaving(false);
  };

  const handleDeleteDeduction = async (dedId) => {
    if (!window.confirm('Remove this deduction?')) return;
    try {
      await deletePayrollDeductionAPI(selected.id, dedId);
      toast.success('Deduction removed');
      const { data } = await getPayrollEntryDetailAPI(selected.id, entryDetail.entry.id);
      setEntryDetail(data.data);
      const { data: ed } = await getPayrollEntriesAPI(selected.id); setEntries(ed.data||[]);
    } catch { toast.error('Failed to remove deduction'); }
  };

  const handleSaveConfig = async () => {
    setWorking(true);
    try { await updatePayrollConfigAPI(cfgEdits); toast.success('Configuration saved'); loadConfig(); setCfgEdits({}); }
    catch { toast.error('Failed to save config'); }
    setWorking(false);
  };

  const handleDownloadPayslip = async () => {
    if (!entryDetail) return;
    setGenerating(true);
    try { await generatePayslipPDF(entryDetail.entry, entryDetail.period, entryDetail.earnings, entryDetail.deductions, config); }
    catch (err) { toast.error('PDF failed: '+err.message); }
    setGenerating(false);
  };

  const handleExportExcel = async () => {
    setGenerating(true);
    try { await exportExcel(entries, selected); toast.success('Excel downloaded'); }
    catch (err) { toast.error('Excel failed: '+err.message); }
    setGenerating(false);
  };

  const totals = useMemo(() => entries.reduce((acc,e) => ({
    basic:    acc.basic    + parseFloat(e.basic_salary||0),
    housing:  acc.housing  + parseFloat(e.housing_allowance||0),
    transport:acc.transport+ parseFloat(e.transport_allowance||0),
    other:    acc.other    + parseFloat(e.other_allowance||0),
    ot_hrs:   acc.ot_hrs   + parseFloat(e.ot_hours||0),
    ot_amt:   acc.ot_amt   + parseFloat(e.overtime_amount||0),
    addl:     acc.addl     + parseFloat(e.additional_earnings||0),
    gross:    acc.gross    + parseFloat(e.gross_salary||0),
    ded:      acc.ded      + parseFloat(e.total_deductions||0),
    net:      acc.net      + parseFloat(e.net_salary||0),
    present:  acc.present  + parseFloat(e.present_days||0),
    absent:   acc.absent   + parseFloat(e.absent_days||0),
  }), { basic:0,housing:0,transport:0,other:0,ot_hrs:0,ot_amt:0,addl:0,gross:0,ded:0,net:0,present:0,absent:0 }), [entries]);

  const inp = (f, type='text') => ({
    type, value: form[f]??'',
    style: { width:'100%', padding:'8px 10px', border:'1px solid #d1d5db', borderRadius:6, fontSize:13, outline:'none' },
    onChange: ev => setForm(p=>({...p,[f]:ev.target.value})),
  });

  // ── Styles ──────────────────────────────────────────────────────────────────
  const thS = { padding:'9px 10px', textAlign:'left', fontWeight:700, color:'#374151', fontSize:11, whiteSpace:'nowrap', borderBottom:'2px solid #e5e7eb', background:'#f9fafb' };
  const thR = { ...thS, textAlign:'right' };
  const thC = { ...thS, textAlign:'center' };
  const tdS = { padding:'8px 10px', fontSize:12, borderBottom:'1px solid #f3f4f6', verticalAlign:'middle' };
  const tdR = { ...tdS, textAlign:'right', fontFamily:'monospace' };
  const tdC = { ...tdS, textAlign:'center' };

  const kpi = (label, value, bg, tc, bc) => (
    <div key={label} style={{ background:bg, border:`1px solid ${bc}`, borderRadius:12, padding:14 }}>
      <div style={{ fontSize:20, fontWeight:800, color:tc }}>{value}</div>
      <div style={{ fontSize:11, color:'#6b7280', marginTop:2 }}>{label}</div>
    </div>
  );

  const canEdit = selected && ['draft','processing'].includes(selected.status);

  return (
    <AppLayout title="Payroll">
      {/* Page header */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20 }}>
        <div>
          <h1 style={{ fontSize:22, fontWeight:800, color:'#111827', margin:0 }}>Payroll</h1>
          <p style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>
            Monthly payroll calculation · Attendance-based · OT from approved records · Auto-posts to Finance
          </p>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <button onClick={() => { setCfgEdits({}); setModal('config'); }}
                  style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 14px', background:'#f3f4f6', border:'1px solid #e5e7eb', borderRadius:8, fontSize:12, fontWeight:600, cursor:'pointer', color:'#374151' }}>
            <Settings size={14}/> Config
          </button>
          <button onClick={() => setModal('create')}
                  style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 16px', background:'#16a34a', color:'#fff', border:'none', borderRadius:8, fontSize:12, fontWeight:700, cursor:'pointer' }}>
            <Plus size={14}/> New Payroll Period
          </button>
        </div>
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'280px 1fr', gap:16, alignItems:'start' }}>
        {/* ── Left sidebar: period list ── */}
        <div>
          <div style={{ fontSize:11, fontWeight:700, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:8 }}>
            Payroll Periods
          </div>
          {loading ? (
            <div style={{ textAlign:'center', padding:32, color:'#9ca3af' }}>
              <Loader2 size={20} style={{ animation:'spin 1s linear infinite', margin:'0 auto 8px', display:'block' }}/>
            </div>
          ) : !periods.length ? (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:10, padding:32, textAlign:'center', color:'#9ca3af', fontSize:13 }}>
              <DollarSign size={28} style={{ margin:'0 auto 8px', display:'block' }}/> No periods yet.
            </div>
          ) : periods.map(p => (
            <div key={p.id} onClick={() => selectPeriod(p)} style={{
              cursor:'pointer', padding:'11px 14px', borderRadius:10, marginBottom:8,
              border:`1px solid ${selected?.id===p.id ? '#16a34a':'#e5e7eb'}`,
              background: selected?.id===p.id ? '#f0fdf4':'#fff',
              transition:'border-color .15s', position:'relative',
            }}>
              <div style={{ fontSize:13, fontWeight:700, color:'#111827', paddingRight:22 }}>{p.period_name}</div>
              <div style={{ fontSize:11, color:'#6b7280', marginTop:2 }}>{p.start_date?.slice(0,10)} — {p.end_date?.slice(0,10)}</div>
              <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:4 }}>
                <span className={`badge ${STATUS_COLORS[p.status]||'badge-gray'}`} style={{ fontSize:10 }}>{p.status}</span>
                {p.total_net > 0 && <span style={{ fontSize:11, color:'#374151', fontWeight:600 }}>{fmtAED(p.total_net)}</span>}
              </div>
              {['draft','processing'].includes(p.status) && (
                <button onClick={(e) => handleDeletePeriod(p, e)}
                        title="Delete this payroll period"
                        style={{ position:'absolute', top:8, right:8, background:'none', border:'none', cursor:'pointer',
                          color:'#d1d5db', padding:3, borderRadius:4, lineHeight:1 }}
                        onMouseEnter={el => el.currentTarget.style.color='#dc2626'}
                        onMouseLeave={el => el.currentTarget.style.color='#d1d5db'}>
                  <Trash2 size={13}/>
                </button>
              )}
            </div>
          ))}
        </div>

        {/* ── Main area ── */}
        <div>
          {!selected ? (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:12, padding:'80px 0', textAlign:'center', color:'#9ca3af' }}>
              <DollarSign size={48} style={{ margin:'0 auto 16px', display:'block' }}/>
              <div style={{ fontSize:14 }}>Select a payroll period to view the schedule.</div>
              <div style={{ fontSize:12, marginTop:6 }}>Or create a new payroll period using the button above.</div>
            </div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
              {/* Period header */}
              <div style={{ background:'#1e3a5f', borderRadius:12, padding:'14px 20px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                <div>
                  <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                    <span style={{ fontSize:16, fontWeight:700, color:'#fff' }}>{selected.period_name}</span>
                    <span style={{ padding:'2px 8px', background:'rgba(255,255,255,0.15)', color:'#fff', borderRadius:9999, fontSize:11, fontWeight:600 }}>
                      {STATUS_LABELS[selected.status]||selected.status}
                    </span>
                  </div>
                  <div style={{ fontSize:11, color:'rgba(255,255,255,0.55)', marginTop:3 }}>
                    {selected.start_date?.slice(0,10)} to {selected.end_date?.slice(0,10)}
                    {selected.payment_date ? ` · Payment: ${selected.payment_date.slice(0,10)}` : ''}
                  </div>
                </div>
                <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                  {canEdit && (
                    <button onClick={handleRecalculate} disabled={working}
                            style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', background:'rgba(255,255,255,0.12)', color:'#fff', border:'1px solid rgba(255,255,255,0.25)', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                      <RefreshCw size={12}/> Recalculate
                    </button>
                  )}
                  {canEdit && (
                    <button onClick={handleApprove} disabled={working}
                            style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', background:'rgba(255,255,255,0.15)', color:'#fff', border:'1px solid rgba(255,255,255,0.3)', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                      <CheckCircle size={12}/> Approve
                    </button>
                  )}
                  {selected.status === 'approved' && (
                    <button onClick={handlePay} disabled={working}
                            style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 14px', background:'#16a34a', color:'#fff', border:'none', borderRadius:7, fontSize:11, fontWeight:700, cursor:'pointer' }}>
                      <CreditCard size={12}/> {working ? 'Processing…' : 'Process Payment'}
                    </button>
                  )}
                  {selected.status === 'paid' && (
                    <div style={{ display:'flex', alignItems:'center', gap:6, color:'#86efac', fontSize:12, fontWeight:600 }}>
                      <CheckCircle size={15}/> Paid & posted to Finance
                    </div>
                  )}
                  <button onClick={handleExportExcel} disabled={generating || !entries.length}
                          style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', background:'rgba(255,255,255,0.1)', color:'#fff', border:'1px solid rgba(255,255,255,0.2)', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                    <FileSpreadsheet size={12}/> Excel
                  </button>
                </div>
              </div>

              {/* Finance posting notice */}
              {selected.status === 'approved' && (
                <div style={{ padding:'10px 14px', background:'#fffbeb', border:'1px solid #fde68a', borderRadius:8, fontSize:12, color:'#92400e', display:'flex', gap:8 }}>
                  <AlertCircle size={14} style={{ flexShrink:0, marginTop:1 }}/>
                  <span>When you click <strong>Process Payment</strong>, a Journal Entry will be posted to Finance:
                  Dr Basic Salaries (6110) + OT Pay (6150) + Allowances (6120/6130/6140) → Cr Accrued Salaries (2131).</span>
                </div>
              )}

              {/* KPI cards */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:10 }}>
                {kpi('Employees',     entries.length,         '#eff6ff','#1d4ed8','#dbeafe')}
                {kpi('Gross Payroll', fmtAED(totals.gross),  '#f0fdf4','#15803d','#dcfce7')}
                {kpi('OT Amount',     fmtAED(totals.ot_amt), '#fff7ed','#c2410c','#fed7aa')}
                {kpi('Deductions',    fmtAED(totals.ded),    '#fef2f2','#dc2626','#fee2e2')}
                {kpi('Net Payable',   fmtAED(totals.net),    '#ecfdf5','#047857','#d1fae5')}
              </div>

              {/* Tab nav */}
              <div style={{ display:'flex', gap:0, background:'#f9fafb', border:'1px solid #e5e7eb', borderRadius:10, padding:3, width:'fit-content' }}>
                {[{ key:'employees', label:'Employees' }, { key:'config', label:'Config' }].map(t => (
                  <button key={t.key} onClick={() => setActiveTab(t.key)}
                          style={{ padding:'7px 20px', border:'none', borderRadius:8, cursor:'pointer', fontSize:12, fontWeight:600, transition:'all .15s',
                            background: activeTab===t.key ? '#fff':'transparent',
                            color:      activeTab===t.key ? '#1e3a5f':'#6b7280',
                            boxShadow:  activeTab===t.key ? '0 1px 3px rgba(0,0,0,0.1)':'' }}>
                    {t.label}
                  </button>
                ))}
              </div>

              {/* ── EMPLOYEES TAB ── */}
              {activeTab === 'employees' && (
                loadingEnt ? (
                  <div style={{ textAlign:'center', padding:48, color:'#9ca3af' }}>
                    <Loader2 size={24} style={{ animation:'spin 1s linear infinite', margin:'0 auto 8px', display:'block' }}/> Loading…
                  </div>
                ) : !entries.length ? (
                  <div style={{ textAlign:'center', padding:48, color:'#9ca3af', fontSize:13 }}>No payroll entries found.</div>
                ) : (
                  <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:12, overflow:'hidden', boxShadow:'0 1px 3px rgba(0,0,0,0.06)' }}>
                    <div style={{ overflowX:'auto' }}>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12, minWidth:1100 }}>
                        <thead>
                          <tr>
                            <th style={thS}>#</th>
                            <th style={thS}>Employee</th>
                            <th style={thS}>Dept</th>
                            <th style={thC}>Present</th>
                            <th style={thC}>Absent</th>
                            <th style={thC}>Leave</th>
                            <th style={thC}>Att%</th>
                            <th style={thR}>Basic</th>
                            <th style={thR}>Allowances</th>
                            <th style={thR}>OT Hrs</th>
                            <th style={thR}>OT Pay</th>
                            <th style={thR}>Additional</th>
                            <th style={thR}>Gross</th>
                            <th style={{ ...thR, color:'#dc2626' }}>Deductions</th>
                            <th style={{ ...thR, color:'#15803d' }}>Net Pay</th>
                            <th style={thC}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {entries.map((e,i) => (
                            <tr key={e.id} style={{ background: i%2===0?'#fff':'#f9fafb' }}
                                onMouseEnter={el => el.currentTarget.style.background='#f0f9ff'}
                                onMouseLeave={el => el.currentTarget.style.background=i%2===0?'#fff':'#f9fafb'}>
                              <td style={{ ...tdC, color:'#9ca3af' }}>{i+1}</td>
                              <td style={tdS}>
                                <div style={{ fontWeight:600, color:'#1d4ed8' }}>{e.employee_name||e.full_name}</div>
                                <div style={{ fontSize:10, color:'#9ca3af' }}>{e.employee_code}</div>
                              </td>
                              <td style={{ ...tdS, fontSize:11, color:'#6b7280' }}>{e.dept_name||'—'}</td>
                              <td style={{ ...tdC, fontWeight:700, color:'#15803d' }}>{fmtN(e.present_days)}</td>
                              <td style={{ ...tdC, color: parseFloat(e.absent_days)>0?'#dc2626':'#9ca3af' }}>
                                {parseFloat(e.absent_days)>0 ? fmtN(e.absent_days) : '—'}
                              </td>
                              <td style={{ ...tdC, color:'#7e22ce' }}>
                                {parseFloat(e.paid_leave_days)>0 ? fmtN(e.paid_leave_days) : '—'}
                              </td>
                              <td style={tdC}>
                                <span style={{ padding:'1px 6px', borderRadius:9999, fontSize:10, fontWeight:700,
                                  background: (e.attendance_pct||0)>=90?'#dcfce7': (e.attendance_pct||0)>=70?'#fef9c3':'#fee2e2',
                                  color:      (e.attendance_pct||0)>=90?'#15803d': (e.attendance_pct||0)>=70?'#a16207':'#dc2626' }}>
                                  {e.attendance_pct||0}%
                                </span>
                              </td>
                              <td style={tdR}>{fmt(e.basic_salary)}</td>
                              <td style={tdR}>{fmt(parseFloat(e.housing_allowance||0)+parseFloat(e.transport_allowance||0)+parseFloat(e.other_allowance||0))}</td>
                              <td style={{ ...tdR, color: parseFloat(e.ot_hours)>0?'#d97706':'#9ca3af' }}>
                                {parseFloat(e.ot_hours)>0 ? fmtN(e.ot_hours)+'h' : '—'}
                              </td>
                              <td style={{ ...tdR, color: parseFloat(e.overtime_amount)>0?'#d97706':'#9ca3af' }}>
                                {parseFloat(e.overtime_amount)>0 ? fmt(e.overtime_amount) : '—'}
                              </td>
                              <td style={{ ...tdR, color: parseFloat(e.additional_earnings)>0?'#059669':'#9ca3af' }}>
                                {parseFloat(e.additional_earnings)>0 ? fmt(e.additional_earnings) : '—'}
                              </td>
                              <td style={{ ...tdR, fontWeight:700 }}>{fmt(e.gross_salary)}</td>
                              <td style={{ ...tdR, color:'#dc2626' }}>
                                {parseFloat(e.total_deductions)>0 ? `(${fmt(e.total_deductions)})` : '—'}
                              </td>
                              <td style={{ ...tdR, fontWeight:800, color:'#15803d', fontSize:13 }}>{fmt(e.net_salary)}</td>
                              <td style={tdC}>
                                <button onClick={() => openEntryDetail(e)}
                                        style={{ padding:'4px 10px', background:'#1e3a5f', color:'#fff', border:'none', borderRadius:6, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                                  View
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr style={{ background:'#1e3a5f' }}>
                            <td colSpan={3} style={{ padding:'9px 10px', fontWeight:700, color:'#fff', fontSize:12 }}>
                              TOTAL — {entries.length} employees
                            </td>
                            <td style={{ ...tdC, fontWeight:700, color:'#86efac' }}>{fmtN(totals.present)}</td>
                            <td style={{ ...tdC, fontWeight:700, color:'#fca5a5' }}>{fmtN(totals.absent)}</td>
                            <td colSpan={2} style={{ textAlign:'center', color:'rgba(255,255,255,0.4)', fontSize:11 }}>—</td>
                            <td style={{ ...tdR, fontWeight:700, color:'#fff' }}>{fmt(totals.basic)}</td>
                            <td style={{ ...tdR, fontWeight:700, color:'rgba(255,255,255,0.8)' }}>{fmt(totals.housing+totals.transport+totals.other)}</td>
                            <td style={{ ...tdR, color:'#fde68a', fontFamily:'monospace', fontWeight:700 }}>{fmtN(totals.ot_hrs)}h</td>
                            <td style={{ ...tdR, color:'#fde68a', fontFamily:'monospace', fontWeight:700 }}>{fmt(totals.ot_amt)}</td>
                            <td style={{ ...tdR, color:'#86efac', fontFamily:'monospace', fontWeight:700 }}>{fmt(totals.addl)}</td>
                            <td style={{ ...tdR, fontWeight:800, color:'#fff' }}>{fmt(totals.gross)}</td>
                            <td style={{ ...tdR, color:'#fca5a5', fontWeight:700 }}>({fmt(totals.ded)})</td>
                            <td style={{ ...tdR, fontWeight:800, color:'#86efac', fontSize:13 }}>{fmt(totals.net)}</td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )
              )}

              {/* ── CONFIG TAB ── */}
              {activeTab === 'config' && (
                <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:12, overflow:'hidden' }}>
                  <div style={{ padding:'14px 20px', borderBottom:'1px solid #f3f4f6', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                    <div style={{ fontWeight:700, color:'#1e3a5f', fontSize:14 }}>Payroll Configuration</div>
                    {Object.keys(cfgEdits).length > 0 && (
                      <button onClick={handleSaveConfig} disabled={working}
                              style={{ padding:'7px 16px', background:'#16a34a', color:'#fff', border:'none', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                        {working ? 'Saving…' : 'Save Changes'}
                      </button>
                    )}
                  </div>
                  <div style={{ padding:20, display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
                    {[
                      { key:'proration_method', label:'Proration Method', type:'select', options:['30day','calendar','working_days'] },
                      { key:'proration_basis', label:'Days Basis (30-day method)', type:'number' },
                      { key:'working_days_month', label:'Working Days / Month', type:'number' },
                      { key:'working_hours_day', label:'Working Hours / Day', type:'number' },
                      { key:'ot_rate_normal', label:'Normal OT Rate (multiplier)', type:'number' },
                      { key:'ot_rate_weekend', label:'Weekend OT Rate', type:'number' },
                      { key:'ot_rate_holiday', label:'Holiday OT Rate', type:'number' },
                      { key:'ot_basis', label:'OT Basis', type:'select', options:['basic','gross'] },
                      { key:'company_name', label:'Company Name (Payslip)', type:'text' },
                      { key:'company_address', label:'Company Address', type:'text' },
                    ].map(f => (
                      <div key={f.key}>
                        <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>{f.label}</label>
                        {f.type === 'select' ? (
                          <select value={cfgEdits[f.key]??config[f.key]??''}
                                  onChange={ev => setCfgEdits(p=>({...p,[f.key]:ev.target.value}))}
                                  style={{ width:'100%', padding:'8px 10px', border:'1px solid #d1d5db', borderRadius:6, fontSize:13, background:'#fff' }}>
                            {f.options.map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : (
                          <input type={f.type} value={cfgEdits[f.key]??config[f.key]??''}
                                 onChange={ev => setCfgEdits(p=>({...p,[f.key]:ev.target.value}))}
                                 style={{ width:'100%', padding:'8px 10px', border:'1px solid #d1d5db', borderRadius:6, fontSize:13, boxSizing:'border-box' }}/>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* Attendance code payment flags */}
                  <div style={{ padding:'0 20px 20px' }}>
                    <div style={{ fontSize:12, fontWeight:700, color:'#374151', marginBottom:10, borderTop:'1px solid #f3f4f6', paddingTop:14 }}>
                      Attendance Code — Paid / Unpaid Setting
                    </div>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:10 }}>
                      {codes.map(c => {
                        const key = `code_is_paid_${c.code}`;
                        const isPaid = cfgEdits[key] !== undefined ? parseInt(cfgEdits[key]) : (c.is_paid !== undefined ? c.is_paid : 1);
                        return (
                          <div key={c.code} onClick={() => setCfgEdits(p=>({...p,[key]: isPaid?0:1}))}
                               style={{ cursor:'pointer', padding:'6px 12px', borderRadius:8, border:`2px solid ${isPaid?'#16a34a':'#dc2626'}`,
                                 background: isPaid?'#f0fdf4':'#fef2f2', userSelect:'none' }}>
                            <span style={{ fontWeight:800, fontSize:12, color: isPaid?'#15803d':'#dc2626' }}>{c.code}</span>
                            <span style={{ fontSize:10, color:'#6b7280', marginLeft:4 }}>{isPaid?'Paid':'Unpaid'}</span>
                          </div>
                        );
                      })}
                    </div>
                    {Object.keys(cfgEdits).length > 0 && (
                      <div style={{ marginTop:12 }}>
                        <button onClick={handleSaveConfig} disabled={working}
                                style={{ padding:'8px 20px', background:'#16a34a', color:'#fff', border:'none', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                          {working ? 'Saving…' : 'Save All Changes'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── CREATE PERIOD MODAL ── */}
      {modal === 'create' && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(0,0,0,0.45)', display:'flex', alignItems:'center', justifyContent:'center', padding:24 }}
             onClick={e => e.target===e.currentTarget && setModal(null)}>
          <div style={{ background:'#fff', borderRadius:14, width:'100%', maxWidth:480, boxShadow:'0 20px 50px rgba(0,0,0,0.25)', overflow:'hidden' }}>
            <div style={{ background:'#1e3a5f', padding:'16px 20px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div style={{ fontSize:15, fontWeight:700, color:'#fff' }}>New Payroll Period</div>
              <button onClick={() => setModal(null)} style={{ background:'transparent', border:'none', color:'#fff', cursor:'pointer' }}><X size={16}/></button>
            </div>
            <form onSubmit={handleCreate} style={{ padding:24, display:'flex', flexDirection:'column', gap:16 }}>
              <div>
                <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Period Name</label>
                <input {...inp('period_name')} required/>
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                <div>
                  <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Start Date</label>
                  <input {...inp('start_date','date')} required/>
                </div>
                <div>
                  <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>End Date</label>
                  <input {...inp('end_date','date')} required/>
                </div>
              </div>
              <div>
                <label style={{ fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:4 }}>Payment Date</label>
                <input {...inp('payment_date','date')}/>
              </div>
              <div style={{ background:'#fffbeb', border:'1px solid #fde68a', borderRadius:8, padding:'10px 14px', fontSize:12, color:'#92400e' }}>
                <AlertCircle size={13} style={{ display:'inline', marginRight:5 }}/>
                Payroll will be automatically calculated from attendance records and approved overtime for all active employees in the selected period.
              </div>
              <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
                <button type="button" onClick={() => setModal(null)}
                        style={{ padding:'8px 16px', background:'#f3f4f6', border:'1px solid #e5e7eb', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                  Cancel
                </button>
                <button type="submit" disabled={saving}
                        style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 20px', background:'#16a34a', color:'#fff', border:'none', borderRadius:7, fontSize:12, fontWeight:700, cursor:'pointer' }}>
                  {saving ? <><Loader2 size={13}/> Calculating…</> : <><Plus size={13}/> Generate Payroll</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── EMPLOYEE DETAIL MODAL ── */}
      {modal === 'entry' && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(15,23,42,0.6)', display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}
             onClick={e => e.target===e.currentTarget && setModal(null)}>
          <div style={{ background:'#fff', borderRadius:16, width:'100%', maxWidth:900, maxHeight:'92vh', overflow:'hidden', display:'flex', flexDirection:'column', boxShadow:'0 25px 60px rgba(0,0,0,0.3)' }}>
            {/* Modal header */}
            <div style={{ background:'#0f172a', padding:'16px 24px', display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0 }}>
              <div>
                <div style={{ fontSize:15, fontWeight:700, color:'#fff' }}>
                  {entryDetail?.entry?.employee_name || 'Employee Payslip'}
                </div>
                <div style={{ fontSize:11, color:'rgba(255,255,255,0.5)', marginTop:2 }}>
                  {entryDetail?.entry?.employee_code} &nbsp;·&nbsp; {entryDetail?.entry?.designation||'—'} &nbsp;·&nbsp; {entryDetail?.entry?.dept_name||'—'}
                  &nbsp;·&nbsp; {entryDetail?.period?.period_name}
                </div>
              </div>
              <div style={{ display:'flex', gap:8 }}>
                <button onClick={handleDownloadPayslip} disabled={generating || !entryDetail}
                        style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 14px', background:'#1e40af', color:'#fff', border:'none', borderRadius:8, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                  <Download size={13}/> {generating ? 'Generating…' : 'Download Payslip'}
                </button>
                <button onClick={() => setModal(null)}
                        style={{ background:'rgba(255,255,255,0.1)', border:'none', borderRadius:8, color:'#fff', cursor:'pointer', padding:'7px 10px' }}>
                  <X size={16}/>
                </button>
              </div>
            </div>

            {loadingDetail ? (
              <div style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:12 }}>
                <Loader2 size={32} style={{ animation:'spin 1s linear infinite', color:'#3b82f6' }}/>
                <span style={{ color:'#6b7280', fontSize:13 }}>Loading payslip details…</span>
              </div>
            ) : entryDetail ? (
              <div style={{ flex:1, overflowY:'auto', padding:24 }}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:20 }}>
                  {/* Left: Earnings + Attendance */}
                  <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                    {/* Earnings */}
                    <div style={{ background:'#f9fafb', borderRadius:10, border:'1px solid #e5e7eb', overflow:'hidden' }}>
                      <div style={{ background:'#1e3a5f', padding:'9px 14px', fontSize:12, fontWeight:700, color:'#fff' }}>Earnings</div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <tbody>
                          {[
                            ['Basic Salary', entryDetail.entry.basic_salary],
                            ['Housing Allowance', entryDetail.entry.housing_allowance],
                            ['Transport Allowance', entryDetail.entry.transport_allowance],
                            ...(parseFloat(entryDetail.entry.other_allowance)>0 ? [['Other Allowance', entryDetail.entry.other_allowance]] : []),
                            ...(parseFloat(entryDetail.entry.overtime_amount)>0 ? [[`Overtime (${fmtN(entryDetail.entry.ot_hours)} hrs)`, entryDetail.entry.overtime_amount]] : []),
                            ...(entryDetail.earnings||[]).map(e => [e.description+' *', e.amount]),
                          ].map(([label, val], idx) => (
                            <tr key={idx} style={{ background: idx%2===0?'#fff':'#f9fafb' }}>
                              <td style={{ padding:'7px 12px', color:'#374151' }}>{label}</td>
                              <td style={{ padding:'7px 12px', textAlign:'right', fontFamily:'monospace', fontWeight:600 }}>{fmt(val)}</td>
                            </tr>
                          ))}
                          <tr style={{ background:'#f0fdf4', borderTop:'2px solid #dcfce7' }}>
                            <td style={{ padding:'9px 12px', fontWeight:700, color:'#15803d' }}>Total Earnings</td>
                            <td style={{ padding:'9px 12px', textAlign:'right', fontFamily:'monospace', fontWeight:800, color:'#15803d', fontSize:13 }}>
                              {fmt(entryDetail.entry.gross_salary)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Attendance */}
                    <div style={{ background:'#f9fafb', borderRadius:10, border:'1px solid #e5e7eb', overflow:'hidden' }}>
                      <div style={{ background:'#065f46', padding:'9px 14px', fontSize:12, fontWeight:700, color:'#fff' }}>Attendance Summary</div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <tbody>
                          {[
                            ['Present Days', fmtN(entryDetail.entry.present_days)],
                            ['Absent Days (Unpaid)', fmtN(entryDetail.entry.absent_days)],
                            ['Paid Leave Days', fmtN(entryDetail.entry.paid_leave_days)],
                            ['Unpaid Leave Days', fmtN(entryDetail.entry.unpaid_days||0)],
                            ['OT Hours', fmtN(entryDetail.entry.ot_hours)],
                            ['Attendance %', (entryDetail.entry.attendance_pct||0)+'%'],
                            ['Proration Method', entryDetail.entry.proration_method||'30day'],
                          ].map(([label, val], idx) => (
                            <tr key={idx} style={{ background: idx%2===0?'#fff':'#f9fafb' }}>
                              <td style={{ padding:'7px 12px', color:'#374151' }}>{label}</td>
                              <td style={{ padding:'7px 12px', textAlign:'right', fontWeight:600, color:'#1f2937' }}>{val}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Right: Deductions + Net + Additional inputs */}
                  <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                    {/* Deductions */}
                    <div style={{ background:'#f9fafb', borderRadius:10, border:'1px solid #e5e7eb', overflow:'hidden' }}>
                      <div style={{ background:'#7f1d1d', padding:'9px 14px', fontSize:12, fontWeight:700, color:'#fff' }}>Deductions</div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <tbody>
                          {[
                            ...(parseFloat(entryDetail.entry.absent_deduction)>0 ? [['Absent Day Deduction', entryDetail.entry.absent_deduction, false]] : []),
                            ...(parseFloat(entryDetail.entry.advance_deduction)>0 ? [['Advance Recovery', entryDetail.entry.advance_deduction, false]] : []),
                            ...(parseFloat(entryDetail.entry.late_deduction)>0 ? [['Late Deduction', entryDetail.entry.late_deduction, false]] : []),
                            ...(parseFloat(entryDetail.entry.other_deduction)>0 ? [['Other Deduction', entryDetail.entry.other_deduction, false]] : []),
                            ...(entryDetail.deductions||[]).map(d => [d.description+' *', d.amount, d.id]),
                          ].map(([label, val, dedId], idx) => (
                            <tr key={idx} style={{ background: idx%2===0?'#fff':'#f9fafb' }}>
                              <td style={{ padding:'7px 12px', color:'#374151' }}>{label}</td>
                              <td style={{ padding:'7px 12px', textAlign:'right', fontFamily:'monospace', fontWeight:600, color:'#dc2626' }}>
                                ({fmt(val)})
                              </td>
                              {canEdit && dedId ? (
                                <td style={{ padding:'7px 8px', width:30 }}>
                                  <button onClick={() => handleDeleteDeduction(dedId)}
                                          style={{ background:'none', border:'none', cursor:'pointer', color:'#dc2626', padding:2 }}>
                                    <Trash2 size={12}/>
                                  </button>
                                </td>
                              ) : <td/>}
                            </tr>
                          ))}
                          {parseFloat(entryDetail.entry.total_deductions)===0 && (
                            <tr><td colSpan={3} style={{ padding:'10px 12px', color:'#9ca3af', textAlign:'center', fontSize:11 }}>No deductions</td></tr>
                          )}
                          {parseFloat(entryDetail.entry.total_deductions)>0 && (
                            <tr style={{ background:'#fef2f2', borderTop:'2px solid #fee2e2' }}>
                              <td style={{ padding:'9px 12px', fontWeight:700, color:'#dc2626' }}>Total Deductions</td>
                              <td style={{ padding:'9px 12px', textAlign:'right', fontFamily:'monospace', fontWeight:800, color:'#dc2626', fontSize:13 }}>
                                ({fmt(entryDetail.entry.total_deductions)})
                              </td>
                              <td/>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Net salary */}
                    <div style={{ background:'#1e3a5f', borderRadius:10, padding:16, textAlign:'center' }}>
                      <div style={{ fontSize:11, color:'rgba(255,255,255,0.6)', marginBottom:4 }}>NET SALARY PAYABLE</div>
                      <div style={{ fontSize:28, fontWeight:900, color:'#86efac', letterSpacing:'-0.5px' }}>
                        {fmtAED(entryDetail.entry.net_salary)}
                      </div>
                      <div style={{ fontSize:10, color:'rgba(255,255,255,0.5)', marginTop:4, fontStyle:'italic' }}>
                        {amountToWords(parseFloat(entryDetail.entry.net_salary||0))}
                      </div>
                    </div>

                    {/* Add additional earning (only if editable) */}
                    {canEdit && (
                      <div style={{ background:'#f0fdf4', borderRadius:10, border:'1px solid #dcfce7', padding:14 }}>
                        <div style={{ fontSize:12, fontWeight:700, color:'#15803d', marginBottom:10 }}>
                          + Add Additional Earning
                          {(entryDetail.earnings||[]).length > 0 && (
                            <span style={{ marginLeft:8, fontSize:10, fontWeight:400, color:'#6b7280' }}>
                              Current: {(entryDetail.earnings||[]).map(e=>`${e.description} (${fmtAED(e.amount)})`).join(', ')}
                              {canEdit && (entryDetail.earnings||[]).map(e => (
                                <button key={e.id} onClick={() => handleDeleteEarning(e.id)}
                                        style={{ marginLeft:6, background:'none', border:'none', cursor:'pointer', color:'#dc2626', fontSize:10 }}>
                                  ×{e.description}
                                </button>
                              ))}
                            </span>
                          )}
                        </div>
                        <form onSubmit={handleAddEarning} style={{ display:'flex', flexDirection:'column', gap:8 }}>
                          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                            <input placeholder="Description" required value={earnForm.description}
                                   onChange={ev=>setEarnForm(p=>({...p,description:ev.target.value}))}
                                   style={{ padding:'6px 8px', border:'1px solid #d1d5db', borderRadius:5, fontSize:12 }}/>
                            <input placeholder="Amount (AED)" type="number" step="0.01" required value={earnForm.amount}
                                   onChange={ev=>setEarnForm(p=>({...p,amount:ev.target.value}))}
                                   style={{ padding:'6px 8px', border:'1px solid #d1d5db', borderRadius:5, fontSize:12 }}/>
                          </div>
                          <select value={earnForm.earning_type} onChange={ev=>setEarnForm(p=>({...p,earning_type:ev.target.value}))}
                                  style={{ padding:'6px 8px', border:'1px solid #d1d5db', borderRadius:5, fontSize:12, background:'#fff' }}>
                            {['performance','production','attendance','special','travel','reimbursement','other'].map(t=>(
                              <option key={t} value={t}>{t.replace(/_/g,' ')}</option>
                            ))}
                          </select>
                          <button type="submit" disabled={saving}
                                  style={{ padding:'6px 12px', background:'#15803d', color:'#fff', border:'none', borderRadius:5, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                            {saving ? 'Adding…' : '+ Add Earning'}
                          </button>
                        </form>
                      </div>
                    )}

                    {/* Add additional deduction (only if editable) */}
                    {canEdit && (
                      <div style={{ background:'#fef2f2', borderRadius:10, border:'1px solid #fee2e2', padding:14 }}>
                        <div style={{ fontSize:12, fontWeight:700, color:'#dc2626', marginBottom:10 }}>− Add Additional Deduction</div>
                        <form onSubmit={handleAddDeduction} style={{ display:'flex', flexDirection:'column', gap:8 }}>
                          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                            <input placeholder="Description" required value={dedForm.description}
                                   onChange={ev=>setDedForm(p=>({...p,description:ev.target.value}))}
                                   style={{ padding:'6px 8px', border:'1px solid #d1d5db', borderRadius:5, fontSize:12 }}/>
                            <input placeholder="Amount (AED)" type="number" step="0.01" required value={dedForm.amount}
                                   onChange={ev=>setDedForm(p=>({...p,amount:ev.target.value}))}
                                   style={{ padding:'6px 8px', border:'1px solid #d1d5db', borderRadius:5, fontSize:12 }}/>
                          </div>
                          <select value={dedForm.deduction_type} onChange={ev=>setDedForm(p=>({...p,deduction_type:ev.target.value}))}
                                  style={{ padding:'6px 8px', border:'1px solid #d1d5db', borderRadius:5, fontSize:12, background:'#fff' }}>
                            {['advance','loan','unpaid_leave','insurance','other'].map(t=>(
                              <option key={t} value={t}>{t.replace(/_/g,' ')}</option>
                            ))}
                          </select>
                          <button type="submit" disabled={saving}
                                  style={{ padding:'6px 12px', background:'#dc2626', color:'#fff', border:'none', borderRadius:5, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                            {saving ? 'Adding…' : '− Add Deduction'}
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
