import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

// Access token kept strictly in JS memory — NEVER written to localStorage or sessionStorage.
let inMemoryAccessToken = null;
let authTokenEpoch = 0;
let refreshPromise = null;
let onSessionExpiredCallback = null;

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function getAuthEpoch() {
  return authTokenEpoch;
}

export function bumpAuthEpoch() {
  authTokenEpoch += 1;
  inMemoryAccessToken = null;
  return authTokenEpoch;
}

export function setSessionExpiredHandler(handler) {
  onSessionExpiredCallback = typeof handler === 'function' ? handler : null;
}

function generateCorrelationId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ui-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

/**
 * Shared Axios instance using same-origin `/api` reverse proxy in Docker & Vite dev.
 * `withCredentials: true` transmits HttpOnly SameSite=Strict refresh cookies safely.
 */
export const apiClient = axios.create({
  baseURL,
  timeout: 12000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

const AUTH_SKIP_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout', '/auth/google'];

function shouldAttemptRefresh(config) {
  const url = config?.url || '';
  if (config?._retry) return false;
  return !AUTH_SKIP_REFRESH_PATHS.some((p) => url.includes(p));
}

/**
 * Single-flight refresh helper ensuring concurrent 401 responses or boot restores
 * trigger exactly ONE POST /api/auth/refresh call (preventing token rotation races).
 */
export async function performSingleFlightRefresh() {
  if (!refreshPromise) {
    const epoch = authTokenEpoch;
    refreshPromise = apiClient
      .post('/auth/refresh', {})
      .then((res) => {
        if (epoch !== authTokenEpoch) {
          return null;
        }
        const nextToken = res.data?.accessToken || null;
        setAccessToken(nextToken);
        return res.data;
      })
      .catch((err) => {
        if (epoch === authTokenEpoch) {
          setAccessToken(null);
        }
        throw err;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  if (!config.headers['x-correlation-id']) {
    config.headers['x-correlation-id'] = generateCorrelationId();
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalConfig = error?.config;
    if (error?.response?.status === 401 && shouldAttemptRefresh(originalConfig)) {
      originalConfig._retry = true;
      const epoch = authTokenEpoch;
      try {
        const refreshed = await performSingleFlightRefresh();
        if (epoch === authTokenEpoch && refreshed?.accessToken) {
          originalConfig.headers = originalConfig.headers || {};
          originalConfig.headers.Authorization = `Bearer ${refreshed.accessToken}`;
          return apiClient(originalConfig);
        }
      } catch (refreshError) {
        if (epoch === authTokenEpoch && onSessionExpiredCallback) {
          onSessionExpiredCallback();
        }
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);

export function resetRefreshFlightForTests() {
  refreshPromise = null;
  authTokenEpoch = 0;
}

export async function fetchApiHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}
