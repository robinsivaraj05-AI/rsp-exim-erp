# RSP EXIM ERP — SharePoint web part (version 2.10)

The ERP now runs **inside SharePoint itself**. You don't need Azure, a server or a separate database:

| Part | Where it runs |
|---|---|
| Screens (frontend) | the web part, in the browser |
| Business rules (backend) | the web part, in the browser (`frontend/src/sharepoint/handlers`) |
| Database | SharePoint lists on your site (`ERP Employees`, `ERP Payroll Entries`, …) |
| Files (documents, photos) | the `ERP Files` document library |
| Sign-in | the person's Microsoft 365 / SharePoint sign-in |
| Who can do what | SharePoint groups `ERP HR Managers`, `ERP HR Staff`, `ERP Purchase`, `ERP Stores`, `ERP Finance`, `ERP Sales`, `ERP Logistics`, `ERP Projects`, `ERP Service`, `ERP Production`, `ERP Assets` and `ERP Expenses` |

**Modules in SharePoint so far:**
- **HR & Payroll:** employees and profiles, org structure and org chart, attendance, leave, the harmonogram, payroll and final settlement; visa tracking for new hires (SharePoint version only).
- **Purchase:** suppliers, RFQs, purchase requests, purchase orders with approval, goods receipts (GRN) with quality check, supplier invoices and payments.
- **Inventory:** products, warehouses, stock movements, stock balances, and issue slips with returns.
- **Finance:** chart of accounts, journal entries (post and reverse), cash & bank with payment and receipt vouchers, accounts payable, fixed expenses, and financial reports (profit & loss, balance sheet, trial balance).
- **Sales:** customers, CRM leads, quotations, sales orders, sales invoices and customer receipts (also Finance → Accounts Receivable).
- **Logistics:** import and export shipments with B/L, container, ports, incoterms and landed cost; shipping lines; status tracking with departure and arrival dates.
- **Projects (lift installation):** estimation (manpower, materials, equipment, markup, contingency, overhead, VAT) with approval, project quotations and revisions, activation with a locked budget, **installation stages with milestone billing**, daily manpower allocation, site expenses, daily progress logs, cost control against budget, progress invoices, closure and project reports.
- **Production (workshop):** bills of materials with versions, scrap and cost per unit; production orders that issue their materials from stock when started and put the finished items into stock at their real cost when completed.
- **Asset Management:** fixed asset register (vehicles, tools and test equipment, workshop machinery, IT, furniture), monthly depreciation schedules (straight line or declining balance) posted to the ledger, disposals with gain or loss, maintenance log, warranty alerts and a depreciation report.
- **Expense Classification:** every transaction classified into 8 classes (Assets, Liabilities, Direct Project Costs, Employee Expenses, HSE & Safety, Technical Training, Vehicle Expenses, Administrative Expenses) with 41 sub-categories each tied to a ledger account; linked to employees and projects; maker-checker approval and posting; payables and payments; duplicate checks; monthly tracking, monthly Profit & Loss and Balance Sheet, outstanding payments and liabilities, and project profitability.
- **Lift Service (after-sales):** lift register, maintenance contracts (AMC) with automatic visit and billing schedules, preventive maintenance visits with the standard lift / escalator checklist, breakdown calls with response-time targets, parts used and chargeable invoices, third-party inspections and certificate expiry, and a service dashboard.
- **Company Settings** (site owners): company details, VAT, and the food and accommodation rates used in project estimation.

## 1. Install or update the app (SharePoint administrator)

1. Get the package `rsp-exim-erp-sharepoint.sppkg`, version **2.10.0.0**. Build it as described below, or use the one provided.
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
- about 110 lists named `ERP …`, plus the `ERP Files` library;
- the groups **ERP HR Managers**, **ERP HR Staff**, **ERP Purchase**, **ERP Stores**, **ERP Finance**, **ERP Sales**, **ERP Logistics**, **ERP Projects**, **ERP Service**, **ERP Production**, **ERP Assets** and **ERP Expenses**;
- list permissions:
  - Normal site members and visitors **cannot** open ERP lists.
  - Payroll and salary lists are only open to **ERP HR Managers** and site owners.
  - Purchase and inventory lists are only open to **ERP Purchase**, **ERP Stores**, **ERP Finance** and site owners.
  - The chart of accounts and journals are open to **ERP Finance** and **ERP HR Managers** (a paid payroll posts its journal entry). The other finance lists are only open to **ERP Finance** and site owners.
  - Sales lists are open to **ERP Sales**, **ERP Finance** and site owners. ERP Sales may read (not change) the product list, for quotation and order lines.
  - Shipment lists are open to **ERP Logistics** and site owners. ERP Logistics may read (not change) suppliers, customers and products, to name the parties and goods on a shipment.
  - Project lists are open to **ERP Projects**, **ERP Finance** and site owners. ERP Projects may read (not change) customers, attendance and the new **ERP Staff Directory** (names, designations and daily cost rates), but not the employee list or salaries.

