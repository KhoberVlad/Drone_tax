import os
import csv
import io
import asyncio
import ssl
from contextlib import asynccontextmanager
from datetime import datetime
from typing import List, Optional

import httpx
from fastapi import FastAPI, UploadFile, File, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy import Column, Integer, Float, String, DateTime, JSON, Numeric, select, text
from sqlalchemy.orm import declarative_base

from dotenv import load_dotenv
load_dotenv()

# ─── PostgreSQL (Neon) ────────────────────────────────────────────────────────

DB_URL = "postgresql://neondb_owner:npg_BKfUd6AbWPQ4@ep-lucky-paper-ag703c7q-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"

if DB_URL.startswith("postgres://"):
    DB_URL = DB_URL.replace("postgres://", "postgresql+asyncpg://", 1)
elif DB_URL.startswith("postgresql://") and not DB_URL.startswith("postgresql+asyncpg://"):
    DB_URL = DB_URL.replace("postgresql://", "postgresql+asyncpg://", 1)

if "?" in DB_URL:
    DB_URL = DB_URL.split("?")[0]

ssl_ctx = ssl.create_default_context()
ssl_ctx.check_hostname = False
ssl_ctx.verify_mode = ssl.CERT_NONE

engine = create_async_engine(
    DB_URL,
    echo=False,
    connect_args={"ssl": ssl_ctx},
)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
Base = declarative_base()

# ─── Моделі БД ────────────────────────────────────────────────────────────────

class SalesTax(Base):
    __tablename__ = "sales_tax"
    id               = Column(Integer, primary_key=True)
    state_name       = Column(String(50),   nullable=False)
    state_base_tax   = Column(Numeric(5,2), nullable=False)
    city_name        = Column(String(100),  nullable=True)
    zip_code         = Column(String(10),   nullable=True)
    local_tax        = Column(Numeric(5,2), nullable=True)
    combined_tax     = Column(Numeric(5,2), nullable=True)
    product_category = Column(String(50),   nullable=True)
    extra_tax        = Column(Numeric(5,2), nullable=True)

class OrderDB(Base):
    __tablename__ = "orders"
    id                 = Column(Integer, primary_key=True, index=True)
    latitude           = Column(Float,    nullable=False)
    longitude          = Column(Float,    nullable=False)
    timestamp          = Column(DateTime, nullable=False)
    subtotal           = Column(Float,    nullable=False)
    city               = Column(String,   nullable=True)
    state              = Column(String,   nullable=True)
    county             = Column(String,   nullable=True)
    composite_tax_rate = Column(Float,    nullable=True)
    tax_amount         = Column(Float,    nullable=True)
    total_amount       = Column(Float,    nullable=True)
    breakdown          = Column(JSON,     nullable=True)
    jurisdictions      = Column(JSON,     nullable=True)

# ─── Pydantic схеми ───────────────────────────────────────────────────────────

class OrderCreate(BaseModel):
    latitude:  float
    longitude: float
    subtotal:  float
    timestamp: datetime

class OrderResponse(BaseModel):
    id:                 int
    latitude:           float
    longitude:          float
    subtotal:           float
    timestamp:          datetime
    city:               str
    state:              Optional[str] = None
    county:             Optional[str] = None
    composite_tax_rate: float
    tax_amount:         float
    total_amount:       float
    breakdown:          dict
    jurisdictions:      list

    model_config = {"from_attributes": True}

# ─── Nominatim API: координати → адреса ──────────────────────────────────────

async def get_location(lat: float, lon: float) -> dict:
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={
                    "lat": lat,
                    "lon": lon,
                    "format": "json",
                    "addressdetails": 1,
                },
                headers={
                    "User-Agent": "DroneTaxApp/2.0 (contact@yourdomain.com)",
                    "Accept-Language": "en",
                },
            )
            response.raise_for_status()
            data = response.json()

        addr = data.get("address", {})
        if not addr:
            raise ValueError("Empty address from Nominatim")

        return {
            "state":        addr.get("state", ""),
            "county":       addr.get("county") or addr.get("state_district", ""),
            "city":         addr.get("city") or addr.get("town") or addr.get("village") or "",
            "country_code": addr.get("country_code", "").upper(),
        }

    except Exception as e:
        print(f"Nominatim error: {e}")
        return {"state": "", "county": "", "city": "Unknown", "country_code": ""}

