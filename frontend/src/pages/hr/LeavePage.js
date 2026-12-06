import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getLeaveRequestsAPI, createLeaveRequestAPI, editLeaveRequestAPI,
  deleteLeaveRequestAPI, actionLeaveRequestAPI, getLeaveTypesAPI,
  resyncLeaveAttendanceAPI,
} from '../../api/hr';
import { getEmployeesAPI } from '../../api/hr';
import { Plus, X, Loader2, Calendar, CheckCircle, XCircle, Pencil, Trash2, Lock, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';

const STATUS_COLORS = {
  pending:   { bg:'#fffbeb', text:'#b45309', border:'#fde68a' },
  approved:  { bg:'#f0fdf4', text:'#15803d', border:'#bbf7d0' },
  rejected:  { bg:'#fef2f2', text:'#dc2626', border:'#fecaca' },
  cancelled: { bg:'#f9fafb', text:'#6b7280', border:'#e5e7eb' },
};

const EMPTY_FORM = { employee_id:'', leave_type_id:'', start_date:'', end_date:'', reason:'' };

export default function LeavePage() {
  const [requests, setRequests]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [employees, setEmployees]   = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [modal, setModal]           = useState(null); // 'create' | 'edit' | 'action'
  const [form, setForm]             = useState(EMPTY_FORM);
  const [editTarget, setEditTarget] = useState(null);
  const [actionReq, setActionReq]   = useState(null);
  const [actionNote, setActionNote] = useState('');
  const [saving, setSaving]         = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await getLeaveRequestsAPI({ status: statusFilter }); setRequests(data.data||[]); } catch {}
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getLeaveTypesAPI().then(r => setLeaveTypes(r.data.data||[])).catch(()=>{});
    getEmployeesAPI({ limit:200 }).then(r => setEmployees(r.data.data||[])).catch(()=>{});
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault(); setSaving(true);
    try {
      await createLeaveRequestAPI(form);
      toast.success('Leave request submitted');
      setModal(null); load();
    } catch (err) { toast.error(err?.response?.data?.message||'Failed to submit'); }
    setSaving(false);
  };

  const handleEdit = async (e) => {
    e.preventDefault(); setSaving(true);
    try {
      await editLeaveRequestAPI(editTarget.id, form);
      toast.success('Leave request updated');
      setModal(null); load();
    } catch (err) { toast.error(err?.response?.data?.message||'Failed to update'); }
    setSaving(false);
  };

  const handleDelete = async (r) => {
    if (!window.confirm(`Delete leave request for ${r.employee_name} (${r.start_date?.slice(0,10)} – ${r.end_date?.slice(0,10)})?\n\nIf this leave was approved, the attendance records will also be cleared.`)) return;
    try {
      await deleteLeaveRequestAPI(r.id);
      toast.success('Leave request deleted');
      load();
    } catch (err) { toast.error(err?.response?.data?.message||'Failed to delete'); }
  };

  const openEdit = (r) => {
    setEditTarget(r);
    setForm({ employee_id: r.employee_id, leave_type_id: r.leave_type_id, start_date: r.start_date?.slice(0,10), end_date: r.end_date?.slice(0,10), reason: r.reason||'' });
    setModal('edit');
  };

  const handleAction = async (action) => {
    if (!actionReq) return;
    setSaving(true);
    try {
      await actionLeaveRequestAPI(actionReq.id, { action, rejection_reason: actionNote });
      toast.success(action === 'approve'
        ? 'Leave approved — attendance automatically updated'
        : 'Leave rejected');
      setModal(null); setActionReq(null); setActionNote(''); load();
    } catch (err) { toast.error(err?.response?.data?.message||'Action failed'); }
    setSaving(false);
  };

  const calcDays = () => {
    if (!form.start_date || !form.end_date) return '';
    const d = Math.ceil((new Date(form.end_date) - new Date(form.start_date)) / (1000*60*60*24)) + 1;
    return d > 0 ? `${d} day${d>1?'s':''}` : '';
  };

  const inp = (f, type='text') => ({
    type, value: form[f]??'',
    style: { width:'100%', padding:'8px 10px', border:'1px solid #d1d5db', borderRadius:6, fontSize:13, boxSizing:'border-box' },
    onChange: e => setForm(p => ({...p, [f]:e.target.value})),
  });

  const labStyle = { fontSize:11, fontWeight:600, color:'#374151', display:'block', marginBottom:3 };

  const LeaveFormBody = ({ onSubmit, submitLabel }) => (
    <form onSubmit={onSubmit} style={{ padding:20, display:'flex', flexDirection:'column', gap:14 }}>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={labStyle}>Employee *</label>
          <select {...inp('employee_id')} required style={{ ...inp('employee_id').style, background:'#fff' }}>
            <option value="">Select employee…</option>
            {employees.map(e => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
          </select>
        </div>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={labStyle}>Leave Type *</label>
          <select {...inp('leave_type_id')} required style={{ ...inp('leave_type_id').style, background:'#fff' }}>
            <option value="">Select leave type…</option>
            {leaveTypes.map(lt => (
              <option key={lt.id} value={lt.id}>
                {lt.name} ({lt.code}) — {lt.is_paid ? 'Paid' : 'Unpaid'} → marks attendance as [{lt.attendance_code||lt.code}]
              </option>
            ))}
          </select>
        </div>
        <div>
          <label style={labStyle}>Start Date *</label>
          <input {...inp('start_date','date')} required/>
        </div>
        <div>
          <label style={labStyle}>End Date *</label>
          <input {...inp('end_date','date')} required/>
          {calcDays() && <div style={{ fontSize:11, color:'#059669', marginTop:3, fontWeight:600 }}>{calcDays()}</div>}
        </div>
        <div style={{ gridColumn:'1/-1' }}>
          <label style={labStyle}>Reason</label>
          <textarea value={form.reason||''} onChange={e=>setForm(p=>({...p,reason:e.target.value}))} rows={2}
                    style={{ width:'100%', padding:'8px 10px', border:'1px solid #d1d5db', borderRadius:6, fontSize:13, resize:'vertical', boxSizing:'border-box' }}/>
        </div>
      </div>

      {/* Payroll impact notice */}
      {form.leave_type_id && (() => {
        const lt = leaveTypes.find(l => String(l.id) === String(form.leave_type_id));
        if (!lt) return null;
        return (
          <div style={{ padding:'10px 14px', borderRadius:7, border:'1px solid', fontSize:12,
            background: lt.is_paid?'#f0fdf4':'#fef2f2',
            borderColor: lt.is_paid?'#bbf7d0':'#fecaca',
            color: lt.is_paid?'#15803d':'#dc2626' }}>
            {lt.is_paid
              ? `✓ ${lt.name} is a PAID leave — approved dates will be marked [${lt.attendance_code||lt.code}] in attendance and will NOT deduct from salary.`
              : `⚠ ${lt.name} is UNPAID — approved dates will be marked [${lt.attendance_code||lt.code}] in attendance and WILL reduce salary.`}
          </div>
        );
      })()}

      <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
        <button type="button" onClick={() => setModal(null)}
                style={{ padding:'8px 16px', background:'#f3f4f6', border:'1px solid #e5e7eb', borderRadius:6, fontSize:12, fontWeight:600, cursor:'pointer' }}>
          Cancel
        </button>
        <button type="submit" disabled={saving}
                style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 20px', background:'#16a34a', color:'#fff', border:'none', borderRadius:6, fontSize:12, fontWeight:700, cursor:'pointer' }}>
          {saving ? <><Loader2 size={13}/> Saving…</> : submitLabel}
        </button>
      </div>
    </form>
  );

  return (
    <AppLayout title="Leave Management">
      {/* Page header */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
        <div>
          <h1 style={{ fontSize:22, fontWeight:800, color:'#111827', margin:0 }}>Leave Management</h1>
          <p style={{ fontSize:12, color:'#6b7280', marginTop:2 }}>
            Approved leaves auto-block attendance · Paid = no salary deduction · Unpaid = salary deducted
          </p>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <button onClick={async () => {
              try { const { data } = await resyncLeaveAttendanceAPI(); toast.success(data.message || 'Attendance re-synced'); }
              catch (err) { toast.error(err?.response?.data?.message || 'Sync failed'); }
            }}
            title="Re-sync all approved leaves to attendance sheet"
            style={{ display:'flex', alignItems:'center', gap:5, padding:'9px 14px', background:'#f0f9ff', color:'#0369a1', border:'1px solid #bae6fd', borderRadius:8, fontSize:12, fontWeight:600, cursor:'pointer' }}>
            <RefreshCw size={13}/> Sync Attendance
          </button>
          <button onClick={() => { setForm(EMPTY_FORM); setModal('create'); }}
                  style={{ display:'flex', alignItems:'center', gap:6, padding:'9px 18px', background:'#16a34a', color:'#fff', border:'none', borderRadius:8, fontSize:13, fontWeight:700, cursor:'pointer' }}>
            <Plus size={15}/> New Request
          </button>
        </div>
      </div>

      {/* Integration notice */}
      <div style={{ padding:'10px 16px', background:'#f0f9ff', border:'1px solid #bae6fd', borderRadius:8, marginBottom:14, fontSize:12, color:'#0369a1', display:'flex', gap:8, alignItems:'flex-start' }}>
        <Lock size={13} style={{ flexShrink:0, marginTop:1 }}/>
        <span>
          <strong>Attendance Integration:</strong> When a leave is approved, those dates are automatically locked in the Attendance Sheet with the matching code (AL, SL, PL, etc.).
          To change attendance for those dates, modify the leave here — not in the attendance sheet.
          &nbsp;<strong>Paid leave → no salary deduction. Unapproved/pending leave → treated as absent → salary deducted in payroll.</strong>
        </span>
      </div>

      {/* Filter tabs */}
      <div style={{ display:'flex', gap:6, marginBottom:14 }}>
        {[['', 'All'], ['pending','Pending'], ['approved','Approved'], ['rejected','Rejected'], ['cancelled','Cancelled']].map(([val, label]) => (
          <button key={val} onClick={() => setStatusFilter(val)}
                  style={{ padding:'6px 16px', borderRadius:7, border:`1px solid ${statusFilter===val?'#1d4ed8':'#e5e7eb'}`,
                    background: statusFilter===val?'#1d4ed8':'#fff',
                    color: statusFilter===val?'#fff':'#374151',
                    fontSize:12, fontWeight:600, cursor:'pointer' }}>
            {label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div style={{ background:'#fff', border:'1px solid #e5e7eb', borderRadius:12, overflow:'hidden', boxShadow:'0 1px 3px rgba(0,0,0,0.06)' }}>
        {loading ? (
          <div style={{ textAlign:'center', padding:48, color:'#9ca3af' }}>
            <Loader2 size={24} style={{ animation:'spin 1s linear infinite', display:'block', margin:'0 auto 10px', color:'#3b82f6' }}/> Loading…
          </div>
        ) : !requests.length ? (
          <div style={{ textAlign:'center', padding:56, color:'#9ca3af' }}>
            <Calendar size={40} style={{ display:'block', margin:'0 auto 12px' }}/> No leave requests found.
          </div>
        ) : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
              <thead>
                <tr>
                  {['#','Employee','Leave Type','From','To','Days','Status','Payroll Impact','Notes','Actions'].map(h => (
                    <th key={h} style={{ padding:'10px 12px', textAlign:'left', fontWeight:700, color:'#374151', fontSize:11, borderBottom:'2px solid #e5e7eb', background:'#f9fafb', whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {requests.map((r, i) => {
                  const sc = STATUS_COLORS[r.status] || STATUS_COLORS.cancelled;
                  const isApproved = r.status === 'approved';
                  const lt = leaveTypes.find(l => l.id === r.leave_type_id);
                  return (
                    <tr key={r.id} style={{ background: i%2===0?'#fff':'#fafafa' }}>
                      <td style={{ padding:'9px 12px', color:'#9ca3af', fontWeight:600 }}>{i+1}</td>
                      <td style={{ padding:'9px 12px' }}>
                        <div style={{ fontWeight:700, color:'#1d4ed8' }}>{r.employee_name}</div>
                        <div style={{ fontSize:10, color:'#9ca3af' }}>{r.employee_code}</div>
                      </td>
                      <td style={{ padding:'9px 12px' }}>
                        <div style={{ fontWeight:600, color:'#374151' }}>{r.leave_type_name}</div>
                        {lt && (
                          <div style={{ fontSize:10, color: lt.is_paid?'#15803d':'#dc2626', fontWeight:600 }}>
                            [{lt.attendance_code||lt.code}] {lt.is_paid?'Paid':'Unpaid'}
                          </div>
                        )}
                      </td>
                      <td style={{ padding:'9px 12px', color:'#374151' }}>{r.start_date?.slice(0,10)}</td>
                      <td style={{ padding:'9px 12px', color:'#374151' }}>{r.end_date?.slice(0,10)}</td>
                      <td style={{ padding:'9px 12px', textAlign:'center', fontFamily:'monospace', fontWeight:800, color:'#1f2937' }}>
                        {parseFloat(r.days_requested).toFixed(0)}
                      </td>
                      <td style={{ padding:'9px 12px' }}>
                        <div style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 8px', borderRadius:9999, fontSize:11, fontWeight:600,
                          background:sc.bg, color:sc.text, border:`1px solid ${sc.border}` }}>
                          {isApproved && <Lock size={10}/>}
                          {r.status}
                        </div>
                      </td>
                      <td style={{ padding:'9px 12px' }}>
                        {lt ? (
                          <span style={{ fontSize:11, fontWeight:700, color: lt.is_paid?'#15803d':'#dc2626' }}>
                            {lt.is_paid ? '✓ No deduction' : '⚠ Deducted'}
                          </span>
                        ) : '—'}
                        {r.status === 'pending' && (
                          <div style={{ fontSize:10, color:'#9ca3af', marginTop:2 }}>⏳ Pending approval</div>
                        )}
                      </td>
                      <td style={{ padding:'9px 12px', color:'#6b7280', maxWidth:160, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontSize:11 }}>
                        {r.reason || r.rejection_reason || '—'}
                      </td>
                      <td style={{ padding:'9px 12px' }}>
                        <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                          {/* Review/Approve — pending only */}
                          {r.status === 'pending' && (
                            <button onClick={() => { setActionReq(r); setActionNote(''); setModal('action'); }}
                                    title="Review & Approve/Reject"
                                    style={{ display:'flex', alignItems:'center', gap:3, padding:'4px 9px', background:'#1d4ed8', color:'#fff', border:'none', borderRadius:5, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                              <CheckCircle size={11}/> Review
                            </button>
                          )}
                          {/* Reject approved leave back to rejected */}
                          {r.status === 'approved' && (
                            <button onClick={() => { setActionReq(r); setActionNote(''); setModal('action'); }}
                                    title="Reject this approved leave (clears attendance)"
                                    style={{ display:'flex', alignItems:'center', gap:3, padding:'4px 9px', background:'#dc2626', color:'#fff', border:'none', borderRadius:5, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                              <XCircle size={11}/> Reject
                            </button>
                          )}
                          {/* Edit — pending or rejected only */}
                          {['pending','rejected'].includes(r.status) && (
                            <button onClick={() => openEdit(r)}
                                    title="Edit this leave request"
                                    style={{ display:'flex', alignItems:'center', gap:3, padding:'4px 9px', background:'#f59e0b', color:'#fff', border:'none', borderRadius:5, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                              <Pencil size={11}/> Edit
                            </button>
                          )}
                          {/* Delete — any non-paid status */}
                          {r.status !== 'paid' && (
                            <button onClick={() => handleDelete(r)}
                                    title={isApproved ? 'Delete (will also clear attendance records)' : 'Delete leave request'}
                                    style={{ display:'flex', alignItems:'center', gap:3, padding:'4px 8px', background:'#fee2e2', color:'#dc2626', border:'1px solid #fecaca', borderRadius:5, fontSize:11, fontWeight:600, cursor:'pointer' }}>
                              <Trash2 size={11}/>
                              {isApproved ? ' Delete & Clear Att.' : ''}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── CREATE MODAL ── */}
      {modal === 'create' && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(0,0,0,0.45)', display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}
             onClick={e => e.target===e.currentTarget && setModal(null)}>
          <div style={{ background:'#fff', borderRadius:12, width:'100%', maxWidth:540, boxShadow:'0 20px 50px rgba(0,0,0,0.25)', overflow:'hidden' }}>
            <div style={{ background:'#16a34a', padding:'14px 20px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <span style={{ fontSize:14, fontWeight:700, color:'#fff' }}>New Leave Request</span>
              <button onClick={() => setModal(null)} style={{ background:'transparent', border:'none', color:'#fff', cursor:'pointer' }}><X size={16}/></button>
            </div>
            <LeaveFormBody onSubmit={handleCreate} submitLabel="Submit Request"/>
          </div>
        </div>
      )}

      {/* ── EDIT MODAL ── */}
      {modal === 'edit' && editTarget && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(0,0,0,0.45)', display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}
             onClick={e => e.target===e.currentTarget && setModal(null)}>
          <div style={{ background:'#fff', borderRadius:12, width:'100%', maxWidth:540, boxShadow:'0 20px 50px rgba(0,0,0,0.25)', overflow:'hidden' }}>
            <div style={{ background:'#f59e0b', padding:'14px 20px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div>
                <span style={{ fontSize:14, fontWeight:700, color:'#fff' }}>Edit Leave Request</span>
                <span style={{ fontSize:11, color:'rgba(255,255,255,0.75)', marginLeft:10 }}>{editTarget.request_number}</span>
              </div>
              <button onClick={() => setModal(null)} style={{ background:'transparent', border:'none', color:'#fff', cursor:'pointer' }}><X size={16}/></button>
            </div>
            <LeaveFormBody onSubmit={handleEdit} submitLabel="Save Changes"/>
          </div>
        </div>
      )}

      {/* ── ACTION MODAL (approve / reject) ── */}
      {modal === 'action' && actionReq && (
        <div style={{ position:'fixed', inset:0, zIndex:1000, background:'rgba(0,0,0,0.45)', display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}
             onClick={e => e.target===e.currentTarget && setModal(null)}>
          <div style={{ background:'#fff', borderRadius:12, width:'100%', maxWidth:460, boxShadow:'0 20px 50px rgba(0,0,0,0.25)', overflow:'hidden' }}>
            <div style={{ background:'#1e3a5f', padding:'14px 20px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <span style={{ fontSize:14, fontWeight:700, color:'#fff' }}>Review Leave Request</span>
              <button onClick={() => setModal(null)} style={{ background:'transparent', border:'none', color:'#fff', cursor:'pointer' }}><X size={16}/></button>
            </div>
            <div style={{ padding:20 }}>
              {/* Summary card */}
              <div style={{ background:'#f9fafb', border:'1px solid #e5e7eb', borderRadius:8, padding:14, marginBottom:14, fontSize:13 }}>
                <div style={{ fontWeight:700, color:'#111827', fontSize:14 }}>{actionReq.employee_name}</div>
                <div style={{ color:'#6b7280', marginTop:4 }}>{actionReq.leave_type_name} · {parseFloat(actionReq.days_requested).toFixed(0)} day(s)</div>
                <div style={{ color:'#374151', marginTop:2 }}>{actionReq.start_date?.slice(0,10)} → {actionReq.end_date?.slice(0,10)}</div>
                {actionReq.reason && <div style={{ color:'#374151', marginTop:6, fontStyle:'italic' }}>"{actionReq.reason}"</div>}
              </div>

              {/* Payroll impact notice for approvals */}
              {actionReq.status === 'pending' && (() => {
                const lt = leaveTypes.find(l => l.id === actionReq.leave_type_id);
                return lt ? (
                  <div style={{ padding:'9px 12px', borderRadius:7, marginBottom:12, fontSize:12, fontWeight:600,
                    background: lt.is_paid?'#f0fdf4':'#fef2f2',
                    color:      lt.is_paid?'#15803d':'#dc2626',
                    border:    `1px solid ${lt.is_paid?'#bbf7d0':'#fecaca'}` }}>
                    {lt.is_paid
                      ? `✓ PAID leave — attendance will be marked [${lt.attendance_code||lt.code}], no salary deduction.`
                      : `⚠ UNPAID leave — attendance will be marked [${lt.attendance_code||lt.code}], salary will be deducted.`}
                  </div>
                ) : null;
              })()}

              {actionReq.status === 'approved' && (
                <div style={{ padding:'9px 12px', borderRadius:7, marginBottom:12, fontSize:12, background:'#fef2f2', color:'#dc2626', border:'1px solid #fecaca' }}>
                  ⚠ Rejecting an approved leave will clear the auto-created attendance records for those dates.
                </div>
              )}

              <div>
                <label style={{ ...labStyle }}>Notes (optional)</label>
                <textarea value={actionNote} onChange={e => setActionNote(e.target.value)} rows={2}
                          style={{ width:'100%', padding:'8px 10px', border:'1px solid #d1d5db', borderRadius:6, fontSize:13, resize:'vertical', boxSizing:'border-box' }}
                          placeholder="Approval message or rejection reason…"/>
              </div>
              <div style={{ display:'flex', gap:8, marginTop:16 }}>
                <button onClick={() => setModal(null)}
                        style={{ padding:'8px 16px', background:'#f3f4f6', border:'1px solid #e5e7eb', borderRadius:6, fontSize:12, fontWeight:600, cursor:'pointer' }}>
                  Cancel
                </button>
                {actionReq.status === 'pending' && (
                  <button onClick={() => handleAction('reject')} disabled={saving}
                          style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', gap:4, padding:'9px', background:'#dc2626', color:'#fff', border:'none', borderRadius:6, fontWeight:700, fontSize:12, cursor:'pointer' }}>
                    <XCircle size={13}/> {saving?'…':'Reject'}
                  </button>
                )}
                {actionReq.status === 'pending' && (
                  <button onClick={() => handleAction('approve')} disabled={saving}
                          style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', gap:4, padding:'9px', background:'#16a34a', color:'#fff', border:'none', borderRadius:6, fontWeight:700, fontSize:12, cursor:'pointer' }}>
                    <CheckCircle size={13}/> {saving?'Approving…':'Approve & Lock Attendance'}
                  </button>
                )}
                {actionReq.status === 'approved' && (
                  <button onClick={() => handleAction('reject')} disabled={saving}
                          style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', gap:4, padding:'9px', background:'#dc2626', color:'#fff', border:'none', borderRadius:6, fontWeight:700, fontSize:12, cursor:'pointer' }}>
                    <XCircle size={13}/> {saving?'Rejecting…':'Reject & Clear Attendance'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
