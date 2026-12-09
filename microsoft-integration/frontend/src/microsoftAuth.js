// ============================================================
// RSP EXIM ERP — "Sign in with Microsoft" for the React frontend
// ============================================================
// Copy this file to:  frontend/src/microsoftAuth.js
// Install once:       npm install @azure/msal-browser @microsoft/teams-js
//
// It works in three places:
//   1. A normal browser tab           → Microsoft popup sign-in
//   2. Inside a SharePoint page       → silent sign-in, or the popup
//   3. Inside Microsoft Teams         → Teams single sign-on (no popup)
//
// signInWithMicrosoft() returns exactly the same data as POST /auth/login
// ({ accessToken, refreshToken, user }), so pass it to the same code that
// saves the session after a username/password login.
// ============================================================
import { PublicClientApplication, InteractionRequiredAuthError } from '@azure/msal-browser';
import { app as teamsApp, authentication as teamsAuth } from '@microsoft/teams-js';

// Your existing API URL, e.g. https://rsp-exim-erp-api.azurewebsites.net/api
const API_BASE = process.env.REACT_APP_API_URL || '';

let msal = null;
let msConfig = null;

// Teams opens the ERP with ?inTeams=1 (set in the Teams app manifest)
// (remembered for the tab, because page navigation drops the query string)
export const isInTeams = () => {
  if (new URLSearchParams(window.location.search).get('inTeams') === '1') {
    sessionStorage.setItem('erp_in_teams', '1');
  }
  return sessionStorage.getItem('erp_in_teams') === '1';
};

// Ask the backend whether Microsoft sign-in is turned on, and with which IDs
export const getMicrosoftConfig = async () => {
  if (msConfig) return msConfig;
  try {
    const res = await fetch(`${API_BASE}/auth/microsoft/config`);
    const body = await res.json();
    msConfig = body.data || { enabled: false };
  } catch {
    msConfig = { enabled: false };
  }
  return msConfig;
};

const getMsal = async () => {
  if (msal) return msal;
  const { tenantId, clientId } = await getMicrosoftConfig();
  msal = new PublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      // A blank page keeps the popup light; it must be registered in Entra ID
      redirectUri: `${window.location.origin}/blank.html`,
    },
    cache: { cacheLocation: 'sessionStorage' },
  });
  await msal.initialize();
  return msal;
};

const getTokenFromTeams = async () => {
  await teamsApp.initialize();
  return teamsAuth.getAuthToken();
};

const getTokenFromBrowser = async () => {
  const client = await getMsal();
  const request = { scopes: ['openid', 'profile', 'email'] };

  const account = client.getAllAccounts()[0];
  if (account) {
    try {
      const r = await client.acquireTokenSilent({ ...request, account });
      return r.idToken;
    } catch (e) {
      if (!(e instanceof InteractionRequiredAuthError)) console.warn(e);
    }
  }
  // Already signed in to Microsoft 365 in this browser (e.g. inside SharePoint)?
  try {
    const r = await client.ssoSilent(request);
    return r.idToken;
  } catch {
    // fall through to the popup
  }
  const r = await client.loginPopup({ ...request, prompt: 'select_account' });
  return r.idToken;
};

export const signInWithMicrosoft = async () => {
  const cfg = await getMicrosoftConfig();
  if (!cfg.enabled) throw new Error('Microsoft sign-in is not set up on the server yet.');

  const token = isInTeams() ? await getTokenFromTeams() : await getTokenFromBrowser();

  const res = await fetch(`${API_BASE}/auth/microsoft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const body = await res.json();
  if (!res.ok || !body.success) throw new Error(body.message || 'Microsoft sign-in failed.');
  return body.data; // { accessToken, refreshToken, user }
};

// Call on logout so the next person on a shared PC isn't signed in silently
export const signOutOfMicrosoftCache = async () => {
  if (!msal) return;
  try {
    await msal.clearCache();
  } catch {
    /* ignore */
  }
};
