import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  Menu, Bell, LogOut, User, Settings, ChevronDown, KeyRound,
  PanelLeftClose, PanelLeftOpen, ChevronRight,
  CheckCheck, Info, AlertTriangle, AlertCircle, Package, Search,
} from 'lucide-react';
import api from '../../api/axios';

const MODULE_MAP = [
  { prefix: '/dashboard',          module: 'Dashboard' },
  { prefix: '/management',         module: 'Management Dashboard' },
  { prefix: '/suppliers',          module: 'Purchase',  page: 'Suppliers' },
  { prefix: '/purchase/rfq',       module: 'Purchase',  page: 'RFQ' },
  { prefix: '/purchase/requests',  module: 'Purchase',  page: 'Purchase Requests' },
  { prefix: '/purchase/orders',    module: 'Purchase',  page: 'Purchase Orders' },
  { prefix: '/purchase/invoices',  module: 'Purchase',  page: 'GRN & Invoice' },
  { prefix: '/inventory/products', module: 'Inventory', page: 'Products' },
  { prefix: '/inventory/stock-balances', module: 'Inventory', page: 'Stock Balances' },
  { prefix: '/inventory/stock',    module: 'Inventory', page: 'Stock Movements' },
  { prefix: '/inventory/warehouses', module: 'Inventory', page: 'Warehouses' },
  { prefix: '/production/orders',  module: 'Production', page: 'Production Orders' },
  { prefix: '/production/bom',     module: 'Production', page: 'Bill of Materials' },
  { prefix: '/sales/customers',    module: 'Sales',     page: 'Customers' },
  { prefix: '/sales/crm',          module: 'Sales',     page: 'CRM / Leads' },
  { prefix: '/sales/quotations',   module: 'Sales',     page: 'Quotations' },
  { prefix: '/sales/orders',       module: 'Sales',     page: 'Sales Orders' },
  { prefix: '/sales/invoices',     module: 'Sales',     page: 'Sales Invoices' },
  { prefix: '/logistics',          module: 'Logistics', page: 'Shipments' },
  { prefix: '/hr/employees',       module: 'Human Resources', page: 'Employees' },
  { prefix: '/hr/org-structure',   module: 'Human Resources', page: 'Org Structure' },
  { prefix: '/hr/org-chart',       module: 'Human Resources', page: 'Org Chart' },
  { prefix: '/hr/attendance',      module: 'Human Resources', page: 'Attendance' },
  { prefix: '/hr/leave',           module: 'Human Resources', page: 'Leave Management' },
  { prefix: '/hr/payroll',         module: 'Human Resources', page: 'Payroll' },
  { prefix: '/hr/final-settlement', module: 'Human Resources', page: 'Final Settlement' },
  { prefix: '/finance/accounts',   module: 'Finance',   page: 'Chart of Accounts' },
  { prefix: '/finance/journal',    module: 'Finance',   page: 'Journal Entries' },
  { prefix: '/finance/payable',    module: 'Finance',   page: 'Accounts Payable' },
  { prefix: '/finance/receivable', module: 'Finance',   page: 'Accounts Receivable' },
  { prefix: '/finance/cash-bank',  module: 'Finance',   page: 'Cash & Bank' },
  { prefix: '/finance/reports',    module: 'Finance',   page: 'Financial Reports' },
  { prefix: '/project',            module: 'Project Management' },
  { prefix: '/sellers',            module: 'Seller Management' },
  { prefix: '/settings/users',     module: 'Settings',  page: 'Users' },
  { prefix: '/settings/roles',     module: 'Settings',  page: 'Roles & Permissions' },
  { prefix: '/settings/company',   module: 'Settings',  page: 'Company Settings' },
  { prefix: '/settings/master',    module: 'Settings',  page: 'Master Data' },
  { prefix: '/profile',            module: 'Profile' },
  { prefix: '/change-password',    module: 'Change Password' },
];

function useBreadcrumb(title) {
  const location = useLocation();
  const path = location.pathname;
  const match = MODULE_MAP.slice().reverse().find(m => path.startsWith(m.prefix));
  if (!match) return { module: null, page: title };
  if (match.page) return { module: match.module, page: match.page };
  return { module: match.module, page: null };
}

function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000);
  if (diff < 60)   return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

const TYPE_STYLES = {
  warning: { icon: AlertTriangle, color: '#d97706', bg: 'rgba(255,251,235,0.9)' },
  error:   { icon: AlertCircle,   color: '#dc2626', bg: 'rgba(254,242,242,0.9)' },
  stock:   { icon: Package,       color: '#0891b2', bg: 'rgba(236,254,255,0.9)' },
  info:    { icon: Info,          color: '#2563eb', bg: 'rgba(239,246,255,0.9)' },
};

