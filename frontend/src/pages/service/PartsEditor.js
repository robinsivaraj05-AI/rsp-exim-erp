import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { getServiceProductsAPI } from '../../api/service';
import { ipt, btn, fmt } from './ui';

// Parts used on a visit or call. Picking a product fills the price; parts
// are recorded here, the stock itself is issued in Inventory (Issue Slip).
export default function PartsEditor({ parts, onChange, showChargeable }) {
  const [products, setProducts] = useState([]);
  useEffect(() => { getServiceProductsAPI().then((r) => setProducts(r.data.data || [])).catch(() => {}); }, []);
  const set = (i, k, v) => onChange(parts.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const pick = (i, id) => {
    const prod = products.find((x) => String(x.id) === String(id));
    onChange(parts.map((p, j) => (j === i ? { ...p, product_id: id, description: prod?.product_name || p.description, unit_price: prod ? prod.selling_price || prod.cost_price || 0 : p.unit_price } : p)));
  };
  return (
    <div>
      {parts.map((p, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <select style={{ ...ipt, width: 170 }} value={p.product_id || ''} onChange={(e) => pick(i, e.target.value)}><option value="">Not a stock item</option>{products.map((x) => <option key={x.id} value={x.id}>{x.product_name}</option>)}</select>
          <input style={{ ...ipt, flex: 1, minWidth: 140 }} placeholder="Description" value={p.description || ''} onChange={(e) => set(i, 'description', e.target.value)} />
          <input type="number" style={{ ...ipt, width: 70 }} placeholder="Qty" value={p.quantity} onChange={(e) => set(i, 'quantity', e.target.value)} />
          <input type="number" style={{ ...ipt, width: 95 }} placeholder="Price" value={p.unit_price} onChange={(e) => set(i, 'unit_price', e.target.value)} />
          {showChargeable && <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={!!p.chargeable} onChange={(e) => set(i, 'chargeable', e.target.checked ? 1 : 0)} /> charge</label>}
          <span style={{ fontSize: 12, color: '#64748b', width: 80, textAlign: 'right' }}>{fmt(Number(p.quantity || 0) * Number(p.unit_price || 0))}</span>
          <button style={btn('#fef2f2', '#dc2626')} onClick={() => onChange(parts.filter((_, j) => j !== i))} aria-label="Remove part"><Trash2 size={12} /></button>
        </div>
      ))}
      <button style={btn('#f1f5f9', '#475569')} onClick={() => onChange([...parts, { product_id: '', description: '', quantity: 1, unit_price: 0, chargeable: 1 }])}><Plus size={12} /> Add part</button>
    </div>
  );
}
