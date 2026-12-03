import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

/**
 * Shared Axios client for communicating with the NEXUS LMIS API Gateway.
 */
export const apiClient = axios.create({
  baseURL,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json'
  }
});

/**
 * Fetch API Gateway liveness status from GET /api/health.
 * @returns {Promise<object>} Health response payload
 */
export async function fetchApiHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}
