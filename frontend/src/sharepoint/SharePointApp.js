// The ERP as it runs inside SharePoint: HR & Payroll, Purchase and Inventory
// pages, with the data in SharePoint lists.
import React, { useEffect, useState } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from '../contexts/AuthContext';
import EmployeesPage from '../pages/hr/EmployeesPage';
import AttendancePage from '../pages/hr/AttendancePage';
import LeavePage from '../pages/hr/LeavePage';
import PayrollPage from '../pages/hr/PayrollPage';
import HarmonogramPage from '../pages/hr/HarmonogramPage';
import EmployeeProfilePage from '../pages/hr/EmployeeProfilePage';
import OrgStructurePage from '../pages/hr/OrgStructurePage';
import OrgChartPage from '../pages/hr/OrgChartPage';
import FinalSettlementPage from '../pages/hr/FinalSettlementPage';
import SuppliersPage from '../pages/purchase/SuppliersPage';
import PurchaseRFQPage from '../pages/purchase/PurchaseRFQPage';
import PurchaseRequestsPage from '../pages/purchase/PurchaseRequestsPage';
import PurchaseOrdersPage from '../pages/purchase/PurchaseOrdersPage';
import APInvoicesPage from '../pages/purchase/APInvoicesPage';
import ProductsPage from '../pages/inventory/ProductsPage';
import StockPage from '../pages/inventory/StockPage';
import StockBalancesPage from '../pages/inventory/StockBalancesPage';
import WarehousesPage from '../pages/inventory/WarehousesPage';
import ChartOfAccountsPage from '../pages/finance/ChartOfAccountsPage';
import JournalEntriesPage from '../pages/finance/JournalEntriesPage';
import CashBankPage from '../pages/finance/CashBankPage';
import FinancialReportsPage from '../pages/finance/FinancialReportsPage';
import FixedExpensesPage from '../pages/finance/FixedExpensesPage';
import CustomersPage from '../pages/sales/CustomersPage';
import CRMPage from '../pages/sales/CRMPage';
import SalesQuotationsPage from '../pages/sales/SalesQuotationsPage';
import SalesOrdersPage from '../pages/sales/SalesOrdersPage';
import SalesInvoicesPage from '../pages/sales/SalesInvoicesPage';
import ShipmentsPage from '../pages/logistics/ShipmentsPage';
import ProjectManagementPage from '../pages/project/ProjectManagementPage';
import CompanySettingsPage from '../pages/settings/CompanySettingsPage';
import ProductionPage from '../pages/production/ProductionPage';
import AssetPage from '../pages/assets/AssetPage';
import VisaTrackingPage from '../pages/hr/VisaTrackingPage';
import ExpensesPage from '../pages/expenses/ExpensesPage';
import OutstandingPage from '../pages/expenses/OutstandingPage';
import ExpenseReportsPage from '../pages/expenses/ExpenseReportsPage';
import ExpenseCategoriesPage from '../pages/expenses/ExpenseCategoriesPage';
import ServiceDashboardPage from '../pages/service/ServiceDashboardPage';
import LiftsPage from '../pages/service/LiftsPage';
import ContractsPage from '../pages/service/ContractsPage';
import VisitsPage from '../pages/service/VisitsPage';
import CallsPage from '../pages/service/CallsPage';
import InspectionsPage from '../pages/service/InspectionsPage';
import AppLayout from '../components/layout/AppLayout';
import { startRuntime, refreshSetup, getRuntime } from './runtime';
import { provision } from './provision';
import { GROUPS } from './schema';

const card = {
  maxWidth: 560, margin: '48px auto', background: 'white', borderRadius: 16, padding: '28px 32px',
  boxShadow: '0 10px 40px rgba(15,23,42,0.10)', border: '1px solid #e2e8f0', color: '#0f172a', lineHeight: 1.55,
};
const button = (disabled) => ({
  background: disabled ? '#94a3b8' : 'linear-gradient(135deg,#168447,#22C55E)', color: 'white', border: 0,
  borderRadius: 10, padding: '10px 18px', fontWeight: 600, fontSize: 14, cursor: disabled ? 'default' : 'pointer',
});

