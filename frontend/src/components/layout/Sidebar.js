import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  LayoutDashboard, Users, DollarSign, ShoppingCart, Package,
  Truck, Warehouse, Factory, Handshake, Ship, PieChart,
  Settings, ChevronDown, ChevronRight, Building2,
  User, Clock, CalendarOff, Banknote, BookOpen, FileText,
  TrendingDown, TrendingUp, Landmark, BarChart2, Target,
  FileSearch, ClipboardList, Receipt, UserCheck, FileInput,
  ShoppingBag, PackageCheck, Box, Layers, Building,
  Download, Upload, ClipboardCheck, List, Database,
  UserCog, ShieldCheck, BarChart, LayoutGrid,
  Network, GitBranch, Briefcase, Calculator, Zap, Lock, HardHat,
  Wrench, ArrowUpDown, PhoneCall, CalendarCheck, BadgeCheck, Plane,
  PanelLeftClose, PanelLeftOpen, LogOut
} from 'lucide-react';

const iconMap = {
  LayoutDashboard, Users, DollarSign, ShoppingCart, Package,
  Truck, Warehouse, Factory, Handshake, Ship, PieChart, Settings,
  User, Clock, CalendarOff, Banknote, BookOpen, FileText,
  TrendingDown, TrendingUp, Landmark, BarChart2, Target,
  FileSearch, ClipboardList, Receipt, UserCheck, FileInput,
  ShoppingBag, PackageCheck, Box, Layers, Building, Building2,
  Download, Upload, ClipboardCheck, List, Database,
  UserCog, ShieldCheck, BarChart, LayoutGrid,
  Network, GitBranch, Briefcase, Calculator, Zap, Lock, HardHat,
  Wrench, ArrowUpDown, PhoneCall, CalendarCheck, BadgeCheck, Plane,
  LogOut
};

