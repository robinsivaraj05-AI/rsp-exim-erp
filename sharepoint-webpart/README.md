# RSP EXIM ERP — SharePoint web part (version 2)

The ERP now runs **inside SharePoint itself**. You don't need Azure, a server or a separate database:

| Part | Where it runs |
|---|---|
| Screens (frontend) | the web part, in the browser |
| Business rules (backend) | the web part, in the browser (`frontend/src/sharepoint/handlers`) |
| Database | SharePoint lists on your site (`ERP Employees`, `ERP Payroll Entries`, …) |
| Files (documents, photos) | the `ERP Files` document library |
| Sign-in | the person's Microsoft 365 / SharePoint sign-in |
| Who can do what | SharePoint groups `ERP HR Managers` and `ERP HR Staff` |

**Pilot module: HR & Payroll.** It includes employees and profiles, org structure and org chart, attendance, leave, the harmonogram, payroll and final settlement.

## 1. Install or update the app (SharePoint administrator)

1. Get the package `rsp-exim-erp-sharepoint.sppkg`, version **2.0.0.0**. Build it as described below, or use the one provided.
2. In the **SharePoint admin center**, go to **More features → Apps → Open → Upload**. Choose the file, and **replace** the existing app if asked.
3. Tick **"Enable this app and add it to all sites"**, then click **Enable app**.

## 2. Put it on a page

1. On the site that should hold the ERP data (for example the HR site), choose **+ New → Page**.
2. Set the section to **Full-width**: section ✎ → Layout options → Full-width.
3. Click **+**, search for **RSP EXIM ERP** and add it. Then **Publish** the page and add it to the site navigation.

Web part settings (✎):
- **Fill the screen height** or a fixed **Height**.
- **Data → Site that holds the ERP data.** Leave this empty to use the current site. You can also enter another site in the same tenant, for example `https://jizokuliftsescalatorsllc.sharepoint.com/sites/HR`.
- **Advanced → Show a website instead.** This is the old iframe mode. You only need it if you host the full ERP yourself.

## 3. First run: create the lists (site owner, once)

Open the page as a **site owner**. The ERP shows **"Set up the ERP on this SharePoint site"**. Click **Set up ERP lists** and wait a few minutes. Setup creates:
- about 40 lists named `ERP …`, plus the `ERP Files` library;
- the groups **ERP HR Managers** and **ERP HR Staff**;
- list permissions:
  - Normal site members and visitors **cannot** open ERP lists.
  - Payroll and salary lists are only open to **ERP HR Managers** and site owners.

Setup is safe to run again, and existing data is kept. After installing a newer package, open `…/YourPage.aspx#/erp-setup` as an owner and click **Update ERP lists**.

## 4. Give people access

Go to **Site settings → People and groups** and add people to one of these groups:

| Group | Can use |
|---|---|
| **ERP HR Managers** | All of HR, including payroll, salary, expenses and final settlement |
| **ERP HR Staff** | Employees, org chart, attendance and leave. No payroll or salary |
| Site owners | Everything, plus setup |

Anyone else sees "You don't have access to the ERP yet".

## Good to know

- **Paying a payroll period** marks it *paid*. It does **not** post a finance journal, because the finance module is not in SharePoint yet.
- **Search** covers employees only. Modules other than HR & Payroll aren't migrated yet; for now their links say so.
- Salary, compensation, expense and cost screens need payroll access, so HR Staff can't see them.
- Lists keep working past 5,000 items: filters only use indexed columns.
- The web part loads a script of about 2.5 MB the first time; after that the browser caches it.
- Don't edit the `ERP …` lists by hand unless you know the columns. The ERP keeps related lists in step.

## Build the package yourself

Needs Node.js 22 LTS.

```powershell
cd frontend
npm install
npm run build:sharepoint   # builds the ERP into sharepoint-webpart/src/webparts/rspEximErp/erp/erp-app.js
npm run test:sharepoint    # tests of the SharePoint data layer and HR rules
cd ..\sharepoint-webpart
npm install
npm run build
```

The package is written to `sharepoint/solution/rsp-exim-erp-sharepoint.sppkg`.

`npm run build:sharepoint` also writes `frontend/build-sharepoint/preview.html`. Open it in a browser to try the ERP with sample data, without SharePoint. Add `?as=staff` or `?as=none` to the address to see other roles.

To release a change, raise `"version"` in `config/package-solution.json` (for example to `2.0.1.0`). Then build and upload the new `.sppkg`.
