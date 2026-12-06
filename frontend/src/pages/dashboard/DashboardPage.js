import React, { useState, useEffect } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getManagementDashboardAPI } from '../../api/management';
import {
  TrendingUp, DollarSign, ShoppingCart, Users, Package, Truck,
  AlertCircle, Clock, Loader2, CheckCircle2, FolderKanban,
  HardHat, CalendarOff, UserCheck, AlertTriangle, BarChart3,
  Boxes, ArrowUpRight, ArrowDownRight, Factory
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmtAEDFull = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const PO_STATUS_COLOR = { draft: '#6b7280', submitted: '#d97706', approved: '#1d4ed8', ordered: '#7c3aed', received: '#15803d', cancelled: '#dc2626' };
const PROJ_STATUS_COLOR = { active: '#15803d', on_hold: '#d97706', completed: '#1d4ed8', cancelled: '#dc2626' };

function KpiCard({ icon: Icon, label, value, sub, color, bg, change }) {
  return (
    <div style={{ background: 'white', borderRadius: 12, padding: '16px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{label}</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: '#111827', lineHeight: 1.1 }}>{value}</div>
        {sub && <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>{sub}</div>}
        {change !== undefined && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginTop: 4 }}>
            {change >= 0 ? <ArrowUpRight size={12} color="#15803d" /> : <ArrowDownRight size={12} color="#dc2626" />}
            <span style={{ fontSize: 11, fontWeight: 600, color: change >= 0 ? '#15803d' : '#dc2626' }}>{Math.abs(change)}% vs last month</span>
          </div>
        )}
      </div>
      <div style={{ width: 42, height: 42, borderRadius: 10, background: bg || '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={20} color={color || '#15803d'} />
      </div>
    </div>
  );
}

function ProgressBar({ pct, color }) {
  const p = Math.min(100, Math.max(0, parseFloat(pct || 0)));
  const c = p >= 100 ? '#15803d' : p >= 60 ? '#1d4ed8' : p >= 30 ? '#d97706' : '#dc2626';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 7, borderRadius: 4, background: '#f1f5f9', overflow: 'hidden' }}>
        <div style={{ width: `${p}%`, height: '100%', background: color || c, borderRadius: 4, transition: 'width 0.5s ease' }} />
      </div>
      <span style={{ fontSize: 11, fontWeight: 700, color: '#374151', minWidth: 30, textAlign: 'right' }}>{p.toFixed(0)}%</span>
    </div>
  );
}

function SectionHeader({ title, badge, badgeColor }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#111827', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{title}</div>
      {badge !== undefined && (
        <span style={{ padding: '2px 10px', borderRadius: 999, background: (badgeColor || '#15803d') + '15', color: badgeColor || '#15803d', fontSize: 11, fontWeight: 700 }}>{badge}</span>
      )}
    </div>
  );
}