Setup is safe to run again, and existing data is kept. After installing a newer package, open `…/YourPage.aspx#/erp-setup` as an owner and click **Update ERP lists**.
  - Service lists are open to **ERP Service**, **ERP Finance** and site owners. ERP Service may read (not change) customers, products, projects and the staff directory, and may add invoices to **ERP Sales Invoices** and their lines (for contract periods and chargeable calls).
  - Production lists are open to **ERP Production**, **ERP Stores**, **ERP Finance** and site owners. ERP Production may read (not change) products and warehouses, and records its material issues and finished goods in **ERP Stock Movements** and **ERP Stock Balances**.
  - Asset lists are open to **ERP Assets**, **ERP Finance** and site owners. ERP Assets may read (not change) suppliers, but not the ledger: posting depreciation and disposals is done by ERP Finance.
  - Expense lists (**ERP Expense Entries**, **ERP Expense Payments**, **ERP Expense Audit Trail**) are open to **ERP Expenses**, **ERP Projects**, **ERP Finance** and site owners; **ERP Expense Categories** can be changed by Finance only. ERP Expenses may read (not change) suppliers, customers, projects, project site expenses and the staff directory, but not the ledger or bank accounts: approving, posting and paying is done by ERP Finance.

> **Updating from version 2.9:** after uploading 2.10, a site owner must open the ERP page once and click **Set up ERP lists** again, because the visa tracking lists are new. All existing data is kept. Setup adds **ERP Visa Tracking** (open to ERP HR Managers and ERP HR Staff), **ERP Visa Tracking Contract Salary** (ERP HR Managers only) and the number VT-…. Nobody needs to be added to a new group: the HR groups get the new screen under **Human Resources → Visa Tracking**.

> **Updating from version 2.9.0:** upload 2.9.1 and replace; nothing else to do. Pop-up forms (for example *New Customer*) now fit inside the ERP area of the page, so their top and their Save / Cancel buttons are no longer cut off when the SharePoint header is above the ERP; a long form scrolls inside the pop-up.

> **Updating from version 2.8:** after uploading 2.9, a site owner must open the ERP page once and click **Set up ERP lists** again, because the expense lists are new. All existing data is kept. Setup adds **ERP Expense Categories** (the 8 classes and 41 sub-categories), **ERP Expense Entries**, **ERP Expense Payments** and **ERP Expense Audit Trail**, the **ERP Expenses** group, 33 new ledger accounts (direct project costs 55xx, employee 67xx, HSE 68xx, training 69xx, vehicle 695x, software 6280, corporate tax 2143 / 6990, employee reimbursements 2134, credit card 2170) and the numbers EXV-… and EPY-…. Existing accounts are not changed. Then add the people who enter expenses (site engineers, admin, drivers, storekeepers) to **ERP Expenses**. ERP Finance has full access; ERP Projects can enter expenses for their projects.

> **Updating from version 2.7:** after uploading 2.8, a site owner must open the ERP page once and click **Set up ERP lists** again, because the asset lists are new. All existing data is kept. Setup adds **ERP Asset Depreciation Schedule** and **ERP Asset Maintenance**, new columns in **ERP Fixed Assets**, the **ERP Assets** group, and its read access to suppliers. Then add the people who keep the asset register (admin, workshop or fleet staff) to **ERP Assets**. ERP Finance already has full access to assets. Assets entered earlier under Finance get their depreciation schedule the first time they are opened.

> **Updating from version 2.6:** after uploading 2.7, a site owner must open the ERP page once and click **Set up ERP lists** again, because the Production lists are new. All existing data is kept. Setup adds the production lists, the **ERP Production** group, its access to the stock lists, and the numbers BOM-… and MFG-…. Then add your workshop supervisors to **ERP Production**.

