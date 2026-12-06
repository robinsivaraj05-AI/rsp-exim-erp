import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { FileText, Plus, CheckCircle, XCircle, Send, ThumbsUp, ThumbsDown, ArrowRight, Download, Eye, RefreshCw } from 'lucide-react';
import {
  getAllQuotationsAPI, getProjectsAPI, generateQuotationAPI,
  getProjectQuotationsAPI, getQuotationByIdAPI, updateQuotationStatusAPI, convertToProjectAPI
} from '../../api/project';

const G = '#15803d'; const O = '#ea580c'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_FLOW = { draft: { next: 'review', label: 'Send for Review', icon: Send, color: '#3b82f6' }, review: { next: 'approve', label: 'Approve', icon: CheckCircle, color: G }, approved: { next: 'submit', label: 'Submit to Customer', icon: Send, color: '#7c3aed' }, submitted: { next: 'accept', label: 'Mark Accepted', icon: ThumbsUp, color: G } };

const StatusBadge = ({ s }) => {
  const cfg = { draft: ['#6b7280','#f9fafb'], review: ['#3b82f6','#eff6ff'], approved: [G,'#f0fdf4'], submitted: ['#7c3aed','#f5f3ff'], accepted: [G,'#dcfce7'], rejected: ['#dc2626','#fef2f2'] };
  const [c,bg] = cfg[s]||['#6b7280','#f9fafb'];
  return <span style={{ background: bg, color: c, border: `1px solid ${c}30`, padding: '2px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>{s}</span>;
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

export default function QuotationManagementPage({ embedded = false, externalProject = null }) {
  const [quotations, setQuotations] = useState([]);
  const [selected, setSelected] = useState(null);
  const [quotDetail, setQuotDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showGenModal, setShowGenModal] = useState(false);
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [genForm, setGenForm] = useState({});
  const [filterStatus, setFilterStatus] = useState('');

  const loadQuotations = useCallback(async () => {
    setLoading(true);
    try { const r = await getAllQuotationsAPI({ status: filterStatus, project_id: externalProject?.id || '' }); setQuotations(r.data.data||[]); }
    catch { } finally { setLoading(false); }
  }, [filterStatus, externalProject?.id]);

  useEffect(() => { loadQuotations(); }, [loadQuotations]);

  useEffect(() => {
    getProjectsAPI({ status: 'quotation', limit: 100 }).then(r => setProjects(r.data.data||[])).catch(()=>{});
  }, []);

  const selectQuotation = async (q) => {
    setSelected(q);
    try { const r = await getQuotationByIdAPI(q.project_id, q.id); setQuotDetail(r.data.data); }
    catch { }
  };

  const handleGenerate = async () => {
    if (!selectedProject) return toast.error('Select a project');
    try {
      await generateQuotationAPI(selectedProject, genForm);
      toast.success('Quotation generated');
      setShowGenModal(false); setGenForm({}); setSelectedProject('');
      await loadQuotations();
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed to generate quotation'); }
  };

  const handleStatusChange = async (action) => {
    if (!selected) return;
    const notes = action === 'reject' ? window.prompt('Rejection reason:') : '';
    if (action === 'reject' && notes === null) return;
    try {
      await updateQuotationStatusAPI(selected.project_id, selected.id, { action, notes });
      toast.success(`Quotation ${action}d`);
      await loadQuotations();
      selectQuotation({ ...selected, status: { review: 'review', approve: 'approved', submit: 'submitted', accept: 'accepted', reject: 'rejected' }[action] || selected.status });
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleConvertToProject = async () => {
    if (!selected) return;
    if (!window.confirm('Convert this accepted quotation to an active project? This will lock the budget.')) return;
    try {
      await convertToProjectAPI(selected.project_id, selected.id);
      toast.success('Project activated successfully!');
      await loadQuotations();
      setSelected(null); setQuotDetail(null);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handlePrintPDF = () => {
    if (!quotDetail) return;
    import('jspdf').then(({ jsPDF }) => {
      import('jspdf-autotable').then(() => {
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const W = doc.internal.pageSize.getWidth();
        // Header
        doc.setFillColor(21, 128, 61);
        doc.rect(0, 0, W, 32, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(16); doc.setFont(undefined, 'bold');
        doc.text(quotDetail.our_company || 'RSP EXIM', 14, 14);
        doc.setFontSize(10); doc.setFont(undefined, 'normal');
        doc.text(quotDetail.our_address || '', 14, 21);
        doc.text(`Tel: ${quotDetail.our_phone||''} | Email: ${quotDetail.our_email||''}`, 14, 27);
        doc.setFontSize(14); doc.setFont(undefined, 'bold');
        doc.text('PROJECT QUOTATION', W - 14, 20, { align: 'right' });
        doc.setFontSize(10); doc.setFont(undefined, 'normal');
        doc.text(quotDetail.quotation_number, W - 14, 27, { align: 'right' });
        // Details
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(10);
        const startY = 40;
        doc.setFont(undefined, 'bold'); doc.text('TO:', 14, startY);
        doc.setFont(undefined, 'normal');
        doc.text(quotDetail.customer_name || '', 25, startY);
        doc.text(quotDetail.contact_person || '', 25, startY+5);
        doc.text(quotDetail.customer_address || '', 25, startY+10);
        doc.setFont(undefined, 'bold'); doc.text('Date:', W - 60, startY);
        doc.setFont(undefined, 'normal'); doc.text(quotDetail.quotation_date?.slice(0,10)||'', W - 40, startY);
        doc.setFont(undefined, 'bold'); doc.text('Valid Until:', W - 60, startY+5);
        doc.setFont(undefined, 'normal'); doc.text(quotDetail.validity_date?.slice(0,10)||'N/A', W - 40, startY+5);
        // Project details
        const pd = startY + 22;
        doc.setFillColor(240, 253, 244);
        doc.rect(14, pd, W - 28, 22, 'F');
        doc.setFont(undefined, 'bold'); doc.text('Project:', 16, pd+6);
        doc.setFont(undefined, 'normal'); doc.text(`${quotDetail.project_number} — ${quotDetail.project_name}`, 36, pd+6);
        doc.setFont(undefined, 'bold'); doc.text('Site:', 16, pd+12);
        doc.setFont(undefined, 'normal'); doc.text(quotDetail.site_location||'', 36, pd+12);
        doc.setFont(undefined, 'bold'); doc.text('Duration:', 16, pd+18);
        doc.setFont(undefined, 'normal'); doc.text(`${quotDetail.total_working_days||0} working days`, 36, pd+18);
        // Items table
        const tableY = pd + 28;
        doc.autoTable({
          startY: tableY,
          head: [['#', 'Category', 'Description', 'Qty', 'Unit', 'Rate (AED)', 'Amount (AED)']],
          body: (quotDetail.items||[]).map((item, i) => [i+1, item.category, item.description, item.quantity, item.unit||'', fmt(item.unit_rate), fmt(item.amount)]),
          styles: { fontSize: 9 },
          headStyles: { fillColor: [21, 128, 61] },
          columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' } }
        });
        const fy = doc.lastAutoTable.finalY + 6;
        const totals = [['Subtotal', quotDetail.subtotal], ['Discount', -quotDetail.discount_amount], ['Taxable Amount', quotDetail.taxable_amount], ['VAT (5%)', quotDetail.vat_amount], ['TOTAL DUE', quotDetail.total_amount]];
        totals.forEach(([l, v], i) => {
          const isTotal = i === totals.length - 1;
          if (isTotal) { doc.setFillColor(21, 128, 61); doc.rect(W-80, fy + i*7, 66, 8, 'F'); doc.setTextColor(255,255,255); }
          else doc.setTextColor(0,0,0);
          doc.setFont(undefined, isTotal ? 'bold' : 'normal');
          doc.text(l, W-78, fy + i*7+5.5);
          doc.text(`AED ${fmt(v)}`, W-14, fy + i*7+5.5, { align: 'right' });
        });
        doc.setTextColor(0,0,0);
        if (quotDetail.terms_conditions) {
          const ty = fy + totals.length*7 + 10;
          doc.setFont(undefined, 'bold'); doc.text('Terms & Conditions:', 14, ty);
          doc.setFont(undefined, 'normal'); doc.setFontSize(8);
          doc.text(doc.splitTextToSize(quotDetail.terms_conditions, W-28), 14, ty+6);
        }
        doc.save(`${quotDetail.quotation_number}.pdf`);
        toast.success('PDF downloaded');
      });
    });
  };

  const sf = selected ? STATUS_FLOW[selected.status] : null;

  return (
    <div style={{ display: 'flex', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>
      {/* Left Sidebar */}
      <div style={{ width: 300, background: 'white', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '16px 14px 12px', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>Quotations</span>
            <button onClick={() => setShowGenModal(true)} style={{ background: G, color: 'white', border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Plus size={13} /> Generate
            </button>
          </div>
          <select value={filterStatus} onChange={e=>setFilterStatus(e.target.value)} style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: 6, padding: '7px 10px', fontSize: 12, background: 'white' }}>
            {['','draft','review','approved','submitted','accepted','rejected'].map(s => <option key={s} value={s}>{s || 'All Statuses'}</option>)}
          </select>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {loading ? <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 13 }}>Loading...</div>
          : quotations.length === 0 ? <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 13 }}>No quotations</div>
          : quotations.map(q => (
            <div key={q.id} onClick={() => selectQuotation(q)} style={{ padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', background: selected?.id === q.id ? '#f0fdf4' : 'white', borderLeft: selected?.id === q.id ? `3px solid ${G}` : '3px solid transparent' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 3 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#2563eb' }}>{q.quotation_number}</span>
                <StatusBadge s={q.status} />
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', lineHeight: 1.3, marginBottom: 2 }}>{q.project_name}</div>
              <div style={{ fontSize: 11, color: '#64748b' }}>{q.customer_name||'No customer'}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: G, marginTop: 3 }}>AED {fmt(q.total_amount)}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Content */}
      {!selected ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
          <FileText size={48} color="#cbd5e1" />
          <div style={{ color: '#94a3b8', fontSize: 15 }}>Select a quotation to view details</div>
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Header */}
          <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>{selected.quotation_number}</span>
                <StatusBadge s={selected.status} />
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{selected.project_name} · {selected.customer_name}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {selected.status === 'accepted' && (
                <button onClick={handleConvertToProject} style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '8px 16px', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  <ArrowRight size={15} /> Convert to Active Project
                </button>
              )}
              {sf && (
                <>
                  <button onClick={() => handleStatusChange(sf.next)} style={{ background: sf.color, color: 'white', border: 'none', borderRadius: 7, padding: '8px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <sf.icon size={14} /> {sf.label}
                  </button>
                  {selected.status === 'submitted' && (
                    <button onClick={() => handleStatusChange('reject')} style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 7, padding: '8px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <ThumbsDown size={14} /> Reject
                    </button>
                  )}
                </>
              )}
              <button onClick={handlePrintPDF} style={{ background: '#1e293b', color: 'white', border: 'none', borderRadius: 7, padding: '8px 14px', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Download size={14} /> PDF
              </button>
            </div>
          </div>

          {/* Quotation Body */}
          <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
            {quotDetail && (
              <div style={{ maxWidth: 900, margin: '0 auto' }}>
                {/* Quotation Header Card */}
                <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden', marginBottom: 16 }}>
                  <div style={{ background: G, padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ color: 'white', fontSize: 18, fontWeight: 800 }}>{quotDetail.our_company || 'RSP EXIM'}</div>
                      <div style={{ color: '#bbf7d0', fontSize: 12, marginTop: 2 }}>{quotDetail.our_address}</div>
                      <div style={{ color: '#bbf7d0', fontSize: 12 }}>{quotDetail.our_phone} · {quotDetail.our_email}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ color: 'white', fontSize: 20, fontWeight: 800 }}>QUOTATION</div>
                      <div style={{ color: '#bbf7d0', fontSize: 13 }}>{quotDetail.quotation_number}</div>
                      <div style={{ color: '#bbf7d0', fontSize: 11, marginTop: 4 }}>Date: {quotDetail.quotation_date?.slice(0,10)}</div>
                      <div style={{ color: '#bbf7d0', fontSize: 11 }}>Valid Until: {quotDetail.validity_date?.slice(0,10)||'—'}</div>
                    </div>
                  </div>
                  <div style={{ padding: '16px 24px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>Issued To</div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>{quotDetail.customer_name}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{quotDetail.contact_person}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{quotDetail.customer_address}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 6 }}>Project Details</div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }}>{quotDetail.project_number} — {quotDetail.project_name}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>Site: {quotDetail.site_location||'—'}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>Duration: {quotDetail.total_working_days||'—'} working days</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>Payment: {quotDetail.payment_terms||'As agreed'}</div>
                    </div>
                  </div>
                </div>

                {/* Scope */}
                {quotDetail.proj_scope && (
                  <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 20, marginBottom: 16 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b', marginBottom: 8 }}>Scope of Work</div>
                    <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.6 }}>{quotDetail.proj_scope}</div>
                  </div>
                )}

                {/* Line Items */}
                <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden', marginBottom: 16 }}>
                  <div style={{ padding: '12px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: 13 }}>Cost Breakdown</div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
                    <colgroup>
                      <col style={{ width: '5%' }} /><col style={{ width: '14%' }} /><col style={{ width: '35%' }} />
                      <col style={{ width: '8%' }} /><col style={{ width: '8%' }} /><col style={{ width: '15%' }} /><col style={{ width: '15%' }} />
                    </colgroup>
                    <thead>
                      <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                        <th style={{ padding: '9px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>#</th>
                        <th style={{ padding: '9px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Category</th>
                        <th style={{ padding: '9px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Description</th>
                        <th style={{ padding: '9px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Qty</th>
                        <th style={{ padding: '9px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Unit</th>
                        <th style={{ padding: '9px 14px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Rate (AED)</th>
                        <th style={{ padding: '9px 14px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Amount (AED)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(quotDetail.items||[]).map((item, i) => (
                        <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '9px 14px', color: '#94a3b8', textAlign: 'center' }}>{i+1}</td>
                          <td style={{ padding: '9px 14px' }}><span style={{ background: '#f0fdf4', color: G, padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600 }}>{item.category}</span></td>
                          <td style={{ padding: '9px 14px' }}>{item.description}</td>
                          <td style={{ padding: '9px 14px', textAlign: 'center' }}>{item.quantity}</td>
                          <td style={{ padding: '9px 14px', color: '#64748b' }}>{item.unit||'—'}</td>
                          <td style={{ padding: '9px 14px', textAlign: 'right' }}>{fmt(item.unit_rate)}</td>
                          <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 700 }}>{fmt(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {/* Totals */}
                  <div style={{ borderTop: '2px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', padding: '0 20px 16px' }}>
                    <div style={{ width: 280, marginTop: 12 }}>
                      {[['Subtotal', quotDetail.subtotal], ['Discount', -quotDetail.discount_amount], ['Taxable Amount', quotDetail.taxable_amount], ['VAT', quotDetail.vat_amount]].map(([l,v])=>(
                        <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                          <span style={{ color: '#64748b' }}>{l}</span>
                          <span style={{ fontWeight: 600 }}>AED {fmt(v)}</span>
                        </div>
                      ))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', background: G, borderRadius: 8, marginTop: 8 }}>
                        <span style={{ color: 'white', fontWeight: 700, fontSize: 14 }}>TOTAL</span>
                        <span style={{ color: 'white', fontWeight: 800, fontSize: 15 }}>AED {fmt(quotDetail.total_amount)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Exclusions / Terms */}
                {(quotDetail.exclusions || quotDetail.terms_conditions) && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    {quotDetail.exclusions && (
                      <div style={{ background: 'white', borderRadius: 10, border: '1px solid #fecaca', padding: 16 }}>
                        <div style={{ fontWeight: 700, fontSize: 12, color: '#dc2626', textTransform: 'uppercase', marginBottom: 8 }}>Exclusions</div>
                        <div style={{ fontSize: 12, color: '#374151', lineHeight: 1.6 }}>{quotDetail.exclusions}</div>
                      </div>
                    )}
                    {quotDetail.terms_conditions && (
                      <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16 }}>
                        <div style={{ fontWeight: 700, fontSize: 12, color: '#374151', textTransform: 'uppercase', marginBottom: 8 }}>Terms & Conditions</div>
                        <div style={{ fontSize: 12, color: '#374151', lineHeight: 1.6 }}>{quotDetail.terms_conditions}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Generate Quotation Modal */}
      {showGenModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 24, width: '100%', maxWidth: 480 }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 700 }}>Generate Quotation</h3>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Select Project (must have approved estimation)</div>
              <select value={selectedProject} onChange={e=>setSelectedProject(e.target.value)} style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, background: 'white' }}>
                <option value=''>-- Select Project --</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.project_number} — {p.project_name}</option>)}
              </select>
            </div>
            <Input label="Valid Until Date" type="date" value={genForm.validity_date||''} onChange={e=>setGenForm(f=>({...f,validity_date:e.target.value}))} />
            <Input label="Payment Terms" placeholder="e.g. 30 days from invoice" value={genForm.payment_terms||''} onChange={e=>setGenForm(f=>({...f,payment_terms:e.target.value}))} />
            <Input label="Authorized By" placeholder="Authorized signatory name" value={genForm.authorized_by||''} onChange={e=>setGenForm(f=>({...f,authorized_by:e.target.value}))} />
            <Input label="Discount %" type="number" step="0.1" min="0" max="100" value={genForm.discount_percentage||0} onChange={e=>setGenForm(f=>({...f,discount_percentage:e.target.value}))} />
            <Textarea label="Terms & Conditions" placeholder="Payment terms, warranty, etc." value={genForm.terms_conditions||''} onChange={e=>setGenForm(f=>({...f,terms_conditions:e.target.value}))} rows={3} />
            <Textarea label="Exclusions" placeholder="Items not included in scope" value={genForm.exclusions||''} onChange={e=>setGenForm(f=>({...f,exclusions:e.target.value}))} rows={2} />
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button onClick={handleGenerate} style={{ flex: 1, background: G, color: 'white', border: 'none', borderRadius: 7, padding: '10px', fontSize: 14, cursor: 'pointer', fontWeight: 600 }}>Generate Quotation</button>
              <button onClick={() => setShowGenModal(false)} style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: 7, padding: '10px', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
