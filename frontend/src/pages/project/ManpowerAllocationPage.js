import React, { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { Users, ChevronLeft, ChevronRight, Save, Trash2 } from 'lucide-react';
import { getAllocationsAPI, createAllocationAPI, updateAllocationAPI, deleteAllocationAPI } from '../../api/project';
import { getProjectsAPI } from '../../api/project';
import { getEmployeesAPI, getAttendanceAPI } from '../../api/hr';

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

const G = '#15803d'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const StatusBadge = ({ a }) => {
  let label, color, bg;
  if (!a || (!a.project_id && !a.allocation_id)) { label = 'General Work'; color = '#6b7280'; bg = '#f1f5f9'; }
  else if (!a.project_id && a.allocation_id)      { label = 'Remove';       color = '#dc2626'; bg = '#fef2f2'; }
  else if (a.project_id && !a.allocation_id)       { label = 'New';          color = '#2563eb'; bg = '#eff6ff'; }
  else if (a.project_id !== a.orig_project_id)     { label = 'Modified';     color = '#d97706'; bg = '#fffbeb'; }
  else                                              { label = 'Saved';        color = G;         bg = '#f0fdf4'; }
  return <span style={{ background: bg, color, padding: '2px 8px', borderRadius: 20, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{label}</span>;
};

export default function ManpowerAllocationPage({ embedded = false }) {
  const [date, setDate] = useState(localToday());
  const [presentEmps, setPresentEmps] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [projects, setProjects] = useState([]);
  const [empMap, setEmpMap] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load static reference data once
  useEffect(() => {
    getProjectsAPI({ status: 'active', limit: 100 })
      .then(r => setProjects(r.data.data || []))
      .catch(() => {});
    getEmployeesAPI({ limit: 500, status: 'active' })
      .then(r => {
        const map = {};
        (r.data.data || []).forEach(e => {
          const monthly = parseFloat(e.basic_salary||0) + parseFloat(e.housing_allowance||0)
            + parseFloat(e.transport_allowance||0) + parseFloat(e.other_allowance||0);
          map[e.id] = { ...e, hourly_rate: monthly > 0 ? monthly / 26 / 8 : 0 };
        });
        setEmpMap(map);
      })
      .catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [attR, allocR] = await Promise.all([
        getAttendanceAPI({ date, limit: 200 }),
        getAllocationsAPI({ date, limit: 200 }),
      ]);

      const present = (attR.data.data || []).filter(a => a.status === 'PR');
      setPresentEmps(present);

      const allocs = allocR.data.data || [];
      const newAssign = {};

      // Default for every present employee
      present.forEach(att => {
        const hrs = parseFloat(att.hours_worked || 0);
        const workHours = hrs >= 1 ? parseFloat(Math.min(hrs, 12).toFixed(1)) : 8;
        newAssign[att.employee_id] = {
          project_id: '',
          working_hours: workHours,
          overtime_hours: parseFloat(att.overtime_hrs || 0),
          allocation_id: null,
          orig_project_id: '',
        };
      });

      // Override with saved allocations
      allocs.forEach(a => {
        if (newAssign[a.employee_id] !== undefined) {
          newAssign[a.employee_id] = {
            project_id: String(a.project_id),
            working_hours: parseFloat(a.working_hours),
            overtime_hours: parseFloat(a.overtime_hours),
            allocation_id: a.id,
            orig_project_id: String(a.project_id),
          };
        }
      });

      setAssignments(newAssign);
    } catch {
      toast.error('Failed to load attendance data');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => { loadData(); }, [loadData]);

  const prevDay = () => { const d = new Date(date); d.setDate(d.getDate()-1); setDate(d.toISOString().slice(0,10)); };
  const nextDay = () => { const d = new Date(date); d.setDate(d.getDate()+1); setDate(d.toISOString().slice(0,10)); };

  const updateAssignment = (empId, field, value) =>
    setAssignments(prev => ({ ...prev, [empId]: { ...prev[empId], [field]: value } }));

  // Live cost preview (uses empMap hourly rate)
  const calcCost = (empId, a) => {
    const emp = empMap[empId];
    if (!emp || !a?.project_id) return 0;
    return emp.hourly_rate * parseFloat(a.working_hours||8)
         + emp.hourly_rate * parseFloat(a.overtime_hours||0) * 1.5;
  };

  const summary = useMemo(() => {
    const byProject = {};
    let totalCost = 0, assignedCount = 0;
    presentEmps.forEach(att => {
      const a = assignments[att.employee_id];
      if (!a?.project_id) return;
      assignedCount++;
      const emp = empMap[att.employee_id];
      const rate = emp?.hourly_rate || 0;
      const cost = rate * parseFloat(a.working_hours||8) + rate * parseFloat(a.overtime_hours||0) * 1.5;
      totalCost += cost;
      const pid = a.project_id;
      if (!byProject[pid]) {
        const proj = projects.find(p => String(p.id) === pid);
        byProject[pid] = { name: proj?.project_name || '?', number: proj?.project_number || '?', count: 0, cost: 0 };
      }
      byProject[pid].count++;
      byProject[pid].cost += cost;
    });
    return { totalCost, assignedCount, byProject: Object.values(byProject) };
  }, [presentEmps, assignments, projects, empMap]);

  const handleDeleteRow = async (allocId, empId) => {
    if (!window.confirm('Remove this allocation?')) return;
    try {
      await deleteAllocationAPI(allocId);
      toast.success('Allocation removed');
      // Clear from local state without full reload
      setAssignments(prev => ({
        ...prev,
        [empId]: { ...prev[empId], project_id: '', allocation_id: null, orig_project_id: '' },
      }));
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Failed to delete');
    }
  };

  const handleSaveAll = async () => {
    if (presentEmps.length === 0) return toast.error('No present employees to save');
    setSaving(true);
    let success = 0, errors = 0;

    for (const att of presentEmps) {
      const empId = att.employee_id;
      const a = assignments[empId] || {};
      const selPid = a.project_id;
      const origPid = a.orig_project_id;
      const allocId = a.allocation_id;
      const workHrs = parseFloat(a.working_hours) || 8;
      const otHrs   = parseFloat(a.overtime_hours) || 0;

      try {
        if (selPid && selPid !== origPid) {
          if (allocId) await deleteAllocationAPI(allocId);
          await createAllocationAPI({ employee_id: empId, project_id: selPid, working_hours: workHrs, overtime_hours: otHrs, allocation_date: date });
          success++;
        } else if (selPid && selPid === origPid && allocId) {
          await updateAllocationAPI(allocId, { working_hours: workHrs, overtime_hours: otHrs });
          success++;
        } else if (!selPid && allocId) {
          await deleteAllocationAPI(allocId);
          success++;
        } else if (selPid && !allocId) {
          await createAllocationAPI({ employee_id: empId, project_id: selPid, working_hours: workHrs, overtime_hours: otHrs, allocation_date: date });
          success++;
        }
        // selPid === '' && allocId === null → general work, no DB record needed
      } catch (e) {
        errors++;
        console.error('Allocation error for', att.employee_name, ':', e?.response?.data?.message || e.message);
      }
    }

    setSaving(false);
    if (errors === 0) toast.success(`Saved ${success} allocation(s) for ${date}`);
    else toast.error(`${success} saved, ${errors} failed — check console`);
    await loadData();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>

      {/* ── Top Header ── */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#1e293b' }}>Daily Manpower Assignment</div>
            <div style={{ fontSize: 11, color: '#64748b' }}>Present employees auto-loaded from attendance — assign each to a project</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
            <button onClick={prevDay} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, padding: '7px 10px', cursor: 'pointer' }}>
              <ChevronLeft size={15} />
            </button>
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '7px 12px', fontSize: 14, fontWeight: 700, color: '#1e293b', outline: 'none' }} />
            <button onClick={nextDay} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, padding: '7px 10px', cursor: 'pointer' }}>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        {/* Stats strip + Save button */}
        {presentEmps.length > 0 && (
          <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ background: '#f0fdf4', borderRadius: 7, padding: '5px 12px', fontSize: 12, color: G, fontWeight: 700 }}>
              Present: {presentEmps.length}
            </div>
            <div style={{ background: '#eff6ff', borderRadius: 7, padding: '5px 12px', fontSize: 12, color: '#2563eb', fontWeight: 700 }}>
              Assigned to Project: {summary.assignedCount}
            </div>
            <div style={{ background: '#f9fafb', borderRadius: 7, padding: '5px 12px', fontSize: 12, color: '#6b7280', fontWeight: 700 }}>
              General Work: {presentEmps.length - summary.assignedCount}
            </div>
            <div style={{ background: '#fffbeb', borderRadius: 7, padding: '5px 12px', fontSize: 12, color: A, fontWeight: 700 }}>
              Est. Project Cost: AED {fmt(summary.totalCost)}
            </div>
            <button onClick={handleSaveAll} disabled={saving}
              style={{ marginLeft: 'auto', background: G, color: 'white', border: 'none', borderRadius: 7, padding: '7px 18px', fontSize: 13, cursor: saving ? 'default' : 'pointer', display: 'flex', alignItems: 'center', gap: 6, opacity: saving ? 0.7 : 1, fontWeight: 600 }}>
              <Save size={14} />
              {saving ? 'Saving…' : 'Save All Assignments'}
            </button>
          </div>
        )}
      </div>

      {/* ── Main Content ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200, color: '#94a3b8', fontSize: 14 }}>
            Loading attendance…
          </div>
        ) : presentEmps.length === 0 ? (
          <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 48, textAlign: 'center' }}>
            <Users size={48} color="#cbd5e1" style={{ marginBottom: 16, display: 'block', margin: '0 auto 16px' }} />
            <div style={{ fontSize: 16, fontWeight: 700, color: '#475569', marginBottom: 8 }}>
              No attendance marked for {date}
            </div>
            <div style={{ fontSize: 13, color: '#94a3b8', maxWidth: 400, margin: '0 auto', lineHeight: 1.6 }}>
              Mark employee attendance in <strong>HR → Attendance</strong> first.
              All employees marked <strong>Present</strong> will automatically appear here for project assignment.
            </div>
          </div>
        ) : (
          <>
            {/* Allocation Table */}
            <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
                <colgroup>
                  <col style={{ width: '18%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '28%' }} />
                  <col style={{ width: '8%' }} />
                  <col style={{ width: '7%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '6%' }} />
                </colgroup>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                    <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Employee</th>
                    <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Designation</th>
                    <th style={{ padding: '10px 14px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Assign to Project</th>
                    <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Work Hrs</th>
                    <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>OT Hrs</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Est. Cost (AED)</th>
                    <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Status</th>
                    <th style={{ padding: '10px 8px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {presentEmps.map((att, idx) => {
                    const a = assignments[att.employee_id] || {};
                    const emp = empMap[att.employee_id];
                    const cost = calcCost(att.employee_id, a);
                    return (
                      <tr key={att.id || att.employee_id}
                        style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? 'white' : '#fafafa' }}>
                        <td style={{ padding: '10px 14px' }}>
                          <div style={{ fontWeight: 600, color: '#1e293b' }}>{att.employee_name}</div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>{att.employee_code}</div>
                        </td>
                        <td style={{ padding: '10px 14px', fontSize: 12, color: '#64748b' }}>
                          {emp?.designation || '—'}
                        </td>
                        <td style={{ padding: '8px 14px' }}>
                          <select
                            value={a.project_id || ''}
                            onChange={e => updateAssignment(att.employee_id, 'project_id', e.target.value)}
                            style={{
                              width: '100%', border: '1px solid #d1d5db', borderRadius: 6,
                              padding: '5px 8px', fontSize: 12, cursor: 'pointer',
                              background: a.project_id ? '#f0fdf4' : 'white',
                              color: a.project_id ? G : '#64748b',
                              outline: 'none',
                            }}
                          >
                            <option value=''>— General Work —</option>
                            {projects.map(p => (
                              <option key={p.id} value={p.id}>{p.project_number} — {p.project_name}</option>
                            ))}
                          </select>
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                          <input
                            type="number" step="0.5" min="0" max="24"
                            value={a.working_hours ?? 8}
                            onChange={e => updateAssignment(att.employee_id, 'working_hours', e.target.value)}
                            style={{ width: 55, border: '1px solid #d1d5db', borderRadius: 5, padding: '4px 6px', fontSize: 12, textAlign: 'center', outline: 'none' }}
                          />
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                          <input
                            type="number" step="0.5" min="0" max="12"
                            value={a.overtime_hours ?? 0}
                            onChange={e => updateAssignment(att.employee_id, 'overtime_hours', e.target.value)}
                            style={{ width: 50, border: '1px solid #d1d5db', borderRadius: 5, padding: '4px 6px', fontSize: 12, textAlign: 'center', outline: 'none' }}
                          />
                        </td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, color: a.project_id ? G : '#94a3b8', fontSize: 13 }}>
                          {a.project_id ? `${fmt(cost)}` : '—'}
                        </td>
                        <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                          <StatusBadge a={a} />
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                          {a.allocation_id && (
                            <button
                              onClick={() => handleDeleteRow(a.allocation_id, att.employee_id)}
                              title="Remove allocation"
                              style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 5, padding: '4px 7px', cursor: 'pointer', color: '#dc2626', display: 'inline-flex', alignItems: 'center' }}>
                              <Trash2 size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {summary.assignedCount > 0 && (
                  <tfoot>
                    <tr style={{ background: '#f0fdf4', borderTop: '2px solid #bbf7d0' }}>
                      <td colSpan={5} style={{ padding: '10px 14px', fontWeight: 700, fontSize: 13, color: '#1e293b' }}>
                        Total Estimated Project Manpower Cost — {date}
                      </td>
                      <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 800, fontSize: 14, color: G }}>
                        {fmt(summary.totalCost)}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Project breakdown cards */}
            {summary.byProject.length > 0 && (
              <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {summary.byProject.map(p => (
                  <div key={p.number} style={{ background: 'white', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 16px', minWidth: 190 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: G, marginBottom: 2 }}>{p.number}</div>
                    <div style={{ fontSize: 12, color: '#374151', marginBottom: 6, fontWeight: 600 }}>{p.name}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: '#64748b' }}>{p.count} employee{p.count !== 1 ? 's' : ''}</span>
                      <span style={{ fontWeight: 700, color: G }}>AED {fmt(p.cost)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Save button at bottom too */}
            <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={handleSaveAll} disabled={saving}
                style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '10px 24px', fontSize: 14, cursor: saving ? 'default' : 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
                <Save size={15} />
                {saving ? 'Saving…' : 'Save All Assignments'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
