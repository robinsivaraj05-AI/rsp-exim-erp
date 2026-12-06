import React, { useState, useEffect } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getCompanySettingsAPI, updateCompanySettingsAPI, getDepartmentsAPI, createDepartmentAPI, getCurrenciesAPI } from '../../api/master';
import { Save, Building2, Loader2, Plus, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

export default function CompanySettingsPage() {
  const { isSuperAdmin } = useAuth();
  const [tab, setTab] = useState('company');
  const [settings, setSettings] = useState({});
  const [departments, setDepartments] = useState([]);
  const [currencies, setCurrencies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newDept, setNewDept] = useState({ dept_code: '', dept_name: '', description: '' });
  const [addingDept, setAddingDept] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [cs, depts, curr] = await Promise.all([
          getCompanySettingsAPI(), getDepartmentsAPI(), getCurrenciesAPI()
        ]);
        setSettings(cs.data.data || {});
        setDepartments(depts.data.data || []);
        setCurrencies(curr.data.data || []);
      } catch {}
      setLoading(false);
    };
    load();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateCompanySettingsAPI(settings);
      toast.success('Company settings saved');
    } catch {}
    setSaving(false);
  };

  const field = (key) => ({
    className: 'form-input',
    value: settings[key] || '',
    onChange: e => setSettings(p => ({ ...p, [key]: e.target.value })),
  });

  const handleAddDept = async (e) => {
    e.preventDefault();
    setAddingDept(true);
    try {
      await createDepartmentAPI(newDept);
      toast.success('Department created');
      setNewDept({ dept_code: '', dept_name: '', description: '' });
      const r = await getDepartmentsAPI();
      setDepartments(r.data.data || []);
    } catch {}
    setAddingDept(false);
  };

  if (loading) return <AppLayout title="Company Settings"><div style={{ textAlign: 'center', padding: '60px', color: '#9ca3af' }}><Loader2 size={28} /></div></AppLayout>;

  if (!isSuperAdmin()) {
    return (
      <AppLayout title="Company Settings">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 320, gap: 12 }}>
          <Lock size={40} color="#d1d5db" />
          <p style={{ fontSize: 15, fontWeight: 600, color: '#6b7280' }}>Super Admin access required</p>
          <p style={{ fontSize: 13, color: '#9ca3af' }}>Only the Super Administrator can modify company settings.</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Company Settings">
      <div className="page-header">
        <div>
          <h1 className="page-title">Company Settings</h1>
          <p className="page-subtitle">Configure company information, departments, and preferences</p>
        </div>
        {(tab === 'company' || tab === 'cost_rates') && (
          <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? <><Loader2 size={14} /> Saving...</> : <><Save size={14} /> Save Settings</>}
          </button>
        )}
      </div>

      <div className="tab-list">
        {[['company', 'Company Info'], ['cost_rates', 'Master Cost Rates'], ['departments', 'Departments'], ['currencies', 'Currencies']].map(([key, label]) => (
          <div key={key} className={`tab-item ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</div>
        ))}
      </div>

      {tab === 'company' && (
        <div className="card">
          <div className="card-header"><span className="card-title"><Building2 size={16} style={{ display: 'inline', marginRight: '6px' }} />Company Information</span></div>
          <div className="card-body">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div className="form-group"><label className="form-label">Company Name</label><input {...field('company_name')} /></div>
              <div className="form-group"><label className="form-label">Company Name (Arabic)</label><input {...field('company_name_arabic')} /></div>
              <div className="form-group"><label className="form-label">Trade License No.</label><input {...field('trade_license_no')} /></div>
              <div className="form-group"><label className="form-label">VAT Registration No.</label><input {...field('vat_registration_no')} /></div>
              <div className="form-group"><label className="form-label">Email</label><input {...field('email')} type="email" /></div>
              <div className="form-group"><label className="form-label">Phone</label><input {...field('phone')} /></div>
              <div className="form-group"><label className="form-label">Website</label><input {...field('website')} /></div>
              <div className="form-group">
                <label className="form-label">Default Currency</label>
                <select {...field('default_currency')} className="form-input">
                  {currencies.map(c => <option key={c.currency_code} value={c.currency_code}>{c.currency_code} — {c.currency_name}</option>)}
                </select>
              </div>
              <div className="form-group" style={{ gridColumn: '1/-1' }}><label className="form-label">Address Line 1</label><input {...field('address_line1')} /></div>
              <div className="form-group"><label className="form-label">City</label><input {...field('city')} /></div>
              <div className="form-group"><label className="form-label">Country</label><input {...field('country')} /></div>
              <div className="form-group">
                <label className="form-label">VAT Rate (%)</label>
                <input className="form-input" type="number" value={settings.vat_rate || ''} onChange={e => setSettings(p => ({ ...p, vat_rate: e.target.value }))} step="0.01" />
              </div>
              <div className="form-group">
                <label className="form-label">VAT Enabled</label>
                <select className="form-input" value={settings.vat_enabled || 1} onChange={e => setSettings(p => ({ ...p, vat_enabled: e.target.value }))}>
                  <option value={1}>Yes</option>
                  <option value={0}>No</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'cost_rates' && (
        <div className="card">
          <div className="card-header"><span className="card-title">Master Cost Rates — Food &amp; Accommodation</span></div>
          <div className="card-body">
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: '#78350f', lineHeight: 1.6 }}>
              These rates are used to <strong>auto-calculate food and accommodation costs</strong> in Project Estimation and Execution.
              Set the daily food rate per person, and your total monthly accommodation cost with the headcount sharing it.
              In estimation, the system will proportionally split the accommodation cost per project worker.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '18px 20px' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#15803d', marginBottom: 4 }}>🍽 Food &amp; Meals Rate</div>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 14, lineHeight: 1.5 }}>
                  Cost of food prepared in-house or catered, per person per working day.
                  This covers all 3 meals for one employee for one day.
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Rate per Person per Day (AED)</label>
                  <input className="form-input" type="number" step="0.01" min="0"
                    value={settings.food_rate_per_person_per_day || ''}
                    onChange={e => setSettings(p => ({ ...p, food_rate_per_person_per_day: e.target.value }))}
                    placeholder="e.g. 25.00" />
                </div>
                {settings.food_rate_per_person_per_day > 0 && (
                  <div style={{ marginTop: 10, fontSize: 12, color: '#15803d', background: 'white', borderRadius: 6, padding: '8px 12px' }}>
                    Example: 2 workers × 25 days = <strong>AED {(2 * 25 * parseFloat(settings.food_rate_per_person_per_day || 0)).toLocaleString('en-AE', {minimumFractionDigits:2})}</strong>
                  </div>
                )}
              </div>
              <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 10, padding: '18px 20px' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#7c3aed', marginBottom: 4 }}>🏠 Accommodation Rate</div>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 14, lineHeight: 1.5 }}>
                  Total monthly accommodation rent paid. The system will proportionally allocate this to each project based on how many workers are assigned.
                </div>
                <div className="form-group">
                  <label className="form-label">Total Monthly Rent (AED) — for all employees</label>
                  <input className="form-input" type="number" step="0.01" min="0"
                    value={settings.accommodation_monthly_total || ''}
                    onChange={e => setSettings(p => ({ ...p, accommodation_monthly_total: e.target.value }))}
                    placeholder="e.g. 10000.00" />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Total Employees Sharing this Accommodation</label>
                  <input className="form-input" type="number" step="1" min="1"
                    value={settings.accommodation_total_headcount || ''}
                    onChange={e => setSettings(p => ({ ...p, accommodation_total_headcount: e.target.value }))}
                    placeholder="e.g. 10" />
                </div>
                {settings.accommodation_monthly_total > 0 && settings.accommodation_total_headcount > 0 && (
                  <div style={{ marginTop: 10, fontSize: 12, color: '#7c3aed', background: 'white', borderRadius: 6, padding: '8px 12px' }}>
                    Per person per month: <strong>AED {(parseFloat(settings.accommodation_monthly_total||0) / Math.max(parseFloat(settings.accommodation_total_headcount||1),1)).toLocaleString('en-AE', {minimumFractionDigits:2})}</strong>
                    &nbsp;· Per person per day: <strong>AED {(parseFloat(settings.accommodation_monthly_total||0) / Math.max(parseFloat(settings.accommodation_total_headcount||1),1) / 30).toLocaleString('en-AE', {minimumFractionDigits:2})}</strong>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div>
          <div className="card" style={{ marginBottom: '16px' }}>
            <div className="card-header"><span className="card-title">Add Department</span></div>
            <form onSubmit={handleAddDept}>
              <div className="card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr auto', gap: '12px', alignItems: 'end' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Code</label>
                    <input className="form-input" value={newDept.dept_code} onChange={e => setNewDept(p => ({ ...p, dept_code: e.target.value.toUpperCase() }))} required placeholder="e.g. OPS" />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Name</label>
                    <input className="form-input" value={newDept.dept_name} onChange={e => setNewDept(p => ({ ...p, dept_name: e.target.value }))} required placeholder="Department name" />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Description</label>
                    <input className="form-input" value={newDept.description} onChange={e => setNewDept(p => ({ ...p, description: e.target.value }))} placeholder="Optional description" />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={addingDept}>
                    <Plus size={14} /> Add
                  </button>
                </div>
              </div>
            </form>
          </div>

          <div className="card">
            <div className="table-container">
              <table className="data-table">
                <thead><tr><th>Code</th><th>Department</th><th>Description</th><th>Employees</th><th>Status</th></tr></thead>
                <tbody>
                  {departments.map(d => (
                    <tr key={d.id}>
                      <td><span style={{ fontFamily: 'monospace', fontSize: '12px', background: '#f1f5f9', padding: '2px 7px', borderRadius: '4px' }}>{d.dept_code}</span></td>
                      <td style={{ fontWeight: 600 }}>{d.dept_name}</td>
                      <td style={{ color: '#6b7280', fontSize: '13px' }}>{d.description || '—'}</td>
                      <td>{d.employee_count}</td>
                      <td><span className={`badge ${d.is_active ? 'badge-green' : 'badge-red'}`}>{d.is_active ? 'Active' : 'Inactive'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'currencies' && (
        <div className="card">
          <div className="card-header"><span className="card-title">Currencies & Exchange Rates</span></div>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Code</th><th>Currency</th><th>Symbol</th><th>Exchange Rate (to AED)</th><th>Base Currency</th></tr></thead>
              <tbody>
                {currencies.map(c => (
                  <tr key={c.id}>
                    <td><span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{c.currency_code}</span></td>
                    <td style={{ fontWeight: 500 }}>{c.currency_name}</td>
                    <td>{c.symbol}</td>
                    <td>{c.is_base_currency ? '1.000000 (Base)' : c.exchange_rate}</td>
                    <td>{c.is_base_currency ? <span className="badge badge-green">Base</span> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
