import { apiClient, performSingleFlightRefresh, setAccessToken } from './apiClient.js';

export async function loginWithPassword({ email, password }) {
  const res = await apiClient.post('/auth/login', { email, password });
  setAccessToken(res.data?.accessToken || null);
  return res.data;
}

export async function registerAccount({ name, email, password }) {
  const res = await apiClient.post('/auth/register', { name, email, password });
  setAccessToken(res.data?.accessToken || null);
  return res.data;
}

export async function restoreSession() {
  return performSingleFlightRefresh();
}

export async function fetchCurrentUser() {
  const res = await apiClient.get('/auth/me');
  return res.data;
}

export async function logoutSession() {
  try {
    await apiClient.post('/auth/logout', {});
  } finally {
    setAccessToken(null);
  }
}

/**
 * Day 11 integration interface for Google Sign-In backend verification.
 * Intentionally NOT wired to a fake UI button on Day 10.
 */
export async function authenticateWithGoogleIdToken(idToken) {
  const res = await apiClient.post('/auth/google', { idToken });
  setAccessToken(res.data?.accessToken || null);
  return res.data;
}
