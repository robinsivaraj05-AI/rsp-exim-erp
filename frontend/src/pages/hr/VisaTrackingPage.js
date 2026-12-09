import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Download, AlertTriangle } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../api/axios';
import { Header, Card, Pill, Modal, Field, Row, Section, ipt, btn, fmt, todayStr, useRunner, G, A, R, B } from '../service/ui';

const getLookups = () => api.get('/hr/visa-tracking/lookups');
const getList = (params) => api.get('/hr/visa-tracking', { params });
const createRec = (d) => api.post('/hr/visa-tracking', d);
const updateRec = (id, d) => api.put(`/hr/visa-tracking/${id}`, d);
const updateStep = (id, key, d) => api.patch(`/hr/visa-tracking/${id}/steps/${key}`, d);
const deleteRec = (id) => api.delete(`/hr/visa-tracking/${id}`);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = (d) => (d ? `${d.slice(8, 10)}-${MONTHS[Number(d.slice(5, 7)) - 1]}-${d.slice(2, 4)}` : '');
const STATUS_LABEL = { in_progress: 'In progress', on_hold: 'On hold', completed: 'Completed', cancelled: 'Cancelled' };
const STATUS_TONE = { in_progress: 'blue', on_hold: 'amber', completed: 'green', cancelled: 'gray' };
const STEP_LABEL = { pending: 'Pending', in_progress: 'In progress', done: 'Done', na: 'N/A' };
const CELL = {
  done: { background: '#ecfdf5', color: '#166534' },
  in_progress: { background: '#fffbeb', color: '#92400e' },
  pending: { background: 'white', color: '#cbd5e1' },
  na: { background: '#f8fafc', color: '#94a3b8' },
};

