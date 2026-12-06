import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';

// Auth pages
import LoginPage from './pages/auth/LoginPage';
import ChangePasswordPage from './pages/auth/ChangePasswordPage';

// Dashboard
import DashboardPage from './pages/dashboard/DashboardPage';

// Finance – Phase 2
import ChartOfAccountsPage from './pages/finance/ChartOfAccountsPage';
import JournalEntriesPage from './pages/finance/JournalEntriesPage';
import CashBankPage from './pages/finance/CashBankPage';
import FinancialReportsPage from './pages/finance/FinancialReportsPage';

// Purchase & Suppliers – Phase 3
import SuppliersPage from './pages/purchase/SuppliersPage';
import PurchaseOrdersPage from './pages/purchase/PurchaseOrdersPage';
import PurchaseRequestsPage from './pages/purchase/PurchaseRequestsPage';
import APInvoicesPage from './pages/purchase/APInvoicesPage';
import PurchaseRFQPage from './pages/purchase/PurchaseRFQPage';

// Inventory & Warehouse – Phase 4
import ProductsPage from './pages/inventory/ProductsPage';
import WarehousesPage from './pages/inventory/WarehousesPage';
import StockPage from './pages/inventory/StockPage';
import StockBalancesPage from './pages/inventory/StockBalancesPage';

// Sales & CRM – Phase 5
import CustomersPage from './pages/sales/CustomersPage';
import CRMPage from './pages/sales/CRMPage';
import SalesQuotationsPage from './pages/sales/SalesQuotationsPage';
import SalesOrdersPage from './pages/sales/SalesOrdersPage';
import SalesInvoicesPage from './pages/sales/SalesInvoicesPage';

// Logistics – Phase 6
import ShipmentsPage from './pages/logistics/ShipmentsPage';

// Production – Phase 7
import ProductionPage from './pages/production/ProductionPage';

// HR & Payroll – Phase 8
import EmployeesPage from './pages/hr/EmployeesPage';
import AttendancePage from './pages/hr/AttendancePage';
import LeavePage from './pages/hr/LeavePage';
import PayrollPage from './pages/hr/PayrollPage';
import HarmonogramPage from './pages/hr/HarmonogramPage';
import EmployeeProfilePage from './pages/hr/EmployeeProfilePage';
import OrgStructurePage from './pages/hr/OrgStructurePage';
import OrgChartPage from './pages/hr/OrgChartPage';
import FinalSettlementPage from './pages/hr/FinalSettlementPage';

// Sellers – Phase 9
import SellersPage from './pages/sellers/SellersPage';

// Asset Management
import AssetPage from './pages/assets/AssetPage';

// Fixed Expenses
import FixedExpensesPage from './pages/finance/FixedExpensesPage';

// Project Management – Phase 11
import ProjectManagementPage from './pages/project/ProjectManagementPage';

// Management Dashboard – Phase 10
import ManagementDashboardPage from './pages/management/ManagementDashboardPage';

// Settings – Phase 1
import UsersPage from './pages/settings/UsersPage';
import RolesPage from './pages/settings/RolesPage';
import CompanySettingsPage from './pages/settings/CompanySettingsPage';

// Coming soon placeholder
import ComingSoonPage from './pages/ComingSoonPage';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
      <div className="spinner" style={{ width: '32px', height: '32px' }} />
    </div>
  );
  return user ? children : <Navigate to="/login" replace />;
};

