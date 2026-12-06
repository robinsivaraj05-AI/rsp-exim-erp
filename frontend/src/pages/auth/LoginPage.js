import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { getMicrosoftConfig, isInTeams } from '../../api/microsoftAuth';
import { Eye, EyeOff, Loader2, Building2, Lock, User } from 'lucide-react';
import toast from 'react-hot-toast';

const MicrosoftLogo = () => (
  <svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true">
    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
  </svg>
);

export default function LoginPage() {
  const { login, loginWithMicrosoft } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [msEnabled, setMsEnabled] = useState(false);
  const [msLoading, setMsLoading] = useState(false);
  const teamsAutoStarted = useRef(false);

  const handleMicrosoft = async () => {
    setMsLoading(true);
    try {
      const user = await loginWithMicrosoft();
      toast.success(`Welcome back, ${user.firstName}!`);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.message || 'Microsoft sign-in failed. Please try again.');
    } finally {
      setMsLoading(false);
    }
  };

  // Show the Microsoft button only when the server has it turned on.
  // Inside Teams, sign in straight away so people never see this form.
  useEffect(() => {
    getMicrosoftConfig().then((cfg) => {
      setMsEnabled(!!cfg.enabled);
      if (cfg.enabled && isInTeams() && !teamsAutoStarted.current) {
        teamsAutoStarted.current = true;
        handleMicrosoft();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const validate = () => {
    const e = {};
    if (!form.username.trim()) e.username = 'Username is required';
    if (!form.password) e.password = 'Password is required';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      const user = await login(form);
      toast.success(`Welcome back, ${user.firstName}!`);
      if (user.mustChangePassword) {
        navigate('/change-password');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Login failed. Please try again.';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #0d2416 0%, #15532d 50%, #1a6b38 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
    }}>
      {/* Background pattern */}
      <div style={{ position: 'fixed', inset: 0, opacity: 0.05, backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '32px 32px', pointerEvents: 'none' }} />

      <div style={{ width: '100%', maxWidth: '420px', position: 'relative' }}>
        {/* Logo Card */}
        <div style={{
          background: 'rgba(255,255,255,0.08)',
          backdropFilter: 'blur(12px)',
          borderRadius: '20px',
          padding: '36px 36px 32px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.3)',
          border: '1px solid rgba(255,255,255,0.12)',
        }}>
          {/* Logo */}
          <div style={{ textAlign: 'center', marginBottom: '28px' }}>
            <div style={{
              width: '70px', height: '70px',
              background: 'linear-gradient(135deg, #22c55e, #15803d)',
              borderRadius: '20px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 14px',
              boxShadow: '0 8px 24px rgba(34,197,94,0.35)',
            }}>
              <Building2 size={36} color="white" strokeWidth={1.5} />
            </div>
            <h1 style={{ color: 'white', fontSize: '26px', fontWeight: 800, margin: 0, letterSpacing: '-0.3px' }}>
              RSP EXIM
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '13px', margin: '4px 0 0', fontWeight: 500 }}>
              Enterprise Resource Planning
            </p>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', color: 'rgba(255,255,255,0.75)', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                Username or Email
              </label>
              <div style={{ position: 'relative' }}>
                <User size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.4)' }} />
                <input
                  type="text"
                  value={form.username}
                  onChange={e => setForm(p => ({ ...p, username: e.target.value }))}
                  placeholder="Enter username or email"
                  autoComplete="username"
                  style={{
                    width: '100%',
                    padding: '10px 12px 10px 36px',
                    background: 'rgba(255,255,255,0.1)',
                    border: `1px solid ${errors.username ? '#f87171' : 'rgba(255,255,255,0.2)'}`,
                    borderRadius: '10px',
                    color: 'white',
                    fontSize: '14px',
                    outline: 'none',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                  }}
                  onFocus={e => e.target.style.borderColor = '#4ade80'}
                  onBlur={e => e.target.style.borderColor = errors.username ? '#f87171' : 'rgba(255,255,255,0.2)'}
                />
              </div>
              {errors.username && <p style={{ color: '#f87171', fontSize: '12px', margin: '4px 0 0' }}>{errors.username}</p>}
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', color: 'rgba(255,255,255,0.75)', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.4)' }} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={e => setForm(p => ({ ...p, password: e.target.value }))}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  style={{
                    width: '100%',
                    padding: '10px 40px 10px 36px',
                    background: 'rgba(255,255,255,0.1)',
                    border: `1px solid ${errors.password ? '#f87171' : 'rgba(255,255,255,0.2)'}`,
                    borderRadius: '10px',
                    color: 'white',
                    fontSize: '14px',
                    outline: 'none',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                  }}
                  onFocus={e => e.target.style.borderColor = '#4ade80'}
                  onBlur={e => e.target.style.borderColor = errors.password ? '#f87171' : 'rgba(255,255,255,0.2)'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.4)', padding: 0 }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.password && <p style={{ color: '#f87171', fontSize: '12px', margin: '4px 0 0' }}>{errors.password}</p>}
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                padding: '11px',
                background: loading ? 'rgba(34,197,94,0.5)' : 'linear-gradient(135deg, #22c55e, #15803d)',
                border: 'none',
                borderRadius: '10px',
                color: 'white',
                fontSize: '15px',
                fontWeight: 700,
                cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontFamily: 'inherit',
                boxShadow: '0 4px 16px rgba(34,197,94,0.3)',
                transition: 'opacity 0.15s',
              }}
            >
              {loading ? <><Loader2 size={18} className="animate-spin" /> Signing in...</> : 'Sign In'}
            </button>
          </form>

          {/* Microsoft 365 sign-in (shown only when enabled on the server) */}
          {msEnabled && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '20px 0 16px' }}>
                <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.15)' }} />
                <span style={{ color: 'rgba(255,255,255,0.45)', fontSize: '12px', fontWeight: 600 }}>OR</span>
                <div style={{ flex: 1, height: '1px', background: 'rgba(255,255,255,0.15)' }} />
              </div>
              <button
                type="button"
                onClick={handleMicrosoft}
                disabled={msLoading}
                style={{
                  width: '100%',
                  padding: '11px',
                  background: 'white',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: '10px',
                  color: '#3c3c3c',
                  fontSize: '15px',
                  fontWeight: 600,
                  cursor: msLoading ? 'not-allowed' : 'pointer',
                  opacity: msLoading ? 0.7 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  fontFamily: 'inherit',
                }}
              >
                {msLoading
                  ? <><Loader2 size={18} className="animate-spin" /> Signing in with Microsoft...</>
                  : <><MicrosoftLogo /> Sign in with Microsoft</>}
              </button>
            </>
          )}
        </div>

        <p style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: '12px', marginTop: '16px' }}>
          © {new Date().getFullYear()} RSP EXIM. All rights reserved.
        </p>
      </div>
    </div>
  );
}