function Message({ title, children }) {
  return (
    <div style={card}>
      <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 10px' }}>{title}</h2>
      <div style={{ fontSize: 14, color: '#334155' }}>{children}</div>
    </div>
  );
}

export function SetupScreen({ onDone, again = false }) {
  const rt = getRuntime();
  const [state, setState] = useState({ running: false, percent: 0, message: '', error: null });
  if (!rt.user.isSiteOwner) {
    return (
      <Message title="The ERP is not set up on this site yet">
        A site owner needs to open this page once and click <b>Set up ERP lists</b>. After that, people in the
        ERP groups (<b>{GROUPS.managers}</b>, <b>{GROUPS.staff}</b>, <b>{GROUPS.purchase}</b>, <b>{GROUPS.stores}</b>, <b>{GROUPS.finance}</b>, <b>{GROUPS.sales}</b>, <b>{GROUPS.logistics}</b>, <b>{GROUPS.projects}</b>, <b>{GROUPS.service}</b>, <b>{GROUPS.production}</b>, <b>{GROUPS.assets}</b>, <b>{GROUPS.expenses}</b>) can use the ERP here.
      </Message>
    );
  }
  const run = async () => {
    setState({ running: true, percent: 0, message: 'Starting…', error: null });
    try {
      await provision(rt.sp, rt.store, ({ message, percent }) => setState((s) => ({ ...s, message, percent })));
      await refreshSetup();
      setState({ running: false, percent: 100, message: 'Done', error: null });
      onDone();
    } catch (e) {
      setState((s) => ({ ...s, running: false, error: e.message }));
    }
  };
  return (
    <Message title={again ? 'Update the ERP lists' : 'Set up the ERP on this SharePoint site'}>
      <p style={{ margin: '0 0 10px' }}>This creates, in this site:</p>
      <ul style={{ margin: '0 0 12px 18px', padding: 0 }}>
        <li>the ERP lists (employees, attendance, leave, payroll, …) and the <b>ERP Files</b> library</li>
        <li>SharePoint groups: <b>{GROUPS.managers}</b> (HR including payroll), <b>{GROUPS.staff}</b> (HR without payroll),
          {' '}<b>{GROUPS.purchase}</b> (purchasing), <b>{GROUPS.stores}</b> (stock and warehouses), <b>{GROUPS.finance}</b> (accounts), <b>{GROUPS.sales}</b> (customers and sales), <b>{GROUPS.logistics}</b> (shipments), <b>{GROUPS.projects}</b> (installation projects), <b>{GROUPS.service}</b> (lift maintenance and breakdowns), <b>{GROUPS.production}</b> (workshop), <b>{GROUPS.assets}</b> (fixed asset register) and <b>{GROUPS.expenses}</b> (expense entry)</li>
        <li>list permissions so each group only opens its own ERP data, and the site owners can open everything</li>
      </ul>
      <p style={{ margin: '0 0 16px' }}>It takes a few minutes and is safe to run again; existing data is kept.</p>
      {state.running || state.percent > 0 ? (
        <div style={{ margin: '0 0 14px' }}>
          <div style={{ height: 8, background: '#e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ width: `${state.percent}%`, height: '100%', background: '#22C55E', transition: 'width .3s' }} />
          </div>
          <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 6 }}>{state.message}</div>
        </div>
      ) : null}
      {state.error && <p style={{ color: '#b91c1c', fontSize: 13 }}>Setup stopped: {state.error}. You can click the button again to continue.</p>}
      <button type="button" style={button(state.running)} disabled={state.running} onClick={run}>
        {state.running ? 'Setting up…' : again ? 'Update ERP lists' : 'Set up ERP lists'}
      </button>
    </Message>
  );
}

