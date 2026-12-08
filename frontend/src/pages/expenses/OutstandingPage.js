import React, { useCallback, useEffect, useState } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getOutstandingAPI, getExpenseLookupsAPI } from '../../api/expenses';
import { Header, Table, Card, Section, td, btn, fmt, G, R, A } from '../service/ui';
import { PayExpense, ExpenseDetail, aed } from './ExpenseParts';

const BUCKETS = [['current', 'Not yet due'], ['d1_30', '1–30 days overdue'], ['d31_60', '31–60 days'], ['d61_90', '61–90 days'], ['over_90', 'Over 90 days']];

export default function OutstandingPage() {
  const { user, hasPermission } = useAuth();
  const [d, setD] = useState(null);
  const [lookups, setLookups] = useState(null);
  const [owed, setOwed] = useState('');
  const [paying, setPaying] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => { try { const r = await getOutstandingAPI(); setD(r.data.data); } catch { /* shown by the API layer */ } }, []);
  useEffect(() => { load(); getExpenseLookupsAPI().then((r) => setLookups(r.data.data)).catch(() => {}); }, [load]);
  const items = (d?.items || []).filter((i) => !owed || i.owed_to === owed);
  return (
    <AppLayout title="Outstanding & Liabilities">
      <Header title="Outstanding Payments & Liabilities" sub={d ? `Unpaid expenses and everything the company owes, as at ${d.as_of}` : ''} />
      {d && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <Card label="Unpaid expenses" value={aed(d.summary.total)} sub={`${d.summary.count} expenses`} color={d.summary.total ? R : '#1e293b'} onClick={() => setOwed('')} />
            <Card label="Owed to suppliers" value={aed(d.summary.suppliers)} onClick={() => setOwed('supplier')} />
            <Card label="Owed to employees" value={aed(d.summary.employees)} sub="reimbursements" onClick={() => setOwed('employee')} />
            <Card label="Overdue" value={aed(d.summary.overdue)} color={d.summary.overdue ? R : '#1e293b'} />
            <Card label="Supplier bills in Purchase" value={aed(d.summary.purchase_bills)} color={A} />
            <Card label="All liabilities (ledger)" value={aed(d.summary.ledger_liabilities)} />
          </div>
          <Section title="Ageing of unpaid expenses">
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {BUCKETS.map(([k, l]) => <Card key={k} label={l} value={aed(d.aging[k])} color={k === 'current' ? '#1e293b' : d.aging[k] ? R : '#1e293b'} />)}
            </div>
          </Section>
          <Section title={`Unpaid expenses${owed ? ` · owed to ${owed}s` : ''}`}>
            <Table head={['No.', 'Date', 'Category', 'Owed to', 'Project', 'Due date', 'Overdue', 'Total', 'Paid', 'Balance', '']} empty="Nothing outstanding">
              {items.map((i) => (
                <tr key={i.id}>
                  <td style={{ ...td, fontWeight: 700, cursor: 'pointer', color: '#2563eb' }} onClick={() => setOpen(i.id)}>{i.expense_no}</td>
                  <td style={td}>{i.expense_date}</td><td style={td}>{i.category_name}</td>
                  <td style={td}>{i.payee_name || i.employee_name}<div style={{ fontSize: 11, color: '#64748b' }}>{i.owed_to === 'employee' ? 'Employee reimbursement' : 'Supplier'}</div></td>
                  <td style={td}>{i.project_number || '—'}</td><td style={td}>{i.due_date}</td>
                  <td style={{ ...td, color: i.days_overdue ? R : '#64748b', fontWeight: i.days_overdue ? 700 : 400 }}>{i.days_overdue ? `${i.days_overdue} days` : 'Not due'}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{fmt(i.total_amount)}</td><td style={{ ...td, textAlign: 'right' }}>{fmt(i.paid_amount)}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{fmt(i.balance_due)}</td>
                  <td style={td}>{hasPermission('EXP_PAY', 'create') && lookups && <button style={btn(G)} onClick={() => setPaying(i)}>Pay</button>}</td>
                </tr>
              ))}
            </Table>
          </Section>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
            <Section title="Liabilities in the books (all modules)">
              <Table head={['Account', 'Balance']} empty="No liabilities">
                {d.liabilities.map((l) => <tr key={l.account_code}><td style={td}>{l.account_code} {l.account_name}</td><td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{fmt(l.balance)}</td></tr>)}
              </Table>
            </Section>
            <Section title="Supplier bills in Purchase (not in the ledger)">
              <Table head={['Bill', 'Supplier', 'Due', 'Balance']} empty="No open supplier bills">
                {d.purchase_bills.map((b) => <tr key={b.id}><td style={td}>{b.invoice_number}{b.supplier_inv_no ? <div style={{ fontSize: 11, color: '#94a3b8' }}>{b.supplier_inv_no}</div> : null}</td><td style={td}>{b.supplier_name}</td>
                  <td style={{ ...td, color: b.days_overdue ? R : '#1e293b' }}>{b.due_date || '—'}</td><td style={{ ...td, textAlign: 'right' }}>{fmt(b.balance_due)}</td></tr>)}
              </Table>
            </Section>
          </div>
        </>
      )}
      {paying && <PayExpense entry={paying} lookups={lookups} onClose={() => setPaying(null)} onDone={() => { setPaying(null); load(); }} />}
      {open && lookups && <ExpenseDetail id={open} lookups={lookups} userId={user?.id} canApprove={hasPermission('EXP_ENTRY', 'approve')} canPay={hasPermission('EXP_PAY', 'create')} onClose={() => setOpen(null)} onChanged={load} />}
    </AppLayout>
  );
}
