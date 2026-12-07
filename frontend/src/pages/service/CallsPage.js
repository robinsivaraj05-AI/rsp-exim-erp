import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PhoneCall, Search, AlertTriangle, FileText } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getCallsAPI, getCallAPI, createCallAPI, callActionAPI, invoiceCallAPI, getTechniciansAPI, getLiftsAPI } from '../../api/service';
import { Header, Table, Pill, Modal, Field, Row, Section, Info, td, ipt, btn, fmt, dt, mins, label, nowLocal, todayStr, useRunner, setter, G, B, A, R } from './ui';
import PartsEditor from './PartsEditor';

const PRIORITY_HELP = { emergency: 'passengers trapped or unsafe', high: 'lift stopped', normal: 'fault, lift running', low: 'minor / cosmetic' };
const COVER_TEXT = { warranty: 'Warranty: no charge', comprehensive: 'Comprehensive contract: labour and parts included', labour_only: 'Non-comprehensive contract: parts are charged', chargeable: 'No contract or warranty: labour and parts are charged' };

function NewCall({ techs, onClose, onDone }) {
  const [f, setF] = useState({ lift_id: '', reported_at: nowLocal(), caller_name: '', caller_phone: '', priority: 'normal', passengers_trapped: 0, lift_stopped: 0, description: '', assigned_to: '' });
  const [lifts, setLifts] = useState([]);
  const [search, setSearch] = useState('');
  const set = setter(setF);
  const [run, busy] = useRunner();
  useEffect(() => { getLiftsAPI({ limit: 1000 }).then((r) => setLifts((r.data.data || []).filter((l) => l.status !== 'decommissioned'))).catch(() => {}); }, []);
  const shown = lifts.filter((l) => !search || [l.unit_code, l.building_name, l.customer_name, l.serial_number].some((v) => String(v || '').toLowerCase().includes(search.toLowerCase())));
  const lift = lifts.find((l) => String(l.id) === String(f.lift_id));
  const save = async () => {
    const r = await run(() => createCallAPI({ ...f, reported_at: new Date(f.reported_at).toISOString() }));
    if (r) onDone(r.data?.data?.id);
  };
  return (
    <Modal title="Log a breakdown call" onClose={onClose} width={680}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(f.passengers_trapped ? R : G)} disabled={busy || !f.lift_id} onClick={save}><PhoneCall size={12} /> Log call</button></>}>
      <Field label="Find the lift (unit code, building, customer, serial)">
        <input style={{ ...ipt, marginBottom: 6 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type to filter…" />
        <select style={ipt} size={5} value={f.lift_id} onChange={set('lift_id')}>{shown.map((l) => <option key={l.id} value={l.id}>{l.unit_code} · {l.building_name} · {l.customer_name}</option>)}</select>
      </Field>
      {lift && <div style={{ fontSize: 12, marginBottom: 10, color: '#475569' }}>
        {lift.contract_number ? `Under ${lift.contract_number} (${label(lift.contract_type)})` : lift.under_warranty ? `Under warranty to ${lift.warranty_end}` : 'No contract or warranty: the call will be chargeable'}
        {lift.open_calls ? <span style={{ color: A, fontWeight: 700 }}> · {lift.open_calls} call(s) already open</span> : null}
      </div>}
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', background: f.passengers_trapped ? '#fef2f2' : '#f8fafc', border: `1px solid ${f.passengers_trapped ? '#fecaca' : '#e2e8f0'}`, borderRadius: 8, padding: '8px 10px', marginBottom: 10, fontWeight: 700, color: f.passengers_trapped ? R : '#1e293b', cursor: 'pointer' }}>
        <input type="checkbox" checked={!!f.passengers_trapped} onChange={set('passengers_trapped')} /> <AlertTriangle size={14} /> Passengers trapped (emergency)
      </label>
      <Row>
        <Field label="Priority"><select style={ipt} disabled={!!f.passengers_trapped} value={f.passengers_trapped ? 'emergency' : f.priority} onChange={set('priority')}>{Object.keys(PRIORITY_HELP).map((p) => <option key={p} value={p}>{label(p)}: {PRIORITY_HELP[p]}</option>)}</select></Field>
        <Field label="Reported at"><input type="datetime-local" style={ipt} value={f.reported_at} onChange={set('reported_at')} /></Field>
      </Row>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, marginBottom: 10 }}><input type="checkbox" checked={!!f.lift_stopped || !!f.passengers_trapped} disabled={!!f.passengers_trapped} onChange={set('lift_stopped')} /> Lift is stopped (mark it out of service)</label>
      <Row>
        <Field label="Caller"><input style={ipt} value={f.caller_name} onChange={set('caller_name')} /></Field>
        <Field label="Phone"><input style={ipt} value={f.caller_phone} onChange={set('caller_phone')} /></Field>
      </Row>
      <Field label="What is wrong"><textarea rows={2} style={ipt} value={f.description} onChange={set('description')} /></Field>
      <Field label="Send technician now"><select style={ipt} value={f.assigned_to} onChange={set('assigned_to')}><option value="">Later</option>{techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></Field>
    </Modal>
  );
}

