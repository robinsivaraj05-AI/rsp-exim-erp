import React, { Fragment, useCallback, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { getExpenseMonthlyAPI, getExpensePnLAPI, getExpenseBalanceSheetAPI, getProjectProfitabilityAPI } from '../../api/expenses';
import { Header, Table, Card, Section, Pill, td, th, ipt, btn, fmt, label, G, R, A, B } from '../service/ui';
import { thisMonth, aed } from './ExpenseParts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const money = (n) => (Math.abs(Number(n) || 0) < 0.005 ? '—' : Number(n) < 0 ? `(${fmt(-n)})` : fmt(n));
const num = { ...td, textAlign: 'right', whiteSpace: 'nowrap' };
const strong = { ...num, fontWeight: 800 };

function Monthly() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [d, setD] = useState(null);
  const [openClass, setOpenClass] = useState(null);
  useEffect(() => { getExpenseMonthlyAPI({ year }).then((r) => setD(r.data.data)).catch(() => {}); }, [year]);
  if (!d) return null;
  const row = (title, months, total, style = {}) => (
    <tr style={style}><td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap' }}>{title}</td>{months.map((v, i) => <td key={i} style={num}>{money(v)}</td>)}<td style={strong}>{money(total)}</td></tr>
  );
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <select style={{ ...ipt, width: 110 }} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">{[0, 1, 2, 3].map((i) => new Date().getFullYear() - i).map((y) => <option key={y}>{y}</option>)}</select>
        <span style={{ fontSize: 12, color: '#64748b' }}>Posted expenses, before VAT, by the month they were incurred. Click a class to see its categories.</span>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <Card label="Direct project costs" value={aed(d.totals.direct.total)} color={A} />
        <Card label="Company overheads" value={aed(d.totals.overhead.total)} />
        <Card label="Total spend" value={aed(d.spend.total)} sub="direct + overheads" />
        <Card label="Capitalised" value={aed(d.totals.asset.total)} color="#7c3aed" />
        <Card label="Liabilities paid" value={aed(d.totals.liability.total)} color={B} />
        <Card label="Input VAT" value={aed(d.totals.vat.total)} />
      </div>
      <Table head={['Class', ...MONTHS, 'Total']}>
        {d.classes.map((c) => (
          <Fragment key={c.code}>
            <tr onClick={() => setOpenClass(openClass === c.code ? null : c.code)} style={{ cursor: 'pointer', background: c.nature === 'direct' ? '#fffbeb' : 'white' }}>
              <td style={{ ...td, fontWeight: 700, whiteSpace: 'nowrap' }}>{openClass === c.code ? '▾' : '▸'} {c.sort}. {c.name}</td>
              {c.months.map((v, i) => <td key={i} style={num}>{money(v)}</td>)}<td style={strong}>{money(c.total)}</td>
            </tr>
            {openClass === c.code && c.categories.map((x) => (
              <tr key={x.category_id} style={{ background: '#f8fafc' }}><td style={{ ...td, paddingLeft: 28, color: '#475569' }}>{x.name}</td>{x.months.map((v, i) => <td key={i} style={{ ...num, color: '#475569' }}>{money(v)}</td>)}<td style={num}>{money(x.total)}</td></tr>
            ))}
          </Fragment>
        ))}
        {row('Direct project costs', d.totals.direct.months, d.totals.direct.total, { background: '#fef3c7' })}
        {row('Company overheads', d.totals.overhead.months, d.totals.overhead.total, { background: '#f1f5f9' })}
        {row('Total spend', d.spend.months, d.spend.total, { background: '#e2e8f0' })}
      </Table>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
        <Section title={`By project (${d.year})`}>
          <Table head={['Project', 'Direct', 'Overheads charged', 'Total']} empty="No project expenses">
            {d.by_project.map((p) => <tr key={p.project_id}><td style={td}>{p.project_number} · {p.project_name}</td><td style={num}>{money(p.direct)}</td><td style={num}>{money(p.overhead)}</td><td style={strong}>{money(p.total)}</td></tr>)}
          </Table>
        </Section>
        <Section title={`By employee (${d.year})`}>
          <Table head={['Employee', 'Expenses', 'Total']} empty="No employee expenses">
            {d.by_employee.map((e) => <tr key={e.employee_id}><td style={td}>{e.employee_name}</td><td style={num}>{e.count}</td><td style={strong}>{money(e.total)}</td></tr>)}
          </Table>
        </Section>
      </div>
    </>
  );
}

