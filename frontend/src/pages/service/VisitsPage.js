import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, CheckCircle2 } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getVisitsAPI, getVisitAPI, createVisitAPI, updateVisitAPI, completeVisitAPI, getTechniciansAPI, getLiftsAPI } from '../../api/service';
import { Header, Table, Pill, Modal, Field, Row, Section, Info, td, ipt, btn, label, todayStr, useRunner, setter, G, B, R, A } from './ui';
import PartsEditor from './PartsEditor';

const RESULTS = [['ok', 'OK', G], ['attention', 'Attention', A], ['na', 'N/A', '#94a3b8']];

function CompleteVisit({ id, techs, onClose, onDone, readOnly }) {
  const [v, setV] = useState(null);
  const [f, setF] = useState(null);
  const set = setter(setF);
  const [run, busy] = useRunner();
  useEffect(() => {
    getVisitAPI(id).then((r) => {
      const x = r.data.data;
      setV(x);
      setF({ completed_date: x.completed_date || todayStr(), time_in: x.time_in || '', time_out: x.time_out || '', technician_id: x.technician_id || '', checklist: x.checklist, findings: x.findings || '', recommendations: x.recommendations || '', customer_rep: x.customer_rep || '', parts: x.parts || [] });
    }).catch(() => {});
  }, [id]);
  if (!v || !f) return <Modal title="Visit" onClose={onClose}>Loading…</Modal>;
  const done = v.stored_status === 'completed' || readOnly;
  const setItem = (i, k, val) => setF((p) => ({ ...p, checklist: p.checklist.map((c, j) => (j === i ? { ...c, [k]: val } : c)) }));
  const save = async () => { const r = await run(() => completeVisitAPI(v.id, f), 'Visit completed'); if (r) onDone(); };
  const attention = f.checklist.filter((c) => c.result === 'attention').length;
  return (
    <Modal title={`${v.visit_number} · ${v.unit_code} ${v.building_name || ''}`} onClose={onClose} width={860}
      footer={done ? <button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Close</button>
        : <><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy} onClick={save}><CheckCircle2 size={12} /> Complete visit</button></>}>
      <Info items={[['Customer', v.customer_name], ['Contract', v.contract_number || 'No contract'], ['Planned', v.scheduled_date], ['Status', <Pill value={v.status} />]]} />
      <Row>
        <Field label="Date done"><input type="date" style={ipt} disabled={done} value={f.completed_date} onChange={set('completed_date')} /></Field>
        <Field label="Time in"><input type="time" style={ipt} disabled={done} value={f.time_in} onChange={set('time_in')} /></Field>
        <Field label="Time out"><input type="time" style={ipt} disabled={done} value={f.time_out} onChange={set('time_out')} /></Field>
        <Field label="Technician" flex={2}><select style={ipt} disabled={done} value={f.technician_id} onChange={set('technician_id')}><option value="">—</option>{techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></Field>
      </Row>
      <Section title={`${v.unit_type === 'escalator' || v.unit_type === 'travelator' ? 'Escalator' : 'Lift'} checklist${attention ? ` · ${attention} need attention` : ''}`}
        right={!done && <button style={btn('#f1f5f9', '#475569')} onClick={() => setF((p) => ({ ...p, checklist: p.checklist.map((c) => ({ ...c, result: 'ok' })) }))}>All OK</button>}>
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8 }}>
          {f.checklist.map((c, i) => (
            <div key={c.item} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 10px', borderTop: i ? '1px solid #f1f5f9' : 'none', flexWrap: 'wrap', background: c.result === 'attention' ? '#fffbeb' : 'white' }}>
              <div style={{ flex: 2, minWidth: 220, fontSize: 13 }}>{i + 1}. {c.item}</div>
              <div style={{ display: 'flex', gap: 4 }}>
                {RESULTS.map(([k, l, col]) => (
                  <button key={k} disabled={done} onClick={() => setItem(i, 'result', k)}
                    style={{ ...btn(c.result === k ? col : '#f8fafc', c.result === k ? 'white' : '#64748b'), padding: '4px 9px', border: '1px solid #e2e8f0' }}>{l}</button>
                ))}
              </div>
              <input style={{ ...ipt, flex: 1, minWidth: 160, padding: '5px 8px' }} disabled={done} placeholder={c.result === 'attention' ? 'Remark (required)' : 'Remark'} value={c.remarks || ''} onChange={(e) => setItem(i, 'remarks', e.target.value)} />
            </div>
          ))}
        </div>
      </Section>
      <Row>
        <Field label="Findings"><textarea rows={2} style={ipt} disabled={done} value={f.findings} onChange={set('findings')} /></Field>
        <Field label="Recommendations to the customer"><textarea rows={2} style={ipt} disabled={done} value={f.recommendations} onChange={set('recommendations')} /></Field>
      </Row>
      <Section title="Parts used">
        {done ? (f.parts.length ? f.parts.map((p, i) => <div key={i} style={{ fontSize: 13 }}>{p.quantity} × {p.description}</div>) : <div style={{ fontSize: 13, color: '#94a3b8' }}>None</div>)
          : <PartsEditor parts={f.parts} onChange={(parts) => setF((p) => ({ ...p, parts }))} />}
      </Section>
      <Row><Field label="Signed off by (customer)"><input style={ipt} disabled={done} value={f.customer_rep} onChange={set('customer_rep')} /></Field></Row>
    </Modal>
  );
}