> **Updating from version 2.5:** after uploading 2.6, a site owner must open the ERP page once and click **Set up ERP lists** again, because the Service lists are new. All existing data is kept. Setup adds the service lists, the **ERP Service** group, its access to Sales Invoices, and the numbers LFT-…, AMC-…, CALL-… and PM-…. Then add your service engineers, technicians and call-centre staff to **ERP Service**, and enter your lifts in **Lift Service → Lift Register**.

> **Updating from version 2.4:** after uploading 2.5, a site owner must open the ERP page once. It shows the setup screen again, because the Projects lists are new. Click **Set up ERP lists**: all existing data is kept, and the new lists, the **ERP Projects** group, the lift project categories, the company settings row and the project numbers (PROJ-…, EST-…, PQ-…) are added, and the staff directory is filled from the employee list. Then add your project managers and site engineers to **ERP Projects**, and set the food and accommodation rates in **Settings → Company Settings**.

## 4. Give people access

Go to **Site settings → People and groups** and add people to one of these groups:

| Group | Can use |
|---|---|
| **ERP HR Managers** | All of HR, including payroll, salary, expenses and final settlement, and visa tracking with the contract salary |
| **ERP HR Staff** | Employees, org chart, attendance, leave and visa tracking (without the contract salary). No payroll or salary |
| **ERP Purchase** | Suppliers, RFQs, purchase requests and orders (including approval), goods receipts, supplier invoices and payments; products. Stock and warehouses read-only |
| **ERP Stores** | Products, warehouses, stock movements, issue slips, goods receipts. The other purchase screens and Production read-only |
| **ERP Finance** | All of Finance: chart of accounts, journal entries, cash & bank, vouchers, fixed expenses, financial reports; supplier invoices and payments (Accounts Payable); sales invoices and customer receipts (Accounts Receivable). Asset Management in full (posting depreciation and disposals). Expenses in full: approve and post, pay, void, the monthly reports (P&L, Balance Sheet, project profitability) and the expense classes. Projects, Production and Lift Service read-only; may raise the invoices for maintenance contract periods and chargeable calls. Purchase orders, receipts, suppliers, products, customers and sales orders read-only. No HR or payroll |
| **ERP Sales** | Customers, CRM leads, quotations, sales orders, sales invoices and customer receipts. Can pick products on quotation and order lines. No purchase, stock, finance or HR |
| **ERP Projects** | Projects: estimation, quotations, activation, installation stages, manpower allocation, expenses, progress logs, cost control, invoices (progress claims), closure, reports. Enters and submits expenses (like ERP Expenses). Sees each employee's daily cost rate, not salaries. No HR, purchase, sales or finance |
| **ERP Production** | Bills of materials and production orders: start (issues materials from stock), complete (finished goods into stock), cancel. Picks products and warehouses. No purchase, stock, sales, finance or HR screens |
| **ERP Expenses** | Enter expenses with their class and category, link them to employees and projects, attach the invoice number, and submit them to Finance. Sees only the expenses they entered. Sees the expense classes. Cannot approve, post or pay, and no reports, ledger or other module |
| **ERP Assets** | Asset register: add and edit assets, log maintenance; sees the depreciation schedule and report. Picks suppliers. Cannot post depreciation, dispose or delete assets (Finance does), and no other module |
| **ERP Service** | Lift register, maintenance contracts (create, activate, renew, cancel), maintenance visits and checklists, breakdown calls, inspections, and raising invoices for contract periods and chargeable calls. Picks customers, products and technicians (names only). No HR, purchase, stock, finance or sales screens |
| **ERP Logistics** | Shipments (imports and exports), status updates and shipping lines. Can pick customers and products on a shipment. No purchase, sales, stock, finance or HR |
| Site owners | Everything, plus Company Settings, setup and deleting draft documents (requests, orders, receipts, issue slips) |

A person can be in more than one group and gets the access of each.

Anyone else sees "You don't have access to the ERP yet".

## Good to know