const menuItems = [
  { type: 'section', label: 'Overview' },
  { code: 'DASHBOARD', label: 'Dashboard',           icon: 'LayoutDashboard', path: '/dashboard' },
  { code: 'REPORTS',   label: 'Management Dashboard',icon: 'BarChart',        path: '/management' },

  { type: 'section', label: 'Operations' },
  {
    code: 'PURCHASE', label: 'Purchase', icon: 'Package',
    children: [
      { code: 'SUPPLIER', label: 'Suppliers',         icon: 'Truck',        path: '/suppliers' },
      { code: 'PUR_REQ',  label: 'RFQ',               icon: 'FileSearch',   path: '/purchase/rfq' },
      { code: 'PUR_REQ',  label: 'Purchase Requests', icon: 'FileInput',    path: '/purchase/requests' },
      { code: 'PUR_PO',   label: 'Purchase Orders',   icon: 'ShoppingBag',  path: '/purchase/orders' },
      { code: 'PUR_INV',  label: 'GRN & Invoice',     icon: 'Receipt',      path: '/purchase/invoices' },
    ]
  },
  {
    code: 'INVENTORY', label: 'Inventory', icon: 'Warehouse',
    children: [
      { code: 'INV_PROD', label: 'Products',       icon: 'Box',      path: '/inventory/products' },
      { code: 'INV_STK',  label: 'Stock Movements',icon: 'Layers',   path: '/inventory/stock' },
      { code: 'INV_STK',  label: 'Stock Balances', icon: 'Database', path: '/inventory/stock-balances' },
      { code: 'INV_WHSE', label: 'Warehouses',     icon: 'Building', path: '/inventory/warehouses' },
    ]
  },
  {
    code: 'PRODUCTION', label: 'Production', icon: 'Factory',
    children: [
      { code: 'PROD_ORD', label: 'Production Orders', icon: 'ClipboardCheck', path: '/production/orders' },
      { code: 'PROD_BOM', label: 'Bill of Materials',  icon: 'List',           path: '/production/bom' },
      { code: 'PROJ_EST', label: 'Project Management', icon: 'HardHat',        path: '/project' },
    ]
  },
  {
    code: 'SALES', label: 'Sales', icon: 'ShoppingCart',
    children: [
      { code: 'SALES_CUST', label: 'Customers',    icon: 'UserCheck',   path: '/sales/customers' },
      { code: 'SALES_CRM',  label: 'CRM / Leads',  icon: 'Target',      path: '/sales/crm' },
      { code: 'SALES_QT',   label: 'Quotations',   icon: 'FileSearch',  path: '/sales/quotations' },
      { code: 'SALES_SO',   label: 'Sales Orders', icon: 'ClipboardList',path: '/sales/orders' },
      { code: 'SALES_INV',  label: 'Sales Invoices',icon: 'Receipt',    path: '/sales/invoices' },
    ]
  },
  {
    code: 'LOGISTICS', label: 'Logistics', icon: 'Ship',
    children: [
      { code: 'LOG_IMP', label: 'All Shipments', icon: 'Ship', path: '/logistics/shipments' },
    ]
  },
  {
    // Lift after-sales service: only in the SharePoint version
    code: 'SERVICE', label: 'Lift Service', icon: 'Wrench', sharePointOnly: true,
    children: [
      { code: 'SERVICE',  label: 'Service Dashboard',     icon: 'LayoutDashboard', path: '/service/dashboard' },
      { code: 'SRV_CALL', label: 'Breakdown Calls',       icon: 'PhoneCall',       path: '/service/calls' },
      { code: 'SRV_PM',   label: 'Maintenance Visits',    icon: 'CalendarCheck',   path: '/service/visits' },
      { code: 'SRV_AMC',  label: 'Maintenance Contracts', icon: 'FileText',        path: '/service/contracts' },
      { code: 'SRV_LIFT', label: 'Lift Register',         icon: 'ArrowUpDown',     path: '/service/lifts' },
      { code: 'SRV_INSP', label: 'Inspections',           icon: 'BadgeCheck',      path: '/service/inspections' },
    ]
  },

  { type: 'section', label: 'People & Finance' },
  {
    code: 'HR', label: 'Human Resources', icon: 'Users',
    children: [
      { code: 'HR_EMP',   label: 'Employees',         icon: 'User',        path: '/hr/employees' },
      { code: 'HR_ORG',   label: 'Org Structure',      icon: 'Network',     path: '/hr/org-structure' },
      { code: 'HR_ORG',   label: 'Organization Chart', icon: 'GitBranch',   path: '/hr/org-chart' },
      { code: 'HR_ATT',   label: 'Attendance',         icon: 'Clock',       path: '/hr/attendance' },
      { code: 'HR_LEAVE', label: 'Leave Management',   icon: 'CalendarOff', path: '/hr/leave' },
      { code: 'HR_VISA',  label: 'Visa Tracking',      icon: 'Plane',       path: '/hr/visa-tracking' },
      { code: 'HR_PAY',   label: 'Payroll',            icon: 'Banknote',    path: '/hr/payroll' },
      { code: 'HR_PAY',   label: 'Final Settlement',   icon: 'LogOut',      path: '/hr/final-settlement' },
    ]
  },
  {
    code: 'FINANCE', label: 'Finance', icon: 'DollarSign',
    children: [
      { code: 'FIN_CASH', label: 'Cash & Bank',         icon: 'Landmark',     path: '/finance/cash-bank' },
      { code: 'FIN_JV',   label: 'Journal Entries',     icon: 'FileText',     path: '/finance/journal' },
      { code: 'FIN_AP',   label: 'Accounts Payable',    icon: 'TrendingDown', path: '/finance/payable' },
      { code: 'FIN_AR',   label: 'Accounts Receivable', icon: 'TrendingUp',   path: '/finance/receivable' },
      { code: 'FIN_FXE',  label: 'Fixed Expenses',      icon: 'Receipt',      path: '/finance/fixed-expenses' },
      { code: 'FIN_COA',  label: 'Chart of Accounts',   icon: 'BookOpen',     path: '/finance/accounts' },
      { code: 'FIN_RPT',  label: 'Financial Reports',   icon: 'BarChart2',    path: '/finance/reports' },
    ]
  },
  {
    // Expense classification: only in the SharePoint version
    code: 'EXPENSES', label: 'Expenses', icon: 'Receipt', sharePointOnly: true,
    children: [
      { code: 'EXP_ENTRY', label: 'Expense Entries',       icon: 'Receipt',      path: '/expenses' },
      { code: 'EXP_PAY',   label: 'Outstanding & Dues',    icon: 'TrendingDown', path: '/expenses/outstanding' },
      { code: 'EXP_RPT',   label: 'P&L / Balance Sheet',   icon: 'PieChart',     path: '/expenses/reports' },
      { code: 'EXP_CAT',   label: 'Expense Classes',       icon: 'BookOpen',     path: '/expenses/categories' },
    ]
  },
  { code: 'ASSET_REG', label: 'Asset Management', icon: 'Landmark', path: '/assets' },

  { type: 'section', label: 'Administration' },
  { code: 'SELLER', label: 'Seller Management', icon: 'Handshake', path: '/sellers' },
  {
    code: 'SETTINGS', label: 'Settings', icon: 'Settings',
    children: [
      { code: 'SETTINGS_USR',  label: 'Users',               icon: 'UserCog',    path: '/settings/users' },
      { code: 'SETTINGS_ROLE', label: 'Roles & Permissions',  icon: 'ShieldCheck',path: '/settings/roles',   superAdminOnly: true },
      { code: 'SETTINGS_COMP', label: 'Company Settings',     icon: 'Building2',  path: '/settings/company', superAdminOnly: true },
      { code: 'SETTINGS_MAST', label: 'Master Data',          icon: 'Database',   path: '/settings/master' },
    ]
  },
];

