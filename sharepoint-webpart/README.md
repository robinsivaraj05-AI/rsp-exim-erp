# RSP EXIM ERP — SharePoint web part (version 2.1)

The ERP now runs **inside SharePoint itself**. You don't need Azure, a server or a separate database:

| Part | Where it runs |
|---|---|
| Screens (frontend) | the web part, in the browser |
| Business rules (backend) | the web part, in the browser (`frontend/src/sharepoint/handlers`) |
| Database | SharePoint lists on your site (`ERP Employees`, `ERP Payroll Entries`, …) |
| Files (documents, photos) | the `ERP Files` document library |
| Sign-in | the person's Microsoft 365 / SharePoint sign-in |
| Who can do what | SharePoint groups `ERP HR Managers`, `ERP HR Staff`, `ERP Purchase` and `ERP Stores` |

**Modules in SharePoint so far:**
- **HR & Payroll:** employees and profiles, org structure and org chart, attendance, leave, the harmonogram, payroll and final settlement.
- **Purchase:** suppliers, RFQs, purchase requests, purchase orders with approval, goods receipts (GRN) with quality check, supplier invoices and payments.
- **Inventory:** products, warehouses, stock movements, stock balances, and issue slips with returns.

## 1. Install or update the app (SharePoint administrator)

1. Get the package `rsp-exim-erp-sharepoint.sppkg`, version **2.1.0.0**. Build it as described below, or use the one provided.
2. In the **SharePoint admin center**, go to **More features → Apps → Open → Upload**. Choose the file, and **replace** the existing app if asked.
   SharePoint matches apps by **file name**: give the new file exactly the same name as the one already uploaded. Otherwise it is added as a second, "not valid" copy. If that happens, delete the copy and upload again with the right name.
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
- about 60 lists named `ERP …`, plus the `ERP Files` library;
- the groups **ERP HR Managers**, **ERP HR Staff**, **ERP Purchase** and **ERP Stores**;
- list permissions:
  - Normal site members and visitors **cannot** open ERP lists.
  - Payroll and salary lists are only open to **ERP HR Managers** and site owners.
  - Purchase and inventory lists are only open to **ERP Purchase**, **ERP Stores** and site owners.

Setup is safe to run again, and existing data is kept. After installing a newer package, open `…/YourPage.aspx#/erp-setup` as an owner and click **Update ERP lists**.

> **Updating from version 2.0:** after uploading 2.1, a site owner must open the ERP page once. It shows the setup screen again, because the Purchase and Inventory lists are new. Click **Set up ERP lists**: HR data is kept, and the new lists, groups and document numbers are added.

## 4. Give people access

Go to **Site settings → People and groups** and add people to one of these groups:

| Group | Can use |
|---|---|
| **ERP HR Managers** | All of HR, including payroll, salary, expenses and final settlement |
| **ERP HR Staff** | Employees, org chart, attendance and leave. No payroll or salary |
| **ERP Purchase** | Suppliers, RFQs, purchase requests and orders (including approval), goods receipts, supplier invoices and payments; products. Stock and warehouses read-only |
| **ERP Stores** | Products, warehouses, stock movements, issue slips, goods receipts. The other purchase screens read-only |
| Site owners | Everything, plus setup and deleting draft documents (requests, orders, receipts, issue slips) |

A person can be in more than one group and gets the access of each.

Anyone else sees "You don't have access to the ERP yet".

## Good to know

- **Paying a payroll period** marks it *paid*. It does **not** post a finance journal, because the finance module is not in SharePoint yet.
- **Search** finds employees, suppliers, products and purchase orders, each only for people who may see them. Finance, Sales, Production, Logistics and Projects aren't migrated yet.
- **Purchase without Finance:** supplier invoices and payments update the invoice, order and supplier balances. They don't post journal entries or change bank balances, and tax rates and units of measure aren't available yet (tax is 0).
- **"Raised by" / "Issued to" lists:** HR users see employees. Purchase and Stores users see the people who have opened the ERP, because the employee list contains salaries.
- **Rules corrected compared with the server version:**
  - Rejecting goods in a later quality check now takes them out of stock.
  - Deleting a goods receipt also takes its goods out of stock.
  - A part payment no longer marks an invoice as paid.
  - Supplier and issue-slip numbers no longer repeat.
  - Stock Balances shows its data.
- Salary, compensation, expense and cost screens need payroll access, so HR Staff can't see them.
- Lists keep working past 5,000 items: filters only use indexed columns.
- The web part loads a script of about 2.8 MB the first time; after that the browser caches it.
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

`npm run build:sharepoint` also writes `frontend/build-sharepoint/preview.html`. Open it in a browser to try the ERP with sample data, without SharePoint. Add `?as=staff`, `?as=purchase`, `?as=stores` or `?as=none` to the address to see other roles.

To release a change, raise `"version"` in `config/package-solution.json` (for example to `2.1.1.0`). Then build and upload the new `.sppkg`.
