// Talks to the social API in ../app/server/social.ts.
// In development `npm run dev` proxies /api to the nearby app server (port 5173).
// The iPhone build has no server of its own, so VITE_API_URL must point at the
// deployed app, e.g. https://nearby-world.vercel.app.

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '') + '/api/social/';
const TOKEN_KEY = 'nearby.token';

export const token = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (value: string | null) => value ? localStorage.setItem(TOKEN_KEY, value) : localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error { constructor(message: string, readonly status: number) { super(message); } }

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: 'Bearer ' + token() } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) { setToken(null); window.dispatchEvent(new Event('nearby:signed-out')); }
    throw new ApiError((data as { error?: string }).error ?? `Request failed (${response.status})`, response.status);
  }
  return data as T;
}
