'use client';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { ApiError, BASE, clientSource } from './api';

/*
 * Grower ka apna session — staff wale se bilkul alag.
 *
 * Token ki chaabi bhi alag hai (`agp_khata_token`, staff ki `agp_token`).
 * Is se do faide hain: ek hi computer par munshi apne login mein aur grower
 * apne mein baith sakta hai, aur ek ka logout doosre ko nahi girata. Server
 * par bhi dono token alag hain — grower ka token staff ke kisi raaste par
 * chalta hi nahi.
 */
const TOKEN_KEY = 'agp_khata_token';

let memToken: string | null = null;

export function setPortalToken(t: string | null) {
  memToken = t;
  if (typeof window !== 'undefined') {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }
}

export function getPortalToken(): string | null {
  if (memToken) return memToken;
  if (typeof window !== 'undefined') {
    memToken = localStorage.getItem(TOKEN_KEY);
  }
  return memToken;
}

async function req<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const token = getPortalToken();
  const client = clientSource();
  const res = await fetch(BASE + '/portal' + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(client ? { 'X-Client-Source': client } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  if (res.status === 401 && token) {
    // Token mar chuka (password badla, ya dukaan ne login band kiya). Grower
    // ko apne login safhe par wapas — staff wale par nahi.
    setPortalToken(null);
    if (
      typeof window !== 'undefined' &&
      !window.location.pathname.startsWith('/khata/login')
    ) {
      window.location.href = '/khata/login';
    }
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const m = (data as { message?: string | string[] } | null)?.message;
    throw new ApiError(
      res.status,
      m ? (Array.isArray(m) ? m.join(', ') : m) : res.statusText || 'Request failed',
    );
  }
  return data as T;
}

export const portalApi = {
  get: <T,>(path: string) => req<T>('GET', path),
  post: <T,>(path: string, body?: unknown) => req<T>('POST', path, body),
  del: <T,>(path: string, body?: unknown) => req<T>('DELETE', path, body),
};

export interface Grower {
  id: string;
  name: string;
  code: string;
  email: string;
}

interface PortalCtx {
  grower: Grower | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<Grower>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<PortalCtx>(null as never);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [grower, setGrower] = useState<Grower | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getPortalToken()) {
      setGrower(null);
      setLoading(false);
      return;
    }
    try {
      setGrower(await portalApi.get<Grower>('/me'));
    } catch {
      setPortalToken(null);
      setGrower(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /*
   * Login yahin se hona chahiye, seedha `portalLogin` se nahi.
   *
   * `/khata/login` aur `/khata` dono ek hi `(portal)` layout ke andar hain,
   * aur provider usi layout mein baitha hai. Sirf token mehfooz kar dene se
   * provider ko khabar nahi hoti — us ke paas `grower` khali reh jata hai,
   * aur `/khata` khulte hi khud ko wapas login par bhej deta hai. Banda
   * sahi password daal kar bhi usi safhe par khara reh jata hai.
   */
  const signIn = useCallback(async (email: string, password: string) => {
    const g = await portalLogin(email, password);
    setGrower(g);
    setLoading(false);
    return g;
  }, []);

  const logout = useCallback(() => {
    setPortalToken(null);
    setGrower(null);
    if (typeof window !== 'undefined') window.location.href = '/khata/login';
  }, []);

  return (
    <Ctx.Provider value={{ grower, loading, signIn, logout, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export function usePortal() {
  return useContext(Ctx);
}

/** Login — kaamyab hone par token yahin mehfooz ho jata hai. */
export async function portalLogin(email: string, password: string) {
  const r = await req<{ token: string; grower: Grower }>('POST', '/login', {
    email,
    password,
  });
  setPortalToken(r.token);
  return r.grower;
}
