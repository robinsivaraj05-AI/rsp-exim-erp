import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '../../components/layout/AppLayout';
import { getStockBalancesAPI, getWarehousesAPI, getProductsListAPI } from '../../api/inventory';
import { Search, Package, AlertTriangle, Download } from 'lucide-react';

const fmtAED = (n) => parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const fmtQty = (n) => parseFloat(n || 0).toFixed(3).replace(/\.?0+$/, '');

export default function StockBalancesPage() {
  const [balances, setBalances] = useState([]);
  const [totals, setTotals] = useState({});
  const [loading, setLoading] = useState(true);
  const [warehouses, setWarehouses] = useState([]);
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [lowStockFilter, setLowStockFilter] = useState(false);
  const [groupBy, setGroupBy] = useState('product');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getStockBalancesAPI({
        search,
        warehouse_id: warehouseFilter,
        low_stock: lowStockFilter ? 'true' : '',
      });
      // The API spreads { data: rows, totals } into the response body
      const payload = Array.isArray(data.data) ? data : (data.data || {});
      setBalances(payload.data || []);
      setTotals(payload.totals || {});
    } catch {}
    setLoading(false);
  }, [search, warehouseFilter, lowStockFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getWarehousesAPI().then(r => setWarehouses(r.data.data || [])).catch(() => {});
  }, []);

  const exportCSV = () => {
    const headers = ['Product Code', 'Product Name', 'Warehouse', 'Quantity', 'Reserved', 'Available', 'Avg Cost', 'Stock Value', 'Reorder Level', 'Status'];
    const rows = balances.map(b => [
      b.product_code, b.product_name, b.warehouse_name,
      fmtQty(b.quantity), fmtQty(b.reserved_qty), fmtQty(b.available_qty),
      parseFloat(b.avg_cost || 0).toFixed(4), parseFloat(b.stock_value || 0).toFixed(2),
      parseFloat(b.reorder_level || 0).toFixed(2),
      parseFloat(b.quantity) <= parseFloat(b.reorder_level || 0) ? 'Low Stock' : 'OK'
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `stock-balances-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  // Group balances by product (sum across warehouses) or show flat
  const grouped = groupBy === 'product'
    ? Object.values(balances.reduce((acc, b) => {
        const key = b.product_id;
        if (!acc[key]) acc[key] = { ...b, quantity: 0, reserved_qty: 0, available_qty: 0, stock_value: 0, _warehouses: [] };
        acc[key].quantity += parseFloat(b.quantity);
        acc[key].reserved_qty += parseFloat(b.reserved_qty || 0);
        acc[key].available_qty += parseFloat(b.available_qty || 0);
        acc[key].stock_value += parseFloat(b.stock_value || 0);
        acc[key]._warehouses.push({ warehouse_name: b.warehouse_name, quantity: b.quantity, available_qty: b.available_qty });
        return acc;
      }, {}))
    : balances;

  const lowStockCount = balances.filter(b => parseFloat(b.quantity) <= parseFloat(b.reorder_level || 0) && parseFloat(b.reorder_level || 0) > 0).length;

  return (
    <AppLayout title="Stock Balances">
      <div className="page-header">
        <div>
          <h1 className="page-title">Stock Balances</h1>
          <p className="page-subtitle">Current inventory levels by product and warehouse</p>
        </div>
        <button className="btn btn-secondary" onClick={exportCSV}><Download size={15} /> Export CSV</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
        {[
          { label: 'Total SKUs in Stock', val: totals.line_count || 0, color: '#16a34a' },
          { label: 'Total Quantity', val: fmtQty(totals.total_qty), color: '#2563eb' },
          { label: 'Total Stock Value', val: `AED ${fmtAED(totals.total_value)}`, color: '#7c3aed' },
          { label: 'Low Stock Items', val: lowStockCount, color: lowStockCount > 0 ? '#dc2626' : '#6b7280' },
        ].map(c => (
          <div key={c.label} className="stat-card" style={{ padding: '14px 18px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6b7280', textTransform: 'uppercase' }}>{c.label}</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: c.color, marginTop: '4px' }}>{c.val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <div className="card-body" style={{ padding: '12px 16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-bar" style={{ flex: 1, minWidth: '200px' }}>
            <Search size={15} color="#9ca3af" />
            <input placeholder="Search product code or name..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="form-input" style={{ width: '180px' }} value={warehouseFilter} onChange={e => setWarehouseFilter(e.target.value)}>
            <option value="">All Warehouses</option>
            {warehouses.map(w => <option key={w.id} value={w.id}>{w.warehouse_name}</option>)}
          </select>
          <select className="form-input" style={{ width: '160px' }} value={groupBy} onChange={e => setGroupBy(e.target.value)}>
            <option value="product">Group by Product</option>
            <option value="flat">By Warehouse</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={lowStockFilter} onChange={e => setLowStockFilter(e.target.checked)} />
            Low Stock Only
          </label>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><div className="spinner" style={{ margin: '0 auto 12px' }} />Loading stock data...</div>
        ) : !grouped.length ? (
          <div style={{ textAlign: 'center', padding: '48px', color: '#9ca3af' }}><Package size={40} style={{ margin: '0 auto 12px', display: 'block' }} />No stock found{lowStockFilter ? ' with low stock' : ''}.</div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  {groupBy === 'flat' && <th>Warehouse</th>}
                  <th style={{ textAlign: 'right' }}>Qty on Hand</th>
                  <th style={{ textAlign: 'right' }}>Reserved</th>
                  <th style={{ textAlign: 'right' }}>Available</th>
                  <th style={{ textAlign: 'right' }}>Avg Cost</th>
                  <th style={{ textAlign: 'right' }}>Stock Value</th>
                  <th>Reorder</th>
                  {groupBy === 'product' && <th>Warehouses</th>}
                </tr>
              </thead>
              <tbody>
                {grouped.map((b, i) => {
                  const isLow = parseFloat(b.quantity) <= parseFloat(b.reorder_level || 0) && parseFloat(b.reorder_level || 0) > 0;
                  return (
                    <tr key={i} style={{ background: isLow ? '#fff7f7' : 'white' }}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {isLow && <AlertTriangle size={13} color="#dc2626" />}
                          <div>
                            <div style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: 700, color: '#16a34a' }}>{b.product_code}</div>
                            <div style={{ fontWeight: 600, fontSize: '13px' }}>{b.product_name}</div>
                            <div style={{ fontSize: '11px', color: '#9ca3af' }}>{b.unit_name}</div>
                          </div>
                        </div>
                      </td>
                      {groupBy === 'flat' && <td style={{ fontSize: '12px' }}>{b.warehouse_name}<br /><span style={{ fontSize: '10px', color: '#9ca3af' }}>{b.warehouse_code}</span></td>}
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, fontSize: '13px', color: isLow ? '#dc2626' : '#111827' }}>
                        {fmtQty(b.quantity)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: '#d97706' }}>{fmtQty(b.reserved_qty)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '13px', fontWeight: 600, color: '#16a34a' }}>{fmtQty(b.available_qty)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '12px', color: '#6b7280' }}>{fmtAED(b.avg_cost)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, fontSize: '12px' }}>AED {fmtAED(b.stock_value)}</td>
                      <td>
                        {parseFloat(b.reorder_level || 0) > 0 ? (
                          <div style={{ fontSize: '11px' }}>
                            <span style={{ color: isLow ? '#dc2626' : '#6b7280' }}>Min: {fmtQty(b.reorder_level)}</span>
                            {isLow && <div style={{ color: '#dc2626', fontWeight: 700 }}>⚠ Reorder</div>}
                          </div>
                        ) : <span style={{ color: '#9ca3af', fontSize: '11px' }}>—</span>}
                      </td>
                      {groupBy === 'product' && (
                        <td>
                          <div style={{ fontSize: '11px', color: '#6b7280' }}>
                            {(b._warehouses || []).map((w, wi) => (
                              <div key={wi}>{w.warehouse_name}: <strong style={{ color: '#374151' }}>{fmtQty(w.quantity)}</strong></div>
                            ))}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {lowStockCount > 0 && !lowStockFilter && (
          <div style={{ padding: '10px 16px', background: '#fef2f2', borderTop: '1px solid #fee2e2', fontSize: '12px', color: '#dc2626', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={14} />
            {lowStockCount} item{lowStockCount > 1 ? 's' : ''} at or below reorder level.
            <button className="btn btn-sm" style={{ background: 'none', border: '1px solid #dc2626', color: '#dc2626', padding: '2px 8px', fontSize: '11px' }} onClick={() => setLowStockFilter(true)}>View Only</button>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
