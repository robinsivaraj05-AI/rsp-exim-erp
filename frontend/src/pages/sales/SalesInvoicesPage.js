import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getSalesInvoicesAPI, createSalesInvoiceAPI, getCustomerPaymentsAPI, createCustomerPaymentAPI, getCustomersListAPI, getSalesOrdersAPI } from '../../api/sales';
import { Plus, X, Loader2, FileText, DollarSign, Download } from 'lucide-react';
import { exportSalesInvoicePDF } from '../../utils/pdfExport';
import toast from 'react-hot-toast';

const STATUS_COLORS = { draft: 'badge-gray', issued: 'badge-blue', partially_paid: 'badge-orange', paid: 'badge-green', overdue: 'badge-red', cancelled: 'badge-red' };

export default function SalesInvoicesPage() {
  const [tab, setTab] = useState('invoices');
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [salesOrders, setSalesOrders] = useState([]);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const loadInvoices = async () => {
    setLoading(true);
    try { const { data } = await getSalesInvoicesAPI({}); setInvoices(data.data || []); } catch {}
    setLoading(false);
  };
  const loadPayments = async () => {
    setLoading(true);
    try { const { data } = await getCustomerPaymentsAPI({}); setPayments(data.data || []); } catch {}
    setLoading(false);
  };

  useEffect(() => { if (tab === 'invoices') loadInvoices(); else loadPayments(); }, [tab]);
  useEffect(() => {
    getCustomersListAPI().then(r => setCustomers(r.data.data || [])).catch(() => {});
    getSalesOrdersAPI({ limit: 100 }).then(r => setSalesOrders((r.data.data || []).filter(o => !['cancelled','draft'].includes(o.status)))).catch(() => {});
  }, []);

  const openInvoiceCreate = () => { setForm({ customer_id: '', sales_order_id: '', invoice_date: new Date().toISOString().slice(0, 10), due_date: '', total_amount: 0, notes: '' }); setModal('invoice'); };
  const openPaymentCreate = () => { setForm({ customer_id: '', payment_date: new Date().toISOString().slice(0, 10), amount: 0, payment_method: 'bank_transfer', reference_no: '', notes: '' }); setModal('payment'); };

  const handleInvoiceSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createSalesInvoiceAPI(form);
      toast.success('Invoice created');
      setModal(null); loadInvoices();
    } catch {}
    setSaving(false);
  };

  const handlePaymentSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createCustomerPaymentAPI(form);
      toast.success('Payment recorded');
      setModal(null); loadPayments();
    } catch {}
    setSaving(false);
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });
  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  return (
    <AppLayout title="Sales Invoices & AR">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales Invoices & Receipts</h1>
          <p className="page-subtitle">Manage AR invoices, collections and customer receipts</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {tab === 'invoices' ? (
            <button className="btn btn-primary" onClick={openInvoiceCreate}><Plus size={16} /> New Invoice</button>
          ) : (
            <button className="btn btn-primary" onClick={openPaymentCreate}><Plus size={16} /> Record Receipt</button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0', marginBottom: '16px', borderBottom: '2px solid #e5e7eb' }}>
        {[{ key: 'invoices', label: 'AR Invoices', icon: <FileText size={14} /> }, { key: 'payments', label: 'Customer Receipts', icon: <DollarSign size={14} /> }].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 20px', background: 'none', border: 'none', borderBottom: tab === t.key ? '2px solid #16a34a' : '2px solid transparent', color: tab === t.key ? '#16a34a' : '#6b7280', fontWeight: tab === t.key ? 700 : 400, cursor: 'pointer', fontSize: '13px', marginBottom: '-2px' }}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading...</div>
        ) : tab === 'invoices' ? (
          !invoices.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><FileText size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No invoices found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Invoice #</th><th>Customer</th><th>Date</th><th>Due Date</th><th>Status</th><th>Total</th><th>Balance Due</th></tr>
                </thead>
                <tbody>
                  {invoices.map(inv => (
                    <tr key={inv.id}>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{inv.invoice_number}</span></td>
                      <td style={{ fontWeight: 500 }}>{inv.customer_name}</td>
                      <td style={{ fontSize: '12px' }}>{inv.invoice_date?.slice(0, 10)}</td>
                      <td style={{ fontSize: '12px', color: new Date(inv.due_date) < new Date() && inv.status !== 'paid' ? '#dc2626' : '#6b7280' }}>{inv.due_date?.slice(0, 10) || '—'}</td>
                      <td><span className={`badge ${STATUS_COLORS[inv.status] || 'badge-gray'}`}>{inv.status?.replace('_', ' ')}</span></td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>{fmtAED(inv.total_amount)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: parseFloat(inv.balance_due) > 0 ? '#dc2626' : '#16a34a', fontWeight: 600 }}>{fmtAED(inv.balance_due)}</td>
                      <td>
                        <button
                          title="Export PDF"
                          onClick={() => exportSalesInvoicePDF({ ...inv, invoice_no: inv.invoice_number })}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', padding: '4px', borderRadius: '6px', display: 'flex', alignItems: 'center' }}
                          onMouseEnter={e => { e.currentTarget.style.background = '#f0fdf4'; e.currentTarget.style.color = '#15803d'; }}
                          onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = '#6b7280'; }}
                        >
                          <Download size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          !payments.length ? (
            <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><DollarSign size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No receipts found.</div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr><th>Receipt #</th><th>Customer</th><th>Date</th><th>Method</th><th>Reference</th><th>Amount</th></tr>
                </thead>
                <tbody>
                  {payments.map(p => (
                    <tr key={p.id}>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{p.payment_number}</span></td>
                      <td style={{ fontWeight: 500 }}>{p.customer_name}</td>
                      <td style={{ fontSize: '12px' }}>{p.payment_date?.slice(0, 10)}</td>
                      <td style={{ fontSize: '12px' }}>{p.payment_method?.replace('_', ' ')}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '11px', color: '#6b7280' }}>{p.reference_no || '—'}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, color: '#15803d' }}>{fmtAED(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {modal === 'invoice' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '480px' }}>
            <div className="card-header">
              <span className="card-title">New Sales Invoice</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleInvoiceSave} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Customer</label>
                  <select className="form-input" value={form.customer_id || ''} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))} required>
                    <option value="">Select customer...</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Link to Sales Order</label>
                  <select className="form-input" value={form.sales_order_id || ''} onChange={e => setForm(p => ({ ...p, sales_order_id: e.target.value }))}>
                    <option value="">No linked order</option>
                    {salesOrders.map(o => <option key={o.id} value={o.id}>{o.order_number} — {o.customer_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Invoice Date</label>
                  <input {...inp('invoice_date', 'date')} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Due Date</label>
                  <input {...inp('due_date', 'date')} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Total Amount (AED)</label>
                  <input {...inp('total_amount', 'number')} min="0" step="0.01" required />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Create Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'payment' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '480px' }}>
            <div className="card-header">
              <span className="card-title">Record Customer Receipt</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handlePaymentSave} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Customer</label>
                  <select className="form-input" value={form.customer_id || ''} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))} required>
                    <option value="">Select customer...</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Date</label>
                  <input {...inp('payment_date', 'date')} required />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Amount (AED)</label>
                  <input {...inp('amount', 'number')} min="0.01" step="0.01" required />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Method</label>
                  <select className="form-input" value={form.payment_method || 'bank_transfer'} onChange={e => setForm(p => ({ ...p, payment_method: e.target.value }))}>
                    {['bank_transfer','cheque','cash','card','online'].map(m => <option key={m} value={m}>{m.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Reference / Cheque #</label>
                  <input {...inp('reference_no')} />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : 'Record Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
