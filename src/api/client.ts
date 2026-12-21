import { getAccessToken } from '../auth/msal';
import { config } from '../config';

export class ApiError extends Error {
  constructor(public status: number, public code: string, public correlationId: string | null) {
    super(`${status} ${code}`);
    this.name = 'ApiError';
  }
}

export const mocksEnabled = () => config().useMocks;

// Olga.Core speaks snake_case JSON; the UI uses camelCase.
// .NET's SnakeCaseLower serializes ETag as e_tag; UI models use etag.
const toCamel = (s: string) => s === 'e_tag' ? 'etag' : s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const toSnake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
function convertKeys(value: unknown, fn: (k: string) => string): unknown {
  if (Array.isArray(value)) return value.map((v) => convertKeys(v, fn));
  if (value && typeof value === 'object') {
    // SCI's payload is an opaque, hashed JSON document with its own schema.
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [fn(k), k === 'payload' ? v : convertKeys(v, fn)]));
  }
  return value;
}

interface RequestOptions {
  /** Return the successful response as text instead of decoding JSON. */
  responseType?: 'text' | 'blob';
  /** Strong entity tag returned with the latest resource representation. */
  ifMatch?: string;
  /** Stable key for retries of one logical mutation. */
  idempotencyKey?: string;
}

export async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  const { apiBaseUrl, requestTimeoutMs } = config();
  const headers: Record<string, string> = { Accept: options.responseType === 'text' ? 'text/csv' : options.responseType === 'blob' ? 'image/webp' : 'application/json' };
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  // Olga.Core rejects /v1 writes without an idempotency key.
  if (method !== 'GET') headers['Idempotency-Key'] = options.idempotencyKey ?? crypto.randomUUID();
  if (options.ifMatch) headers['If-Match'] = options.ifMatch;
  const token = await getAccessToken();
  if (config().auth.mode === 'entra' && !token) throw new ApiError(0, 'SIGN_IN_REQUIRED', null);
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl}${path}`, {
      method,
      headers,
      body: multipart ? body : body === undefined ? undefined : JSON.stringify(convertKeys(body, toSnake)),
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === 'TimeoutError';
    throw new ApiError(0, timedOut ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR', null);
  }

  if (!res.ok) {
    let code = res.status === 401 ? 'UNAUTHORIZED'
      : res.status === 403 ? 'FORBIDDEN'
        : res.status === 412 ? 'RESOURCE_VERSION_CONFLICT'
          : 'REQUEST_FAILED';
    try {
      const err = await res.json();
      const candidate = err?.code ?? err?.error;
      if (typeof candidate === 'string' && candidate) code = candidate;
    } catch { /* non-JSON error body */ }
    throw new ApiError(res.status, code, res.headers.get('X-Correlation-Id'));
  }
  if (res.status === 204) return undefined as T;
  if (options.responseType === 'text') return await res.text() as T;
  if (options.responseType === 'blob') return await res.blob() as T;
  const value = convertKeys(await res.json(), toCamel) as T;
  const etag = res.headers.get('ETag');
  if (etag && value && typeof value === 'object' && !Array.isArray(value)) {
    Object.assign(value, { etag });
  }
  return value;
}
