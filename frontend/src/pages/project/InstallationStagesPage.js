import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, Circle, PlayCircle, FileText, Plus, Trash2, Edit2, X, ListChecks, AlertTriangle } from 'lucide-react';
import {
  getMilestonesAPI, addStandardMilestonesAPI, addMilestoneAPI, updateMilestoneAPI,
  completeMilestoneAPI, invoiceMilestoneAPI, deleteMilestoneAPI,
} from '../../api/project';

// Installation stages of a lift / escalator project: progress weights and
// milestone billing (SharePoint version)
const G = '#15803d'; const B = '#2563eb'; const A = '#d97706';
const fmt = (n) => Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ipt = { border: '1px solid #d1d5db', borderRadius: 7, padding: '7px 10px', fontSize: 13, width: '100%', boxSizing: 'border-box' };
const btn = (bg, color = 'white') => ({ background: bg, color, border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 });

const STATUS = {
  pending: { label: 'Pending', color: '#64748b', bg: '#f1f5f9', Icon: Circle },
  in_progress: { label: 'In progress', color: B, bg: '#eff6ff', Icon: PlayCircle },
  completed: { label: 'Completed', color: G, bg: '#f0fdf4', Icon: CheckCircle2 },
};

const Card = ({ label, value, sub, color = '#1e293b' }) => (
  <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px', flex: 1, minWidth: 150 }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 800, color, marginTop: 4 }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{sub}</div>}
  </div>
);

