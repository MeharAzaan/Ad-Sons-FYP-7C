export const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';
const TOKEN_KEY = 'agp_token';

let memToken: string | null = null;

export function setToken(t: string | null) {
  memToken = t;
  if (typeof window !== 'undefined') {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }
}

export function getToken(): string | null {
  if (memToken) return memToken;
  if (typeof window !== 'undefined') {
    memToken = localStorage.getItem(TOKEN_KEY);
  }
  return memToken;
}

/**
 * Uploaded files (product pictures) API ke neeche serve hoti hain:
 * `<BASE>/uploads/products/...`. Database mein path `/uploads/...` rehta hai,
 * aur URL yahan bana lete hain.
 *
 * `/api` ke neeche isliye ke nginx sirf /api ko backend tak bhejta hai.
 */
export function mediaUrl(path?: string | null): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return BASE.replace(/\/+$/, '') + path;
}

/** multipart upload (image) — `req` JSON bhejta hai, ye FormData. */
export async function uploadFile(path: string, file: File): Promise<{ url: string }> {
  const token = getToken();
  const client = clientSource();
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(client ? { 'X-Client-Source': client } : {}),
      // Content-Type jaan boojh kar set nahi — browser khud boundary lagata hai
    },
    body: fd,
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = data?.message
      ? Array.isArray(data.message) ? data.message.join(', ') : data.message
      : 'Upload failed';
    throw new ApiError(res.status, msg);
  }
  return data;
}

const CLIENT_KEY = 'agp_client';

/**
 * Mobile app (Flutter WebView) page load par `localStorage.agp_client = 'app'`
 * set kar deti hai. Wahi flag har request ke saath jata hai taake backend
 * "App" aur "Chrome Web" mein farq kar sake — WebView ka User-Agent bilkul
 * Android Chrome jaisa hota hai, is liye sirf UA par bharosa nahi.
 */
export function clientSource(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(CLIENT_KEY) || '';
  } catch {
    return '';
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T = any>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const token = getToken();
  const client = clientSource();
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(client ? { 'X-Client-Source': client } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  /*
   * Token mar gaya — login safhe par wapas.
   *
   * Magar login ki apni darkhwast par nahi. Ghalat password ka jawab bhi 401
   * hota hai, aur us par safha badal dena do nuqsan karta hai: error dikhne
   * se pehle hi ghayab ho jata hai, aur bulane wale ko jawab milta hi nahi —
   * jis se grower wale login par girna (neeche LoginForm) mumkin na rehta.
   */
  const isLoginCall = path.startsWith('/auth/login');
  if (res.status === 401 && !isLoginCall) {
    setToken(null);
    if (
      typeof window !== 'undefined' &&
      !window.location.pathname.startsWith('/login')
    ) {
      window.location.href = '/login';
    }
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      data && data.message
        ? Array.isArray(data.message)
          ? data.message.join(', ')
          : data.message
        : res.statusText || 'Request failed';
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export const api = {
  get: <T = any>(path: string) => req<T>('GET', path),
  post: <T = any>(path: string, body?: unknown) => req<T>('POST', path, body),
  patch: <T = any>(path: string, body?: unknown) => req<T>('PATCH', path, body),
  del: <T = any>(path: string) => req<T>('DELETE', path),
};
