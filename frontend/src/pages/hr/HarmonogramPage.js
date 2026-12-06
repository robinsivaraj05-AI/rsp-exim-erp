import React, { useState, useEffect, useCallback, useMemo } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import {
  getHarmonogramAPI, createPositionAPI, updatePositionAPI, deletePositionAPI,
  assignEmployeeAPI, unassignEmployeeAPI, freezePositionAPI, activatePositionAPI,
} from '../../api/hr';
import toast from 'react-hot-toast';
import { Plus, Edit2, Trash2, UserPlus, UserMinus, Snowflake, Unlock, X, Search, Users, Briefcase, AlertCircle, CheckCircle, DollarSign } from 'lucide-react';

// ── Grade config ──────────────────────────────────────────────────────────────
const GRADES = {
  executive: { label: 'Executive',  bg: '#ede9fe', color: '#4c1d95' },
  senior:    { label: 'Senior',     bg: '#dbeafe', color: '#1e40af' },
  mid:       { label: 'Mid-Level',  bg: '#ccfbf1', color: '#0f766e' },
  junior:    { label: 'Junior',     bg: '#dcfce7', color: '#15803d' },
  operator:  { label: 'Operator',   bg: '#fef3c7', color: '#92400e' },
  trainee:   { label: 'Trainee',    bg: '#f1f5f9', color: '#475569' },
};

const aed = n => `AED ${(parseFloat(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const aed2 = n => `AED ${(parseFloat(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}`;

// ── Position Card ─────────────────────────────────────────────────────────────
const PositionCard = ({ pos, onAssign, onUnassign, onEdit, onDelete, onFreeze, onActivate }) => {
  const grade = GRADES[pos.position_grade] || GRADES.mid;
  const isFilled = pos.status === 'filled';
  const isFrozen = pos.status === 'frozen';

  return (
    <div className={`rounded-xl border-2 p-4 flex flex-col gap-3 relative transition-all hover:shadow-md ${
      isFilled ? 'bg-white border-green-300'
      : isFrozen ? 'bg-gray-50 border-gray-200 opacity-70'
      : 'bg-orange-50 border-orange-200 border-dashed'
    }`}>
      {/* Grade + Dept row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide"
              style={{ background: grade.bg, color: grade.color }}>
          {grade.label}
        </span>
        {pos.department_name && (
          <span className="text-[10px] text-gray-400 font-medium truncate max-w-[100px]">{pos.department_name}</span>
        )}
      </div>

      {/* Position title */}
      <div>
        <div className="font-bold text-gray-800 text-sm leading-snug">{pos.position_title}</div>
        {pos.notes && <div className="text-[10px] text-gray-400 mt-0.5 italic truncate">{pos.notes}</div>}
      </div>

      {/* Status section */}
      {isFilled ? (
        <div className="bg-green-50 border border-green-100 rounded-lg p-2.5">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded-full bg-green-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
              {pos.full_name?.charAt(0) || '?'}
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-gray-800 text-xs truncate">{pos.full_name}</div>
              <div className="text-[10px] text-gray-400">{pos.employee_code}</div>
            </div>
          </div>
          <div className="flex items-center justify-between mt-1">
            <span className="text-xs font-mono font-semibold text-green-700">{aed(pos.actual_ctc)}<span className="font-normal text-gray-400">/mo</span></span>
            {parseFloat(pos.actual_ctc) > parseFloat(pos.budgeted_ctc) && parseFloat(pos.budgeted_ctc) > 0 && (
              <span className="text-[9px] text-red-500 font-medium">Over budget</span>
            )}
            {parseFloat(pos.actual_ctc) <= parseFloat(pos.budgeted_ctc) && parseFloat(pos.budgeted_ctc) > 0 && (
              <span className="text-[9px] text-green-500 font-medium">In budget</span>
            )}
          </div>
        </div>
      ) : (
        <div className={`rounded-lg p-2.5 flex items-center gap-2 ${isFrozen ? 'bg-gray-100' : 'bg-white border border-dashed border-orange-200'}`}>
          <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${isFrozen ? 'bg-gray-200' : 'bg-orange-100'}`}>
            {isFrozen
              ? <Snowflake size={12} className="text-gray-400"/>
              : <AlertCircle size={12} className="text-orange-400"/>
            }
          </div>
          <div>
            <div className={`text-xs font-bold ${isFrozen ? 'text-gray-400' : 'text-orange-500'}`}>
              {isFrozen ? 'FROZEN' : 'VACANT'}
            </div>
            {parseFloat(pos.budgeted_ctc) > 0 && (
              <div className="text-[10px] text-gray-400">Budget: {aed(pos.budgeted_ctc)}/mo</div>
            )}
          </div>
        </div>
      )}

      {/* Budget line (for filled positions) */}
      {isFilled && parseFloat(pos.budgeted_ctc) > 0 && (
        <div className="text-[10px] text-gray-400 -mt-1">
          Budget: {aed(pos.budgeted_ctc)}/mo
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-gray-100">
        {isFilled && (
          <>
            <button onClick={() => onAssign(pos)}
                    className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium transition-colors">
              <UserPlus size={10}/> Reassign
            </button>
            <button onClick={() => onUnassign(pos)}
                    className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 font-medium transition-colors">
              <UserMinus size={10}/> Unassign
            </button>
          </>
        )}
        {!isFilled && !isFrozen && (
          <button onClick={() => onAssign(pos)}
                  className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700 font-medium transition-colors">
            <UserPlus size={10}/> Assign Employee
          </button>
        )}
        {isFrozen && (
          <button onClick={() => onActivate(pos.id)}
                  className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 font-medium transition-colors">
            <Unlock size={10}/> Activate
          </button>
        )}
        <button onClick={() => onEdit(pos)}
                className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 font-medium transition-colors ml-auto">
          <Edit2 size={10}/>
        </button>
        {!isFilled && (
          <>
            {!isFrozen && (
              <button onClick={() => onFreeze(pos.id)}
                      className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-gray-100 text-gray-400 hover:bg-gray-200 font-medium transition-colors">
                <Snowflake size={10}/>
              </button>
            )}
            <button onClick={() => onDelete(pos)}
                    className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-red-50 text-red-400 hover:bg-red-100 font-medium transition-colors">
              <Trash2 size={10}/>
            </button>
          </>
        )}
      </div>
    </div>
  );
};

