import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, CheckCircle2, RefreshCw, XCircle, FileText, Edit2 } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import {
  getContractsAPI, getContractAPI, createContractAPI, updateContractAPI, activateContractAPI, cancelContractAPI, renewContractAPI,
  invoiceBillingAPI, getBillingDueAPI, getServiceCustomersAPI, getLiftsAPI,
} from '../../api/service';
import { Header, Table, Pill, Modal, Field, Row, Section, Info, td, ipt, btn, fmt, label, todayStr, useRunner, setter, G, B, A, R } from './ui';

const FREQ = ['monthly', 'quarterly', 'half_yearly', 'yearly'];

function ContractForm({ value, onClose, onSaved }) {
  const [f, setF] = useState(value);
  const [customers, setCustomers] = useState([]);
  const [lifts, setLifts] = useState([]);
  const set = setter(setF);
  const [run, busy] = useRunner();
  useEffect(() => { getServiceCustomersAPI().then((r) => setCustomers(r.data.data || [])).catch(() => {}); }, []);
  useEffect(() => {
    if (!f.customer_id) { setLifts([]); return; }
    getLiftsAPI({ customer_id: f.customer_id, limit: 500 }).then((r) => setLifts((r.data.data || []).filter((l) => l.status !== 'decommissioned'))).catch(() => {});
  }, [f.customer_id]);
  const toggle = (id) => setF((p) => ({ ...p, lift_ids: p.lift_ids.includes(id) ? p.lift_ids.filter((x) => x !== id) : [...p.lift_ids, id] }));
  const save = async () => {
    const { id, ...body } = f;
    const r = await run(() => (id ? updateContractAPI(id, body) : createContractAPI(body)), 'Saved');
    if (r) onSaved(id || r.data?.data?.id);
  };
  return (
    <Modal title={f.id ? `Edit ${f.contract_number}` : 'New maintenance contract'} onClose={onClose} width={720}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy || !f.customer_id || !f.start_date} onClick={save}>Save as draft</button></>}>
      <Row>
        <Field label="Customer *" flex={2}><select style={ipt} value={f.customer_id || ''} disabled={!!f.id} onChange={(e) => setF((p) => ({ ...p, customer_id: e.target.value, lift_ids: [] }))}><option value="">Choose…</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}</select></Field>
        <Field label="Type"><select style={ipt} value={f.contract_type} onChange={set('contract_type')}><option value="comprehensive">Comprehensive (parts included)</option><option value="non_comprehensive">Non-comprehensive (labour only)</option></select></Field>
      </Row>
      <Row>
        <Field label="Start *"><input type="date" style={ipt} value={f.start_date || ''} onChange={set('start_date')} /></Field>
        <Field label="End (blank = 1 year)"><input type="date" style={ipt} value={f.end_date || ''} onChange={set('end_date')} /></Field>
        <Field label="Visits per year"><input type="number" min="1" max="52" style={ipt} value={f.visits_per_year} onChange={set('visits_per_year')} /></Field>
      </Row>
      <Row>
        <Field label="Contract value (AED, excl. VAT) *"><input type="number" style={ipt} value={f.contract_value} onChange={set('contract_value')} /></Field>
        <Field label="VAT %"><input type="number" style={ipt} value={f.vat_pct} onChange={set('vat_pct')} /></Field>
        <Field label="Billing in advance"><select style={ipt} value={f.billing_frequency} onChange={set('billing_frequency')}>{FREQ.map((x) => <option key={x} value={x}>{label(x)}</option>)}</select></Field>
      </Row>
      <Row>
        <Field label="Emergency response (minutes)"><input type="number" style={ipt} value={f.response_emergency_min} onChange={set('response_emergency_min')} /></Field>
        <Field label="Urgent response (hours)"><input type="number" style={ipt} value={f.response_normal_hours} onChange={set('response_normal_hours')} /></Field>
      </Row>
      <Field label={`Lifts covered (${f.lift_ids.length})`}>
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, maxHeight: 180, overflow: 'auto', padding: 6 }}>
          {!f.customer_id ? <div style={{ color: '#94a3b8', fontSize: 12, padding: 6 }}>Choose the customer first</div>
            : lifts.length === 0 ? <div style={{ color: '#94a3b8', fontSize: 12, padding: 6 }}>This customer has no lifts in the register yet</div>
              : lifts.map((l) => (
                <label key={l.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 6px', fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={f.lift_ids.includes(l.id)} onChange={() => toggle(l.id)} />
                  <b>{l.unit_code}</b> {l.building_name} · {label(l.unit_type)}
                  {l.contract_number && <span style={{ fontSize: 11, color: A }}>(now under {l.contract_number} to {l.contract_end})</span>}
                </label>
              ))}
        </div>
      </Field>
      <Field label="Notes"><textarea rows={2} style={ipt} value={f.notes || ''} onChange={set('notes')} /></Field>
    </Modal>
  );
}

