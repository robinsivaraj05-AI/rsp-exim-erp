import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Edit2, Search } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getLiftsAPI, getLiftAPI, createLiftAPI, updateLiftAPI, getServiceCustomersAPI } from '../../api/service';
import { Header, Table, Pill, Modal, Field, Row, Section, Info, td, ipt, btn, fmt, dt, label, useRunner, setter, G } from './ui';

const TYPES = ['passenger', 'goods', 'hospital', 'service', 'car_park', 'home', 'escalator', 'travelator'];
const EMPTY = { customer_id: '', building_name: '', site_address: '', city: 'Dubai', unit_type: 'passenger', brand: '', model: '', serial_number: '', controller_type: '', drive_type: '', capacity_kg: '', persons: '', speed_mps: '', stops: '', floors_served: '', installed_date: '', handover_date: '', warranty_end: '', status: 'active', notes: '' };

export function LiftForm({ value, onClose, onSaved }) {
  const [f, setF] = useState(value);
  const [customers, setCustomers] = useState([]);
  const set = setter(setF);
  const [run, busy] = useRunner();
  useEffect(() => { getServiceCustomersAPI().then((r) => setCustomers(r.data.data || [])).catch(() => {}); }, []);
  const save = async () => {
    const { id, ...body } = f;
    const r = await run(() => (id ? updateLiftAPI(id, body) : createLiftAPI(body)), 'Saved');
    if (r) onSaved();
  };
  return (
    <Modal title={f.id ? `Edit ${f.unit_code}` : 'Add a lift to the register'} onClose={onClose} width={720}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy || !f.customer_id || !f.building_name} onClick={save}>Save</button></>}>
      <Row>
        <Field label="Customer *" flex={2}><select style={ipt} value={f.customer_id || ''} onChange={set('customer_id')}><option value="">Choose…</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}</select></Field>
        <Field label="Unit type"><select style={ipt} value={f.unit_type} onChange={set('unit_type')}>{TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
      </Row>
      <Row>
        <Field label="Building *" flex={2}><input style={ipt} value={f.building_name || ''} onChange={set('building_name')} placeholder="e.g. Al Barsha Tower 1" /></Field>
        <Field label="City"><input style={ipt} value={f.city || ''} onChange={set('city')} /></Field>
      </Row>
      <Field label="Site address"><input style={ipt} value={f.site_address || ''} onChange={set('site_address')} /></Field>
      <Row>
        <Field label="Brand"><input style={ipt} value={f.brand || ''} onChange={set('brand')} /></Field>
        <Field label="Model"><input style={ipt} value={f.model || ''} onChange={set('model')} /></Field>
        <Field label="Serial number"><input style={ipt} value={f.serial_number || ''} onChange={set('serial_number')} /></Field>
      </Row>
      <Row>
        <Field label="Controller"><input style={ipt} value={f.controller_type || ''} onChange={set('controller_type')} placeholder="e.g. Microprocessor VVVF" /></Field>
        <Field label="Drive"><input style={ipt} value={f.drive_type || ''} onChange={set('drive_type')} placeholder="e.g. Gearless MRL" /></Field>
        <Field label="Floors served"><input style={ipt} value={f.floors_served || ''} onChange={set('floors_served')} placeholder="e.g. B1, G, 1–14" /></Field>
      </Row>
      <Row>
        <Field label="Capacity (kg)"><input type="number" style={ipt} value={f.capacity_kg ?? ''} onChange={set('capacity_kg')} /></Field>
        <Field label="Persons"><input type="number" style={ipt} value={f.persons ?? ''} onChange={set('persons')} /></Field>
        <Field label="Speed (m/s)"><input type="number" step="0.01" style={ipt} value={f.speed_mps ?? ''} onChange={set('speed_mps')} /></Field>
        <Field label="Stops"><input type="number" style={ipt} value={f.stops ?? ''} onChange={set('stops')} /></Field>
      </Row>
      <Row>
        <Field label="Installed"><input type="date" style={ipt} value={f.installed_date || ''} onChange={set('installed_date')} /></Field>
        <Field label="Handed over"><input type="date" style={ipt} value={f.handover_date || ''} onChange={set('handover_date')} /></Field>
        <Field label="Warranty ends"><input type="date" style={ipt} value={f.warranty_end || ''} onChange={set('warranty_end')} /></Field>
        {f.id && <Field label="Status"><select style={ipt} value={f.status} onChange={set('status')}>{['active', 'out_of_service', 'decommissioned'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>}
      </Row>
      {!f.id && <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8 }}>With no warranty date, the warranty runs 12 months from handover.</div>}
      <Field label="Notes"><textarea rows={2} style={ipt} value={f.notes || ''} onChange={set('notes')} /></Field>
    </Modal>
  );
}

