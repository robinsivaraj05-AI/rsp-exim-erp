import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { Receipt, Plus, Trash2, Edit2, CheckCircle, XCircle, Filter } from 'lucide-react';
import { getAllExpensesAPI, addExpenseAPI, updateExpenseAPI, deleteExpenseAPI, verifyExpenseAPI } from '../../api/project';
import { getProjectsAPI } from '../../api/project';

const G = '#15803d'; const O = '#ea580c'; const A = '#d97706';
const fmt = (n) => Number(n||0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const EXP_CATEGORIES = ['transportation','fuel','food','accommodation','materials','tools','equipment_rental','subcontractor','other'];
const PAYMENT_METHODS = ['cash','bank_transfer','card','cheque','other'];

const Input = ({ label, ...p }) => (
  <div style={{ marginBottom: 12 }}>
    {label && <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>{label}</div>}
    <input style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, boxSizing: 'border-box' }} {...p} />
  </div>
);

const catColor = (c) => ({ transportation:'#2563eb', fuel:'#dc2626', food:G, accommodation:'#7c3aed', materials:'#d97706', tools:'#64748b', equipment_rental:'#0891b2', subcontractor:O, other:'#6b7280' }[c]||'#6b7280');
const catBg = (c) => ({ transportation:'#eff6ff', fuel:'#fef2f2', food:'#f0fdf4', accommodation:'#f5f3ff', materials:'#fffbeb', tools:'#f9fafb', equipment_rental:'#ecfeff', subcontractor:'#fff7ed', other:'#f9fafb' }[c]||'#f9fafb');

const VerBadge = ({ s }) => {
  const cfg = { pending: ['#d97706','#fffbeb'], verified: [G,'#f0fdf4'], rejected: ['#dc2626','#fef2f2'] };
  const [c,bg] = cfg[s]||['#6b7280','#f9fafb'];
  return <span style={{ background: bg, color: c, padding: '2px 8px', borderRadius: 20, fontSize: 10, fontWeight: 700, textTransform: 'uppercase' }}>{s}</span>;
};

const PayBadge = ({ s }) => (
  <span style={{ background: s==='paid'?'#f0fdf4':'#fef2f2', color: s==='paid'?G:'#dc2626', padding: '2px 8px', borderRadius: 20, fontSize: 10, fontWeight: 700 }}>{s}</span>
);