function CallDetail({ id, techs, onClose, onChanged, can }) {
  const [c, setC] = useState(null);
  const [step, setStep] = useState(null); // 'attend' | 'resolve'
  const [f, setF] = useState({});
  const set = setter(setF);
  const load = useCallback(async () => { const r = await getCallAPI(id); setC(r.data.data); }, [id]);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const [run, busy] = useRunner(async () => { setStep(null); await load(); onChanged(); });
  if (!c) return <Modal title="Call" onClose={onClose}>Loading…</Modal>;
  const live = ['open', 'assigned', 'in_progress'].includes(c.status);
  const iso = (v) => (v ? new Date(v).toISOString() : undefined);
  const charged = c.coverage === 'chargeable';
  return (
    <Modal title={`${c.call_number} · ${c.unit_code} ${c.building_name || ''}`} onClose={onClose} width={820}
      footer={<>
        {live && can.edit && c.status !== 'in_progress' && <button style={btn(B)} onClick={() => { setStep('attend'); setF({ attended_at: nowLocal() }); }}>Technician on site</button>}
        {live && can.edit && <button style={btn(G)} onClick={() => { setStep('resolve'); setF({ resolved_at: nowLocal(), root_cause: '', action_taken: '', lift_status_after: 'running', labour_charge: '', parts: [] }); }}>Resolve</button>}
        {c.status === 'resolved' && can.edit && <button style={btn(G)} disabled={busy} onClick={() => { const rep = window.prompt('Signed off by (customer)', c.customer_rep || ''); if (rep !== null) run(() => callActionAPI(c.id, 'close', { customer_rep: rep })); }}>Close call</button>}
        {['resolved', 'closed'].includes(c.status) && !c.sales_invoice_id && (Number(c.labour_charge) + Number(c.parts_charge)) > 0 && can.bill && (
          <button style={btn(A)} disabled={busy} onClick={() => window.confirm(`Raise a sales invoice of AED ${fmt((Number(c.labour_charge) + Number(c.parts_charge)) * 1.05)} incl. VAT?`) && run(() => invoiceCallAPI(c.id, { invoice_date: todayStr() }))}><FileText size={12} /> Invoice</button>
        )}
        {live && can.edit && <button style={btn('#fef2f2', R)} disabled={busy} onClick={() => { const reason = window.prompt('Why is the call cancelled?'); if (reason !== null) run(() => callActionAPI(c.id, 'cancel', { reason })); }}>Cancel call</button>}
      </>}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        <Pill value={c.priority} /><Pill value={c.status} /><Pill value={c.coverage}>{COVER_TEXT[c.coverage] || c.coverage}</Pill>
        {c.passengers_trapped ? <Pill value="emergency">Passengers trapped</Pill> : null}
        {c.sla_met === 1 && c.attended_at && <Pill value="valid">Response on time</Pill>}
        {c.sla_met === 0 && c.attended_at && <Pill value="overdue">Response late</Pill>}
      </div>
      <Info items={[
        ['Customer', c.customer_name], ['Site', c.site_address], ['Contract', c.contract_number], ['Caller', [c.caller_name, c.caller_phone].filter(Boolean).join(' · ') || null],
        ['Reported', dt(c.reported_at)], ['Response target', mins(c.sla_response_min)], ['Technician', c.technician_name], ['On site', c.attended_at ? `${dt(c.attended_at)} (${mins(c.response_min)})` : null],
        ['Resolved', c.resolved_at ? `${dt(c.resolved_at)} (${mins(c.resolution_min)})` : null], ['Lift after', c.lift_status_after ? label(c.lift_status_after) : null], ['Invoice', c.invoice_number], ['Signed off by', c.customer_rep],
      ]} />
      <Section title="Fault"><div style={{ fontSize: 13 }}>{c.description || '—'}</div></Section>
      {c.action_taken && <Section title="Work done"><div style={{ fontSize: 13 }}><b>Cause:</b> {c.root_cause || '—'}<br /><b>Action:</b> {c.action_taken}</div></Section>}
      {c.parts.length > 0 && (
        <Section title="Parts">
          <Table head={['Part', 'Qty', 'Price', 'Charged']}>
            {c.parts.map((p) => <tr key={p.id}><td style={td}>{p.description}</td><td style={td}>{p.quantity}</td><td style={td}>{fmt(p.unit_price)}</td><td style={td}>{p.chargeable ? 'Yes' : 'Covered'}</td></tr>)}
          </Table>
        </Section>
      )}
      {(Number(c.labour_charge) + Number(c.parts_charge)) > 0 && <div style={{ fontSize: 13, marginTop: 10 }}>Chargeable: labour AED {fmt(c.labour_charge)} + parts AED {fmt(c.parts_charge)}</div>}
      {live && can.edit && (
        <Section title="Technician">
          <select style={{ ...ipt, maxWidth: 300 }} value={c.assigned_to || ''} disabled={busy} onChange={(e) => e.target.value && run(() => callActionAPI(c.id, 'assign', { assigned_to: e.target.value }))}><option value="">Assign…</option>{techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
        </Section>
      )}
      {step === 'attend' && (
        <Section title="Technician arrived">
          <Row><Field label="Arrived at"><input type="datetime-local" style={ipt} value={f.attended_at} onChange={set('attended_at')} /></Field>
            <div style={{ alignSelf: 'flex-end', marginBottom: 10 }}><button style={btn(B)} disabled={busy} onClick={() => run(() => callActionAPI(c.id, 'attend', { attended_at: iso(f.attended_at) }))}>Save</button></div></Row>
        </Section>
      )}
      {step === 'resolve' && (
        <Section title="Resolve">
          <Row>
            <Field label="Resolved at"><input type="datetime-local" style={ipt} value={f.resolved_at} onChange={set('resolved_at')} /></Field>
            <Field label="Lift after the visit"><select style={ipt} value={f.lift_status_after} onChange={set('lift_status_after')}><option value="running">Running</option><option value="out_of_service">Still out of service (parts awaited)</option></select></Field>
            {charged && <Field label="Labour charge (AED)"><input type="number" style={ipt} value={f.labour_charge} onChange={set('labour_charge')} /></Field>}
          </Row>
          <Field label="Root cause"><input style={ipt} value={f.root_cause} onChange={set('root_cause')} /></Field>
          <Field label="Action taken *"><textarea rows={2} style={ipt} value={f.action_taken} onChange={set('action_taken')} /></Field>
          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>Parts used. {['warranty', 'comprehensive'].includes(c.coverage) ? 'Covered: they will not be charged.' : 'Ticked parts are charged to the customer.'}</div>
          <PartsEditor parts={f.parts} onChange={(parts) => setF((p) => ({ ...p, parts }))} showChargeable={!['warranty', 'comprehensive'].includes(c.coverage)} />
          <div style={{ marginTop: 10, textAlign: 'right' }}><button style={btn(G)} disabled={busy || !f.action_taken} onClick={() => run(() => callActionAPI(c.id, 'resolve', { ...f, resolved_at: iso(f.resolved_at) }))}>Save resolution</button></div>
        </Section>
      )}
    </Modal>
  );
}

export default function CallsPage() {
  const { hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState({ search: '', status: '', priority: '', open: '1' });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [techs, setTechs] = useState([]);
  const [open, setOpen] = useState(params.get('id') ? Number(params.get('id')) : null);
  const [adding, setAdding] = useState(params.get('new') === '1');
  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await getCallsAPI({ ...q, limit: 500 }); setRows(r.data.data || []); } catch { /* shown by the API layer */ }
    setLoading(false);
  }, [q]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { getTechniciansAPI().then((r) => setTechs(r.data.data || [])).catch(() => {}); }, []);
  const can = { edit: hasPermission('SRV_CALL', 'edit'), bill: hasPermission('SRV_BILL', 'create') };
  return (
    <AppLayout title="Breakdown Calls">
      <Header title="Breakdown Calls" sub="Every call with its response target; emergencies first">
        {hasPermission('SRV_CALL', 'create') && <button style={btn(R)} onClick={() => setAdding(true)}><PhoneCall size={13} /> Log call</button>}
      </Header>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={14} style={{ position: 'absolute', left: 9, top: 9, color: '#94a3b8' }} />
          <input style={{ ...ipt, paddingLeft: 28 }} placeholder="Call, lift, building, customer, caller…" value={q.search} onChange={(e) => setQ((p) => ({ ...p, search: e.target.value }))} />
        </div>
        <select style={{ ...ipt, width: 150 }} value={q.open ? 'open' : q.status === 'open' ? 'open_only' : q.status} onChange={(e) => { const v = e.target.value; setQ((p) => ({ ...p, open: v === 'open' ? '1' : '', status: v === 'open' ? '' : v === 'open_only' ? 'open' : v })); }}>
          <option value="open">Open calls</option><option value="">All calls</option>{['open', 'assigned', 'in_progress', 'resolved', 'closed', 'cancelled'].map((s) => <option key={`s-${s}`} value={s === 'open' ? 'open_only' : s}>{s === 'open' ? 'Not yet assigned' : label(s)}</option>)}
        </select>
        <select style={{ ...ipt, width: 140 }} value={q.priority} onChange={(e) => setQ((p) => ({ ...p, priority: e.target.value }))}><option value="">All priorities</option>{Object.keys(PRIORITY_HELP).map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
      </div>
      <Table loading={loading} head={['Call', 'Priority', 'Lift', 'Customer', 'Reported', 'Response', 'Technician', 'Cover', 'Status']} empty="No calls">
        {rows.map((c) => (
          <tr key={c.id} onClick={() => setOpen(c.id)} style={{ cursor: 'pointer', background: c.passengers_trapped && !['resolved', 'closed', 'cancelled'].includes(c.status) ? '#fef2f2' : 'white' }}>
            <td style={td}><b>{c.call_number}</b>{c.passengers_trapped ? <div style={{ color: R, fontSize: 11, fontWeight: 700 }}>Passengers trapped</div> : null}</td>
            <td style={td}><Pill value={c.priority} /></td>
            <td style={td}>{c.unit_code}<div style={{ fontSize: 11, color: '#64748b' }}>{c.building_name}</div></td>
            <td style={td}>{c.customer_name}</td>
            <td style={td}>{dt(c.reported_at)}</td>
            <td style={{ ...td, color: c.sla_breached ? R : G, fontWeight: 700 }}>{c.waiting_min != null ? `waiting ${mins(c.waiting_min)}` : c.response_min != null ? mins(c.response_min) : '—'}<div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400 }}>target {mins(c.sla_response_min)}</div></td>
            <td style={td}>{c.technician_name || <span style={{ color: A }}>—</span>}</td>
            <td style={td}><Pill value={c.coverage} /></td>
            <td style={td}><Pill value={c.status} />{c.invoice_number && <div style={{ fontSize: 11, color: '#64748b' }}>{c.invoice_number}</div>}</td>
          </tr>
        ))}
      </Table>
      {open && <CallDetail id={open} techs={techs} can={can} onClose={() => { setOpen(null); setParams({}); }} onChanged={load} />}
      {adding && <NewCall techs={techs} onClose={() => { setAdding(false); setParams({}); }} onDone={(id) => { setAdding(false); load(); if (id) setOpen(id); }} />}
    </AppLayout>
  );
}
