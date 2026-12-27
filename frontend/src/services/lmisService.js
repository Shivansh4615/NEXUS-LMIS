import { apiClient } from './apiClient.js';

function cleanParams(params = {}) {
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      out[k] = v;
    }
  }
  return out;
}

export async function fetchOverview(params = {}, signal) {
  const res = await apiClient.get('/analytics/overview', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchGeography(params = {}, signal) {
  const res = await apiClient.get('/analytics/geography', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchStateDistricts(stateId, params = {}, signal) {
  const res = await apiClient.get(`/analytics/geography/${encodeURIComponent(stateId)}/districts`, {
    params: cleanParams(params),
    signal
  });
  return res.data;
}

export async function fetchDistrictDetail(districtId, params = {}, signal) {
  const res = await apiClient.get(`/analytics/districts/${encodeURIComponent(districtId)}`, {
    params: cleanParams(params),
    signal
  });
  return res.data;
}

export async function fetchSectors(params = {}, signal) {
  const res = await apiClient.get('/analytics/sectors', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchTrades(params = {}, signal) {
  const res = await apiClient.get('/analytics/trades', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchForecastModels(signal) {
  const res = await apiClient.get('/forecasts/models', { signal });
  return res.data;
}

export async function fetchDemandForecasts(params = {}, signal) {
  const res = await apiClient.get('/forecasts/demand', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchGaps(params = {}, signal) {
  const res = await apiClient.get('/analytics/gaps', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchShortages(params = {}, signal) {
  const res = await apiClient.get('/analytics/shortages', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchOversupply(params = {}, signal) {
  const res = await apiClient.get('/analytics/oversupply', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchAlerts(params = {}, signal) {
  const res = await apiClient.get('/alerts', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchRecommendations(params = {}, signal) {
  const res = await apiClient.get('/recommendations', { params: cleanParams(params), signal });
  return res.data;
}

export async function fetchDeepHealth(signal) {
  const res = await apiClient.get('/health', { params: { deep: true }, signal });
  return res.data;
}

export async function fetchDataSources(signal) {
  const res = await apiClient.get('/analytics/data-sources', { signal });
  return res.data;
}