export default function DailyExpensePage({ embedded = false, externalProject = null }) {
  const [expenses, setExpenses] = useState([]);
  const [projects, setProjects] = useState([]);
  const [filters, setFilters] = useState({ project_id: '', date_from: '', date_to: '', category: '', payment_status: '' });
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ expense_date: new Date().toISOString().slice(0,10), quantity: 1, unit_rate: 0, payment_method: 'cash', payment_status: 'unpaid' });
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getAllExpensesAPI({ ...filters, limit: 200 });
      setExpenses(r.data.data||[]);
    } catch { } finally { setLoading(false); }
  }, [filters]);

  useEffect(() => { loadExpenses(); }, [loadExpenses]);
  useEffect(() => { getProjectsAPI({ limit: 100 }).then(r=>setProjects(r.data.data||[])).catch(()=>{}); }, []);

  useEffect(() => {
    if (externalProject?.id) setFilters(f => ({ ...f, project_id: externalProject.id.toString() }));
  }, [externalProject?.id]);

  const handleSave = async () => {
    if (!form.project_id || !form.expense_category || !form.expense_date) return toast.error('Project, category and date are required');
    try {
      if (editingId) {
        await updateExpenseAPI(form.project_id, editingId, form);
        toast.success('Expense updated');
      } else {
        await addExpenseAPI(form.project_id, form);
        toast.success('Expense added');
      }
      setShowModal(false); setForm({ expense_date: new Date().toISOString().slice(0,10), quantity: 1, unit_rate: 0, payment_method: 'cash', payment_status: 'unpaid' }); setEditingId(null);
      await loadExpenses();
    } catch (e) { toast.error(e?.response?.data?.message||'Failed'); }
  };

  const handleDelete = async (exp) => {
    if (!window.confirm('Delete this expense?')) return;
    try { await deleteExpenseAPI(exp.project_id, exp.id); toast.success('Deleted'); await loadExpenses(); }
    catch (e) { toast.error(e?.response?.data?.message||'Failed'); }
  };

  const handleVerify = async (exp, status) => {
    try { await verifyExpenseAPI(exp.project_id, exp.id, { verification_status: status }); toast.success(`Expense ${status}`); await loadExpenses(); }
    catch (e) { toast.error(e?.response?.data?.message||'Failed'); }
  };

  const totalAmount = expenses.reduce((s,e)=>s+parseFloat(e.total_amount||0),0);
  const paidAmount = expenses.filter(e=>e.payment_status==='paid').reduce((s,e)=>s+parseFloat(e.total_amount||0),0);
  const unpaidAmount = totalAmount - paidAmount;
  const totalCost = form.quantity && form.unit_rate ? parseFloat(form.quantity)*parseFloat(form.unit_rate) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: embedded ? '100%' : '100vh', overflow: 'hidden', background: '#f1f5f9', fontFamily: 'Inter, sans-serif' }}>
      {/* Header */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b' }}>Daily Expense Monitoring</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Track all project expenses — transportation, materials, food, tools and more.</div>
        </div>
        <button onClick={() => { setShowModal(true); setForm({ expense_date: new Date().toISOString().slice(0,10), quantity: 1, unit_rate: 0, payment_method: 'cash', payment_status: 'unpaid' }); setEditingId(null); }} style={{ background: G, color: 'white', border: 'none', borderRadius: 7, padding: '8px 16px', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
          <Plus size={14} /> Add Expense
        </button>
      </div>

      {/* KPI Bar */}
      <div style={{ background: 'white', borderBottom: '1px solid #e2e8f0', padding: '10px 20px', display: 'flex', gap: 24 }}>
        {[['Total Expenses', totalAmount, '#1e293b'], ['Paid', paidAmount, G], ['Outstanding', unpaidAmount, '#dc2626']].map(([l,v,c])=>(
          <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>{l}:</span>
            <span style={{ fontSize: 15, fontWeight: 800, color: c }}>AED {fmt(v)}</span>
          </div>
        ))}
        <span style={{ fontSize: 11, color: '#94a3b8', marginLeft: 'auto' }}>{expenses.length} records</span>
      </div>

      {/* Filters */}
      <div style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', padding: '10px 20px', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Filter size={14} color="#64748b" />
        <select value={filters.project_id} onChange={e=>setFilters(f=>({...f,project_id:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 10px', fontSize: 12, background: 'white' }}>
          <option value=''>All Projects</option>
          {projects.map(p=><option key={p.id} value={p.id}>{p.project_number} — {p.project_name}</option>)}
        </select>
        <select value={filters.category} onChange={e=>setFilters(f=>({...f,category:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 10px', fontSize: 12, background: 'white' }}>
          <option value=''>All Categories</option>
          {EXP_CATEGORIES.map(c=><option key={c} value={c}>{c.replace('_',' ')}</option>)}
        </select>
        <select value={filters.payment_status} onChange={e=>setFilters(f=>({...f,payment_status:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 10px', fontSize: 12, background: 'white' }}>
          <option value=''>All Payment Status</option>
          <option value='paid'>Paid</option>
          <option value='unpaid'>Unpaid</option>
        </select>
        <input type="date" value={filters.date_from} onChange={e=>setFilters(f=>({...f,date_from:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 10px', fontSize: 12 }} placeholder="From" />
        <input type="date" value={filters.date_to} onChange={e=>setFilters(f=>({...f,date_to:e.target.value}))} style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 10px', fontSize: 12 }} placeholder="To" />
        <button onClick={() => setFilters({ project_id:'', date_from:'', date_to:'', category:'', payment_status:'' })} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, padding: '5px 12px', fontSize: 12, cursor: 'pointer' }}>Clear</button>
      </div>

      {/* Table */}
      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        {loading ? <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>Loading...</div>
        : expenses.length === 0 ? (
          <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 40, textAlign: 'center' }}>
            <Receipt size={40} color="#cbd5e1" style={{ marginBottom: 12 }} />
            <div style={{ color: '#94a3b8', fontSize: 14 }}>No expenses found. Adjust filters or add a new expense.</div>
          </div>
        ) : (
          <div style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '8%' }} /><col style={{ width: '14%' }} /><col style={{ width: '10%' }} />
                <col style={{ width: '16%' }} /><col style={{ width: '13%' }} /><col style={{ width: '5%' }} />
                <col style={{ width: '10%' }} /><col style={{ width: '10%' }} /><col style={{ width: '8%' }} />
                <col style={{ width: '7%' }} /><col style={{ width: '7%' }} />
              </colgroup>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '10px 12px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Date</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Project</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Category</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Description</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Supplier/Invoice</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#64748b' }}>Qty</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Rate</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right',  fontSize: 11, fontWeight: 700, color: '#64748b' }}>Amount</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Payment</th>
                  <th style={{ padding: '10px 12px', textAlign: 'left',   fontSize: 11, fontWeight: 700, color: '#64748b' }}>Verify</th>
                  <th style={{ padding: '10px 12px' }}></th>
                </tr>
              </thead>
              <tbody>
                {expenses.map(exp => (
                  <tr key={exp.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', whiteSpace: 'nowrap', fontSize: 12 }}>{exp.expense_date}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: G }}>{exp.project_number}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{exp.project_name}</div>
                    </td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ background: catBg(exp.expense_category), color: catColor(exp.expense_category), padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600, textTransform: 'capitalize' }}>{exp.expense_category?.replace('_',' ')}</span>
                    </td>
                    <td style={{ padding: '9px 12px', maxWidth: 180 }}><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{exp.description||'—'}</div></td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontSize: 12 }}>{exp.supplier_name||'—'}</div>
                      {exp.invoice_number && <div style={{ fontSize: 10, color: '#94a3b8' }}>Inv: {exp.invoice_number}</div>}
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'center' }}>{exp.quantity}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>{fmt(exp.unit_rate)}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 700 }}>AED {fmt(exp.total_amount)}</td>
                    <td style={{ padding: '9px 12px' }}><PayBadge s={exp.payment_status} /></td>
                    <td style={{ padding: '9px 12px' }}><VerBadge s={exp.verification_status} /></td>
                    <td style={{ padding: '9px 10px' }}>
                      <div style={{ display: 'flex', gap: 3 }}>
                        {exp.verification_status === 'pending' && <button onClick={()=>handleVerify(exp,'verified')} title="Verify" style={{ background: '#f0fdf4', border: 'none', borderRadius: 4, padding: '4px 6px', cursor: 'pointer', color: G }}><CheckCircle size={12} /></button>}
                        {exp.verification_status !== 'verified' && <button onClick={() => { setEditingId(exp.id); setForm({ ...exp }); setShowModal(true); }} style={{ background: '#f1f5f9', border: 'none', borderRadius: 4, padding: '4px 6px', cursor: 'pointer' }}><Edit2 size={12} /></button>}
                        {exp.verification_status !== 'verified' && <button onClick={()=>handleDelete(exp)} style={{ background: '#fef2f2', border: 'none', borderRadius: 4, padding: '4px 6px', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={12} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#f0fdf4', borderTop: '2px solid #bbf7d0' }}>
                  <td colSpan={7} style={{ padding: '10px 12px', fontWeight: 700 }}>Total</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, fontSize: 14, color: G }}>AED {fmt(totalAmount)}</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, overflowY: 'auto' }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 24, width: '100%', maxWidth: 520, margin: '20px auto' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 700 }}>{editingId ? 'Edit' : 'Add'} Expense</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Input label="Expense Date *" type="date" value={form.expense_date||''} onChange={e=>setForm(f=>({...f,expense_date:e.target.value}))} />
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Project *</div>
                <select value={form.project_id||''} onChange={e=>setForm(f=>({...f,project_id:e.target.value}))} style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, background: 'white' }}>
                  <option value=''>-- Select --</option>
                  {projects.map(p=><option key={p.id} value={p.id}>{p.project_number} — {p.project_name}</option>)}
                </select>
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Expense Category *</div>
              <select value={form.expense_category||''} onChange={e=>setForm(f=>({...f,expense_category:e.target.value}))} style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, background: 'white' }}>
                <option value=''>-- Select Category --</option>
                {EXP_CATEGORIES.map(c=><option key={c} value={c}>{c.replace('_',' ')}</option>)}
              </select>
            </div>
            <Input label="Description" placeholder="Describe the expense" value={form.description||''} onChange={e=>setForm(f=>({...f,description:e.target.value}))} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <Input label="Quantity" type="number" step="0.01" min="0" value={form.quantity||1} onChange={e=>setForm(f=>({...f,quantity:e.target.value}))} />
              <Input label="Unit Rate (AED)" type="number" step="0.01" min="0" value={form.unit_rate||0} onChange={e=>setForm(f=>({...f,unit_rate:e.target.value}))} />
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Total</div>
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, padding: '7px 10px', fontSize: 13, fontWeight: 700, color: G }}>AED {fmt(totalCost)}</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Input label="Supplier Name" value={form.supplier_name||''} onChange={e=>setForm(f=>({...f,supplier_name:e.target.value}))} />
              <Input label="Invoice Number" value={form.invoice_number||''} onChange={e=>setForm(f=>({...f,invoice_number:e.target.value}))} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Payment Method</div>
                <select value={form.payment_method||'cash'} onChange={e=>setForm(f=>({...f,payment_method:e.target.value}))} style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, background: 'white' }}>
                  {PAYMENT_METHODS.map(m=><option key={m} value={m}>{m.replace('_',' ')}</option>)}
                </select>
              </div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Payment Status</div>
                <select value={form.payment_status||'unpaid'} onChange={e=>setForm(f=>({...f,payment_status:e.target.value}))} style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 6, padding: '7px 10px', fontSize: 13, background: 'white' }}>
                  <option value='unpaid'>Unpaid</option>
                  <option value='paid'>Paid</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button onClick={handleSave} style={{ flex: 1, background: G, color: 'white', border: 'none', borderRadius: 7, padding: '10px', fontSize: 14, cursor: 'pointer', fontWeight: 600 }}>Save Expense</button>
              <button onClick={() => { setShowModal(false); setEditingId(null); }} style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: 7, padding: '10px', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
