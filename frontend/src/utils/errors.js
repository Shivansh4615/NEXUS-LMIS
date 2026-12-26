/**
 * Normalizes Axios/backend API errors without leaking stack traces or internal hosts.
 */
export function normalizeApiError(error) {
  if (!error) {
    return { status: 0, code: 'UNKNOWN_ERROR', message: 'An unexpected error occurred.', retryAfterSeconds: null, fieldErrors: {} };
  }

  if (error.code === 'ERR_CANCELED' || error.name === 'CanceledError' || error.name === 'AbortError') {
    return { status: 0, code: 'ABORTED', message: 'Request cancelled.', retryAfterSeconds: null, fieldErrors: {} };
  }

  const response = error.response;
  if (!response) {
    return {
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the API Gateway. Verify services are running and retry.',
      retryAfterSeconds: null,
      fieldErrors: {}
    };
  }

  const status = response.status;
  const payload = response.data || {};
  const errObj = payload.error || {};
  const retryHeader = response.headers?.['retry-after'];
  const retryAfterSeconds = retryHeader ? Number.parseInt(retryHeader, 10) || null : null;

  let fallbackMessage = 'Request could not be completed. Please try again.';
  if (status === 401) fallbackMessage = errObj.message || 'Your session has expired. Please sign in again.';
  else if (status === 403) fallbackMessage = errObj.message || 'You do not have permission to access this resource.';
  else if (status === 404) fallbackMessage = errObj.message || 'The requested resource was not found.';
  else if (status === 429) {
    fallbackMessage = retryAfterSeconds
      ? `Too many requests. Please wait ${retryAfterSeconds} seconds before retrying.`
      : 'Too many requests. Please wait briefly before retrying.';
  } else if (status >= 500) {
    fallbackMessage = 'A backend service is temporarily unavailable. Please try again shortly.';
  }

  return {
    status,
    code: errObj.code || `HTTP_${status}`,
    message: errObj.message || payload.message || fallbackMessage,
    retryAfterSeconds,
    fieldErrors: errObj.details?.fieldErrors || errObj.fieldErrors || {}
  };
}
