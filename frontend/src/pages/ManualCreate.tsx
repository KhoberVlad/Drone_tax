// src/pages/ManualCreate.tsx
import { useState } from 'react';
import { createOrder } from '../api';
import { OrderResponse } from '../types';

const fmt = (n: number) => `$${n.toFixed(2)}`;
const pct = (n: number) => `${(n * 100).toFixed(4)}%`;

export default function ManualCreate() {
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [subtotal, setSubtotal] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<OrderResponse | null>(null);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const order = await createOrder({
        latitude: parseFloat(lat),
        longitude: parseFloat(lon),
        subtotal: parseFloat(subtotal),
      });
      setResult(order);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        'Something went wrong';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="page-title">Manual Order</div>
      <div className="page-desc">Enter delivery coordinates and subtotal to calculate composite sales tax.</div>

      <div className="card">
        <div className="card-title">Order Details</div>
        <form onSubmit={handleSubmit}>
          <div className="form-grid" style={{ marginBottom: 20 }}>
            <div className="form-group">
              <label className="form-label">Latitude</label>
              <input
                className="form-input"
                type="number"
                step="any"
                placeholder="40.7128"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Longitude</label>
              <input
                className="form-input"
                type="number"
                step="any"
                placeholder="-74.0060"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Subtotal ($)</label>
              <input
                className="form-input"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="49.99"
                value={subtotal}
                onChange={(e) => setSubtotal(e.target.value)}
                required
              />
            </div>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? <><span className="spinner" /> AI resolving tax...</> : '⟶ Calculate Tax'}
          </button>
        </form>
      </div>

      {result && (
        <div className="result-card">
          <div className="result-location">
            📍 {result.city}
            <span style={{ marginLeft: 'auto', fontFamily: 'var(--mono)', fontSize: 11 }}>
              Order #{result.id}
            </span>
          </div>

          {/* Jurisdictions badges */}
          {result.jurisdictions?.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              {result.jurisdictions.map((j) => (
                <span key={j} className="badge">{j}</span>
              ))}
            </div>
          )}

          <div className="result-rate">{pct(result.composite_tax_rate)}</div>

          <div className="result-breakdown">
            <div className="breakdown-item">
              <div className="breakdown-label">State</div>
              <div className="breakdown-value">{pct(result.breakdown.state_rate)}</div>
            </div>
            <div className="breakdown-item">
              <div className="breakdown-label">County</div>
              <div className="breakdown-value">{pct(result.breakdown.county_rate)}</div>
            </div>
            <div className="breakdown-item">
              <div className="breakdown-label">City</div>
              <div className="breakdown-value">{pct(result.breakdown.city_rate)}</div>
            </div>
            <div className="breakdown-item">
              <div className="breakdown-label">Special</div>
              <div className="breakdown-value">{pct(result.breakdown.special_rates)}</div>
            </div>
          </div>

          <div className="result-amounts">
            <div className="amount-item">
              <div className="amount-label">Subtotal</div>
              <div className="amount-value">{fmt(result.subtotal)}</div>
            </div>
            <div className="amount-item">
              <div className="amount-label">Tax</div>
              <div className="amount-value">{fmt(result.tax_amount)}</div>
            </div>
            <div className="amount-item">
              <div className="amount-label">Total</div>
              <div className="amount-value total">{fmt(result.total_amount)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