- **Paying a payroll period** marks it *paid* and posts a journal entry: salary expense accounts 6110–6150 debit, Accrued Salaries (2131) credit. Additional earnings are booked as other allowances so the entry balances.
- **Search** finds employees, suppliers, products, purchase orders, customers, sales orders, shipments, production orders, assets, lifts and breakdown calls, each only for people who may see them. Seller Management isn't migrated yet.
- **Supplier invoices and payments** update the invoice, order and supplier balances, as in the server version. Like the server version, they don't post journal entries or change bank balances: use a payment voucher in Cash & Bank for the bank side. Tax on supplier invoices is 0.
- **Sales invoices and customer receipts** update invoice, order and customer balances. Like the server version, they don't post journal entries: record the cash side with a receipt voucher in Cash & Bank. Tax on sales lines uses the tax % typed on the line.
- **Installation stages** (Project Management → Stages). Activating a project (accepting its quotation and converting it) adds the standard lift stages:
  | Stage | Progress weight | Billing |
  |---|---|---|
  | Order confirmation & advance payment | 0% | 30% |
  | Site survey, shaft & pit measurement | 5% | |
  | Layout drawings approved by customer | 5% | |
  | Material delivered to site | 15% | 40% |
  | Brackets & guide rails installed | 15% | |
  | Machine, car & counterweight installed | 20% | |
  | Landing & car doors installed | 15% | |
  | Controller & electrical wiring | 10% | |
  | Testing & commissioning | 10% | 20% |
  | Third-party inspection & certificate | 5% | |
  | Handover to customer | 0% | 10% |

  Stages can be renamed, re-weighted, added or deleted per project (escalators, modernisation…). Completing a stage moves the project's progress to the sum of the completed weights, and a completed stage with billing gets an **Invoice** button that raises the progress claim (Invoices tab). Weights and billing cannot pass 100%, and an invoiced stage keeps its billing %. Stages past their planned date show in red.
- **Production** (menu **Production → Production Orders / Bill of Materials**):
  - A **BOM** says what one batch of a product is made of: the output quantity (for example 10 rail brackets), and each component with its quantity and scrap %. Its cost per unit uses the components' cost prices. A product can have several versions; new BOMs are active, and an old version can be made obsolete.
  - A **production order** picks the product, the quantity, the warehouse and (optionally) a BOM; with none chosen it uses the latest active version. The materials needed (scrap included) are listed with the stock available; any shortage shows in red.
  - Status moves forward: draft → released → in progress → completed, or cancelled. **In progress** takes the materials out of the warehouse at their average cost; it is refused when there isn't enough stock. **Completed** asks for the good and rejected quantities, the finish date and any labour and overhead, and puts the good quantity into the warehouse at cost = (materials + labour + overhead) ÷ good quantity. **Cancelling** an order in progress puts its materials back.
  - Every material issue and finished-goods receipt shows in **Stock Movements** with the order number.
  - **Rules corrected compared with the server version:** the server only changed the order's status: it never took materials out of stock or put finished goods in, "Use default BOM" picked nothing, and any status could follow any other.
- **Asset Management** (menu **Asset Management**):
  - **Register** an asset with its category, purchase date, cost, salvage value, useful life and method, plus location, department, person responsible, serial / plate number, supplier, purchase reference and warranty. Asset numbers are FA-00001, FA-00002, …
  - The **depreciation schedule** is built straight away, one line per month from the month after purchase. **Straight line** spreads (cost − salvage) evenly; **declining balance** uses the annual rate (2 ÷ life if left empty, for example 50% for 4 years) and switches to straight line when that is higher, so the asset reaches its salvage value at the end of its life. Changing cost, salvage, life or method rebuilds the months not yet posted from the current book value.
  - **Posting depreciation** (Finance) writes a journal entry: debit the depreciation expense, credit accumulated depreciation, using the accounts of the category: Land & Building 6510 / 1221, Furniture & Office Equipment 6520 / 1222, Computer, IT & Communication 6530 / 1223, Vehicles 6540 / 1224, everything else (machinery, tools, electrical) 6550 / 1225. Months are posted in order: posting a month also posts any earlier month not yet posted, and a month that hasn't started can't be posted. **Run Depreciation** posts all active assets up to the chosen month in one journal entry; run it once a month. When the last month is posted the asset becomes *Fully Depreciated*.
  - **Dispose** (Finance) records the date, sale amount and reason, and posts: Cash in Hand (1112) for the sale amount, the asset's cost and accumulated depreciation taken out, and the difference to Miscellaneous Income (4240, gain) or Miscellaneous Expenses (6660, loss). Months not yet posted are dropped. If the buyer pays by bank, move it from Cash in Hand with a voucher.
  - **Maintenance log** per asset: preventive, corrective, inspection or calibration, with cost, vendor and next due date. The cost is for the record; pay the vendor through Purchase or Cash & Bank.
  - An asset with nothing posted can be deleted (Finance); after that, dispose of it instead.
  - **Rules corrected compared with the server version:** the server never posted depreciation to the ledger, the Post buttons under *Depreciation Schedule* did nothing, months could be posted out of order or in the future, disposal booked nothing, the maintenance log had no table behind it, and the depreciation report came back empty.