const th = { padding: '8px 8px', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: '#475569', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', borderRight: '1px solid #e2e8f0', whiteSpace: 'nowrap', textAlign: 'left', position: 'sticky', top: 0, zIndex: 2 };
const tdc = { padding: '6px 8px', fontSize: 12, borderBottom: '1px solid #f1f5f9', borderRight: '1px solid #f1f5f9', whiteSpace: 'nowrap', verticalAlign: 'middle' };
const sticky = (left, w) => ({ position: 'sticky', left, zIndex: 1, minWidth: w, maxWidth: w, background: 'inherit' });

// ── One step: status, date, cost, reference, note ───────────────────────────
function StepEditor({ rec, step, def, onClose, onDone }) {
  const [f, setF] = useState({ status: step.status === 'pending' ? 'done' : step.status, date: step.date || todayStr(), amount: step.amount || '', ref: step.ref || '', note: step.note || '' });
  const [run, busy] = useRunner(onDone);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const save = () => run(() => updateStep(rec.id, step.key, { ...f, date: f.status === 'na' ? null : f.date }));
  return (
    <Modal title={`${def.label} · ${rec.full_name}`} onClose={onClose} width={460}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      {def.hint && <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>{def.hint}</div>}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {['pending', 'in_progress', 'done', 'na'].map((s) => (
          <button key={s} type="button" onClick={() => setF((p) => ({ ...p, status: s }))}
            style={{ ...btn(f.status === s ? (s === 'done' ? G : s === 'in_progress' ? A : '#475569') : '#f1f5f9', f.status === s ? 'white' : '#475569'), padding: '7px 12px' }}>
            {s === 'done' ? def.done : STEP_LABEL[s]}
          </button>
        ))}
      </div>
      {f.status !== 'na' && (
        <Row>
          <Field label={def.key === 'entry' ? 'Entry date *' : 'Date'}><input type="date" style={ipt} value={f.date || ''} onChange={set('date')} /></Field>
          {def.amount && <Field label="Cost (AED)"><input type="number" min="0" step="0.01" style={ipt} value={f.amount} onChange={set('amount')} /></Field>}
        </Row>
      )}
      {def.ref && f.status !== 'na' && <Field label={def.ref}><input style={ipt} value={f.ref} onChange={set('ref')} /></Field>}
      <Field label="Note"><input style={ipt} value={f.note} onChange={set('note')} placeholder="Optional" /></Field>
    </Modal>
  );
}

// ── The whole record ────────────────────────────────────────────────────────
function RecordForm({ rec, lookups, canDelete, onClose, onDone }) {
  const isNew = !rec;
  const init = () => {
    const steps = {};
    for (const s of lookups.steps) {
      const cur = rec?.steps.find((x) => x.key === s.key);
      steps[s.key] = { status: cur?.status || (s.key === 'cancel_doc' ? 'na' : 'pending'), date: cur?.date || '', amount: cur?.amount || '', ref: cur?.ref || '', note: cur?.note || '' };
    }
    return {
      record_date: rec?.record_date || todayStr(), visa_type: rec?.visa_type || 'new', full_name: rec?.full_name || '', passport_no: rec?.passport_no || '',
      nationality: rec?.nationality || '', job_title: rec?.job_title || '', employee_id: rec?.employee_id || '', remarks: rec?.remarks || '',
      basic_contract: rec?.basic_contract ?? '', allowance_contract: rec?.allowance_contract ?? '', status: rec?.status || 'in_progress', status_reason: rec?.status_reason || '', steps,
    };
  };
  const [f, setF] = useState(init);
  const [run, busy] = useRunner(onDone);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const setStep = (key, k) => (e) => setF((p) => ({ ...p, steps: { ...p.steps, [key]: { ...p.steps[key], [k]: e.target.value } } }));
  const pickEmployee = (e) => {
    const emp = lookups.employees.find((x) => String(x.id) === e.target.value);
    setF((p) => ({
      ...p, employee_id: e.target.value,
      ...(emp ? {
        full_name: p.full_name || emp.full_name, passport_no: p.passport_no || emp.passport_no || '', nationality: p.nationality || emp.nationality || '', job_title: p.job_title || emp.designation || '',
        ...(lookups.sees_salary && p.basic_contract === '' ? { basic_contract: emp.basic_salary, allowance_contract: emp.allowances } : {}),
      } : {}),
    }));
  };
  const save = () => {
    const steps = {};
    for (const [k, v] of Object.entries(f.steps)) steps[k] = { ...v, date: v.status === 'na' ? null : v.date || null };
    const body = { ...f, steps };
    if (!lookups.sees_salary) { delete body.basic_contract; delete body.allowance_contract; }
    return run(() => (isNew ? createRec(body) : updateRec(rec.id, body)));
  };
  const del = () => window.confirm(`Delete ${rec.file_no} (${rec.full_name})? This cannot be undone.`) && run(() => deleteRec(rec.id));
  return (
    <Modal title={isNew ? 'New visa record' : `${rec.file_no} · SL ${rec.sl_no} / ${rec.visa_year}`} onClose={onClose} width={860}
      footer={<>
        {!isNew && canDelete && <button style={{ ...btn('#fef2f2', R), marginRight: 'auto' }} onClick={del}>Delete</button>}
        <button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button>
        <button style={btn(G)} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      <Row>
        <Field label="Date *"><input type="date" style={ipt} value={f.record_date} onChange={set('record_date')} /></Field>
        <Field label="Visa"><select style={ipt} value={f.visa_type} onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, visa_type: v, steps: { ...p.steps, cancel_doc: { ...p.steps.cancel_doc, status: v === 'new' ? 'na' : (p.steps.cancel_doc.status === 'na' ? 'pending' : p.steps.cancel_doc.status) } } })); }}>
          <option value="new">New visa (from abroad)</option><option value="transfer">Transfer (inside the UAE)</option></select></Field>
        <Field label="Link to employee (optional)"><select style={ipt} value={f.employee_id} onChange={pickEmployee}><option value="">—</option>{lookups.employees.map((e) => <option key={e.id} value={e.id}>{e.full_name} ({e.employee_code})</option>)}</select></Field>
      </Row>
      <Row>
        <Field label="Name *"><input style={ipt} value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Passport *"><input style={ipt} value={f.passport_no} onChange={set('passport_no')} /></Field>
        <Field label="Nationality"><input style={ipt} value={f.nationality} onChange={set('nationality')} /></Field>
        <Field label="Job"><input style={ipt} value={f.job_title} onChange={set('job_title')} /></Field>
      </Row>
      {lookups.sees_salary && (
        <Row>
          <Field label="Basic (contract, AED)"><input type="number" min="0" style={ipt} value={f.basic_contract} onChange={set('basic_contract')} /></Field>
          <Field label="Allowance (contract, AED)"><input type="number" min="0" style={ipt} value={f.allowance_contract} onChange={set('allowance_contract')} /></Field>
          <Field label="Total"><div style={{ ...ipt, background: '#f8fafc' }}>{fmt(Number(f.basic_contract || 0) + Number(f.allowance_contract || 0))}</div></Field>
        </Row>
      )}
      {!isNew && (
        <Row>
          <Field label="Status"><select style={ipt} value={f.status === 'completed' ? 'in_progress' : f.status} onChange={set('status')}>
            <option value="in_progress">{rec.status === 'completed' ? 'Completed (automatic)' : 'In progress'}</option><option value="on_hold">On hold</option><option value="cancelled">Cancelled</option></select></Field>
          {['on_hold', 'cancelled'].includes(f.status) && <Field label="Reason *"><input style={ipt} value={f.status_reason} onChange={set('status_reason')} /></Field>}
        </Row>
      )}
      <Field label="Remarks"><input style={ipt} value={f.remarks} onChange={set('remarks')} /></Field>
      <Section title="Steps">
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>The record completes by itself when every step is done or N/A. A step marked done without a date gets today's date.</div>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <tbody>
            {lookups.steps.map((s) => {
              const v = f.steps[s.key];
              return (
                <tr key={s.key} style={{ borderTop: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '4px 6px', fontSize: 12.5, fontWeight: 600, width: 180 }}>{s.label}</td>
                  <td style={{ padding: 4, width: 130 }}><select style={{ ...ipt, padding: '5px 6px' }} value={v.status} onChange={setStep(s.key, 'status')}>{['pending', 'in_progress', 'done', 'na'].map((x) => <option key={x} value={x}>{x === 'done' ? s.done : STEP_LABEL[x]}</option>)}</select></td>
                  <td style={{ padding: 4, width: 140 }}>{v.status !== 'na' && <input type="date" style={{ ...ipt, padding: '5px 6px' }} value={v.date || ''} onChange={setStep(s.key, 'date')} />}</td>
                  <td style={{ padding: 4, width: 110 }}>{s.amount && v.status !== 'na' && <input type="number" min="0" placeholder="AED" style={{ ...ipt, padding: '5px 6px' }} value={v.amount} onChange={setStep(s.key, 'amount')} />}</td>
                  <td style={{ padding: 4 }}>{s.ref && v.status !== 'na' ? <input placeholder={s.ref} style={{ ...ipt, padding: '5px 6px' }} value={v.ref} onChange={setStep(s.key, 'ref')} /> : <input placeholder="Note" style={{ ...ipt, padding: '5px 6px' }} value={v.note} onChange={setStep(s.key, 'note')} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>
    </Modal>
  );
}

// ── Excel export (CSV opens in Excel) ───────────────────────────────────────
function exportCsv(rows, lookups) {
  const head = ['Date', 'Year', 'SL', 'File no.', 'Name', 'Passport', 'Nationality', 'Job', ...(lookups.sees_salary ? ['Basic-Contract', 'Allowance-Contract'] : []), 'Status'];
  for (const s of lookups.steps) { head.push(s.label); if (s.amount) head.push(`${s.label} (AED)`); if (s.ref) head.push(`${s.label} ${s.ref}`); }
  head.push('Progress %', 'Total cost (AED)', 'Remarks');
  const lines = [head];
  for (const r of rows) {
    const line = [r.record_date, r.visa_year, r.sl_no, r.file_no, r.full_name, r.passport_no, r.nationality, r.job_title, ...(lookups.sees_salary ? [r.basic_contract, r.allowance_contract] : []), STATUS_LABEL[r.status]];
    for (const s of lookups.steps) {
      const st = r.steps.find((x) => x.key === s.key);
      line.push(st.status === 'done' ? st.date : st.status === 'in_progress' ? `In progress${st.date ? ` ${st.date}` : ''}` : STEP_LABEL[st.status]);
      if (s.amount) line.push(st.amount || '');
      if (s.ref) line.push(st.ref || '');
    }
    line.push(r.progress, r.cost_total, r.remarks || '');
    lines.push(line);
  }
  const csv = lines.map((l) => l.map((v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `Visa-tracking-${todayStr()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
}

export default function VisaTrackingPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('HR_VISA', 'edit');
  const [lookups, setLookups] = useState(null);
  const [q, setQ] = useState({ year: String(new Date().getFullYear()), status: 'open', step: '', search: '' });
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);
  const [cell, setCell] = useState(null);
  useEffect(() => { getLookups().then((r) => setLookups(r.data.data)).catch(() => {}); }, []);
  const load = useCallback(() => getList(q).then((r) => setD(r.data)).catch(() => {}), [q]);
  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => setQ((p) => ({ ...p, [k]: e.target.value }));
  const s = d?.summary || {};
  const salary = !!lookups?.sees_salary;

  const stepCell = (r, def) => {
    const st = r.steps.find((x) => x.key === def.key);
    const look = CELL[st.status] || CELL.pending;
    const late = def.key === 'entry_permit' && r.permit_days_left != null && r.permit_days_left <= 15;
    return (
      <td key={def.key} style={{ ...tdc, ...look, cursor: canEdit && r.status !== 'cancelled' ? 'pointer' : 'default', ...(late ? { boxShadow: `inset 0 0 0 2px ${r.permit_days_left < 0 ? R : A}` } : {}) }}
        title={[def.label, st.status === 'done' ? def.done : STEP_LABEL[st.status], st.ref, st.note].filter(Boolean).join(' · ')}
        onClick={() => canEdit && r.status !== 'cancelled' && setCell({ rec: r, step: st, def })}>
        {st.status === 'done' ? <b>{dmy(st.date) || '✓'}</b> : st.status === 'na' ? 'N/A' : st.status === 'in_progress' ? <span>In progress{st.date ? <div style={{ fontSize: 10 }}>{dmy(st.date)}</div> : null}</span> : '—'}
        {st.status !== 'na' && def.amount && st.amount ? <div style={{ fontSize: 10.5, color: '#475569' }}>AED {fmt(st.amount)}</div> : null}
        {st.status === 'done' && def.ref && st.ref ? <div style={{ fontSize: 10, color: '#64748b' }}>{st.ref}</div> : null}
      </td>
    );
  };

  return (
    <AppLayout title="Visa Tracking">
      <Header title="Visa Tracking" sub="New hires on the company visa: offers, permits, entry, medical, Emirates ID, contract and insurance, step by step">
        <select style={{ ...ipt, width: 100 }} value={q.year} onChange={set('year')} aria-label="Year"><option value="">All years</option>{(d?.years || []).map((y) => <option key={y} value={y}>{y}</option>)}</select>
        {d && lookups && <button style={btn('#f1f5f9', '#475569')} onClick={() => exportCsv(d.data, lookups)}><Download size={13} /> Excel</button>}
        {hasPermission('HR_VISA', 'create') && <button style={btn(G)} disabled={!lookups} onClick={() => setForm({})}><Plus size={13} /> New record</button>}
      </Header>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <Card label="In progress" value={s.in_progress || 0} color={B} onClick={() => setQ((p) => ({ ...p, status: 'in_progress', step: '' }))} />
        <Card label="Awaiting entry" value={s.awaiting_entry || 0} sub="entry permit issued" onClick={() => setQ((p) => ({ ...p, status: 'open', step: 'entry' }))} />
        <Card label="Emirates ID pending" value={s.eid_pending || 0} sub="entered, EID not received" onClick={() => setQ((p) => ({ ...p, status: 'open', step: 'eid_status' }))} />
        <Card label="Warnings" value={s.alerts || 0} sub="entry permit expiring / expired" color={s.alerts ? R : '#1e293b'} />
        <Card label="On hold" value={s.on_hold || 0} color={s.on_hold ? A : '#1e293b'} onClick={() => setQ((p) => ({ ...p, status: 'on_hold', step: '' }))} />
        <Card label="Completed" value={s.completed || 0} color={G} onClick={() => setQ((p) => ({ ...p, status: 'completed', step: '' }))} />
        <Card label="Visa costs" value={`AED ${fmt(s.cost_total)}`} sub={q.year ? `in ${q.year}` : 'all years'} />
      </div>
      {s.pending_by_step && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#64748b' }}>Open records waiting on:</span>
          {s.pending_by_step.filter((x) => x.count).map((x) => (
            <button key={x.key} onClick={() => setQ((p) => ({ ...p, step: p.step === x.key ? '' : x.key, status: 'open' }))}
              style={{ ...btn(q.step === x.key ? B : '#eff6ff', q.step === x.key ? 'white' : B), padding: '4px 9px', fontWeight: 600 }}>{x.label} · {x.count}</button>
          ))}
          {q.step && <button style={{ ...btn('#f1f5f9', '#475569'), padding: '4px 9px' }} onClick={() => setQ((p) => ({ ...p, step: '' }))}>Show all steps</button>}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
        <div className="tab-list" style={{ margin: 0 }}>
          {[['open', 'Open'], ['', 'All'], ['in_progress', 'In progress'], ['on_hold', 'On hold'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(([k, l]) => (
            <button key={k} className={`tab-item${q.status === k ? ' active' : ''}`} onClick={() => setQ((p) => ({ ...p, status: k }))}>{l}</button>
          ))}
        </div>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search size={14} style={{ position: 'absolute', left: 9, top: 10, color: '#94a3b8' }} />
          <input style={{ ...ipt, paddingLeft: 28 }} placeholder="Name, passport, nationality, job, EID no.…" value={q.search} onChange={set('search')} />
        </div>
      </div>
      <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto', maxHeight: 'calc(100vh - 330px)', minHeight: 260, width: '100%', contain: 'inline-size' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 0, width: 'max-content', minWidth: '100%' }}>
          <thead>
            <tr>
              <th style={th}>Date / Year</th>
              <th style={{ ...th, ...sticky(0, 46), zIndex: 3, background: '#f1f5f9' }}>SL</th>
              <th style={{ ...th, ...sticky(46, 170), zIndex: 3, background: '#f1f5f9' }}>Name</th>
              <th style={th}>Passport</th><th style={th}>Nationality</th><th style={th}>Job</th>
              {salary && <><th style={th}>Basic-Contract</th><th style={th}>Allowance-Contract</th></>}
              <th style={th}>Status</th>
              {lookups?.steps.map((x) => <th key={x.key} style={th} title={x.hint || ''}>{x.label}</th>)}
              <th style={th}>Progress</th><th style={th}>Cost (AED)</th>
            </tr>
          </thead>
          <tbody>
            {d && lookups && d.data.map((r) => (
              <tr key={r.id} style={{ background: r.status === 'cancelled' ? '#f8fafc' : 'white', opacity: r.status === 'cancelled' ? 0.6 : 1 }}>
                <td style={tdc}>{dmy(r.record_date)}<div style={{ fontSize: 10.5, color: '#94a3b8' }}>{r.visa_year}</div></td>
                <td style={{ ...tdc, ...sticky(0, 46), fontWeight: 700, background: 'white' }}>{r.sl_no}</td>
                <td style={{ ...tdc, ...sticky(46, 170), background: 'white', whiteSpace: 'normal' }}>
                  <button onClick={() => setForm({ rec: r })} style={{ background: 'none', border: 'none', padding: 0, color: B, fontWeight: 700, cursor: 'pointer', textAlign: 'left', fontSize: 12.5 }}>{r.full_name}</button>
                  <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{r.file_no}{r.visa_type === 'transfer' ? ' · transfer' : ''}</div>
                  {r.alerts.map((a) => <div key={a} style={{ fontSize: 10.5, color: r.permit_days_left < 0 ? R : A, display: 'flex', gap: 3, alignItems: 'center' }}><AlertTriangle size={11} /> {a}</div>)}
                </td>
                <td style={tdc}>{r.passport_no}</td><td style={tdc}>{r.nationality || '—'}</td><td style={tdc}>{r.job_title || '—'}</td>
                {salary && <><td style={{ ...tdc, textAlign: 'right' }}>{r.basic_contract != null ? fmt(r.basic_contract) : '—'}</td><td style={{ ...tdc, textAlign: 'right' }}>{r.allowance_contract != null ? fmt(r.allowance_contract) : '—'}</td></>}
                <td style={tdc} title={r.status_reason || ''}><Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>{r.status_reason ? <div style={{ fontSize: 10, color: '#94a3b8', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.status_reason}</div> : null}</td>
                {lookups.steps.map((x) => stepCell(r, x))}
                <td style={tdc}>
                  <div style={{ width: 80, height: 6, background: '#e2e8f0', borderRadius: 3 }}><div style={{ width: `${r.progress}%`, height: 6, borderRadius: 3, background: r.progress === 100 ? G : B }} /></div>
                  <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>{r.steps_done}/{r.steps_total}{r.next_step && r.status !== 'cancelled' ? ` · next: ${r.next_step}` : ''}</div>
                </td>
                <td style={{ ...tdc, textAlign: 'right', fontWeight: 700 }}>{fmt(r.cost_total)}</td>
              </tr>
            ))}
            {d && d.data.length === 0 && <tr><td colSpan={40} style={{ ...tdc, textAlign: 'center', color: '#94a3b8', padding: 30 }}>No visa records for these filters</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>Click a step to update it; click a name to open the whole record. Green = done (with its date), amber = in progress, — = pending. An entry permit is outlined when it expires within 15 days without an entry date (red once expired).</div>
      {form && lookups && <RecordForm rec={form.rec} lookups={lookups} canDelete={hasPermission('HR_VISA', 'delete')} onClose={() => setForm(null)} onDone={() => { setForm(null); load(); }} />}
      {cell && <StepEditor {...cell} onClose={() => setCell(null)} onDone={() => { setCell(null); load(); }} />}
    </AppLayout>
  );
}
