// src/types/index.ts

export interface TaxBreakdown {
  state_rate: number;
  county_rate: number;
  city_rate: number;
  special_rates: number;
}

export interface OrderResponse {
  id: number;
  latitude: number;
  longitude: number;
  subtotal: number;
  timestamp: string;
  city: string;
  composite_tax_rate: number;
  tax_amount: number;
  total_amount: number;
  breakdown: TaxBreakdown;
  jurisdictions: string[];
}

export interface ImportResult {
  message: string;
}

export interface OrderFilters {
  skip: number;
  limit: number;
}