function ContractDetail({ id, onClose, onChanged, onEdit, can }) {
  const [c, setC] = useState(null);
  const load = useCallback(async () => { const r = await getContractAPI(id); setC(r.data.data); }, [id]);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const [run, busy] = useRunner(async () => { await load(); onChanged(); });
  if (!c) return <Modal title="Contract" onClose={onClose}>Loading…</Modal>;
  const activate = () => window.confirm(`Activate ${c.contract_number}? This schedules ${c.visits_per_year} visits a year for each lift and the ${label(c.billing_frequency).toLowerCase()} billing.`) && run(() => activateContractAPI(c.id));
  const cancel = () => { const reason = window.prompt('Reason for cancelling'); if (reason !== null) run(() => cancelContractAPI(c.id, { reason })); };
  const renew = () => { const pct = window.prompt('Price increase % for the renewal', '0'); if (pct !== null) run(() => renewContractAPI(c.id, { increase_pct: pct })).then((r) => r && onChanged(r.data?.data?.id)); };
  const invoice = (b) => window.confirm(`Raise a sales invoice of AED ${fmt(b.total_amount)} for period ${b.period_no} (${b.period_start} to ${b.period_end})?`) && run(() => invoiceBillingAPI(c.id, b.id, { invoice_date: todayStr() }));
  return (
    <Modal title={`${c.contract_number} · ${c.customer_name}`} onClose={onClose} width={900}
      footer={<>
        {c.status === 'draft' && can.edit && <button style={btn('#f1f5f9', '#475569')} onClick={() => onEdit(c)}><Edit2 size={12} /> Edit</button>}
        {c.status === 'draft' && can.approve && <button style={btn(G)} disabled={busy} onClick={activate}><CheckCircle2 size={12} /> Activate</button>}
        {['active', 'expired'].includes(c.status) && !c.renewed_to_id && can.create && <button style={btn(B)} disabled={busy} onClick={renew}><RefreshCw size={12} /> Renew</button>}
        {['draft', 'active'].includes(c.status) && can.approve && <button style={btn('#fef2f2', R)} disabled={busy} onClick={cancel}><XCircle size={12} /> Cancel contract</button>}
      </>}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}><Pill value={c.status} /><Pill value={c.contract_type === 'comprehensive' ? 'comprehensive' : 'labour_only'}>{label(c.contract_type)}</Pill>
        {c.status === 'active' && c.days_to_expiry <= 60 && <Pill value="expiring">Expires in {c.days_to_expiry} days</Pill>}</div>
      <Info items={[
        ['Period', `${c.start_date} to ${c.end_date}`], ['Value (excl. VAT)', `AED ${fmt(c.contract_value)}`], ['VAT', `${c.vat_pct}%`], ['Billing', `${label(c.billing_frequency)}, in advance`],
        ['Visits per year', c.visits_per_year], ['Emergency response', `${c.response_emergency_min} min`], ['Urgent response', `${c.response_normal_hours} h`], ['Invoiced so far', `AED ${fmt(c.invoiced_amount)}`],
        c.renewed_from_id && ['Renewal of', `contract #${c.renewed_from_id}`], c.renewed_to_id && ['Renewed by', `contract #${c.renewed_to_id}`], c.cancelled_reason && ['Cancelled because', c.cancelled_reason],
      ]} />
      {c.status !== 'draft' && <div style={{ fontSize: 12, color: '#64748b', marginTop: 10 }}>Visits: {c.visits_summary.completed} of {c.visits_summary.total} done · <span style={{ color: c.visits_summary.overdue ? R : '#64748b' }}>{c.visits_summary.overdue} overdue</span> · {c.visits_summary.missed} missed</div>}
      <Section title={`Lifts (${c.lifts.length})`}>
        <Table head={['Unit', 'Building', 'Type', 'Last service', 'Status']} empty="No lifts: edit the contract and tick its lifts">
          {c.lifts.map((l) => <tr key={l.id}><td style={td}><b>{l.unit_code}</b></td><td style={td}>{l.building_name}</td><td style={td}>{label(l.unit_type)}</td><td style={td}>{l.last_service_date || '—'}</td><td style={td}><Pill value={l.status} /></td></tr>)}
        </Table>
      </Section>
      {c.billings.length > 0 && (
        <Section title="Billing schedule">
          <Table head={['#', 'Period', 'Due', 'Amount', 'VAT', 'Total', 'Invoice', '']}>
            {c.billings.map((b) => (
              <tr key={b.id} style={{ background: b.overdue ? '#fffbeb' : 'white' }}>
                <td style={td}>{b.period_no}</td><td style={td}>{b.period_start} to {b.period_end}</td><td style={td}>{b.due_date}</td>
                <td style={td}>{fmt(b.amount)}</td><td style={td}>{fmt(b.vat_amount)}</td><td style={td}><b>{fmt(b.total_amount)}</b></td>
                <td style={td}>{b.invoice_number || <Pill value={b.overdue ? 'expiring' : b.status}>{b.overdue ? 'Due' : label(b.status)}</Pill>}</td>
                <td style={{ ...td, textAlign: 'right' }}>{b.status === 'scheduled' && can.bill && <button style={btn(A)} disabled={busy} onClick={() => invoice(b)}><FileText size={12} /> Invoice</button>}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </Modal>
  );
}

function BillingRun({ can }) {
  const [d, setD] = useState({ data: [], total_due: 0 });
  const load = useCallback(async () => { const r = await getBillingDueAPI(); setD(r.data); }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const [run, busy] = useRunner(load);
  return (
    <>
      <div style={{ fontSize: 13, color: '#64748b', marginBottom: 10 }}>Contract periods due up to today and not yet invoiced: <b style={{ color: '#1e293b' }}>AED {fmt(d.total_due)}</b> incl. VAT. Each invoice goes to Sales Invoices, where Finance collects it.</div>
      <Table head={['Contract', 'Customer', 'Period', 'Due', 'Total', '']} empty="Nothing to invoice">
        {d.data.map((b) => (
          <tr key={b.id}>
            <td style={td}><b>{b.contract_number}</b> · {b.period_no}</td><td style={td}>{b.customer_name}</td><td style={td}>{b.period_start} to {b.period_end}</td>
            <td style={td}>{b.due_date}</td><td style={td}><b>AED {fmt(b.total_amount)}</b></td>
            <td style={{ ...td, textAlign: 'right' }}>{can.bill && <button style={btn(A)} disabled={busy} onClick={() => run(() => invoiceBillingAPI(b.contract_id, b.id, { invoice_date: todayStr() }))}><FileText size={12} /> Invoice</button>}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

const EMPTY = { customer_id: '', contract_type: 'comprehensive', start_date: '', end_date: '', visits_per_year: 12, billing_frequency: 'quarterly', contract_value: '', vat_pct: 5, response_emergency_min: 60, response_normal_hours: 4, lift_ids: [], notes: '' };

export default function ContractsPage() {
  const { hasPermission } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') || 'contracts');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState({ search: '', status: '' });
  const [form, setForm] = useState(null);
  const [open, setOpen] = useState(params.get('id') ? Number(params.get('id')) : null);
  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await getContractsAPI({ ...q, limit: 500 }); setRows(r.data.data || []); } catch { /* shown by the API layer */ }
    setLoading(false);
  }, [q]);
  useEffect(() => { load(); }, [load]);
  const can = { create: hasPermission('SRV_AMC', 'create'), edit: hasPermission('SRV_AMC', 'edit'), approve: hasPermission('SRV_AMC', 'approve'), bill: hasPermission('SRV_BILL', 'create') };
  const editContract = async (c) => {
    setOpen(null);
    setForm({ ...c, lift_ids: c.lifts.map((l) => l.id) });
  };
  return (
    <AppLayout title="Maintenance Contracts">
      <Header title="Maintenance Contracts (AMC)" sub="Activating a contract schedules its maintenance visits and its billing">
        {can.create && <button style={btn(G)} onClick={() => setForm(EMPTY)}><Plus size={13} /> New contract</button>}
      </Header>
      <div className="tab-list" style={{ marginBottom: 12 }}>
        {[['contracts', 'Contracts'], ['billing', 'Billing due']].map(([k, l]) => <button key={k} className={`tab-item${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'billing' ? <BillingRun can={can} /> : (
        <>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <Search size={14} style={{ position: 'absolute', left: 9, top: 9, color: '#94a3b8' }} />
              <input style={{ ...ipt, paddingLeft: 28 }} placeholder="Contract number or customer…" value={q.search} onChange={(e) => setQ((p) => ({ ...p, search: e.target.value }))} />
            </div>
            <select style={{ ...ipt, width: 160 }} value={q.status} onChange={(e) => setQ((p) => ({ ...p, status: e.target.value }))}><option value="">All statuses</option>{['draft', 'active', 'expired', 'cancelled'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
          </div>
          <Table loading={loading} head={['Contract', 'Customer', 'Type', 'Lifts', 'Period', 'Value', 'Visits / yr', 'Billing due', 'Status']} empty="No contracts yet">
            {rows.map((c) => (
              <tr key={c.id} onClick={() => setOpen(c.id)} style={{ cursor: 'pointer' }}>
                <td style={td}><b>{c.contract_number}</b></td><td style={td}>{c.customer_name}</td><td style={td}>{label(c.contract_type)}</td><td style={td}>{c.lift_count}</td>
                <td style={td}>{c.start_date} to {c.end_date}{c.status === 'active' && c.days_to_expiry <= 60 && <div style={{ fontSize: 11, color: c.days_to_expiry <= 30 ? R : A, fontWeight: 700 }}>{c.days_to_expiry} days left</div>}</td>
                <td style={td}>AED {fmt(c.contract_value)}</td><td style={td}>{c.visits_per_year}</td>
                <td style={{ ...td, color: c.billing_due ? A : '#94a3b8', fontWeight: c.billing_due ? 700 : 400 }}>{c.billing_due || '—'}</td>
                <td style={td}><Pill value={c.status} />{c.renewed_to_id ? <div style={{ fontSize: 11, color: '#64748b' }}>renewed</div> : null}</td>
              </tr>
            ))}
          </Table>
        </>
      )}
      {open && <ContractDetail id={open} can={can} onClose={() => setOpen(null)} onEdit={editContract} onChanged={(newId) => { load(); if (newId) setOpen(newId); }} />}
      {form && <ContractForm value={form} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); load(); setOpen(id); }} />}
    </AppLayout>
  );
}
