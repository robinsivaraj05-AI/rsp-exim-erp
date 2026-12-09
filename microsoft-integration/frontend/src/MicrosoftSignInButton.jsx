// ============================================================
// "Sign in with Microsoft" button for the ERP login page
// ============================================================
// Copy this file to: frontend/src/MicrosoftSignInButton.jsx
//
// Use it on your login page, next to the username/password form:
//
//   import MicrosoftSignInButton from './MicrosoftSignInButton';
//   ...
//   <MicrosoftSignInButton onSuccess={(data) => handleLoginSuccess(data)} />
//
// `handleLoginSuccess` is whatever your login page already does with the
// response of POST /auth/login (save tokens, save user, go to dashboard).
// `data` has the same shape: { accessToken, refreshToken, user }.
//
// Inside Teams the button signs in automatically, so people never see
// the login form there.
// ============================================================
import React, { useEffect, useState } from 'react';
import { getMicrosoftConfig, isInTeams, signInWithMicrosoft } from './microsoftAuth';

const MicrosoftLogo = () => (
  <svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true">
    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
  </svg>
);

export default function MicrosoftSignInButton({ onSuccess }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await signInWithMicrosoft();
      onSuccess(data);
    } catch (e) {
      setError(e.message || 'Microsoft sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    getMicrosoftConfig().then((cfg) => {
      setEnabled(!!cfg.enabled);
      if (cfg.enabled && isInTeams()) start();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!enabled) return null;

  return (
    <div style={{ marginTop: 16 }}>
      <button
        type="button"
        onClick={start}
        disabled={busy}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: '10px 16px',
          border: '1px solid #8c8c8c',
          borderRadius: 4,
          background: '#fff',
          color: '#5e5e5e',
          fontSize: 15,
          fontWeight: 600,
          cursor: busy ? 'wait' : 'pointer',
        }}
      >
        <MicrosoftLogo />
        {busy ? 'Signing in…' : 'Sign in with Microsoft'}
      </button>
      {error && (
        <div role="alert" style={{ color: '#c62828', fontSize: 13, marginTop: 8 }}>
          {error}
        </div>
      )}
    </div>
  );
}
