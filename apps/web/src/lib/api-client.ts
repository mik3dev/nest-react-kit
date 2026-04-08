import { ApiError, type ApiErrorBody } from './api-error.js';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuthRefresh?: boolean;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp('(?:^|; )' + escaped + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]!) : null;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function doFetch<T>(
  path: string,
  init: ApiFetchOptions,
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (!SAFE_METHODS.has(method)) {
    const csrf = readCookie('csrf_token');
    if (csrf) headers.set('x-csrf-token', csrf);
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const data: unknown = text ? safeParseJson(text) : undefined;

  if (!response.ok) {
    const body: ApiErrorBody =
      data && typeof data === 'object'
        ? (data as ApiErrorBody)
        : { error: `http_${response.status}` };
    throw new ApiError(response.status, body);
  }

  return data as T;
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

let refreshInFlight: Promise<void> | null = null;

async function refreshSession(): Promise<void> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = doFetch<{ ok: true }>('/auth/refresh', {
    method: 'POST',
    skipAuthRefresh: true,
  })
    .then(() => undefined)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

export async function apiFetch<T>(
  path: string,
  init: ApiFetchOptions = {},
): Promise<T> {
  try {
    return await doFetch<T>(path, init);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.status !== 401 ||
      init.skipAuthRefresh
    ) {
      throw error;
    }

    try {
      await refreshSession();
    } catch {
      throw error;
    }

    return doFetch<T>(path, { ...init, skipAuthRefresh: true });
  }
}
