import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getInspectionsAPI, createInspectionAPI, deleteInspectionAPI } from '../../api/service';
import { Header, Table, Pill, Modal, Field, Row, Section, td, ipt, btn, label, todayStr, useRunner, setter, G, R } from './ui';

function RecordInspection({ lifts, liftId, onClose, onDone }) {
  const [f, setF] = useState({ lift_id: liftId || '', inspection_date: todayStr(), agency: '', inspector_name: '', certificate_no: '', result: 'passed', valid_until: '', remarks: '' });
  const set = setter(setF);
  const [run, busy] = useRunner();
  return (
    <Modal title="Record an inspection" onClose={onClose} width={600}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy || !f.lift_id || !f.inspection_date} onClick={async () => { if (await run(() => createInspectionAPI(f), 'Inspection recorded')) onDone(); }}>Save</button></>}>
      <Field label="Lift *"><select style={ipt} value={f.lift_id} onChange={set('lift_id')}><option value="">Choose…</option>{lifts.map((l) => <option key={l.lift_id} value={l.lift_id}>{l.unit_code} · {l.building_name} ({l.customer_name})</option>)}</select></Field>
      <Row>
        <Field label="Inspection date *"><input type="date" style={ipt} value={f.inspection_date} onChange={set('inspection_date')} /></Field>
        <Field label="Result"><select style={ipt} value={f.result} onChange={set('result')}><option value="passed">Passed</option><option value="passed_with_remarks">Passed with remarks</option><option value="failed">Failed</option></select></Field>
        <Field label="Valid until (blank = 1 year)"><input type="date" style={ipt} disabled={f.result === 'failed'} value={f.valid_until} onChange={set('valid_until')} /></Field>
      </Row>
      <Row>
        <Field label="Inspection body"><input style={ipt} value={f.agency} onChange={set('agency')} /></Field>
        <Field label="Inspector"><input style={ipt} value={f.inspector_name} onChange={set('inspector_name')} /></Field>
        <Field label="Certificate no."><input style={ipt} value={f.certificate_no} onChange={set('certificate_no')} /></Field>
      </Row>
      <Field label="Remarks"><textarea rows={2} style={ipt} value={f.remarks} onChange={set('remarks')} /></Field>
    </Modal>
  );
}

export default function InspectionsPage() {
  const { hasPermission } = useAuth();
  const [state, setState] = useState('');
  const [rows, setRows] = useState([]);
  const [all, setAll] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState(null);
  const [history, setHistory] = useState([]);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, a] = await Promise.all([getInspectionsAPI({ state, limit: 1000 }), getInspectionsAPI({ limit: 1000 })]);
      setRows(r.data.data || []); setAll(a.data.data || []);
    } catch { /* shown by the API layer */ }
    setLoading(false);
  }, [state]);
  useEffect(() => { load(); }, [load]);
  const loadHistory = useCallback(async (id) => { if (!id) { setHistory([]); return; } const r = await getInspectionsAPI({ lift_id: id }); setHistory(r.data.history || []); }, []);
  useEffect(() => { loadHistory(sel).catch(() => {}); }, [sel, loadHistory]);
  const [run, busy] = useRunner(async () => { await load(); await loadHistory(sel); });
  const count = (s) => all.filter((x) => x.certificate_status === s).length;
  const selLift = all.find((x) => x.lift_id === sel);
  return (
    <AppLayout title="Inspections">
      <Header title="Inspections & Certificates" sub="Third-party inspections; certificates are normally valid for one year">
        {hasPermission('SRV_INSP', 'create') && <button style={btn(G)} onClick={() => setAdding(true)}><Plus size={13} /> Record inspection</button>}
      </Header>
      <div className="tab-list" style={{ marginBottom: 12 }}>
        {[['', `All (${all.length})`], ['expiring', `Expiring in 30 days (${count('expiring')})`], ['expired', `Expired (${count('expired')})`], ['failed', `Failed (${count('failed')})`], ['none', `No certificate (${count('none')})`], ['valid', `Valid (${count('valid')})`]].map(([k, l]) => (
          <button key={k} className={`tab-item${state === k ? ' active' : ''}`} onClick={() => setState(k)}>{l}</button>
        ))}
      </div>
      <Table loading={loading} head={['Unit', 'Building', 'Customer', 'Type', 'Last inspection', 'Certificate', 'Valid until', 'Status']} empty="No lifts in this list">
        {rows.map((x) => (
          <tr key={x.lift_id} onClick={() => setSel(x.lift_id)} style={{ cursor: 'pointer', background: sel === x.lift_id ? '#f0fdf4' : 'white' }}>
            <td style={td}><b>{x.unit_code}</b></td><td style={td}>{x.building_name}</td><td style={td}>{x.customer_name}</td><td style={td}>{label(x.unit_type)}</td>
            <td style={td}>{x.last_inspection_date || '—'}</td><td style={td}>{x.certificate_no || '—'}</td>
            <td style={{ ...td, color: ['expired', 'failed'].includes(x.certificate_status) ? R : '#1e293b', fontWeight: 600 }}>{x.certificate_valid_until || '—'}</td>
            <td style={td}><Pill value={x.certificate_status} /></td>
          </tr>
        ))}
      </Table>
      {sel && (
        <Section title={`Inspection history · ${selLift?.unit_code || ''} ${selLift?.building_name || ''}`}>
          <Table head={['Date', 'Body', 'Inspector', 'Certificate', 'Result', 'Valid until', 'Remarks', '']} empty="No inspections recorded">
            {history.map((i) => (
              <tr key={i.id}>
                <td style={td}>{i.inspection_date}</td><td style={td}>{i.agency || '—'}</td><td style={td}>{i.inspector_name || '—'}</td><td style={td}>{i.certificate_no || '—'}</td>
                <td style={td}><Pill value={i.result} /></td><td style={td}>{i.valid_until || '—'}</td><td style={td}>{i.remarks || '—'}</td>
                <td style={{ ...td, textAlign: 'right' }}>{hasPermission('SRV_INSP', 'edit') && <button style={btn('#fef2f2', R)} disabled={busy} aria-label="Delete inspection" onClick={() => window.confirm('Delete this inspection record?') && run(() => deleteInspectionAPI(i.id), 'Deleted')}><Trash2 size={12} /></button>}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
      {adding && <RecordInspection lifts={all} liftId={sel} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); loadHistory(sel); }} />}
    </AppLayout>
  );
}
