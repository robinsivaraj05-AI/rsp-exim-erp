import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getOrgTreeAPI } from '../../api/orgChart';
import toast from 'react-hot-toast';
import {
  ZoomIn, ZoomOut, Maximize2, Search, Download, FileSpreadsheet,
  Printer, RefreshCw, ChevronDown, ChevronRight, X, Mail, Phone,
  Network, Loader2, Eye, EyeOff, User,
} from 'lucide-react';

// ── Layout constants ───────────────────────────────────────────────────────────
const CW  = 168;  // card width
const CH  = 92;   // card height
const HG  = 20;   // horizontal gap between siblings
const VG  = 70;   // vertical gap between levels

// ── Department colors ──────────────────────────────────────────────────────────
const DEPT_COLOR = {
  'Management':'#0f172a','Human Resources':'#3b82f6','Finance':'#7c3aed',
  'Information Technology':'#0891b2','IT':'#0891b2','Administration':'#059669',
  'Electrical':'#ea580c','Instrumentation':'#db2777','Mechanical':'#4f46e5',
  'Production':'#dc2626','Sales':'#d97706','Logistics':'#0d9488',
  'Procurement':'#65a30d','Quality':'#9333ea','HR':'#3b82f6',
};
const getDeptColor = d => DEPT_COLOR[d] || '#6b7280';

// ── Level header colors ────────────────────────────────────────────────────────
const LEVEL_HDR = ['#0f172a','#1e3a8a','#14532d','#4c1d95','#7f1d1d','#374151'];
const getLvlColor = l => LEVEL_HDR[Math.min(l, LEVEL_HDR.length - 1)];

// ── Tree layout: compute subtree width ────────────────────────────────────────
function subtreeW(node, collapsed) {
  if (!node.children?.length || collapsed.has(node.id)) return CW + HG;
  return Math.max(CW + HG, node.children.reduce((s, c) => s + subtreeW(c, collapsed), 0));
}

// ── Tree layout: assign positions ─────────────────────────────────────────────
function assignPos(node, left, depth, collapsed, out = []) {
  const w = subtreeW(node, collapsed);
  node._cx = left + w / 2;          // center x
  node._cy = depth * (CH + VG);     // top y
  node._w  = w;
  node._depth = depth;
  out.push(node);
  if (node.children?.length && !collapsed.has(node.id)) {
    let x = left;
    for (const c of node.children) {
      assignPos(c, x, depth + 1, collapsed, out);
      x += subtreeW(c, collapsed);
    }
  }
  return out;
}

// ── Build flat positioned array from roots ────────────────────────────────────
function buildLayout(roots, collapsed) {
  if (!roots.length) return { flat: [], totalW: 0, totalH: 0 };
  let x = 0;
  const flat = [];
  for (const r of roots) {
    const w = subtreeW(r, collapsed);
    assignPos(r, x, 0, collapsed, flat);
    x += w + HG;
  }
  const totalW = x - HG;
  const totalH = Math.max(...flat.map(n => n._cy + CH)) + 20;
  return { flat, totalW, totalH };
}

// ── Collect parent-child edges for SVG lines ──────────────────────────────────
function collectEdges(flat) {
  const edges = [];
  const byId  = Object.fromEntries(flat.map(n => [n.id, n]));
  for (const n of flat) {
    if (n.reporting_manager_id && byId[n.reporting_manager_id]) {
      const p = byId[n.reporting_manager_id];
      edges.push({ px: p._cx, py: p._cy + CH, cx: n._cx, cy: n._cy });
    }
  }
  return edges;
}

// ── Photo URL helper ───────────────────────────────────────────────────────────
const photoSrc = node =>
  node?.employee_photo
    ? (/^(https?:|blob:|data:)/.test(node.employee_photo) ? node.employee_photo : `http://localhost:5000${node.employee_photo}`)
    : null;