const NavIcon = ({ name, size = 16 }) => {
  const Icon = iconMap[name];
  return Icon ? <Icon size={size} /> : null;
};

const CollapsedTooltip = ({ label }) => (
  <div style={{
    position: 'absolute',
    left: 'calc(100% + 10px)',
    top: '50%',
    transform: 'translateY(-50%)',
    background: 'rgba(13,21,38,0.95)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    color: 'rgba(255,255,255,0.92)',
    padding: '5px 12px',
    borderRadius: '8px',
    fontSize: '12.5px',
    fontWeight: 600,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    zIndex: 200,
    boxShadow: '0 6px 24px rgba(0,0,0,0.4)',
    border: '1px solid rgba(255,255,255,0.08)',
  }}>
    {label}
    <div style={{
      position: 'absolute',
      left: -5, top: '50%',
      transform: 'translateY(-50%)',
      width: 0, height: 0,
      borderTop: '5px solid transparent',
      borderBottom: '5px solid transparent',
      borderRight: '5px solid rgba(13,21,38,0.95)',
    }} />
  </div>
);

const SectionLabel = ({ label }) => (
  <div style={{ padding: '14px 14px 5px', display: 'flex', alignItems: 'center', gap: 8 }}>
    <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.055)' }} />
    <span style={{
      fontSize: '9px', fontWeight: 700, letterSpacing: '0.13em',
      color: 'rgba(255,255,255,0.22)', textTransform: 'uppercase',
      whiteSpace: 'nowrap',
    }}>{label}</span>
    <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.055)' }} />
  </div>
);

