# RSP EXIM ERP — SharePoint, Teams and Microsoft sign-in

This adds three things to the ERP, without moving it off Azure:

1. **"Sign in with Microsoft"** — staff use their company Microsoft 365 account.
2. **The ERP inside a SharePoint page.**
3. **The ERP as an app in Microsoft Teams**, with automatic sign-in.

```
Teams tab / SharePoint page / normal browser
        │  (shows the ERP frontend in a frame)
        ▼
Azure Static Web Apps  ── React frontend ──►  Microsoft Entra ID (sign-in)
        │                                            │ Microsoft token
        ▼                                            ▼
Azure App Service (Node.js)  ── POST /api/auth/microsoft: checks the token,
        │                        finds the ERP user by email, returns the
        ▼                        normal ERP login (same roles & permissions)
Azure Database for MySQL
```

**How access works:** a person can only get in if an **active ERP user already
exists with the same email address as their Microsoft 365 account**
(e.g. `robin@rspexim.com`). Their ERP role decides what they can see, exactly
as today. Username/password login keeps working.

You will need: Global Administrator (or Application Administrator) in
Microsoft Entra ID, a Teams administrator for step 6, and a SharePoint site owner for step 5.

Below, replace:

| Placeholder | Example |
|---|---|
| `<FRONTEND_DOMAIN>` | `rsp-exim-erp-web.azurestaticapps.net` (or your custom domain, e.g. `erp.rspexim.com`) |
| `<CLIENT_ID>` | Application (client) ID from step 1 |
| `<TENANT_ID>` | Directory (tenant) ID from step 1 |
| `YOURCOMPANY` | the first part of your SharePoint address, `https://YOURCOMPANY.sharepoint.com` |

> If you plan to use a custom domain for the ERP, set it up **before** these
> steps. Changing the domain later means repeating steps 1, 3 and 6.

---

## Step 1 — Register the ERP in Microsoft Entra ID

1. Open <https://entra.microsoft.com> → **Applications → App registrations → New registration**.
2. **Name:** `RSP EXIM ERP`
   **Supported account types:** *Accounts in this organizational directory only (Single tenant)*
   **Redirect URI:** platform **Single-page application (SPA)**, value `https://<FRONTEND_DOMAIN>/blank.html`
3. Click **Register**. On the **Overview** page copy the **Application (client) ID** and **Directory (tenant) ID**.
4. **Authentication** → under *Single-page application* add these redirect URIs too:
   - `https://<FRONTEND_DOMAIN>/`
   - `http://localhost:3001/blank.html` (for local development)
5. **Expose an API**:
   1. Next to *Application ID URI* click **Add** and set it to
      `api://<FRONTEND_DOMAIN>/<CLIENT_ID>` → **Save**.
   2. **Add a scope** → name `access_as_user`, *Who can consent:* **Admins and users**,
      fill in the display names/descriptions (e.g. "Use the ERP as you") → **Add scope**.
   3. **Add a client application** — add each of these and tick the `access_as_user` scope:
      - `1fec8e78-bce4-4aaf-ab1b-5451cc387264` (Teams desktop & mobile)
      - `5e3ce6c0-2b1f-4285-8d4b-75ee78787346` (Teams web)
6. **API permissions** → make sure Microsoft Graph has `openid`, `profile`, `email`
   and `User.Read` (Delegated) → **Grant admin consent for <your company>**.

## Step 2 — Turn it on in the backend (Azure App Service)

Run in PowerShell (names from your `azure-setup.ps1`):

```powershell
az webapp config appsettings set `
  --resource-group rsp-exim-erp-rg `
  --name rsp-exim-erp-api `
  --settings MS_TENANT_ID="<TENANT_ID>" MS_CLIENT_ID="<CLIENT_ID>" MS_API_AUDIENCE="api://<FRONTEND_DOMAIN>/<CLIENT_ID>"
```

Or in the portal: **App Service → Settings → Environment variables**, add the same three.

Check it: open `https://rsp-exim-erp-api.azurewebsites.net/api/auth/microsoft/config` —
it should show `"enabled": true`.

The backend code is already in this branch (`backend/src/utils/microsoftAuth.js`,
`POST /api/auth/microsoft`). Merging to `main` deploys it through your existing GitHub Action.

## Step 3 — Frontend (already done in this branch)

