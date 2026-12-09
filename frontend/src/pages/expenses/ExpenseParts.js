import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  createExpenseAPI, updateExpenseAPI, submitExpenseAPI, postExpenseAPI, rejectExpenseAPI, voidExpenseAPI, payExpenseAPI, deleteExpenseAPI, getExpenseAPI,
} from '../../api/expenses';
import { Modal, Field, Row, Section, Info, Pill, Table, td, ipt, btn, fmt, label, todayStr, useRunner, setter, G, B, A, R } from '../service/ui';

export const NATURE = {
  asset: { label: 'Asset (capitalised)', tone: 'purple' },
  liability: { label: 'Liability payment', tone: 'blue' },
  direct: { label: 'Direct project cost', tone: 'amber' },
  overhead: { label: 'Company overhead', tone: 'gray' },
};
export const STATUS_TONE = { draft: 'gray', submitted: 'blue', posted: 'green', rejected: 'amber', void: 'red' };
export const PAY_TONE = { paid: 'green', partial: 'amber', unpaid: 'red' };
export const thisMonth = () => todayStr().slice(0, 7);
export const aed = (n) => `AED ${fmt(n)}`;

const EMPTY = {
  expense_date: todayStr(), class_code: '', category_id: '', description: '', amount: '', vat_amount: '0', supplier_id: '', payee_name: '',
  invoice_no: '', employee_id: '', project_id: '', customer_id: '', payment_mode: 'cash', bank_account_id: '', due_date: '',
  register_asset: 0, useful_life_years: '', duplicate_reason: '',
};

