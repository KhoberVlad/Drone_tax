// src/api/index.ts
import axios from 'axios';
import { OrderResponse, ImportResult, OrderFilters } from '../types';

const api = axios.create({
  baseURL: (import.meta as any).env.VITE_API_URL || 'http://localhost:8000',
  headers: { 'Content-Type': 'application/json' },
});

// POST /orders
export async function createOrder(data: {
  latitude: number;
  longitude: number;
  subtotal: number;
}): Promise<OrderResponse> {
  const res = await api.post<OrderResponse>('/orders', {
    ...data,
    timestamp: new Date().toISOString(), // Python бекенд вимагає timestamp
  });
  return res.data;
}

// POST /orders/import
export async function importOrders(file: File): Promise<ImportResult> {
  const form = new FormData();
  form.append('file', file);
  const res = await api.post<ImportResult>('/orders/import', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

// GET /orders?skip=0&limit=50
export async function fetchOrders(filters: OrderFilters): Promise<OrderResponse[]> {
  const res = await api.get<OrderResponse[]>('/orders', {
    params: {
      skip: filters.skip,
      limit: filters.limit,
    },
  });
  return res.data;
}