function NewVisit({ techs, onClose, onDone }) {
  const [f, setF] = useState({ lift_id: '', scheduled_date: todayStr(), technician_id: '', notes: '' });
  const [lifts, setLifts] = useState([]);
  const set = setter(setF);
  const [run, busy] = useRunner();
  useEffect(() => { getLiftsAPI({ status: '', limit: 500 }).then((r) => setLifts((r.data.data || []).filter((l) => l.status !== 'decommissioned'))).catch(() => {}); }, []);
  return (
    <Modal title="Schedule a visit" onClose={onClose} width={520}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy || !f.lift_id} onClick={async () => { if (await run(() => createVisitAPI(f), 'Visit scheduled')) onDone(); }}>Schedule</button></>}>
      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>Contract visits are scheduled automatically. Use this for an extra visit, a survey or a lift without a contract.</div>
      <Field label="Lift *"><select style={ipt} value={f.lift_id} onChange={set('lift_id')}><option value="">Choose…</option>{lifts.map((l) => <option key={l.id} value={l.id}>{l.unit_code} · {l.building_name} ({l.customer_name})</option>)}</select></Field>
      <Row>
        <Field label="Date"><input type="date" style={ipt} value={f.scheduled_date} onChange={set('scheduled_date')} /></Field>
        <Field label="Technician"><select style={ipt} value={f.technician_id} onChange={set('technician_id')}><option value="">—</option>{techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></Field>
      </Row>
      <Field label="Notes"><textarea rows={2} style={ipt} value={f.notes} onChange={set('notes')} /></Field>
    </Modal>
  );
}