function NoAccess({ user }) {
  return (
    <Message title="You don't have access to the ERP yet">
      You are signed in as <b>{user.email}</b>. Ask the site owner to add you to one of these groups in
      {' '}<i>Site settings → People and groups</i>, then reload this page:
      <ul style={{ margin: '8px 0 0 18px', padding: 0 }}>
        <li><b>{GROUPS.managers}</b>: HR &amp; Payroll, visa tracking with the contract salary</li>
        <li><b>{GROUPS.staff}</b>: HR without payroll; visa tracking without the contract salary</li>
        <li><b>{GROUPS.purchase}</b>: suppliers, purchase requests and orders, supplier invoices</li>
        <li><b>{GROUPS.stores}</b>: products, stock, warehouses, goods receipts</li>
        <li><b>{GROUPS.finance}</b>: accounts, journals, cash &amp; bank, fixed expenses, reports, supplier and sales invoices</li>
        <li><b>{GROUPS.sales}</b>: customers, CRM leads, quotations, sales orders, sales invoices and receipts</li>
        <li><b>{GROUPS.logistics}</b>: shipments (imports and exports) and shipping lines</li>
        <li><b>{GROUPS.projects}</b>: installation projects: estimation, quotations, manpower, stages, expenses, progress claims</li>
        <li><b>{GROUPS.production}</b>: workshop: bills of materials and production orders</li>
        <li><b>{GROUPS.service}</b>: lift register, maintenance contracts, maintenance visits, breakdown calls, inspections</li>
        <li><b>{GROUPS.assets}</b>: fixed asset register and asset maintenance (Finance also posts depreciation and disposals)</li>
        <li><b>{GROUPS.expenses}</b>: enter classified expenses and submit them; Finance approves, posts, pays and runs the P&amp;L and Balance Sheet</li>
      </ul>
    </Message>
  );
}

// [path, page, module the user needs]
// The Fixed Expenses page has no menu of its own; give it the ERP layout here
// Project Management has its own project list; inside the ERP menu it takes the height left below the top bar
const ProjectsWithMenu = () => (
  <AppLayout title="Project Management">
    <div className="erp-projects-host" style={{ height: 'calc(100vh - 150px)', minHeight: 520, width: '100%', minWidth: 0, contain: 'inline-size', overflow: 'hidden', borderRadius: 10, border: '1px solid #e2e8f0' }}>
      <style>{'.erp-projects-host > div { height: 100% !important; } .erp-projects-host > div > div:last-child { min-width: 0; overflow-x: auto; }'}</style>
      <ProjectManagementPage />
    </div>
  </AppLayout>
);
const FixedExpensesWithMenu = () => <AppLayout title="Fixed Expenses"><FixedExpensesPage /></AppLayout>;

