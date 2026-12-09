import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';

// Small shared pieces for the lift service screens
export const G = '#15803d'; export const B = '#2563eb'; export const A = '#d97706'; export const R = '#dc2626';
export const fmt = (n) => Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
export const dt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const mins = (m) => { if (m == null) return '—'; const n = Number(m); if (n < 60) return `${n} min`; if (n < 1440) return `${Math.floor(n / 60)} h ${n % 60 ? `${n % 60} min` : ''}`.trim(); return `${Math.floor(n / 1440)} d ${Math.floor((n % 1440) / 60)} h`; };
export const label = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const ipt = { border: '1px solid #d1d5db', borderRadius: 7, padding: '7px 10px', fontSize: 13, width: '100%', boxSizing: 'border-box', background: 'white' };
export const btn = (bg, color = 'white') => ({ background: bg, color, border: 'none', borderRadius: 6, padding: '6px 11px', fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600, whiteSpace: 'nowrap' });
export const th = { padding: '10px 12px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', color: '#64748b', textAlign: 'left', background: '#f8fafc', whiteSpace: 'nowrap' };
export const td = { padding: '9px 12px', borderTop: '1px solid #f1f5f9', fontSize: 13, verticalAlign: 'top' };

const TONES = {
  green: ['#f0fdf4', G], red: ['#fef2f2', R], amber: ['#fffbeb', A], blue: ['#eff6ff', B], gray: ['#f1f5f9', '#475569'], purple: ['#f5f3ff', '#7c3aed'],
};
const TONE_OF = {
  active: 'green', valid: 'green', completed: 'green', closed: 'gray', resolved: 'green', invoiced: 'green', passed: 'green', running: 'green', comprehensive: 'blue', warranty: 'purple',
  draft: 'gray', scheduled: 'blue', assigned: 'blue', open: 'amber', in_progress: 'blue', expiring: 'amber', overdue: 'red', missed: 'red', expired: 'red', failed: 'red',
  out_of_service: 'red', cancelled: 'gray', decommissioned: 'gray', none: 'gray', emergency: 'red', high: 'amber', normal: 'blue', low: 'gray', chargeable: 'amber', labour_only: 'blue', passed_with_remarks: 'amber',
};
export const Pill = ({ value, tone, children }) => {
  const [bg, c] = TONES[tone || TONE_OF[value] || 'gray'];
  return <span style={{ background: bg, color: c, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{children || label(value)}</span>;
};

export const Card = ({ label: l, value, sub, color = '#1e293b', onClick }) => (
  <div onClick={onClick} style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px', flex: 1, minWidth: 150, cursor: onClick ? 'pointer' : 'default' }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{l}</div>
    <div style={{ fontSize: 22, fontWeight: 800, color, marginTop: 4 }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{sub}</div>}
  </div>
);

export const Header = ({ title, sub, children }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
    <div>
      <h1 className="page-title" style={{ margin: 0 }}>{title}</h1>
      {sub && <div className="page-subtitle" style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>{sub}</div>}
    </div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{children}</div>
  </div>
);

// Rendered on the page body: the ERP content area would clip a fixed overlay
export const Modal = ({ title, onClose, width = 560, children, footer }) => createPortal(
  <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000, padding: 16, fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, sans-serif', color: '#1e293b' }}>
    <div style={{ background: 'white', borderRadius: 12, width, maxWidth: '96vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid #f1f5f9' }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: '#1e293b' }}>{title}</div>
        <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={16} /></button>
      </div>
      <div style={{ padding: 18, overflow: 'auto' }}>{children}</div>
      {footer && <div style={{ padding: '12px 18px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>{footer}</div>}
    </div>
  </div>,
  document.body,
);

export const Field = ({ label: l, children, flex = 1 }) => (
  <div style={{ flex, minWidth: 140, marginBottom: 10 }}>
    <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 3 }}>{l}</label>
    {children}
  </div>
);
export const Row = ({ children }) => <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{children}</div>;

export const Table = ({ head, children, empty, loading }) => (
  <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>{head.map((h, i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
      <tbody>
        {loading ? <tr><td style={{ ...td, textAlign: 'center', color: '#94a3b8', padding: 30 }} colSpan={head.length}>Loading…</td></tr>
          : React.Children.count(children) === 0 ? <tr><td style={{ ...td, textAlign: 'center', color: '#94a3b8', padding: 30 }} colSpan={head.length}>{empty || 'Nothing here yet'}</td></tr>
            : children}
      </tbody>
    </table>
  </div>
);

export const Section = ({ title, children, right }) => (
  <div style={{ marginTop: 16 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: '#1e293b' }}>{title}</div>{right}
    </div>
    {children}
  </div>
);

export const Info = ({ items }) => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px 16px', fontSize: 13 }}>
    {items.filter(Boolean).map(([k, v]) => (
      <div key={k}><div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>{k}</div><div style={{ color: '#1e293b' }}>{v ?? '—'}</div></div>
    ))}
  </div>
);

// Run an API call; errors are shown by the API layer
export function useRunner(after) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      toast.success(r?.data?.message || okMsg || 'Done');
      if (after) await after();
      return r || true;
    } catch { return null; } finally { setBusy(false); }
  }, [after]);
  return [run, busy];
}

export const setter = (set) => (k) => (e) => { const v = e && e.target ? (e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value) : e; set((p) => ({ ...p, [k]: v })); };