// ── Org Card ───────────────────────────────────────────────────────────────────
const OrgCard = ({ node, isHighlighted, isSelected, onClick, onToggle, collapsed }) => {
  const src    = photoSrc(node);
  const color  = getDeptColor(node.department);
  const lvlClr = getLvlColor(node._depth || 0);
  const hasKids = node.children?.length > 0;
  const isCol   = collapsed?.has(node.id);
  const initials = (node.employee_name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const inactive = node.employee_status === 'inactive';

  return (
    <div
      onClick={() => onClick(node)}
      style={{
        position: 'absolute',
        left: node._cx - CW / 2,
        top:  node._cy,
        width: CW, height: CH,
        background: isSelected ? '#fffbeb' : '#fff',
        border: `2px solid ${isSelected ? '#f59e0b' : isHighlighted ? '#3b82f6' : '#e5e7eb'}`,
        borderRadius: 10,
        boxShadow: isSelected
          ? '0 4px 20px rgba(245,158,11,0.3)'
          : isHighlighted
            ? '0 4px 20px rgba(59,130,246,0.3)'
            : '0 2px 8px rgba(0,0,0,0.08)',
        cursor: 'pointer',
        overflow: 'hidden',
        opacity: inactive ? 0.55 : 1,
        transition: 'box-shadow .15s, border-color .15s',
        display: 'flex', flexDirection: 'column',
        userSelect: 'none',
      }}
    >
      {/* Colored top bar */}
      <div style={{ height: 4, background: `linear-gradient(90deg, ${lvlClr}, ${color})`, flexShrink: 0 }} />

      {/* Card body */}
      <div style={{ padding: '7px 10px 6px', display: 'flex', alignItems: 'flex-start', gap: 8, flex: 1, overflow: 'hidden' }}>
        {/* Avatar */}
        {src ? (
          <img src={src} alt={node.employee_name} style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, marginTop: 2, border: '2px solid #e5e7eb' }} />
        ) : (
          <div style={{ width: 34, height: 34, borderRadius: '50%', background: `linear-gradient(135deg,${color},${lvlClr})`, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0, marginTop: 2 }}>
            {initials}
          </div>
        )}

        {/* Text */}
        <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {node.employee_name}
          </div>
          <div style={{ fontSize: 10, color: '#6b7280', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 1 }}>
            {node.designation || '—'}
          </div>
          {node.department && (
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ background: color + '20', color, padding: '1px 6px', borderRadius: 4, fontSize: 9, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 90 }}>
                {node.department}
              </span>
              <span style={{ fontSize: 9, color: '#9ca3af', whiteSpace: 'nowrap' }}>{node.employee_id}</span>
            </div>
          )}
        </div>
      </div>

      {/* Collapse/expand toggle */}
      {hasKids && (
        <button
          onClick={e => { e.stopPropagation(); onToggle(node.id); }}
          title={isCol ? `Expand ${node.children.length} report(s)` : `Collapse`}
          style={{
            position: 'absolute', bottom: 4, left: '50%', transform: 'translateX(-50%)',
            background: lvlClr, color: '#fff', border: 'none', borderRadius: 10,
            padding: '1px 8px', fontSize: 9, fontWeight: 700, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 3,
          }}>
          {isCol ? <ChevronRight size={9}/> : <ChevronDown size={9}/>}
          {node.children.length}
        </button>
      )}
    </div>
  );
};

