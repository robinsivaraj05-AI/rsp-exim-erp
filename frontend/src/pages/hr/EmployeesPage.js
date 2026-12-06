import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import AppLayout from '../../components/layout/AppLayout';
import { getEmployeesAPI, createEmployeeAPI, updateEmployeeAPI, getDepartmentsListAPI } from '../../api/hr';
import { Plus, Search, Edit2, X, Loader2, UserCheck, Eye } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY = { full_name: '', designation: '', department_id: '', employment_type: 'full_time', hire_date: new Date().toISOString().slice(0, 10), basic_salary: 0, housing_allowance: 0, transport_allowance: 0, other_allowance: 0, email: '', phone: '', nationality: '', emirates_id: '', passport_no: '', passport_expiry: '', visa_no: '', visa_expiry: '', notes: '' };

export default function EmployeesPage() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [departments, setDepartments] = useState([]);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getEmployeesAPI({ search, page, limit: 20 });
      setEmployees(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search]);

  useEffect(() => { load(1); }, [load]);

  useEffect(() => {
    getDepartmentsListAPI().then(r => setDepartments(r.data?.data || [])).catch(() => {});
  }, []);

  const openCreate = () => { setForm(EMPTY); setSelected(null); setModal('form'); };
  const openEdit = (e) => { setSelected(e); setForm({ ...EMPTY, ...e }); setModal('form'); };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.full_name || !form.hire_date) return toast.error('Full name and hire date are required');
    setSaving(true);
    try {
      if (selected?.id) { await updateEmployeeAPI(selected.id, form); toast.success('Employee updated'); }
      else { await createEmployeeAPI(form); toast.success('Employee created'); }
      setModal(null); load(pagination.page || 1);
    } catch {}
    setSaving(false);
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });
  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
  const totalSalary = (e) => parseFloat(e.basic_salary || 0) + parseFloat(e.housing_allowance || 0) + parseFloat(e.transport_allowance || 0) + parseFloat(e.other_allowance || 0);

  return (
    <AppLayout title="Employees">
      <div className="page-header">
        <div>
          <h1 className="page-title">Employees</h1>
          <p className="page-subtitle">HR records, employment details, visa tracking and salary structure</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add Employee</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Total Headcount', val: pagination.total || employees.length },
          { label: 'Active Employees', val: employees.filter(e => e.is_active).length },
          { label: 'Monthly Payroll', val: `AED ${fmtAED(employees.reduce((s, e) => s + totalSalary(e), 0))}` },
          { label: 'Visa Expiring (90d)', val: employees.filter(e => { const d = e.visa_expiry ? new Date(e.visa_expiry) : null; return d && (d - new Date()) < 90*24*60*60*1000; }).length, warn: true },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: typeof c.val === 'string' ? '13px' : '22px', fontWeight: 800, color: c.warn && c.val > 0 ? '#dc2626' : '#111827', marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px' }}>
          <div className="search-bar">
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search name, code, designation..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading employees...</div>
        ) : !employees.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><UserCheck size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No employees found.</div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Code</th><th>Name</th><th>Designation</th><th>Department</th><th>Hire Date</th><th>Basic</th><th>Total CTC</th><th>Visa Expiry</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {employees.map(e => {
                  const visaExpiry = e.visa_expiry ? new Date(e.visa_expiry) : null;
                  const expiringSoon = visaExpiry && (visaExpiry - new Date()) < 90 * 24 * 60 * 60 * 1000;
                  return (
                    <tr key={e.id}>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>{e.employee_code}</span></td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{e.full_name}</div>
                        {e.email && <div style={{ fontSize: '11px', color: '#9ca3af' }}>{e.email}</div>}
                      </td>
                      <td style={{ fontSize: '12px' }}>{e.designation || '—'}</td>
                      <td style={{ fontSize: '12px' }}>{e.department_name || '—'}</td>
                      <td style={{ fontSize: '12px' }}>{e.hire_date?.slice(0, 10)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(e.basic_salary)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>{fmtAED(totalSalary(e))}</td>
                      <td style={{ fontSize: '11px', color: expiringSoon ? '#dc2626' : '#6b7280', fontWeight: expiringSoon ? 700 : 400 }}>
                        {e.visa_expiry?.slice(0, 10) || '—'}
                        {expiringSoon && <span style={{ display: 'block', fontSize: '10px' }}>⚠ Expiring soon</span>}
                      </td>
                      <td><span className={`badge ${e.is_active ? 'badge-green' : 'badge-red'}`}>{e.is_active ? 'Active' : 'Inactive'}</span></td>
                      <td>
                        <div style={{ display:'flex', gap:4 }}>
                          <button className="btn btn-secondary btn-sm btn-icon" onClick={() => navigate(`/hr/employees/${e.id}`)} title="View Full Profile"><Eye size={12} /></button>
                          <button className="btn btn-secondary btn-sm btn-icon" onClick={() => openEdit(e)} title="Quick Edit"><Edit2 size={12} /></button>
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

      {modal === 'form' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '640px', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">{selected?.id ? 'Edit Employee' : 'New Employee'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              <div style={{ marginBottom: '10px', fontSize: '12px', fontWeight: 700, color: '#374151', textTransform: 'uppercase' }}>Personal Information</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Full Name</label>
                  <input {...inp('full_name')} required placeholder="Employee full name" />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input {...inp('email', 'email')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input {...inp('phone')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Nationality</label>
                  <input {...inp('nationality')} placeholder="IND / PHL / GBR" maxLength={3} />
                </div>
                <div className="form-group">
                  <label className="form-label">Emirates ID</label>
                  <input {...inp('emirates_id')} placeholder="784-XXXX-XXXXXXX-X" />
                </div>
                <div className="form-group">
                  <label className="form-label">Passport No</label>
                  <input {...inp('passport_no')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Passport Expiry</label>
                  <input {...inp('passport_expiry', 'date')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Visa No</label>
                  <input {...inp('visa_no')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Visa Expiry</label>
                  <input {...inp('visa_expiry', 'date')} />
                </div>
              </div>

              <div style={{ marginBottom: '10px', fontSize: '12px', fontWeight: 700, color: '#374151', textTransform: 'uppercase' }}>Employment Details</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label">Designation / Title</label>
                  <input {...inp('designation')} />
                </div>
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <select className="form-input" value={form.department_id || ''} onChange={e => setForm(p => ({ ...p, department_id: e.target.value }))}>
                    <option value="">— Select Department —</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.dept_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Employment Type</label>
                  <select className="form-input" value={form.employment_type} onChange={e => setForm(p => ({ ...p, employment_type: e.target.value }))}>
                    {['full_time','part_time','contract','intern'].map(t => <option key={t} value={t}>{t.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Hire Date</label>
                  <input {...inp('hire_date', 'date')} required />
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '24px' }}>
                  <input type="checkbox" id="emp_active" checked={!!form.is_active} onChange={e => setForm(p => ({ ...p, is_active: e.target.checked ? 1 : 0 }))} />
                  <label htmlFor="emp_active" style={{ fontSize: '13px', cursor: 'pointer' }}>Active Employee</label>
                </div>
              </div>

              <div style={{ marginBottom: '10px', fontSize: '12px', fontWeight: 700, color: '#374151', textTransform: 'uppercase' }}>Compensation (AED/month)</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '20px' }}>
                <div className="form-group">
                  <label className="form-label">Basic Salary</label>
                  <input {...inp('basic_salary', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Housing Allowance</label>
                  <input {...inp('housing_allowance', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Transport Allowance</label>
                  <input {...inp('transport_allowance', 'number')} min="0" step="0.01" />
                </div>
                <div className="form-group">
                  <label className="form-label">Other Allowance</label>
                  <input {...inp('other_allowance', 'number')} min="0" step="0.01" />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Notes</label>
                <textarea className="form-input" rows={2} value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : selected?.id ? 'Update Employee' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
