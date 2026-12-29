import {
  apiClient,
  bumpAuthEpoch,
  getAuthEpoch,
  performSingleFlightRefresh,
  setAccessToken
} from './apiClient.js';

export async function loginWithPassword({ email, password }) {
  const epoch = getAuthEpoch();
  const res = await apiClient.post('/auth/login', { email, password });
  if (epoch !== getAuthEpoch()) {
    return null;
  }
  setAccessToken(res.data?.accessToken || null);
  return res.data;
}

export async function registerAccount({ name, email, password }) {
  const epoch = getAuthEpoch();
  const res = await apiClient.post('/auth/register', { name, email, password });
  if (epoch !== getAuthEpoch()) {
    return null;
  }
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
  bumpAuthEpoch();
  try {
    await apiClient.post('/auth/logout', {});
  } finally {
    bumpAuthEpoch();
  }
}

/**
 * Day 11 integration interface for Google Sign-In backend verification.
 */
export async function authenticateWithGoogleIdToken(idToken) {
  const epoch = getAuthEpoch();
  const res = await apiClient.post('/auth/google', { idToken });
  if (epoch !== getAuthEpoch()) {
    return null;
  }
  setAccessToken(res.data?.accessToken || null);
  return res.data;
}
