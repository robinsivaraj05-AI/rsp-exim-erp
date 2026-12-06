import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { changePasswordAPI } from '../../api/auth';
import { useAuth } from '../../contexts/AuthContext';
import { Lock, Eye, EyeOff, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import AppLayout from '../../components/layout/AppLayout';

export default function ChangePasswordPage() {
  const { updateUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [show, setShow] = useState({ cur: false, new: false, con: false });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.newPassword !== form.confirmPassword) { toast.error('Passwords do not match'); return; }
    if (form.newPassword.length < 8) { toast.error('New password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      await changePasswordAPI({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast.success('Password changed successfully');
      updateUser({ mustChangePassword: false });
      navigate('/dashboard');
    } catch {}
    setLoading(false);
  };

  return (
    <AppLayout title="Change Password">
      <div style={{ maxWidth: '460px', margin: '0 auto' }}>
        <div className="card">
          <div className="card-header">
            <span className="card-title"><Lock size={16} style={{ display: 'inline', marginRight: '6px' }} />Change Password</span>
          </div>
          <form onSubmit={handleSubmit} className="card-body">
            {[
              ['currentPassword', 'Current Password', 'cur'],
              ['newPassword', 'New Password', 'new'],
              ['confirmPassword', 'Confirm New Password', 'con'],
            ].map(([key, label, showKey]) => (
              <div className="form-group" key={key}>
                <label className="form-label form-label-required">{label}</label>
                <div style={{ position: 'relative' }}>
                  <input
                    className="form-input"
                    type={show[showKey] ? 'text' : 'password'}
                    value={form[key]}
                    onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
                    required
                    style={{ paddingRight: '40px' }}
                  />
                  <button type="button" onClick={() => setShow(p => ({ ...p, [showKey]: !p[showKey] }))}
                    style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 0 }}>
                    {show[showKey] ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            ))}
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? <><Loader2 size={14} /> Changing Password...</> : 'Change Password'}
            </button>
          </form>
        </div>
      </div>
    </AppLayout>
  );
}
