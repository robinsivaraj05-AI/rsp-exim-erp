import React, { useState, useEffect, useCallback } from 'react';
import axios from '../../api/axios';
import toast from 'react-hot-toast';

// ── API ────────────────────────────────────────────────────────────────────────
const api = {
  summary:     ()        => axios.get('/finance/fixed-expenses/summary'),
  list:        (p)       => axios.get('/finance/fixed-expenses', { params: p }),
  byId:        (id)      => axios.get(`/finance/fixed-expenses/${id}`),
  create:      (d)       => axios.post('/finance/fixed-expenses', d),
  update:      (id, d)   => axios.put(`/finance/fixed-expenses/${id}`, d),
  remove:      (id)      => axios.delete(`/finance/fixed-expenses/${id}`),
  monthly:     (y, m)    => axios.get(`/finance/fixed-expenses/monthly/${y}/${m}`),
  markPaid:    (id, d)   => axios.post(`/finance/fixed-expenses/${id}/mark-paid`, d),
  payments:    (id)      => axios.get(`/finance/fixed-expenses/${id}/payments`),
  accounts:    ()        => axios.get('/finance/accounts'),
};

// ── constants ──────────────────────────────────────────────────────────────────
const CATEGORIES = ['General','Rent & Lease','Utilities','Insurance','Subscriptions',
  'Salaries','Maintenance','Transport','Communication','Legal & Professional','Other'];
const FREQUENCIES = [
  { value: 'monthly',     label: 'Monthly' },
  { value: 'quarterly',   label: 'Quarterly' },
  { value: 'half_yearly', label: 'Half-Yearly' },
  { value: 'yearly',      label: 'Yearly' },
];
const MONTHS = ['January','February','March','April','May','June',
  'July','August','September','October','November','December'];
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const STATUS_STYLE = {
  paid:    { background: '#d1fae5', color: '#065f46' },
  pending: { background: '#fef3c7', color: '#92400e' },
  overdue: { background: '#fee2e2', color: '#991b1b' },
  skipped: { background: '#f3f4f6', color: '#6b7280' },
};

const EMPTY_FORM = {
  expense_name: '', category: 'General', description: '', amount: '',
  currency_code: 'AED', frequency: 'monthly', due_day: 1,
  vendor_name: '', account_id: '', start_date: new Date().toISOString().slice(0,7) + '-01', end_date: '', notes: '',
};