export default function InstallationStagesPage({ externalProject = null }) {
  const project = externalProject;
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [edit, setEdit] = useState(null); // { id?, ...fields }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!project?.id) return;
    setLoading(true);
    try {
      const r = await getMilestonesAPI(project.id);
      setRows(r.data.data || []);
      setSummary(r.data.summary || null);
    } catch (e) { toast.error(e?.response?.data?.message || 'Failed to load stages'); }
    setLoading(false);
  }, [project?.id]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn, okMsg) => {
    setBusy(true);
    try { const r = await fn(); toast.success(r?.data?.message || okMsg); await load(); return r; } catch (e) { toast.error(e?.response?.data?.message || 'Failed'); }
    finally { setBusy(false); }
    return null;
  };

  const complete = (m) => {
    const date = window.prompt(`Completion date of "${m.stage_name}" (YYYY-MM-DD)`, todayStr());
    if (!date) return;
    run(() => completeMilestoneAPI(project.id, m.id, { actual_date: date }), 'Stage completed');
  };
  const invoice = (m) => {
    if (!window.confirm(`Raise an invoice of ${m.billing_pct}% (AED ${fmt(m.billing_amount)}) for "${m.stage_name}"?`)) return;
    run(() => invoiceMilestoneAPI(project.id, m.id, { invoice_date: todayStr() }), 'Invoice raised');
  };
  const remove = (m) => {
    if (!window.confirm(`Delete stage "${m.stage_name}"?`)) return;
    run(() => deleteMilestoneAPI(project.id, m.id), 'Stage deleted');
  };
  const save = async () => {
    const { id, ...body } = edit;
    const r = await run(() => (id ? updateMilestoneAPI(project.id, id, body) : addMilestoneAPI(project.id, body)), 'Saved');
    if (r) setEdit(null);
  };

  if (!project?.id) return <div style={{ padding: 30, color: '#94a3b8' }}>Select a project.</div>;

  return (
    <div style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}><ListChecks size={18} color={G} /> Installation Stages</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Each stage carries a share of the physical work (progress) and of the contract value (billing).</div>
        </div>
        {rows.length > 0 && (
          <button style={btn(G)} disabled={busy} onClick={() => setEdit({ stage_name: '', weight_pct: 0, billing_pct: 0, planned_date: '' })}><Plus size={13} /> Add stage</button>
        )}
      </div>

      {summary && rows.length > 0 && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <Card label="Progress" value={`${fmt(summary.completed_weight)}%`} sub={`${summary.stages_completed} of ${summary.stages_total} stages done`} color={G} />
          <Card label="Contract value" value={`AED ${fmt(summary.base_amount)}`} sub={summary.base_amount ? 'approved budget' : 'set when the quotation is accepted'} />
          <Card label="Ready to bill" value={summary.ready_to_bill} sub="completed stages not invoiced" color={summary.ready_to_bill ? A : '#1e293b'} />
          <Card label="Overdue stages" value={summary.overdue} sub="past their planned date" color={summary.overdue ? '#dc2626' : '#1e293b'} />
        </div>
      )}
      {summary && rows.length > 0 && (Math.abs(summary.total_weight - 100) > 0.01 || Math.abs(summary.total_billing - 100) > 0.01) && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 8, padding: '8px 12px', fontSize: 12, marginBottom: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
          <AlertTriangle size={14} /> Progress weights add up to {fmt(summary.total_weight)}% and billing to {fmt(summary.total_billing)}%. Both should add up to 100%.
        </div>
      )}

      {loading ? (
        <div style={{ padding: 30, textAlign: 'center', color: '#94a3b8' }}>Loading…</div>
      ) : rows.length === 0 ? (
        <div style={{ background: 'white', border: '1px dashed #cbd5e1', borderRadius: 10, padding: 30, textAlign: 'center' }}>
          <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>No installation stages yet</div>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 14 }}>
            Stages are added automatically when the project is activated. You can also add the standard lift stages now:
            survey, drawings, delivery, rails, machine &amp; car, doors, wiring, testing, inspection and handover,
            billed 30% advance · 40% on delivery · 20% on testing · 10% on handover.
          </div>
          <button style={btn(G)} disabled={busy} onClick={() => run(() => addStandardMilestonesAPI(project.id), 'Stages added')}><ListChecks size={13} /> Add standard lift stages</button>
        </div>
      ) : (
        <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f8fafc', color: '#64748b', fontSize: 11, textTransform: 'uppercase', textAlign: 'left' }}>
                {['#', 'Stage', 'Weight', 'Billing', 'Planned', 'Started', 'Completed', 'Status', 'Invoice', ''].map((h) => <th key={h} style={{ padding: '10px 12px', fontWeight: 700 }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const st = STATUS[m.status] || STATUS.pending;
                return (
                  <tr key={m.id} style={{ borderTop: '1px solid #f1f5f9', background: m.overdue ? '#fef2f2' : 'white' }}>
                    <td style={{ padding: '9px 12px', color: '#94a3b8' }}>{m.seq_no}</td>
                    <td style={{ padding: '9px 12px', fontWeight: 600, color: '#1e293b' }}>{m.stage_name}{m.notes && <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400 }}>{m.notes}</div>}</td>
                    <td style={{ padding: '9px 12px' }}>{fmt(m.weight_pct)}%</td>
                    <td style={{ padding: '9px 12px' }}>{Number(m.billing_pct) ? <>{fmt(m.billing_pct)}%<div style={{ fontSize: 11, color: '#64748b' }}>AED {fmt(m.billing_amount)}</div></> : '—'}</td>
                    <td style={{ padding: '9px 12px', color: m.overdue ? '#dc2626' : '#374151', fontWeight: m.overdue ? 700 : 400 }}>{m.planned_date || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>{m.start_date || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>{m.actual_date || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ background: st.bg, color: st.color, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><st.Icon size={11} />{st.label}</span>
                    </td>
                    <td style={{ padding: '9px 12px', fontSize: 12 }}>{m.invoice_number ? <span>{m.invoice_number}<div style={{ color: '#64748b', fontSize: 11 }}>{m.invoice_status}</div></span> : '—'}</td>
                    <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', textAlign: 'right' }}>
                      {m.status === 'pending' && <button style={{ ...btn('#eff6ff', B), marginRight: 4 }} disabled={busy} onClick={() => run(() => updateMilestoneAPI(project.id, m.id, { status: 'in_progress' }), 'Stage started')}><PlayCircle size={12} /> Start</button>}
                      {m.status !== 'completed' && <button style={{ ...btn(G), marginRight: 4 }} disabled={busy} onClick={() => complete(m)}><CheckCircle2 size={12} /> Complete</button>}
                      {m.status === 'completed' && Number(m.billing_pct) > 0 && (!m.invoice_number || m.invoice_status === 'cancelled') && (
                        <button style={{ ...btn(A), marginRight: 4 }} disabled={busy} onClick={() => invoice(m)}><FileText size={12} /> Invoice</button>
                      )}
                      {m.status === 'completed' && <button style={{ ...btn('#f1f5f9', '#475569'), marginRight: 4 }} disabled={busy} onClick={() => run(() => updateMilestoneAPI(project.id, m.id, { status: 'in_progress' }), 'Stage reopened')}>Reopen</button>}
                      <button style={{ ...btn('#f1f5f9', '#475569'), marginRight: 4 }} disabled={busy} onClick={() => setEdit({ id: m.id, stage_name: m.stage_name, weight_pct: m.weight_pct, billing_pct: m.billing_pct, planned_date: m.planned_date || '', notes: m.notes || '' })}><Edit2 size={12} /></button>
                      {m.status !== 'completed' && !m.invoice_number && <button style={btn('#fef2f2', '#dc2626')} disabled={busy} onClick={() => remove(m)}><Trash2 size={12} /></button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: 'white', borderRadius: 12, width: 440, maxWidth: '92vw', padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{edit.id ? 'Edit stage' : 'Add stage'}</div>
              <button onClick={() => setEdit(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={16} /></button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Stage name</label>
            <input style={{ ...ipt, marginBottom: 10 }} value={edit.stage_name} onChange={(e) => setEdit((p) => ({ ...p, stage_name: e.target.value }))} />
            <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
              <div style={{ flex: 1 }}><label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Progress weight %</label>
                <input type="number" min="0" max="100" step="0.5" style={ipt} value={edit.weight_pct} onChange={(e) => setEdit((p) => ({ ...p, weight_pct: e.target.value }))} /></div>
              <div style={{ flex: 1 }}><label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Billing % of contract</label>
                <input type="number" min="0" max="100" step="0.5" style={ipt} value={edit.billing_pct} onChange={(e) => setEdit((p) => ({ ...p, billing_pct: e.target.value }))} /></div>
            </div>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Planned date</label>
            <input type="date" style={{ ...ipt, marginBottom: 10 }} value={edit.planned_date} onChange={(e) => setEdit((p) => ({ ...p, planned_date: e.target.value }))} />
            <label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>Notes</label>
            <textarea rows={2} style={{ ...ipt, marginBottom: 14 }} value={edit.notes || ''} onChange={(e) => setEdit((p) => ({ ...p, notes: e.target.value }))} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button style={btn('#f1f5f9', '#475569')} onClick={() => setEdit(null)}>Cancel</button>
              <button style={btn(G)} disabled={busy || !edit.stage_name} onClick={save}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