# ─── PostgreSQL: ставка з sales_tax ──────────────────────────────────────────

async def get_tax_from_db(state: str, county: str, db: AsyncSession) -> Optional[dict]:
    county_clean = county.replace(" County", "").replace(" county", "").strip()

    # 1. Точний збіг: state + county
    result = await db.execute(
        select(SalesTax)
        .where(text("LOWER(state_name) = LOWER(:state) AND LOWER(city_name) = LOWER(:county)"))
        .params(state=state, county=county_clean)
        .limit(1)
    )
    row = result.scalars().first()

    # 2. Fallback — тільки по штату
    if not row:
        result = await db.execute(
            select(SalesTax)
            .where(text("LOWER(state_name) = LOWER(:state)"))
            .params(state=state)
            .limit(1)
        )
        row = result.scalars().first()

    if not row:
        return None

    state_rate  = float(row.state_base_tax) / 100
    county_rate = float(row.local_tax or 0) / 100
    combined    = float(row.combined_tax or 0) / 100

    return {
        "state_rate":         state_rate,
        "county_rate":        county_rate,
        "city_rate":          0.0,
        "special_rates":      0.0,
        "composite_tax_rate": combined,
        "matched_state":      row.state_name,
        "matched_county":     row.city_name or "",
    }

# ─── Fallback: базова ставка штату (без county) ──────────────────────────────

async def get_state_base_tax(state: str, db: AsyncSession) -> Optional[dict]:
    """Повертає тільки state_base_tax якщо county не знайдено"""
    result = await db.execute(
        select(SalesTax)
        .where(text("LOWER(state_name) = LOWER(:state)"))
        .params(state=state)
        .limit(1)
    )
    row = result.scalars().first()

    if not row:
        return None

    state_rate = float(row.state_base_tax) / 100
    return {
        "state_rate":         state_rate,
        "county_rate":        0.0,
        "city_rate":          0.0,
        "special_rates":      0.0,
        "composite_tax_rate": state_rate,  # тільки базова ставка штату
        "matched_state":      row.state_name,
        "matched_county":     "",
    }

# ─── Дефолтні ставки для не-США ──────────────────────────────────────────────

DEFAULT_RATES: dict = {
    "UA": 20.0, "DE": 19.0, "FR": 20.0, "PL": 23.0,
    "GB": 20.0, "IT": 22.0, "ES": 21.0, "CZ": 21.0,
    "CA": 13.0, "AU": 10.0, "JP": 10.0, "CN": 13.0,
    "US": 10.0,  # дефолт якщо штат не знайдено в sales_tax
}

def get_default_tax(country_code: str) -> dict:
    rate = DEFAULT_RATES.get(country_code, 10.0) / 100
    return {
        "state_rate":         rate,
        "county_rate":        0.0,
        "city_rate":          0.0,
        "special_rates":      0.0,
        "composite_tax_rate": rate,
        "matched_state":      "",
        "matched_county":     "",
    }

# ─── Резолюція податку ────────────────────────────────────────────────────────

async def resolve_tax(lat: float, lon: float, db: AsyncSession) -> dict:
    addr = await get_location(lat, lon)

    if addr["country_code"] == "US":
        tax = await get_tax_from_db(addr["state"], addr["county"], db)
        if not tax:
            # Fallback: шукаємо базову ставку штату без county
            tax = await get_state_base_tax(addr["state"], db)
        if not tax:
            # Якщо штат взагалі не знайдено — дефолт 10%
            tax = get_default_tax("US")
    else:
        tax = get_default_tax(addr["country_code"])

    return {**addr, **tax}

# ─── Хелпер: jurisdictions ───────────────────────────────────────────────────

def build_jurisdictions(tax: dict) -> list:
    parts = []
    state  = tax.get("matched_state") or tax.get("state", "")
    county = tax.get("matched_county") or tax.get("county", "")
    city   = tax.get("city", "")
    if state:                       parts.append(state)
    if county and county != state:  parts.append(county)
    if city   and city != county:   parts.append(city)
    return parts