function PnL({ month }) {
  const [d, setD] = useState(null);
  useEffect(() => { getExpensePnLAPI({ month }).then((r) => setD(r.data.data)).catch(() => {}); }, [month]);
  if (!d) return null;
  const head = <tr><th style={th}>Profit &amp; Loss</th><th style={{ ...th, textAlign: 'right' }}>{month}</th><th style={{ ...th, textAlign: 'right' }}>Year to date</th></tr>;
  const items = (rows, indent = 24) => rows.map((r) => <tr key={r.account_code}><td style={{ ...td, paddingLeft: indent, color: '#475569' }}>{r.account_code} {r.account_name}</td><td style={num}>{money(r.month)}</td><td style={num}>{money(r.ytd)}</td></tr>);
  const total = (title, v, color, bg = '#f8fafc') => <tr style={{ background: bg }}><td style={{ ...td, fontWeight: 800 }}>{title}</td><td style={{ ...strong, color }}>{money(v.month)}</td><td style={{ ...strong, color }}>{money(v.ytd)}</td></tr>;
  const heading = (t) => <tr><td colSpan={3} style={{ ...td, fontWeight: 800, background: '#f1f5f9', textTransform: 'uppercase', fontSize: 11, color: '#475569' }}>{t}</td></tr>;
  const tone = (v) => (v < 0 ? R : G);
  return (
    <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>{head}</thead>
        <tbody>
          {heading('Revenue')}{items(d.revenue.items)}{total('Total revenue', d.revenue)}
          {heading('Cost of revenue')}
          {d.cost_of_sales.items.length > 0 && <>{items(d.cost_of_sales.items)}{total('Cost of goods sold', d.cost_of_sales)}</>}
          {items(d.direct_project_costs.items)}{total('Direct project costs', d.direct_project_costs, A)}
          {total('Gross profit', d.gross_profit, tone(d.gross_profit.month), '#ecfdf5')}
          <tr><td style={{ ...td, fontSize: 12, color: '#64748b' }}>Gross margin</td><td style={num}>{d.margins.gross.month ?? '—'}{d.margins.gross.month != null ? '%' : ''}</td><td style={num}>{d.margins.gross.ytd ?? '—'}{d.margins.gross.ytd != null ? '%' : ''}</td></tr>
          {heading('Company overheads')}
          {d.overheads.map((g) => (
            <Fragment key={g.code}>
              <tr><td style={{ ...td, fontWeight: 700, paddingLeft: 16 }}>{g.name}</td><td style={{ ...num, fontWeight: 700 }}>{money(g.month)}</td><td style={{ ...num, fontWeight: 700 }}>{money(g.ytd)}</td></tr>
              {items(g.items, 36)}
            </Fragment>
          ))}
          {total('Total overheads', d.total_overheads)}
          {total('Operating profit', d.operating_profit, tone(d.operating_profit.month), '#ecfdf5')}
          {d.corporate_tax.items.length > 0 && <>{items(d.corporate_tax.items)}{total('Corporate tax', d.corporate_tax)}</>}
          {total('Net profit', d.net_profit, tone(d.net_profit.month), '#d1fae5')}
        </tbody>
      </table>
      <div style={{ padding: '8px 12px', fontSize: 11, color: '#94a3b8' }}>From all posted journal entries ({d.from} to {d.to}; year to date from {d.year_from}). Amounts exclude recoverable VAT. Negative amounts in brackets.</div>
    </div>
  );
}

function BalanceSheet({ month }) {
  const [d, setD] = useState(null);
  useEffect(() => { getExpenseBalanceSheetAPI({ month }).then((r) => setD(r.data.data)).catch(() => {}); }, [month]);
  if (!d) return null;
  const side = (title, s) => (
    <>
      <tr><td colSpan={2} style={{ ...td, fontWeight: 800, background: '#f1f5f9', textTransform: 'uppercase', fontSize: 11, color: '#475569' }}>{title}</td></tr>
      {s.groups.map((g) => (
        <Fragment key={g.name}>
          <tr><td style={{ ...td, fontWeight: 700, paddingLeft: 16 }}>{g.name}</td><td style={{ ...num, fontWeight: 700 }}>{money(g.total)}</td></tr>
          {g.items.map((i) => <tr key={i.account_code + i.account_name}><td style={{ ...td, paddingLeft: 36, color: '#475569' }}>{i.account_code} {i.account_name}</td><td style={num}>{money(i.balance)}</td></tr>)}
        </Fragment>
      ))}
      <tr style={{ background: '#f8fafc' }}><td style={{ ...td, fontWeight: 800 }}>Total {title.toLowerCase()}</td><td style={strong}>{money(s.total)}</td></tr>
    </>
  );
  return (
    <>
      <div style={{ marginBottom: 10 }}>{d.is_balanced ? <Pill tone="green">Balanced: assets = liabilities + equity</Pill> : <Pill tone="red">{`Out of balance by AED ${fmt(d.difference)}`}</Pill>}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 16, alignItems: 'start' }}>
        <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>Assets</th><th style={{ ...th, textAlign: 'right' }}>{d.as_of}</th></tr></thead><tbody>{side('Assets', d.assets)}</tbody></table>
        </div>
        <div style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={th}>Liabilities &amp; equity</th><th style={{ ...th, textAlign: 'right' }}>{d.as_of}</th></tr></thead>
            <tbody>{side('Liabilities', d.liabilities)}{side('Equity', d.equity)}
              <tr style={{ background: '#e2e8f0' }}><td style={{ ...td, fontWeight: 800 }}>Total liabilities &amp; equity</td><td style={strong}>{money(d.total_liabilities_equity)}</td></tr></tbody></table>
        </div>
      </div>
    </>
  );
}

