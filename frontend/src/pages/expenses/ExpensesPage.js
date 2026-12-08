import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getExpensesAPI, getExpenseLookupsAPI } from '../../api/expenses';
import { Header, Table, Pill, Card, td, ipt, btn, fmt, label, G, A, B, R } from '../service/ui';
import { ExpenseForm, ExpenseDetail, NATURE, STATUS_TONE, PAY_TONE, thisMonth, aed } from './ExpenseParts';

export default function ExpensesPage() {
  const { user, hasPermission } = useAuth();
  const canApprove = hasPermission('EXP_ENTRY', 'approve');
  const [lookups, setLookups] = useState(null);
  const [q, setQ] = useState({ period: thisMonth(), class_code: '', cost_type: '', status: '', project_id: '', employee_id: '', search: '' });
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const set = (k) => (e) => setQ((p) => ({ ...p, [k]: e.target.value }));
  useEffect(() => { getExpenseLookupsAPI().then((r) => setLookups(r.data.data)).catch(() => {}); }, []);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getExpensesAPI(q);
      setRows(r.data.data || []); setSummary(r.data.summary || {});
    } catch { /* shown by the API layer */ }
    setLoading(false);
  }, [q]);
  useEffect(() => { load(); }, [load]);
  return (
    <AppLayout title="Expenses">
      <Header title="Expenses" sub={canApprove ? 'Every expense classified, approved and posted to the ledger' : 'Enter your expenses and submit them to Finance for approval'}>
        {hasPermission('EXP_ENTRY', 'create') && <button style={btn(G)} disabled={!lookups} onClick={() => setAdding(true)}><Plus size={13} /> New expense</button>}
      </Header>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <Card label="Direct project costs" value={aed(summary.direct)} sub="posted, before VAT" color={A} onClick={() => setQ((p) => ({ ...p, cost_type: 'direct' }))} />
        <Card label="Company overheads" value={aed(summary.overhead)} sub="posted, before VAT" onClick={() => setQ((p) => ({ ...p, cost_type: 'overhead' }))} />
        <Card label="Capitalised (assets)" value={aed(summary.asset)} color="#7c3aed" onClick={() => setQ((p) => ({ ...p, cost_type: 'asset' }))} />
        <Card label="Liabilities paid" value={aed(summary.liability)} color={B} onClick={() => setQ((p) => ({ ...p, cost_type: 'liability' }))} />
        <Card label="Input VAT" value={aed(summary.vat)} sub="recoverable" />
        <Card label="Awaiting approval" value={summary.awaiting_approval || 0} color={summary.awaiting_approval ? B : '#1e293b'} onClick={() => setQ((p) => ({ ...p, status: 'submitted' }))} />
        <Card label="Outstanding" value={aed(summary.outstanding)} color={summary.outstanding ? R : '#1e293b'} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
        <input type="month" style={{ ...ipt, width: 150 }} value={q.period} onChange={set('period')} aria-label="Month" />
        <select style={{ ...ipt, width: 190 }} value={q.class_code} onChange={set('class_code')} aria-label="Class"><option value="">All classes</option>{lookups?.classes.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
        <select style={{ ...ipt, width: 190 }} value={q.cost_type} onChange={set('cost_type')} aria-label="Nature"><option value="">All types</option>{Object.entries(NATURE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <select style={{ ...ipt, width: 200 }} value={q.project_id} onChange={set('project_id')} aria-label="Project"><option value="">All projects</option>{lookups?.projects.map((p) => <option key={p.id} value={p.id}>{p.project_number} · {p.project_name}</option>)}</select>
        <select style={{ ...ipt, width: 170 }} value={q.employee_id} onChange={set('employee_id')} aria-label="Employee"><option value="">All employees</option>{lookups?.employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select>
        <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
          <Search size={14} style={{ position: 'absolute', left: 9, top: 10, color: '#94a3b8' }} />
          <input style={{ ...ipt, paddingLeft: 28 }} placeholder="Number, description, payee, invoice…" value={q.search} onChange={set('search')} />
        </div>
        {(q.period || q.class_code || q.cost_type || q.status || q.project_id || q.employee_id || q.search) && <button style={btn('#f1f5f9', '#475569')} onClick={() => setQ({ period: '', class_code: '', cost_type: '', status: '', project_id: '', employee_id: '', search: '' })}>Clear filters</button>}
      </div>
      <div className="tab-list" style={{ marginBottom: 12 }}>
        {[['', 'All'], ['draft', 'Draft'], ['submitted', 'Awaiting approval'], ['posted', 'Posted'], ['rejected', 'Sent back'], ['void', 'Void']].map(([k, l]) => (
          <button key={k} className={`tab-item${q.status === k ? ' active' : ''}`} onClick={() => setQ((p) => ({ ...p, status: k }))}>{l}</button>
        ))}
      </div>
      <Table loading={loading} head={['No.', 'Date', 'Class / category', 'Description', 'Payee / employee', 'Project', 'Amount', 'VAT', 'Total', 'Payment', 'Status']} empty="No expenses for these filters">
        {rows.map((e) => (
          <tr key={e.id} onClick={() => setOpen(e.id)} style={{ cursor: 'pointer' }}>
            <td style={{ ...td, fontWeight: 700, whiteSpace: 'nowrap' }}>{e.expense_no}</td>
            <td style={{ ...td, whiteSpace: 'nowrap' }}>{e.expense_date}</td>
            <td style={td}><div style={{ fontSize: 11, color: '#64748b' }}>{e.class_name}</div><div>{e.category_name}</div></td>
            <td style={td}>{e.description}{e.invoice_no ? <div style={{ fontSize: 11, color: '#94a3b8' }}>Inv. {e.invoice_no}</div> : null}</td>
            <td style={td}>{e.payee_name || '—'}{e.employee_name && e.employee_name !== e.payee_name ? <div style={{ fontSize: 11, color: '#64748b' }}>{e.employee_name}</div> : null}</td>
            <td style={td}>{e.project_number || <span style={{ color: '#94a3b8' }}>Overhead</span>}</td>
            <td style={{ ...td, textAlign: 'right' }}>{fmt(e.amount)}</td>
            <td style={{ ...td, textAlign: 'right', color: '#64748b' }}>{fmt(e.vat_amount)}</td>
            <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{fmt(e.total_amount)}</td>
            <td style={td}>{e.status === 'posted' ? <Pill tone={PAY_TONE[e.payment_status]} value={e.payment_status} /> : <span style={{ fontSize: 12, color: '#94a3b8' }}>{label(e.payment_mode)}</span>}</td>
            <td style={td}><span className="badge"><Pill tone={STATUS_TONE[e.status]} value={e.status === 'rejected' ? 'sent_back' : e.status} /></span></td>
          </tr>
        ))}
      </Table>
      {adding && lookups && <ExpenseForm lookups={lookups} onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); load(); setOpen(id); }} />}
      {open && lookups && <ExpenseDetail id={open} lookups={lookups} userId={user?.id} canApprove={canApprove} canPay={hasPermission('EXP_PAY', 'create')} onClose={() => setOpen(null)} onChanged={load} />}
    </AppLayout>
  );
}