- **Expenses** (menu **Expenses**, SharePoint version only):
  - **Classes:** 1 Assets (vehicles, reusable tools, equipment, computers, customer receivables, supplier advances), 2 Liabilities (supplier outstanding, employee payable, VAT, corporate tax, loans, credit card dues), 3 Direct Project Costs (outsourced manpower, project-specific tools, project transportation, consumables), 4 Employee Expenses (visa, salary, insurance, uniforms, food, accommodation), 5 HSE & Safety (PPE, safety shoes, helmets, harnesses, safety training, certifications), 6 Technical Training (product, manufacturer, technical certifications), 7 Vehicle Expenses (fuel, repairs, maintenance, Salik, parking), 8 Administrative Expenses (rent, internet, utilities, stationery, software). **Expense Classes** lists every sub-category with its ledger account; Finance can add sub-categories, change the account, VAT and required links, or retire one. The account must suit the class: assets an asset account, liabilities a liability account, direct project costs a 55xx account, overheads a 6xxx account.
  - **Entering an expense:** date (not in the future), class and category, description, amount before VAT, VAT (5%, or none for exempt items such as visas, salaries, Salik and accommodation), supplier or payee, invoice number, employee, project and how it was paid: cash, petty cash, bank, company credit card, on credit (supplier to be paid later) or paid by an employee (to reimburse). Direct project costs need a project; visa, salary and insurance need the employee; customer receivables need the customer; supplier advances need the supplier. Payments of liabilities, receivables and advances must be paid (not on credit).
  - **Approval (maker-checker):** staff **save a draft** or **submit**; Finance **approves & posts** or **sends it back** with a reason. A draft or sent-back expense can be edited or deleted; once submitted it is locked, and once posted it can only be voided.
  - **Posting** writes a journal entry (accrual basis): debit the category's account with the amount before VAT, debit VAT Recoverable (1161) with the VAT, credit the payment side: Petty Cash 1111, Cash in Hand 1112, the bank account (and a bank transaction), Credit Card Payable 2170, Accounts Payable 2110 (on credit) or Employee Reimbursements Payable 2134 (paid by an employee). So a direct project cost goes to cost of revenue, an overhead to operating expenses, an asset to the balance sheet and a liability payment reduces the liability. An asset class item can be added to the **Asset Register** on posting (with its useful life), so it is depreciated there. Nothing can be posted into a closed fiscal period.
  - **Payments:** expenses on credit or paid by an employee stay *unpaid* until Finance records a payment (cash, petty cash, bank or card; part payments allowed): debit the payable, credit the cash or bank account.
  - **Void** (Finance) reverses the journal entries of the expense and its payments with new entries dated today (nothing is deleted), reverses bank transactions, and removes the asset added to the register if it has no depreciation posted. The reason is recorded.
  - **Duplicates:** the same invoice number from the same supplier or payee is refused. An expense to the same payee for the same total within 3 days, or an invoice number already in Purchase (supplier invoices) or in the project's site expenses, is stopped as a possible duplicate until a reason is given; the reason is kept on the expense.
  - **Audit trail:** each expense shows who created, submitted, posted, sent back, paid or voided it and when, with the reasons, its journal entries and payments. Changes are also written to the ERP audit log.
  - **Outstanding & Dues:** unpaid expenses with ageing (current, 1–30, 31–60, 61–90, over 90 days), what is owed to suppliers and to employees, the balances of every liability account in the ledger (payables, VAT, corporate tax, loans, credit card) and open supplier invoices from Purchase.
  - **P&L / Balance Sheet:** *Monthly expenses* (each class by month, open a class for its categories; direct project costs and company overheads kept apart; by project and by employee). *Profit & Loss* for a month and the year to date from all posted journal entries: revenue, cost of sales, direct project costs, gross profit, overheads grouped by class (plus selling, depreciation and finance costs), operating profit, corporate tax and net profit. *Balance Sheet* at the month end, with the year's profit not yet closed, and a check that it balances. *Project profitability*: per project, contract value, invoiced, classified direct costs + manpower + site expenses, gross profit and margin, overheads charged to the project, contribution and budget used.
  - Site expenses recorded inside **Projects** are counted in project profitability but are not posted to the ledger; to have them in the P&L, enter them under Expenses as Direct Project Costs instead (the duplicate check warns when the same invoice is in both).
