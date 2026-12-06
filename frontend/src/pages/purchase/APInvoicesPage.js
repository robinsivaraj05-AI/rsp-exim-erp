import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getSupplierInvoicesAPI, createSupplierInvoiceAPI,
  getSupplierPaymentsAPI, createSupplierPaymentAPI,
  getSuppliersListAPI, getGRNsAPI, getGRNByIdAPI, updateGRNItemsAPI,
  getPurchaseOrdersAPI, getPOReceiptSummaryAPI
} from '../../api/purchase';
import { getProductsAPI } from '../../api/inventory';
import {
  Plus, Search, X, Loader2, FileText, CreditCard, DollarSign,
  Truck, Eye, CheckCircle, Package, Link
} from 'lucide-react';
import toast from 'react-hot-toast';

const INV_STATUS_COLORS = {
  draft: 'badge-gray', posted: 'badge-blue', partial: 'badge-orange',
  paid: 'badge-green', overdue: 'badge-red', disputed: 'badge-red', cancelled: 'badge-gray'
};
const PAY_STATUS_COLORS = { draft: 'badge-gray', posted: 'badge-blue', cleared: 'badge-green', returned: 'badge-red', cancelled: 'badge-gray' };
const GRN_STATUS_COLORS = { draft: 'badge-gray', confirmed: 'badge-green', returned: 'badge-red' };

const EMPTY_INV = {
  po_id: '', supplier_inv_no: '', invoice_date: new Date().toISOString().slice(0, 10),
  due_date: '', supplier_id: '', currency_code: 'AED', exchange_rate: 1, discount_amount: 0, notes: ''
};
const EMPTY_INV_LINE = { item_description: '', quantity: 1, unit_price: 0, discount_pct: 0 };
const EMPTY_PAY = {
  payment_date: new Date().toISOString().slice(0, 10), supplier_id: '', amount: '',
  payment_method: 'bank_transfer', reference_no: '', cheque_no: '', notes: '',
  allocations: [], _invoice_number: '', _invoice_id: null,
};

const QC_CONDITIONS = ['Accepted', 'Rejected', 'Under Inspection', 'Partial Accept'];