The "Sign in with Microsoft" button is already on the login page
(`frontend/src/pages/auth/LoginPage.js`, `frontend/src/api/microsoftAuth.js`,
`frontend/src/contexts/AuthContext.js`). It only appears once step 2 is done.

**One thing to edit:** in `frontend/public/staticwebapp.config.json` replace
`YOURCOMPANY` with your SharePoint name (from `https://YOURCOMPANY.sharepoint.com`).
This header is what allows SharePoint and Teams to show the ERP; without it they show a blank frame.

Push to `main` → the frontend GitHub Action deploys it.

(The files in `microsoft-integration/frontend/` are standalone copies for reference.)

## Step 4 — Make sure every person has an ERP user with the right email

In the ERP: **Users** → each person's **Email** must equal their Microsoft 365 sign-in address.
Someone without a matching active user sees: *"No ERP account is set up for … Ask your administrator
to create one"*. Failed and successful Microsoft sign-ins are written to the audit log
(`MS_LOGIN`, `MS_LOGIN_FAILED`).

## Step 5 — Show the ERP on a SharePoint page

**Recommended:** use the ready-made **RSP EXIM ERP web part** in `sharepoint-webpart/`
(title bar, Reload and Open full screen buttons, fills the page). Its README explains how to
upload `rsp-exim-erp-sharepoint.sppkg` and add it to a page. You can still do step 5.1 below as
a fallback, or use the plain Embed web part instead:

### Alternative: the built-in Embed web part

1. **Allow the ERP address on the site** (once per site): SharePoint site → ⚙ **Settings →
   Site information → View all site settings → HTML Field Security** → add
   `<FRONTEND_DOMAIN>` → **OK**.
2. Create or edit a page → **+ → Embed** web part → paste:
   ```html
   <iframe src="https://<FRONTEND_DOMAIN>/" width="100%" height="900" style="border:0"></iframe>
   ```
3. Publish the page and add it to the site navigation.

People click **Sign in with Microsoft** inside the page. Usually they are signed in silently; if the
browser blocks it, a small Microsoft popup appears once.

Tip: also add a **Quick links** web part with "Open ERP in full screen" → `https://<FRONTEND_DOMAIN>/`
for heavy daily work.

## Step 6 — Add the ERP to Microsoft Teams

1. Build the package (PowerShell, in `microsoft-integration/teams-app`):
   ```powershell
   .\build-teams-package.ps1 -FrontendDomain "<FRONTEND_DOMAIN>" -ClientId "<CLIENT_ID>"
   ```
   This creates `rsp-exim-erp-teams.zip` and `teams-app-id.txt`.
   **Commit `teams-app-id.txt`** — updates must reuse the same ID.
2. Teams admin center <https://admin.teams.microsoft.com> → **Teams apps → Manage apps →
   Upload new app** → choose the zip.
3. Optional: **Teams apps → Setup policies → Global → Pinned apps → Add apps** → *RSP EXIM ERP*, so it
   appears in everyone's left bar.

In Teams the ERP opens and signs in by itself — no login form.

To update later (new icon, name, domain): raise `"version"` in `manifest.template.json`
(e.g. `1.0.1`), rebuild, and upload the zip again on the app's page in the admin center.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Teams/SharePoint shows a blank or "refused to connect" frame | Step 3.3 — the `frame-ancestors` header is missing or `YOURCOMPANY` wasn't replaced. Check in the browser: F12 → Network → the page → Response headers. |
| SharePoint says the embed isn't allowed | Step 5.1 — add the domain to HTML Field Security. |
| "Microsoft sign-in is not set up on the server yet" | Step 2 — the App Service settings are missing; restart the App Service after adding them. |
| "Microsoft sign-in failed" (401) | Client ID / tenant ID mismatch, or for Teams the `MS_API_AUDIENCE` value doesn't equal the Application ID URI exactly. The reason is in the App Service log (`Microsoft token rejected: …`). |
| Teams error about consent / `getAuthToken` fails | Step 1.5 (scope + the two Teams client IDs) and step 1.6 (admin consent). |
| AADSTS50011 redirect URI mismatch | Step 1.4 — add the exact address shown in the error as an SPA redirect URI. |
| "No ERP account is set up for …" | Step 4 — fix the user's email in the ERP. |
