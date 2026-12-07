const BASE_URL = import.meta.env.VITE_API_URL || '/api';

let accessToken = null;
let refreshPromise = null;
let onAuthLost = null;

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export function setOnAuthLost(handler) {
  onAuthLost = handler;
}

async function parseBody(response) {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function toApiError(response, body) {
  const error = body && typeof body === 'object' ? body.error : null;
  return new ApiError(
    response.status,
    error?.code || 'HTTP_ERROR',
    error?.message || 'Не вдалося виконати запит',
    error?.details,
  );
}

async function send(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
  const init = { method, credentials: 'include', headers: { ...headers } };

  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  if (auth && accessToken) {
    init.headers.Authorization = `Bearer ${accessToken}`;
  }

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, init);
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Немає підключення до мережі');
  }

  return { response, data: await parseBody(response) };
}

// Кілька паралельних запитів з простроченим токеном мають чекати один спільний refresh.
export function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = send('/auth/refresh', { method: 'POST', auth: false })
      .then(({ response, data }) => {
        if (!response.ok) throw toApiError(response, data);
        setAccessToken(data.accessToken);
        return data;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function request(path, options = {}) {
  let { response, data } = await send(path, options);

  const canRetry = options.auth !== false && path !== '/auth/refresh';
  if (response.status === 401 && canRetry) {
    try {
      await refreshAccessToken();
    } catch {
      setAccessToken(null);
      onAuthLost?.();
      throw toApiError(response, data);
    }
    ({ response, data } = await send(path, options));
  }

  if (!response.ok) throw toApiError(response, data);
  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
};