export default function APInvoicesPage() {
  const [activeTab, setActiveTab] = useState('grn');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);

  // GRN state
  const [grns, setGRNs] = useState([]);
  const [viewGRN, setViewGRN] = useState(null);
  const [qcLines, setQCLines] = useState([]);
  const [savingQC, setSavingQC] = useState(false);

  // Invoice state
  const [invoices, setInvoices] = useState([]);
  const [invForm, setInvForm] = useState({ ...EMPTY_INV });
  const [invLines, setInvLines] = useState([{ ...EMPTY_INV_LINE }]);
  const [poReceiptSummary, setPoReceiptSummary] = useState(null);
  const [availablePOs, setAvailablePOs] = useState([]);
  const [loadingPO, setLoadingPO] = useState(false);
  const [viewInvoice, setViewInvoice] = useState(null);
  const [viewInvPO, setViewInvPO] = useState(null);

  // Payment state
  const [payments, setPayments] = useState([]);
  const [payForm, setPayForm] = useState({ ...EMPTY_PAY });

  // ── Loaders ─────────────────────────────────────────────────────────────────
  const loadGRNs = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getGRNsAPI({ search, page, limit: 15 });
      setGRNs(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search]);

  const loadInvoices = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getSupplierInvoicesAPI({ search, status: statusFilter, page, limit: 15 });
      setInvoices(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, statusFilter]);

  const loadPayments = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getSupplierPaymentsAPI({ page, limit: 15 });
      setPayments(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    if (activeTab === 'grn') loadGRNs(1);
    else if (activeTab === 'invoices') loadInvoices(1);
    else loadPayments(1);
  }, [activeTab, loadGRNs, loadInvoices, loadPayments]);

  useEffect(() => {
    getSuppliersListAPI().then(r => setSuppliers(r.data.data || [])).catch(() => {});
    getPurchaseOrdersAPI({ limit: 200 }).then(r => {
      const pos = (r.data.data || []).filter(p => !['draft', 'cancelled', 'closed'].includes(p.status));
      setAvailablePOs(pos);
    }).catch(() => {});
    getProductsAPI({ limit: 500, status: 'active' }).then(r => setProducts(r.data.data || [])).catch(() => {});
  }, []);

  // ── GRN handlers ────────────────────────────────────────────────────────────
  const handleViewGRN = async (grn) => {
    try {
      const { data } = await getGRNByIdAPI(grn.id);
      const g = data.data;
      setViewGRN(g);
      setQCLines((g.lines || []).map(l => ({
        id: l.id,
        item_description: l.item_description,
        item_code: l.item_code,
        product_id: l.product_id || '',
        quantity_ordered: parseFloat(l.quantity_ordered),
        quantity_received: parseFloat(l.quantity_received),
        quantity_rejected: parseFloat(l.quantity_rejected || 0),
        unit_price: parseFloat(l.unit_price || 0),
        batch_number: l.batch_number || '',
        condition_notes: l.condition_notes || '',
      })));
      setModal('view_grn');
    } catch { toast.error('Failed to load GRN details'); }
  };

  const handleSaveQC = async (e) => {
    e.preventDefault();
    setSavingQC(true);
    try {
      await updateGRNItemsAPI(viewGRN.id, { lines: qcLines });
      toast.success('QC status saved and inventory updated');
      setModal(null);
      loadGRNs(pagination.page || 1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to update QC status'); }
    setSavingQC(false);
  };

  // ── Invoice handlers ─────────────────────────────────────────────────────────
  const handlePOSelect = async (poId) => {
    setInvForm(p => ({ ...p, po_id: poId, supplier_id: '', currency_code: 'AED' }));
    setPoReceiptSummary(null);
    setInvLines([{ ...EMPTY_INV_LINE }]);
    if (!poId) return;
    setLoadingPO(true);
    try {
      const { data } = await getPOReceiptSummaryAPI(poId);
      const summary = data.data;
      setPoReceiptSummary(summary);
      setInvForm(p => ({ ...p, supplier_id: String(summary.po.supplier_id), currency_code: summary.po.currency_code || 'AED' }));
      const prefilledLines = (summary.lines || [])
        .filter(l => parseFloat(l.qty_received) > 0)
        .map(l => ({
          item_description: l.item_description,
          quantity: parseFloat(l.qty_accepted) > 0 ? parseFloat(l.qty_accepted) : parseFloat(l.qty_received),
          unit_price: parseFloat(l.unit_price || 0),
          discount_pct: 0,
        }));
      setInvLines(prefilledLines.length ? prefilledLines : [{ ...EMPTY_INV_LINE }]);
    } catch { toast.error('Failed to load PO receipt details'); }
    setLoadingPO(false);
  };

  const handleSupplierChange = (supplierId) => {
    const sup = suppliers.find(s => s.id === parseInt(supplierId));
    if (sup && invForm.invoice_date) {
      const d = new Date(invForm.invoice_date);
      d.setDate(d.getDate() + (sup.payment_terms || 30));
      setInvForm(p => ({ ...p, supplier_id: supplierId, currency_code: sup.currency_code || 'AED', due_date: d.toISOString().slice(0, 10) }));
    } else {
      setInvForm(p => ({ ...p, supplier_id: supplierId }));
    }
  };

  const lineSubtotal = (l) => parseFloat(l.quantity || 0) * parseFloat(l.unit_price || 0) * (1 - parseFloat(l.discount_pct || 0) / 100);
  const invSubtotal = invLines.reduce((s, l) => s + lineSubtotal(l), 0);
  const invTotal = invSubtotal - parseFloat(invForm.discount_amount || 0);

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    if (!invForm.supplier_id || !invForm.supplier_inv_no) return toast.error('Supplier and invoice number are required');
    if (!invLines.some(l => l.item_description)) return toast.error('Add at least one line item');
    setSaving(true);
    try {
      const { data } = await createSupplierInvoiceAPI({ ...invForm, lines: invLines });
      toast.success(`Invoice ${data.data?.invoice_number || ''} posted`);
      setModal(null);
      loadInvoices(1);
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to post invoice'); }
    setSaving(false);
  };

  const handleViewInvoice = async (inv) => {
    setViewInvoice(inv);
    setViewInvPO(null);
    if (inv.po_id) {
      try {
        const { data } = await getPOReceiptSummaryAPI(inv.po_id);
        setViewInvPO(data.data);
      } catch {}
    }
    setModal('view_invoice');
  };

  // ── Payment handlers ─────────────────────────────────────────────────────────
  const handlePayInvoice = (inv) => {
    const balanceDue = parseFloat(inv.balance_due || 0);
    setPayForm({
      payment_date: new Date().toISOString().slice(0, 10),
      supplier_id: String(inv.supplier_id),
      amount: balanceDue.toFixed(2),
      payment_method: 'bank_transfer',
      reference_no: inv.invoice_number,
      cheque_no: '',
      notes: `Payment for invoice ${inv.invoice_number} (${inv.supplier_inv_no})`,
      allocations: balanceDue > 0 ? [{ invoice_id: inv.id, amount: balanceDue }] : [],
      _invoice_number: inv.invoice_number,
      _invoice_id: inv.id,
    });
    setModal('create_pay');
  };

  const handleCreatePayment = async (e) => {
    e.preventDefault();
    if (!payForm.supplier_id || !payForm.amount) return toast.error('Supplier and amount are required');
    setSaving(true);
    try {
      const { allocations, _invoice_number, _invoice_id, ...payload } = payForm;
      const { data } = await createSupplierPaymentAPI({ ...payload, allocations });
      toast.success(`Payment ${data.data?.payment_number || ''} recorded`);
      setModal(null);
      loadPayments(1);
      loadInvoices(1); // refresh invoice statuses after payment
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to record payment'); }
    setSaving(false);
  };

  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
  const totalOutstanding = invoices.reduce((s, i) => s + parseFloat(i.balance_due || 0), 0);
  const overdueInvoices = invoices.filter(i => i.status === 'overdue' || (new Date(i.due_date) < new Date() && !['paid','cancelled'].includes(i.status)));

  const openNewInvoice = () => {
    setInvForm({ ...EMPTY_INV, invoice_date: new Date().toISOString().slice(0, 10) });
    setInvLines([{ ...EMPTY_INV_LINE }]);
    setPoReceiptSummary(null);
    setModal('create_inv');
  };

  const handleCreateInvoiceFromGRN = async (grn) => {
    setInvForm({ ...EMPTY_INV, invoice_date: new Date().toISOString().slice(0, 10), po_id: String(grn.po_id || '') });
    setInvLines([{ ...EMPTY_INV_LINE }]);
    setPoReceiptSummary(null);
    setModal('create_inv');
    if (grn.po_id) {
      setLoadingPO(true);
      try {
        const { data } = await getPOReceiptSummaryAPI(grn.po_id);
        const summary = data.data;
        setPoReceiptSummary(summary);
        setInvForm(p => ({ ...p, supplier_id: String(summary.po.supplier_id), currency_code: summary.po.currency_code || 'AED' }));
        const lines = (summary.lines || [])
          .filter(l => parseFloat(l.qty_received) > 0)
          .map(l => ({
            item_description: l.item_description,
            quantity: parseFloat(l.qty_accepted) > 0 ? parseFloat(l.qty_accepted) : parseFloat(l.qty_received),
            unit_price: parseFloat(l.unit_price || 0),
            discount_pct: 0,
          }));
        setInvLines(lines.length ? lines : [{ ...EMPTY_INV_LINE }]);
      } catch {}
      setLoadingPO(false);
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <AppLayout title="GRN & Invoice">
      <div className="page-header">
        <div>
          <h1 className="page-title">GRN & Accounts Payable</h1>
          <p className="page-subtitle">Manage goods receipt quality inspection, supplier invoices and payments</p>
        </div>
        <button className="btn btn-primary" onClick={() => {
          if (activeTab === 'grn') return;
          if (activeTab === 'invoices') openNewInvoice();
          else { setPayForm({ ...EMPTY_PAY, payment_date: new Date().toISOString().slice(0, 10) }); setModal('create_pay'); }
        }} style={{ display: activeTab === 'grn' ? 'none' : undefined }}>
          <Plus size={16} /> {activeTab === 'invoices' ? 'New Invoice' : 'New Payment'}
        </button>
      </div>

      {/* Stats */}
      {(() => {
        const statCards = activeTab === 'grn' ? [
          { label: 'Total GRNs', val: pagination.total || grns.length, color: '#374151' },
          { label: 'Confirmed', val: grns.filter(g => g.status === 'confirmed').length, color: '#15803d' },
          { label: 'Draft', val: grns.filter(g => g.status === 'draft').length, color: '#d97706' },
          { label: 'Returned', val: grns.filter(g => g.status === 'returned').length, color: '#dc2626' },
        ] : activeTab === 'invoices' ? [
          { label: 'Total Invoices', val: invoices.length, color: '#374151' },
          { label: 'Outstanding', val: `AED ${fmtAED(totalOutstanding)}`, color: '#2563eb', small: true },
          { label: 'Overdue', val: overdueInvoices.length, color: '#dc2626' },
          { label: 'Paid This Month', val: invoices.filter(i => i.status === 'paid').length, color: '#15803d' },
        ] : [
          { label: 'Total Payments', val: payments.length, color: '#374151' },
          { label: 'Total Paid', val: `AED ${fmtAED(payments.reduce((s, p) => s + parseFloat(p.amount || 0), 0))}`, color: '#15803d', small: true },
          { label: 'This Month', val: payments.filter(p => new Date(p.payment_date).getMonth() === new Date().getMonth()).length, color: '#2563eb' },
          { label: 'Bank Transfer', val: payments.filter(p => p.payment_method === 'bank_transfer').length, color: '#6b7280' },
        ];
        return (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
            {statCards.map(card => (
              <div key={card.label} className="stat-card" style={{ padding: '14px 18px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{card.label}</div>
                <div style={{ fontSize: card.small ? '14px' : '22px', fontWeight: 800, color: card.color, marginTop: '4px' }}>{card.val}</div>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '2px solid #e5e7eb', marginBottom: '16px' }}>
        {[['grn', 'Goods Receipts (GRN)', Truck], ['invoices', 'Invoices', FileText], ['payments', 'Payments', CreditCard]].map(([t, l, Icon]) => (
          <button key={t} onClick={() => { setActiveTab(t); setSearch(''); setStatusFilter(''); }}
            style={{ padding: '10px 20px', fontSize: '13px', fontWeight: activeTab === t ? 700 : 400, color: activeTab === t ? '#15803d' : '#6b7280', background: 'none', border: 'none', borderBottom: activeTab === t ? '2px solid #15803d' : '2px solid transparent', cursor: 'pointer', marginBottom: '-2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Icon size={14} />{l}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder={activeTab === 'grn' ? 'Search GRN number, supplier...' : activeTab === 'invoices' ? 'Search invoice number, supplier...' : 'Search payment...'} value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          {activeTab === 'invoices' && (
            <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              {['draft','posted','partial','paid','overdue','disputed','cancelled'].map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* ── GRN TABLE ─────────────────────────────────────────────────────────── */}
      {activeTab === 'grn' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
          ) : !grns.length ? (
            <div style={{ textAlign: 'center', padding: '60px', color: '#9ca3af' }}>
              <Truck size={48} style={{ margin: '0 auto 16px', display: 'block', opacity: 0.3 }} />
              <div style={{ fontWeight: 700, fontSize: 15, color: '#475569', marginBottom: 6 }}>No goods receipts yet</div>
              <div style={{ fontSize: 13, color: '#94a3b8' }}>GRNs are created from approved Purchase Orders in the Purchase Requests page.</div>
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>GRN Number</th><th>Date</th><th>PO Number</th><th>Supplier</th><th>Delivery Note</th><th>Received By</th><th>Total Value</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {grns.map(g => (
                    <tr key={g.id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px' }}>{g.grn_number}</span></td>
                      <td style={{ fontSize: '12px' }}>{g.grn_date?.slice(0, 10)}</td>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', color: '#2563eb' }}>{g.po_number}</span></td>
                      <td style={{ fontSize: '13px', fontWeight: 500 }}>{g.supplier_name}</td>
                      <td style={{ fontSize: '12px', color: '#6b7280' }}>{g.delivery_note || '—'}</td>
                      <td style={{ fontSize: '12px' }}>{g.received_by_name}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>AED {fmtAED(g.total_received)}</td>
                      <td><span className={`badge ${GRN_STATUS_COLORS[g.status] || 'badge-gray'}`}>{g.status}</span></td>
                      <td>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '11px' }} onClick={() => handleViewGRN(g)}>
                            <Eye size={12} /> View & Update
                          </button>
                          {g.status === 'confirmed' && (
                            <button
                              style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '11px', padding: '5px 10px', background: '#1d4ed8', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}
                              onClick={() => { setActiveTab('invoices'); setTimeout(() => handleCreateInvoiceFromGRN(g), 50); }}>
                              <FileText size={11} /> Create Invoice
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── INVOICES TABLE ────────────────────────────────────────────────────── */}
      {activeTab === 'invoices' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
          ) : !invoices.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><FileText size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No invoices found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Invoice #</th><th>Supplier Inv #</th><th>PO Number</th><th>Supplier</th><th>Date</th><th>Due Date</th><th>Total</th><th>Balance</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {invoices.map(inv => {
                    const isOverdue = new Date(inv.due_date) < new Date() && !['paid','cancelled'].includes(inv.status);
                    return (
                      <tr key={inv.id} style={{ background: isOverdue ? '#fff7f7' : 'white' }}>
                        <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px' }}>{inv.invoice_number}</span></td>
                        <td style={{ fontSize: '12px', color: '#6b7280' }}>{inv.supplier_inv_no}</td>
                        <td><span style={{ fontFamily: 'monospace', fontSize: '12px', color: '#2563eb' }}>{inv.po_number || '—'}</span></td>
                        <td style={{ fontSize: '13px', fontWeight: 500 }}>{inv.supplier_name}</td>
                        <td style={{ fontSize: '12px' }}>{inv.invoice_date?.slice(0, 10)}</td>
                        <td style={{ fontSize: '12px', color: isOverdue ? '#dc2626' : '#374151', fontWeight: isOverdue ? 700 : 400 }}>{inv.due_date?.slice(0, 10)} {isOverdue && '⚠'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(inv.total_amount)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: parseFloat(inv.balance_due) > 0 ? '#dc2626' : '#15803d' }}>{fmtAED(inv.balance_due)}</td>
                        <td><span className={`badge ${INV_STATUS_COLORS[inv.status] || 'badge-gray'}`}>{inv.status}</span></td>
                        <td>
                          <div style={{ display: 'flex', gap: 5 }}>
                            <button className="btn btn-secondary btn-sm btn-icon" title="View details" onClick={() => handleViewInvoice(inv)}>
                              <Eye size={12} />
                            </button>
                            {parseFloat(inv.balance_due) > 0 && !['paid','cancelled'].includes(inv.status) && (
                              <button className="btn btn-sm" title="Convert to Payment"
                                style={{ background: '#15803d', color: 'white', border: 'none', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: '11px', display: 'flex', alignItems: 'center', gap: 4 }}
                                onClick={() => handlePayInvoice(inv)}>
                                <DollarSign size={11} /> Pay
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── PAYMENTS TABLE ────────────────────────────────────────────────────── */}
      {activeTab === 'payments' && (
        <div className="card">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
          ) : !payments.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><CreditCard size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No payments found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Payment #</th><th>Date</th><th>Supplier</th><th>Linked Invoice(s)</th><th>Method</th><th>Reference</th><th>Amount</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {payments.map(p => (
                    <tr key={p.id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12.5px' }}>{p.payment_number}</span></td>
                      <td style={{ fontSize: '12px' }}>{p.payment_date?.slice(0, 10)}</td>
                      <td style={{ fontSize: '13px', fontWeight: 500 }}>{p.supplier_name}</td>
                      <td style={{ fontSize: '12px' }}>
                        {p.linked_invoices ? (
                          <span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: 20, fontFamily: 'monospace', fontSize: '11px', fontWeight: 700 }}>
                            {p.linked_invoices}
                          </span>
                        ) : <span style={{ color: '#9ca3af' }}>—</span>}
                      </td>
                      <td><span className="badge badge-gray">{p.payment_method?.replace('_', ' ')}</span></td>
                      <td style={{ fontSize: '12px', color: '#6b7280' }}>{p.reference_no || p.cheque_no || '—'}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '13px', fontWeight: 700 }}>AED {fmtAED(p.amount)}</td>
                      <td><span className={`badge ${PAY_STATUS_COLORS[p.status] || 'badge-gray'}`}>{p.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ══ GRN VIEW / QC UPDATE MODAL ════════════════════════════════════════════ */}
      {modal === 'view_grn' && viewGRN && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '900px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="card-title">{viewGRN.grn_number}</span>
                  <span className={`badge ${GRN_STATUS_COLORS[viewGRN.status] || 'badge-gray'}`}>{viewGRN.status}</span>
                </div>
                <div style={{ fontSize: '12px', color: '#6b7280', marginTop: 2 }}>
                  {viewGRN.grn_date?.slice(0,10)} · PO: <strong>{viewGRN.po_number}</strong> · Supplier: <strong>{viewGRN.supplier_name}</strong>
                </div>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSaveQC} style={{ padding: '20px' }}>

              {/* GRN meta */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '20px', background: '#f8fafc', padding: '12px 16px', borderRadius: 8, fontSize: '12px' }}>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Receipt Date</span>{viewGRN.grn_date?.slice(0,10)}</div>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Delivery Note</span>{viewGRN.delivery_note || '—'}</div>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Invoice Ref</span>{viewGRN.invoice_ref || '—'}</div>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Received By</span>{viewGRN.received_by_name}</div>
              </div>

              {/* Info banner */}
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: '12px', color: '#1d4ed8', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Package size={14} style={{ flexShrink: 0 }} />
                Update the <strong>Qty Rejected</strong> after quality inspection, and set the condition status for each item. Click "Save QC Status" when done.
              </div>

              {/* Items QC table */}
              <div style={{ overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 8, marginBottom: 20 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: 1000 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e5e7eb' }}>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600 }}>Item Description</th>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600, width: 180 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Link size={11} />Link to Product</span>
                      </th>
                      <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Ordered</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Received</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 90 }}>Rejected (QC)</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Accepted</th>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600, width: 140 }}>QC Status</th>
                      <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600, width: 85 }}>Batch #</th>
                    </tr>
                  </thead>
                  <tbody>
                    {qcLines.map((l, i) => {
                      const accepted = l.quantity_received - (parseFloat(l.quantity_rejected) || 0);
                      const hasIssue = parseFloat(l.quantity_rejected) > 0;
                      const isNewlyLinked = l.product_id && !l._wasLinked;
                      return (
                        <tr key={l.id} style={{ borderTop: i > 0 ? '1px solid #f1f5f9' : 'none', background: hasIssue ? '#fffbeb' : 'white' }}>
                          <td style={{ padding: '8px 10px', fontWeight: 500 }}>
                            {l.item_description}
                            {l.item_code && <div style={{ fontSize: '10px', color: '#9ca3af', marginTop: 2 }}>{l.item_code}</div>}
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <select className="form-input"
                              style={{ padding: '4px 7px', fontSize: '11px', width: '168px', borderColor: isNewlyLinked ? '#15803d' : (l.product_id ? '#93c5fd' : undefined), background: l.product_id ? '#f0fdf4' : 'white' }}
                              value={l.product_id || ''}
                              onChange={e => setQCLines(p => p.map((x, idx) => idx === i ? { ...x, product_id: e.target.value } : x))}>
                              <option value="">— not linked —</option>
                              {products.map(p => <option key={p.id} value={p.id}>{p.product_code} · {p.product_name}</option>)}
                            </select>
                            {l.product_id && <div style={{ fontSize: '10px', color: '#15803d', marginTop: 2, fontWeight: 600 }}>✓ Will update inventory</div>}
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{parseFloat(l.quantity_ordered).toFixed(2)}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', color: '#15803d', fontWeight: 600 }}>{parseFloat(l.quantity_received).toFixed(2)}</td>
                          <td style={{ padding: '5px 8px' }}>
                            <input type="number" className="form-input" min="0" max={l.quantity_received} step="0.001"
                              style={{ padding: '4px 7px', fontSize: '12px', textAlign: 'right', width: '75px', borderColor: hasIssue ? '#f59e0b' : undefined }}
                              value={l.quantity_rejected}
                              onChange={e => setQCLines(p => p.map((x, idx) => idx === i ? { ...x, quantity_rejected: e.target.value } : x))} />
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: accepted < l.quantity_ordered ? '#d97706' : '#15803d' }}>
                            {accepted.toFixed(2)}
                          </td>
                          <td style={{ padding: '5px 8px' }}>
                            <select className="form-input" style={{ padding: '4px 7px', fontSize: '11px', width: '128px' }}
                              value={l.condition_notes || ''}
                              onChange={e => setQCLines(p => p.map((x, idx) => idx === i ? { ...x, condition_notes: e.target.value } : x))}>
                              <option value="">Select status...</option>
                              {QC_CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </td>
                          <td style={{ padding: '8px 10px', fontSize: '11px', color: '#6b7280' }}>{l.batch_number || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f8fafc' }}>
                      <td colSpan={3} style={{ padding: '8px 10px', fontWeight: 700, fontSize: '12px' }}>Totals</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#15803d', fontSize: '12px' }}>
                        {qcLines.reduce((s, l) => s + parseFloat(l.quantity_received || 0), 0).toFixed(2)}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#d97706', fontSize: '12px' }}>
                        {qcLines.reduce((s, l) => s + parseFloat(l.quantity_rejected || 0), 0).toFixed(2)}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#15803d', fontSize: '12px' }}>
                        {qcLines.reduce((s, l) => s + (parseFloat(l.quantity_received || 0) - parseFloat(l.quantity_rejected || 0)), 0).toFixed(2)}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Receipt value summary */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 16px', fontSize: '13px', color: '#15803d', fontWeight: 600 }}>
                  Net Accepted Value: AED {qcLines.reduce((s, l) => s + (parseFloat(l.quantity_received || 0) - parseFloat(l.quantity_rejected || 0)) * parseFloat(l.unit_price || 0), 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Close</button>
                <button type="submit" className="btn btn-primary" disabled={savingQC}>
                  {savingQC ? <><Loader2 size={14} /> Saving...</> : <><CheckCircle size={14} /> Save QC Status</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ CREATE INVOICE MODAL ══════════════════════════════════════════════════ */}
      {modal === 'create_inv' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '860px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">New Supplier Invoice</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateInvoice} style={{ padding: '20px' }}>

              {/* PO Selection */}
              <div style={{ background: '#f8fafc', border: '1px solid #e5e7eb', borderRadius: 8, padding: '14px 16px', marginBottom: 20 }}>
                <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: '#374151', marginBottom: 10 }}>
                  Link to Purchase Order <span style={{ fontWeight: 400, textTransform: 'none', color: '#9ca3af' }}>(recommended)</span>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <select className="form-input" style={{ flex: 1 }} value={invForm.po_id}
                    onChange={e => handlePOSelect(e.target.value)}>
                    <option value="">Select a Purchase Order...</option>
                    {availablePOs.map(p => (
                      <option key={p.id} value={p.id}>{p.po_number} — {p.supplier_name} ({p.status})</option>
                    ))}
                  </select>
                  {loadingPO && <div className="spinner" style={{ width: 18, height: 18, flexShrink: 0 }} />}
                </div>

                {/* Receipt Summary */}
                {poReceiptSummary && (
                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#374151', marginBottom: 8, textTransform: 'uppercase' }}>
                      Receipt Status for {poReceiptSummary.po.po_number}
                    </div>
                    <div style={{ overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 7 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', minWidth: 600 }}>
                        <thead>
                          <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e5e7eb' }}>
                            <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600 }}>Item</th>
                            <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Ordered</th>
                            <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Received</th>
                            <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Rejected</th>
                            <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Accepted</th>
                            <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Pending</th>
                            <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, width: 85 }}>Unit Price</th>
                            <th style={{ padding: '7px 10px', textAlign: 'center', fontWeight: 600, width: 100 }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {poReceiptSummary.lines.map((l, i) => {
                            const accepted = parseFloat(l.qty_accepted || 0);
                            const ordered = parseFloat(l.qty_ordered || 0);
                            const received = parseFloat(l.qty_received || 0);
                            const pending = parseFloat(l.qty_pending || 0);
                            const receiptPct = ordered > 0 ? Math.round((received / ordered) * 100) : 0;
                            return (
                              <tr key={i} style={{ borderTop: i > 0 ? '1px solid #f1f5f9' : 'none' }}>
                                <td style={{ padding: '7px 10px', fontWeight: 500 }}>
                                  {l.item_description}
                                  {l.item_code && <div style={{ fontSize: '10px', color: '#9ca3af' }}>{l.item_code}</div>}
                                </td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{parseFloat(l.qty_ordered).toFixed(2)}</td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace', color: '#15803d' }}>{parseFloat(l.qty_received).toFixed(2)}</td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace', color: parseFloat(l.qty_rejected) > 0 ? '#dc2626' : '#9ca3af' }}>{parseFloat(l.qty_rejected).toFixed(2)}</td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#15803d' }}>{accepted.toFixed(2)}</td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace', color: pending > 0 ? '#d97706' : '#9ca3af' }}>{pending.toFixed(2)}</td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{fmtAED(l.unit_price)}</td>
                                <td style={{ padding: '7px 10px', textAlign: 'center' }}>
                                  <span className={`badge ${received === 0 ? 'badge-gray' : pending > 0 ? 'badge-orange' : 'badge-green'}`} style={{ fontSize: '10px' }}>
                                    {received === 0 ? 'Not Received' : pending > 0 ? `Partial (${receiptPct}%)` : 'Fully Received'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {poReceiptSummary.grns?.length > 0 && (
                      <div style={{ marginTop: 8, fontSize: '11px', color: '#6b7280' }}>
                        Linked GRNs: {poReceiptSummary.grns.map(g => <span key={g.id} style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: 4, marginLeft: 4 }}>{g.grn_number} ({g.grn_date?.slice(0,10)})</span>)}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Invoice header */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Supplier</label>
                  <select className="form-input" value={invForm.supplier_id} onChange={e => handleSupplierChange(e.target.value)} required>
                    <option value="">Select supplier...</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Supplier Invoice #</label>
                  <input className="form-input" value={invForm.supplier_inv_no} onChange={e => setInvForm(p => ({ ...p, supplier_inv_no: e.target.value }))} placeholder="Supplier's invoice number" required />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Invoice Date</label>
                  <input className="form-input" type="date" value={invForm.invoice_date} onChange={e => setInvForm(p => ({ ...p, invoice_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Due Date</label>
                  <input className="form-input" type="date" value={invForm.due_date} onChange={e => setInvForm(p => ({ ...p, due_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Currency</label>
                  <select className="form-input" value={invForm.currency_code} onChange={e => setInvForm(p => ({ ...p, currency_code: e.target.value }))}>
                    {['AED','USD','EUR','GBP','INR','CNY'].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Discount Amount</label>
                  <input className="form-input" type="number" min="0" step="0.01" value={invForm.discount_amount} onChange={e => setInvForm(p => ({ ...p, discount_amount: e.target.value }))} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <input className="form-input" value={invForm.notes} onChange={e => setInvForm(p => ({ ...p, notes: e.target.value }))} placeholder="Notes about this invoice..." />
                </div>
              </div>

              {/* Invoice Lines */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>Invoice Lines</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setInvLines(p => [...p, { ...EMPTY_INV_LINE }])}><Plus size={12} /> Add Line</button>
                </div>
                <div style={{ background: '#f8fafc', borderRadius: '8px', overflow: 'auto', border: '1px solid #e5e7eb' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: 580 }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9' }}>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>#</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Description *</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: 70 }}>Qty</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: 90 }}>Unit Price</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: 60 }}>Disc%</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right', width: 100 }}>Subtotal</th>
                        <th style={{ padding: '8px 4px', width: '28px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {invLines.map((l, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '6px 10px', color: '#9ca3af' }}>{i + 1}</td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" style={{ padding: '5px 8px', fontSize: '12px' }} value={l.item_description} onChange={e => setInvLines(p => p.map((x, idx) => idx === i ? { ...x, item_description: e.target.value } : x))} placeholder="Item description" required />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0.001" step="0.001" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '65px' }} value={l.quantity} onChange={e => setInvLines(p => p.map((x, idx) => idx === i ? { ...x, quantity: e.target.value } : x))} />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0" step="0.0001" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '80px' }} value={l.unit_price} onChange={e => setInvLines(p => p.map((x, idx) => idx === i ? { ...x, unit_price: e.target.value } : x))} />
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            <input className="form-input" type="number" min="0" max="100" step="0.01" style={{ padding: '5px 8px', fontSize: '12px', textAlign: 'right', width: '55px' }} value={l.discount_pct} onChange={e => setInvLines(p => p.map((x, idx) => idx === i ? { ...x, discount_pct: e.target.value } : x))} />
                          </td>
                          <td style={{ padding: '6px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{lineSubtotal(l).toLocaleString('en-AE', { minimumFractionDigits: 2 })}</td>
                          <td style={{ padding: '4px 4px' }}>
                            {invLines.length > 1 && <button type="button" onClick={() => setInvLines(p => p.filter((_, idx) => idx !== i))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: '4px' }}><X size={12} /></button>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                  <div style={{ width: '240px', background: '#f8fafc', borderRadius: '8px', padding: '12px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                      <span style={{ color: '#6b7280' }}>Subtotal</span>
                      <span style={{ fontFamily: 'monospace' }}>{invSubtotal.toLocaleString('en-AE', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                      <span style={{ color: '#6b7280' }}>Discount</span>
                      <span style={{ fontFamily: 'monospace' }}>-{parseFloat(invForm.discount_amount || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div style={{ borderTop: '1px solid #d1d5db', marginTop: '8px', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                      <span>Total ({invForm.currency_code})</span>
                      <span style={{ fontFamily: 'monospace', color: '#dc2626', fontSize: '14px' }}>{invTotal.toLocaleString('en-AE', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Posting...</> : 'Post Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ VIEW INVOICE MODAL ════════════════════════════════════════════════════ */}
      {modal === 'view_invoice' && viewInvoice && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '860px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="card-title">{viewInvoice.invoice_number}</span>
                  <span className={`badge ${INV_STATUS_COLORS[viewInvoice.status] || 'badge-gray'}`}>{viewInvoice.status}</span>
                </div>
                <div style={{ fontSize: '12px', color: '#6b7280', marginTop: 2 }}>
                  Supplier Invoice: <strong>{viewInvoice.supplier_inv_no}</strong> · {viewInvoice.supplier_name}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <div style={{ padding: '20px' }}>

              {/* Invoice meta */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', marginBottom: '20px', background: '#f8fafc', borderRadius: 8, padding: '14px 16px', fontSize: '13px' }}>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Invoice Date</span>{viewInvoice.invoice_date?.slice(0,10)}</div>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Due Date</span><span style={{ color: viewInvoice.status === 'overdue' ? '#dc2626' : 'inherit', fontWeight: viewInvoice.status === 'overdue' ? 700 : 400 }}>{viewInvoice.due_date?.slice(0,10)}</span></div>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Total Amount</span><span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#dc2626' }}>AED {fmtAED(viewInvoice.total_amount)}</span></div>
                <div><span style={{ color: '#6b7280', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>Balance Due</span><span style={{ fontFamily: 'monospace', fontWeight: 700, color: parseFloat(viewInvoice.balance_due) > 0 ? '#dc2626' : '#15803d' }}>AED {fmtAED(viewInvoice.balance_due)}</span></div>
              </div>

              {/* PO Receipt Summary */}
              {viewInvPO && (
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: '#374151', marginBottom: 10 }}>
                    Purchase Order: {viewInvPO.po.po_number} — Receipt Summary
                  </div>
                  <div style={{ overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 8 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', minWidth: 700 }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e5e7eb' }}>
                          <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 600 }}>Material / Item</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 80 }}>PO Qty</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 85 }}>Received</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 75 }}>Rejected</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 80 }}>Accepted</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 80 }}>Pending</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 95 }}>Unit Price</th>
                          <th style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, width: 100 }}>Net Value</th>
                          <th style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 600, width: 110 }}>Receipt Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {viewInvPO.lines.map((l, i) => {
                          const accepted = parseFloat(l.qty_accepted || 0);
                          const ordered = parseFloat(l.qty_ordered || 0);
                          const received = parseFloat(l.qty_received || 0);
                          const pending = parseFloat(l.qty_pending || 0);
                          const netVal = accepted * parseFloat(l.unit_price || 0);
                          return (
                            <tr key={i} style={{ borderTop: i > 0 ? '1px solid #f1f5f9' : 'none' }}>
                              <td style={{ padding: '9px 10px', fontWeight: 500 }}>
                                {l.item_description}
                                {l.item_code && <div style={{ fontSize: '10px', color: '#9ca3af' }}>{l.item_code}</div>}
                                {l.notes && <div style={{ fontSize: '10px', color: '#6b7280', marginTop: 2, fontStyle: 'italic' }}>{l.notes}</div>}
                              </td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{ordered.toFixed(2)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', color: '#15803d' }}>{received.toFixed(2)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', color: parseFloat(l.qty_rejected) > 0 ? '#dc2626' : '#9ca3af' }}>{parseFloat(l.qty_rejected).toFixed(2)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#15803d' }}>{accepted.toFixed(2)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', color: pending > 0 ? '#d97706' : '#9ca3af' }}>{pending.toFixed(2)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace' }}>{fmtAED(l.unit_price)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{fmtAED(netVal)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'center' }}>
                                {received === 0
                                  ? <span className="badge badge-gray" style={{ fontSize: '10px' }}>Not Received</span>
                                  : parseFloat(l.qty_rejected) > 0 && accepted === 0
                                    ? <span className="badge badge-red" style={{ fontSize: '10px' }}>Fully Rejected</span>
                                    : pending > 0
                                      ? <span className="badge badge-orange" style={{ fontSize: '10px' }}>Partially Received</span>
                                      : parseFloat(l.qty_rejected) > 0
                                        ? <span className="badge badge-yellow" style={{ fontSize: '10px' }}>Partial Accept</span>
                                        : <span className="badge badge-green" style={{ fontSize: '10px' }}>Fully Received</span>
                                }
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f8fafc' }}>
                          <td style={{ padding: '9px 10px', fontWeight: 700, fontSize: '12px' }}>Total</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, fontSize: '12px' }}>{viewInvPO.lines.reduce((s, l) => s + parseFloat(l.qty_ordered || 0), 0).toFixed(2)}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#15803d', fontSize: '12px' }}>{viewInvPO.lines.reduce((s, l) => s + parseFloat(l.qty_received || 0), 0).toFixed(2)}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#dc2626', fontSize: '12px' }}>{viewInvPO.lines.reduce((s, l) => s + parseFloat(l.qty_rejected || 0), 0).toFixed(2)}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#15803d', fontSize: '12px' }}>{viewInvPO.lines.reduce((s, l) => s + parseFloat(l.qty_accepted || 0), 0).toFixed(2)}</td>
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#d97706', fontSize: '12px' }}>{viewInvPO.lines.reduce((s, l) => s + parseFloat(l.qty_pending || 0), 0).toFixed(2)}</td>
                          <td />
                          <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, fontSize: '13px', color: '#15803d' }}>
                            AED {fmtAED(viewInvPO.lines.reduce((s, l) => s + parseFloat(l.qty_accepted || 0) * parseFloat(l.unit_price || 0), 0))}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  {viewInvPO.grns?.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: '12px', color: '#6b7280' }}>
                      <span>GRNs linked to this PO:</span>
                      {viewInvPO.grns.map(g => (
                        <span key={g.id} style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#15803d', padding: '2px 8px', borderRadius: 20, fontSize: '11px', fontWeight: 600 }}>
                          {g.grn_number} · {g.grn_date?.slice(0,10)} · <span className={`badge ${GRN_STATUS_COLORS[g.status]}`} style={{ fontSize: '10px' }}>{g.status}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!viewInvPO && (
                <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, marginBottom: 20, fontSize: '13px', color: '#6b7280' }}>
                  This invoice is not linked to a Purchase Order.
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  {parseFloat(viewInvoice.balance_due) > 0 && !['paid','cancelled'].includes(viewInvoice.status) && (
                    <div style={{ background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 8, padding: '8px 14px', fontSize: '13px', color: '#92400e', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <DollarSign size={14} />
                      Outstanding balance: <strong>AED {fmtAED(viewInvoice.balance_due)}</strong>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button className="btn btn-secondary" onClick={() => setModal(null)}>Close</button>
                  {parseFloat(viewInvoice.balance_due) > 0 && !['paid','cancelled'].includes(viewInvoice.status) && (
                    <button className="btn btn-primary" style={{ background: '#15803d', display: 'flex', alignItems: 'center', gap: 6 }}
                      onClick={() => { setModal(null); setTimeout(() => handlePayInvoice(viewInvoice), 50); }}>
                      <DollarSign size={14} /> Convert to Payment
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ CREATE PAYMENT MODAL ══════════════════════════════════════════════════ */}
      {modal === 'create_pay' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '480px' }}>
            <div className="card-header">
              <span className="card-title">Record Supplier Payment</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreatePayment} style={{ padding: '20px' }}>
              {/* Linked invoice banner */}
              {payForm._invoice_number && (
                <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: '13px', color: '#1d4ed8', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Link size={14} style={{ flexShrink: 0 }} />
                  This payment will be allocated to invoice <strong>{payForm._invoice_number}</strong> and mark it as paid.
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">Payment Date</label>
                  <input className="form-input" type="date" value={payForm.payment_date} onChange={e => setPayForm(p => ({ ...p, payment_date: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Supplier</label>
                  <select className="form-input" value={payForm.supplier_id} onChange={e => setPayForm(p => ({ ...p, supplier_id: e.target.value }))} required>
                    <option value="">Select supplier...</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Amount (AED)</label>
                  <input className="form-input" type="number" min="0.01" step="0.01" value={payForm.amount} onChange={e => setPayForm(p => ({ ...p, amount: e.target.value }))} required placeholder="0.00" />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Method</label>
                  <select className="form-input" value={payForm.payment_method} onChange={e => setPayForm(p => ({ ...p, payment_method: e.target.value }))}>
                    {['bank_transfer','cheque','cash','card','online'].map(m => <option key={m} value={m}>{m.replace('_',' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Reference No.</label>
                  <input className="form-input" value={payForm.reference_no} onChange={e => setPayForm(p => ({ ...p, reference_no: e.target.value }))} placeholder="Bank transfer ref / TT ref" />
                </div>
                {payForm.payment_method === 'cheque' && (
                  <div className="form-group">
                    <label className="form-label">Cheque Number</label>
                    <input className="form-input" value={payForm.cheque_no} onChange={e => setPayForm(p => ({ ...p, cheque_no: e.target.value }))} placeholder="Cheque number" />
                  </div>
                )}
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={payForm.notes} onChange={e => setPayForm(p => ({ ...p, notes: e.target.value }))} placeholder="Payment notes..." />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : <><DollarSign size={14} /> Record Payment</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
