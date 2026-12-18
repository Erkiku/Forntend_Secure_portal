import type { ApiResult } from '@/types';

const TOKEN_STORAGE_KEY = 'hackathon_access_token';

export function getApiBaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim();
  if (!raw) return 'http://localhost:4000';
  const withProtocol =
    raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
  return withProtocol.replace(/\/+$/, '');
}

export function buildApiUrl(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAccessToken(token: string | null | undefined): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAccessToken(): void {
  setAccessToken(null);
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const token = getAccessToken();
  const targetUrl = buildApiUrl(path);
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options?.headers ?? {}),
      },
    });
  } catch {
    const pageOrigin =
      typeof window !== 'undefined' ? window.location.origin : 'this site';
    throw new Error(
      `Cannot reach Backend API (${targetUrl}). Ensure your Render backend is live, NEXT_PUBLIC_API_BASE_URL is set on Vercel (and redeployed), and backend FRONTEND_ORIGINS includes ${pageOrigin}.`
    );
  }

  const rawText = await response.text();
  let payload: ApiResult<T> | null = null;
  try {
    payload = JSON.parse(rawText) as ApiResult<T>;
  } catch {
    throw new Error(
      `Backend returned non-JSON response (HTTP ${response.status}): ${rawText.slice(0, 120) || response.statusText}`
    );
  }

  if (!response.ok || !payload.success) {
    const msg = !payload.success
      ? payload.error.message
      : `Request failed with status ${response.status}`;
    const err = new Error(msg) as Error & { code?: string; status?: number };
    err.code = !payload.success ? payload.error.code : 'HTTP_ERROR';
    err.status = response.status;
    throw err;
  }

  return payload.data;
}

export async function downloadApiFile(
  path: string,
  filename: string
): Promise<void> {
  const token = getAccessToken();
  const response = await fetch(buildApiUrl(path), {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  if (!response.ok) {
    throw new Error(`Export failed with status ${response.status}`);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
