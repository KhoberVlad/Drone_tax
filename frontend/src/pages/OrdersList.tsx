// src/pages/OrdersList.tsx
import { useState, useEffect, useCallback } from 'react';
import { fetchOrders } from '../api';
import { OrderResponse } from '../types';

const fmt = (n: number) => `$${n.toFixed(2)}`;
const pct = (n: number) => `${(n * 100).toFixed(4)}%`;
const fmtDate = (s: string) =>
  new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function OrdersList() {
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [skip, setSkip] = useState(0);
  const limit = 20;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchOrders({ skip, limit });
      setOrders(res);
    } catch {
      setError('Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [skip]);

  useEffect(() => { load(); }, [load]);

  function toggleExpand(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  return (
    <div>
      <div className="page-title">Orders</div>
      <div className="page-desc">All processed orders with AI tax calculations.</div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>City</th>
                <th>Coordinates</th>
                <th>Subtotal</th>
                <th>Tax Rate</th>
                <th>Tax</th>
                <th>Total</th>
                <th>Date</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="empty"><span className="spinner" /></td></tr>
              ) : orders.length === 0 ? (
                <tr><td colSpan={9} className="empty">No orders yet. Create one manually or import a CSV.</td></tr>
              ) : (
                orders.flatMap((order: OrderResponse) => {
                  const isExpanded = expanded.has(order.id);
                  return [
                    <tr key={order.id}>
                      <td className="mono" style={{ color: 'var(--muted)' }}>{order.id}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{order.city || '—'}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                          {order.jurisdictions?.[0] || ''}
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {order.latitude.toFixed(4)}, {order.longitude.toFixed(4)}
                      </td>
                      <td className="mono">{fmt(order.subtotal)}</td>
                      <td><span className="badge badge-rate">{pct(order.composite_tax_rate)}</span></td>
                      <td className="mono">{fmt(order.tax_amount)}</td>
                      <td className="mono" style={{ color: 'var(--accent)', fontWeight: 500 }}>{fmt(order.total_amount)}</td>
                      <td style={{ fontSize: 12, color: 'var(--muted)' }}>{fmtDate(order.timestamp)}</td>
                      <td>
                        <button className="expand-btn" onClick={() => toggleExpand(order.id)}>
                          {isExpanded ? '▲' : '▼'}
                        </button>
                      </td>
                    </tr>,
                    isExpanded && (
                      <tr key={`${order.id}-breakdown`} className="breakdown-row">
                        <td colSpan={9}>
                          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                            <span>🏛 State: <strong style={{ color: 'var(--text)' }}>{pct(order.breakdown.state_rate)}</strong></span>
                            <span>🏙 County: <strong style={{ color: 'var(--text)' }}>{pct(order.breakdown.county_rate)}</strong></span>
                            <span>🌆 City: <strong style={{ color: 'var(--text)' }}>{pct(order.breakdown.city_rate)}</strong></span>
                            <span>⭐ Special: <strong style={{ color: 'var(--text)' }}>{pct(order.breakdown.special_rates)}</strong></span>
                            <span>📍 {order.jurisdictions?.join(' › ')}</span>
                          </div>
                        </td>
                      </tr>
                    ),
                  ].filter(Boolean);
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination" style={{ padding: '16px 20px' }}>
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>
            Showing {skip + 1}–{skip + orders.length}
          </span>
          <div className="pagination-btns">
            <button
              className="page-btn"
              disabled={skip === 0}
              onClick={() => setSkip(Math.max(0, skip - limit))}
            >‹ Prev</button>
            <button
              className="page-btn"
              disabled={orders.length < limit}
              onClick={() => setSkip(skip + limit)}
            >Next ›</button>
          </div>
        </div>
      </div>
    </div>
  );
}