function Projects() {
  const [range, setRange] = useState({ from: '', to: '' });
  const [d, setD] = useState(null);
  const load = useCallback(() => getProjectProfitabilityAPI(range).then((r) => setD(r.data)).catch(() => {}), [range]);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const pct = (v) => (v == null ? '—' : `${v}%`);
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12 }}>From</span><input type="date" style={{ ...ipt, width: 150 }} value={range.from} onChange={(e) => setRange((p) => ({ ...p, from: e.target.value }))} />
        <span style={{ fontSize: 12 }}>to</span><input type="date" style={{ ...ipt, width: 150 }} value={range.to} onChange={(e) => setRange((p) => ({ ...p, to: e.target.value }))} />
        <span style={{ fontSize: 12, color: '#64748b' }}>Blank = since the start. Direct costs = classified direct expenses + manpower + site expenses recorded in Projects.</span>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <Card label="Contract value" value={aed(d.totals.contract_value)} />
        <Card label="Invoiced" value={aed(d.totals.invoiced)} color={B} />
        <Card label="Direct costs" value={aed(d.totals.direct_costs)} color={A} />
        <Card label="Gross profit" value={aed(d.totals.gross_profit)} color={d.totals.gross_profit < 0 ? R : G} />
        <Card label="Contribution" value={aed(d.totals.contribution)} sub="after overheads charged to projects" color={d.totals.contribution < 0 ? R : G} />
      </div>
      <Table head={['Project', 'Status', 'Contract', 'Invoiced', 'Classified direct', 'Manpower', 'Site expenses', 'Direct costs', 'Gross profit', 'Margin', 'Overheads charged', 'Contribution', 'Budget used']} empty="No projects">
        {d.data.map((p) => (
          <tr key={p.project_id}>
            <td style={td}><b>{p.project_number}</b><div style={{ fontSize: 11, color: '#64748b' }}>{p.project_name}{p.customer_name ? ` · ${p.customer_name}` : ''}</div></td>
            <td style={td}><Pill value={p.status} /></td>
            <td style={num}>{money(p.contract_value)}</td><td style={num}>{money(p.invoiced)}</td>
            <td style={num} title={Object.entries(p.direct_costs.by_category).map(([k, v]) => `${k}: ${fmt(v)}`).join('\n')}>{money(p.direct_costs.classified)}</td>
            <td style={num}>{money(p.direct_costs.manpower)}</td><td style={num}>{money(p.direct_costs.site_expenses)}</td>
            <td style={{ ...num, fontWeight: 700 }}>{money(p.direct_costs.total)}</td>
            <td style={{ ...strong, color: p.gross_profit < 0 ? R : G }}>{money(p.gross_profit)}</td><td style={num}>{pct(p.gross_margin)}</td>
            <td style={num}>{money(p.project_overheads)}</td><td style={{ ...strong, color: p.contribution < 0 ? R : '#1e293b' }}>{money(p.contribution)}</td>
            <td style={{ ...num, color: p.budget_used_pct > 100 ? R : '#1e293b' }}>{pct(p.budget_used_pct)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

const TABS = [['monthly', 'Monthly expenses'], ['pnl', 'Profit & Loss'], ['bs', 'Balance Sheet'], ['projects', 'Project profitability']];

export default function ExpenseReportsPage() {
  const [tab, setTab] = useState('monthly');
  const [month, setMonth] = useState(thisMonth());
  return (
    <AppLayout title="Financial Reports">
      <Header title="Monthly Financial Reports" sub="Expenses by class, Profit & Loss, Balance Sheet and project profitability">
        {['pnl', 'bs'].includes(tab) && <input type="month" style={{ ...ipt, width: 160 }} value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} aria-label="Report month" />}
        <button style={btn('#f1f5f9', '#475569')} onClick={() => window.print()}><Printer size={13} /> Print</button>
      </Header>
      <div className="tab-list" style={{ marginBottom: 12 }}>
        {TABS.map(([k, l]) => <button key={k} className={`tab-item${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'monthly' && <Monthly />}
      {tab === 'pnl' && <PnL month={month} />}
      {tab === 'bs' && <BalanceSheet month={month} />}
      {tab === 'projects' && <Projects />}
      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 10 }}>{label('all amounts in AED')}.</div>
    </AppLayout>
  );
}
