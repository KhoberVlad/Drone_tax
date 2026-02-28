// src/pages/ImportCSV.tsx
import { useState, useRef } from 'react';
import { importOrders } from '../api';
import { ImportResult } from '../types';

export default function ImportCSV() {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFile(f: File) {
    setFile(f);
    setResult(null);
    setError('');
  }

  async function handleUpload() {
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const res = await importOrders(file);
      setResult(res);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        'Upload failed';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="page-title">Import CSV</div>
      <div className="page-desc">Bulk import orders. CSV must have: latitude, longitude, subtotal, timestamp.</div>

      {/* CSV формат для Python бекенду */}
      <div className="csv-hint">{`latitude,longitude,subtotal,timestamp\n40.7128,-74.0060,49.99,2024-01-15T10:30:00Z\n40.6782,-73.9442,34.00,2024-01-15T11:00:00Z`}</div>

      <div className="card">
        <div
          className={`dropzone ${dragging ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files[0];
            if (f) handleFile(f);
          }}
          onClick={() => inputRef.current?.click()}
        >
          <div className="dropzone-icon">📂</div>
          {file
            ? <><strong style={{ color: 'var(--accent)' }}>{file.name}</strong><div className="dropzone-text">{(file.size / 1024).toFixed(1)} KB — click to change</div></>
            : <div className="dropzone-text"><strong>Drop your CSV here</strong> or click to browse</div>
          }
          <input
            ref={inputRef}
            type="file"
            accept=".csv"
            style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
        </div>

        {error && <div className="alert alert-error" style={{ marginTop: 16 }}>{error}</div>}

        {file && (
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-primary" onClick={handleUpload} disabled={loading}>
              {loading ? <><span className="spinner" /> Processing rows...</> : '⬆ Upload & Process'}
            </button>
          </div>
        )}
      </div>

      {result && (
        <div className="card">
          <div className="card-title">Import Result</div>
          <div className="alert" style={{
            background: 'rgba(52,211,153,0.1)',
            border: '1px solid rgba(52,211,153,0.3)',
            color: 'var(--good)',
            marginBottom: 0,
          }}>
            ✅ {result.message}
          </div>
        </div>
      )}
    </div>
  );
}
