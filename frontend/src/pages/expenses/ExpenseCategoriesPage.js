import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import AppLayout from '../../components/layout/AppLayout';
import { useAuth } from '../../contexts/AuthContext';
import { getExpenseCategoriesAPI, createExpenseCategoryAPI, updateExpenseCategoryAPI } from '../../api/expenses';
import { Header, Table, Section, Pill, Modal, Field, Row, td, ipt, btn, setter, useRunner, G } from '../service/ui';
import { NATURE } from './ExpenseParts';

const ASSET_CATEGORIES = ['Vehicles', 'Tools & Instruments', 'Machinery & Equipment', 'Computer & IT Equipment', 'Furniture & Fixtures', 'Office Equipment'];
const ACCOUNT_TYPE = { asset: 'asset', liability: 'liability', direct: 'expense', overhead: 'expense' };

function CategoryForm({ cat, cls, classes, accounts, onClose, onDone }) {
  const [f, setF] = useState(cat ? { ...cat } : { class_code: cls || classes[0].code, name: '', description: '', account_code: '', requires_project: 0, requires_employee: 0, requires_supplier: 0, vat_applicable: 1, asset_category: '', is_active: 1 });
  const set = setter(setF);
  const [run, busy] = useRunner(onDone);
  const nature = classes.find((c) => c.code === f.class_code)?.nature;
  const fit = accounts.filter((a) => a.account_type === ACCOUNT_TYPE[nature]
    && (nature !== 'direct' || a.account_code.startsWith('55')) && (nature !== 'overhead' || a.account_code.startsWith('6')));
  const save = () => run(() => (cat ? updateExpenseCategoryAPI(cat.id, f) : createExpenseCategoryAPI(f)));
  const check = (k, l, disabled) => (
    <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" disabled={disabled} checked={!!Number(f[k])} onChange={set(k)} /> {l}</label>
  );
  return (
    <Modal title={cat ? `Edit ${cat.name}` : 'New expense category'} onClose={onClose} width={560}
      footer={<><button style={btn('#f1f5f9', '#475569')} onClick={onClose}>Cancel</button><button style={btn(G)} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <Row>
        <Field label="Class"><select style={ipt} value={f.class_code} disabled={!!cat} onChange={(e) => setF((p) => ({ ...p, class_code: e.target.value, account_code: '' }))}>{classes.map((c) => <option key={c.code} value={c.code}>{c.sort}. {c.name}</option>)}</select></Field>
        <Field label="Name *"><input style={ipt} value={f.name} onChange={set('name')} /></Field>
      </Row>
      <Field label="Ledger account *">
        <select style={ipt} value={f.account_code} onChange={set('account_code')}><option value="">Choose…</option>{fit.map((a) => <option key={a.account_code} value={a.account_code}>{a.account_code} {a.account_name}</option>)}</select>
      </Field>
      {cat && cat.account_code !== f.account_code && <div style={{ fontSize: 12, color: '#b45309', margin: '4px 0 8px' }}>New expenses will post to the new account. Expenses already posted keep their journal entries.</div>}
      <Field label="Description"><input style={ipt} value={f.description || ''} onChange={set('description')} /></Field>
      {nature === 'asset' && <Field label="Asset register category (for capitalised items)"><select style={ipt} value={f.asset_category || ''} disabled={!!cat} onChange={set('asset_category')}><option value="">Not registered as a fixed asset</option>{ASSET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
        {check('requires_project', 'Needs a project', nature === 'direct')}
        {check('requires_employee', 'Needs an employee')}
        {check('requires_supplier', 'Needs a supplier')}
        {check('vat_applicable', 'VAT can be claimed (5%)')}
        {cat && check('is_active', 'Active (shown when entering expenses)')}
      </div>
      {nature === 'direct' && <div style={{ fontSize: 12, color: '#64748b', marginTop: 8 }}>Direct project costs always need a project.</div>}
    </Modal>
  );
}

export default function ExpenseCategoriesPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('EXP_CAT', 'edit');
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);
  const load = useCallback(() => getExpenseCategoriesAPI().then((r) => setD(r.data.data)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const flags = (c) => [c.cost_type === 'direct' || Number(c.requires_project) ? 'Project' : null, Number(c.requires_employee) ? 'Employee' : null, Number(c.requires_supplier) ? 'Supplier' : null, Number(c.requires_customer) ? 'Customer' : null].filter(Boolean).join(', ') || '—';
  return (
    <AppLayout title="Expense Classes">
      <Header title="Expense Classification" sub="Eight classes, each sub-category tied to a ledger account so every transaction lands in the right place in the P&L or Balance Sheet">
        {hasPermission('EXP_CAT', 'create') && d && <button style={btn(G)} onClick={() => setForm({})}><Plus size={13} /> New category</button>}
      </Header>
      {d?.classes.map((c) => (
        <Section key={c.code} title={`${c.sort}. ${c.name}`} right={<Pill tone={NATURE[c.nature]?.tone} value={NATURE[c.nature]?.label || c.nature} />}>
          <Table head={['Code', 'Category', 'Ledger account', 'Must link to', 'VAT', 'Asset register', 'Used', 'Active', ...(canEdit ? [''] : [])]} empty="No categories">
            {c.categories.map((x) => (
              <tr key={x.id} style={{ opacity: Number(x.is_active) ? 1 : 0.5 }}>
                <td style={{ ...td, fontWeight: 700, whiteSpace: 'nowrap' }}>{x.code}</td>
                <td style={td}>{x.name}{x.description ? <div style={{ fontSize: 11, color: '#94a3b8' }}>{x.description}</div> : null}</td>
                <td style={td}>{x.account_code} {x.account_name || <span style={{ color: '#dc2626' }}>(missing)</span>}</td>
                <td style={td}>{flags(x)}</td>
                <td style={td}>{Number(x.vat_applicable) ? '5%' : 'No VAT'}</td>
                <td style={td}>{x.asset_category || '—'}</td>
                <td style={{ ...td, textAlign: 'right' }}>{x.entries}</td>
                <td style={td}>{Number(x.is_active) ? 'Yes' : 'No'}</td>
                {canEdit && <td style={td}><button style={btn('#f1f5f9', '#475569')} onClick={() => setForm({ cat: x })}><Pencil size={12} /> Edit</button></td>}
              </tr>
            ))}
          </Table>
        </Section>
      ))}
      {form && d && <CategoryForm cat={form.cat} classes={d.classes} accounts={d.accounts} onClose={() => setForm(null)} onDone={() => { setForm(null); load(); }} />}
    </AppLayout>
  );
}
