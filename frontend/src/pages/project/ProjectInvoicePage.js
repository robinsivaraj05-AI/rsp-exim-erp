import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { FileText, Plus, CheckCircle, Clock, XCircle, Trash2, AlertTriangle, Printer } from 'lucide-react';
import { getProjectInvoicesAPI, createProjectInvoiceAPI, updateInvoiceStatusAPI, deleteProjectInvoiceAPI } from '../../api/project';

const G = '#15803d'; const A = '#d97706'; const B = '#2563eb';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

const STATUS_CFG = {
  draft:     { label: 'Draft',     color: '#6b7280', bg: '#f9fafb', Icon: FileText },
  submitted: { label: 'Submitted', color: B,         bg: '#eff6ff', Icon: Clock },
  paid:      { label: 'Paid',      color: G,         bg: '#f0fdf4', Icon: CheckCircle },
  cancelled: { label: 'Cancelled', color: '#dc2626', bg: '#fef2f2', Icon: XCircle },
};

const StatusBadge = ({ s }) => {
  const cfg = STATUS_CFG[s] || STATUS_CFG.draft;
  return (
    <span style={{ background: cfg.bg, color: cfg.color, padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <cfg.Icon size={11} /> {cfg.label}
    </span>
  );
};

export default function ProjectInvoicePage({ embedded = false, externalProject = null }) {
  const [selected, setSelected] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [company, setCompany] = useState(null);
  const [projectData, setProjectData] = useState(null);
  const [loading, setLoading] = useState(false);

  // Create invoice modal state
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ claim_percentage: '', invoice_date: localToday(), due_date: '', notes: '' });
  const [saving, setSaving] = useState(false);

  // Status update modal state
  const [statusModal, setStatusModal] = useState(null);
  const [paymentForm, setPaymentForm] = useState({ payment_date: localToday(), payment_reference: '' });

  const loadInvoices = useCallback(async (proj) => {
    if (!proj?.id) return;
    setLoading(true);
    try {
      const r = await getProjectInvoicesAPI(proj.id);
      setInvoices(r.data.data?.invoices || []);
      setSummary(r.data.data?.summary || null);
      setCompany(r.data.data?.company || null);
      setProjectData(r.data.data?.project || null);
    } catch { toast.error('Failed to load invoices'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (externalProject?.id && externalProject.id !== selected?.id) {
      setSelected(externalProject);
      loadInvoices(externalProject);
    }
  }, [externalProject?.id]);

  useEffect(() => {
    if (selected) loadInvoices(selected);
  }, [selected?.id]);

  // PDF generation using print window (no npm packages required)
  const generateInvoicePDF = (inv) => {
    const proj = projectData;
    const co = company;
    const vatRate = co?.vat_enabled ? parseFloat(co.vat_rate || 0) : 0;
    const vatAmt = parseFloat(inv.invoice_amount) * vatRate / 100;
    const totalDue = parseFloat(inv.invoice_amount) + vatAmt;
    const fmtAmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const prevBilledPct = (parseFloat(inv.cumulative_percentage) - parseFloat(inv.claim_percentage)).toFixed(2);
    const remainingPct = (100 - parseFloat(inv.cumulative_percentage)).toFixed(2);
    const statusColor = inv.status === 'paid' ? '#15803d' : inv.status === 'submitted' ? '#2563eb' : inv.status === 'cancelled' ? '#dc2626' : '#6b7280';
    const printDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${inv.invoice_number}</title>
  <style>
    @page { margin: 14mm 18mm; size: A4; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #1e293b; font-size: 12px; background: white; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 18px; border-bottom: 3px solid #15803d; margin-bottom: 22px; }
    .co-name { font-size: 24px; font-weight: 900; color: #15803d; letter-spacing: -0.5px; }
    .co-info { font-size: 10.5px; color: #64748b; line-height: 1.75; margin-top: 5px; }
    .inv-title { font-size: 28px; font-weight: 900; color: #1e293b; text-align: right; letter-spacing: -1px; }
    .inv-meta { text-align: right; margin-top: 4px; }
    .inv-number { font-size: 13px; color: #15803d; font-weight: 800; }
    .inv-phase { font-size: 10px; color: #64748b; margin-top: 2px; }
    .two-col { display: flex; gap: 22px; margin-bottom: 20px; align-items: flex-start; }
    .bill-to { flex: 1; }
    .section-label { font-size: 9px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 7px; padding-bottom: 4px; border-bottom: 1px solid #f1f5f9; }
    .client-name { font-size: 14px; font-weight: 800; color: #1e293b; margin-bottom: 4px; }
    .client-info { font-size: 11px; color: #475569; line-height: 1.85; }
    .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 13px 15px; min-width: 205px; }
    .info-row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 6px; font-size: 11px; }
    .info-row:last-child { margin-bottom: 0; }
    .info-label { color: #64748b; white-space: nowrap; }
    .info-value { color: #1e293b; font-weight: 700; text-align: right; }
    .proj-ref { background: #f0fdf4; border-left: 4px solid #15803d; padding: 9px 13px; margin-bottom: 20px; font-size: 11.5px; color: #374151; border-radius: 0 5px 5px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    thead tr { background: #1e293b; color: white; }
    thead th { padding: 9px 13px; text-align: left; font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; }
    tbody td { padding: 13px 13px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
    .desc-main { font-weight: 700; color: #1e293b; font-size: 12.5px; margin-bottom: 3px; }
    .desc-sub { font-size: 10.5px; color: #64748b; line-height: 1.55; }
    .summary-band { display: flex; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin-bottom: 18px; }
    .sb-item { flex: 1; padding: 10px 8px; text-align: center; border-right: 1px solid #e2e8f0; background: #f8fafc; }
    .sb-item:last-child { border-right: none; }
    .sb-label { font-size: 8.5px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
    .sb-value { font-size: 13px; font-weight: 800; color: #1e293b; }
    .totals-wrap { display: flex; justify-content: flex-end; margin-bottom: 20px; }
    .totals { width: 300px; }
    .tot-row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #f1f5f9; font-size: 12px; }
    .tot-row:last-child { border-bottom: none; }
    .tot-label { color: #475569; }
    .tot-val { font-weight: 700; color: #1e293b; }
    .grand-total { background: #15803d; color: white !important; padding: 10px 14px; border-radius: 7px; margin-top: 10px; border: none !important; }
    .notes-box { background: #fffbeb; border: 1px solid #fde68a; border-radius: 7px; padding: 10px 14px; margin-bottom: 18px; }
    .notes-label { font-size: 9px; font-weight: 800; color: #92400e; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 5px; }
    .payment-recorded { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 7px; padding: 10px 15px; margin-bottom: 18px; font-size: 11.5px; color: #15803d; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; }
    @media print { body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } }
  </style>
</head>
<body>

  <div class="header">
    <div>
      <div class="co-name">${co?.company_name || 'RSP EXIM'}</div>
      <div class="co-info">
        ${co?.address_line1 ? co.address_line1 + (co.city ? ', ' + co.city : '') + '<br>' : ''}
        ${co?.country || 'United Arab Emirates'}<br>
        ${co?.phone ? 'Tel: ' + co.phone : ''}${co?.email ? '&nbsp;&nbsp;|&nbsp;&nbsp;' + co.email : ''}
        ${co?.vat_registration_no ? '<br>TRN: ' + co.vat_registration_no : ''}
      </div>
    </div>
    <div class="inv-meta">
      <div class="inv-title">INVOICE</div>
      <div class="inv-number">${inv.invoice_number}</div>
      <div class="inv-phase">Phase ${inv.phase_number} &mdash; Progress Billing</div>
    </div>
  </div>

  <div class="two-col">
    <div class="bill-to">
      <div class="section-label">Bill To</div>
      <div class="client-name">${proj?.customer_name || '&mdash;'}</div>
      <div class="client-info">
        ${proj?.contact_person ? proj.contact_person + '<br>' : ''}
        ${proj?.address_line1 ? proj.address_line1 + '<br>' : ''}
        ${proj?.address_line2 ? proj.address_line2 + '<br>' : ''}
        ${proj?.city ? proj.city : ''}${proj?.country_code ? ', ' + proj.country_code : ''}
        ${proj?.customer_email ? '<br>' + proj.customer_email : ''}
        ${proj?.customer_phone ? '<br>' + proj.customer_phone : ''}
        ${proj?.tax_id ? '<br><strong>TRN:</strong> ' + proj.tax_id : ''}
      </div>
    </div>
    <div class="info-box">
      <div class="info-row"><span class="info-label">Invoice No.</span><span class="info-value">${inv.invoice_number}</span></div>
      <div class="info-row"><span class="info-label">Invoice Date</span><span class="info-value">${inv.invoice_date || '&mdash;'}</span></div>
      ${inv.due_date ? `<div class="info-row"><span class="info-label">Payment Due</span><span class="info-value">${inv.due_date}</span></div>` : ''}
      <div class="info-row"><span class="info-label">Currency</span><span class="info-value">AED</span></div>
      ${proj?.payment_terms ? `<div class="info-row"><span class="info-label">Payment Terms</span><span class="info-value">Net ${proj.payment_terms} days</span></div>` : ''}
      <div class="info-row" style="border-top:1px solid #e2e8f0; padding-top:7px; margin-top:3px;">
        <span class="info-label">Status</span>
        <span class="info-value" style="color:${statusColor}; text-transform:uppercase; font-weight:800; font-size:11px;">${inv.status}</span>
      </div>
    </div>
  </div>

  <div class="proj-ref">
    <strong style="color:#15803d">Project Reference:</strong>&nbsp; ${proj?.project_number || ''} &mdash; ${proj?.project_name || selected?.project_name || ''}
    ${proj?.site_location ? '&nbsp;&bull;&nbsp; Site: ' + proj.site_location : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:50%">Description</th>
        <th style="width:12%; text-align:center">Phase</th>
        <th style="width:13%; text-align:center">Claim %</th>
        <th style="width:25%; text-align:right">Amount (AED)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>
          <div class="desc-main">Progress Payment &mdash; Phase ${inv.phase_number}</div>
          <div class="desc-sub">${inv.notes || `Milestone payment for ${inv.claim_percentage}% completion of contracted works`}</div>
        </td>
        <td style="text-align:center; font-weight:700; color:#2563eb; font-size:13px;">Phase ${inv.phase_number}</td>
        <td style="text-align:center; font-weight:800; font-size:15px; color:#2563eb;">${inv.claim_percentage}%</td>
        <td style="text-align:right; font-weight:800; font-size:14px;">AED ${fmtAmt(inv.invoice_amount)}</td>
      </tr>
    </tbody>
  </table>

  <div class="summary-band">
    <div class="sb-item">
      <div class="sb-label">Contract Value</div>
      <div class="sb-value">AED ${fmtAmt(inv.base_amount)}</div>
    </div>
    <div class="sb-item">
      <div class="sb-label">Previously Billed</div>
      <div class="sb-value">${prevBilledPct}%</div>
    </div>
    <div class="sb-item">
      <div class="sb-label">This Invoice</div>
      <div class="sb-value">${inv.claim_percentage}%</div>
    </div>
    <div class="sb-item">
      <div class="sb-label">Cumulative Billed</div>
      <div class="sb-value">${inv.cumulative_percentage}%</div>
    </div>
    <div class="sb-item">
      <div class="sb-label">Balance Remaining</div>
      <div class="sb-value">${remainingPct}%</div>
    </div>
  </div>

  <div class="totals-wrap">
    <div class="totals">
      <div class="tot-row">
        <span class="tot-label">Sub-Total</span>
        <span class="tot-val">AED ${fmtAmt(inv.invoice_amount)}</span>
      </div>
      <div class="tot-row">
        <span class="tot-label">VAT (${vatRate > 0 ? vatRate + '%' : '0%'})</span>
        <span class="tot-val">AED ${fmtAmt(vatAmt)}</span>
      </div>
      <div class="tot-row grand-total">
        <span style="font-size:14px; font-weight:800; color:white;">TOTAL DUE</span>
        <span style="font-size:17px; font-weight:900; color:white;">AED ${fmtAmt(totalDue)}</span>
      </div>
    </div>
  </div>

  ${inv.payment_date ? `
  <div class="payment-recorded">
    <strong>Payment Received:</strong> AED ${fmtAmt(inv.invoice_amount)} received on ${inv.payment_date}${inv.payment_reference ? ' &mdash; Ref: ' + inv.payment_reference : ''}
  </div>` : ''}

  ${inv.notes ? `
  <div class="notes-box">
    <div class="notes-label">Notes</div>
    <div style="font-size:11.5px; color:#374151; line-height:1.6;">${inv.notes}</div>
  </div>` : ''}

  <div class="footer">
    <div>${co?.company_name || 'RSP EXIM'} &mdash; ERP System</div>
    <div>Generated: ${printDate}</div>
    <div>This is a computer-generated document.</div>
  </div>

</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=700,scrollbars=yes');
    if (!win) { toast.error('Popup blocked — please allow popups for this site and try again'); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 700);
  };

  // Live calculation in create modal
  const claiming = parseFloat(form.claim_percentage) || 0;
  const remaining = summary ? parseFloat(summary.remaining_pct) : 100;
  const baseAmt = summary ? parseFloat(summary.base_amount) : 0;
  const thisInvoiceAmt = baseAmt * claiming / 100;
  const newCumulative = (summary ? (100 - remaining) : 0) + claiming;
  const isValidClaim = claiming > 0 && claiming <= remaining + 0.001;

  const handleCreate = async () => {
    if (!isValidClaim) return toast.error(`Enter a valid percentage (max ${remaining.toFixed(2)}%)`);
    setSaving(true);
    try {
      await createProjectInvoiceAPI(selected.id, form);
      toast.success('Invoice raised successfully');
      setShowCreate(false);
      setForm({ claim_percentage: '', invoice_date: localToday(), due_date: '', notes: '' });
      await loadInvoices(selected);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
    finally { setSaving(false); }
  };

  const handleStatusUpdate = async () => {
    if (!statusModal) return;
    setSaving(true);
    try {
      const payload = { status: statusModal.targetStatus };
      if (statusModal.targetStatus === 'paid') {
        payload.payment_date = paymentForm.payment_date;
        payload.payment_reference = paymentForm.payment_reference;
      }
      await updateInvoiceStatusAPI(selected.id, statusModal.invoice.id, payload);
      toast.success(`Invoice marked as ${statusModal.targetStatus}`);
      setStatusModal(null);
      await loadInvoices(selected);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (inv) => {
    if (!window.confirm(`Delete invoice ${inv.invoice_number}? This cannot be undone.`)) return;
    try {
      await deleteProjectInvoiceAPI(selected.id, inv.id);
      toast.success('Invoice deleted');
      await loadInvoices(selected);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const isComplete = summary && summary.remaining_pct <= 0;

  if (!selected && !externalProject) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 10, height: '100%' }}>
        <FileText size={40} color="#cbd5e1" />
        <div style={{ color: '#94a3b8', fontSize: 14 }}>Select a project to manage invoices</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>

      {/* ── Header ── */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '14px 20px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#1e293b' }}>Progressive Invoice Management</div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Raise partial invoices by percentage — track phase-wise billing</div>
          </div>
          {!isComplete && selected && (
            <button onClick={() => { setShowCreate(true); setForm({ claim_percentage: '', invoice_date: localToday(), due_date: '', notes: '' }); }}
              style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '8px 16px', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <Plus size={15} /> Raise New Invoice
            </button>
          )}
          {isComplete && (
            <span style={{ background: '#f0fdf4', color: G, border: `1px solid #bbf7d0`, borderRadius: 7, padding: '6px 14px', fontSize: 12, fontWeight: 700 }}>
              ✓ 100% Invoiced — Complete
            </span>
          )}
        </div>

        {/* ── Progress summary strip ── */}
        {summary && (
          <div style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
              <span>Contract Value: <strong style={{ color: '#1e293b' }}>AED {fmt(summary.base_amount)}</strong></span>
              <span style={{ display: 'flex', gap: 16 }}>
                <span>Raised: <strong style={{ color: B }}>AED {fmt(summary.total_raised_amount)} ({summary.total_claimed_pct}%)</strong></span>
                <span>Paid: <strong style={{ color: G }}>AED {fmt(summary.total_paid_amount)}</strong></span>
                <span>Remaining: <strong style={{ color: summary.remaining_pct > 0 ? A : G }}>{summary.remaining_pct}% (AED {fmt(summary.base_amount * summary.remaining_pct / 100)})</strong></span>
              </span>
            </div>
            <div style={{ background: '#e2e8f0', borderRadius: 10, height: 12, overflow: 'hidden', display: 'flex' }}>
              {(() => {
                const paidPct = summary.base_amount > 0 ? (summary.total_paid_amount / summary.base_amount * 100) : 0;
                const pendingPct = summary.total_claimed_pct - paidPct;
                return (
                  <>
                    <div style={{ width: `${Math.min(paidPct, 100)}%`, background: G, transition: 'width 0.5s' }} />
                    <div style={{ width: `${Math.min(Math.max(pendingPct, 0), 100 - paidPct)}%`, background: B, transition: 'width 0.5s' }} />
                  </>
                );
              })()}
            </div>
            <div style={{ display: 'flex', gap: 16, fontSize: 10, color: '#94a3b8', marginTop: 4 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, background: G, borderRadius: 2, display: 'inline-block' }}></span>Paid</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, background: B, borderRadius: 2, display: 'inline-block' }}></span>Submitted / Draft</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, background: '#e2e8f0', borderRadius: 2, display: 'inline-block' }}></span>Remaining</span>
            </div>
          </div>
        )}
      </div>

      {/* ── Invoice List ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 48, color: '#94a3b8', fontSize: 14 }}>Loading invoices…</div>
        ) : invoices.length === 0 ? (
          <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 48, textAlign: 'center' }}>
            <FileText size={44} color="#cbd5e1" style={{ display: 'block', margin: '0 auto 14px' }} />
            <div style={{ fontSize: 15, fontWeight: 700, color: '#475569', marginBottom: 6 }}>No invoices raised yet</div>
            <div style={{ fontSize: 13, color: '#94a3b8', maxWidth: 360, margin: '0 auto 18px', lineHeight: 1.6 }}>
              Click <strong>Raise New Invoice</strong> to start the billing process. Enter the percentage to claim for Phase 1.
            </div>
            {!isComplete && (
              <button onClick={() => setShowCreate(true)}
                style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '9px 20px', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>
                <Plus size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />Raise Phase 1 Invoice
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {invoices.map((inv) => {
              const cfg = STATUS_CFG[inv.status] || STATUS_CFG.draft;
              return (
                <div key={inv.id} style={{ background: 'white', borderRadius: 10, border: `1px solid ${inv.status === 'paid' ? '#bbf7d0' : inv.status === 'cancelled' ? '#fecaca' : '#e2e8f0'}`, padding: '16px 20px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>

                    {/* Phase badge */}
                    <div style={{ background: inv.status === 'paid' ? '#f0fdf4' : inv.status === 'cancelled' ? '#fef2f2' : '#eff6ff', borderRadius: 10, padding: '8px 16px', textAlign: 'center', flexShrink: 0 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1 }}>Phase</div>
                      <div style={{ fontSize: 24, fontWeight: 900, color: inv.status === 'paid' ? G : inv.status === 'cancelled' ? '#dc2626' : B, lineHeight: 1.1 }}>{inv.phase_number}</div>
                    </div>

                    {/* Invoice details */}
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14, fontWeight: 800, color: '#1e293b' }}>{inv.invoice_number}</span>
                        <StatusBadge s={inv.status} />
                      </div>
                      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 13, color: '#374151' }}>
                        <div>
                          <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', marginBottom: 2 }}>Claim %</div>
                          <div style={{ fontWeight: 800, fontSize: 18, color: inv.status === 'cancelled' ? '#94a3b8' : B }}>{inv.claim_percentage}%</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', marginBottom: 2 }}>Invoice Amount</div>
                          <div style={{ fontWeight: 800, fontSize: 18, color: inv.status === 'cancelled' ? '#94a3b8' : '#1e293b' }}>AED {fmt(inv.invoice_amount)}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', marginBottom: 2 }}>Cumulative</div>
                          <div style={{ fontWeight: 700, fontSize: 14, color: inv.status === 'cancelled' ? '#94a3b8' : '#374151' }}>{inv.cumulative_percentage}% of contract</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 12, color: '#64748b', flexWrap: 'wrap' }}>
                        <span>Invoice Date: <strong>{inv.invoice_date}</strong></span>
                        {inv.due_date && <span>Due: <strong style={{ color: inv.status !== 'paid' && new Date(inv.due_date) < new Date() ? '#dc2626' : '#374151' }}>{inv.due_date}</strong></span>}
                        {inv.payment_date && <span style={{ color: G }}>Paid on: <strong>{inv.payment_date}</strong></span>}
                        {inv.payment_reference && <span>Ref: <strong>{inv.payment_reference}</strong></span>}
                        {inv.created_by_name && <span>Raised by: <strong>{inv.created_by_name}</strong></span>}
                      </div>
                      {inv.notes && <div style={{ marginTop: 6, fontSize: 12, color: '#64748b', background: '#f8fafc', borderRadius: 6, padding: '5px 10px' }}>📝 {inv.notes}</div>}
                    </div>

                    {/* Actions */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                      {/* Download PDF — available for all non-cancelled invoices */}
                      {inv.status !== 'cancelled' && (
                        <button onClick={() => generateInvoicePDF(inv)}
                          style={{ background: '#1e293b', color: 'white', border: 'none', borderRadius: 6, padding: '6px 12px', fontSize: 12, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <Printer size={13} /> Download PDF
                        </button>
                      )}
                      {inv.status === 'draft' && (
                        <button onClick={() => setStatusModal({ invoice: inv, targetStatus: 'submitted' })}
                          style={{ background: B, color: 'white', border: 'none', borderRadius: 6, padding: '6px 12px', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
                          Submit Invoice
                        </button>
                      )}
                      {inv.status === 'submitted' && (
                        <button onClick={() => { setStatusModal({ invoice: inv, targetStatus: 'paid' }); setPaymentForm({ payment_date: localToday(), payment_reference: '' }); }}
                          style={{ background: G, color: 'white', border: 'none', borderRadius: 6, padding: '6px 12px', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
                          Mark as Paid
                        </button>
                      )}
                      {inv.status === 'draft' && (
                        <>
                          <button onClick={() => setStatusModal({ invoice: inv, targetStatus: 'cancelled' })}
                            style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 6, padding: '5px 10px', fontSize: 11, cursor: 'pointer' }}>
                            Cancel
                          </button>
                          <button onClick={() => handleDelete(inv)}
                            style={{ background: '#f9fafb', color: '#6b7280', border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 10px', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Trash2 size={11} /> Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Phase progress bar */}
                  {inv.status !== 'cancelled' && (
                    <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, background: '#f1f5f9', borderRadius: 6, height: 6, overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(inv.cumulative_percentage, 100)}%`, height: '100%', background: inv.status === 'paid' ? G : B, borderRadius: 6, transition: 'width 0.5s' }} />
                      </div>
                      <span style={{ fontSize: 11, color: '#64748b', flexShrink: 0 }}>Cumulative: {inv.cumulative_percentage}%</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Create Invoice Modal ── */}
      {showCreate && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'white', borderRadius: 14, padding: 28, width: '100%', maxWidth: 480 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 800, color: '#1e293b' }}>Raise New Invoice</h3>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 20 }}>{selected?.project_number} — {selected?.project_name}</div>

            <div style={{ background: '#f8fafc', borderRadius: 10, padding: 14, marginBottom: 20, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <div>
                <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Contract Value</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>AED {fmt(baseAmt)}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Already Claimed</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: B }}>{summary ? (100 - remaining).toFixed(2) : 0}%</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Remaining</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: remaining > 0 ? A : G }}>{remaining.toFixed(2)}%</div>
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 6 }}>Claim Percentage *</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="number" min="0.01" max={remaining} step="0.01"
                  value={form.claim_percentage}
                  onChange={e => setForm(f => ({ ...f, claim_percentage: e.target.value }))}
                  placeholder={`Max ${remaining.toFixed(2)}`}
                  style={{ flex: 1, border: `2px solid ${!form.claim_percentage ? '#e2e8f0' : isValidClaim ? '#bbf7d0' : '#fecaca'}`, borderRadius: 8, padding: '10px 14px', fontSize: 20, fontWeight: 800, textAlign: 'center', outline: 'none', color: '#1e293b' }} />
                <span style={{ fontSize: 20, fontWeight: 800, color: '#64748b' }}>%</span>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                {[10, 20, 25, 30, 50, 75, 100].filter(p => p <= remaining + 0.001).map(p => (
                  <button key={p} onClick={() => setForm(f => ({ ...f, claim_percentage: Math.min(p, remaining).toFixed(2) }))}
                    style={{ background: parseFloat(form.claim_percentage) === Math.min(p, remaining) ? G : '#f1f5f9', color: parseFloat(form.claim_percentage) === Math.min(p, remaining) ? 'white' : '#374151', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
                    {p}%
                  </button>
                ))}
              </div>
            </div>

            {claiming > 0 && isValidClaim && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: 14, marginBottom: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase', marginBottom: 2 }}>This Invoice Amount</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: G }}>AED {fmt(thisInvoiceAmt)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase', marginBottom: 2 }}>Cumulative After This</div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: newCumulative >= 100 ? G : B }}>{newCumulative.toFixed(2)}%</div>
                </div>
              </div>
            )}
            {claiming > 0 && !isValidClaim && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 10, marginBottom: 16, fontSize: 12, color: '#dc2626', display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={14} /> Cannot claim {claiming}%. Only {remaining.toFixed(2)}% remaining.
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Invoice Date *</div>
                <input type="date" value={form.invoice_date} onChange={e => setForm(f => ({ ...f, invoice_date: e.target.value }))}
                  style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 7, padding: '8px 10px', fontSize: 13, boxSizing: 'border-box', outline: 'none' }} />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Payment Due Date</div>
                <input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))}
                  style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 7, padding: '8px 10px', fontSize: 13, boxSizing: 'border-box', outline: 'none' }} />
              </div>
            </div>
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Notes (optional)</div>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2}
                placeholder="e.g. 50% completion milestone payment..."
                style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 7, padding: '8px 10px', fontSize: 13, boxSizing: 'border-box', resize: 'vertical', outline: 'none' }} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={handleCreate} disabled={saving || !isValidClaim}
                style={{ flex: 1, background: isValidClaim ? G : '#94a3b8', color: 'white', border: 'none', borderRadius: 8, padding: '11px', fontSize: 14, cursor: isValidClaim ? 'pointer' : 'default', fontWeight: 700 }}>
                {saving ? 'Creating…' : 'Create Invoice'}
              </button>
              <button onClick={() => setShowCreate(false)}
                style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: 8, padding: '11px', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Status Update Modal (Submit / Pay / Cancel) ── */}
      {statusModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 24, width: '100%', maxWidth: 400 }}>
            {statusModal.targetStatus === 'paid' ? (
              <>
                <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Record Payment</h3>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>{statusModal.invoice.invoice_number} · AED {fmt(statusModal.invoice.invoice_amount)}</div>
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Payment Date *</div>
                  <input type="date" value={paymentForm.payment_date} onChange={e => setPaymentForm(f => ({ ...f, payment_date: e.target.value }))}
                    style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 7, padding: '8px 10px', fontSize: 13, boxSizing: 'border-box', outline: 'none' }} />
                </div>
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Payment Reference / Cheque No.</div>
                  <input type="text" value={paymentForm.payment_reference} onChange={e => setPaymentForm(f => ({ ...f, payment_reference: e.target.value }))}
                    placeholder="e.g. CHQ-001234 or TRF-56789"
                    style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 7, padding: '8px 10px', fontSize: 13, boxSizing: 'border-box', outline: 'none' }} />
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={handleStatusUpdate} disabled={saving}
                    style={{ flex: 1, background: G, color: 'white', border: 'none', borderRadius: 7, padding: '10px', fontSize: 14, cursor: 'pointer', fontWeight: 600 }}>
                    {saving ? 'Saving…' : 'Mark as Paid'}
                  </button>
                  <button onClick={() => setStatusModal(null)} style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: 7, padding: '10px', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
                </div>
              </>
            ) : (
              <>
                <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>
                  {statusModal.targetStatus === 'submitted' ? 'Submit Invoice' : 'Cancel Invoice'}
                </h3>
                <div style={{ fontSize: 13, color: '#374151', margin: '12px 0 20px', lineHeight: 1.6 }}>
                  {statusModal.targetStatus === 'submitted'
                    ? `Mark ${statusModal.invoice.invoice_number} as submitted to the client?`
                    : `Cancel ${statusModal.invoice.invoice_number}? The claimed percentage will be freed up for future invoices.`}
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={handleStatusUpdate} disabled={saving}
                    style={{ flex: 1, background: statusModal.targetStatus === 'submitted' ? B : '#dc2626', color: 'white', border: 'none', borderRadius: 7, padding: '10px', fontSize: 14, cursor: 'pointer', fontWeight: 600 }}>
                    {saving ? 'Saving…' : statusModal.targetStatus === 'submitted' ? 'Submit' : 'Cancel Invoice'}
                  </button>
                  <button onClick={() => setStatusModal(null)} style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: 7, padding: '10px', fontSize: 13, cursor: 'pointer' }}>Go Back</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