// ── Position Modal (Add / Edit) ───────────────────────────────────────────────
const PositionModal = ({ position, departments, onSave, onClose }) => {
  const [form, setForm] = useState({
    position_title: position?.position_title || '',
    department_id:  position?.department_id  || '',
    position_grade: position?.position_grade || 'mid',
    budgeted_ctc:   position?.budgeted_ctc   || '',
    sort_order:     position?.sort_order     || 0,
    notes:          position?.notes          || '',
  });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.position_title.trim()) { toast.error('Position title is required'); return; }
    setSaving(true);
    try { await onSave(form); } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="font-bold text-gray-800">{position ? 'Edit Position' : 'Add New Position'}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18}/></button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Position Title *</label>
            <input value={form.position_title} onChange={e => set('position_title', e.target.value)}
                   placeholder="e.g. Plant Manager, Furnace Operator, HR Executive"
                   className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Department</label>
              <select value={form.department_id} onChange={e => set('department_id', e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400 bg-white">
                <option value="">— None —</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.dept_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Grade / Level</label>
              <select value={form.position_grade} onChange={e => set('position_grade', e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400 bg-white">
                {Object.entries(GRADES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Budget CTC / Month (AED)</label>
              <input type="number" value={form.budgeted_ctc} onChange={e => set('budgeted_ctc', e.target.value)}
                     placeholder="0.00" min="0"
                     className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Sort Order</label>
              <input type="number" value={form.sort_order} onChange={e => set('sort_order', e.target.value)}
                     placeholder="0" min="0"
                     className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Notes (optional)</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
                      placeholder="Any specific requirements or comments for this position"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-400 resize-none" />
          </div>
        </div>
        <div className="flex gap-3 px-6 pb-6">
          <button onClick={handleSave} disabled={saving}
                  className="flex-1 bg-green-600 text-white py-2.5 rounded-xl font-semibold text-sm hover:bg-green-700 disabled:opacity-60 transition-colors">
            {saving ? 'Saving…' : position ? 'Update Position' : 'Create Position'}
          </button>
          <button onClick={onClose} className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl font-semibold text-sm hover:bg-gray-50 transition-colors">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Assign Employee Modal ─────────────────────────────────────────────────────
const AssignModal = ({ position, unassigned, onAssign, onClose }) => {
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = unassigned.filter(e =>
    e.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    e.employee_code?.toLowerCase().includes(search.toLowerCase()) ||
    e.department_name?.toLowerCase().includes(search.toLowerCase())
  );

  const handleAssign = async (emp) => {
    setSaving(emp.id);
    try { await onAssign(emp.id); } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col" style={{ maxHeight: '80vh' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-bold text-gray-800">Assign Employee</h2>
            <p className="text-xs text-gray-400 mt-0.5">Position: <span className="text-gray-600 font-medium">{position.position_title}</span></p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18}/></button>
        </div>
        <div className="px-6 py-3 border-b border-gray-100">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, ID or department…"
                   className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-green-400" />
          </div>
        </div>
        <div className="overflow-y-auto flex-1 px-4 py-2">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-gray-400 text-sm">
              {unassigned.length === 0
                ? 'All active employees are already assigned to positions'
                : 'No employees match your search'}
            </div>
          ) : filtered.map(emp => (
            <div key={emp.id}
                 className="flex items-center gap-3 p-3 rounded-xl hover:bg-green-50 cursor-pointer transition-colors border border-transparent hover:border-green-100 mb-1"
                 onClick={() => handleAssign(emp)}>
              <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm flex-shrink-0">
                {emp.full_name?.charAt(0) || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-gray-800 text-sm">{emp.full_name}</div>
                <div className="text-xs text-gray-400">{emp.employee_code} · {emp.department_name || 'No dept'}</div>
                {emp.emp_role && <div className="text-xs text-gray-400 italic truncate">{emp.emp_role}</div>}
              </div>
              <div className="text-right flex-shrink-0">
                <div className="text-xs font-mono font-semibold text-gray-700">{aed(emp.actual_ctc)}</div>
                <div className="text-[10px] text-gray-400">per month</div>
              </div>
              {saving === emp.id && (
                <div className="w-5 h-5 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
              )}
            </div>
          ))}
        </div>
        <div className="px-6 py-3 border-t border-gray-100 text-xs text-gray-400 text-center">
          {unassigned.length} unassigned employee{unassigned.length !== 1 ? 's' : ''} available
        </div>
      </div>
    </div>
  );
};

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function HarmonogramPage() {
  const [data,       setData]       = useState({ positions: [], unassigned: [], departments: [] });
  const [loading,    setLoading]    = useState(true);
  const [deptFilter, setDeptFilter] = useState('all');
  const [addModal,   setAddModal]   = useState(false);
  const [editPos,    setEditPos]    = useState(null);
  const [assignPos,  setAssignPos]  = useState(null);
  const [deleteConf, setDeleteConf] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getHarmonogramAPI();
      setData(res.data?.data || { positions: [], unassigned: [], departments: [] });
    } catch { toast.error('Failed to load harmonogram'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Stats ────────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const { positions } = data;
    const total    = positions.length;
    const filled   = positions.filter(p => p.status === 'filled').length;
    const vacant   = positions.filter(p => p.status === 'vacant').length;
    const frozen   = positions.filter(p => p.status === 'frozen').length;
    const actualCTC = positions.filter(p => p.status === 'filled').reduce((s, p) => s + parseFloat(p.actual_ctc || 0), 0);
    const budgetCTC = positions.reduce((s, p) => s + parseFloat(p.budgeted_ctc || 0), 0);
    return { total, filled, vacant, frozen, actualCTC, budgetCTC };
  }, [data]);

  // ── Filtered positions ───────────────────────────────────────────────────
  const filtered = useMemo(() => {
    if (deptFilter === 'all') return data.positions;
    return data.positions.filter(p => String(p.department_id) === String(deptFilter));
  }, [data.positions, deptFilter]);

  // ── Department list for tabs ─────────────────────────────────────────────
  const depts = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const p of data.positions) {
      if (p.department_id && !seen.has(p.department_id)) {
        seen.add(p.department_id);
        list.push({ id: p.department_id, name: p.department_name || `Dept ${p.department_id}` });
      }
    }
    return list;
  }, [data.positions]);

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleCreate = async (form) => {
    try {
      await createPositionAPI(form);
      toast.success('Position created');
      setAddModal(false);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to create'); }
  };

  const handleUpdate = async (form) => {
    try {
      await updatePositionAPI(editPos.id, form);
      toast.success('Position updated');
      setEditPos(null);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to update'); }
  };

  const handleDelete = async (pos) => {
    try {
      await deletePositionAPI(pos.id);
      toast.success('Position deleted');
      setDeleteConf(null);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Cannot delete — unassign employee first'); setDeleteConf(null); }
  };

  const handleAssign = async (empId) => {
    try {
      await assignEmployeeAPI(assignPos.id, { employee_id: empId });
      toast.success('Employee assigned');
      setAssignPos(null);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to assign'); }
  };

  const handleUnassign = async (pos) => {
    if (!window.confirm(`Remove ${pos.full_name} from "${pos.position_title}"? The position will become vacant.`)) return;
    try {
      await unassignEmployeeAPI(pos.id);
      toast.success('Employee unassigned — position is now vacant');
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  const handleFreeze = async (id) => {
    try { await freezePositionAPI(id); toast.success('Position frozen'); load(); }
    catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  const handleActivate = async (id) => {
    try { await activatePositionAPI(id); toast.success('Position activated'); load(); }
    catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <AppLayout>
      <div className="p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Harmonogram</h1>
            <p className="text-xs text-gray-400 mt-0.5">Staff position planning — filled, vacant &amp; frozen positions with CTC analysis</p>
          </div>
          <button onClick={() => setAddModal(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700 transition-colors shadow-sm">
            <Plus size={15}/> Add Position
          </button>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label:'Total Positions', value: stats.total,          icon:<Briefcase size={16}/>,   bg:'bg-gray-50',   tc:'text-gray-700',    bc:'border-gray-200'  },
            { label:'Filled',          value: stats.filled,         icon:<CheckCircle size={16}/>, bg:'bg-green-50',  tc:'text-green-700',   bc:'border-green-200' },
            { label:'Vacant',          value: stats.vacant,         icon:<AlertCircle size={16}/>, bg:'bg-orange-50', tc:'text-orange-600',  bc:'border-orange-200'},
            { label:'Frozen',          value: stats.frozen,         icon:<Snowflake size={16}/>,   bg:'bg-blue-50',   tc:'text-blue-500',    bc:'border-blue-200'  },
            { label:'Actual CTC/Mo',   value: aed(stats.actualCTC), icon:<DollarSign size={16}/>,  bg:'bg-emerald-50',tc:'text-emerald-700', bc:'border-emerald-200'},
            { label:'Budget CTC/Mo',   value: aed(stats.budgetCTC), icon:<DollarSign size={16}/>,  bg:'bg-purple-50', tc:'text-purple-700',  bc:'border-purple-200'},
          ].map(c => (
            <div key={c.label} className={`${c.bg} border ${c.bc} rounded-xl p-3`}>
              <div className={`${c.tc} mb-1`}>{c.icon}</div>
              <div className={`text-lg font-bold ${c.tc}`}>{c.value}</div>
              <div className="text-[10px] text-gray-500 font-medium">{c.label}</div>
            </div>
          ))}
        </div>

        {/* CTC gap notice */}
        {stats.budgetCTC > 0 && (
          <div className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium ${
            stats.actualCTC <= stats.budgetCTC
              ? 'bg-green-50 text-green-700 border border-green-100'
              : 'bg-red-50 text-red-600 border border-red-100'
          }`}>
            <DollarSign size={15}/>
            {stats.actualCTC <= stats.budgetCTC
              ? `CTC within budget — saving ${aed2(stats.budgetCTC - stats.actualCTC)}/month vs budget`
              : `CTC over budget by ${aed2(stats.actualCTC - stats.budgetCTC)}/month`
            }
            {stats.vacant > 0 && (
              <span className="ml-2 text-gray-400 font-normal text-xs">{stats.vacant} open position{stats.vacant > 1 ? 's' : ''} to fill</span>
            )}
          </div>
        )}

        {/* Department tabs */}
        <div className="flex flex-wrap gap-2 items-center">
          <button onClick={() => setDeptFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${deptFilter === 'all' ? 'bg-green-600 text-white shadow' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
            All Departments <span className="ml-1 opacity-70">({data.positions.length})</span>
          </button>
          {depts.map(d => {
            const count = data.positions.filter(p => String(p.department_id) === String(d.id)).length;
            return (
              <button key={d.id} onClick={() => setDeptFilter(String(d.id))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${String(deptFilter) === String(d.id) ? 'bg-green-600 text-white shadow' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                {d.name} <span className="ml-1 opacity-70">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Loading */}
        {loading ? (
          <div className="flex items-center justify-center py-20 gap-3">
            <div className="w-6 h-6 border-2 border-green-600 border-t-transparent rounded-full animate-spin"/>
            <span className="text-gray-500 text-sm">Loading positions…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <Briefcase size={40} className="mx-auto mb-3 opacity-30"/>
            <div className="text-sm font-medium">No positions defined yet</div>
            <div className="text-xs mt-1">Click "Add Position" to define your first role</div>
            <button onClick={() => setAddModal(true)}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700">
              <Plus size={14}/> Add Position
            </button>
          </div>
        ) : (
          <>
            {/* Render by department group */}
            {deptFilter === 'all' ? (
              (() => {
                // Group by department
                const groups = {};
                for (const pos of filtered) {
                  const key   = pos.department_id || '__none';
                  const label = pos.department_name || 'No Department';
                  if (!groups[key]) groups[key] = { label, positions: [] };
                  groups[key].positions.push(pos);
                }
                return Object.entries(groups).map(([key, g]) => (
                  <div key={key}>
                    <div className="flex items-center gap-2 mb-3">
                      <div className="text-sm font-bold text-gray-700">{g.label}</div>
                      <div className="flex-1 border-t border-gray-100"/>
                      <div className="text-xs text-gray-400">
                        {g.positions.filter(p => p.status === 'filled').length}/{g.positions.length} filled
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-6">
                      {g.positions.map(pos => (
                        <PositionCard key={pos.id} pos={pos}
                          onAssign={setAssignPos}
                          onUnassign={handleUnassign}
                          onEdit={setEditPos}
                          onDelete={setDeleteConf}
                          onFreeze={handleFreeze}
                          onActivate={handleActivate}
                        />
                      ))}
                    </div>
                  </div>
                ));
              })()
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filtered.map(pos => (
                  <PositionCard key={pos.id} pos={pos}
                    onAssign={setAssignPos}
                    onUnassign={handleUnassign}
                    onEdit={setEditPos}
                    onDelete={setDeleteConf}
                    onFreeze={handleFreeze}
                    onActivate={handleActivate}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Add position modal */}
      {addModal && (
        <PositionModal departments={data.departments} onSave={handleCreate} onClose={() => setAddModal(false)} />
      )}

      {/* Edit position modal */}
      {editPos && (
        <PositionModal position={editPos} departments={data.departments} onSave={handleUpdate} onClose={() => setEditPos(null)} />
      )}

      {/* Assign employee modal */}
      {assignPos && (
        <AssignModal
          position={assignPos}
          unassigned={data.unassigned}
          onAssign={handleAssign}
          onClose={() => setAssignPos(null)}
        />
      )}

      {/* Delete confirmation */}
      {deleteConf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                <Trash2 size={18} className="text-red-500"/>
              </div>
              <div>
                <div className="font-bold text-gray-800">Delete Position</div>
                <div className="text-xs text-gray-400">This cannot be undone</div>
              </div>
            </div>
            <p className="text-sm text-gray-600 mb-5">
              Delete <span className="font-semibold">"{deleteConf.position_title}"</span>? This will remove the position permanently.
            </p>
            <div className="flex gap-3">
              <button onClick={() => handleDelete(deleteConf)}
                      className="flex-1 bg-red-500 text-white py-2 rounded-xl text-sm font-semibold hover:bg-red-600">
                Delete
              </button>
              <button onClick={() => setDeleteConf(null)}
                      className="flex-1 border border-gray-200 text-gray-600 py-2 rounded-xl text-sm font-semibold hover:bg-gray-50">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