// ── tiny helpers ───────────────────────────────────────────────────────────────
const fmtAmt = (v, cur = 'AED') =>
  `${cur} ${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const Badge = ({ status }) => {
  const s = STATUS_STYLE[status] || STATUS_STYLE.pending;
  return <span style={{ ...s, padding: '2px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>{status}</span>;
};

const inp = { width: '100%', padding: '8px 11px', border: '1px solid #d1d5db', borderRadius: 7, fontSize: 13, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' };
const btn = (bg, col = 'white', extra = {}) => ({ padding: '8px 18px', background: bg, color: col, border: 'none', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', ...extra });

// ── KPI Card ──────────────────────────────────────────────────────────────────
const KpiCard = ({ label, value, sub, color = '#1e40af', wide }) => (
  <div style={{ background: 'white', borderRadius: 12, padding: '16px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', flex: wide ? 2 : 1, minWidth: 140 }}>
    <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 800, color }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3 }}>{sub}</div>}
  </div>
);

// ── Modal shell ───────────────────────────────────────────────────────────────
const Modal = ({ title, onClose, children, wide }) => (
  <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
    <div style={{ background: 'white', borderRadius: 14, padding: 28, width: '100%', maxWidth: wide ? 800 : 560, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#111827' }}>{title}</h3>
        <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#6b7280', lineHeight: 1 }}>×</button>
      </div>
      {children}
    </div>
  </div>
);

const FG = ({ label, children, span }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, gridColumn: span ? '1/-1' : undefined }}>
    <label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>{label}</label>
    {children}
  </div>
);

// ── Expense Form modal ─────────────────────────────────────────────────────────
function ExpenseFormModal({ initial, accounts, onClose, onSaved }) {
  const [form, setForm] = useState(initial || EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const editing = !!initial?.id;
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const submit = async () => {
    if (!form.expense_name || !form.amount || !form.start_date)
      return toast.error('Name, amount and start date are required');
    setSaving(true);
    try {
      if (editing) await api.update(initial.id, form);
      else         await api.create(form);
      toast.success(editing ? 'Expense updated' : 'Expense created');
      onSaved();
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Failed to save');
    } finally { setSaving(false); }
  };

  return (
    <Modal title={editing ? 'Edit Fixed Expense' : 'Add Fixed Expense'} onClose={onClose} wide>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FG label="Expense Name *" span><input style={inp} value={form.expense_name} onChange={e => set('expense_name', e.target.value)} placeholder="e.g. Office Rent" /></FG>
        <FG label="Category">
          <select style={inp} value={form.category} onChange={e => set('category', e.target.value)}>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </FG>
        <FG label="Frequency">
          <select style={inp} value={form.frequency} onChange={e => set('frequency', e.target.value)}>
            {FREQUENCIES.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </FG>
        <FG label="Amount *"><input style={inp} type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0.00" /></FG>
        <FG label="Currency">
          <select style={inp} value={form.currency_code} onChange={e => set('currency_code', e.target.value)}>
            {['AED','USD','EUR','GBP','INR','SAR'].map(c => <option key={c}>{c}</option>)}
          </select>
        </FG>
        <FG label="Due Day of Month"><input style={inp} type="number" min={1} max={28} value={form.due_day} onChange={e => set('due_day', e.target.value)} /></FG>
        <FG label="Vendor / Payee"><input style={inp} value={form.vendor_name} onChange={e => set('vendor_name', e.target.value)} placeholder="Supplier or payee name" /></FG>
        <FG label="Start Date *"><input style={inp} type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} /></FG>
        <FG label="End Date (leave blank = ongoing)"><input style={inp} type="date" value={form.end_date} onChange={e => set('end_date', e.target.value)} /></FG>
        <FG label="Expense GL Account">
          <select style={inp} value={form.account_id} onChange={e => set('account_id', e.target.value)}>
            <option value="">— None —</option>
            {accounts.map(a => <option key={a.id} value={a.id}>{a.account_code} · {a.account_name}</option>)}
          </select>
        </FG>
        <FG label="Notes" span><textarea style={{ ...inp, height: 60, resize: 'vertical' }} value={form.notes} onChange={e => set('notes', e.target.value)} /></FG>
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
        <button style={btn('#f3f4f6', '#374151')} onClick={onClose}>Cancel</button>
        <button style={btn('#1d4ed8')} onClick={submit} disabled={saving}>{saving ? 'Saving…' : editing ? 'Update' : 'Create Expense'}</button>
      </div>
    </Modal>
  );
}

// ── Mark Paid modal ────────────────────────────────────────────────────────────
function MarkPaidModal({ expense, month, year, onClose, onSaved }) {
  const [form, setForm] = useState({
    period_month: month, period_year: year,
    paid_date:    new Date().toISOString().slice(0, 10),
    actual_amount: expense.amount || '',
    payment_ref: '', notes: '', status: 'paid',
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const submit = async () => {
    setSaving(true);
    try {
      await api.markPaid(expense.id, form);
      toast.success('Payment recorded');
      onSaved();
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Failed to record payment');
    } finally { setSaving(false); }
  };

  return (
    <Modal title={`Record Payment — ${expense.expense_name}`} onClose={onClose}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FG label="Month">
          <select style={inp} value={form.period_month} onChange={e => set('period_month', e.target.value)}>
            {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </select>
        </FG>
        <FG label="Year"><input style={inp} type="number" value={form.period_year} onChange={e => set('period_year', e.target.value)} /></FG>
        <FG label="Paid Date"><input style={inp} type="date" value={form.paid_date} onChange={e => set('paid_date', e.target.value)} /></FG>
        <FG label="Amount Paid"><input style={inp} type="number" value={form.actual_amount} onChange={e => set('actual_amount', e.target.value)} /></FG>
        <FG label="Payment Reference"><input style={inp} value={form.payment_ref} onChange={e => set('payment_ref', e.target.value)} placeholder="Cheque / TT / ref no" /></FG>
        <FG label="Status">
          <select style={inp} value={form.status} onChange={e => set('status', e.target.value)}>
            <option value="paid">Paid</option>
            <option value="skipped">Skipped</option>
          </select>
        </FG>
        <FG label="Notes" span><input style={inp} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Optional notes" /></FG>
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
        <button style={btn('#f3f4f6', '#374151')} onClick={onClose}>Cancel</button>
        <button style={btn('#15803d')} onClick={submit} disabled={saving}>{saving ? 'Saving…' : 'Record Payment'}</button>
      </div>
    </Modal>
  );
}

// ── Payment history modal ─────────────────────────────────────────────────────
function HistoryModal({ expenseId, onClose }) {
  const [data, setData] = useState(null);
  useEffect(() => { api.byId(expenseId).then(r => setData(r.data.data)).catch(() => {}); }, [expenseId]);

  if (!data) return <Modal title="History" onClose={onClose} wide><div style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>Loading…</div></Modal>;

  return (
    <Modal title={`Payment History — ${data.expense_name}`} onClose={onClose} wide>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 18 }}>
        {[['Frequency', FREQUENCIES.find(f => f.value === data.frequency)?.label || data.frequency],
          ['Amount', fmtAmt(data.amount, data.currency_code)],
          ['Due Day', `Day ${data.due_day} of month`],
          ['Category', data.category],
          ['Vendor', data.vendor_name || '—'],
          ['GL Account', data.account_code ? `${data.account_code} · ${data.account_name}` : '—'],
        ].map(([l, v]) => (
          <div key={l} style={{ background: '#f9fafb', borderRadius: 8, padding: '10px 14px' }}>
            <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>{l}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#111827', marginTop: 2 }}>{v}</div>
          </div>
        ))}
      </div>
      {!data.payments?.length ? (
        <div style={{ textAlign: 'center', color: '#9ca3af', padding: 30 }}>No payment records yet.</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr style={{ background: '#f3f4f6' }}>
            {['Period','Due Date','Paid Date','Budgeted','Actual','Ref','Status'].map(h =>
              <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontSize: 11, color: '#6b7280', fontWeight: 700 }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {data.payments.map(p => (
              <tr key={p.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={{ padding: '8px 10px', fontWeight: 600 }}>{MONTHS_SHORT[p.period_month - 1]} {p.period_year}</td>
                <td style={{ padding: '8px 10px', color: '#6b7280' }}>{p.due_date || '—'}</td>
                <td style={{ padding: '8px 10px', color: '#6b7280' }}>{p.paid_date || '—'}</td>
                <td style={{ padding: '8px 10px' }}>{fmtAmt(p.amount)}</td>
                <td style={{ padding: '8px 10px' }}>{p.actual_amount ? fmtAmt(p.actual_amount) : '—'}</td>
                <td style={{ padding: '8px 10px', color: '#6b7280' }}>{p.payment_ref || '—'}</td>
                <td style={{ padding: '8px 10px' }}><Badge status={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

// ── Monthly view panel (shared for Current/Previous/History) ──────────────────
function MonthlyPanel({ year, month, onPayExpense }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.monthly(year, month)
      .then(r => setData(r.data.data))
      .catch(() => toast.error('Failed to load monthly data'))
      .finally(() => setLoading(false));
  }, [year, month]);

  if (loading) return <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>Loading…</div>;
  if (!data)   return null;

  const { fixed = [], salaries = [], fixedTotal, salaryTotal, paidFixed, pendingFixed, overdueFixed } = data;
  const grandTotal = fixedTotal + salaryTotal;

  return (
    <div>
      {/* KPI row */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <KpiCard label="Total Monthly Outflow" value={fmtAmt(grandTotal)} color="#6d28d9" wide />
        <KpiCard label="Fixed Expenses Total"  value={fmtAmt(fixedTotal)}  color="#1d4ed8" />
        <KpiCard label="Salary Expenses Total" value={fmtAmt(salaryTotal)} color="#0f766e" />
        <KpiCard label="Paid" value={fmtAmt(paidFixed)} color="#15803d" />
        <KpiCard label="Pending" value={`${pendingFixed} items`} color="#b45309" />
        <KpiCard label="Overdue" value={`${overdueFixed} items`} color={overdueFixed > 0 ? '#dc2626' : '#6b7280'} />
      </div>

      {/* Fixed Expenses section */}
      <div style={{ background: 'white', borderRadius: 12, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', marginBottom: 18, overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#1d4ed8' }}>Fixed Expenses</h4>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#374151' }}>{fmtAmt(fixedTotal)}</span>
        </div>
        {fixed.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>No fixed expenses due this month.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr style={{ background: '#f9fafb' }}>
              {['Expense','Category','Due Day','Amount','Status','Paid Date','Ref',''].map(h =>
                <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: '#6b7280', fontWeight: 700 }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {fixed.map(e => {
                const stat = e.status || 'pending';
                return (
                  <tr key={e.id} style={{ borderBottom: '1px solid #f9fafb' }}
                    onMouseEnter={ev => ev.currentTarget.style.background = '#fafafa'}
                    onMouseLeave={ev => ev.currentTarget.style.background = 'white'}>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ fontWeight: 700, color: '#111827' }}>{e.expense_name}</div>
                      {e.vendor_name && <div style={{ fontSize: 11, color: '#9ca3af' }}>{e.vendor_name}</div>}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>{e.category}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>Day {e.due_day}</td>
                    <td style={{ padding: '10px 14px', fontWeight: 700 }}>{fmtAmt(e.amount, e.currency_code)}</td>
                    <td style={{ padding: '10px 14px' }}><Badge status={stat} /></td>
                    <td style={{ padding: '10px 14px', color: '#6b7280', fontSize: 12 }}>{e.paid_date || '—'}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280', fontSize: 12 }}>{e.payment_ref || '—'}</td>
                    <td style={{ padding: '10px 14px' }}>
                      {stat !== 'paid' && stat !== 'skipped' && (
                        <button style={btn('#15803d', 'white', { padding: '4px 12px', fontSize: 12 })}
                          onClick={() => onPayExpense(e, month, year)}>Mark Paid</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f9fafb' }}>
                <td colSpan={3} style={{ padding: '10px 14px', fontWeight: 700, fontSize: 13 }}>Total Fixed Expenses</td>
                <td colSpan={5} style={{ padding: '10px 14px', fontWeight: 800, color: '#1d4ed8' }}>{fmtAmt(fixedTotal)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* Employee Salaries section */}
      <div style={{ background: 'white', borderRadius: 12, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#0f766e' }}>Employee Salaries</h4>
            <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Auto-synced from HR module · {salaries.length} active employee{salaries.length !== 1 ? 's' : ''}</div>
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#374151' }}>{fmtAmt(salaryTotal)}</span>
        </div>
        {salaries.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>No active employees found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr style={{ background: '#f9fafb' }}>
              {['Employee','Designation','Department','Basic Salary','Housing','Transport','Other','Total'].map(h =>
                <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: '#6b7280', fontWeight: 700 }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {salaries.map(e => (
                <tr key={e.id} style={{ borderBottom: '1px solid #f9fafb' }}
                  onMouseEnter={ev => ev.currentTarget.style.background = '#fafafa'}
                  onMouseLeave={ev => ev.currentTarget.style.background = 'white'}>
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ fontWeight: 700, color: '#111827' }}>{e.full_name}</div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>{e.employee_code}</div>
                  </td>
                  <td style={{ padding: '10px 14px', color: '#6b7280' }}>{e.designation || '—'}</td>
                  <td style={{ padding: '10px 14px', color: '#6b7280' }}>{e.department_name || '—'}</td>
                  <td style={{ padding: '10px 14px' }}>{fmtAmt(e.basic_salary, e.currency_code)}</td>
                  <td style={{ padding: '10px 14px', color: '#6b7280' }}>{Number(e.housing_allowance) > 0 ? fmtAmt(e.housing_allowance, e.currency_code) : '—'}</td>
                  <td style={{ padding: '10px 14px', color: '#6b7280' }}>{Number(e.transport_allowance) > 0 ? fmtAmt(e.transport_allowance, e.currency_code) : '—'}</td>
                  <td style={{ padding: '10px 14px', color: '#6b7280' }}>{Number(e.other_allowance) > 0 ? fmtAmt(e.other_allowance, e.currency_code) : '—'}</td>
                  <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0f766e' }}>{fmtAmt(e.total_salary, e.currency_code)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f9fafb' }}>
                <td colSpan={7} style={{ padding: '10px 14px', fontWeight: 700, fontSize: 13 }}>Total Payroll</td>
                <td style={{ padding: '10px 14px', fontWeight: 800, color: '#0f766e' }}>{fmtAmt(salaryTotal)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* Grand total footer */}
      <div style={{ marginTop: 14, background: '#1e1b4b', borderRadius: 12, padding: '16px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ color: 'rgba(255,255,255,0.7)', fontWeight: 600 }}>Total Monthly Expense Outflow ({MONTHS_SHORT[month - 1]} {year})</span>
        <span style={{ color: 'white', fontSize: 20, fontWeight: 800 }}>{fmtAmt(grandTotal)}</span>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function FixedExpensesPage() {
  const now     = new Date();
  const thisY   = now.getFullYear();
  const thisM   = now.getMonth() + 1;
  const prevD   = new Date(thisY, now.getMonth() - 1, 1);
  const prevY   = prevD.getFullYear();
  const prevM   = prevD.getMonth() + 1;

  const [tab, setTab]           = useState('current');
  const [summary, setSummary]   = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading]   = useState(false);
  const [search, setSearch]     = useState('');
  const [filterCat, setFilterCat]   = useState('');
  const [filterFreq, setFilterFreq] = useState('');

  // history picker
  const [histY, setHistY] = useState(thisY);
  const [histM, setHistM] = useState(thisM);

  // modals
  const [showForm, setShowForm]   = useState(false);
  const [editItem, setEditItem]   = useState(null);
  const [payItem, setPayItem]     = useState(null);
  const [payMonth, setPayMonth]   = useState(thisM);
  const [payYear, setPayYear]     = useState(thisY);
  const [historyId, setHistoryId] = useState(null);
  // reload triggers
  const [reloadMonthly, setReloadMonthly] = useState(0);

  const loadSummary = useCallback(() => {
    api.summary().then(r => setSummary(r.data.data)).catch(() => {});
  }, []);

  const loadExpenses = useCallback(() => {
    setLoading(true);
    api.list({ search, category: filterCat, frequency: filterFreq })
      .then(r => setExpenses(r.data.data || []))
      .catch(() => toast.error('Failed to load expenses'))
      .finally(() => setLoading(false));
  }, [search, filterCat, filterFreq]);

  useEffect(() => {
    loadSummary();
    api.accounts().then(r => setAccounts(r.data.data || [])).catch(() => {});
  }, [loadSummary]);

  useEffect(() => { if (tab === 'register') loadExpenses(); }, [tab, loadExpenses]);

  const handleSaved = () => {
    setShowForm(false); setEditItem(null); setPayItem(null);
    setReloadMonthly(n => n + 1);
    loadSummary();
    if (tab === 'register') loadExpenses();
  };

  const openPay = (expense, month, year) => {
    setPayItem(expense);
    setPayMonth(parseInt(month));
    setPayYear(parseInt(year));
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return;
    try { await api.remove(id); toast.success('Deleted'); loadSummary(); loadExpenses(); }
    catch (e) { toast.error(e?.response?.data?.message || 'Failed to delete'); }
  };

  const tabs = [
    { key: 'current',  label: `Current Month  (${MONTHS_SHORT[thisM - 1]} ${thisY})` },
    { key: 'previous', label: `Previous Month  (${MONTHS_SHORT[prevM - 1]} ${prevY})` },
    { key: 'history',  label: 'History' },
    { key: 'register', label: 'Expense Register' },
  ];

  return (
    <div style={{ padding: '24px 28px', background: '#f8fafc', minHeight: '100vh', fontFamily: 'Inter, sans-serif' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: '#111827' }}>Fixed Expenses</h1>
          <p style={{ margin: '3px 0 0', fontSize: 13, color: '#6b7280' }}>Recurring expenses + employee salaries — view by month or manage the register</p>
        </div>
        <button style={btn('#1d4ed8')} onClick={() => { setEditItem(null); setShowForm(true); }}>+ Add Expense</button>
      </div>

      {/* Summary KPIs (always visible) */}
      {summary && (
        <div style={{ display: 'flex', gap: 12, marginBottom: 22, flexWrap: 'wrap' }}>
          <KpiCard label="Active Expenses"     value={summary.total_active} color="#1d4ed8" />
          <KpiCard label="Fixed Monthly"       value={fmtAmt(summary.monthly_outflow)} color="#6d28d9" />
          <KpiCard label="Payroll Monthly"     value={fmtAmt(summary.salary_total)} color="#0f766e" />
          <KpiCard label="Total Monthly"       value={fmtAmt(Number(summary.monthly_outflow) + Number(summary.salary_total))} color="#1e1b4b" wide />
          <KpiCard label="Paid This Month"     value={fmtAmt(summary.paid_this_month)} color="#15803d" />
          <KpiCard label="Overdue"             value={summary.overdue_count} color={summary.overdue_count > 0 ? '#dc2626' : '#6b7280'} />
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 2, marginBottom: 22, borderBottom: '2px solid #e5e7eb', flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            padding: '9px 20px', border: 'none', background: 'none', cursor: 'pointer',
            fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap',
            color: tab === t.key ? '#1d4ed8' : '#6b7280',
            borderBottom: tab === t.key ? '2px solid #1d4ed8' : '2px solid transparent',
            marginBottom: -2, fontFamily: 'inherit',
          }}>{t.label}</button>
        ))}
      </div>

      {/* ── Current Month ── */}
      {tab === 'current' && (
        <MonthlyPanel key={`cur-${reloadMonthly}`} year={thisY} month={thisM} onPayExpense={openPay} />
      )}

      {/* ── Previous Month ── */}
      {tab === 'previous' && (
        <MonthlyPanel key={`prev-${reloadMonthly}`} year={prevY} month={prevM} onPayExpense={openPay} />
      )}

      {/* ── History ── */}
      {tab === 'history' && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22, flexWrap: 'wrap' }}>
            <select style={{ ...inp, width: 180 }} value={histM} onChange={e => setHistM(Number(e.target.value))}>
              {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
            <select style={{ ...inp, width: 110 }} value={histY} onChange={e => setHistY(Number(e.target.value))}>
              {Array.from({ length: 5 }, (_, i) => thisY - 2 + i).map(y => <option key={y}>{y}</option>)}
            </select>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#374151' }}>
              Showing: {MONTHS[histM - 1]} {histY}
            </div>
          </div>
          <MonthlyPanel key={`hist-${histY}-${histM}-${reloadMonthly}`} year={histY} month={histM} onPayExpense={openPay} />
        </div>
      )}

      {/* ── Expense Register ── */}
      {tab === 'register' && (
        <div>
          {/* Filters */}
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
            <input style={{ ...inp, width: 220 }} placeholder="Search expenses…" value={search} onChange={e => setSearch(e.target.value)} />
            <select style={{ ...inp, width: 180 }} value={filterCat} onChange={e => setFilterCat(e.target.value)}>
              <option value="">All Categories</option>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select style={{ ...inp, width: 160 }} value={filterFreq} onChange={e => setFilterFreq(e.target.value)}>
              <option value="">All Frequencies</option>
              {FREQUENCIES.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            <button style={btn('#f3f4f6', '#374151')} onClick={loadExpenses}>Refresh</button>
          </div>

          <div style={{ background: 'white', borderRadius: 12, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                {['Expense','Category','Frequency','Amount','Due Day','Vendor','This Month','YTD Paid',''].map(h =>
                  <th key={h} style={{ padding: '11px 14px', textAlign: 'left', fontSize: 11, color: '#6b7280', fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>Loading…</td></tr>
                ) : expenses.length === 0 ? (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>No expenses found. Click "+ Add Expense" to get started.</td></tr>
                ) : expenses.map(e => (
                  <tr key={e.id} style={{ borderBottom: '1px solid #f3f4f6' }}
                    onMouseEnter={ev => ev.currentTarget.style.background = '#fafafa'}
                    onMouseLeave={ev => ev.currentTarget.style.background = 'white'}>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ fontWeight: 700, color: '#111827' }}>{e.expense_name}</div>
                      {!e.is_active && <span style={{ fontSize: 10, color: '#dc2626', fontWeight: 700 }}>INACTIVE</span>}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>{e.category}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
                        {FREQUENCIES.find(f => f.value === e.frequency)?.label || e.frequency}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px', fontWeight: 700 }}>{fmtAmt(e.amount, e.currency_code)}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>Day {e.due_day}</td>
                    <td style={{ padding: '10px 14px', color: '#6b7280' }}>{e.vendor_name || '—'}</td>
                    <td style={{ padding: '10px 14px' }}>{e.current_month_status ? <Badge status={e.current_month_status} /> : <span style={{ color: '#9ca3af', fontSize: 12 }}>—</span>}</td>
                    <td style={{ padding: '10px 14px', color: '#15803d', fontWeight: 600 }}>{e.ytd_paid ? fmtAmt(e.ytd_paid, e.currency_code) : '—'}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'nowrap' }}>
                        <button onClick={() => setHistoryId(e.id)} style={{ padding: '4px 9px', border: '1px solid #d1d5db', borderRadius: 6, background: 'white', cursor: 'pointer', fontSize: 11, color: '#374151' }}>History</button>
                        <button onClick={() => openPay(e, thisM, thisY)} style={{ padding: '4px 9px', border: 'none', borderRadius: 6, background: '#d1fae5', cursor: 'pointer', fontSize: 11, color: '#065f46', fontWeight: 600 }}>Pay</button>
                        <button onClick={() => { setEditItem(e); setShowForm(true); }} style={{ padding: '4px 9px', border: 'none', borderRadius: 6, background: '#eff6ff', cursor: 'pointer', fontSize: 11, color: '#1d4ed8', fontWeight: 600 }}>Edit</button>
                        <button onClick={() => handleDelete(e.id, e.expense_name)} style={{ padding: '4px 9px', border: 'none', borderRadius: 6, background: '#fee2e2', cursor: 'pointer', fontSize: 11, color: '#dc2626', fontWeight: 600 }}>Del</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Category breakdown */}
          {summary?.by_category?.length > 0 && (
            <div style={{ marginTop: 18, background: 'white', borderRadius: 12, padding: 20, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }}>
              <h4 style={{ margin: '0 0 14px', fontSize: 14, fontWeight: 700, color: '#374151' }}>Monthly Outflow by Category</h4>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {summary.by_category.map(c => {
                  const pct = summary.monthly_outflow > 0 ? (c.monthly_equiv / summary.monthly_outflow) * 100 : 0;
                  return (
                    <div key={c.category} style={{ flex: '1 1 180px', background: '#f9fafb', borderRadius: 10, padding: '12px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#374151' }}>{c.category}</span>
                        <span style={{ fontSize: 11, color: '#6b7280' }}>{c.count}</span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: '#1d4ed8', marginBottom: 7 }}>
                        AED {Number(c.monthly_equiv).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                        <span style={{ fontSize: 11, color: '#9ca3af', fontWeight: 400 }}>/mo</span>
                      </div>
                      <div style={{ background: '#e5e7eb', borderRadius: 4, height: 5 }}>
                        <div style={{ background: '#1d4ed8', borderRadius: 4, height: 5, width: `${Math.min(pct, 100).toFixed(1)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {showForm && (
        <ExpenseFormModal initial={editItem} accounts={accounts}
          onClose={() => { setShowForm(false); setEditItem(null); }} onSaved={handleSaved} />
      )}
      {payItem && (
        <MarkPaidModal expense={payItem} month={payMonth} year={payYear}
          onClose={() => setPayItem(null)} onSaved={handleSaved} />
      )}
      {historyId && <HistoryModal expenseId={historyId} onClose={() => setHistoryId(null)} />}
    </div>
  );
}
