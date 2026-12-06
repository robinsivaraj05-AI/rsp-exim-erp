import React, { useState, useEffect } from 'react';
import { History, ChevronDown, ChevronUp, User, Plus, Edit3, Trash2, CheckCircle, XCircle, FileText } from 'lucide-react';
import api from '../api/axios';

const ACTION_META = {
  CREATE:  { label: 'Created',   icon: Plus,        color: '#15803d', bg: '#f0fdf4' },
  UPDATE:  { label: 'Updated',   icon: Edit3,        color: '#2563eb', bg: '#eff6ff' },
  DELETE:  { label: 'Deleted',   icon: Trash2,       color: '#dc2626', bg: '#fef2f2' },
  APPROVE: { label: 'Approved',  icon: CheckCircle,  color: '#15803d', bg: '#f0fdf4' },
  REJECT:  { label: 'Rejected',  icon: XCircle,      color: '#dc2626', bg: '#fef2f2' },
  SUBMIT:  { label: 'Submitted', icon: FileText,     color: '#7c3aed', bg: '#f5f3ff' },
  CANCEL:  { label: 'Cancelled', icon: XCircle,      color: '#9ca3af', bg: '#f9fafb' },
  LOGIN:   { label: 'Login',     icon: User,         color: '#0891b2', bg: '#ecfeff' },
};

function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr)) / 1000);
  if (diff < 60)   return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(dateStr).toLocaleDateString('en-AE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function ChangesDetail({ changes }) {
  if (!changes) return null;
  let parsed;
  try { parsed = typeof changes === 'string' ? JSON.parse(changes) : changes; } catch { return <span style={{ fontSize: 11, color: '#9ca3af' }}>{String(changes)}</span>; }
  if (!parsed || typeof parsed !== 'object') return null;
  const entries = Object.entries(parsed).slice(0, 6);
  if (!entries.length) return null;
  return (
    <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {entries.map(([k, v]) => (
        <span key={k} style={{ fontSize: 10.5, background: '#f1f5f9', color: '#475569', borderRadius: 4, padding: '2px 7px', fontFamily: 'monospace' }}>
          {k}: {String(v).slice(0, 30)}
        </span>
      ))}
    </div>
  );
}

export default function DocumentHistory({ module, recordId, style }) {
  const [logs,      setLogs]      = useState([]);
  const [loading,   setLoading]   = useState(false);
  const [open,      setOpen]      = useState(false);
  const [expanded,  setExpanded]  = useState({});

  useEffect(() => {
    if (!open || !module || !recordId) return;
    setLoading(true);
    api.get(`/master/audit-logs?module=${encodeURIComponent(module)}&record_id=${encodeURIComponent(recordId)}&limit=30`)
      .then(r => setLogs(r.data.data.logs || []))
      .catch(() => setLogs([]))
      .finally(() => setLoading(false));
  }, [open, module, recordId]);

  const toggle = (id) => setExpanded(e => ({ ...e, [id]: !e[id] }));

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden', ...style }}>
      {/* Header toggle */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 16px', background: open ? '#f8fafc' : 'white', border: 'none', cursor: 'pointer', fontFamily: 'inherit', borderBottom: open ? '1px solid #e5e7eb' : 'none' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <History size={15} color="#6b7280" />
          <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>Document History</span>
          {logs.length > 0 && (
            <span style={{ fontSize: 11, background: '#e5e7eb', color: '#6b7280', borderRadius: 999, padding: '1px 7px', fontWeight: 600 }}>{logs.length}</span>
          )}
        </div>
        {open ? <ChevronUp size={14} color="#9ca3af" /> : <ChevronDown size={14} color="#9ca3af" />}
      </button>

      {/* Timeline */}
      {open && (
        <div style={{ padding: '8px 16px 12px', maxHeight: 360, overflowY: 'auto' }}>
          {loading && (
            <div style={{ textAlign: 'center', padding: '24px', color: '#9ca3af', fontSize: 13 }}>Loading history…</div>
          )}
          {!loading && logs.length === 0 && (
            <div style={{ textAlign: 'center', padding: '20px', color: '#9ca3af', fontSize: 13 }}>
              <History size={24} color="#e2e8f0" style={{ margin: '0 auto 8px', display: 'block' }} />
              No history recorded yet
            </div>
          )}
          {!loading && logs.map((log, i) => {
            const meta  = ACTION_META[log.action?.toUpperCase()] || ACTION_META.UPDATE;
            const Icon  = meta.icon;
            const hasChanges = log.changes && log.changes !== '{}';
            return (
              <div key={log.id} style={{ display: 'flex', gap: 10, marginTop: i === 0 ? 4 : 0 }}>
                {/* Timeline line */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: meta.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1 }}>
                    <Icon size={13} color={meta.color} />
                  </div>
                  {i < logs.length - 1 && <div style={{ width: 1, flex: 1, minHeight: 16, background: '#e5e7eb', margin: '2px 0' }} />}
                </div>

                {/* Content */}
                <div style={{ flex: 1, paddingBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: '#111827' }}>{meta.label}</span>
                    {log.user_name && (
                      <span style={{ fontSize: 11.5, color: '#6b7280' }}>by {log.user_name}</span>
                    )}
                    <span style={{ fontSize: 11, color: '#9ca3af', marginLeft: 'auto' }}>{timeAgo(log.created_at)}</span>
                  </div>
                  {log.description && (
                    <div style={{ fontSize: 11.5, color: '#6b7280', marginTop: 2 }}>{log.description}</div>
                  )}
                  {hasChanges && (
                    <button
                      onClick={() => toggle(log.id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: '#2563eb', padding: '2px 0', display: 'flex', alignItems: 'center', gap: 3, fontFamily: 'inherit', marginTop: 2 }}
                    >
                      {expanded[log.id] ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                      {expanded[log.id] ? 'Hide changes' : 'Show changes'}
                    </button>
                  )}
                  {expanded[log.id] && <ChangesDetail changes={log.changes} />}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
