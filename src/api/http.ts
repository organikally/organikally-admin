// Low-level HTTP core. Single place that knows about base URL, auth header,
// error envelope (§1) and idempotency keys.
import type { ApiError } from './types';
import { HttpError, outcomeFrom } from './httpError';

export { HttpError };

const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:8000/api/v1';

const TOKEN_KEY = 'organikaly.admin.token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// Subscribers notified on 401 so the app can force-logout.
type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null) {
  onUnauthorized = fn;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** multipart form (media upload) */
  form?: FormData;
  /** Extra request headers (for example X-Refund-Idempotency). */
  headers?: Record<string, string>;
  /**
   * Give up and throw a `timeout` error after this many ms. Defaults to 30 s for
   * JSON calls; uploads have no default limit.
   */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;

// Joins the caller's abort signal with a timeout. `timedOut()` tells the two
// apart afterwards so the error can say "too slow" rather than "cancelled".
function withTimeout(signal: AbortSignal | undefined, ms: number | undefined) {
  if (!ms) return { signal, done: () => undefined, timedOut: () => false };
  const ctrl = new AbortController();
  let fired = false;
  const timer = setTimeout(() => {
    fired = true;
    ctrl.abort();
  }, ms);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: ctrl.signal,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
    timedOut: () => fired,
  };
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(API_BASE.replace(/\/$/, '') + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  if (opts.headers) Object.assign(headers, opts.headers);

  let payload: BodyInit | undefined;
  if (opts.form) {
    payload = opts.form;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(opts.body);
  }

  const guard = withTimeout(opts.signal, opts.timeoutMs ?? (opts.form ? undefined : DEFAULT_TIMEOUT_MS));
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers,
      body: payload,
      signal: guard.signal,
    });
  } catch (e) {
    guard.done();
    if (guard.timedOut()) throw new HttpError(0, 'Timed out waiting for the server', 'timeout');
    throw new HttpError(0, `Network error: ${(e as Error).message}`, 'network');
  }

  if (res.status === 401) {
    onUnauthorized?.();
  }

  if (res.status === 204) {
    guard.done();
    return undefined as T;
  }

  let text: string;
  try {
    text = await res.text();
  } catch (e) {
    // The connection dropped while the answer was arriving.
    const timedOut = guard.timedOut();
    throw new HttpError(
      0,
      timedOut ? 'Timed out waiting for the server' : `Network error: ${(e as Error).message}`,
      timedOut ? 'timeout' : 'network',
    );
  } finally {
    guard.done();
  }
  const data = text ? safeJson(text) : undefined;

  if (!res.ok) {
    const detail =
      (data as ApiError | undefined)?.detail ?? res.statusText ?? 'Request failed';
    throw new HttpError(res.status, detail, 'http', outcomeFrom(data));
  }

  return data as T;
}

export interface BlobResponse {
  blob: Blob;
  /** Parsed from Content-Disposition, when the server supplies one. */
  filename: string | null;
}

// Same auth header / base URL / error envelope as `request`, but returns the raw
// response body as a Blob for file downloads (CSV export). Never parses JSON on
// success; still decodes a JSON error envelope on failure so toasts stay useful.
export async function requestBlob(path: string, opts: RequestOptions = {}): Promise<BlobResponse> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const guard = withTimeout(opts.signal, opts.timeoutMs ?? 60_000);
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers,
      signal: guard.signal,
    });
  } catch (e) {
    guard.done();
    if (guard.timedOut()) throw new HttpError(0, 'Timed out waiting for the server', 'timeout');
    throw new HttpError(0, `Network error: ${(e as Error).message}`, 'network');
  }

  if (res.status === 401) {
    onUnauthorized?.();
  }

  if (!res.ok) {
    let text = '';
    try {
      text = await res.text();
    } catch {
      /* the status alone is enough to explain the failure */
    } finally {
      guard.done();
    }
    const data = text ? safeJson(text) : undefined;
    const detail =
      (data as ApiError | undefined)?.detail ?? res.statusText ?? 'Request failed';
    throw new HttpError(res.status, detail);
  }

  let blob: Blob;
  try {
    blob = await res.blob();
  } catch (e) {
    throw new HttpError(0, `Network error: ${(e as Error).message}`, 'network');
  } finally {
    guard.done();
  }
  const cd = res.headers.get('Content-Disposition');
  const match = cd ? /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd) : null;
  return { blob, filename: match ? decodeURIComponent(match[1]) : null };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function newIdempotencyKey(): string {
  // randomUUID only exists on https and localhost; a phone opening the dev
  // server over plain http needs the fallback.
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export { API_BASE };
