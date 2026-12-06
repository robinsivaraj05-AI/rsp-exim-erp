# RSP EXIM ERP — SharePoint web part

A SharePoint Framework (SPFx 1.24) web part that shows the RSP EXIM ERP on any
SharePoint page: a green title bar (title, **Reload**, **Open full screen**) with the
ERP filling the space below. People sign in inside it with **Sign in with Microsoft**.

## Install (once, by a SharePoint administrator)

1. Get the package `rsp-exim-erp-sharepoint.sppkg` (build it below, or use the one provided).
2. Open the **SharePoint admin center** → **More features → Apps → Open** → **Upload**
   and choose the `.sppkg` file.
3. In the dialog tick **"Enable this app and add it to all sites"** → **Enable app**.

## Add it to a page

1. Go to your SharePoint site → **+ New → Page** (choose a blank page).
2. For the widest view, change the section to **Full-width** (section ✎ → Layout options → Full-width).
3. Click **+** → search **RSP EXIM ERP** → add it.
4. Click the web part's ✎ (edit) and check the settings:
   - **ERP address** — your frontend address, e.g. `https://rsp-exim-erp-web.azurestaticapps.net/`
     (the default; change it if your Static Web App or custom domain is different)
   - **Title**, **Show title bar**, **Fill the screen height**, or a fixed **Height**
5. **Republish** the page and add it to the site navigation (e.g. as "ERP").

> The ERP only appears in the frame once its `frontend/public/staticwebapp.config.json`
> lists your SharePoint address (`https://YOURCOMPANY.sharepoint.com`) under
> `frame-ancestors`. Without that the frame stays blank.

## Build the package yourself

Needs Node.js 22 LTS.

```powershell
cd sharepoint-webpart
npm install
npm run build
```

The package is created at `sharepoint/solution/rsp-exim-erp-sharepoint.sppkg`.

To release a change: raise `"version"` in `config/package-solution.json` (e.g. `1.0.1.0`),
build, and upload the new `.sppkg` in the admin center (replace the existing one).