// ── Main OrgChartPage ──────────────────────────────────────────────────────────
export default function OrgChartPage() {
  const [tree,        setTree]        = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [showInactive,setShowInactive]= useState(false);
  const [collapsed,   setCollapsed]   = useState(new Set());
  const [scale,       setScale]       = useState(0.85);
  const [panX,        setPanX]        = useState(0);
  const [panY,        setPanY]        = useState(40);
  const [dragging,    setDragging]    = useState(false);
  const [lastMouse,   setLastMouse]   = useState(null);
  const [search,      setSearch]      = useState('');
  const [selected,    setSelected]    = useState(null);  // selected node for detail panel
  const containerRef = useRef(null);

  // ── Load tree ──────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getOrgTreeAPI({ showInactive: showInactive ? '1' : '0' });
      setTree(res.data?.data || []);
      setCollapsed(new Set());
    } catch { toast.error('Failed to load org chart'); }
    setLoading(false);
  }, [showInactive]);

  useEffect(() => { load(); }, [load]);

  // ── Computed layout ────────────────────────────────────────────────────────
  const { flat, totalW, totalH } = useMemo(() => buildLayout(tree, collapsed), [tree, collapsed]);
  const edges = useMemo(() => collectEdges(flat), [flat]);

  // ── Search highlight ───────────────────────────────────────────────────────
  const highlighted = useMemo(() => {
    if (!search.trim()) return new Set();
    const s = search.toLowerCase();
    return new Set(flat.filter(n =>
      n.employee_name?.toLowerCase().includes(s) ||
      n.designation?.toLowerCase().includes(s) ||
      n.employee_id?.toLowerCase().includes(s) ||
      n.department?.toLowerCase().includes(s)
    ).map(n => n.id));
  }, [search, flat]);

  // ── Fit to screen ──────────────────────────────────────────────────────────
  const fitToScreen = useCallback(() => {
    if (!containerRef.current || !flat.length) return;
    const { clientWidth, clientHeight } = containerRef.current;
    const sx = (clientWidth  - 60) / (totalW || 1);
    const sy = (clientHeight - 60) / (totalH || 1);
    const ns = Math.min(sx, sy, 1);
    setScale(ns);
    setPanX((clientWidth  - totalW * ns) / 2);
    setPanY(30);
  }, [flat, totalW, totalH]);

  useLayoutEffect(() => { if (flat.length) fitToScreen(); }, [flat.length > 0]);

  // ── Zoom ───────────────────────────────────────────────────────────────────
  const handleWheel = useCallback((e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    setScale(s => Math.min(2.5, Math.max(0.15, s * factor)));
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  // ── Pan ────────────────────────────────────────────────────────────────────
  const onMouseDown = e => { if (e.button !== 0) return; setDragging(true); setLastMouse({ x: e.clientX, y: e.clientY }); };
  const onMouseMove = e => {
    if (!dragging) return;
    setPanX(x => x + e.clientX - lastMouse.x);
    setPanY(y => y + e.clientY - lastMouse.y);
    setLastMouse({ x: e.clientX, y: e.clientY });
  };
  const onMouseUp   = () => setDragging(false);

  // Touch support
  const touchRef = useRef(null);
  const onTouchStart = e => { touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchMove  = e => {
    if (!touchRef.current) return;
    const dx = e.touches[0].clientX - touchRef.current.x;
    const dy = e.touches[0].clientY - touchRef.current.y;
    setPanX(x => x + dx); setPanY(y => y + dy);
    touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  // ── Toggle collapse ────────────────────────────────────────────────────────
  const toggleCollapse = id => {
    setCollapsed(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  // ── Export PNG via Canvas ──────────────────────────────────────────────────
  const exportPNG = useCallback(() => {
    if (!flat.length) return toast.error('No org chart to export');
    const PAD = 40;
    const DPR = 2;
    const W = (totalW + PAD * 2) * DPR;
    const H = (totalH + PAD * 2 + 60) * DPR;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.scale(DPR, DPR);

    // Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, totalW + PAD * 2, totalH + PAD * 2 + 60);

    // Title
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px Inter, Arial, sans-serif';
    ctx.fillText('RSP EXIM — Organization Chart', PAD, 32);
    ctx.fillStyle = '#6b7280';
    ctx.font = '11px Inter, Arial, sans-serif';
    ctx.fillText(`Generated: ${new Date().toLocaleDateString('en-AE')}`, PAD, 48);

    const ox = PAD, oy = PAD + 60;

    // Draw edges
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([]);
    for (const e of edges) {
      const midY = (e.py + e.cy) / 2;
      ctx.beginPath();
      ctx.moveTo(ox + e.px, oy + e.py);
      ctx.lineTo(ox + e.px, oy + midY);
      ctx.lineTo(ox + e.cx, oy + midY);
      ctx.lineTo(ox + e.cx, oy + e.cy);
      ctx.stroke();
    }

    // Draw cards
    for (const n of flat) {
      const x = ox + n._cx - CW / 2;
      const y = oy + n._cy;
      const color  = getDeptColor(n.department);
      const lvlClr = getLvlColor(n._depth || 0);

      // Card shadow
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      ctx.beginPath();
      ctx.roundRect?.(x + 2, y + 2, CW, CH, 8) || ctx.rect(x + 2, y + 2, CW, CH);
      ctx.fill();

      // Card bg
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect?.(x, y, CW, CH, 8) || ctx.rect(x, y, CW, CH);
      ctx.fill();
      ctx.stroke();

      // Top bar gradient
      const grad = ctx.createLinearGradient(x, y, x + CW, y);
      grad.addColorStop(0, lvlClr); grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, CW, 4);

      // Avatar circle
      ctx.fillStyle = `${color}33`;
      ctx.beginPath(); ctx.arc(x + 24, y + 28, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color;
      ctx.font = 'bold 10px Inter, Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((n.employee_name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase(), x + 24, y + 28);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

      // Name
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 11px Inter, Arial, sans-serif';
      const name = n.employee_name?.length > 18 ? n.employee_name.slice(0, 16) + '…' : (n.employee_name || '');
      ctx.fillText(name, x + 44, y + 24);

      // Designation
      ctx.fillStyle = '#6b7280';
      ctx.font = '9px Inter, Arial, sans-serif';
      const desig = (n.designation || '—').length > 20 ? (n.designation).slice(0, 18) + '…' : (n.designation || '—');
      ctx.fillText(desig, x + 44, y + 37);

      // Dept badge + ID
      if (n.department) {
        ctx.fillStyle = `${color}22`;
        ctx.beginPath(); ctx.roundRect?.(x + 44, y + 48, Math.min(80, n.department.length * 6 + 10), 14, 4) || ctx.rect(x + 44, y + 48, 80, 14); ctx.fill();
        ctx.fillStyle = color;
        ctx.font = 'bold 8px Inter, Arial, sans-serif';
        ctx.fillText(n.department, x + 48, y + 58);
      }
    }

    canvas.toBlob(blob => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'OrgChart.png';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('PNG exported');
    }, 'image/png');
  }, [flat, edges, totalW, totalH]);

  // ── Print ──────────────────────────────────────────────────────────────────
  const handlePrint = () => window.print();

  // ── Ancestor path for selected node ───────────────────────────────────────
  const getPath = node => {
    if (!node) return [];
    const byId = Object.fromEntries(flat.map(n => [n.id, n]));
    const path = [];
    let cur = node;
    while (cur) {
      path.unshift(cur);
      cur = cur.reporting_manager_id ? byId[cur.reporting_manager_id] : null;
    }
    return path;
  };
  const selectedPath = useMemo(() => getPath(selected), [selected, flat]);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <AppLayout>
      <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 86px)', margin: '-24px', overflow: 'hidden' }}>

        {/* ── Toolbar ── */}
        <div style={{ background: '#fff', borderBottom: '1px solid #e2e8f0', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginRight: 4 }}>
            <div style={{ background: 'linear-gradient(135deg,#22c55e,#15803d)', borderRadius: 8, padding: 6, display: 'flex' }}><Network size={16} color="#fff"/></div>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>Organization Chart</span>
          </div>

          {/* Search */}
          <div style={{ position: 'relative', flex: 1, minWidth: 160, maxWidth: 280 }}>
            <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }}/>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search employee…"
              style={{ width: '100%', padding: '6px 8px 6px 28px', fontSize: 12, border: '1px solid #e2e8f0', borderRadius: 7, outline: 'none', boxSizing: 'border-box' }}/>
            {search && <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 7, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', display: 'flex' }}><X size={12}/></button>}
          </div>

          {/* Zoom */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f1f5f9', borderRadius: 8, padding: '3px 6px' }}>
            <button onClick={() => setScale(s => Math.max(0.15, s - 0.1))} style={tbBtn()}><ZoomOut size={14}/></button>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#475569', minWidth: 40, textAlign: 'center' }}>{Math.round(scale * 100)}%</span>
            <button onClick={() => setScale(s => Math.min(2.5, s + 0.1))}  style={tbBtn()}><ZoomIn size={14}/></button>
          </div>

          <button onClick={fitToScreen} style={tbBtnLabel()}><Maximize2 size={13}/> Fit</button>
          <button onClick={() => setShowInactive(s => !s)} style={tbBtnLabel(showInactive ? '#fef2f2' : '#f8fafc', showInactive ? '#dc2626' : '#475569')}>
            {showInactive ? <Eye size={13}/> : <EyeOff size={13}/>} {showInactive ? 'All' : 'Active'}
          </button>
          <button onClick={load}        style={tbBtnLabel()}><RefreshCw size={13}/> Refresh</button>

          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            <button onClick={exportPNG}  style={tbBtnLabel('#eff6ff','#1d4ed8')}><Download size={13}/> PNG</button>
            <button onClick={handlePrint} style={tbBtnLabel('#f5f3ff','#7c3aed')}><Printer size={13}/> Print</button>
          </div>

          <div style={{ fontSize: 11, color: '#9ca3af', borderLeft: '1px solid #e2e8f0', paddingLeft: 10 }}>
            {flat.length} node{flat.length !== 1 ? 's' : ''}
            {highlighted.size > 0 && <span style={{ color: '#3b82f6', marginLeft: 6 }}>· {highlighted.size} found</span>}
          </div>
        </div>

        {/* ── Hierarchy path breadcrumb ── */}
        {selectedPath.length > 0 && (
          <div style={{ background: '#fffbeb', borderBottom: '1px solid #fde68a', padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', flexShrink: 0 }}>
            <span style={{ fontSize: 11, color: '#92400e', fontWeight: 600, marginRight: 4 }}>Reporting path:</span>
            {selectedPath.map((n, i) => (
              <React.Fragment key={n.id}>
                {i > 0 && <ChevronRight size={12} style={{ color: '#d97706' }}/>}
                <span style={{ fontSize: 11, color: '#92400e', fontWeight: i === selectedPath.length - 1 ? 700 : 400 }}>{n.employee_name}</span>
              </React.Fragment>
            ))}
            <button onClick={() => setSelected(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', display: 'flex' }}><X size={13}/></button>
          </div>
        )}

        {/* ── Main canvas ── */}
        <div
          ref={containerRef}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          style={{ flex: 1, overflow: 'hidden', background: '#f1f5f9', cursor: dragging ? 'grabbing' : 'grab', position: 'relative' }}
        >
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12 }}>
              <Loader2 size={26} style={{ animation: 'spin 1s linear infinite', color: '#22c55e' }}/>
              <span style={{ color: '#64748b' }}>Building organization chart…</span>
            </div>
          ) : flat.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12, color: '#94a3b8' }}>
              <Network size={52} style={{ opacity: .2 }}/>
              <div style={{ fontSize: 15, fontWeight: 600 }}>No organization data yet</div>
              <div style={{ fontSize: 13 }}>Add employees in the Organization Structure page first.</div>
            </div>
          ) : (
            /* Transform wrapper */
            <div style={{ transform: `translate(${panX}px,${panY}px) scale(${scale})`, transformOrigin: '0 0', position: 'absolute' }}>

              {/* SVG connecting lines */}
              <svg style={{ position: 'absolute', top: 0, left: 0, width: totalW, height: totalH, overflow: 'visible', pointerEvents: 'none', zIndex: 0 }}>
                {edges.map((e, i) => {
                  const midY = (e.py + e.cy) / 2;
                  return (
                    <path key={i}
                      d={`M ${e.px} ${e.py} L ${e.px} ${midY} L ${e.cx} ${midY} L ${e.cx} ${e.cy}`}
                      fill="none" stroke="#94a3b8" strokeWidth={1.5} strokeLinecap="round"
                    />
                  );
                })}
              </svg>

              {/* Cards */}
              <div style={{ position: 'relative', width: totalW, height: totalH, zIndex: 1 }}>
                {flat.map(node => (
                  <OrgCard
                    key={node.id}
                    node={node}
                    isHighlighted={highlighted.has(node.id)}
                    isSelected={selected?.id === node.id}
                    onClick={n => setSelected(prev => prev?.id === n.id ? null : n)}
                    onToggle={toggleCollapse}
                    collapsed={collapsed}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Zoom hint */}
          {!loading && flat.length > 0 && (
            <div style={{ position: 'absolute', bottom: 12, left: 16, fontSize: 10, color: '#94a3b8', background: 'rgba(255,255,255,0.8)', padding: '3px 8px', borderRadius: 6, pointerEvents: 'none' }}>
              Scroll to zoom · Drag to pan · Click card to view details
            </div>
          )}
        </div>

        {/* ── Employee detail panel (right side) ── */}
        {selected && (
          <div style={{
            position: 'absolute', right: 0, top: 0, bottom: 0, width: 280, background: '#fff',
            borderLeft: '1px solid #e2e8f0', boxShadow: '-4px 0 20px rgba(0,0,0,0.08)',
            zIndex: 100, overflowY: 'auto', display: 'flex', flexDirection: 'column',
          }}>
            {/* Panel header */}
            <div style={{ background: `linear-gradient(135deg,${getLvlColor(selected._depth||0)},${getDeptColor(selected.department)})`, padding: '20px 16px 16px', color: '#fff', flexShrink: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                <button onClick={() => setSelected(null)} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: 6, cursor: 'pointer', color: '#fff', display: 'flex', padding: 4 }}>
                  <X size={16}/>
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {photoSrc(selected) ? (
                  <img src={photoSrc(selected)} alt={selected.employee_name} style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover', border: '3px solid rgba(255,255,255,0.4)', flexShrink: 0 }}/>
                ) : (
                  <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 700, flexShrink: 0 }}>
                    {(selected.employee_name||'?').split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase()}
                  </div>
                )}
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{selected.employee_name}</div>
                  <div style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>{selected.designation || '—'}</div>
                </div>
              </div>
            </div>

            {/* Panel body */}
            <div style={{ padding: 16, flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <InfoRow label="Employee ID"   value={selected.employee_id} mono />
              <InfoRow label="Department"    value={selected.department}  badge color={getDeptColor(selected.department)} />
              <InfoRow label="Status"        value={selected.employee_status}
                badge color={selected.employee_status==='active'?'#15803d':'#dc2626'}
                bg={selected.employee_status==='active'?'#f0fdf4':'#fef2f2'} />
              {selected.email         && <InfoRow label="Email"   value={selected.email}   icon={<Mail   size={12}/>}/>}
              {selected.contact_number && <InfoRow label="Phone"  value={selected.contact_number} icon={<Phone size={12}/>}/>}

              {/* Reporting path */}
              {selectedPath.length > 1 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Reporting Path</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {selectedPath.map((n, i) => (
                      <div key={n.id} style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: i * 12 }}>
                        {i > 0 && <div style={{ width: 1, height: 12, background: '#e5e7eb', marginLeft: -6, marginRight: 2 }}/>}
                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: i === selectedPath.length-1 ? '#22c55e' : '#cbd5e1', flexShrink: 0 }}/>
                        <span style={{ fontSize: 12, color: i === selectedPath.length-1 ? '#0f172a' : '#6b7280', fontWeight: i === selectedPath.length-1 ? 600 : 400 }}>{n.employee_name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Direct reports */}
              {selected.children?.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Direct Reports ({selected.children.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {selected.children.map(c => (
                      <div key={c.id} onClick={() => setSelected(c)}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: '#f9fafb', borderRadius: 8, cursor: 'pointer', border: '1px solid #f3f4f6' }}>
                        <div style={{ width: 28, height: 28, borderRadius: '50%', background: `${getDeptColor(c.department)}30`, color: getDeptColor(c.department), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, flexShrink: 0 }}>
                          {(c.employee_name||'?').split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase()}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#1f2937', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.employee_name}</div>
                          <div style={{ fontSize: 10, color: '#9ca3af' }}>{c.designation || '—'}</div>
                        </div>
                        <ChevronRight size={12} style={{ color: '#d1d5db', flexShrink: 0 }}/>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Print styles */}
      <style>{`
        @keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        @media print {
          body > * { display: none !important; }
          .print-chart { display: block !important; }
        }
      `}</style>
    </AppLayout>
  );
}

// ── Helper components ──────────────────────────────────────────────────────────
const InfoRow = ({ label, value, mono, badge, color, bg, icon }) => (
  <div>
    <div style={{ fontSize: 10, fontWeight: 600, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 2 }}>{label}</div>
    {badge ? (
      <span style={{ padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 600, background: bg || (color + '20'), color }}>
        {value}
      </span>
    ) : (
      <div style={{ fontSize: 13, color: '#1f2937', fontFamily: mono ? 'monospace' : 'inherit', display: 'flex', alignItems: 'center', gap: 5 }}>
        {icon && <span style={{ color: '#9ca3af' }}>{icon}</span>}{value || '—'}
      </div>
    )}
  </div>
);

const tbBtn = () => ({
  background: 'none', border: 'none', cursor: 'pointer', color: '#475569',
  display: 'flex', alignItems: 'center', padding: '4px 6px', borderRadius: 6,
});
const tbBtnLabel = (bg = '#f8fafc', color = '#475569') => ({
  display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px',
  background: bg, color, border: `1px solid #e2e8f0`, borderRadius: 7,
  fontSize: 11, fontWeight: 600, cursor: 'pointer',
});