const MenuItem = ({ item, hasPermission, isSuperAdmin, collapsed, onMobileClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(() => {
    if (item.children) return item.children.some(c => location.pathname.startsWith(c.path || ''));
    return false;
  });
  const [hovered, setHovered] = useState(false);

  if (item.type === 'section') {
    if (collapsed) return null;
    return <SectionLabel label={item.label} />;
  }

  if (item.superAdminOnly && !isSuperAdmin()) return null;
  if (!hasPermission(item.code, 'view') && !item.children) return null;

  if (!item.children) {
    return (
      <div style={{ position: 'relative' }}
        onMouseEnter={() => collapsed && setHovered(true)}
        onMouseLeave={() => setHovered(false)}>
        <NavLink
          to={item.path}
          className={({ isActive }) => `sidebar-nav-item${isActive ? ' active' : ''}`}
          style={collapsed ? { justifyContent: 'center', paddingLeft: 0, paddingRight: 0 } : {}}
          onClick={onMobileClose}
        >
          <NavIcon name={item.icon} size={16} />
          {!collapsed && <span>{item.label}</span>}
        </NavLink>
        {collapsed && hovered && <CollapsedTooltip label={item.label} />}
      </div>
    );
  }

  const visibleChildren = item.children.filter(c =>
    (!c.superAdminOnly || isSuperAdmin()) && hasPermission(c.code, 'view')
  );
  if (!visibleChildren.length) return null;

  const isAnyChildActive = visibleChildren.some(c => location.pathname.startsWith(c.path || ''));

  if (collapsed) {
    return (
      <div style={{ position: 'relative' }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}>
        <div
          className={`sidebar-nav-item${isAnyChildActive ? ' active' : ''}`}
          style={{ justifyContent: 'center', paddingLeft: 0, paddingRight: 0, cursor: 'pointer' }}
          onClick={() => visibleChildren[0]?.path && navigate(visibleChildren[0].path)}
        >
          <NavIcon name={item.icon} size={16} />
        </div>
        {hovered && <CollapsedTooltip label={item.label} />}
      </div>
    );
  }

  return (
    <div>
      <div
        className={`sidebar-nav-item${isAnyChildActive && !open ? ' active' : ''}`}
        onClick={() => setOpen(o => !o)}
        style={{ justifyContent: 'space-between', userSelect: 'none', cursor: 'pointer' }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <NavIcon name={item.icon} size={16} />
          <span>{item.label}</span>
        </span>
        <span style={{ opacity: 0.38, flexShrink: 0, display: 'flex', transition: 'transform 0.2s ease', transform: open ? 'rotate(0deg)' : 'rotate(-90deg)' }}>
          <ChevronDown size={13} />
        </span>
      </div>

      {open && (
        <div style={{ marginTop: '1px', marginBottom: '2px' }}>
          {visibleChildren.map((child, i) => (
            <NavLink
              key={`${child.code}-${i}`}
              to={child.path}
              // a parent path (/expenses) is active only on itself when its sub-pages are in the menu too
              end={item.children.some((c) => c.path?.startsWith(`${child.path}/`))}
              className={({ isActive }) => `sidebar-nav-item${isActive ? ' active' : ''}`}
              style={{ paddingLeft: '34px', fontSize: '12.5px', margin: '1px 8px' }}
              onClick={onMobileClose}
            >
              <NavIcon name={child.icon} size={13} />
              <span>{child.label}</span>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
};

// Hide section headings whose items are all hidden for this user
const canSee = (item, hasPermission, isSuperAdmin) => {
  if (item.superAdminOnly && !isSuperAdmin()) return false;
  if (item.children) return item.children.some((c) => (!c.superAdminOnly || isSuperAdmin()) && hasPermission(c.code, 'view'));
  return hasPermission(item.code, 'view');
};
const visibleMenu = (items, hasPermission, isSuperAdmin) => items.filter((item, i) => {
  if (item.type !== 'section') return true;
  for (let j = i + 1; j < items.length && items[j].type !== 'section'; j++) {
    if (canSee(items[j], hasPermission, isSuperAdmin)) return true;
  }
  return false;
});

export default function Sidebar({ mobileOpen, onClose, collapsed, onToggleCollapse }) {
  const { hasPermission, isSuperAdmin, user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    if (user?.isSharePoint) return; // signed in through SharePoint
    await logout(); navigate('/login');
  };

  return (
    <>
      {mobileOpen && (
        <div onClick={onClose}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 39, backdropFilter: 'blur(3px)' }} />
      )}

      <aside
        className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}
        style={{ width: collapsed ? 68 : 256 }}
      >
        {/* Logo */}
        <div className="sidebar-logo"
          style={collapsed ? { justifyContent: 'center', padding: 0 } : {}}>
          <div style={{
            width: 36, height: 36, flexShrink: 0,
            background: 'linear-gradient(135deg, #168447 0%, #22C55E 100%)',
            borderRadius: '10px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 2px 12px rgba(22,132,71,0.5), 0 0 0 1px rgba(52,211,153,0.2)',
            position: 'relative',
            overflow: 'hidden',
          }}>
            <div style={{
              position: 'absolute', top: 0, left: 0, right: 0, height: '50%',
              background: 'rgba(255,255,255,0.18)',
              borderRadius: '10px 10px 50% 50%',
            }} />
            <Building2 size={20} color="white" strokeWidth={1.8} style={{ position: 'relative', zIndex: 1 }} />
          </div>
          {!collapsed && (
            <div style={{ overflow: 'hidden' }}>
              <div style={{
                color: '#FFFFFF', fontWeight: 800, fontSize: '15px',
                lineHeight: 1.15, letterSpacing: '-0.01em', whiteSpace: 'nowrap',
              }}>
                RSP EXIM
              </div>
              <div style={{
                fontSize: '9.5px', letterSpacing: '0.12em', textTransform: 'uppercase',
                marginTop: 2, fontWeight: 600,
                background: 'linear-gradient(90deg, rgba(52,211,153,0.7), rgba(99,102,241,0.6))',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}>
                Enterprise ERP
              </div>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav style={{ padding: '6px 0 100px', flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
          {visibleMenu(menuItems.filter((m) => !m.sharePointOnly || user?.isSharePoint), hasPermission, isSuperAdmin).map((item, i) => (
            <MenuItem
              key={`${item.code || item.label}-${i}`}
              item={item}
              hasPermission={hasPermission}
              isSuperAdmin={isSuperAdmin}
              collapsed={collapsed}
              onMobileClose={onClose}
            />
          ))}
        </nav>

        {/* Bottom bar */}
        <div style={{
          position: 'absolute', bottom: 0, left: 0, right: 0,
          background: 'rgba(0,0,0,0.22)',
          borderTop: '1px solid rgba(255,255,255,0.055)',
          padding: collapsed ? '8px 0' : '8px 8px 10px',
          backdropFilter: 'blur(8px)',
        }}>
          {!collapsed && user && (
            <button
              onClick={handleLogout}
              title={user?.isSharePoint ? `${user?.email || ''} (signed in through SharePoint)` : 'Sign out'}
              style={{
                width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '9px',
                padding: '7px 8px', borderRadius: '8px', marginBottom: '4px',
                fontFamily: 'inherit', textAlign: 'left',
                transition: 'background 0.15s',
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.07)'}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}
            >
              <div style={{
                width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
                background: 'linear-gradient(135deg, #168447, #22C55E)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '11px', fontWeight: 700, color: 'white',
                boxShadow: '0 2px 8px rgba(22,132,71,0.4)',
              }}>
                {user?.firstName?.[0]}{user?.lastName?.[0]}
              </div>
              <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
                <div style={{
                  color: 'rgba(255,255,255,0.85)', fontSize: '12px', fontWeight: 600,
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {user?.firstName} {user?.lastName}
                </div>
                <div style={{
                  color: 'rgba(255,255,255,0.3)', fontSize: '10.5px',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {user?.roleName}
                </div>
              </div>
              {!user?.isSharePoint && <LogOut size={13} color="rgba(255,255,255,0.25)" style={{ flexShrink: 0 }} />}
            </button>
          )}

          <button
            onClick={onToggleCollapse}
            style={{
              width: '100%', background: 'none', border: 'none',
              color: 'rgba(255,255,255,0.25)',
              display: 'flex', alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'flex-end',
              padding: collapsed ? '5px 0' : '3px 6px',
              cursor: 'pointer', borderRadius: '7px',
              gap: 5, fontFamily: 'inherit',
              transition: 'color 0.15s, background 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.65)'; e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.25)'; e.currentTarget.style.background = 'none'; }}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed
              ? <PanelLeftOpen size={16} />
              : <><span style={{ fontSize: '11px', fontWeight: 500 }}>Collapse</span><PanelLeftClose size={15} /></>
            }
          </button>
        </div>
      </aside>
    </>
  );
}
