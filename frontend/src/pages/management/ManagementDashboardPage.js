import React, { useState, useEffect } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getManagementDashboardAPI } from '../../api/management';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { TrendingUp, ShoppingCart, Package, Users, Ship, Factory, AlertCircle, RefreshCw } from 'lucide-react';

const fmtAED = (n, compact = false) => {
  const v = parseFloat(n || 0);
  if (compact) {
    if (v >= 1000000) return `AED ${(v / 1000000).toFixed(1)}M`;
    if (v >= 1000) return `AED ${(v / 1000).toFixed(0)}K`;
  }
  return `AED ${v.toLocaleString('en-AE', { minimumFractionDigits: 0 })}`;
};

const KPICard = ({ label, value, sub, color = '#16a34a', icon: Icon }) => (
  <div className="stat-card" style={{ padding: '16px 20px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <div>
        <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</div>
        <div style={{ fontSize: '20px', fontWeight: 800, color: '#111827', marginTop: '6px', lineHeight: 1 }}>{value}</div>
        {sub && <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '4px' }}>{sub}</div>}
      </div>
      {Icon && <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: color + '15', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} color={color} /></div>}
    </div>
  </div>
);

const SectionTitle = ({ children }) => (
  <div style={{ fontSize: '13px', fontWeight: 700, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '12px', marginTop: '24px' }}>{children}</div>
);