- **Lift Service** (menu **Lift Service**, SharePoint version only):
  - **Lift Register:** every lift and escalator with its customer, building, specification, handover date and warranty (12 months from handover unless another date is typed). Each lift shows its cover (contract, warranty or none), certificate status, last service and open calls, and its full history.
  - **Maintenance Contracts:** comprehensive (parts included) or non-comprehensive (labour only), visits per year, contract value, VAT, billing frequency (monthly, quarterly, half-yearly or yearly, in advance) and response times. **Activate** schedules the maintenance visits for every lift (12 a year = monthly) and the billing periods (the value split evenly). A lift can only be under one active contract at a time. **Renew** drafts next year's contract with the same lifts and an optional price increase. **Cancel** cancels the future visits and billing. Contracts within 60 days of their end show on the dashboard.
  - **Billing:** each billing period has an **Invoice** button (also **Billing due** for all contracts). It raises a posted sales invoice for the customer, with VAT and the customer's payment terms, so it appears in Sales Invoices and Finance → Accounts Receivable.
  - **Maintenance Visits:** month by month, with overdue visits in red. Assign a technician, **Complete** with the checklist (18 lift items or 14 escalator items, each OK / Attention / N/A; an item needing attention needs a remark), findings, recommendations, parts and the customer's sign-off, or mark **Missed**.
  - **Breakdown Calls:** log the call against the lift; *passengers trapped* makes it an emergency. Response targets: emergency = the contract's emergency time (60 min if none), high = the contract's urgent time (4 h if none), normal 24 h, low 72 h. A stopped lift goes out of service until the call is resolved. Cover is worked out from the date: warranty, comprehensive contract (nothing charged), non-comprehensive contract (parts charged) or no cover (labour and parts charged). Flow: assign → technician on site (response time and on-time recorded) → resolve (cause, action, parts) → close with the customer's sign-off. A chargeable call has an **Invoice** button.
  - **Inspections:** record each third-party inspection; the certificate is valid one year unless another date is typed. Certificates expiring within 30 days, expired or failed are listed.
  - **Parts** used on visits and calls are recorded for the history and the invoice; they don't change stock. Issue the stock with an **Issue Slip** in Inventory.
  - Technicians are picked from the **ERP Staff Directory** (names only).
