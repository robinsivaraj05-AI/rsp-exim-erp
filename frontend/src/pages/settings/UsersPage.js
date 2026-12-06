import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getUsersAPI, createUserAPI, updateUserAPI, resetUserPasswordAPI, toggleUserStatusAPI, getRolesAPI } from '../../api/users';
import { getDepartmentsAPI } from '../../api/master';
import { Plus, Search, Edit2, KeyRound, Power, Eye, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY_FORM = { username: '', email: '', password: '', first_name: '', last_name: '', phone: '', role_id: '', department_id: '', is_active: 1 };

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [roles, setRoles] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null); // 'create' | 'edit' | 'reset'
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [resetPw, setResetPw] = useState('');

  const loadUsers = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getUsersAPI({ page, limit: 20, search });
      setUsers(data.data.users);
      setPagination(data.data.pagination);
    } catch {}
    setLoading(false);
  }, [search]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  useEffect(() => {
    getRolesAPI().then(r => setRoles(r.data.data || [])).catch(() => {});
    getDepartmentsAPI().then(r => setDepartments(r.data.data || [])).catch(() => {});
  }, []);

  const openCreate = () => { setForm(EMPTY_FORM); setSelected(null); setModal('create'); };
  const openEdit = (u) => {
    setSelected(u);
    setForm({ username: u.username, email: u.email, password: '', first_name: u.first_name, last_name: u.last_name, phone: u.phone || '', role_id: u.role_id || '', department_id: u.department_id || '', is_active: u.is_active });
    setModal('edit');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (modal === 'create') {
        await createUserAPI(form);
        toast.success('User created successfully');
      } else {
        const { password, username, ...rest } = form;
        await updateUserAPI(selected.id, rest);
        toast.success('User updated successfully');
      }
      setModal(null);
      loadUsers();
    } catch {}
    setSaving(false);
  };

  const handleResetPw = async (e) => {
    e.preventDefault();
    if (resetPw.length < 8) { toast.error('Password must be at least 8 characters'); return; }
    setSaving(true);
    try {
      await resetUserPasswordAPI(selected.id, { new_password: resetPw });
      toast.success('Password reset successfully');
      setModal(null);
      setResetPw('');
    } catch {}
    setSaving(false);
  };

  const handleToggle = async (u) => {
    try {
      await toggleUserStatusAPI(u.id);
      toast.success(u.is_active ? 'User deactivated' : 'User activated');
      loadUsers();
    } catch {}
  };

  const inp = (field) => ({
    className: 'form-input',
    value: form[field] || '',
    onChange: e => setForm(p => ({ ...p, [field]: e.target.value })),
  });

  return (
    <AppLayout title="User Management">
      <div className="page-header">
        <div>
          <h1 className="page-title">Users</h1>
          <p className="page-subtitle">Manage system users and their access credentials</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add User</button>
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '14px 16px' }}>
          <div className="search-bar" style={{ maxWidth: '340px' }}>
            <Search size={15} color="#9ca3af" />
            <input
              placeholder="Search users..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card">
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>User Code</th>
                <th>Name</th>
                <th>Username</th>
                <th>Email</th>
                <th>Role</th>
                <th>Department</th>
                <th>Status</th>
                <th>Last Login</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '40px', color: '#9ca3af' }}>
                  <Loader2 size={24} className="spinner" style={{ margin: '0 auto' }} />
                </td></tr>
              ) : users.length === 0 ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '40px', color: '#9ca3af' }}>No users found</td></tr>
              ) : users.map(u => (
                <tr key={u.id}>
                  <td><span style={{ fontFamily: 'monospace', fontSize: '12px', background: '#f1f5f9', padding: '2px 7px', borderRadius: '4px' }}>{u.user_code}</span></td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div className="avatar" style={{ width: '30px', height: '30px', fontSize: '11px' }}>
                        {u.first_name?.[0]}{u.last_name?.[0]}
                      </div>
                      <span style={{ fontWeight: 600 }}>{u.first_name} {u.last_name}</span>
                    </div>
                  </td>
                  <td style={{ color: '#6b7280' }}>{u.username}</td>
                  <td style={{ color: '#6b7280' }}>{u.email}</td>
                  <td><span className="badge badge-blue">{u.role_name}</span></td>
                  <td style={{ color: '#6b7280' }}>{u.dept_name || '—'}</td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ color: '#9ca3af', fontSize: '12px' }}>
                    {u.last_login ? new Date(u.last_login).toLocaleDateString() : 'Never'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button className="btn btn-secondary btn-sm btn-icon" title="Edit" onClick={() => openEdit(u)}><Edit2 size={13} /></button>
                      <button className="btn btn-secondary btn-sm btn-icon" title="Reset Password" onClick={() => { setSelected(u); setResetPw(''); setModal('reset'); }}><KeyRound size={13} /></button>
                      <button className={`btn btn-sm btn-icon ${u.is_active ? 'btn-warning' : 'btn-info'}`} title={u.is_active ? 'Deactivate' : 'Activate'} onClick={() => handleToggle(u)}><Power size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Pagination */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid #f1f5f9' }}>
          <span style={{ fontSize: '13px', color: '#6b7280' }}>Showing {users.length} of {pagination.total} users</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1).map(p => (
              <button key={p} onClick={() => loadUsers(p)} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`}>{p}</button>
            ))}
          </div>
        </div>
      </div>

      {/* Create/Edit Modal */}
      {(modal === 'create' || modal === 'edit') && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '560px' }}>
            <div className="card-header">
              <span className="card-title">{modal === 'create' ? 'Add New User' : 'Edit User'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label form-label-required">First Name</label>
                  <input {...inp('first_name')} required className="form-input" />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Last Name</label>
                  <input {...inp('last_name')} required className="form-input" />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Username</label>
                  <input {...inp('username')} required disabled={modal === 'edit'} className="form-input" />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Email</label>
                  <input {...inp('email')} type="email" required className="form-input" />
                </div>
                {modal === 'create' && (
                  <div className="form-group">
                    <label className="form-label form-label-required">Password</label>
                    <input {...inp('password')} type="password" required minLength={8} className="form-input" placeholder="Min 8 characters" />
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input {...inp('phone')} className="form-input" />
                </div>
                <div className="form-group">
                  <label className="form-label form-label-required">Role</label>
                  <select {...inp('role_id')} required className="form-input">
                    <option value="">Select role...</option>
                    {roles.map(r => <option key={r.id} value={r.id}>{r.role_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <select {...inp('department_id')} className="form-input">
                    <option value="">Select department...</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.dept_name}</option>)}
                  </select>
                </div>
                {modal === 'edit' && (
                  <div className="form-group">
                    <label className="form-label">Status</label>
                    <select value={form.is_active} onChange={e => setForm(p => ({ ...p, is_active: parseInt(e.target.value) }))} className="form-input">
                      <option value={1}>Active</option>
                      <option value={0}>Inactive</option>
                    </select>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : modal === 'create' ? 'Create User' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {modal === 'reset' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '420px' }}>
            <div className="card-header">
              <span className="card-title">Reset Password — {selected?.first_name} {selected?.last_name}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleResetPw} style={{ padding: '20px' }}>
              <div className="form-group">
                <label className="form-label form-label-required">New Password</label>
                <input
                  type="password"
                  value={resetPw}
                  onChange={e => setResetPw(e.target.value)}
                  className="form-input"
                  placeholder="Minimum 8 characters"
                  required minLength={8}
                />
                <p style={{ fontSize: '12px', color: '#6b7280', margin: '6px 0 0' }}>
                  The user will be required to change password on next login.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
