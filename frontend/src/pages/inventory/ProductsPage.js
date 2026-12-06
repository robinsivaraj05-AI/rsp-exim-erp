import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getProductsAPI, createProductAPI, updateProductAPI, getCategoriesAPI } from '../../api/inventory';
import { Plus, Search, Edit2, X, Loader2, Package, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';

const TYPE_COLORS = { raw_material: 'badge-orange', finished_good: 'badge-green', semi_finished: 'badge-blue', consumable: 'badge-gray', service: 'badge-purple', asset: 'badge-red' };

const EMPTY = { product_name: '', description: '', category_id: '', unit_id: '', barcode: '', hs_code: '', product_type: 'finished_good', cost_price: 0, selling_price: 0, currency_code: 'AED', track_inventory: 1, reorder_level: 0, reorder_qty: 0, min_stock: 0, max_stock: 0, notes: '', is_active: 1 };

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [lowStockFilter, setLowStockFilter] = useState(false);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, page: 1 });
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await getProductsAPI({ search, category_id: categoryFilter, type: typeFilter, low_stock: lowStockFilter ? 'true' : '', page, limit: 20 });
      setProducts(data.data || []);
      setPagination(data.pagination || {});
    } catch {}
    setLoading(false);
  }, [search, categoryFilter, typeFilter, lowStockFilter]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => { getCategoriesAPI().then(r => setCategories(r.data.data || [])).catch(() => {}); }, []);

  const openCreate = () => { setForm(EMPTY); setSelected(null); setModal('form'); };
  const openEdit = (p) => { setSelected(p); setForm({ ...EMPTY, ...p }); setModal('form'); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (selected?.id) { await updateProductAPI(selected.id, form); toast.success('Product updated'); }
      else { await createProductAPI(form); toast.success('Product created'); }
      setModal(null); load(pagination.page || 1);
    } catch {}
    setSaving(false);
  };

  const inp = (f, type = 'text') => ({ className: 'form-input', type, value: form[f] ?? '', onChange: e => setForm(p => ({ ...p, [f]: e.target.value })) });

  const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

  return (
    <AppLayout title="Products">
      <div className="page-header">
        <div>
          <h1 className="page-title">Products & Items</h1>
          <p className="page-subtitle">Manage your product catalog with pricing and stock control parameters</p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> Add Product</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Total Products', val: pagination.total || products.length },
          { label: 'In Stock', val: products.filter(p => p.stock_qty > 0).length },
          { label: 'Low Stock', val: products.filter(p => p.track_inventory && parseFloat(p.stock_qty) <= parseFloat(p.reorder_level) && p.reorder_level > 0).length, warn: true },
          { label: 'Out of Stock', val: products.filter(p => p.track_inventory && p.stock_qty <= 0).length, warn: true },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: c.warn && c.val > 0 ? '#dc2626' : '#111827', marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search product code, name, barcode..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="">All Categories</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.category_name}</option>)}
          </select>
          <select className="form-input" style={{ width: '150px' }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All Types</option>
            {Object.keys(TYPE_COLORS).map(t => <option key={t} value={t}>{t.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', color: lowStockFilter ? '#dc2626' : '#374151' }}>
            <input type="checkbox" checked={lowStockFilter} onChange={e => setLowStockFilter(e.target.checked)} />
            Low Stock Only
          </label>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading products...</div>
        ) : !products.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Package size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No products found.</div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Code</th><th>Product Name</th><th>Category</th><th>Type</th><th>Cost</th><th>Selling</th><th>In Stock</th><th>Reorder</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {products.map(p => {
                  const isLow = p.track_inventory && parseFloat(p.stock_qty) <= parseFloat(p.reorder_level) && p.reorder_level > 0;
                  return (
                    <tr key={p.id} style={{ background: isLow ? '#fff7f7' : 'white' }}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12px' }}>{p.product_code}</span></td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.product_name}</div>
                        {p.barcode && <div style={{ fontSize: '11px', color: '#9ca3af' }}>Barcode: {p.barcode}</div>}
                      </td>
                      <td style={{ fontSize: '12px' }}>{p.category_name || '—'}</td>
                      <td><span className={`badge ${TYPE_COLORS[p.product_type] || 'badge-gray'}`} style={{ fontSize: '10px' }}>{p.product_type?.replace('_', ' ')}</span></td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px' }}>{fmtAED(p.cost_price)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', fontWeight: 600 }}>{fmtAED(p.selling_price)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'flex-end' }}>
                          {isLow && <AlertTriangle size={12} color="#dc2626" />}
                          <span style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 600, color: isLow ? '#dc2626' : parseFloat(p.stock_qty) > 0 ? '#15803d' : '#9ca3af' }}>
                            {parseFloat(p.stock_qty || 0).toFixed(2)}
                          </span>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: '#9ca3af' }}>{parseFloat(p.reorder_level || 0).toFixed(2)}</td>
                      <td><span className={`badge ${p.is_active ? 'badge-green' : 'badge-red'}`}>{p.is_active ? 'Active' : 'Inactive'}</span></td>
                      <td><button className="btn btn-secondary btn-sm btn-icon" onClick={() => openEdit(p)}><Edit2 size={12} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pagination.totalPages > 1 && (
          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #f3f4f6' }}>
            {Array.from({ length: pagination.totalPages }, (_, i) => i + 1).map(p => (
              <button key={p} className={`btn btn-sm ${p === pagination.page ? 'btn-primary' : 'btn-secondary'}`} onClick={() => load(p)}>{p}</button>
            ))}
          </div>
        )}
      </div>

      {modal === 'form' && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(null)}>
          <div className="modal-box" style={{ maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="card-header" style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
              <span className="card-title">{selected?.id ? 'Edit Product' : 'New Product'}</span>
              <button className="btn btn-secondary btn-sm btn-icon" onClick={() => setModal(null)}><X size={14} /></button>
            </div>
            <form onSubmit={handleSave} style={{ padding: '20px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label form-label-required">Product Name</label>
                  <input {...inp('product_name')} required placeholder="Full product name" />
                </div>
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select className="form-input" value={form.category_id || ''} onChange={e => setForm(p => ({ ...p, category_id: e.target.value }))}>
                    <option value="">Select category</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.category_name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Product Type</label>
                  <select className="form-input" value={form.product_type} onChange={e => setForm(p => ({ ...p, product_type: e.target.value }))}>
                    {Object.keys(TYPE_COLORS).map(t => <option key={t} value={t}>{t.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Barcode</label>
                  <input {...inp('barcode')} placeholder="EAN / UPC barcode" />
                </div>
                <div className="form-group">
                  <label className="form-label">HS Code</label>
                  <input {...inp('hs_code')} placeholder="Harmonized System code" />
                </div>
                <div className="form-group">
                  <label className="form-label">Cost Price (AED)</label>
                  <input {...inp('cost_price', 'number')} min="0" step="0.0001" />
                </div>
                <div className="form-group">
                  <label className="form-label">Selling Price (AED)</label>
                  <input {...inp('selling_price', 'number')} min="0" step="0.0001" />
                </div>
                <div className="form-group">
                  <label className="form-label">Reorder Level</label>
                  <input {...inp('reorder_level', 'number')} min="0" step="0.001" />
                </div>
                <div className="form-group">
                  <label className="form-label">Reorder Quantity</label>
                  <input {...inp('reorder_qty', 'number')} min="0" step="0.001" />
                </div>
                <div className="form-group" style={{ gridColumn: '1/-1' }}>
                  <label className="form-label">Description</label>
                  <textarea className="form-input" rows={2} value={form.description || ''} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Product description" />
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input type="checkbox" id="track" checked={!!form.track_inventory} onChange={e => setForm(p => ({ ...p, track_inventory: e.target.checked ? 1 : 0 })) } />
                  <label htmlFor="track" style={{ fontSize: '13px', cursor: 'pointer' }}>Track inventory</label>
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input type="checkbox" id="active" checked={!!form.is_active} onChange={e => setForm(p => ({ ...p, is_active: e.target.checked ? 1 : 0 }))} />
                  <label htmlFor="active" style={{ fontSize: '13px', cursor: 'pointer' }}>Active</label>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <><Loader2 size={14} /> Saving...</> : selected?.id ? 'Update Product' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