// New or edited expense
export function ExpenseForm({ lookups, entry, onClose, onDone }) {
  const [f, setF] = useState(() => (entry ? {
    ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, entry[k] ?? EMPTY[k]])), class_code: entry.class_code, duplicate_reason: entry.duplicate_reason || '',
  } : { ...EMPTY }));
  const set = setter(setF);
  const [dup, setDup] = useState(entry?.duplicate_reason ? 'Accepted earlier as a possible duplicate.' : '');
  const [busy, setBusy] = useState(false);
  const cats = useMemo(() => lookups.categories.filter((c) => !f.class_code || c.class_code === f.class_code), [lookups, f.class_code]);
  const cat = lookups.categories.find((c) => String(c.id) === String(f.category_id));
  const mode = lookups.payment_modes.find((m) => m.value === f.payment_mode);
  const paymentOnly = cat && (cat.class_code === 'LIAB' || ['AST-AR', 'AST-ADV'].includes(cat.code));
  const modes = lookups.payment_modes.filter((m) => !paymentOnly || m.paid);
  useEffect(() => { if (cat && !Number(cat.vat_applicable)) setF((p) => ({ ...p, vat_amount: '0' })); }, [cat]);
  useEffect(() => { if (paymentOnly && mode && !mode.paid) setF((p) => ({ ...p, payment_mode: 'bank' })); }, [paymentOnly, mode]);
  const total = (Number(f.amount) || 0) + (Number(f.vat_amount) || 0);
  const req = (flag) => (cat && Number(cat[flag]) ? ' *' : '');
  const save = async (then) => {
    setBusy(true);
    const body = { ...f, submit: then === 'submit' || then === 'post' };
    try {
      const r = entry ? await updateExpenseAPI(entry.id, body) : await createExpenseAPI(body);
      const id = entry ? entry.id : r.data.data.id;
      if (entry && body.submit) await submitExpenseAPI(id);
      // Saved: a posting error (e.g. a closed month) leaves it submitted
      let msg = r?.data?.message || 'Expense saved';
      if (entry && body.submit) msg = `${entry.expense_no} submitted for approval`;
      if (then === 'post') {
        const p = await postExpenseAPI(id, { bank_account_id: f.bank_account_id || undefined }).catch(() => null);
        if (p) msg = p.data.message;
      }
      toast.success(msg);
      onDone(id);
    } catch (err) {
      const msg = err?.response?.data?.message || '';
      if (err?.response?.status === 409 && msg.startsWith('Possible duplicate')) setDup(msg);
    } finally { setBusy(false); }
  };
  const ok = f.category_id && f.description && Number(f.amount) > 0 && f.expense_date && (!dup || f.duplicate_reason || entry?.duplicate_reason);
  return (
    <Modal title={entry ? `Edit ${entry.expense_no}` : 'New expense'} onClose={onClose} width={760}
      footer={<>
        <button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button>
        <button style={btn('#e2e8f0', '#1e293b')} disabled={busy || !ok} onClick={() => save('draft')}>Save draft</button>
        <button style={btn(B)} disabled={busy || !ok} onClick={() => save('submit')}>Save &amp; submit for approval</button>
        {lookups.can_approve && <button style={btn(G)} disabled={busy || !ok} onClick={() => save('post')}>Save &amp; post</button>}
      </>}>
      <Row>
        <Field label="Date *" flex={0.7}><input type="date" max={todayStr()} style={ipt} value={f.expense_date} onChange={set('expense_date')} /></Field>
        <Field label="Class *"><select style={ipt} value={f.class_code} onChange={(e) => setF((p) => ({ ...p, class_code: e.target.value, category_id: '' }))}>
          <option value="">All classes</option>{lookups.classes.map((c) => <option key={c.code} value={c.code}>{c.sort}. {c.name}</option>)}
        </select></Field>
        <Field label="Category *" flex={1.3}><select style={ipt} value={f.category_id} onChange={(e) => {
          const c = lookups.categories.find((x) => String(x.id) === e.target.value);
          setF((p) => ({ ...p, category_id: e.target.value, class_code: c ? c.class_code : p.class_code, register_asset: c?.asset_category ? p.register_asset : 0 }));
        }}>
          <option value="">Choose…</option>
          {lookups.classes.filter((cl) => !f.class_code || cl.code === f.class_code).map((cl) => (
            <optgroup key={cl.code} label={cl.name}>{cats.filter((c) => c.class_code === cl.code).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
          ))}
        </select></Field>
      </Row>
      {cat && (
        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', fontSize: 12, color: '#475569', marginBottom: 10 }}>
          <Pill tone={NATURE[cat.cost_type]?.tone}>{NATURE[cat.cost_type]?.label}</Pill>{' '}
          Posts to account <b>{cat.account_code}</b>.{cat.description ? ` ${cat.description}.` : ''}{!Number(cat.vat_applicable) ? ' No VAT.' : ''}
        </div>
      )}
      <Field label="Description *"><input style={ipt} value={f.description} onChange={set('description')} placeholder="What was bought or paid" /></Field>
      <Row>
        <Field label="Amount before VAT (AED) *"><input type="number" min="0" step="0.01" style={ipt} value={f.amount} onChange={set('amount')} /></Field>
        <Field label="VAT (AED)">
          <div style={{ display: 'flex', gap: 6 }}>
            <input type="number" min="0" step="0.01" style={ipt} disabled={cat && !Number(cat.vat_applicable)} value={f.vat_amount} onChange={set('vat_amount')} />
            <button type="button" style={btn('#eff6ff', B)} disabled={!f.amount || (cat && !Number(cat.vat_applicable))} onClick={() => setF((p) => ({ ...p, vat_amount: (Math.round(Number(p.amount) * 5) / 100).toFixed(2) }))}>+5%</button>
          </div>
        </Field>
        <Field label="Total"><div style={{ ...ipt, background: '#f8fafc', fontWeight: 700 }}>{aed(total)}</div></Field>
      </Row>
      <Row>
        <Field label={`Supplier${req('requires_supplier')}`}><select style={ipt} value={f.supplier_id} onChange={set('supplier_id')}><option value="">—</option>{lookups.suppliers.map((s) => <option key={s.id} value={s.id}>{s.company_name}</option>)}</select></Field>
        <Field label="Or payee (not a supplier)"><input style={ipt} disabled={!!f.supplier_id} value={f.supplier_id ? '' : f.payee_name} onChange={set('payee_name')} placeholder="e.g. ENOC, RTA, Etisalat" /></Field>
        <Field label="Invoice / receipt no."><input style={ipt} value={f.invoice_no} onChange={set('invoice_no')} /></Field>
      </Row>
      <Row>
        <Field label={`Employee${req('requires_employee') || (f.payment_mode === 'employee' ? ' *' : '')}`}><select style={ipt} value={f.employee_id} onChange={set('employee_id')}><option value="">—</option>{lookups.employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}{e.designation ? ` · ${e.designation}` : ''}</option>)}</select></Field>
        <Field label={`Project${req('requires_project')}`}><select style={ipt} value={f.project_id} onChange={set('project_id')}><option value="">— company overhead —</option>{lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.project_number} · {p.project_name}</option>)}</select></Field>
        {cat && Number(cat.requires_customer) ? <Field label="Customer *"><select style={ipt} value={f.customer_id} onChange={set('customer_id')}><option value="">Choose…</option>{lookups.customers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}</select></Field> : null}
      </Row>
      <Row>
        <Field label="Paid by *"><select style={ipt} value={f.payment_mode} onChange={set('payment_mode')}>{modes.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></Field>
        {f.payment_mode === 'bank' && lookups.can_approve && <Field label="Bank account"><select style={ipt} value={f.bank_account_id} onChange={set('bank_account_id')}><option value="">Main bank account</option>{lookups.bank_accounts.map((b) => <option key={b.id} value={b.id}>{b.account_name}</option>)}</select></Field>}
        {mode && !mode.paid && <Field label="Due date (blank = 30 days)"><input type="date" style={ipt} value={f.due_date} onChange={set('due_date')} /></Field>}
      </Row>
      {cat?.asset_category && (
        <Row>
          <Field label="Asset register"><label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', paddingTop: 6 }}><input type="checkbox" checked={!!Number(f.register_asset)} onChange={set('register_asset')} /> Add to Asset Management when posted ({cat.asset_category})</label></Field>
          {!!Number(f.register_asset) && <Field label="Useful life (years) *" flex={0.5}><input type="number" min="1" max="50" style={ipt} value={f.useful_life_years} onChange={set('useful_life_years')} /></Field>}
        </Row>
      )}
      {dup && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: 10, marginTop: 4 }}>
          <div style={{ fontSize: 12, color: '#92400e', marginBottom: 6 }}>{dup}</div>
          <Field label="Reason this is not a duplicate *"><input style={ipt} value={f.duplicate_reason} onChange={set('duplicate_reason')} placeholder="e.g. second delivery, different vehicle" /></Field>
        </div>
      )}
    </Modal>
  );
}

