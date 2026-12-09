// ============================================================
// Microsoft Entra ID (Microsoft 365) token verification
// ============================================================
// Verifies a token issued by Microsoft for your company tenant:
//   • an ID token from MSAL ("Sign in with Microsoft" in the browser
//     or inside SharePoint), audience = MS_CLIENT_ID
//   • a Teams SSO token from microsoftTeams.authentication.getAuthToken(),
//     audience = api://<frontend-domain>/<MS_CLIENT_ID>
//
// Required env vars:
//   MS_TENANT_ID   Directory (tenant) ID of your Microsoft 365 organisation
//   MS_CLIENT_ID   Application (client) ID of the ERP app registration
// Optional:
//   MS_API_AUDIENCE  Application ID URI used by Teams SSO
//                    (e.g. api://rsp-exim-erp-web.azurestaticapps.net/<client-id>)
// ============================================================
const jwt = require('jsonwebtoken');
const jwksClient = require('jwks-rsa');

let client;
const getClient = () => {
  if (!client) {
    client = jwksClient({
      jwksUri: `https://login.microsoftonline.com/${process.env.MS_TENANT_ID}/discovery/v2.0/keys`,
      cache: true,
      cacheMaxAge: 24 * 60 * 60 * 1000,
      rateLimit: true,
      jwksRequestsPerMinute: 10,
    });
  }
  return client;
};

const getSigningKey = (header, callback) => {
  getClient().getSigningKey(header.kid, (err, key) => {
    if (err) return callback(err);
    callback(null, key.getPublicKey());
  });
};

const isConfigured = () => !!(process.env.MS_TENANT_ID && process.env.MS_CLIENT_ID);

const verifyMicrosoftToken = (token) => {
  const tenantId = process.env.MS_TENANT_ID;
  const clientId = process.env.MS_CLIENT_ID;

  const audience = [clientId];
  if (process.env.MS_API_AUDIENCE) audience.push(process.env.MS_API_AUDIENCE);

  // v2.0 tokens (MSAL) and v1.0 tokens (Teams SSO by default) use different issuers
  const issuer = [
    `https://login.microsoftonline.com/${tenantId}/v2.0`,
    `https://sts.windows.net/${tenantId}/`,
  ];

  return new Promise((resolve, reject) => {
    jwt.verify(token, getSigningKey, { algorithms: ['RS256'], audience, issuer }, (err, claims) => {
      if (err) return reject(err);
      // Only accept people from your own company tenant
      if (claims.tid !== tenantId) return reject(new Error('Token is from a different organisation.'));
      resolve(claims);
    });
  });
};

// The sign-in address of the person, used to find their ERP user
const getEmailFromClaims = (claims) =>
  (claims.email || claims.preferred_username || claims.upn || claims.unique_name || '')
    .trim()
    .toLowerCase();

module.exports = { isConfigured, verifyMicrosoftToken, getEmailFromClaims };