function EmptyState({ icon: Icon, text }) {
  return (
    <div style={{ textAlign: 'center', padding: '28px 16px', color: '#9ca3af' }}>
      <Icon size={28} style={{ margin: '0 auto 8px', display: 'block', opacity: 0.35 }} />
      <div style={{ fontSize: 12 }}>{text}</div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [dash, setDash] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getManagementDashboardAPI()
      .then(r => setDash(r.data.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const revMtd  = dash?.revenue?.this_month || 0;
  const revLast = dash?.revenue?.last_month || 0;
  const revChange = revLast > 0 ? Math.round(((revMtd - revLast) / revLast) * 100) : null;

  const chartData = (() => {
    if (!dash) return [];
    const map = {};
    (dash.monthly_revenue   || []).forEach(r => { map[r.month] = { month: r.month, revenue: parseFloat(r.revenue || 0), purchases: 0 }; });
    (dash.monthly_purchases || []).forEach(p => {
      if (!map[p.month]) map[p.month] = { month: p.month, revenue: 0, purchases: 0 };
      map[p.month].purchases = parseFloat(p.purchases || 0);
    });
    return Object.values(map).sort((a, b) => a.month.localeCompare(b.month)).map(d => ({ ...d, month: d.month.slice(5) }));
  })();

  const projects    = dash?.projects || [];
  const onLeave     = dash?.on_leave_today || [];
  const activeEmps  = dash?.active_employees || [];
  const recentPOs   = dash?.recent_pos || [];
  const topInv      = dash?.top_inventory || [];
  const lowStock    = dash?.low_stock || [];
  const prodOrders  = dash?.production_orders || [];
  const ps          = dash?.project_stats || {};

  return (
    <AppLayout title="Dashboard">

      {/* ── Welcome Banner ─────────────────────────────────────────────────── */}
      <div style={{ background: 'linear-gradient(135deg, #0d2416, #15803d)', borderRadius: 16, padding: '20px 28px', marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', right: -20, top: -20, width: 180, height: 180, borderRadius: '50%', background: 'rgba(255,255,255,0.04)' }} />
        <div style={{ position: 'absolute', right: 60, bottom: -40, width: 140, height: 140, borderRadius: '50%', background: 'rgba(255,255,255,0.04)' }} />
        <div>
          <h2 style={{ color: 'white', margin: '0 0 3px', fontSize: 17, fontWeight: 700 }}>Good {getGreeting()}, {user?.firstName}!</h2>
          <p style={{ color: 'rgba(255,255,255,0.6)', margin: 0, fontSize: 12 }}>
            {new Date().toLocaleDateString('en-AE', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} — RSP EXIM Operational Dashboard
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Role</div>
          <div style={{ color: '#4ade80', fontSize: 13, fontWeight: 700 }}>{user?.roleName}</div>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
          <Loader2 size={32} style={{ margin: '0 auto 12px', display: 'block', animation: 'spin 1s linear infinite' }} />
          Loading dashboard...
        </div>
      ) : (
        <>
          {/* ── KPI Row ──────────────────────────────────────────────────────── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14, marginBottom: 20 }}>
            <KpiCard icon={DollarSign}    label="Revenue (MTD)"       value={`AED ${fmtAED(revMtd)}`}                                     color="#15803d" bg="#f0fdf4" change={revChange} />
            <KpiCard icon={ShoppingCart}  label="Purchases (MTD)"     value={`AED ${fmtAED(dash?.purchases?.this_month)}`}                 color="#1d4ed8" bg="#eff6ff" />
            <KpiCard icon={FolderKanban}  label="Active Projects"     value={ps.active_count || 0}  sub={ps.overdue_count > 0 ? `${ps.overdue_count} overdue` : 'All on track'} color="#7c3aed" bg="#f5f3ff" />
            <KpiCard icon={UserCheck}     label="Active Employees"    value={dash?.hr?.active_employees || 0} sub={`${onLeave.length} on leave today`} color="#0284c7" bg="#f0f9ff" />
            <KpiCard icon={Boxes}         label="Inventory Value"     value={`AED ${fmtAED(dash?.inventory?.total_value)}`} sub={lowStock.length > 0 ? `${lowStock.length} low stock` : 'Stock OK'} color="#16a34a" bg="#f0fdf4" />
            <KpiCard icon={Truck}         label="Shipments in Transit" value={dash?.logistics?.in_transit || 0}             sub="active shipments"     color="#0891b2" bg="#ecfeff" />
          </div>

          {/* ── Projects Table ───────────────────────────────────────────────── */}
          <div style={{ background: 'white', borderRadius: 12, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9', marginBottom: 20 }}>
            <SectionHeader title="Running Projects" badge={`${ps.active_count || 0} active · ${ps.on_hold_count || 0} on hold · ${ps.completed_count || 0} completed`} badgeColor="#7c3aed" />
            {projects.length === 0 ? (
              <EmptyState icon={FolderKanban} text="No active projects" />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: 11, textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Project</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: 11, textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Customer</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: 11, textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb', minWidth: 160 }}>Progress</th>
                      <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 600, color: '#6b7280', fontSize: 11, textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Status</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600, color: '#6b7280', fontSize: 11, textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Deadline</th>
                      <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 600, color: '#6b7280', fontSize: 11, textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Days Left</th>
                      <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600, color: '#6b7280', fontSize: 11, textTransform: 'uppercase', borderBottom: '1px solid #e5e7eb' }}>Budget (AED)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.map((p, i) => {
                      const daysLeft = parseInt(p.days_remaining);
                      const isOverdue = daysLeft < 0;
                      const isNear = daysLeft >= 0 && daysLeft <= 7;
                      return (
                        <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#fafafa' }}>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ fontWeight: 700, color: '#111827', fontSize: 12 }}>{p.project_name}</div>
                            <div style={{ fontSize: 10, color: '#9ca3af', fontFamily: 'monospace' }}>{p.project_number}</div>
                            {p.project_manager && <div style={{ fontSize: 10, color: '#6b7280', marginTop: 1 }}>PM: {p.project_manager}</div>}
                          </td>
                          <td style={{ padding: '10px 12px', fontSize: 12, color: '#374151' }}>{p.customer_name || '—'}</td>
                          <td style={{ padding: '10px 12px', minWidth: 160 }}>
                            <ProgressBar pct={p.completion_percentage} />
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: (PROJ_STATUS_COLOR[p.status] || '#6b7280') + '15', color: PROJ_STATUS_COLOR[p.status] || '#6b7280', textTransform: 'capitalize' }}>{p.status}</span>
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, color: isOverdue ? '#dc2626' : '#374151', fontWeight: isOverdue ? 700 : 400 }}>
                            {p.estimated_end_date ? p.estimated_end_date.slice(0, 10) : '—'}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            {p.estimated_end_date ? (
                              <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: isOverdue ? '#fef2f2' : isNear ? '#fffbeb' : '#f0fdf4', color: isOverdue ? '#dc2626' : isNear ? '#d97706' : '#15803d' }}>
                                {isOverdue ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d`}
                              </span>
                            ) : '—'}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, fontWeight: 600, color: '#1d4ed8' }}>
                            {parseFloat(p.approved_budget || 0) > 0 ? fmtAEDFull(p.approved_budget) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ── Middle Row: HR + Purchase + Inventory ──────────────────────── */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 20 }}>

            {/* HR Snapshot */}
            <div style={{ background: 'white', borderRadius: 12, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9' }}>
              <SectionHeader title="People at Work" badge={activeEmps.length} badgeColor="#15803d" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {activeEmps.length === 0 ? <EmptyState icon={Users} text="No attendance data today" /> : activeEmps.map((e, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: i < activeEmps.length - 1 ? '1px solid #f8fafc' : 'none' }}>
                    <div style={{ width: 30, height: 30, borderRadius: '50%', background: '#dcfce7', color: '#15803d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0 }}>
                      {(e.full_name || 'U').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#111827' }}>{e.full_name}</div>
                      <div style={{ fontSize: 10, color: '#9ca3af' }}>{e.designation || e.employee_code}</div>
                    </div>
                    {e.check_in && (
                      <span style={{ fontSize: 10, color: '#15803d', fontWeight: 600, background: '#f0fdf4', padding: '1px 6px', borderRadius: 999 }}>
                        In {e.check_in?.slice(0, 5)}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {onLeave.length > 0 && (
                <>
                  <div style={{ margin: '12px 0 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, height: 1, background: '#f1f5f9' }} />
                    <span style={{ fontSize: 10, color: '#9ca3af', fontWeight: 600, textTransform: 'uppercase' }}>On Leave Today</span>
                    <div style={{ flex: 1, height: 1, background: '#f1f5f9' }} />
                  </div>
                  {onLeave.map((e, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: i < onLeave.length - 1 ? '1px solid #f8fafc' : 'none' }}>
                      <div style={{ width: 30, height: 30, borderRadius: '50%', background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0 }}>
                        {(e.full_name || 'U').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#111827' }}>{e.full_name}</div>
                        <div style={{ fontSize: 10, color: '#9ca3af' }}>{e.leave_name} · returns {e.end_date?.slice(0, 10)}</div>
                      </div>
                      <span style={{ fontSize: 10, background: '#fef3c7', color: '#d97706', padding: '1px 7px', borderRadius: 999, fontWeight: 700 }}>
                        {e.days_left >= 0 ? `${e.days_left}d left` : 'today'}
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>

            {/* Purchase Orders */}
            <div style={{ background: 'white', borderRadius: 12, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9' }}>
              <SectionHeader title="Recent Purchase Orders" badge={recentPOs.length} badgeColor="#1d4ed8" />
              {recentPOs.length === 0 ? <EmptyState icon={ShoppingCart} text="No purchase orders yet" /> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {recentPOs.map((po, i) => {
                    const isDeliveryPast = po.delivery_date && new Date(po.delivery_date) < new Date() && po.status !== 'received';
                    return (
                      <div key={i} style={{ padding: '9px 0', borderBottom: i < recentPOs.length - 1 ? '1px solid #f8fafc' : 'none' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 3 }}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 12, color: '#1d4ed8' }}>{po.po_number}</span>
                          <span style={{ padding: '1px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: (PO_STATUS_COLOR[po.status] || '#6b7280') + '15', color: PO_STATUS_COLOR[po.status] || '#6b7280', textTransform: 'capitalize' }}>{po.status}</span>
                        </div>
                        <div style={{ fontSize: 11, color: '#374151', marginBottom: 2 }}>{po.supplier_name || 'Unknown Supplier'}</div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#111827' }}>AED {fmtAEDFull(po.total_amount)}</span>
                          {po.delivery_date && (
                            <span style={{ fontSize: 10, color: isDeliveryPast ? '#dc2626' : '#6b7280', fontWeight: isDeliveryPast ? 700 : 400 }}>
                              {isDeliveryPast ? 'Overdue: ' : 'Delivery: '}{po.delivery_date?.slice(0, 10)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inventory */}
            <div style={{ background: 'white', borderRadius: 12, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9' }}>
              <SectionHeader title="Inventory Stock" badge={`${dash?.inventory?.total_products || 0} products`} badgeColor="#16a34a" />
              {topInv.length === 0 ? <EmptyState icon={Boxes} text="No stock on hand" /> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {topInv.map((item, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', borderBottom: i < topInv.length - 1 ? '1px solid #f8fafc' : 'none' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.product_name}</div>
                        <div style={{ fontSize: 10, color: '#9ca3af' }}>Qty: {parseFloat(item.quantity).toLocaleString()} · Avail: {parseFloat(item.available_qty || 0).toLocaleString()}</div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#15803d' }}>AED {fmtAED(item.total_value)}</div>
                        <div style={{ fontSize: 10, color: '#9ca3af' }}>@ {fmtAED(item.avg_cost)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {lowStock.length > 0 && (
                <>
                  <div style={{ margin: '12px 0 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, height: 1, background: '#f1f5f9' }} />
                    <span style={{ fontSize: 10, color: '#dc2626', fontWeight: 700, textTransform: 'uppercase' }}>Low Stock Alert</span>
                    <div style={{ flex: 1, height: 1, background: '#f1f5f9' }} />
                  </div>
                  {lowStock.map((item, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 0' }}>
                      <span style={{ fontSize: 11, color: '#374151', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.product_name}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#dc2626', background: '#fef2f2', padding: '1px 8px', borderRadius: 999, flexShrink: 0 }}>
                        {parseFloat(item.quantity || 0)} left
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* ── Bottom Row: Chart + Production + Pending ───────────────────── */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 16 }}>

            {/* Revenue vs Purchases Chart */}
            <div style={{ background: 'white', borderRadius: 12, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9' }}>
              <SectionHeader title="Revenue vs Purchases (Last 6 Months)" badge="Monthly" badgeColor="#15803d" />
              {chartData.length === 0 ? (
                <EmptyState icon={BarChart3} text="No transaction data yet" />
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="cRev" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor="#15803d" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#15803d" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="cPur" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%"  stopColor="#1d4ed8" stopOpacity={0.1} />
                        <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} tickFormatter={v => `${(v/1000).toFixed(0)}K`} />
                    <Tooltip formatter={v => [`AED ${v.toLocaleString()}`, '']} />
                    <Legend />
                    <Area type="monotone" dataKey="revenue"   name="Revenue"   stroke="#15803d" strokeWidth={2} fill="url(#cRev)" />
                    <Area type="monotone" dataKey="purchases" name="Purchases" stroke="#1d4ed8" strokeWidth={2} fill="url(#cPur)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Production Orders */}
            <div style={{ background: 'white', borderRadius: 12, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9' }}>
              <SectionHeader title="Production" badge={prodOrders.length || (dash?.production?.active_orders || 0)} badgeColor="#7c3aed" />
              {prodOrders.length === 0 ? (
                <EmptyState icon={Factory} text="No active production orders" />
              ) : prodOrders.map((po, i) => (
                <div key={i} style={{ padding: '8px 0', borderBottom: i < prodOrders.length - 1 ? '1px solid #f8fafc' : 'none' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 11, fontWeight: 700, color: '#7c3aed' }}>{po.order_number}</span>
                    <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 999, background: '#f5f3ff', color: '#7c3aed', textTransform: 'capitalize' }}>{po.status?.replace('_', ' ')}</span>
                  </div>
                  <div style={{ fontSize: 11, color: '#374151', marginBottom: 4 }}>{po.product_name || '—'}</div>
                  <div style={{ fontSize: 10, color: '#9ca3af' }}>
                    Qty: {po.produced_qty || 0} / {po.planned_qty} · Due: {po.planned_end?.slice(0, 10) || '—'}
                  </div>
                  <ProgressBar pct={po.planned_qty > 0 ? (po.produced_qty / po.planned_qty) * 100 : 0} />
                </div>
              ))}
            </div>

            {/* Pending Actions */}
            <div style={{ background: 'white', borderRadius: 12, padding: '18px 20px', boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #f1f5f9' }}>
              <SectionHeader title="Pending Actions" badge={Object.values(dash?.pending_actions || {}).reduce((a, b) => a + (b || 0), 0)} badgeColor="#dc2626" />
              {[
                { label: 'Purchase Requests', count: dash?.pending_actions?.pr_pending,     icon: ShoppingCart, color: '#1d4ed8', action: 'Awaiting Approval' },
                { label: 'Purchase Orders',   count: dash?.pending_actions?.po_pending,     icon: Package,      color: '#d97706', action: 'Pending Approval' },
                { label: 'Leave Requests',    count: dash?.pending_actions?.leave_pending,  icon: CalendarOff,  color: '#7c3aed', action: 'Needs Review' },
                { label: 'Overdue Invoices',  count: dash?.pending_actions?.overdue_invoices, icon: AlertCircle, color: '#dc2626', action: 'Payment Overdue' },
              ].map((item, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: i < 3 ? '1px solid #f8fafc' : 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: item.color + '15', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <item.icon size={15} color={item.color} />
                    </div>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#111827' }}>{item.label}</div>
                      <div style={{ fontSize: 10, color: '#6b7280' }}>{item.action}</div>
                    </div>
                  </div>
                  <span style={{ width: 26, height: 26, borderRadius: '50%', background: item.color + '15', color: item.color, fontWeight: 800, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{item.count || 0}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </AppLayout>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}