// Record a payment of an outstanding expense
export function PayExpense({ entry, lookups, onClose, onDone }) {
  const [f, setF] = useState({ payment_date: todayStr(), amount: entry.balance_due, payment_mode: 'bank', bank_account_id: '', reference: '', notes: '' });
  const set = setter(setF);
  const [run, busy] = useRunner();
  return (
    <Modal title={`Pay ${entry.expense_no} · ${entry.payee_name || entry.employee_name || ''}`} onClose={onClose} width={540}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button>
        <button style={btn(G)} disabled={busy || !(Number(f.amount) > 0)} onClick={async () => { if (await run(() => payExpenseAPI(entry.id, f))) onDone(); }}>Record payment</button></>}>
      <div style={{ fontSize: 13, marginBottom: 10 }}>Outstanding: <b>{aed(entry.balance_due)}</b> of {aed(entry.total_amount)}{entry.due_date ? ` · due ${entry.due_date}` : ''}</div>
      <Row>
        <Field label="Payment date *"><input type="date" max={todayStr()} style={ipt} value={f.payment_date} onChange={set('payment_date')} /></Field>
        <Field label="Amount *"><input type="number" min="0" step="0.01" style={ipt} value={f.amount} onChange={set('amount')} /></Field>
      </Row>
      <Row>
        <Field label="Paid by"><select style={ipt} value={f.payment_mode} onChange={set('payment_mode')}>{lookups.settle_modes.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></Field>
        {f.payment_mode === 'bank' && <Field label="Bank account"><select style={ipt} value={f.bank_account_id} onChange={set('bank_account_id')}><option value="">Main bank account</option>{lookups.bank_accounts.map((b) => <option key={b.id} value={b.id}>{b.account_name}</option>)}</select></Field>}
      </Row>
      <Field label="Reference (cheque / transfer no.)"><input style={ipt} value={f.reference} onChange={set('reference')} /></Field>
    </Modal>
  );
}

