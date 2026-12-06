import React, { useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import GlobalSearch from '../GlobalSearch';

function BgLayer() {
  return (
    <div className="bg-layer">
      <div className="bg-orb bg-orb-1" />
      <div className="bg-orb bg-orb-2" />
      <div className="bg-orb bg-orb-3" />
      <div className="bg-orb bg-orb-4" />
      <div className="bg-orb bg-orb-5" />
    </div>
  );
}

export default function AppLayout({ children, title }) {
  const [mobileOpen,  setMobileOpen]  = useState(false);
  const [collapsed,   setCollapsed]   = useState(() => {
    try { return localStorage.getItem('sidebarCollapsed') === 'true'; } catch { return false; }
  });
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    try { localStorage.setItem('sidebarCollapsed', String(collapsed)); } catch {}
  }, [collapsed]);

  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(o => !o);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const sidebarWidth = collapsed ? 68 : 256;

  return (
    <div style={{ display: 'flex', minHeight: '100vh', position: 'relative' }}>
      <BgLayer />
      <Sidebar
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(c => !c)}
      />
      <div
        className="main-content"
        style={{ flex: 1, marginLeft: sidebarWidth, transition: 'margin-left 0.22s cubic-bezier(0.4,0,0.2,1)' }}
      >
        <Topbar
          onMenuClick={() => setMobileOpen(o => !o)}
          onToggleCollapse={() => setCollapsed(c => !c)}
          collapsed={collapsed}
          title={title}
          onSearchOpen={() => setSearchOpen(true)}
        />
        <div className="page-content">{children}</div>
      </div>

      {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
    </div>
  );
}