const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/dashboard" replace /> : children;
};

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      {/* Core */}
      <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path="/change-password" element={<ProtectedRoute><ChangePasswordPage /></ProtectedRoute>} />

      {/* Finance – Phase 2 */}
      <Route path="/finance/accounts" element={<ProtectedRoute><ChartOfAccountsPage /></ProtectedRoute>} />
      <Route path="/finance/journal" element={<ProtectedRoute><JournalEntriesPage /></ProtectedRoute>} />
      <Route path="/finance/cash-bank" element={<ProtectedRoute><CashBankPage /></ProtectedRoute>} />
      <Route path="/finance/reports" element={<ProtectedRoute><FinancialReportsPage /></ProtectedRoute>} />
      <Route path="/finance/payable" element={<ProtectedRoute><APInvoicesPage /></ProtectedRoute>} />
      <Route path="/finance/receivable" element={<ProtectedRoute><SalesInvoicesPage /></ProtectedRoute>} />

      {/* Purchase & Suppliers – Phase 3 */}
      <Route path="/suppliers" element={<ProtectedRoute><SuppliersPage /></ProtectedRoute>} />
      <Route path="/purchase/orders" element={<ProtectedRoute><PurchaseOrdersPage /></ProtectedRoute>} />
      <Route path="/purchase/requests" element={<ProtectedRoute><PurchaseRequestsPage /></ProtectedRoute>} />
      <Route path="/purchase/invoices" element={<ProtectedRoute><APInvoicesPage /></ProtectedRoute>} />
      <Route path="/purchase/payments" element={<ProtectedRoute><APInvoicesPage /></ProtectedRoute>} />
      <Route path="/purchase/rfq" element={<ProtectedRoute><PurchaseRFQPage /></ProtectedRoute>} />

      {/* Inventory & Warehouse – Phase 4 */}
      <Route path="/inventory/products" element={<ProtectedRoute><ProductsPage /></ProtectedRoute>} />
      <Route path="/inventory/warehouses" element={<ProtectedRoute><WarehousesPage /></ProtectedRoute>} />
      <Route path="/inventory/stock" element={<ProtectedRoute><StockPage /></ProtectedRoute>} />
      <Route path="/inventory/movements" element={<ProtectedRoute><StockPage /></ProtectedRoute>} />
      <Route path="/inventory/stock-balances" element={<ProtectedRoute><StockBalancesPage /></ProtectedRoute>} />
      <Route path="/inventory" element={<Navigate to="/inventory/products" replace />} />

      {/* Sales & CRM – Phase 5 */}
      <Route path="/sales/customers" element={<ProtectedRoute><CustomersPage /></ProtectedRoute>} />
      <Route path="/sales/crm" element={<ProtectedRoute><CRMPage /></ProtectedRoute>} />
      <Route path="/sales/quotations" element={<ProtectedRoute><SalesQuotationsPage /></ProtectedRoute>} />
      <Route path="/sales/orders" element={<ProtectedRoute><SalesOrdersPage /></ProtectedRoute>} />
      <Route path="/sales/invoices" element={<ProtectedRoute><SalesInvoicesPage /></ProtectedRoute>} />
      <Route path="/sales" element={<Navigate to="/sales/orders" replace />} />

      {/* Logistics – Phase 6 */}
      <Route path="/logistics/shipments" element={<ProtectedRoute><ShipmentsPage /></ProtectedRoute>} />
      <Route path="/logistics" element={<Navigate to="/logistics/shipments" replace />} />

      {/* Production – Phase 7 */}
      <Route path="/production/orders" element={<ProtectedRoute><ProductionPage /></ProtectedRoute>} />
      <Route path="/production/bom" element={<ProtectedRoute><ProductionPage /></ProtectedRoute>} />
      <Route path="/production" element={<Navigate to="/production/orders" replace />} />

      {/* HR & Payroll – Phase 8 */}
      <Route path="/hr/employees" element={<ProtectedRoute><EmployeesPage /></ProtectedRoute>} />
      <Route path="/hr/employees/:id" element={<ProtectedRoute><EmployeeProfilePage /></ProtectedRoute>} />
      <Route path="/hr/attendance" element={<ProtectedRoute><AttendancePage /></ProtectedRoute>} />
      <Route path="/hr/leave" element={<ProtectedRoute><LeavePage /></ProtectedRoute>} />
      <Route path="/hr/payroll" element={<ProtectedRoute><PayrollPage /></ProtectedRoute>} />
      <Route path="/hr/harmonogram" element={<ProtectedRoute><HarmonogramPage /></ProtectedRoute>} />
      <Route path="/hr/org-structure" element={<ProtectedRoute><OrgStructurePage /></ProtectedRoute>} />
      <Route path="/hr/org-chart" element={<ProtectedRoute><OrgChartPage /></ProtectedRoute>} />
      <Route path="/hr/final-settlement" element={<ProtectedRoute><FinalSettlementPage /></ProtectedRoute>} />
      <Route path="/hr" element={<Navigate to="/hr/employees" replace />} />

      {/* Asset Management */}
      <Route path="/assets" element={<ProtectedRoute><AssetPage /></ProtectedRoute>} />

      {/* Fixed Expenses */}
      <Route path="/finance/fixed-expenses" element={<ProtectedRoute><FixedExpensesPage /></ProtectedRoute>} />

      {/* Project Management – Phase 11 */}
      <Route path="/project" element={<ProtectedRoute><ProjectManagementPage /></ProtectedRoute>} />
      <Route path="/project/*" element={<Navigate to="/project" replace />} />

      {/* Sellers – Phase 9 */}
      <Route path="/sellers" element={<ProtectedRoute><SellersPage /></ProtectedRoute>} />

      {/* Management Dashboard – Phase 10 */}
      <Route path="/management" element={<ProtectedRoute><ManagementDashboardPage /></ProtectedRoute>} />
      <Route path="/reports" element={<Navigate to="/management" replace />} />
      <Route path="/reports/*" element={<Navigate to="/management" replace />} />

      {/* Settings – Phase 1 */}
      <Route path="/settings/users" element={<ProtectedRoute><UsersPage /></ProtectedRoute>} />
      <Route path="/settings/roles" element={<ProtectedRoute><RolesPage /></ProtectedRoute>} />
      <Route path="/settings/company" element={<ProtectedRoute><CompanySettingsPage /></ProtectedRoute>} />
      <Route path="/settings/master" element={<ProtectedRoute><CompanySettingsPage /></ProtectedRoute>} />

      {/* 404 fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: { fontSize: '13.5px', fontFamily: 'Inter, sans-serif', borderRadius: '10px', boxShadow: '0 4px 16px rgba(0,0,0,0.12)' },
            success: { iconTheme: { primary: '#15803d', secondary: 'white' } },
            error: { iconTheme: { primary: '#dc2626', secondary: 'white' } },
          }}
        />
      </BrowserRouter>
    </AuthProvider>
  );
}
