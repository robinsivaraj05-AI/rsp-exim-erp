import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, PhoneCall } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { getServiceDashboardAPI } from '../../api/service';
import { Card, Header, Table, Pill, Section, td, fmt, dt, mins, btn, G, R, A } from './ui';

export default function ServiceDashboardPage() {
  const [d, setD] = useState(null);
  const nav = useNavigate();
  useEffect(() => { getServiceDashboardAPI().then((r) => setD(r.data.data)).catch(() => {}); }, []);
  if (!d) return <AppLayout title="Service Dashboard"><div style={{ padding: 30, color: '#94a3b8' }}>Loading…</div></AppLayout>;
  return (
    <AppLayout title="Service Dashboard">
      <Header title="Lift Service" sub="Breakdowns, maintenance visits, contracts and certificates at a glance">
        <button style={btn(R)} onClick={() => nav('/service/calls?new=1')}><PhoneCall size={13} /> Log a breakdown call</button>
      </Header>
      {d.calls.trapped_open > 0 && (
        <div onClick={() => nav('/service/calls')} style={{ cursor: 'pointer', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', borderRadius: 10, padding: '10px 14px', marginBottom: 14, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
          <AlertTriangle size={16} /> {d.calls.trapped_open} open call{d.calls.trapped_open > 1 ? 's' : ''} with passengers trapped
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <Card label="Open calls" value={d.calls.open} sub={`${d.calls.emergency_open} emergency · ${d.calls.unassigned} unassigned`} color={d.calls.emergency_open ? R : '#1e293b'} onClick={() => nav('/service/calls')} />
        <Card label="Response on time" value={d.calls.sla_pct == null ? '—' : `${d.calls.sla_pct}%`} sub={`this month · average ${mins(d.calls.avg_response_min)}`} color={d.calls.sla_pct != null && d.calls.sla_pct < 90 ? A : G} />
        <Card label="Visits overdue" value={d.visits.overdue} sub={`${d.visits.due_this_week} due this week`} color={d.visits.overdue ? R : '#1e293b'} onClick={() => nav('/service/visits?status=overdue')} />
        <Card label="Visits this month" value={`${d.visits.completed_this_month} / ${d.visits.planned_this_month}`} sub="completed / planned" />
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Card label="Lifts" value={d.lifts.total} sub={`${d.lifts.out_of_service} out of service · ${d.lifts.no_cover} without cover`} color={d.lifts.out_of_service ? R : '#1e293b'} onClick={() => nav('/service/lifts')} />
        <Card label="Active contracts" value={d.contracts.active} sub={`${d.contracts.expiring_60} expire within 60 days · ${d.contracts.expired} expired`} onClick={() => nav('/service/contracts')} />
        <Card label="Contract value / year" value={`AED ${fmt(d.contracts.annual_value)}`} sub="active contracts" color={G} />
        <Card label="Billing due" value={`AED ${fmt(d.billing.amount_due)}`} sub={`${d.billing.periods_due} contract period(s) to invoice`} color={d.billing.periods_due ? A : '#1e293b'} onClick={() => nav('/service/contracts?tab=billing')} />
        <Card label="Certificates" value={d.certificates.expiring + d.certificates.expired} sub={`${d.certificates.expiring} expiring · ${d.certificates.expired} expired · ${d.certificates.none} none`} color={d.certificates.expired ? R : d.certificates.expiring ? A : '#1e293b'} onClick={() => nav('/service/inspections')} />
      </div>
      <Section title="Open breakdown calls">
        <Table head={['Call', 'Priority', 'Lift', 'Reported', 'Waiting', 'Technician', 'Status']} empty="No open calls">
          {d.open_calls.map((c) => (
            <tr key={c.id} onClick={() => nav(`/service/calls?id=${c.id}`)} style={{ cursor: 'pointer' }}>
              <td style={td}><b>{c.call_number}</b>{c.passengers_trapped ? <div style={{ color: R, fontSize: 11, fontWeight: 700 }}>Passengers trapped</div> : null}</td>
              <td style={td}><Pill value={c.priority} /></td>
              <td style={td}>{c.unit_code}<div style={{ fontSize: 11, color: '#64748b' }}>{c.building_name}</div></td>
              <td style={td}>{dt(c.reported_at)}</td>
              <td style={{ ...td, color: c.waiting_min > c.sla_response_min ? R : '#1e293b', fontWeight: 700 }}>{c.waiting_min == null ? 'on site' : mins(c.waiting_min)}</td>
              <td style={td}>{c.technician_name || <span style={{ color: A }}>Not assigned</span>}</td>
              <td style={td}><Pill value={c.status} /></td>
            </tr>
          ))}
        </Table>
      </Section>
      <Section title="Contracts expiring within 60 days">
        <Table head={['Contract', 'Customer', 'Lifts', 'Ends', 'Days left', 'Value']} empty="None">
          {d.expiring_contracts.map((c) => (
            <tr key={c.id} onClick={() => nav(`/service/contracts?id=${c.id}`)} style={{ cursor: 'pointer' }}>
              <td style={td}><b>{c.contract_number}</b></td><td style={td}>{c.customer_name}</td><td style={td}>{c.lift_count}</td>
              <td style={td}>{c.end_date}</td><td style={{ ...td, color: c.days_to_expiry <= 30 ? R : A, fontWeight: 700 }}>{c.days_to_expiry}</td>
              <td style={td}>AED {fmt(c.contract_value)}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </AppLayout>
  );
}