// One expense: details, ledger entries, payments, audit trail and actions
export function ExpenseDetail({ id, lookups, canApprove, canPay, userId, onClose, onChanged }) {
  const [e, setE] = useState(null);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [bank, setBank] = useState('');
  const load = async () => { const r = await getExpenseAPI(id); setE(r.data.data); };
  useEffect(() => { load().catch(() => onClose()); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [run, busy] = useRunner(async () => { await load(); onChanged(); });
  if (!e) return null;
  const mine = Number(e.created_by) === Number(userId);
  const canChange = ['draft', 'rejected'].includes(e.status) && (mine || canApprove);
  const ask = (q) => { const v = window.prompt(q); return v && v.trim() ? v.trim() : null; };
  return (
    <>
      <Modal title={<span>{e.expense_no} · {e.category_name} <Pill tone={STATUS_TONE[e.status]} value={e.status} /></span>} onClose={onClose} width={880}
        footer={<>
          {canChange && <button style={btn('#fef2f2', R)} disabled={busy} onClick={() => window.confirm(`Delete ${e.expense_no}?`) && run(() => deleteExpenseAPI(e.id), 'Deleted').then((r) => r && onClose())}>Delete</button>}
          {canChange && <button style={btn('#e2e8f0', '#1e293b')} onClick={() => setEditing(true)}>Edit</button>}
          {canChange && <button style={btn(B)} disabled={busy} onClick={() => run(() => submitExpenseAPI(e.id))}>Submit for approval</button>}
          {canApprove && e.status === 'submitted' && <button style={btn('#fffbeb', A)} disabled={busy} onClick={() => { const r = ask('Reason for sending it back:'); if (r) run(() => rejectExpenseAPI(e.id, { reason: r })); }}>Reject</button>}
          {canApprove && ['submitted', 'draft'].includes(e.status) && <>
            {e.payment_mode === 'bank' && !e.bank_account_id && lookups.bank_accounts.length > 0 && <select style={{ ...ipt, width: 190 }} value={bank} onChange={(x) => setBank(x.target.value)}><option value="">Main bank account</option>{lookups.bank_accounts.map((b) => <option key={b.id} value={b.id}>{b.account_name}</option>)}</select>}
            <button style={btn(G)} disabled={busy} onClick={() => run(() => postExpenseAPI(e.id, { bank_account_id: bank || undefined }))}>Approve &amp; post</button>
          </>}
          {canPay && e.status === 'posted' && e.balance_due > 0 && <button style={btn(G)} onClick={() => setPaying(true)}>Record payment</button>}
          {canApprove && e.status === 'posted' && <button style={btn('#fef2f2', R)} disabled={busy} onClick={() => { const r = ask(`Void ${e.expense_no}? A reversing entry is posted. Reason:`); if (r) run(() => voidExpenseAPI(e.id, { reason: r })); }}>Void</button>}
        </>}>
        <Info items={[
          ['Date', e.expense_date], ['Class', e.class_name], ['Category', e.category_name], ['Nature', <Pill key="n" tone={NATURE[e.cost_type]?.tone}>{NATURE[e.cost_type]?.label}</Pill>],
          ['Description', e.description], ['Payee', e.payee_name], ['Invoice no.', e.invoice_no], ['Employee', e.employee_name],
          ['Project', e.project_number ? `${e.project_number} · ${e.project_name}` : 'Company overhead'],
          ['Amount', aed(e.amount)], ['VAT', aed(e.vat_amount)], ['Total', <b key="t">{aed(e.total_amount)}</b>],
          ['Paid by', e.payment_mode_label], e.due_date && ['Due date', e.due_date],
          e.status === 'posted' && ['Payment', <span key="p"><Pill tone={PAY_TONE[e.payment_status]} value={e.payment_status} /> {e.balance_due > 0 ? `${aed(e.balance_due)} due` : ''}</span>],
          e.fixed_asset_id && ['Asset register', 'Added to Asset Management'],
          ['Entered by', e.created_by_name],
        ]} />
        {e.reject_reason && e.status === 'rejected' && <div style={{ marginTop: 10, background: '#fffbeb', borderRadius: 8, padding: 10, fontSize: 13, color: '#92400e' }}>Sent back: {e.reject_reason}</div>}
        {e.duplicate_reason && <div style={{ marginTop: 10, background: '#f8fafc', borderRadius: 8, padding: 10, fontSize: 12, color: '#475569' }}>Accepted as not a duplicate: {e.duplicate_reason}</div>}
        {e.status === 'void' && <div style={{ marginTop: 10, background: '#fef2f2', borderRadius: 8, padding: 10, fontSize: 13, color: R }}>Voided on {e.void_date}: {e.void_reason}</div>}
        {e.journals?.length > 0 && (
          <Section title="Ledger entries">
            {e.journals.map((j) => (
              <div key={j.id} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 12, color: '#475569', margin: '4px 0' }}><b>{j.entry_no}</b> · {j.entry_date} · {j.description} <Pill value={j.status} tone={j.status === 'reversed' ? 'gray' : 'green'} /></div>
                <Table head={['Account', 'Description', 'Debit', 'Credit']}>
                  {j.lines.map((l, i) => (
                    <tr key={i}><td style={td}>{l.account_code} {l.account_name}</td><td style={td}>{l.description}</td>
                      <td style={{ ...td, textAlign: 'right' }}>{l.debit ? fmt(l.debit) : ''}</td><td style={{ ...td, textAlign: 'right' }}>{l.credit ? fmt(l.credit) : ''}</td></tr>
                  ))}
                </Table>
              </div>
            ))}
          </Section>
        )}
        {e.payments?.length > 0 && (
          <Section title="Payments">
            <Table head={['No.', 'Date', 'Paid by', 'Reference', 'Amount']}>
              {e.payments.map((p) => <tr key={p.id}><td style={td}>{p.payment_no}</td><td style={td}>{p.payment_date}</td><td style={td}>{label(p.payment_mode)}</td><td style={td}>{p.reference || '—'}</td><td style={{ ...td, textAlign: 'right' }}>{fmt(p.amount)}</td></tr>)}
            </Table>
          </Section>
        )}
        <Section title="Audit trail">
          <Table head={['When', 'Who', 'Action', 'Status', 'Note']}>
            {e.events.map((x) => (
              <tr key={x.id}><td style={{ ...td, whiteSpace: 'nowrap' }}>{new Date(x.created_at).toLocaleString('en-GB')}</td><td style={td}>{x.user_name}</td><td style={td}>{label(x.action)}</td>
                <td style={td}>{x.from_status ? `${label(x.from_status)} → ` : ''}{label(x.to_status)}</td><td style={td}>{x.note || ''}</td></tr>
            ))}
          </Table>
        </Section>
      </Modal>
      {editing && <ExpenseForm lookups={lookups} entry={e} onClose={() => setEditing(false)} onDone={() => { setEditing(false); load(); onChanged(); }} />}
      {paying && <PayExpense entry={e} lookups={lookups} onClose={() => setPaying(false)} onDone={() => { setPaying(false); load(); onChanged(); }} />}
    </>
  );
}