# ─── FastAPI ──────────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(OrderDB.__table__.create, checkfirst=True)
    yield

app = FastAPI(title="Drone Tax API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

async def get_db():
    async with AsyncSessionLocal() as session:
        yield session

# ─── POST /orders ─────────────────────────────────────────────────────────────

@app.post("/orders", response_model=OrderResponse)
async def create_order(order: OrderCreate, db: AsyncSession = Depends(get_db)):
    tax        = await resolve_tax(order.latitude, order.longitude, db)
    rate       = tax["composite_tax_rate"]
    tax_amount = round(order.subtotal * rate, 2)
    total      = round(order.subtotal + tax_amount, 2)

    ts = order.timestamp
    if ts.tzinfo is not None:
        ts = ts.replace(tzinfo=None)

    db_order = OrderDB(
        latitude=order.latitude,
        longitude=order.longitude,
        subtotal=order.subtotal,
        timestamp=ts,
        city=tax["city"],
        state=tax.get("matched_state") or tax.get("state"),
        county=tax.get("matched_county") or tax.get("county"),
        composite_tax_rate=rate,
        tax_amount=tax_amount,
        total_amount=total,
        breakdown={
            "state_rate":    tax["state_rate"],
            "county_rate":   tax["county_rate"],
            "city_rate":     tax["city_rate"],
            "special_rates": tax["special_rates"],
        },
        jurisdictions=build_jurisdictions(tax),
    )
    db.add(db_order)
    await db.commit()
    await db.refresh(db_order)
    return db_order

# ─── POST /orders/import ──────────────────────────────────────────────────────

@app.post("/orders/import")
async def import_orders(file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    content = await file.read()
    reader  = csv.DictReader(io.StringIO(content.decode("utf-8")))
    rows    = list(reader)
    success, failed = 0, 0

    for row in rows:
        try:
            lat      = float(row.get("latitude") or row.get("lat", ""))
            lon      = float(row.get("longitude") or row.get("lon", ""))
            subtotal = float(row.get("subtotal", ""))
            ts_raw   = row.get("timestamp", datetime.utcnow().isoformat())

            # Обрізаємо наносекунди — Python підтримує max мікросекунди (6 знаків)
            ts_raw = ts_raw.replace("Z", "").strip()
            if "." in ts_raw:
                base, frac = ts_raw.rsplit(".", 1)
                ts_raw = f"{base}.{frac[:6]}"

            ts = datetime.fromisoformat(ts_raw)
            if ts.tzinfo:
                ts = ts.replace(tzinfo=None)

            tax        = await resolve_tax(lat, lon, db)
            rate       = tax["composite_tax_rate"]
            tax_amount = round(subtotal * rate, 2)

            db.add(OrderDB(
                latitude=lat,
                longitude=lon,
                subtotal=subtotal,
                timestamp=ts,
                city=tax["city"],
                state=tax.get("matched_state") or tax.get("state"),
                county=tax.get("matched_county") or tax.get("county"),
                composite_tax_rate=rate,
                tax_amount=tax_amount,
                total_amount=round(subtotal + tax_amount, 2),
                breakdown={
                    "state_rate":    tax["state_rate"],
                    "county_rate":   tax["county_rate"],
                    "city_rate":     tax["city_rate"],
                    "special_rates": tax["special_rates"],
                },
                jurisdictions=build_jurisdictions(tax),
            ))
            success += 1
            await asyncio.sleep(1.1)  # Nominatim rate limit: 1 req/sec

        except Exception as e:
            print(f"Row error: {e}")
            failed += 1

    await db.commit()
    return {
        "message": f"Successfully imported {success} out of {len(rows)} orders",
        "failed":  failed,
    }

# ─── GET /orders ──────────────────────────────────────────────────────────────

@app.get("/orders", response_model=List[OrderResponse])
async def get_orders(skip: int = 0, limit: int = 50, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(OrderDB).order_by(OrderDB.id.desc()).offset(skip).limit(limit)
    )
    return result.scalars().all()

# ─── GET /health ──────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}

# ─── Запуск ───────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        reload=True,
    )