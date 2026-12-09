import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { getProductionOrderAPI, getBOMByIdAPI, updateBOMStatusAPI, updateProductionStatusAPI } from '../../api/production';
import { Modal, Table, Pill, Info, Section, Field, Row, td, ipt, btn, fmt, label, todayStr, useRunner, setter, G, R } from '../service/ui';

// Production details for the SharePoint version: an order with its
// materials and stock, a BOM with its cost, and the completion form
export const NEXT_STATUS = {
  draft: ['released', 'in_progress', 'cancelled'],
  released: ['draft', 'in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
};
const TONE = { draft: 'gray', released: 'blue', in_progress: 'amber', completed: 'green', cancelled: 'gray', active: 'green', obsolete: 'red' };
const qty = (n) => Number(n || 0).toLocaleString('en-AE', { maximumFractionDigits: 4 });

export function OrderDetail({ id, onClose }) {
  const [o, setO] = useState(null);
  useEffect(() => { getProductionOrderAPI(id).then((r) => setO(r.data.data)).catch(() => {}); }, [id]);
  if (!o) return <Modal title="Production order" onClose={onClose}>Loading…</Modal>;
  const short = o.materials.filter((m) => m.short);
  return (
    <Modal title={`${o.order_number} · ${o.product_name}`} onClose={onClose} width={860}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}><Pill value={o.status} tone={TONE[o.status]} />{o.overdue && <Pill value="overdue">Past planned end</Pill>}</div>
      <Info items={[
        ['Planned quantity', qty(o.planned_qty)], ['Good / rejected', o.status === 'completed' ? `${qty(o.produced_qty)} / ${qty(o.rejected_qty)}` : null],
        ['BOM', o.bom_number ? `${o.bom_number} v${o.bom_version}` : 'None (no materials planned)'], ['Warehouse', o.warehouse_name],
        ['Planned', `${o.planned_start || '—'} to ${o.planned_end || '—'}`], ['Actual', o.actual_start ? `${o.actual_start} to ${o.actual_end || '…'}` : null],
        ['Project / job', o.project_ref], ['Created by', o.created_by_name],
        ['Material cost', `AED ${fmt(o.total_material_cost)}`], ['Labour + overhead', Number(o.total_labour_cost) + Number(o.total_overhead_cost) ? `AED ${fmt(Number(o.total_labour_cost) + Number(o.total_overhead_cost))}` : null],
        ['Total cost', Number(o.total_cost) ? `AED ${fmt(o.total_cost)}` : null], ['Cost per unit', o.unit_cost ? `AED ${fmt(o.unit_cost)}` : null],
      ]} />
      {short.length > 0 && <div style={{ background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', borderRadius: 8, padding: '8px 12px', fontSize: 12, marginTop: 12 }}>
        Not enough stock to start: {short.map((m) => m.product_name).join(', ')}. Receive or transfer the material first, or reduce the quantity.</div>}
      <Section title="Materials">
        <Table head={['Component', 'Planned', 'In stock', 'Issued', 'Returned', 'Unit cost', 'Cost']} empty="No materials: the order has no BOM">
          {o.materials.map((m) => (
            <tr key={m.id} style={{ background: m.short ? '#fef2f2' : 'white' }}>
              <td style={td}>{m.product_name}<div style={{ fontSize: 11, color: '#64748b' }}>{m.product_code}</div></td>
              <td style={td}>{qty(m.planned_qty)}</td>
              <td style={{ ...td, color: m.short ? R : '#1e293b', fontWeight: m.short ? 700 : 400 }}>{qty(m.available_qty)}</td>
              <td style={td}>{qty(m.issued_qty)}{m.issue_date && <div style={{ fontSize: 11, color: '#64748b' }}>{m.issue_date}</div>}</td>
              <td style={td}>{Number(m.returned_qty) ? qty(m.returned_qty) : '—'}</td>
              <td style={td}>{fmt(Number(m.unit_cost) || m.avg_cost)}</td>
              <td style={td}>{fmt((Number(m.issued_qty) - Number(m.returned_qty) || Number(m.planned_qty)) * (Number(m.unit_cost) || m.avg_cost))}</td>
            </tr>
          ))}
        </Table>
      </Section>
      {o.notes && <Section title="Notes"><div style={{ fontSize: 13 }}>{o.notes}</div></Section>}
    </Modal>
  );
}

export function BOMDetail({ id, canEdit, onClose, onChanged }) {
  const [b, setB] = useState(null);
  const load = () => getBOMByIdAPI(id).then((r) => setB(r.data.data)).catch(() => {});
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [run, busy] = useRunner(async () => { await load(); onChanged(); });
  if (!b) return <Modal title="Bill of materials" onClose={onClose}>Loading…</Modal>;
  const setStatus = (status) => run(() => updateBOMStatusAPI(b.id, { status }), 'BOM updated');
  return (
    <Modal title={`${b.bom_number} · ${b.product_name} v${b.bom_version}`} onClose={onClose} width={760}
      footer={canEdit && <>
        {b.status !== 'active' && <button style={btn(G)} disabled={busy} onClick={() => setStatus('active')}>Make active</button>}
        {b.status !== 'obsolete' && <button style={btn('#fef2f2', R)} disabled={busy} onClick={() => setStatus('obsolete')}>Make obsolete</button>}
      </>}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}><Pill value={b.status} tone={TONE[b.status]} /></div>
      <Info items={[['Makes', `${qty(b.quantity)} × ${b.product_name}`], ['Material cost per unit', `AED ${fmt(b.unit_cost)}`], ['Notes', b.notes]]} />
      <Section title="Components">
        <Table head={['#', 'Component', 'Quantity', 'Scrap %', 'Cost price', 'Line cost']}>
          {b.lines.map((l) => (
            <tr key={l.id}><td style={td}>{l.line_no}</td><td style={td}>{l.product_name}<div style={{ fontSize: 11, color: '#64748b' }}>{l.product_code}</div></td>
              <td style={td}>{qty(l.quantity)}</td><td style={td}>{Number(l.scrap_pct) ? `${l.scrap_pct}%` : '—'}</td><td style={td}>{fmt(l.cost_price)}</td><td style={td}>{fmt(l.line_cost)}</td></tr>
          ))}
        </Table>
      </Section>
      <div style={{ fontSize: 12, color: '#64748b', marginTop: 10 }}>Costs use each component's cost price. Orders use the latest active version unless another BOM is chosen.</div>
    </Modal>
  );
}

export function CompleteOrder({ order, onClose, onDone }) {
  const [f, setF] = useState({ produced_qty: order.planned_qty, rejected_qty: 0, actual_end: todayStr(), total_labour_cost: '', total_overhead_cost: '' });
  const set = setter(setF);
  const [run, busy] = useRunner();
  const save = async () => { if (await run(() => updateProductionStatusAPI(order.id, { status: 'completed', ...f }), 'Production completed')) onDone(); };
  return (
    <Modal title={`Complete ${order.order_number} · ${order.product_name}`} onClose={onClose} width={560}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy} onClick={save}><CheckCircle2 size={12} /> Complete</button></>}>
      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>
        The good quantity goes into {order.warehouse_name || 'the warehouse'} at its cost: materials issued + labour + overhead, divided by the good quantity.
        {order.status !== 'in_progress' && ' The materials are issued now.'}
      </div>
      <Row>
        <Field label={`Good quantity (planned ${qty(order.planned_qty)})`}><input type="number" style={ipt} value={f.produced_qty} onChange={set('produced_qty')} /></Field>
        <Field label="Rejected"><input type="number" style={ipt} value={f.rejected_qty} onChange={set('rejected_qty')} /></Field>
        <Field label="Finished on"><input type="date" style={ipt} value={f.actual_end} onChange={set('actual_end')} /></Field>
      </Row>
      <Row>
        <Field label="Labour cost (AED)"><input type="number" style={ipt} value={f.total_labour_cost} onChange={set('total_labour_cost')} placeholder="0" /></Field>
        <Field label="Overhead (AED)"><input type="number" style={ipt} value={f.total_overhead_cost} onChange={set('total_overhead_cost')} placeholder="0" /></Field>
      </Row>
      <div style={{ fontSize: 11, color: '#94a3b8' }}>{label(order.status)} order</div>
    </Modal>
  );
}