function NotifIcon({ type }) {
  const s = TYPE_STYLES[type] || TYPE_STYLES.info;
  const Icon = s.icon;
  return (
    <div style={{
      width: 32, height: 32, borderRadius: '50%',
      background: s.bg, flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      border: '1px solid rgba(0,0,0,0.05)',
    }}>
      <Icon size={15} color={s.color} />
    </div>
  );
}

function NotificationPanel({ onClose }) {
  const [items, setItems]     = useState([]);
  const [unread, setUnread]   = useState(0);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = useCallback(() => {
    api.get('/master/notifications')
      .then(r => { setItems(r.data.data.notifications); setUnread(r.data.data.unread); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const markAllRead = () => {
    api.post('/master/notifications/mark-read')
      .then(() => { setUnread(0); setItems(prev => prev.map(n => ({ ...n, is_read: 1 }))); })
      .catch(() => {});
  };

  const handleClick = (n) => {
    if (n.link) { navigate(n.link); onClose(); }
    if (!n.is_read) {
      api.post('/master/notifications/mark-read').catch(() => {});
      setItems(prev => prev.map(x => x.id === n.id ? { ...x, is_read: 1 } : x));
      setUnread(prev => Math.max(0, prev - 1));
    }
  };

  return (
    <div style={{
      position: 'absolute', right: 0, top: 'calc(100% + 10px)',
      background: 'rgba(255,255,255,0.88)',
      backdropFilter: 'blur(24px)',
      WebkitBackdropFilter: 'blur(24px)',
      borderRadius: '14px',
      boxShadow: '0 20px 60px rgba(0,0,0,0.14), 0 4px 16px rgba(79,70,229,0.07)',
      border: '1px solid rgba(255,255,255,0.7)',
      width: 364, zIndex: 200, overflow: 'hidden',
      animation: 'slideDown 0.2s ease',
    }}>
      <div style={{
        padding: '14px 16px 10px',
        borderBottom: '1px solid rgba(226,232,240,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: 'rgba(248,250,252,0.5)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: '#0F172A' }}>Notifications</span>
          {unread > 0 && (
            <span style={{
              background: 'linear-gradient(135deg, #EF4444, #F97316)',
              color: 'white', borderRadius: 999,
              fontSize: 11, fontWeight: 700, padding: '1px 7px',
              boxShadow: '0 2px 6px rgba(239,68,68,0.4)',
            }}>{unread}</span>
          )}
        </div>
        {unread > 0 && (
          <button onClick={markAllRead} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 4,
            fontSize: 12, color: '#2563eb', fontWeight: 600, fontFamily: 'inherit',
            padding: '3px 7px', borderRadius: 6,
            transition: 'background 0.13s',
          }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(37,99,235,0.07)'}
            onMouseLeave={e => e.currentTarget.style.background = 'none'}
          >
            <CheckCheck size={13} /> Mark all read
          </button>
        )}
      </div>

      <div style={{ maxHeight: 380, overflowY: 'auto' }}>
        {loading && (
          <div style={{ padding: '32px', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>Loading…</div>
        )}
        {!loading && items.length === 0 && (
          <div style={{ padding: '36px 20px', textAlign: 'center' }}>
            <Bell size={28} color="rgba(226,232,240,0.9)" style={{ margin: '0 auto 10px', display: 'block' }} />
            <div style={{ fontSize: 13, color: '#9ca3af' }}>You're all caught up!</div>
          </div>
        )}
        {!loading && items.map((n, i) => (
          <div
            key={n.id}
            onClick={() => handleClick(n)}
            style={{
              display: 'flex', gap: 12, padding: '12px 16px',
              borderBottom: i < items.length - 1 ? '1px solid rgba(241,245,249,0.7)' : 'none',
              background: n.is_read ? 'transparent' : 'rgba(239,246,255,0.6)',
              cursor: n.link ? 'pointer' : 'default',
              transition: 'background 0.12s',
            }}
            onMouseEnter={e => { if (n.link) e.currentTarget.style.background = n.is_read ? 'rgba(248,250,252,0.6)' : 'rgba(219,234,254,0.5)'; }}
            onMouseLeave={e => e.currentTarget.style.background = n.is_read ? 'transparent' : 'rgba(239,246,255,0.6)'}
          >
            <NotifIcon type={n.type} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: n.is_read ? 500 : 700, color: '#111827', marginBottom: 2 }}>
                {n.title}
              </div>
              {n.message && (
                <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.4, marginBottom: 3 }}>
                  {n.message}
                </div>
              )}
              <div style={{ fontSize: 11, color: '#9ca3af' }}>{timeAgo(n.created_at)}</div>
            </div>
            {!n.is_read && (
              <div style={{
                width: 7, height: 7, borderRadius: '50%',
                background: 'linear-gradient(135deg, #2563eb, #3B82F6)',
                flexShrink: 0, marginTop: 5,
                boxShadow: '0 0 6px rgba(37,99,235,0.5)',
              }} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Topbar({ onMenuClick, onToggleCollapse, collapsed, title, onSearchOpen }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [dropdownOpen, setDropdownOpen]   = useState(false);
  const [notifOpen, setNotifOpen]         = useState(false);
  const [unreadCount, setUnreadCount]     = useState(0);
  const dropRef  = useRef(null);
  const notifRef = useRef(null);
  const { module: moduleName, page: pageName } = useBreadcrumb(title);

  useEffect(() => {
    const fetchUnread = () => {
      api.get('/master/notifications')
        .then(r => setUnreadCount(r.data.data.unread))
        .catch(() => {});
    };
    fetchUnread();
    const id = setInterval(fetchUnread, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (dropRef.current  && !dropRef.current.contains(e.target))  setDropdownOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleLogout = async () => { setDropdownOpen(false); await logout(); navigate('/login'); };

  const iconBtnBase = {
    background: 'none', border: 'none', cursor: 'pointer',
    color: '#64748B', padding: '7px', borderRadius: '8px',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    transition: 'background 0.14s, color 0.14s', flexShrink: 0,
  };

  return (
    <div className="topbar">
      {/* Left — toggle + breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flex: 1, minWidth: 0 }}>
        <button
          onClick={onToggleCollapse}
          style={iconBtnBase}
          className="desktop-toggle"
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(241,245,249,0.8)'; e.currentTarget.style.color = '#374151'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = '#64748B'; }}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>

        <button
          onClick={onMenuClick}
          style={{ ...iconBtnBase, display: 'none' }}
          className="mobile-only"
        >
          <Menu size={20} />
        </button>

        <div style={{ width: 1, height: 20, background: 'rgba(226,232,240,0.7)', margin: '0 4px', flexShrink: 0 }} className="desktop-only" />

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, overflow: 'hidden' }}>
          {moduleName && (
            <>
              <span style={{ fontSize: '13px', color: '#94A3B8', fontWeight: 500, whiteSpace: 'nowrap' }}>{moduleName}</span>
              {pageName && (
                <>
                  <ChevronRight size={13} color="rgba(203,213,225,0.9)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '13.5px', color: '#0F172A', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{pageName}</span>
                </>
              )}
            </>
          )}
          {!moduleName && title && (
            <span style={{ fontSize: '14px', color: '#0F172A', fontWeight: 700, whiteSpace: 'nowrap' }}>{title}</span>
          )}
        </div>
      </div>

      {/* Right — search + notifications + user */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>

        {onSearchOpen && (
          <button
            onClick={onSearchOpen}
            title="Global Search (Ctrl+K)"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: 'rgba(248,250,252,0.8)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(226,232,240,0.7)',
              borderRadius: 8, padding: '5px 11px',
              cursor: 'pointer', color: '#64748B', fontSize: 12,
              fontFamily: 'inherit', transition: 'all 0.16s',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = '#94A3B8'; e.currentTarget.style.color = '#374151'; e.currentTarget.style.background = 'rgba(255,255,255,0.9)'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(226,232,240,0.7)'; e.currentTarget.style.color = '#64748B'; e.currentTarget.style.background = 'rgba(248,250,252,0.8)'; }}
            className="desktop-only"
          >
            <Search size={13} />
            <span style={{ fontWeight: 500 }}>Search</span>
            <kbd style={{ fontSize: 9, background: 'rgba(226,232,240,0.7)', borderRadius: 4, padding: '1px 5px', marginLeft: 2, fontFamily: 'inherit', letterSpacing: 0 }}>Ctrl K</kbd>
          </button>
        )}

        {/* Bell */}
        <div style={{ position: 'relative' }} ref={notifRef}>
          <button
            onClick={() => { setNotifOpen(o => !o); setDropdownOpen(false); }}
            style={{
              ...iconBtnBase,
              background: notifOpen ? 'rgba(241,245,249,0.8)' : 'none',
              position: 'relative',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(241,245,249,0.8)'}
            onMouseLeave={e => { if (!notifOpen) e.currentTarget.style.background = 'none'; }}
            title="Notifications"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span style={{
                position: 'absolute', top: '4px', right: '4px',
                minWidth: 16, height: 16, padding: '0 4px',
                background: 'linear-gradient(135deg, #EF4444, #F97316)',
                borderRadius: 999,
                border: '1.5px solid white',
                fontSize: 9, fontWeight: 800, color: 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                lineHeight: 1,
                boxShadow: '0 2px 6px rgba(239,68,68,0.45)',
              }}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
          {notifOpen && <NotificationPanel onClose={() => setNotifOpen(false)} />}
        </div>

        <div style={{ width: 1, height: 20, background: 'rgba(226,232,240,0.7)', margin: '0 4px' }} />

        {/* User dropdown */}
        <div style={{ position: 'relative' }} ref={dropRef}>
          <button
            onClick={() => { setDropdownOpen(o => !o); setNotifOpen(false); }}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '8px',
              padding: '5px 8px 5px 5px', borderRadius: '9px',
              transition: 'background 0.14s', fontFamily: 'inherit',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(241,245,249,0.8)'}
            onMouseLeave={e => e.currentTarget.style.background = 'none'}
          >
            <div className="avatar" style={{ width: 32, height: 32, fontSize: '12px' }}>
              {user?.firstName?.[0]}{user?.lastName?.[0]}
            </div>
            <div style={{ textAlign: 'left' }} className="desktop-only">
              <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', lineHeight: 1.25, whiteSpace: 'nowrap' }}>
                {user?.firstName} {user?.lastName}
              </div>
              <div style={{ fontSize: '11px', color: '#94A3B8', lineHeight: 1.25 }}>{user?.roleName}</div>
            </div>
            <ChevronDown size={13} color="#94A3B8" className="desktop-only" style={{ transition: 'transform 0.2s', transform: dropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)' }} />
          </button>

          {dropdownOpen && (
            <div style={{
              position: 'absolute', right: 0, top: 'calc(100% + 10px)',
              background: 'rgba(255,255,255,0.88)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              borderRadius: '14px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.13), 0 4px 16px rgba(79,70,229,0.07)',
              border: '1px solid rgba(255,255,255,0.7)',
              minWidth: '214px', overflow: 'hidden', zIndex: 100,
              animation: 'slideDown 0.2s ease',
            }}>
              <div style={{
                padding: '13px 15px',
                borderBottom: '1px solid rgba(241,245,249,0.6)',
                background: 'rgba(248,250,252,0.45)',
              }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>{user?.fullName}</div>
                <div style={{ fontSize: '11.5px', color: '#94A3B8', marginTop: 2 }}>{user?.email}</div>
                <div style={{ marginTop: 6 }}>
                  <span style={{
                    fontSize: '10.5px',
                    background: 'linear-gradient(135deg, rgba(22,132,71,0.1), rgba(34,197,94,0.08))',
                    color: '#168447', padding: '2px 8px', borderRadius: '100px',
                    fontWeight: 600, border: '1px solid rgba(22,132,71,0.15)',
                  }}>{user?.roleName}</span>
                </div>
              </div>
              {user?.isSharePoint ? (
                <div style={{ padding: '8px 14px 12px', fontSize: '11.5px', color: '#64748B', lineHeight: 1.5 }}>
                  Signed in with your Microsoft 365 account.<br />Access is managed with SharePoint groups.
                </div>
              ) : (
              <div style={{ padding: '5px 5px' }}>
                <DropItem icon={<User size={14} />}     label="My Profile"      onClick={() => { navigate('/profile'); setDropdownOpen(false); }} />
                <DropItem icon={<KeyRound size={14} />} label="Change Password" onClick={() => { navigate('/change-password'); setDropdownOpen(false); }} />
                <DropItem icon={<Settings size={14} />} label="Settings"        onClick={() => { navigate('/settings/company'); setDropdownOpen(false); }} />
                <div style={{ borderTop: '1px solid rgba(241,245,249,0.6)', margin: '4px 0' }} />
                <DropItem icon={<LogOut size={14} />}   label="Sign Out"        onClick={handleLogout} danger />
              </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const DropItem = ({ icon, label, onClick, danger }) => (
  <button
    onClick={onClick}
    style={{
      width: '100%', background: 'none', border: 'none', cursor: 'pointer',
      display: 'flex', alignItems: 'center', gap: '9px',
      padding: '8px 10px', borderRadius: '8px',
      fontSize: '13px', fontWeight: 500,
      color: danger ? '#DC2626' : '#374151',
      transition: 'background 0.12s', textAlign: 'left', fontFamily: 'inherit',
    }}
    onMouseEnter={e => e.currentTarget.style.background = danger ? 'rgba(254,242,242,0.7)' : 'rgba(248,250,252,0.7)'}
    onMouseLeave={e => e.currentTarget.style.background = 'none'}
  >
    <span style={{ color: danger ? '#DC2626' : '#94A3B8' }}>{icon}</span>
    {label}
  </button>
);
