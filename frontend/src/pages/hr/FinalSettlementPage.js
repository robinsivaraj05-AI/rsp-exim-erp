import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getEmployeesAPI,
  getEmployeeForSettlementAPI,
  getFinalSettlementsAPI,
  createFinalSettlementAPI,
  getFinalSettlementByIdAPI,
  updateFinalSettlementAPI,
  deleteFinalSettlementAPI,
  approveSettlementAPI,
  paySettlementAPI,
  addSettlementItemAPI,
  deleteSettlementItemAPI,
} from '../../api/hr';
import { Plus, X, Loader2, Trash2, Download, CheckCircle, CreditCard, AlertCircle, User } from 'lucide-react';
import toast from 'react-hot-toast';

// ── helpers ───────────────────────────────────────────────────────────────────
const fmtAED = (n) => `AED ${parseFloat(n||0).toLocaleString('en-AE',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const fmt    = (n) => parseFloat(n||0).toLocaleString('en-AE',{minimumFractionDigits:2,maximumFractionDigits:2});

const STATUS_COLOR = { draft:'#6b7280', approved:'#2563eb', paid:'#15803d' };
const STATUS_BG    = { draft:'#f3f4f6', approved:'#dbeafe', paid:'#dcfce7' };

const EXIT_LABELS = {
  resignation:'Resignation', termination:'Termination', end_of_contract:'End of Contract',
  retirement:'Retirement', mutual_agreement:'Mutual Agreement', other:'Other',
};

const amountToWords = (amount) => {
  if (!amount || amount <= 0) return 'Zero Dirhams Only';
  const ones = ['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine',
    'Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const tens = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  const conv = (n) => {
    if (n===0) return '';
    if (n<20) return ones[n];
    if (n<100) return tens[Math.floor(n/10)]+(n%10?' '+ones[n%10]:'');
    return ones[Math.floor(n/100)]+' Hundred'+(n%100?' '+conv(n%100):'');
  };
  const int = Math.floor(amount);
  const dec = Math.round((amount-int)*100);
  let r='';
  if (int>=1000000) r+=conv(Math.floor(int/1000000))+' Million ';
  if (int%1000000>=1000) r+=conv(Math.floor((int%1000000)/1000))+' Thousand ';
  r+=conv(int%1000);
  r=r.trim()+' Dirhams';
  if (dec>0) r+=' and '+conv(dec)+' Fils';
  return r+' Only';
};

const generateSettlementPDF = async (fs, items) => {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation:'portrait', unit:'mm', format:'a4' });
  const W=210, m=14;

  // Header
  doc.setFillColor(14,54,95);
  doc.rect(0,0,W,34,'F');
  doc.setFontSize(16); doc.setFont('helvetica','bold'); doc.setTextColor(255,255,255);
  doc.text('FINAL SETTLEMENT LETTER', m, 14);
  doc.setFontSize(9); doc.setFont('helvetica','normal');
  doc.text(`Settlement No: ${fs.settlement_number}`, m, 21);
  doc.text(`Date: ${new Date().toLocaleDateString('en-AE')}`, m, 27);
  doc.text(`Status: ${(fs.status||'').toUpperCase()}`, W-m, 14, {align:'right'});

  // Employee info
  let y = 42;
  doc.setFillColor(240,246,255);
  doc.rect(m,y-4,W-2*m,38,'F');
  doc.setTextColor(30,30,30); doc.setFontSize(10); doc.setFont('helvetica','bold');
  doc.text('Employee Details', m+2, y+1);
  doc.setFont('helvetica','normal'); doc.setFontSize(9);
  const c2=W/2+5;
  y+=6;
  const info=[
    ['Name',fs.employee_name,'Employee Code',fs.employee_code],
    ['Designation',fs.designation||'—','Department',fs.dept_name||'—'],
    ['Joining Date',fs.joining_date?.slice(0,10)||'—','Last Working Day',fs.last_working_day?.slice(0,10)||'—'],
    ['Exit Reason',EXIT_LABELS[fs.exit_reason]||fs.exit_reason,'Passport No',fs.passport_no||'—'],
  ];
  for (const [l1,v1,l2,v2] of info) {
    doc.setFont('helvetica','bold'); doc.text(l1+':', m+2, y);
    doc.setFont('helvetica','normal'); doc.text(String(v1), m+36, y);
    doc.setFont('helvetica','bold'); doc.text(l2+':', c2, y);
    doc.setFont('helvetica','normal'); doc.text(String(v2), c2+32, y);
    y+=5.5;
  }

  y=88;
  // Service info box
  doc.setFillColor(255,251,235); doc.rect(m,y-3,W-2*m,16,'F');
  doc.setFont('helvetica','bold'); doc.setFontSize(9); doc.setTextColor(120,70,0);
  doc.text(`Total Service: ${fs.service_years} years, ${fs.service_months} months, ${fs.service_days_rem} days  (${fs.total_service_days} calendar days)`, m+3, y+4);
  doc.text(`Monthly Gross: ${fmtAED(fs.monthly_gross)}  |  Basic: ${fmtAED(fs.basic_salary)}  |  Daily Rate (Basic/30): ${fmtAED(fs.daily_rate)}`, m+3, y+10);

  y=112;
  // Gratuity calculation table
  autoTable(doc, {
    head:[['Gratuity Calculation (UAE Labour Law)','']],
    body:[
      ['Exit Reason', EXIT_LABELS[fs.exit_reason]||fs.exit_reason],
      ['Basic Salary', fmtAED(fs.basic_salary)],
      ['Daily Rate (Basic ÷ 30)', fmtAED(fs.daily_rate)],
      ['Eligible Gratuity Days', parseFloat(fs.gratuity_eligible_days).toFixed(2)+' days'],
      ['Gratuity Rate', `${fs.gratuity_rate_pct}% (${fs.exit_reason==='resignation'?'Resignation proration applied':'Full entitlement'})`],
      ['Gratuity Amount', fmtAED(fs.gratuity_amount)],
    ],
    startY:y, margin:{left:m,right:m},
    styles:{fontSize:9,cellPadding:3},
    headStyles:{fillColor:[14,54,95],textColor:255,fontStyle:'bold'},
    columnStyles:{0:{cellWidth:'auto'},1:{cellWidth:60,halign:'right',fontStyle:'bold'}},
  });

  y=doc.lastAutoTable.finalY+6;
  // Earnings table
  const extraEarnings = (items||[]).filter(i=>i.item_type==='earning');
  const earningRows=[
    ['Gratuity (UAE Law)', fmtAED(fs.gratuity_amount)],
    ...(parseFloat(fs.leave_encashment)>0?[[`Leave Encashment (${fs.pending_leave_days} days)`, fmtAED(fs.leave_encashment)]]:[]),
    ...(parseFloat(fs.notice_period_pay)>0?[[`Notice Period Pay (${fs.notice_period_days} days)`, fmtAED(fs.notice_period_pay)]]:[]),
    ...(parseFloat(fs.unpaid_salary_amount)>0?[[`Unpaid Salary (${fs.unpaid_salary_days} days)`, fmtAED(fs.unpaid_salary_amount)]]:[]),
    ...(parseFloat(fs.other_earnings)>0?[['Additional Earnings', fmtAED(fs.other_earnings)]]:[]),
    ...extraEarnings.map(e=>[e.description, fmtAED(e.amount)]),
    ['TOTAL EARNINGS', fmtAED(fs.total_earnings)],
  ];

  autoTable(doc,{
    head:[['Earnings / Entitlements','Amount (AED)']],
    body:earningRows,
    startY:y, margin:{left:m,right:m},
    styles:{fontSize:9,cellPadding:3},
    headStyles:{fillColor:[22,101,52],textColor:255,fontStyle:'bold'},
    columnStyles:{0:{cellWidth:'auto'},1:{cellWidth:50,halign:'right',fontStyle:'bold'}},
    didParseCell:(d)=>{ if(d.section==='body'&&d.row.index===earningRows.length-1) d.cell.styles.fontStyle='bold'; },
  });

  y=doc.lastAutoTable.finalY+6;
  // Deductions table
  const extraDed = (items||[]).filter(i=>i.item_type==='deduction');
  const dedRows=[
    ...(parseFloat(fs.advance_deduction)>0?[['Advance Recovery', fmtAED(fs.advance_deduction)]]:[]),
    ...(parseFloat(fs.loan_deduction)>0?[['Loan Recovery', fmtAED(fs.loan_deduction)]]:[]),
    ...(parseFloat(fs.other_deduction)>0?[['Other Deduction', fmtAED(fs.other_deduction)]]:[]),
    ...extraDed.map(d=>[d.description, fmtAED(d.amount)]),
  ];
  if(dedRows.length){
    dedRows.push(['TOTAL DEDUCTIONS', fmtAED(fs.total_deductions)]);
    autoTable(doc,{
      head:[['Deductions','Amount (AED)']],
      body:dedRows,
      startY:y, margin:{left:m,right:m},
      styles:{fontSize:9,cellPadding:3},
      headStyles:{fillColor:[153,27,27],textColor:255,fontStyle:'bold'},
      columnStyles:{0:{cellWidth:'auto'},1:{cellWidth:50,halign:'right',fontStyle:'bold'}},
    });
    y=doc.lastAutoTable.finalY+6;
  }

  // Net settlement box
  if(y>240){doc.addPage();y=20;}
  doc.setFillColor(14,54,95); doc.rect(m,y,W-2*m,22,'F');
  doc.setFont('helvetica','bold'); doc.setFontSize(13); doc.setTextColor(255,255,255);
  doc.text('NET SETTLEMENT PAYABLE', m+4, y+9);
  doc.setFontSize(15);
  doc.text(fmtAED(fs.net_settlement), W-m-4, y+9, {align:'right'});
  doc.setFontSize(8); doc.setFont('helvetica','italic');
  doc.text(amountToWords(parseFloat(fs.net_settlement||0)), m+4, y+18);

  y+=30;
  doc.setTextColor(30,30,30); doc.setFont('helvetica','normal'); doc.setFontSize(9);
  doc.text('Company expenses / total salary paid to employee (from paid payroll records):', m, y);
  doc.setFont('helvetica','bold');
  doc.text(`${fmtAED(fs.total_salary_paid)} across ${fs.total_payroll_months} payroll month(s)`, m, y+6);

  y+=16;
  const sigCols=[m, m+50, W/2, W*0.72];
  const sigLabels=['HR Manager','Finance Manager','Authorized Signatory','Employee Acknowledgement'];
  for(let i=0;i<4;i++){
    doc.setFont('helvetica','normal'); doc.setFontSize(8);
    doc.line(sigCols[i],y+8,sigCols[i]+40,y+8);
    doc.text(sigLabels[i],sigCols[i],y+13);
  }
  doc.setFontSize(7); doc.setTextColor(120);
  doc.text(`Generated: ${new Date().toLocaleString('en-AE')} | This is a system-generated document.`, W/2, y+22, {align:'center'});
  doc.save(`FinalSettlement_${fs.employee_code}_${fs.settlement_number}.pdf`);
};

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function FinalSettlementPage() {
  const [list, setList]           = useState([]);
  const [loading, setLoading]     = useState(true);
  const [selected, setSelected]   = useState(null);
  const [detail, setDetail]       = useState(null);
  const [loadingDtl, setLoadingDtl] = useState(false);
  const [modal, setModal]         = useState(null); // 'create' | 'item'
  const [working, setWorking]     = useState(false);
  const [generating, setGen]      = useState(false);
  const [itemForm, setItemForm]   = useState({ item_type:'earning', description:'', amount:'' });

  // Create form state
  const [employees, setEmployees] = useState([]);
  const [empId, setEmpId]         = useState('');
  const [empData, setEmpData]     = useState(null);
  const [loadingEmp, setLoadingEmp] = useState(false);
  const [createForm, setCreateForm] = useState({
    last_working_day: new Date().toISOString().slice(0,10),
    exit_reason: 'resignation',
    exit_remarks: '',
    pending_leave_days: '0',
    notice_period_days: '0',
    unpaid_salary_days: '0',
    other_earnings: '0',
    other_earnings_remarks: '',
    advance_deduction: '0',
    loan_deduction: '0',
    other_deduction: '0',
    deduction_remarks: '',
  });

  const loadList = useCallback(async () => {
    setLoading(true);
    try { const { data } = await getFinalSettlementsAPI(); setList(data.data||[]); } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    loadList();
    getEmployeesAPI().then(r => setEmployees(r.data.data||[])).catch(()=>{});
  }, [loadList]);

  const selectRecord = async (r) => {
    setSelected(r); setDetail(null); setLoadingDtl(true);
    try { const { data } = await getFinalSettlementByIdAPI(r.id); setDetail(data.data); }
    catch { toast.error('Could not load settlement'); }
    setLoadingDtl(false);
  };

  const loadEmpData = async (id) => {
    if (!id) { setEmpData(null); return; }
    setLoadingEmp(true);
    try { const { data } = await getEmployeeForSettlementAPI(id); setEmpData(data.data); }
    catch { toast.error('Could not load employee data'); }
    setLoadingEmp(false);
  };

  const handleEmpChange = (id) => { setEmpId(id); loadEmpData(id); };

  const calcPreview = () => {
    if (!empData) return null;
    const emp = empData.emp;
    const basic    = parseFloat(emp.basic_salary||0);
    const housing  = parseFloat(emp.housing_allowance||0);
    const transport= parseFloat(emp.transport_allowance||0);
    const otherAlw = parseFloat(emp.other_allowance||0);
    const mGross   = basic+housing+transport+otherAlw;
    const dailyRate= basic/30;
    const joining  = new Date(emp.hire_date);
    const exit     = new Date(createForm.last_working_day||new Date());
    const totalDays= Math.max(0, Math.floor((exit-joining)/(1000*60*60*24)));
    const years    = Math.floor(totalDays/365);
    const months   = Math.floor((totalDays%365)/30);
    const daysRem  = Math.floor((totalDays%365)%30);

    // Gratuity
    let eligDays=0, ratePct=100;
    const yrs = totalDays/365;
    if (yrs>=1) {
      if (yrs<=5) eligDays=21*yrs; else eligDays=(21*5)+(30*(yrs-5));
      if (createForm.exit_reason==='resignation') {
        if (yrs<3) ratePct=33.33; else if (yrs<5) ratePct=66.67; else ratePct=100;
      }
    }
    const gratAmt = eligDays * dailyRate * (ratePct/100);

    const leaveDays = parseFloat(createForm.pending_leave_days||0);
    const noticeDays= parseInt(createForm.notice_period_days||0);
    const unpaidDays= parseFloat(createForm.unpaid_salary_days||0);
    const addEarn   = parseFloat(createForm.other_earnings||0);
    const advDed    = parseFloat(createForm.advance_deduction||0);
    const loanDed   = parseFloat(createForm.loan_deduction||0);
    const otherDed  = parseFloat(createForm.other_deduction||0);

    const leaveEnc  = leaveDays*(mGross/30);
    const noticePay = noticeDays*dailyRate;
    const unpaidAmt = unpaidDays*(mGross/30);
    const totalDed  = advDed+loanDed+otherDed;
    const totalEarn = gratAmt+leaveEnc+noticePay+unpaidAmt+addEarn;
    const net       = totalEarn-totalDed;

    return { basic,housing,transport,otherAlw,mGross,dailyRate,years,months,daysRem,totalDays,
             eligDays,ratePct,gratAmt,leaveDays,leaveEnc,noticeDays,noticePay,unpaidDays,
             unpaidAmt,addEarn,totalDed,totalEarn,net,
             totalPaid: empData.payrollSummary?.total_paid||0,
             monthsPaid: empData.payrollSummary?.months_paid||0 };
  };

  const preview = empId ? calcPreview() : null;

  const handleCreate = async (e) => {
    e.preventDefault(); if (!empId) { toast.error('Select an employee'); return; }
    setWorking(true);
    try {
      const { data } = await createFinalSettlementAPI({ ...createForm, employee_id: empId });
      toast.success('Final settlement created: '+data.data?.settlement_number);
      setModal(null); loadList();
    } catch (err) { toast.error(err?.response?.data?.message||'Failed to create settlement'); }
    setWorking(false);
  };

  const handleDelete = async () => {
    if (!detail?.fs) return;
    if (!window.confirm(`Delete settlement ${detail.fs.settlement_number}? This cannot be undone.`)) return;
    try { await deleteFinalSettlementAPI(detail.fs.id); toast.success('Deleted'); setSelected(null); setDetail(null); loadList(); }
    catch (err) { toast.error(err?.response?.data?.message||'Failed to delete'); }
  };

  const handleApprove = async () => {
    if (!detail?.fs) return;
    if (!window.confirm('Approve this final settlement?')) return;
    setWorking(true);
    try { await approveSettlementAPI(detail.fs.id); toast.success('Approved'); selectRecord(selected); loadList(); }
    catch (err) { toast.error(err?.response?.data?.message||'Failed'); }
    setWorking(false);
  };

  const handlePay = async () => {
    if (!detail?.fs) return;
    if (!window.confirm('Mark as paid and exit the employee from the system?')) return;
    setWorking(true);
    try { await paySettlementAPI(detail.fs.id); toast.success('Settlement paid. Employee marked as exited.'); selectRecord(selected); loadList(); }
    catch (err) { toast.error(err?.response?.data?.message||'Failed'); }
    setWorking(false);
  };

  const handleAddItem = async (e) => {
    e.preventDefault(); if (!detail?.fs) return;
    setWorking(true);
    try {
      await addSettlementItemAPI(detail.fs.id, itemForm);
      toast.success('Item added'); setModal(null);
      setItemForm({ item_type:'earning', description:'', amount:'' });
      selectRecord(selected);
    } catch (err) { toast.error(err?.response?.data?.message||'Failed'); }
    setWorking(false);
  };

  const handleDeleteItem = async (itemId) => {
    if (!window.confirm('Remove this item?')) return;
    try { await deleteSettlementItemAPI(detail.fs.id, itemId); toast.success('Removed'); selectRecord(selected); }
    catch { toast.error('Failed'); }
  };

  const handlePDF = async () => {
    if (!detail?.fs) return;
    setGen(true);
    try { await generateSettlementPDF(detail.fs, detail.items); }
    catch (err) { toast.error('PDF failed: '+err.message); }
    setGen(false);
  };

  const canEdit = detail?.fs && detail.fs.status === 'draft';

  // ── Styles ──────────────────────────────────────────────────────────────────
  const thS = { padding:'9px 10px', textAlign:'left',  fontWeight:700, color:'#374151', fontSize:11, borderBottom:'2px solid #e5e7eb', background:'#f9fafb', whiteSpace:'nowrap' };
  const thR = { ...thS, textAlign:'right' };
  const tdS = { padding:'8px 10px', fontSize:12, borderBottom:'1px solid #f3f4f6', verticalAlign:'middle' };
  const tdR = { ...tdS, textAlign:'right', fontFamily:'monospace' };

  const inpStyle = { width:'100%', padding:'8px 10px', border:'1px solid #d1d5db', borderRadius:6, fontSize:12, boxSizing:'border-box' };
  const labStyle = { fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:3 };

  const Row = ({label, value, highlight}) => (
    <tr style={{ background: highlight ? '#f0fdf4':'#fff' }}>
      <td style={{ ...tdS, color:'#374151' }}>{label}</td>
      <td style={{ ...tdR, fontWeight: highlight?800:600, color: highlight?'#15803d':'#1f2937' }}>{value}</td>
    </tr>
  );

  const DedRow = ({label, value}) => (
    <tr>
      <td style={{ ...tdS, color:'#374151' }}>{label}</td>
      <td style={{ ...tdR, fontWeight:600, color:'#dc2626' }}>({fmt(value)})</td>
    </tr>
  );

  return (
    <AppLayout title="Final Settlement">
      {/* Header */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20 }}>
        <div>
          <h1 style={{ fontSize:22, fontWeight:800, color:'#111827', margin:0 }}>Final Settlement</h1>
          <p style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>
            UAE Labour Law gratuity · Service calculation · Leave encashment · Company expense history
          </p>
        </div>
        <button onClick={() => { setEmpId(''); setEmpData(null); setModal('create'); }}
                style={{ display:'flex', alignItems:'center', gap:6, padding:'9px 18px', background:'#0e365f', color:'#fff', border:'none', borderRadius:8, fontSize:13, fontWeight:700, cursor:'pointer' }}>
          <Plus size={15}/> New Final Settlement
        </button>
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'290px 1fr', gap:16, alignItems:'start' }}>
        {/* Sidebar */}
        <div>
          <div style={{ fontSize:11, fontWeight:700, color:'#6b7280', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:8 }}>
            Settlement Records
          </div>
          {loading ? (
            <div style={{ textAlign:'center', padding:40, color:'#9ca3af' }}>
              <Loader2 size={20} style={{ animation:'spin 1s linear infinite', display:'block', margin:'0 auto 8px' }}/>
            </div>
          ) : !list.length ? (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:10, padding:36, textAlign:'center', color:'#9ca3af', fontSize:13 }}>
              <User size={28} style={{ display:'block', margin:'0 auto 8px' }}/> No settlements yet.
            </div>
          ) : list.map(r => (
            <div key={r.id} onClick={() => selectRecord(r)}
                 style={{ cursor:'pointer', padding:'12px 14px', borderRadius:10, marginBottom:8, border:`1px solid ${selected?.id===r.id?'#0e365f':'#e5e7eb'}`, background:selected?.id===r.id?'#eff6ff':'#fff', transition:'border-color .15s' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                <div style={{ fontSize:13, fontWeight:700, color:'#111827' }}>{r.employee_name}</div>
                <span style={{ padding:'2px 7px', borderRadius:9999, fontSize:10, fontWeight:600, background:STATUS_BG[r.status], color:STATUS_COLOR[r.status] }}>
                  {r.status}
                </span>
              </div>
              <div style={{ fontSize:11, color:'#6b7280', marginTop:2 }}>{r.employee_code} · {r.dept_name||'—'}</div>
              <div style={{ fontSize:11, color:'#374151', marginTop:3 }}>
                <span style={{ fontWeight:600 }}>{r.settlement_number}</span>
                &nbsp;·&nbsp; Last day: {r.last_working_day?.slice(0,10)}
              </div>
              <div style={{ fontSize:12, fontWeight:700, color:'#15803d', marginTop:2 }}>{fmtAED(r.net_settlement)}</div>
            </div>
          ))}
        </div>

        {/* Detail panel */}
        <div>
          {!selected ? (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:12, padding:'80px 0', textAlign:'center', color:'#9ca3af' }}>
              <User size={48} style={{ display:'block', margin:'0 auto 16px' }}/>
              <div style={{ fontSize:14 }}>Select a settlement record to view details.</div>
              <div style={{ fontSize:12, marginTop:6 }}>Or create a new final settlement using the button above.</div>
            </div>
          ) : loadingDtl ? (
            <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:12, padding:60, textAlign:'center', color:'#9ca3af' }}>
              <Loader2 size={28} style={{ animation:'spin 1s linear infinite', display:'block', margin:'0 auto 12px', color:'#3b82f6' }}/>
              Loading settlement details…
            </div>
          ) : detail ? (() => {
            const fs    = detail.fs;
            const items = detail.items || [];
            const extraEarnings  = items.filter(i=>i.item_type==='earning');
            const extraDeductions= items.filter(i=>i.item_type==='deduction');

            return (
              <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                {/* Header bar */}
                <div style={{ background:'#0e365f', borderRadius:12, padding:'14px 20px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                  <div>
                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                      <span style={{ fontSize:16, fontWeight:700, color:'#fff' }}>{fs.employee_name}</span>
                      <span style={{ fontSize:11, color:'rgba(255,255,255,0.5)' }}>{fs.settlement_number}</span>
                      <span style={{ padding:'2px 8px', background:'rgba(255,255,255,0.15)', color:'#fff', borderRadius:9999, fontSize:11, fontWeight:600 }}>{fs.status}</span>
                    </div>
                    <div style={{ fontSize:11, color:'rgba(255,255,255,0.55)', marginTop:3 }}>
                      {fs.employee_code} · {fs.designation||'—'} · {fs.dept_name||'—'} · Exit: {EXIT_LABELS[fs.exit_reason]} · Last day: {fs.last_working_day?.slice(0,10)}
                    </div>
                  </div>
                  <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                    <button onClick={handlePDF} disabled={generating}
                            style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', background:'rgba(255,255,255,0.12)', color:'#fff', border:'1px solid rgba(255,255,255,0.2)', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                      <Download size={12}/> {generating?'Generating…':'Download PDF'}
                    </button>
                    {canEdit && (
                      <>
                        <button onClick={() => setModal('item')}
                                style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', background:'rgba(255,255,255,0.1)', color:'#fff', border:'1px solid rgba(255,255,255,0.2)', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                          <Plus size={12}/> Add Item
                        </button>
                        <button onClick={handleApprove} disabled={working}
                                style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', background:'rgba(255,255,255,0.15)', color:'#fff', border:'1px solid rgba(255,255,255,0.3)', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                          <CheckCircle size={12}/> Approve
                        </button>
                        <button onClick={handleDelete}
                                style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 10px', background:'rgba(220,38,38,0.2)', color:'#fca5a5', border:'1px solid rgba(220,38,38,0.3)', borderRadius:7, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                          <Trash2 size={12}/>
                        </button>
                      </>
                    )}
                    {fs.status==='approved' && (
                      <button onClick={handlePay} disabled={working}
                              style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 14px', background:'#16a34a', color:'#fff', border:'none', borderRadius:7, fontSize:11, fontWeight:700, cursor:'pointer' }}>
                        <CreditCard size={12}/> {working?'Processing…':'Mark as Paid & Exit Employee'}
                      </button>
                    )}
                    {fs.status==='paid' && (
                      <div style={{ display:'flex', alignItems:'center', gap:6, color:'#86efac', fontSize:12, fontWeight:600 }}>
                        <CheckCircle size={15}/> Paid & Employee Exited
                      </div>
                    )}
                  </div>
                </div>

                {/* Company expense notice */}
                <div style={{ padding:'10px 16px', background:'#fffbeb', border:'1px solid #fde68a', borderRadius:8, fontSize:12, color:'#92400e', display:'flex', gap:8 }}>
                  <AlertCircle size={14} style={{ flexShrink:0, marginTop:1 }}/>
                  <span>
                    <strong>Company Expense for {fs.employee_name}:</strong> Total salary paid from payroll records =&nbsp;
                    <strong>{fmtAED(fs.total_salary_paid)}</strong> across&nbsp;
                    <strong>{fs.total_payroll_months} month(s)</strong>.
                    &nbsp;Service: <strong>{fs.service_years}y {fs.service_months}m {fs.service_days_rem}d</strong>
                    &nbsp;({fs.total_service_days} days) · Joining: {fs.joining_date?.slice(0,10)}.
                  </span>
                </div>

                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                  {/* Gratuity + Earnings */}
                  <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                    {/* Gratuity calculation */}
                    <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:10, overflow:'hidden' }}>
                      <div style={{ background:'#1e3a5f', padding:'9px 14px', fontSize:12, fontWeight:700, color:'#fff' }}>
                        Gratuity Calculation — UAE Labour Law
                      </div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <tbody>
                          <Row label="Basic Salary" value={fmtAED(fs.basic_salary)}/>
                          <Row label="Daily Rate (Basic ÷ 30)" value={fmtAED(fs.daily_rate)}/>
                          <Row label="Eligible Gratuity Days" value={parseFloat(fs.gratuity_eligible_days).toFixed(2)+' days'}/>
                          <Row label="Gratuity Rate Applied" value={`${fs.gratuity_rate_pct}%`}/>
                          <tr style={{ background:'#f0fdf4', borderTop:'2px solid #dcfce7' }}>
                            <td style={{ ...tdS, fontWeight:700, color:'#15803d' }}>Gratuity Amount</td>
                            <td style={{ ...tdR, fontWeight:800, color:'#15803d', fontSize:13 }}>{fmt(fs.gratuity_amount)}</td>
                          </tr>
                        </tbody>
                      </table>
                      <div style={{ padding:'8px 12px', background:'#f0f9ff', fontSize:10, color:'#1d4ed8' }}>
                        {fs.exit_reason==='resignation'
                          ? `Resignation: ${parseFloat(fs.gratuity_rate_pct)===33.33?'1-3 yrs → 1/3':parseFloat(fs.gratuity_rate_pct)===66.67?'3-5 yrs → 2/3':'5+ yrs → Full'} gratuity applied`
                          : 'Termination/End of Contract/Retirement: Full gratuity (100%)'}
                      </div>
                    </div>

                    {/* Earnings table */}
                    <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:10, overflow:'hidden' }}>
                      <div style={{ background:'#15803d', padding:'9px 14px', fontSize:12, fontWeight:700, color:'#fff' }}>Earnings / Entitlements</div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <tbody>
                          <Row label="Gratuity" value={fmt(fs.gratuity_amount)}/>
                          {parseFloat(fs.leave_encashment)>0 && <Row label={`Leave Encashment (${fs.pending_leave_days} days)`} value={fmt(fs.leave_encashment)}/>}
                          {parseFloat(fs.notice_period_pay)>0 && <Row label={`Notice Period Pay (${fs.notice_period_days} days)`} value={fmt(fs.notice_period_pay)}/>}
                          {parseFloat(fs.unpaid_salary_amount)>0 && <Row label={`Unpaid Salary (${fs.unpaid_salary_days} days)`} value={fmt(fs.unpaid_salary_amount)}/>}
                          {parseFloat(fs.other_earnings)>0 && <Row label="Additional Earnings" value={fmt(fs.other_earnings)}/>}
                          {extraEarnings.map(it=>(
                            <tr key={it.id} style={{ background:'#f9fafb' }}>
                              <td style={{ ...tdS, color:'#374151' }}>{it.description} *</td>
                              <td style={{ ...tdR, fontWeight:600 }}>
                                {fmt(it.amount)}
                                {canEdit && <button onClick={()=>handleDeleteItem(it.id)} style={{ marginLeft:8, background:'none', border:'none', cursor:'pointer', color:'#dc2626' }}><Trash2 size={11}/></button>}
                              </td>
                            </tr>
                          ))}
                          <tr style={{ background:'#f0fdf4', borderTop:'2px solid #dcfce7' }}>
                            <td style={{ ...tdS, fontWeight:700, color:'#15803d' }}>TOTAL EARNINGS</td>
                            <td style={{ ...tdR, fontWeight:800, color:'#15803d', fontSize:13 }}>{fmt(fs.total_earnings)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Deductions + Net + Salary breakdown */}
                  <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                    {/* Deductions */}
                    <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:10, overflow:'hidden' }}>
                      <div style={{ background:'#7f1d1d', padding:'9px 14px', fontSize:12, fontWeight:700, color:'#fff' }}>Deductions</div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <tbody>
                          {parseFloat(fs.advance_deduction)>0 && <DedRow label="Advance Recovery" value={fs.advance_deduction}/>}
                          {parseFloat(fs.loan_deduction)>0    && <DedRow label="Loan Recovery" value={fs.loan_deduction}/>}
                          {parseFloat(fs.other_deduction)>0   && <DedRow label="Other Deduction" value={fs.other_deduction}/>}
                          {extraDeductions.map(it=>(
                            <tr key={it.id}>
                              <td style={{ ...tdS, color:'#374151' }}>{it.description} *</td>
                              <td style={{ ...tdR, fontWeight:600, color:'#dc2626' }}>
                                ({fmt(it.amount)})
                                {canEdit && <button onClick={()=>handleDeleteItem(it.id)} style={{ marginLeft:8, background:'none', border:'none', cursor:'pointer', color:'#dc2626' }}><Trash2 size={11}/></button>}
                              </td>
                            </tr>
                          ))}
                          {parseFloat(fs.total_deductions)===0 && (
                            <tr><td colSpan={2} style={{ ...tdS, color:'#9ca3af', textAlign:'center' }}>No deductions</td></tr>
                          )}
                          {parseFloat(fs.total_deductions)>0 && (
                            <tr style={{ background:'#fef2f2', borderTop:'2px solid #fee2e2' }}>
                              <td style={{ ...tdS, fontWeight:700, color:'#dc2626' }}>TOTAL DEDUCTIONS</td>
                              <td style={{ ...tdR, fontWeight:800, color:'#dc2626', fontSize:13 }}>({fmt(fs.total_deductions)})</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Net settlement box */}
                    <div style={{ background:'#0e365f', borderRadius:10, padding:20, textAlign:'center' }}>
                      <div style={{ fontSize:11, color:'rgba(255,255,255,0.6)', marginBottom:4 }}>NET SETTLEMENT PAYABLE</div>
                      <div style={{ fontSize:30, fontWeight:900, color:'#86efac', letterSpacing:'-0.5px' }}>{fmtAED(fs.net_settlement)}</div>
                      <div style={{ fontSize:9, color:'rgba(255,255,255,0.45)', marginTop:4, fontStyle:'italic' }}>
                        {amountToWords(parseFloat(fs.net_settlement||0))}
                      </div>
                    </div>

                    {/* Salary components breakdown */}
                    <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:10, overflow:'hidden' }}>
                      <div style={{ background:'#374151', padding:'9px 14px', fontSize:12, fontWeight:700, color:'#fff' }}>Salary at Exit</div>
                      <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                        <tbody>
                          <Row label="Basic Salary"       value={fmt(fs.basic_salary)}/>
                          <Row label="Housing Allowance"  value={fmt(fs.housing_allowance)}/>
                          <Row label="Transport Allowance"value={fmt(fs.transport_allowance)}/>
                          {parseFloat(fs.other_allowance)>0 && <Row label="Other Allowance" value={fmt(fs.other_allowance)}/>}
                          <tr style={{ background:'#f9fafb', borderTop:'2px solid #e5e7eb' }}>
                            <td style={{ ...tdS, fontWeight:700 }}>Monthly Gross</td>
                            <td style={{ ...tdR, fontWeight:800 }}>{fmt(fs.monthly_gross)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Deduction remarks */}
                    {fs.deduction_remarks && (
                      <div style={{ padding:'10px 14px', background:'#fef2f2', border:'1px solid #fee2e2', borderRadius:8, fontSize:11, color:'#7f1d1d' }}>
                        <strong>Deduction notes:</strong> {fs.deduction_remarks}
                      </div>
                    )}
                    {fs.exit_remarks && (
                      <div style={{ padding:'10px 14px', background:'#f0f9ff', border:'1px solid #bae6fd', borderRadius:8, fontSize:11, color:'#0369a1' }}>
                        <strong>Exit remarks:</strong> {fs.exit_remarks}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })() : null}
        </div>
      </div>

      {/* ── CREATE MODAL ── */}
      {modal === 'create' && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', padding:16, overflowY:'auto' }}
             onClick={e => e.target===e.currentTarget && setModal(null)}>
          <div style={{ background:'#fff', borderRadius:14, width:'100%', maxWidth:860, maxHeight:'92vh', overflow:'hidden', display:'flex', flexDirection:'column', boxShadow:'0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ background:'#0e365f', padding:'16px 20px', display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0 }}>
              <div style={{ fontSize:15, fontWeight:700, color:'#fff' }}>New Final Settlement</div>
              <button onClick={() => setModal(null)} style={{ background:'transparent', border:'none', color:'#fff', cursor:'pointer' }}><X size={16}/></button>
            </div>
            <div style={{ overflowY:'auto', flex:1 }}>
              <form onSubmit={handleCreate}>
                <div style={{ padding:20, display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                  {/* Employee selector */}
                  <div style={{ gridColumn:'1/-1' }}>
                    <label style={labStyle}>Select Employee *</label>
                    <select value={empId} onChange={e=>handleEmpChange(e.target.value)} required
                            style={{ ...inpStyle, background:'#fff' }}>
                      <option value="">— Choose Employee —</option>
                      {employees.map(e=>(
                        <option key={e.id} value={e.id}>{e.full_name} ({e.employee_code})</option>
                      ))}
                    </select>
                    {loadingEmp && <div style={{ fontSize:11, color:'#6b7280', marginTop:4 }}>Loading employee data…</div>}
                  </div>

                  {/* Employee preview card */}
                  {empData && (
                    <div style={{ gridColumn:'1/-1', background:'#f0f9ff', border:'1px solid #bae6fd', borderRadius:8, padding:12, fontSize:11 }}>
                      <div style={{ fontWeight:700, color:'#0369a1', marginBottom:6 }}>Employee Details (from Profile)</div>
                      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                        {[
                          ['Joining Date', empData.emp.hire_date?.slice(0,10)],
                          ['Basic Salary', fmtAED(empData.emp.basic_salary)],
                          ['Monthly Gross', fmtAED(parseFloat(empData.emp.basic_salary||0)+parseFloat(empData.emp.housing_allowance||0)+parseFloat(empData.emp.transport_allowance||0)+parseFloat(empData.emp.other_allowance||0))],
                          ['Total Paid (Payroll)', fmtAED(empData.payrollSummary?.total_paid)],
                        ].map(([l,v])=>(
                          <div key={l}><div style={{ color:'#6b7280' }}>{l}</div><div style={{ fontWeight:700, color:'#0e365f' }}>{v}</div></div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label style={labStyle}>Last Working Day *</label>
                    <input type="date" required value={createForm.last_working_day}
                           onChange={e=>setCreateForm(p=>({...p,last_working_day:e.target.value}))} style={inpStyle}/>
                  </div>
                  <div>
                    <label style={labStyle}>Exit Reason *</label>
                    <select value={createForm.exit_reason} onChange={e=>setCreateForm(p=>({...p,exit_reason:e.target.value}))} style={{ ...inpStyle, background:'#fff' }}>
                      {Object.entries(EXIT_LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div style={{ gridColumn:'1/-1' }}>
                    <label style={labStyle}>Exit Remarks</label>
                    <input value={createForm.exit_remarks} onChange={e=>setCreateForm(p=>({...p,exit_remarks:e.target.value}))} style={inpStyle} placeholder="Reason for exit, project handover notes, etc."/>
                  </div>

                  <div style={{ gridColumn:'1/-1', borderTop:'1px solid #e5e7eb', paddingTop:12, fontWeight:700, fontSize:12, color:'#374151' }}>Entitlements</div>
                  <div>
                    <label style={labStyle}>Pending Leave Days (Encashment)</label>
                    <input type="number" step="0.5" min="0" value={createForm.pending_leave_days}
                           onChange={e=>setCreateForm(p=>({...p,pending_leave_days:e.target.value}))} style={inpStyle}/>
                  </div>
                  <div>
                    <label style={labStyle}>Notice Period (Days) — if company pays</label>
                    <input type="number" min="0" value={createForm.notice_period_days}
                           onChange={e=>setCreateForm(p=>({...p,notice_period_days:e.target.value}))} style={inpStyle}/>
                  </div>
                  <div>
                    <label style={labStyle}>Unpaid Last-Month Salary Days</label>
                    <input type="number" step="0.5" min="0" value={createForm.unpaid_salary_days}
                           onChange={e=>setCreateForm(p=>({...p,unpaid_salary_days:e.target.value}))} style={inpStyle}/>
                  </div>
                  <div>
                    <label style={labStyle}>Other Additional Earnings (AED)</label>
                    <input type="number" step="0.01" min="0" value={createForm.other_earnings}
                           onChange={e=>setCreateForm(p=>({...p,other_earnings:e.target.value}))} style={inpStyle}/>
                  </div>

                  <div style={{ gridColumn:'1/-1', borderTop:'1px solid #e5e7eb', paddingTop:12, fontWeight:700, fontSize:12, color:'#dc2626' }}>Deductions</div>
                  <div>
                    <label style={labStyle}>Advance Recovery (AED)</label>
                    <input type="number" step="0.01" min="0" value={createForm.advance_deduction}
                           onChange={e=>setCreateForm(p=>({...p,advance_deduction:e.target.value}))} style={inpStyle}/>
                  </div>
                  <div>
                    <label style={labStyle}>Loan Recovery (AED)</label>
                    <input type="number" step="0.01" min="0" value={createForm.loan_deduction}
                           onChange={e=>setCreateForm(p=>({...p,loan_deduction:e.target.value}))} style={inpStyle}/>
                  </div>
                  <div>
                    <label style={labStyle}>Other Deductions (AED)</label>
                    <input type="number" step="0.01" min="0" value={createForm.other_deduction}
                           onChange={e=>setCreateForm(p=>({...p,other_deduction:e.target.value}))} style={inpStyle}/>
                  </div>
                  <div>
                    <label style={labStyle}>Deduction Remarks</label>
                    <input value={createForm.deduction_remarks} onChange={e=>setCreateForm(p=>({...p,deduction_remarks:e.target.value}))} style={inpStyle} placeholder="Notes on deductions"/>
                  </div>
                </div>

                {/* Live preview */}
                {preview && (
                  <div style={{ margin:'0 20px 16px', background:'#0e365f', borderRadius:10, padding:16 }}>
                    <div style={{ fontSize:12, fontWeight:700, color:'rgba(255,255,255,0.7)', marginBottom:10 }}>
                      SETTLEMENT PREVIEW (Auto-calculated)
                    </div>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10 }}>
                      {[
                        ['Service',         `${preview.years}y ${preview.months}m ${preview.daysRem}d`,'#fff'],
                        ['Gratuity',        fmtAED(preview.gratAmt),'#fde68a'],
                        ['Leave Enc.',      fmtAED(preview.leaveEnc),'#86efac'],
                        ['Notice Pay',      fmtAED(preview.noticePay),'#c4b5fd'],
                        ['Unpaid Salary',   fmtAED(preview.unpaidAmt),'#93c5fd'],
                        ['Other Earnings',  fmtAED(preview.addEarn),'#86efac'],
                        ['Deductions',      `(${fmtAED(preview.totalDed)})`,'#fca5a5'],
                        ['NET SETTLEMENT',  fmtAED(preview.net),'#86efac'],
                      ].map(([l,v,c])=>(
                        <div key={l} style={{ background:'rgba(255,255,255,0.08)', borderRadius:7, padding:'8px 10px' }}>
                          <div style={{ fontSize:10, color:'rgba(255,255,255,0.5)' }}>{l}</div>
                          <div style={{ fontSize:13, fontWeight:700, color:c, marginTop:2 }}>{v}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ marginTop:8, fontSize:10, color:'rgba(255,255,255,0.4)' }}>
                      Gratuity rate: {preview.ratePct}% of {preview.eligDays.toFixed(1)} days × AED {preview.dailyRate.toFixed(2)}/day
                      &nbsp;·&nbsp; Company paid total: {fmtAED(preview.totalPaid)} over {preview.monthsPaid} months
                    </div>
                  </div>
                )}

                <div style={{ padding:'0 20px 20px', display:'flex', gap:10, justifyContent:'flex-end' }}>
                  <button type="button" onClick={() => setModal(null)}
                          style={{ padding:'9px 18px', background:'#f3f4f6', border:'1px solid #e5e7eb', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                    Cancel
                  </button>
                  <button type="submit" disabled={working || !empId}
                          style={{ display:'flex', alignItems:'center', gap:6, padding:'9px 22px', background:'#0e365f', color:'#fff', border:'none', borderRadius:7, fontSize:12, fontWeight:700, cursor:'pointer' }}>
                    {working ? <><Loader2 size={13}/> Creating…</> : <><Plus size={13}/> Create Settlement</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ── ADD ITEM MODAL ── */}
      {modal === 'item' && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}
             onClick={e => e.target===e.currentTarget && setModal(null)}>
          <div style={{ background:'#fff', borderRadius:12, width:'100%', maxWidth:420, boxShadow:'0 20px 50px rgba(0,0,0,0.25)' }}>
            <div style={{ background:'#1e3a5f', padding:'14px 18px', display:'flex', alignItems:'center', justifyContent:'space-between', borderRadius:'12px 12px 0 0' }}>
              <span style={{ fontSize:14, fontWeight:700, color:'#fff' }}>Add Line Item</span>
              <button onClick={() => setModal(null)} style={{ background:'none', border:'none', color:'#fff', cursor:'pointer' }}><X size={15}/></button>
            </div>
            <form onSubmit={handleAddItem} style={{ padding:20, display:'flex', flexDirection:'column', gap:12 }}>
              <div>
                <label style={labStyle}>Type</label>
                <select value={itemForm.item_type} onChange={e=>setItemForm(p=>({...p,item_type:e.target.value}))}
                        style={{ ...inpStyle, background:'#fff' }}>
                  <option value="earning">Earning / Entitlement</option>
                  <option value="deduction">Deduction</option>
                </select>
              </div>
              <div>
                <label style={labStyle}>Description *</label>
                <input required value={itemForm.description} onChange={e=>setItemForm(p=>({...p,description:e.target.value}))}
                       style={inpStyle} placeholder="e.g. Performance bonus, Uniform deduction"/>
              </div>
              <div>
                <label style={labStyle}>Amount (AED) *</label>
                <input type="number" step="0.01" min="0.01" required value={itemForm.amount}
                       onChange={e=>setItemForm(p=>({...p,amount:e.target.value}))} style={inpStyle}/>
              </div>
              <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
                <button type="button" onClick={() => setModal(null)}
                        style={{ padding:'8px 16px', background:'#f3f4f6', border:'1px solid #e5e7eb', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer' }}>Cancel</button>
                <button type="submit" disabled={working}
                        style={{ padding:'8px 20px', background:itemForm.item_type==='earning'?'#15803d':'#dc2626', color:'#fff', border:'none', borderRadius:7, fontSize:12, fontWeight:700, cursor:'pointer' }}>
                  {working?'Adding…':'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