const erpRoutes = [
  ['/hr/employees', EmployeesPage, 'HR_EMP'], ['/hr/employees/:id', EmployeeProfilePage, 'HR_EMP'],
  ['/hr/attendance', AttendancePage, 'HR_ATT'], ['/hr/leave', LeavePage, 'HR_LEAVE'], ['/hr/payroll', PayrollPage, 'HR_PAY'],
  ['/hr/harmonogram', HarmonogramPage, 'HR_EMP'], ['/hr/org-structure', OrgStructurePage, 'HR_ORG'],
  ['/hr/org-chart', OrgChartPage, 'HR_ORG'], ['/hr/final-settlement', FinalSettlementPage, 'HR_PAY'],
  ['/hr/visa-tracking', VisaTrackingPage, 'HR_VISA'],
  ['/suppliers', SuppliersPage, 'SUPPLIER'], ['/purchase/rfq', PurchaseRFQPage, 'PUR_REQ'],
  ['/purchase/requests', PurchaseRequestsPage, 'PUR_REQ'], ['/purchase/orders', PurchaseOrdersPage, 'PUR_PO'],
  ['/purchase/invoices', APInvoicesPage, 'PUR_INV'], ['/purchase/payments', APInvoicesPage, 'PUR_INV'],
  ['/inventory/products', ProductsPage, 'INV_PROD'], ['/inventory/stock', StockPage, 'INV_STK'],
  ['/inventory/movements', StockPage, 'INV_STK'], ['/inventory/stock-balances', StockBalancesPage, 'INV_STK'],
  ['/inventory/warehouses', WarehousesPage, 'INV_WHSE'],
  ['/finance/cash-bank', CashBankPage, 'FIN_CASH'], ['/finance/journal', JournalEntriesPage, 'FIN_JV'],
  ['/finance/payable', APInvoicesPage, 'FIN_AP'], ['/finance/fixed-expenses', FixedExpensesWithMenu, 'FIN_FXE'],
  ['/finance/accounts', ChartOfAccountsPage, 'FIN_COA'], ['/finance/reports', FinancialReportsPage, 'FIN_RPT'],
  ['/finance/receivable', SalesInvoicesPage, 'FIN_AR'],
  ['/sales/customers', CustomersPage, 'SALES_CUST'], ['/sales/crm', CRMPage, 'SALES_CRM'],
  ['/sales/quotations', SalesQuotationsPage, 'SALES_QT'], ['/sales/orders', SalesOrdersPage, 'SALES_SO'],
  ['/sales/invoices', SalesInvoicesPage, 'SALES_INV'],
  ['/logistics/shipments', ShipmentsPage, 'LOG_IMP'],
  ['/project', ProjectsWithMenu, 'PROJ_EST'],
  ['/production/orders', ProductionPage, 'PROD_ORD'], ['/production/bom', ProductionPage, 'PROD_BOM'],
  ['/assets', AssetPage, 'ASSET_REG'],
  ['/expenses', ExpensesPage, 'EXP_ENTRY'], ['/expenses/outstanding', OutstandingPage, 'EXP_PAY'],
  ['/expenses/reports', ExpenseReportsPage, 'EXP_RPT'], ['/expenses/categories', ExpenseCategoriesPage, 'EXP_CAT'],
  ['/service/dashboard', ServiceDashboardPage, 'SERVICE'], ['/service/calls', CallsPage, 'SRV_CALL'],
  ['/service/visits', VisitsPage, 'SRV_PM'], ['/service/contracts', ContractsPage, 'SRV_AMC'],
  ['/service/lifts', LiftsPage, 'SRV_LIFT'], ['/service/inspections', InspectionsPage, 'SRV_INSP'],
  ['/settings/company', CompanySettingsPage, 'SETTINGS_COMP'],
];

function ErpRoutes({ user }) {
  const allowed = erpRoutes.filter(([, , mod]) => user.permissions[mod]?.view);
  return (
    <Routes>
      {allowed.map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
      {user.isSiteOwner && <Route path="/erp-setup" element={<SetupScreen again onDone={() => { window.location.hash = '#/'; }} />} />}
      <Route path="*" element={<Navigate to={allowed[0]?.[0] || '/hr/employees'} replace />} />
    </Routes>
  );
}

export default function SharePointApp({ siteUrl, preview, previewUser, seedDemo }) {
  const [state, setState] = useState({ phase: 'loading' });

  useEffect(() => {
    let alive = true;
    startRuntime({ siteUrl, preview, previewUser, seedDemo })
      .then((rt) => alive && setState({ phase: rt.setup.ready ? 'ready' : 'setup', user: rt.user }))
      .catch((e) => alive && setState({ phase: 'error', error: e }));
    return () => { alive = false; };
  }, [siteUrl, preview, previewUser, seedDemo]);

  if (state.phase === 'loading') {
    return <div style={{ padding: 48, textAlign: 'center', color: '#64748b', fontSize: 14 }}>Loading the ERP…</div>;
  }
  if (state.phase === 'error') {
    return <Message title="The ERP could not start">{state.error?.message || String(state.error)}</Message>;
  }
  if (state.phase === 'setup') {
    return <SetupScreen onDone={() => setState((s) => ({ ...s, phase: 'ready' }))} />;
  }
  const { user } = state;
  if (!Object.keys(user.permissions).length) return <NoAccess user={user} />;
  return (
    <AuthProvider initialUser={user}>
      <HashRouter>
        <ErpRoutes user={user} />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: { fontSize: '13.5px', fontFamily: 'Inter, sans-serif', borderRadius: '10px', boxShadow: '0 4px 16px rgba(0,0,0,0.12)' },
            success: { iconTheme: { primary: '#15803d', secondary: 'white' } },
            error: { iconTheme: { primary: '#dc2626', secondary: 'white' } },
          }}
        />
      </HashRouter>
    </AuthProvider>
  );
}
