import React, { useState, useEffect } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getRolesAPI, createRoleAPI, updateRoleAPI, getRolePermissionsAPI, updateRolePermissionsAPI } from '../../api/users';
import { Plus, Edit2, Shield, X, Loader2, Check, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

const PERM_KEYS = ['can_view', 'can_create', 'can_edit', 'can_delete', 'can_approve', 'can_export'];
const PERM_LABELS = ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Export'];

export default function RolesPage() {
  const { isSuperAdmin } = useAuth();
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [form, setForm] = useState({ role_code: '', role_name: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [permLoading, setPermLoading] = useState(false);

  const loadRoles = async () => {
    setLoading(true);
    try { const { data } = await getRolesAPI(); setRoles(data.data || []); } catch {}
    setLoading(false);
  };

  useEffect(() => { loadRoles(); }, []);

  const openCreate = () => { setForm({ role_code: '', role_name: '', description: '' }); setModal('create'); };
  const openEdit = (r) => { setSelected(r); setForm({ role_code: r.role_code, role_name: r.role_name, description: r.description || '' }); setModal('edit'); };

  const openPermissions = async (r) => {
    setSelected(r);
    setModal('permissions');
    setPermLoading(true);
    try {
      const { data } = await getRolePermissionsAPI(r.id);
      setPermissions(data.data || []);
    } catch {}
    setPermLoading(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (modal === 'create') {
        await createRoleAPI(form);
        toast.success('Role created');
      } else {
        await updateRoleAPI(selected.id, form);
        toast.success('Role updated');
      }
      setModal(null);
      loadRoles();
    } catch {}
    setSaving(false);
  };

  const togglePerm = (moduleId, key) => {
    setPermissions(prev => prev.map(p => p.id === moduleId ? { ...p, [key]: p[key] ? 0 : 1 } : p));
  };

  const toggleAllForModule = (moduleId) => {
    setPermissions(prev => prev.map(p => {
      if (p.id !== moduleId) return p;
      const allOn = PERM_KEYS.every(k => p[k]);
      const updates = {};
      PERM_KEYS.forEach(k => updates[k] = allOn ? 0 : 1);
      return { ...p, ...updates };
    }));
  };

  const savePermissions = async () => {
    setSaving(true);
    try {
      await updateRolePermissionsAPI(selected.id, {
        permissions: permissions.map(p => ({
          module_id: p.id,
          ...Object.fromEntries(PERM_KEYS.map(k => [k, p[k] ? 1 : 0]))
        }))
      });
      toast.success('Permissions saved');
      setModal(null);
    } catch {}
    setSaving(false);
  };

  // Group permissions by parent
  const grouped = React.useMemo(() => {
    const parents = permissions.filter(p => !p.parent_module_id);
    const children = permissions.filter(p => p.parent_module_id);
    return parents.map(p => ({ ...p, children: children.filter(c => c.parent_module_id === p.id) }));
  }, [permissions]);

  if (!isSuperAdmin()) {
    return (
      <AppLayout title="Roles & Permissions">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 320, gap: 12 }}>
          <Lock size={40} color="#d1d5db" />
          <p style={{ fontSize: 15, fontWeight: 600, color: '#6b7280' }}>Super Admin access required</p>
          <p style={{ fontSize: 13, color: '#9ca3af' }}>Only the Super Administrator can manage roles and permissions.</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Roles & Permissions">
      <div className="page-header">
        <div>
          <h1 className="page-title">Roles & Permissions</h1>
          <p className="page-subtitle">Define roles and control module access</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add Role</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
        {loading ? (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '40px', color: '#9ca3af' }}>Loading roles...</div>
        ) : roles.map(r => (
          <div key={r.id} className="card">
            <div className="card-body">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Shield size={20} color="#15803d" />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: '#111827', fontSize: '14px' }}>{r.role_name}</div>
                    <div style={{ fontSize: '11.5px', color: '#6b7280', fontFamily: 'monospace' }}>{r.role_code}</div>
                  </div>
                </div>
                {r.is_system_role ? <span className="badge badge-blue">System</span> : <span className="badge badge-gray">Custom</span>}
              </div>
              {r.description && <p style={{ fontSize: '13px', color: '#6b7280', margin: '0 0 12px' }}>{r.description}</p>}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '12px', color: '#9ca3af' }}>{r.user_count} user{r.user_count !== 1 ? 's' : ''}</span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button className="btn btn-secondary btn-sm" onClick={() => openPermissions(r)}>
                    <Shield size={13} /> Permissions
                  </button>
                  {!r.is_system_role && (
                    <button className="btn btn-secondary btn-sm btn-icon" onClick={() => openEdit(r)}><Edit2 size={13} /></button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Create/Edit Role Modal */}
      {(modal === 'create' || modal === 'edit') && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '460px' }}>
            <div className="card-header">
              <span className="card-title">{modal === 'create' ? 'Create Role' : 'Edit Role'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              <div className="form-group">
                <label className="form-label form-label-required">Role Code</label>
                <input
                  className="form-input"
                  value={form.role_code}
                  onChange={e => setForm(p => ({ ...p, role_code: e.target.value.toUpperCase() }))}
                  required disabled={modal === 'edit'}
                  placeholder="e.g. SALES_EXEC"
                />
              </div>
              <div className="form-group">
                <label className="form-label form-label-required">Role Name</label>
                <input className="form-input" value={form.role_name} onChange={e => setForm(p => ({ ...p, role_name: e.target.value }))} required placeholder="e.g. Sales Executive" />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} rows={2} />
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : modal === 'create' ? 'Create Role' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permissions Modal */}
      {modal === 'permissions' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '800px' }}>
            <div className="card-header">
              <span className="card-title">Permissions — {selected?.role_name}</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn btn-primary" onClick={savePermissions} disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : <><Check size={14} /> Save Permissions</>}
                </button>
                <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
              </div>
            </div>
            <div style={{ padding: '0 0 16px' }}>
              {permLoading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#9ca3af' }}><Loader2 size={24} /></div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Module</th>
                      {PERM_LABELS.map(l => (
                        <th key={l} style={{ padding: '10px 8px', textAlign: 'center', fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb', width: '80px' }}>{l}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grouped.map(module => (
                      <React.Fragment key={module.id}>
                        <tr style={{ background: '#f8fafc' }}>
                          <td style={{ padding: '8px 16px', fontWeight: 700, color: '#111827', borderBottom: '1px solid #e5e7eb', cursor: 'pointer' }}
                            onClick={() => toggleAllForModule(module.id)}>
                            {module.module_name}
                          </td>
                          {PERM_KEYS.map(k => (
                            <td key={k} style={{ textAlign: 'center', borderBottom: '1px solid #e5e7eb' }}>
                              <input type="checkbox" checked={!!module[k]} onChange={() => togglePerm(module.id, k)} />
                            </td>
                          ))}
                        </tr>
                        {module.children.map(child => (
                          <tr key={child.id}>
                            <td style={{ padding: '7px 16px 7px 32px', color: '#374151', borderBottom: '1px solid #f1f5f9' }}>
                              ↳ {child.module_name}
                            </td>
                            {PERM_KEYS.map(k => (
                              <td key={k} style={{ textAlign: 'center', borderBottom: '1px solid #f1f5f9' }}>
                                <input type="checkbox" checked={!!child[k]} onChange={() => togglePerm(child.id, k)} />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