function LiftDetail({ id, onClose, onEdit, canEdit }) {
  const [l, setL] = useState(null);
  useEffect(() => { getLiftAPI(id).then((r) => setL(r.data.data)).catch(() => {}); }, [id]);
  return (
    <Modal title={l ? `${l.unit_code} · ${l.building_name}` : 'Lift'} onClose={onClose} width={880}
      footer={canEdit && l ? <button style={btn(G)} onClick={() => onEdit(l)}><Edit2 size={12} /> Edit</button> : null}>
      {!l ? 'Loading…' : (
        <>
          <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
            <Pill value={l.status} />{l.under_warranty && <Pill value="warranty">Under warranty to {l.warranty_end}</Pill>}
            {l.contract_number ? <Pill value="comprehensive">{l.contract_number} · {label(l.contract_type)} to {l.contract_end}</Pill> : !l.under_warranty && <Pill value="chargeable">No contract</Pill>}
            <Pill value={l.certificate_status}>Certificate: {label(l.certificate_status)}{l.certificate_valid_until ? ` to ${l.certificate_valid_until}` : ''}</Pill>
          </div>
          <Info items={[
            ['Customer', l.customer_name], ['Type', label(l.unit_type)], ['Brand / model', [l.brand, l.model].filter(Boolean).join(' ') || null], ['Serial no.', l.serial_number],
            ['Capacity', l.capacity_kg ? `${l.capacity_kg} kg${l.persons ? ` · ${l.persons} persons` : ''}` : null], ['Speed', l.speed_mps ? `${l.speed_mps} m/s` : null],
            ['Stops', l.stops], ['Floors served', l.floors_served], ['Controller', l.controller_type], ['Drive', l.drive_type],
            ['Installed', l.installed_date], ['Handed over', l.handover_date], ['Last service', l.last_service_date], ['Address', [l.site_address, l.city].filter(Boolean).join(', ') || null],
            l.project_number && ['Installation project', `${l.project_number} ${l.project_name || ''}`],
          ]} />
          <Section title="Breakdown calls">
            <Table head={['Call', 'Reported', 'Priority', 'Description', 'Action taken', 'Status']} empty="No calls">
              {l.calls.map((c) => <tr key={c.id}><td style={td}>{c.call_number}</td><td style={td}>{dt(c.reported_at)}</td><td style={td}><Pill value={c.priority} /></td><td style={td}>{c.description}</td><td style={td}>{c.action_taken || '—'}</td><td style={td}><Pill value={c.status} /></td></tr>)}
            </Table>
          </Section>
          <Section title="Maintenance visits">
            <Table head={['Visit', 'Date', 'Done', 'Findings', 'Status']} empty="No visits">
              {l.visits.map((v) => <tr key={v.id}><td style={td}>{v.visit_number}</td><td style={td}>{v.scheduled_date}</td><td style={td}>{v.completed_date || '—'}</td><td style={td}>{v.findings || '—'}</td><td style={td}><Pill value={v.status} /></td></tr>)}
            </Table>
          </Section>
          <Section title="Contracts">
            <Table head={['Contract', 'Type', 'From', 'To', 'Value', 'Status']} empty="No contracts">
              {l.contracts.map((c) => <tr key={c.id}><td style={td}>{c.contract_number}</td><td style={td}>{label(c.contract_type)}</td><td style={td}>{c.start_date}</td><td style={td}>{c.end_date}</td><td style={td}>AED {fmt(c.contract_value)}</td><td style={td}><Pill value={c.status} /></td></tr>)}
            </Table>
          </Section>
          <Section title="Inspections">
            <Table head={['Date', 'Agency', 'Certificate', 'Result', 'Valid until']} empty="No inspections recorded">
              {l.inspections.map((i) => <tr key={i.id}><td style={td}>{i.inspection_date}</td><td style={td}>{i.agency || '—'}</td><td style={td}>{i.certificate_no || '—'}</td><td style={td}><Pill value={i.result} /></td><td style={td}>{i.valid_until || '—'}</td></tr>)}
            </Table>
          </Section>
        </>
      )}
    </Modal>
  );
}

