# 🚁 Drone Tax Calculator

A full-stack web application for calculating sales tax on drone delivery orders based on GPS coordinates. The system automatically determines location using OpenStreetMap (Nominatim) and applies the correct tax rate from a database of US state and county tax rates.

---

## 🏗 Architecture

```
Frontend (React + Vite)
    ↓ HTTP
Backend (FastAPI + Python)
    ↓ Nominatim API          ↓ PostgreSQL (Neon)
OpenStreetMap          orders + sales_tax tables
```

### How it works

1. User provides GPS coordinates and order subtotal
2. Backend calls **Nominatim** (OpenStreetMap) to resolve coordinates → state + county
3. Backend queries **sales_tax** table for the matching tax rate
4. If exact county match not found → falls back to state base rate
5. Tax is calculated and order is saved to PostgreSQL

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite |
| Backend | Python 3.11+, FastAPI, SQLAlchemy (async) |
| Database | PostgreSQL (Neon serverless) |
| Geocoding | Nominatim / OpenStreetMap API |
| HTTP client | httpx (async) |

---

## 📁 Project Structure

```
project/
├── frontend/
│   ├── src/
│   │   ├── api/          # API calls to backend
│   │   ├── pages/        # ManualCreate, ImportCSV, OrdersList
│   │   ├── types/        # TypeScript interfaces
│   │   ├── main.tsx      # Router + layout
│   │   └── styles.css    # Dark theme
│   ├── .env              # VITE_API_URL
│   └── package.json
│
└── backend/
    ├── main.py           # FastAPI app, all routes and logic
    ├── requirements.txt
    └── .env              # DATABASE_URL
```

---

## 🚀 Getting Started

### Prerequisites

- Python 3.11+
- Node.js 18+
- PostgreSQL database (e.g. [Neon](https://neon.tech) — free tier works)

### Backend

```bash
cd backend

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env — set your DATABASE_URL

# Run
python main.py
# → http://localhost:8000
```

### Frontend

```bash
cd frontend

# Install dependencies
npm install

# Configure environment
echo "VITE_API_URL=http://localhost:8000" > .env

# Run
npm run dev
# → http://localhost:3000
```

### Database setup

Run in your PostgreSQL (Neon SQL Editor):

```sql
-- Table for tax rates (populate with your data)
CREATE TABLE IF NOT EXISTS sales_tax (
    id               SERIAL PRIMARY KEY,
    state_name       VARCHAR(50)  NOT NULL,
    state_base_tax   DECIMAL(5,2) NOT NULL,
    city_name        VARCHAR(100),
    zip_code         VARCHAR(10),
    local_tax        DECIMAL(5,2),
    combined_tax     DECIMAL(5,2),
    product_category VARCHAR(50),
    extra_tax        DECIMAL(5,2)
);

-- Orders table is created automatically on backend startup
```

---

## 📋 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/orders` | Create single order with tax calculation |
| `GET` | `/orders` | List orders (supports `skip` / `limit`) |
| `POST` | `/orders/import` | Bulk import orders from CSV file |
| `GET` | `/health` | Health check |

### POST /orders — Request body

```json
{
  "latitude": 40.7128,
  "longitude": -74.0060,
  "subtotal": 49.99,
  "timestamp": "2025-01-15T10:30:00Z"
}
```

### POST /orders — Response

```json
{
  "id": 1,
  "latitude": 40.7128,
  "longitude": -74.0060,
  "subtotal": 49.99,
  "city": "New York City",
  "state": "New York",
  "county": "New York County",
  "composite_tax_rate": 0.08875,
  "tax_amount": 4.43,
  "total_amount": 54.42,
  "breakdown": {
    "state_rate": 0.04,
    "county_rate": 0.04875,
    "city_rate": 0.0,
    "special_rates": 0.0
  },
  "jurisdictions": ["New York", "New York County", "New York City"]
}
```

---

## 📂 CSV Import Format

```csv
id,longitude,latitude,timestamp,subtotal
1,-74.0060,40.7128,2025-01-15 10:30:04.123456,49.99
2,-73.9442,40.6782,2025-01-15 11:00:08.654321,34.00
```

### ⚠️ CSV Import — Important Notes

**Processing speed: 1 row per second.**

Each row requires one call to the Nominatim API (OpenStreetMap). The public Nominatim server enforces a strict rate limit of **1 request per second** per the [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/). To comply, the importer waits 1.1 seconds between each row.

This means:
| Rows | Approximate time |
|---|---|
| 10 | ~11 seconds |
| 100 | ~2 minutes |
| 1 000 | ~17 minutes |
| 10 000 | ~3 hours |

**Do not close the browser tab or stop the server during import** — processing happens synchronously row by row on the backend.

### Other CSV nuances

- **Column order does not matter** — columns are matched by name, not position
- **Required columns:** `latitude`, `longitude`, `subtotal` — if any is missing or not a number, the row is skipped
- **`timestamp` column is optional** — if missing, current UTC time is used
- **Timestamp format:** `2025-01-15 10:30:04.123456` or ISO 8601 (`2025-01-15T10:30:00Z`) — both work. Nanoseconds (9 digits) are automatically truncated to microseconds (6 digits)
- **`id` column is ignored** — the database assigns its own auto-increment ID
- Failed rows are counted and reported in the response — they do not stop the import
- The entire import runs in a **single database transaction** — all successful rows are committed together at the end

---

## 🌍 Tax Rate Logic

```
GPS coordinates → Nominatim → state + county
    ↓
1. sales_tax WHERE state = ? AND county = ?   → use combined_tax
    ↓ not found
2. sales_tax WHERE state = ?                  → use state_base_tax only
    ↓ not found
3. Default rates by country (UA=20%, DE=19%, GB=20%, etc.)
```

---

## 📦 Requirements

```
fastapi==0.111.0
uvicorn[standard]==0.29.0
sqlalchemy==2.0.30
asyncpg==0.29.0
httpx==0.27.0
python-dotenv==1.0.1
pydantic==2.7.1
python-multipart==0.0.9
```
