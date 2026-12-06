import React, { useState } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getProfitLossAPI, getBalanceSheetAPI, getTrialBalanceAPI } from '../../api/finance';
import { BarChart2, Scale, List, Download, Loader2, RefreshCw } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import toast from 'react-hot-toast';

const fmt = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

const downloadCSV = (rows, filename) => {
  const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
};

export default function FinancialReportsPage() {
  const [tab, setTab] = useState('pl');
  const [loading, setLoading] = useState(false);
  const [plData, setPlData] = useState(null);
  const [bsData, setBsData] = useState(null);
  const [tbData, setTbData] = useState(null);
  const [plDates, setPlDates] = useState({ from: `${new Date().getFullYear()}-01-01`, to: new Date().toISOString().split('T')[0] });
  const [bsDate, setBsDate] = useState(new Date().toISOString().split('T')[0]);
  const [tbDate, setTbDate] = useState(new Date().toISOString().split('T')[0]);

  const loadPL = async () => {
    setLoading(true);
    try {
      const { data } = await getProfitLossAPI({ from_date: plDates.from, to_date: plDates.to });
      setPlData(data.data);
    } catch { toast.error('Failed to load P&L'); }
    setLoading(false);
  };

  const loadBS = async () => {
    setLoading(true);
    try {
      const { data } = await getBalanceSheetAPI({ as_of_date: bsDate });
      setBsData(data.data);
    } catch { toast.error('Failed to load Balance Sheet'); }
    setLoading(false);
  };

  const loadTB = async () => {
    setLoading(true);
    try {
      const { data } = await getTrialBalanceAPI({ as_of_date: tbDate });
      setTbData(data.data);
    } catch { toast.error('Failed to load Trial Balance'); }
    setLoading(false);
  };

  const exportPL = () => {
    if (!plData) return;
    const rows = [
      ['Section', 'Account Code', 'Account Name', 'Amount (AED)'],
      ...plData.revenue.items.map(i => ['Revenue', i.account_code, i.account_name, i.amount]),
      ['Revenue', 'TOTAL', 'Total Revenue', plData.revenue.total],
      ...plData.cogs.items.map(i => ['COGS', i.account_code, i.account_name, i.amount]),
      ['COGS', 'TOTAL', 'Total COGS', plData.cogs.total],
      ['', '', 'GROSS PROFIT', plData.gross_profit],
      ...plData.operating_expenses.items.map(i => ['Operating Expenses', i.account_code, i.account_name, i.amount]),
      ['Operating Expenses', 'TOTAL', 'Total Opex', plData.operating_expenses.total],
      ['', '', 'NET PROFIT / (LOSS)', plData.net_profit],
    ];
    downloadCSV(rows, `profit-loss-${plDates.from}-to-${plDates.to}.csv`);
  };

  const exportBS = () => {
    if (!bsData) return;
    const rows = [
      ['Section', 'Account Code', 'Account Name', 'Amount (AED)'],
      ...bsData.assets.items.map(i => ['Assets', i.account_code, i.account_name, i.amount]),
      ['Assets', 'TOTAL', 'Total Assets', bsData.assets.total],
      ...bsData.liabilities.items.map(i => ['Liabilities', i.account_code, i.account_name, i.amount]),
      ['Liabilities', 'TOTAL', 'Total Liabilities', bsData.liabilities.total],
      ...bsData.equity.items.map(i => ['Equity', i.account_code, i.account_name, i.amount]),
      ['Equity', 'TOTAL', 'Total Equity', bsData.equity.total],
      ['', '', 'Total Liabilities + Equity', bsData.total_liabilities_equity],
    ];
    downloadCSV(rows, `balance-sheet-${bsDate}.csv`);
  };

  const exportTB = () => {
    if (!tbData) return;
    const rows = [
      ['Account Code', 'Account Name', 'Type', 'Period Debit', 'Period Credit', 'Closing Debit', 'Closing Credit'],
      ...tbData.accounts.map(a => [a.account_code, a.account_name, a.account_type, a.period_debit, a.period_credit, a.closing_debit, a.closing_credit]),
      ['', '', 'TOTALS', '', '', tbData.totals.debit, tbData.totals.credit],
    ];
    downloadCSV(rows, `trial-balance-${tbDate}.csv`);
  };

  const Section = ({ title, items, total, color = '#374151' }) => (
    <div style={{ marginBottom: '20px' }}>
      <div style={{ background: '#f8fafc', padding: '10px 16px', fontWeight: 700, fontSize: '13px', color: '#374151', borderBottom: '1px solid #e5e7eb', borderTop: '1px solid #e5e7eb' }}>{title}</div>
      {items?.filter(i => parseFloat(i.amount) !== 0).map((item, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 16px', borderBottom: '1px solid #f1f5f9' }}>
          <span style={{ fontSize: '13.5px', color: '#374151', paddingLeft: '8px' }}>{item.account_code} — {item.account_name}</span>
          <span style={{ fontFamily: 'monospace', fontSize: '13.5px', fontWeight: 600, color: parseFloat(item.amount) < 0 ? '#dc2626' : '#374151' }}>{fmt(item.amount)}</span>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 16px', background: color + '10', borderBottom: '1px solid #e5e7eb' }}>
        <span style={{ fontWeight: 700, fontSize: '13.5px', color }}>Total {title}</span>
        <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '14px', color }}>{fmt(total)}</span>
      </div>
    </div>
  );

  return (
    <AppLayout title="Financial Reports">
      <div className="page-header">
        <div>
          <h1 className="page-title">Financial Reports</h1>
          <p className="page-subtitle">Profit & Loss, Balance Sheet, Trial Balance</p>
        </div>
      </div>

      <div className="tab-list">
        {[['pl', <><BarChart2 size={14} /> Profit & Loss</>], ['bs', <><Scale size={14} /> Balance Sheet</>], ['tb', <><List size={14} /> Trial Balance</>]].map(([key, label]) => (
          <div key={key} className={`tab-item ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>{label}</div>
        ))}
      </div>

      {/* P&L */}
      {tab === 'pl' && (
        <div>
          <div className="card" style={{ marginBottom: '16px' }}>
            <div className="card-body" style={{ padding: '14px 16px', display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">From Date</label>
                <input className="form-input" type="date" value={plDates.from} onChange={e => setPlDates(p => ({ ...p, from: e.target.value }))} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">To Date</label>
                <input className="form-input" type="date" value={plDates.to} onChange={e => setPlDates(p => ({ ...p, to: e.target.value }))} />
              </div>
              <button className="btn btn-primary" onClick={loadPL} disabled={loading}>
                {loading ? <><Loader2 size={14} /> Loading...</> : <><RefreshCw size={14} /> Generate</>}
              </button>
              {plData && <button className="btn btn-secondary" onClick={exportPL}><Download size={14} /> Export CSV</button>}
            </div>
          </div>

          {plData && (
            <>
              {/* KPI Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
                {[
                  { label: 'Total Revenue', value: plData.revenue.total, color: '#15803d', bg: '#f0fdf4' },
                  { label: 'Cost of Goods Sold', value: plData.cogs.total, color: '#dc2626', bg: '#fef2f2' },
                  { label: 'Gross Profit', value: plData.gross_profit, color: plData.gross_profit >= 0 ? '#15803d' : '#dc2626', bg: '#f0fdf4', sub: `Margin: ${plData.gross_margin}%` },
                  { label: 'Net Profit', value: plData.net_profit, color: plData.net_profit >= 0 ? '#15803d' : '#dc2626', bg: plData.net_profit >= 0 ? '#f0fdf4' : '#fef2f2', sub: `Margin: ${plData.net_margin}%` },
                ].map((k, i) => (
                  <div key={i} className="stat-card" style={{ background: k.bg, border: `1px solid ${k.color}20` }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>{k.label}</div>
                    <div style={{ fontSize: '20px', fontWeight: 800, color: k.color }}>{fmt(k.value)}</div>
                    {k.sub && <div style={{ fontSize: '12px', color: k.color, marginTop: '2px' }}>{k.sub}</div>}
                  </div>
                ))}
              </div>

              {/* Charts */}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div className="card">
                  <div className="card-header"><span className="card-title">Revenue vs Expenses</span></div>
                  <div className="card-body">
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={[{ name: 'Revenue', value: plData.revenue.total }, { name: 'COGS', value: plData.cogs.total }, { name: 'Opex', value: plData.operating_expenses.total }, { name: 'Net Profit', value: plData.net_profit }]}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `${(v / 1000).toFixed(0)}K`} />
                        <Tooltip formatter={v => [fmt(v), 'AED']} />
                        <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                          {[{ fill: '#15803d' }, { fill: '#dc2626' }, { fill: '#d97706' }, { fill: plData.net_profit >= 0 ? '#15803d' : '#dc2626' }].map((e, i) => <Cell key={i} fill={e.fill} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="card">
                  <div className="card-header"><span className="card-title">Summary</span></div>
                  <div className="card-body">
                    {[
                      ['Revenue', plData.revenue.total, '#15803d'],
                      ['(-) COGS', plData.cogs.total, '#dc2626'],
                      ['Gross Profit', plData.gross_profit, plData.gross_profit >= 0 ? '#15803d' : '#dc2626'],
                      ['(-) Opex', plData.operating_expenses.total, '#d97706'],
                      ['Net Profit', plData.net_profit, plData.net_profit >= 0 ? '#15803d' : '#dc2626'],
                    ].map(([label, val, color], i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: i < 4 ? '1px solid #f1f5f9' : 'none' }}>
                        <span style={{ fontSize: '13px', color: '#374151' }}>{label}</span>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color, fontSize: '13px' }}>{fmt(val)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Detail */}
              <div className="card">
                <div className="card-header"><span className="card-title">Profit & Loss Statement — {plDates.from} to {plDates.to}</span></div>
                <Section title="Revenue" items={plData.revenue.items} total={plData.revenue.total} color="#15803d" />
                <Section title="Cost of Goods Sold" items={plData.cogs.items} total={plData.cogs.total} color="#dc2626" />
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 16px', background: '#f0fdf4' }}>
                  <span style={{ fontWeight: 800, fontSize: '15px', color: '#15803d' }}>GROSS PROFIT</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '15px', color: plData.gross_profit >= 0 ? '#15803d' : '#dc2626' }}>{fmt(plData.gross_profit)}</span>
                </div>
                <Section title="Operating Expenses" items={plData.operating_expenses.items} total={plData.operating_expenses.total} color="#d97706" />
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 16px', background: plData.net_profit >= 0 ? '#f0fdf4' : '#fef2f2', borderTop: '2px solid', borderColor: plData.net_profit >= 0 ? '#15803d' : '#dc2626' }}>
                  <span style={{ fontWeight: 800, fontSize: '16px', color: plData.net_profit >= 0 ? '#15803d' : '#dc2626' }}>NET PROFIT / (LOSS)</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '16px', color: plData.net_profit >= 0 ? '#15803d' : '#dc2626' }}>{fmt(plData.net_profit)}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Balance Sheet */}
      {tab === 'bs' && (
        <div>
          <div className="card" style={{ marginBottom: '16px' }}>
            <div className="card-body" style={{ padding: '14px 16px', display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">As of Date</label>
                <input className="form-input" type="date" value={bsDate} onChange={e => setBsDate(e.target.value)} />
              </div>
              <button className="btn btn-primary" onClick={loadBS} disabled={loading}>
                {loading ? <><Loader2 size={14} /> Loading...</> : <><RefreshCw size={14} /> Generate</>}
              </button>
              {bsData && <button className="btn btn-secondary" onClick={exportBS}><Download size={14} /> Export CSV</button>}
            </div>
          </div>

          {bsData && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="card">
                <div className="card-header"><span className="card-title">Assets</span><span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#1d4ed8' }}>{fmt(bsData.assets.total)}</span></div>
                <Section title="Assets" items={bsData.assets.items} total={bsData.assets.total} color="#1d4ed8" />
              </div>
              <div>
                <div className="card" style={{ marginBottom: '16px' }}>
                  <div className="card-header"><span className="card-title">Liabilities</span><span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#dc2626' }}>{fmt(bsData.liabilities.total)}</span></div>
                  <Section title="Liabilities" items={bsData.liabilities.items} total={bsData.liabilities.total} color="#dc2626" />
                </div>
                <div className="card">
                  <div className="card-header"><span className="card-title">Equity</span><span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#7c3aed' }}>{fmt(bsData.equity.total)}</span></div>
                  <Section title="Equity" items={bsData.equity.items} total={bsData.equity.total} color="#7c3aed" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 16px', background: bsData.is_balanced ? '#f0fdf4' : '#fef2f2', borderRadius: '8px', marginTop: '12px' }}>
                  <span style={{ fontWeight: 800, fontSize: '14px' }}>TOTAL LIABILITIES + EQUITY</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '14px', color: bsData.is_balanced ? '#15803d' : '#dc2626' }}>{fmt(bsData.total_liabilities_equity)}</span>
                </div>
                {!bsData.is_balanced && <div style={{ padding: '8px 12px', background: '#fef2f2', borderRadius: '8px', marginTop: '8px', fontSize: '13px', color: '#dc2626' }}>⚠ Balance Sheet is not balanced</div>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Trial Balance */}
      {tab === 'tb' && (
        <div>
          <div className="card" style={{ marginBottom: '16px' }}>
            <div className="card-body" style={{ padding: '14px 16px', display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">As of Date</label>
                <input className="form-input" type="date" value={tbDate} onChange={e => setTbDate(e.target.value)} />
              </div>
              <button className="btn btn-primary" onClick={loadTB} disabled={loading}>
                {loading ? <><Loader2 size={14} /> Loading...</> : <><RefreshCw size={14} /> Generate</>}
              </button>
              {tbData && <button className="btn btn-secondary" onClick={exportTB}><Download size={14} /> Export CSV</button>}
            </div>
          </div>

          {tbData && (
            <div className="card">
              <div className="card-header">
                <span className="card-title">Trial Balance — As at {tbDate}</span>
                <span className={`badge ${tbData.totals.is_balanced ? 'badge-green' : 'badge-red'}`}>
                  {tbData.totals.is_balanced ? '✓ Balanced' : '⚠ Not Balanced'}
                </span>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead><tr>
                    <th>Code</th><th>Account Name</th><th>Type</th>
                    <th style={{ textAlign: 'right' }}>Period Debit</th>
                    <th style={{ textAlign: 'right' }}>Period Credit</th>
                    <th style={{ textAlign: 'right' }}>Balance (Dr)</th>
                    <th style={{ textAlign: 'right' }}>Balance (Cr)</th>
                  </tr></thead>
                  <tbody>
                    {tbData.accounts.map((a, i) => (
                      <tr key={i}>
                        <td style={{ fontFamily: 'monospace', fontSize: '12.5px', fontWeight: 700 }}>{a.account_code}</td>
                        <td>{a.account_name}</td>
                        <td><span className={`badge ${TYPE_COLORS[a.account_type]}`}>{a.account_type}</span></td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12.5px' }}>{parseFloat(a.period_debit) > 0 ? fmt(a.period_debit) : ''}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12.5px' }}>{parseFloat(a.period_credit) > 0 ? fmt(a.period_credit) : ''}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12.5px', color: '#1d4ed8' }}>{parseFloat(a.closing_debit) > 0 ? fmt(a.closing_debit) : ''}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12.5px', color: '#15803d' }}>{parseFloat(a.closing_credit) > 0 ? fmt(a.closing_credit) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#f8fafc' }}>
                      <td colSpan={5} style={{ padding: '11px 14px', fontWeight: 800, fontSize: '13.5px' }}>TOTALS</td>
                      <td style={{ padding: '11px 14px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: '#1d4ed8' }}>{fmt(tbData.totals.debit)}</td>
                      <td style={{ padding: '11px 14px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: '#15803d' }}>{fmt(tbData.totals.credit)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </AppLayout>
  );
}

const TYPE_COLORS = { asset: 'badge-blue', liability: 'badge-red', equity: 'badge-purple', revenue: 'badge-green', expense: 'badge-orange' };