export default function LiftsPage() {
  const { hasPermission } = useAuth();
  const [params] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState({ search: '', status: '', coverage: '', unit_type: '' });
  const [form, setForm] = useState(null);
  const [open, setOpen] = useState(params.get('id') ? Number(params.get('id')) : null);
  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await getLiftsAPI({ ...q, limit: 500 }); setRows(r.data.data || []); } catch { /* shown by the API layer */ }
    setLoading(false);
  }, [q]);
  useEffect(() => { load(); }, [load]);
  const canEdit = hasPermission('SRV_LIFT', 'edit');
  return (
    <AppLayout title="Lift Register">
      <Header title="Lift Register" sub="Every lift and escalator you installed or maintain">
        {hasPermission('SRV_LIFT', 'create') && <button style={btn(G)} onClick={() => setForm(EMPTY)}><Plus size={13} /> Add lift</button>}
      </Header>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={14} style={{ position: 'absolute', left: 9, top: 9, color: '#94a3b8' }} />
          <input style={{ ...ipt, paddingLeft: 28 }} placeholder="Unit code, building, customer, serial…" value={q.search} onChange={(e) => setQ((p) => ({ ...p, search: e.target.value }))} />
        </div>
        <select style={{ ...ipt, width: 160 }} value={q.status} onChange={(e) => setQ((p) => ({ ...p, status: e.target.value }))}><option value="">All statuses</option>{['active', 'out_of_service', 'decommissioned'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
        <select style={{ ...ipt, width: 160 }} value={q.coverage} onChange={(e) => setQ((p) => ({ ...p, coverage: e.target.value }))}><option value="">Any cover</option><option value="contract">Under contract</option><option value="warranty">Under warranty</option><option value="none">No cover</option></select>
        <select style={{ ...ipt, width: 150 }} value={q.unit_type} onChange={(e) => setQ((p) => ({ ...p, unit_type: e.target.value }))}><option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
      </div>
      <Table loading={loading} head={['Unit', 'Building', 'Customer', 'Type', 'Cover', 'Certificate', 'Last service', 'Open calls', 'Status']} empty="No lifts yet. Add the lifts you maintain.">
        {rows.map((l) => (
          <tr key={l.id} onClick={() => setOpen(l.id)} style={{ cursor: 'pointer' }}>
            <td style={td}><b>{l.unit_code}</b><div style={{ fontSize: 11, color: '#64748b' }}>{l.serial_number}</div></td>
            <td style={td}>{l.building_name}<div style={{ fontSize: 11, color: '#64748b' }}>{l.city}</div></td>
            <td style={td}>{l.customer_name}</td>
            <td style={td}>{label(l.unit_type)}{l.stops ? <div style={{ fontSize: 11, color: '#64748b' }}>{l.stops} stops{l.capacity_kg ? ` · ${l.capacity_kg} kg` : ''}</div> : null}</td>
            <td style={td}>{l.contract_number ? <Pill value="comprehensive">{l.contract_number}</Pill> : l.under_warranty ? <Pill value="warranty">Warranty</Pill> : <Pill value="none">None</Pill>}</td>
            <td style={td}><Pill value={l.certificate_status} />{l.certificate_valid_until && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>to {l.certificate_valid_until}</div>}</td>
            <td style={td}>{l.last_service_date || '—'}</td>
            <td style={{ ...td, fontWeight: l.open_calls ? 700 : 400 }}>{l.open_calls || '—'}</td>
            <td style={td}><Pill value={l.status} /></td>
          </tr>
        ))}
      </Table>
      {open && <LiftDetail id={open} canEdit={canEdit} onClose={() => setOpen(null)} onEdit={(l) => { setOpen(null); setForm(l); }} />}
      {form && <LiftForm value={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
    </AppLayout>
  );
}