export default function VisitsPage() {
  const { hasPermission } = useAuth();
  const [params] = useSearchParams();
  const [q, setQ] = useState({ month: params.get('status') ? '' : todayStr().slice(0, 7), status: params.get('status') || '', technician_id: '' });
  const [data, setData] = useState({ data: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [techs, setTechs] = useState([]);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await getVisitsAPI({ ...q, limit: 1000 }); setData(r.data); } catch { /* shown by the API layer */ }
    setLoading(false);
  }, [q]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { getTechniciansAPI().then((r) => setTechs(r.data.data || [])).catch(() => {}); }, []);
  const [run, busy] = useRunner(load);
  const canEdit = hasPermission('SRV_PM', 'edit');
  const assign = (v, technician_id) => run(() => updateVisitAPI(v.id, { technician_id }), 'Technician assigned');
  const missed = (v) => window.confirm(`Mark ${v.visit_number} as missed?`) && run(() => updateVisitAPI(v.id, { status: 'missed', notes: window.prompt('Reason (e.g. no access to the site)') || v.notes }), 'Marked missed');
  const c = data.counts || {};
  return (
    <AppLayout title="Maintenance Visits">
      <Header title="Preventive Maintenance Visits" sub="Monthly schedule from active contracts, with the standard checklist">
        {hasPermission('SRV_PM', 'create') && <button style={btn(G)} onClick={() => setAdding(true)}><Plus size={13} /> Schedule visit</button>}
      </Header>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="month" style={{ ...ipt, width: 170 }} value={q.month} onChange={(e) => setQ((p) => ({ ...p, month: e.target.value }))} />
        {q.month && <button style={btn('#f1f5f9', '#475569')} onClick={() => setQ((p) => ({ ...p, month: '' }))}>All months</button>}
        <select style={{ ...ipt, width: 150 }} value={q.status} onChange={(e) => setQ((p) => ({ ...p, status: e.target.value }))}><option value="">All statuses</option>{['scheduled', 'overdue', 'completed', 'missed', 'cancelled'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
        <select style={{ ...ipt, width: 190 }} value={q.technician_id} onChange={(e) => setQ((p) => ({ ...p, technician_id: e.target.value }))}><option value="">All technicians</option>{techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
        <div style={{ fontSize: 12, color: '#64748b', marginLeft: 'auto' }}>
          {['scheduled', 'overdue', 'completed', 'missed'].map((s) => <span key={s} style={{ marginLeft: 10, color: s === 'overdue' && c[s] ? R : '#64748b', fontWeight: s === 'overdue' && c[s] ? 700 : 400 }}>{label(s)}: {c[s] || 0}</span>)}
        </div>
      </div>
      <Table loading={loading} head={['Visit', 'Date', 'Lift', 'Customer', 'Contract', 'Technician', 'Status', '']} empty="No visits for this selection">
        {data.data.map((v) => (
          <tr key={v.id} style={{ background: v.status === 'overdue' ? '#fef2f2' : 'white' }}>
            <td style={td}><b>{v.visit_number}</b></td>
            <td style={{ ...td, color: v.status === 'overdue' ? R : '#1e293b', fontWeight: v.status === 'overdue' ? 700 : 400 }}>{v.scheduled_date}{v.completed_date && v.completed_date !== v.scheduled_date && <div style={{ fontSize: 11, color: '#64748b', fontWeight: 400 }}>done {v.completed_date}</div>}</td>
            <td style={td}>{v.unit_code}<div style={{ fontSize: 11, color: '#64748b' }}>{v.building_name}</div></td>
            <td style={td}>{v.customer_name}</td>
            <td style={td}>{v.contract_number || '—'}</td>
            <td style={td}>{['scheduled', 'overdue'].includes(v.status) && canEdit
              ? <select style={{ ...ipt, padding: '4px 6px', width: 150 }} value={v.technician_id || ''} disabled={busy} onChange={(e) => assign(v, e.target.value)}><option value="">Assign…</option>{techs.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
              : (v.technician_name || '—')}</td>
            <td style={td}><Pill value={v.status} /></td>
            <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
              {['scheduled', 'overdue'].includes(v.status) && canEdit && <>
                <button style={{ ...btn(G), marginRight: 4 }} onClick={() => setOpen(v.id)}><CheckCircle2 size={12} /> Complete</button>
                <button style={btn('#f1f5f9', '#475569')} disabled={busy} onClick={() => missed(v)}>Missed</button>
              </>}
              {v.status === 'completed' && <button style={btn('#eff6ff', B)} onClick={() => setOpen(v.id)}>Report</button>}
            </td>
          </tr>
        ))}
      </Table>
      {open && <CompleteVisit id={open} techs={techs} readOnly={!canEdit} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />}
      {adding && <NewVisit techs={techs} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
    </AppLayout>
  );
}