export default function ManagementDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data: res } = await getManagementDashboardAPI();
      setData(res.data);
      setLastRefreshed(new Date());
    } catch {}
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  if (loading) return (
    <AppLayout title="Management Dashboard">
      <div style={{ textAlign: 'center', padding: '80px', color: '#9ca3af' }}>
        <div className="spinner" style={{ margin: '0 auto 16px', width: '32px', height: '32px' }} />
        <div>Loading management dashboard...</div>
      </div>
    </AppLayout>
  );

  if (!data) return (
    <AppLayout title="Management Dashboard">
      <div style={{ textAlign: 'center', padding: '80px', color: '#9ca3af' }}>
        <AlertCircle size={48} style={{ margin: '0 auto 12px', display: 'block' }} />
        <div>Unable to load dashboard data.</div>
        <button className="btn btn-primary" style={{ marginTop: '16px' }} onClick={load}>Retry</button>
      </div>
    </AppLayout>
  );

  const { revenue = {}, purchases = {}, inventory = {}, hr = {}, logistics = {}, production = {}, monthly_revenue = [], monthly_purchases = [], top_customers = [], top_products = [], pending_actions = {} } = data;

  const revenueChartData = monthly_revenue.map(m => ({ ...m, revenue: parseFloat(m.revenue || 0), purchases: 0 }));
  const purchasesChartData = monthly_purchases.map(m => ({ ...m, purchases: parseFloat(m.purchases || 0) }));
  const combinedChart = Array.from({ length: 6 }, (_, i) => ({
    month: (revenueChartData[i] || purchasesChartData[i] || {}).month || `M${i + 1}`,
    Revenue: parseFloat((monthly_revenue[i] || {}).revenue || 0),
    Purchases: parseFloat((monthly_purchases[i] || {}).purchases || 0),
  }));

  const pendingCount = (pending_actions.pr_pending || 0) + (pending_actions.po_pending || 0) + (pending_actions.leave_pending || 0) + (pending_actions.overdue_invoices || 0);

  return (
    <AppLayout title="Management Dashboard">
      <div className="page-header">
        <div>
          <h1 className="page-title">Management Dashboard</h1>
          <p className="page-subtitle">{lastRefreshed ? `Last updated: ${lastRefreshed.toLocaleTimeString()}` : 'Real-time business intelligence'}</p>
        </div>
        <button className="btn btn-secondary" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>

      {pendingCount > 0 && (
        <div style={{ padding: '12px 16px', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: '8px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <AlertCircle size={16} color="#d97706" />
          <span style={{ fontSize: '13px', color: '#92400e', fontWeight: 600 }}>
            {pendingCount} pending actions: {pending_actions.pr_pending > 0 ? `${pending_actions.pr_pending} purchase requests` : ''} {pending_actions.po_pending > 0 ? `${pending_actions.po_pending} POs awaiting approval` : ''} {pending_actions.leave_pending > 0 ? `${pending_actions.leave_pending} leave requests` : ''} {pending_actions.overdue_invoices > 0 ? `${pending_actions.overdue_invoices} overdue invoices` : ''}
          </span>
        </div>
      )}

      <SectionTitle>Revenue & Collections</SectionTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '8px' }}>
        <KPICard label="Revenue This Month" value={fmtAED(revenue.this_month, true)} icon={TrendingUp} color="#16a34a" />
        <KPICard label="Revenue Last Month" value={fmtAED(revenue.last_month, true)} icon={TrendingUp} color="#6b7280" />
        <KPICard label="YTD Revenue" value={fmtAED(revenue.ytd, true)} icon={TrendingUp} color="#2563eb" />
        <KPICard label="AR Outstanding" value={fmtAED(revenue.ar_outstanding, true)} sub="Receivables due" icon={AlertCircle} color="#dc2626" />
      </div>

      <SectionTitle>Procurement & Payables</SectionTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '8px' }}>
        <KPICard label="Purchases This Month" value={fmtAED(purchases.this_month, true)} icon={ShoppingCart} color="#7c3aed" />
        <KPICard label="Purchases YTD" value={fmtAED(purchases.ytd, true)} icon={ShoppingCart} color="#7c3aed" />
        <KPICard label="AP Outstanding" value={fmtAED(purchases.ap_outstanding, true)} sub="Payables due" icon={AlertCircle} color="#ea580c" />
        <KPICard label="Inventory Value" value={fmtAED(inventory.total_value, true)} sub={`${inventory.total_products || 0} products`} icon={Package} color="#0891b2" />
      </div>

      <SectionTitle>Operations</SectionTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '8px' }}>
        <KPICard label="Total Headcount" value={hr.total_employees || 0} sub={`${hr.active_employees || 0} active`} icon={Users} color="#16a34a" />
        <KPICard label="Monthly Payroll" value={fmtAED(hr.monthly_payroll, true)} icon={Users} color="#6b7280" />
        <KPICard label="Active Shipments" value={logistics.active_shipments || 0} sub={`${logistics.in_transit || 0} in transit`} icon={Ship} color="#2563eb" />
        <KPICard label="Production Orders" value={production.active_orders || 0} sub={`${production.in_progress || 0} in progress`} icon={Factory} color="#7c3aed" />
      </div>

      <SectionTitle>Revenue vs Purchases Trend (Last 6 Months)</SectionTitle>
      <div className="card" style={{ marginBottom: '8px' }}>
        <div style={{ padding: '16px' }}>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={combinedChart} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
              <defs>
                <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#16a34a" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#16a34a" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorPur" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6b7280' }} />
              <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} tickFormatter={v => v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `${(v / 1000).toFixed(0)}K` : v} />
              <Tooltip formatter={(value) => [`AED ${parseFloat(value).toLocaleString('en-AE')}`, '']} contentStyle={{ fontSize: '12px' }} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Area type="monotone" dataKey="Revenue" stroke="#16a34a" fill="url(#colorRev)" strokeWidth={2} dot={{ r: 3 }} />
              <Area type="monotone" dataKey="Purchases" stroke="#7c3aed" fill="url(#colorPur)" strokeWidth={2} dot={{ r: 3 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <div>
          <SectionTitle>Top 5 Customers by Revenue (YTD)</SectionTitle>
          <div className="card">
            {!top_customers?.length ? (
              <div style={{ textAlign: 'center', padding: '32px', color: '#9ca3af', fontSize: '13px' }}>No customer data yet</div>
            ) : (
              <div style={{ padding: '4px 0' }}>
                {top_customers.map((c, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', padding: '10px 16px', borderBottom: i < top_customers.length - 1 ? '1px solid #f3f4f6' : 'none' }}>
                    <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: '#f0fdf4', border: '1px solid #16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 800, color: '#16a34a', marginRight: '10px', flexShrink: 0 }}>{i + 1}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.customer_name}</div>
                      <div style={{ fontSize: '11px', color: '#9ca3af' }}>{c.invoice_count || 0} invoices</div>
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: '13px', fontWeight: 700, color: '#16a34a' }}>{fmtAED(c.total_revenue, true)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div>
          <SectionTitle>Top 5 Products by Revenue (YTD)</SectionTitle>
          <div className="card">
            {!top_products?.length ? (
              <div style={{ textAlign: 'center', padding: '32px', color: '#9ca3af', fontSize: '13px' }}>No product revenue data yet</div>
            ) : (
              <div style={{ padding: '4px 0' }}>
                {top_products.map((p, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', padding: '10px 16px', borderBottom: i < top_products.length - 1 ? '1px solid #f3f4f6' : 'none' }}>
                    <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: '#eff6ff', border: '1px solid #2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 800, color: '#2563eb', marginRight: '10px', flexShrink: 0 }}>{i + 1}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.product_name}</div>
                      <div style={{ fontSize: '11px', color: '#9ca3af' }}>{parseFloat(p.qty_sold || 0).toFixed(0)} units sold</div>
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: '13px', fontWeight: 700, color: '#2563eb' }}>{fmtAED(p.revenue, true)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <SectionTitle>Pending Actions Summary</SectionTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
        {[
          { label: 'Purchase Requests Pending', val: pending_actions.pr_pending || 0, color: '#ea580c' },
          { label: 'POs Awaiting Approval', val: pending_actions.po_pending || 0, color: '#7c3aed' },
          { label: 'Leave Requests Pending', val: pending_actions.leave_pending || 0, color: '#2563eb' },
          { label: 'Overdue Invoices', val: pending_actions.overdue_invoices || 0, color: '#dc2626' },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px', borderLeft: `3px solid ${c.color}` }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '24px', fontWeight: 800, color: c.val > 0 ? c.color : '#9ca3af', marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>
    </AppLayout>
  );
}
