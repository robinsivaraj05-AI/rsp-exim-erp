import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Users, Package, ShoppingCart, FileText, Truck, User, Loader2 } from 'lucide-react';
import api from '../api/axios';

const TYPE_META = {
  customer:       { label: 'Customer',       icon: Users,       color: '#0891b2' },
  supplier:       { label: 'Supplier',        icon: Truck,       color: '#7c3aed' },
  product:        { label: 'Product',         icon: Package,     color: '#d97706' },
  sales_order:    { label: 'Sales Order',     icon: ShoppingCart,color: '#15803d' },
  purchase_order: { label: 'Purchase Order',  icon: ShoppingCart,color: '#1d4ed8' },
  invoice:        { label: 'Invoice',         icon: FileText,    color: '#dc2626' },
  employee:       { label: 'Employee',        icon: User,        color: '#6366f1' },
};

function groupResults(results) {
  const groups = {};
  results.forEach(r => {
    if (!groups[r.type]) groups[r.type] = [];
    groups[r.type].push(r);
  });
  return groups;
}

export default function GlobalSearch({ onClose }) {
  const [query, setQuery]       = useState('');
  const [results, setResults]   = useState([]);
  const [loading, setLoading]   = useState(false);
  const [cursor, setCursor]     = useState(0);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const timerRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const flat = results; // already flat array for keyboard nav

  const search = useCallback((q) => {
    if (!q || q.length < 2) { setResults([]); setLoading(false); return; }
    setLoading(true);
    api.get(`/search?q=${encodeURIComponent(q)}`)
      .then(r => { setResults(r.data.data.results || []); setCursor(0); })
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, []);

  const handleChange = (e) => {
    const v = e.target.value;
    setQuery(v);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => search(v), 280);
  };

  const go = (item) => { navigate(item.link); onClose(); };

  const handleKey = (e) => {
    if (e.key === 'Escape') { onClose(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, flat.length - 1)); }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)); }
    if (e.key === 'Enter' && flat[cursor]) { go(flat[cursor]); }
  };

  const groups = groupResults(flat);

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '12vh' }}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ background: 'white', borderRadius: 16, boxShadow: '0 24px 64px rgba(0,0,0,0.22)', width: '100%', maxWidth: 580, overflow: 'hidden' }}>
        {/* Input row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid #f1f5f9' }}>
          {loading
            ? <Loader2 size={18} color="#9ca3af" style={{ flexShrink: 0, animation: 'spin 1s linear infinite' }} />
            : <Search size={18} color="#9ca3af" style={{ flexShrink: 0 }} />
          }
          <input
            ref={inputRef}
            value={query}
            onChange={handleChange}
            onKeyDown={handleKey}
            placeholder="Search customers, orders, products, employees…"
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, color: '#111827', background: 'transparent', fontFamily: 'inherit' }}
          />
          {query && (
            <button onClick={() => { setQuery(''); setResults([]); inputRef.current?.focus(); }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4, borderRadius: 6, display: 'flex' }}>
              <X size={15} />
            </button>
          )}
          <kbd style={{ fontSize: 11, color: '#9ca3af', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 5, padding: '2px 6px', flexShrink: 0 }}>Esc</kbd>
        </div>

        {/* Results */}
        <div style={{ maxHeight: 420, overflowY: 'auto' }}>
          {!query && (
            <div style={{ padding: '32px 20px', textAlign: 'center' }}>
              <Search size={28} color="#e2e8f0" style={{ margin: '0 auto 10px', display: 'block' }} />
              <div style={{ fontSize: 13, color: '#9ca3af' }}>Type to search across all modules</div>
              <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                {Object.entries(TYPE_META).map(([k, m]) => (
                  <span key={k} style={{ fontSize: 11, color: m.color, background: m.color + '15', padding: '3px 10px', borderRadius: 999, fontWeight: 500 }}>{m.label}</span>
                ))}
              </div>
            </div>
          )}

          {query && !loading && flat.length === 0 && (
            <div style={{ padding: '32px', textAlign: 'center', fontSize: 13, color: '#9ca3af' }}>
              No results for "<strong>{query}</strong>"
            </div>
          )}

          {Object.entries(groups).map(([type, items]) => {
            const meta = TYPE_META[type] || { label: type, icon: FileText, color: '#6b7280' };
            const Icon = meta.icon;
            return (
              <div key={type}>
                <div style={{ padding: '8px 16px 4px', fontSize: 10.5, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  {meta.label}
                </div>
                {items.map((item) => {
                  const idx = flat.indexOf(item);
                  const active = idx === cursor;
                  return (
                    <div
                      key={item.id + type}
                      onClick={() => go(item)}
                      onMouseEnter={() => setCursor(idx)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px',
                        cursor: 'pointer', background: active ? '#f0f9ff' : 'white',
                        borderLeft: active ? `3px solid ${meta.color}` : '3px solid transparent',
                        transition: 'background 0.1s',
                      }}
                    >
                      <div style={{ width: 32, height: 32, borderRadius: 8, background: meta.color + '15', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Icon size={15} color={meta.color} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</div>
                        <div style={{ fontSize: 11.5, color: '#9ca3af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.subtitle}</div>
                      </div>
                      {active && <kbd style={{ fontSize: 10, color: '#9ca3af', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 4, padding: '1px 5px', flexShrink: 0 }}>↵</kbd>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Footer hint */}
        {flat.length > 0 && (
          <div style={{ padding: '8px 16px', borderTop: '1px solid #f1f5f9', display: 'flex', gap: 16, fontSize: 11, color: '#9ca3af' }}>
            <span><kbd style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 3, padding: '0 4px', fontSize: 10 }}>↑↓</kbd> navigate</span>
            <span><kbd style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 3, padding: '0 4px', fontSize: 10 }}>↵</kbd> open</span>
            <span><kbd style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 3, padding: '0 4px', fontSize: 10 }}>Esc</kbd> close</span>
          </div>
        )}
      </div>
    </div>
  );
}
