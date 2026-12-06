import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getBankAccountsAPI, createBankAccountAPI, getBankTransactionsAPI, getVouchersAPI, createVoucherAPI, approveVoucherAPI, getAccountsAPI } from '../../api/finance';
import { Plus, Building, ArrowDownLeft, ArrowUpRight, Eye, CheckCircle, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

const STATUS_BADGES = { draft: 'badge-yellow', approved: 'badge-green', paid: 'badge-green', received: 'badge-green', cancelled: 'badge-red' };

export default function CashBankPage() {
  const [tab, setTab] = useState('accounts');
  const [bankAccounts, setBankAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(null);
  const [voucherType, setVoucherType] = useState('payment');
  const [saving, setSaving] = useState(false);
  const [bankForm, setBankForm] = useState({ account_code: '', account_name: '', bank_name: '', account_number: '', iban: '', swift_code: '', currency_code: 'AED', opening_balance: 0 });
  const [voucherForm, setVoucherForm] = useState({ voucher_date: new Date().toISOString().split('T')[0], payment_type: 'bank_transfer', paid_to: '', bank_account_id: '', account_id: '', amount: '', currency_code: 'AED', exchange_rate: 1, reference_no: '', description: '' });

  const loadBankAccounts = useCallback(async () => {
    setLoading(true);
    try { const { data } = await getBankAccountsAPI(); setBankAccounts(data.data || []); } catch {}
    setLoading(false);
  }, []);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try { const { data } = await getBankTransactionsAPI({ limit: 50 }); setTransactions(data.data.transactions || []); } catch {}
    setLoading(false);
  }, []);

  const loadVouchers = useCallback(async (type) => {
    setLoading(true);
    try { const { data } = await getVouchersAPI({ type, limit: 50 }); setVouchers(data.data.vouchers || []); } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    if (tab === 'accounts') loadBankAccounts();
    else if (tab === 'transactions') loadTransactions();
    else if (tab === 'payments') loadVouchers('payment');
    else if (tab === 'receipts') loadVouchers('receipt');
  }, [tab, loadBankAccounts, loadTransactions, loadVouchers]);

  useEffect(() => {
    getAccountsAPI({ include_header: 'false', is_active: '1' }).then(r => setAccounts(r.data.data || [])).catch(() => {});
  }, []);

  const handleCreateBank = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createBankAccountAPI(bankForm);
      toast.success('Bank account created');
      setModal(null);
      loadBankAccounts();
    } catch {}
    setSaving(false);
  };

  const handleCreateVoucher = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createVoucherAPI({ ...voucherForm, type: voucherType });
      toast.success(`${voucherType === 'payment' ? 'Payment' : 'Receipt'} voucher created`);
      setModal(null);
      loadVouchers(voucherType);
    } catch {}
    setSaving(false);
  };

  const handleApprove = async (v, type) => {
    if (!window.confirm(`Approve voucher ${v.voucher_no}? This will post a journal entry.`)) return;
    try {
      await approveVoucherAPI(type, v.id);
      toast.success('Voucher approved and journal entry posted');
      loadVouchers(type);
    } catch {}
  };

  const bInp = (f) => ({ className: 'form-input', value: bankForm[f] || '', onChange: e => setBankForm(p => ({ ...p, [f]: e.target.value })) });
  const vInp = (f) => ({ className: 'form-input', value: voucherForm[f] || '', onChange: e => setVoucherForm(p => ({ ...p, [f]: e.target.value })) });

  return (
    <AppLayout title="Cash & Bank">
      <div className="page-header">
        <div>
          <h1 className="page-title">Cash & Bank</h1>
          <p className="page-subtitle">Manage bank accounts, payment and receipt vouchers</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {tab === 'accounts' && <button className="btn btn-primary" onClick={() => setModal('bank')}><Plus size={16} /> Add Bank Account</button>}
          {tab === 'payments' && <button className="btn btn-primary" onClick={() => { setVoucherType('payment'); setModal('voucher'); }}><ArrowUpRight size={16} /> New Payment</button>}
          {tab === 'receipts' && <button className="btn btn-primary" onClick={() => { setVoucherType('receipt'); setModal('voucher'); }}><ArrowDownLeft size={16} /> New Receipt</button>}
        </div>
      </div>

      {/* Summary row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '12px', marginBottom: '20px' }}>
        {bankAccounts.map(ba => (
          <div key={ba.id} className="stat-card" style={{ padding: '16px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <Building size={16} color="#15803d" />
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#6b7280' }}>{ba.account_name}</span>
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#111827' }}>
              {parseFloat(ba.current_balance).toLocaleString('en-AE', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '11px', color: '#9ca3af' }}>{ba.currency_code} · {ba.bank_name}</div>
          </div>
        ))}
      </div>

      <div className="tab-list">
        {[['accounts', 'Bank Accounts'], ['transactions', 'Transactions'], ['payments', 'Payments'], ['receipts', 'Receipts']].map(([key, label]) => (
          <div key={key} className={`tab-item ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</div>
        ))}
      </div>

      <div className="card">
        {tab === 'accounts' && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Code</th><th>Account</th><th>Bank</th><th>Account No.</th><th>IBAN</th><th>Currency</th><th style={{ textAlign: 'right' }}>Balance</th></tr></thead>
              <tbody>
                {bankAccounts.map(ba => (
                  <tr key={ba.id}>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '12px' }}>{ba.account_code}</span></td>
                    <td style={{ fontWeight: 600 }}>{ba.account_name}</td>
                    <td>{ba.bank_name}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '12.5px' }}>{ba.account_number}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '12px', color: '#6b7280' }}>{ba.iban || '—'}</td>
                    <td>{ba.currency_code}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace' }}>{parseFloat(ba.current_balance).toLocaleString('en-AE', { minimumFractionDigits: 2 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'transactions' && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>No.</th><th>Date</th><th>Bank Account</th><th>Type</th><th>Description</th><th style={{ textAlign: 'right' }}>Inflow</th><th style={{ textAlign: 'right' }}>Outflow</th><th>Reconciled</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={8} style={{ textAlign: 'center', padding: '32px' }}><div className="spinner" style={{ margin: '0 auto' }} /></td></tr>
                  : transactions.length === 0 ? <tr><td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: '#9ca3af' }}>No transactions</td></tr>
                    : transactions.map(t => (
                      <tr key={t.id}>
                        <td><span style={{ fontFamily: 'monospace', fontSize: '12px' }}>{t.transaction_no}</span></td>
                        <td>{new Date(t.transaction_date).toLocaleDateString('en-AE')}</td>
                        <td style={{ fontSize: '12px' }}>{t.bank_account_name}</td>
                        <td><span className="badge badge-blue">{t.transaction_type}</span></td>
                        <td style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.description}</td>
                        <td style={{ textAlign: 'right', color: '#15803d', fontFamily: 'monospace' }}>{parseFloat(t.debit_amount) > 0 ? parseFloat(t.debit_amount).toFixed(2) : ''}</td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontFamily: 'monospace' }}>{parseFloat(t.credit_amount) > 0 ? parseFloat(t.credit_amount).toFixed(2) : ''}</td>
                        <td>{t.is_reconciled ? <span className="badge badge-green">Yes</span> : <span className="badge badge-gray">No</span>}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        )}

        {(tab === 'payments' || tab === 'receipts') && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Voucher No.</th><th>Date</th><th>{tab === 'payments' ? 'Paid To' : 'Received From'}</th><th>Payment Type</th><th>Account</th><th style={{ textAlign: 'right' }}>Amount</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={8} style={{ textAlign: 'center', padding: '32px' }}><div className="spinner" style={{ margin: '0 auto' }} /></td></tr>
                  : vouchers.length === 0 ? <tr><td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: '#9ca3af' }}>No vouchers</td></tr>
                    : vouchers.map(v => (
                      <tr key={v.id}>
                        <td><span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#1d4ed8', fontSize: '12.5px' }}>{v.voucher_no}</span></td>
                        <td>{new Date(v.voucher_date).toLocaleDateString('en-AE')}</td>
                        <td style={{ fontWeight: 500 }}>{v.paid_to || v.received_from}</td>
                        <td><span className="badge badge-gray">{v.payment_type || v.receipt_type}</span></td>
                        <td style={{ fontSize: '12px', color: '#6b7280' }}>{v.account_name}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{parseFloat(v.amount).toLocaleString('en-AE', { minimumFractionDigits: 2 })} {v.currency_code}</td>
                        <td><span className={`badge ${STATUS_BADGES[v.status] || 'badge-gray'}`}>{v.status}</span></td>
                        <td>
                          {v.status === 'draft' && (
                            <button className="btn btn-primary btn-sm" onClick={() => handleApprove(v, tab === 'payments' ? 'payment' : 'receipt')}>
                              <CheckCircle size={12} /> Approve
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Bank Modal */}
      {modal === 'bank' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '540px' }}>
            <div className="card-header">
              <span className="card-title">Add Bank Account</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateBank} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group"><label className="form-label form-label-required">Account Code</label><input {...bInp('account_code')} required placeholder="e.g. BANK-001" /></div>
                <div className="form-group"><label className="form-label form-label-required">Account Name</label><input {...bInp('account_name')} required placeholder="e.g. Main Current Account" /></div>
                <div className="form-group"><label className="form-label form-label-required">Bank Name</label><input {...bInp('bank_name')} required placeholder="e.g. Emirates NBD" /></div>
                <div className="form-group"><label className="form-label">Branch</label><input {...bInp('branch_name')} placeholder="Branch name" /></div>
                <div className="form-group"><label className="form-label form-label-required">Account Number</label><input {...bInp('account_number')} required /></div>
                <div className="form-group"><label className="form-label">IBAN</label><input {...bInp('iban')} placeholder="AE..." /></div>
                <div className="form-group"><label className="form-label">SWIFT Code</label><input {...bInp('swift_code')} /></div>
                <div className="form-group"><label className="form-label">Currency</label>
                  <select className="form-input" value={bankForm.currency_code} onChange={e => setBankForm(p => ({ ...p, currency_code: e.target.value }))}>
                    {['AED','USD','EUR','GBP','INR'].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="form-label">Opening Balance</label><input className="form-input" type="number" step="0.01" value={bankForm.opening_balance} onChange={e => setBankForm(p => ({ ...p, opening_balance: e.target.value }))} /></div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Create Account'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Voucher Modal */}
      {modal === 'voucher' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '540px' }}>
            <div className="card-header">
              <span className="card-title">New {voucherType === 'payment' ? 'Payment' : 'Receipt'} Voucher</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleCreateVoucher} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group"><label className="form-label form-label-required">Date</label><input className="form-input" type="date" value={voucherForm.voucher_date} onChange={e => setVoucherForm(p => ({ ...p, voucher_date: e.target.value }))} required /></div>
                <div className="form-group"><label className="form-label form-label-required">Payment Method</label>
                  <select {...vInp('payment_type')} required>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="cheque">Cheque</option>
                    <option value="online">Online</option>
                  </select>
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="form-label form-label-required">{voucherType === 'payment' ? 'Paid To' : 'Received From'}</label><input {...vInp('paid_to')} required placeholder="Party name" /></div>
                <div className="form-group"><label className="form-label">Bank Account</label>
                  <select {...vInp('bank_account_id')} className="form-input">
                    <option value="">Select bank...</option>
                    {bankAccounts.map(ba => <option key={ba.id} value={ba.id}>{ba.account_name} ({ba.currency_code})</option>)}
                  </select>
                </div>
                <div className="form-group"><label className="form-label form-label-required">GL Account</label>
                  <select {...vInp('account_id')} required className="form-input">
                    <option value="">Select account...</option>
                    {accounts.filter(a => a.account_type === 'expense' || a.account_type === 'liability' || a.account_type === 'asset' || a.account_type === 'revenue').map(a => <option key={a.id} value={a.id}>{a.account_code} — {a.account_name}</option>)}
                  </select>
                </div>
                <div className="form-group"><label className="form-label form-label-required">Amount</label><input className="form-input" type="number" step="0.01" min="0.01" value={voucherForm.amount} onChange={e => setVoucherForm(p => ({ ...p, amount: e.target.value }))} required /></div>
                <div className="form-group"><label className="form-label">Currency</label>
                  <select {...vInp('currency_code')} className="form-input">
                    {['AED','USD','EUR','GBP'].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Reference No.</label><input {...vInp('reference_no')} placeholder="Invoice#, PO#..." /></div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="form-label">Description</label><textarea {...vInp('description')} rows={2} /></div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Create Voucher'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