- **Project manpower cost** uses each employee's daily cost rate = monthly gross (basic + allowances) ÷ 26, as in the server version: allocation cost = daily rate ÷ 8 × (hours + overtime × 1.5). The rate is kept in the **ERP Staff Directory** list, which the ERP updates whenever an employee is saved.
- **Project invoices** are progress claims on the project, as in the server version; they are not posted to Accounts Receivable. Record the receipt in Cash & Bank when the customer pays.
- **Visa Tracking** (menu **Human Resources → Visa Tracking**, SharePoint version only):
  - One record per person brought on the company visa, laid out like the HR tracking sheet: Date / Year, SL, Name, Passport, Nationality, Job, Basic-Contract, Allowance-Contract, Status, then the steps: Cancellation Document, JIZOKU Offer, MOHRE Offer, Labour Fee, Entry Permit, Workman Compensation, Air Ticket, Entry Date, Welcome Kit, Advance, Medical, MOHRE Training, ILOE, EID Biometric, Contract Submission, EID Status, Safety Induction-JIZOKU and Medical Insurance.
  - The **SL** number restarts at 1 every year (by the record's date); each record also gets a file number VT-00001, VT-00002, …
  - **Each step** is pending, in progress, done or N/A, with its date. Steps with a cost (labour fee, entry permit, workman compensation, air ticket, advance, medical, ILOE, medical insurance) take the amount; MOHRE offer, entry permit, EID and medical insurance take their reference number; every step can have a note. Click a cell in the table to update one step, or click the name to edit the whole record with all its steps (handy for typing in records from the old sheet). A step marked done without a date gets today's date; done dates cannot be in the future.
  - **New visa or transfer:** a new visa (from abroad) has no cancellation document, so that step starts as N/A; a transfer from another UAE employer needs it.
  - **Status:** a record completes by itself when every step is done or N/A, and goes back to in progress if a step is reopened. *On hold* and *Cancelled* are set by hand with a reason. A passport can only have one open record (a cancelled one doesn't count).
  - **Warnings:** an entry permit is valid 60 days: when it has been issued and there is no entry date, the record is flagged from 15 days before it expires, and shows as expired after.
  - The top of the screen counts records in progress, awaiting entry, waiting for the Emirates ID, with warnings, on hold and completed, and the total visa costs; *Open records waiting on* shows how many open records are waiting on each step (click one to list them). Filter by year, status and a search on name, passport, nationality, job or EID number.
  - **Excel** downloads the list as it is filtered, with the same columns as the sheet (a CSV file that opens in Excel).
  - Link a record to an employee to fill in the name, passport, nationality and job (and the contract salary for HR Managers). When the Emirates ID is received with its number and the employee has none yet, the number is copied to the employee.
  - The **contract salary** is kept in a separate list that only ERP HR Managers and site owners can open: ERP HR Staff see and work the records without the salary columns.
- **Fixed Expenses** shows employee salaries only to people who may see payroll (site owners, ERP HR Managers). For ERP Finance the salary figures show 0.
- **"Raised by" / "Issued to" lists:** HR users see employees. Purchase and Stores users see the people who have opened the ERP, because the employee list contains salaries.
- **Rules corrected compared with the server version:**
  - Rejecting goods in a later quality check now takes them out of stock.
  - Deleting a goods receipt also takes its goods out of stock.
  - A part payment no longer marks an invoice as paid.
  - Supplier and issue-slip numbers no longer repeat.
  - Stock Balances shows its data.
  - Reports count posted entries only (the server also added draft lines), and a reversed entry is cancelled by its reversal instead of being counted twice.
  - Contra accounts (accumulated depreciation, sales and purchase returns) reduce their section.
  - The balance sheet shows the profit not yet closed to retained earnings, so it balances.
  - Approving a voucher with a bank account also records the bank transaction, so Transactions and the cash flow show it.
  - Overdue fixed-expense payments show as overdue when their due date passes.
  - Editing an account keeps its active status.
  - Sales orders and quotations include the tax % shown on their lines in the total.
  - A customer receipt with no invoices chosen pays the oldest open invoices first, so invoices become *partial* or *paid* (the server left them open).
  - An invoice raised from a sales order with no amount takes the order's amount not invoiced yet; its due date follows the customer's payment terms.
  - Open invoices past their due date show as *overdue*.
  - Editing a customer or a lead keeps the fields the form did not send.
  - Changing a shipment's status keeps the departure and arrival dates already recorded (the server cleared them). Moving to *in transit* records today as the departure date, and *arrived* records today as the arrival date, unless dates were given.
  - Shipment lines keep the unit, gross weight and volume typed on the screen.
  - An approved project estimation cannot be changed through any screen (the server only blocked some of them).
  - Editing a project keeps the fields the form did not send.
  - Cost Control opens the project chosen in the project list (it sometimes showed another project).
- Salary, compensation, expense and cost screens need payroll access, so HR Staff can't see them.
- Lists keep working past 5,000 items: filters only use indexed columns.
- The web part loads a script of about 3 MB the first time; after that the browser caches it.
- Don't edit the `ERP …` lists by hand unless you know the columns. The ERP keeps related lists in step.

## Build the package yourself

Needs Node.js 22 LTS.

```powershell
cd frontend
npm install
npm run build:sharepoint   # builds the ERP into sharepoint-webpart/src/webparts/rspEximErp/erp/erp-app.js
npm run test:sharepoint    # tests of the SharePoint data layer and the module rules
cd ..\sharepoint-webpart
npm install
npm run build
```

The package is written to `sharepoint/solution/rsp-exim-erp-sharepoint.sppkg`.

`npm run build:sharepoint` also writes `frontend/build-sharepoint/preview.html`. Open it in a browser to try the ERP with sample data, without SharePoint. Add `?as=staff`, `?as=purchase`, `?as=stores`, `?as=finance`, `?as=sales`, `?as=logistics`, `?as=projects` or `?as=none` to the address to see other roles.

To release a change, raise `"version"` in `config/package-solution.json` (for example to `2.5.1.0`). Then build and upload the new `.sppkg`.
