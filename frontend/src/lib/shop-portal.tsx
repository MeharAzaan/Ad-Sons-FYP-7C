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
 * Dukaan ke apne customer ka session — staff aur grower dono se alag.
 *
 * Token ki chaabi bhi alag hai (`agp_shop_token`; staff ki `agp_token`, grower
 * ki `agp_khata_token`). Is se do faide hain: ek hi computer par munshi apne
 * login mein aur customer apne mein baith sakta hai, aur ek ka logout doosre
 * ko nahi girata.
 *
 * Server par bhi teenon token alag hain — customer ka token staff ya grower ke
 * kisi raaste par chalta hi nahi.
 */
const TOKEN_KEY = 'agp_shop_token';

let memToken: string | null = null;

export function setShopToken(t: string | null) {
  memToken = t;
  if (typeof window !== 'undefined') {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }
}

export function getShopToken(): string | null {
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
  const token = getShopToken();
  const client = clientSource();
  const res = await fetch(BASE + '/shop-portal' + path, {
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
    /*
     * Token mar chuka — password badla, ya dukaan ne login band kiya.
     *
     * Customer ko us ke apne login safhe par wapas, staff wale par nahi. Us
     * ke paas staff ka login hai hi nahi, aur wahan pohnch kar wo samajhta
     * hai ke us ka khata hi khatam ho gaya.
     */
    setShopToken(null);
    if (typeof window !== 'undefined' && !location.pathname.endsWith('/login')) {
      location.href = '/my-account/login';
    }
  }

  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!res.ok) {
    const msg = data?.message
      ? Array.isArray(data.message) ? data.message.join(', ') : data.message
      : 'Something went wrong';
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export const shopApi = {
  get: <T = any>(path: string) => req<T>('GET', path),
  post: <T = any>(path: string, body?: unknown) => req<T>('POST', path, body),
};

export interface ShopMe {
  id: string;
  name: string;
  code: string;
  email: string;
  /** Apna password bana liya, ya abhi tak dukaan wala hi chal raha hai */
  passwordSet: boolean;
}

interface Ctx {
  me: ShopMe | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
  refresh: () => Promise<void>;
}

const ShopCtx = createContext<Ctx>({
  me: null,
  loading: true,
  signIn: async () => {},
  signOut: () => {},
  refresh: async () => {},
});

export function ShopPortalProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<ShopMe | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setMe(await shopApi.get<ShopMe>('/me'));
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    if (!getShopToken()) {
      setLoading(false);
      return;
    }
    void refresh().finally(() => setLoading(false));
  }, [refresh]);

  /*
   * Login yahin se hona chahiye, seedha `shopLogin` se nahi.
   *
   * `/my-account/login` aur `/my-account` dono ek hi layout ke andar hain, aur
   * layout ke paas `me` ka apna hissa hai. Bahar se login karne par token to
   * mil jata hai magar `me` khali reh jata — aur safha khud ko bina login ke
   * samajh kar wapas login par bhej deta.
   */
  const signIn = useCallback(async (email: string, password: string) => {
    const r = await shopLogin(email, password);
    setMe({ ...r.customer, passwordSet: r.passwordSet });
  }, []);

  const signOut = useCallback(() => {
    setShopToken(null);
    setMe(null);
    if (typeof window !== 'undefined') location.href = '/my-account/login';
  }, []);

  return (
    <ShopCtx.Provider value={{ me, loading, signIn, signOut, refresh }}>
      {children}
    </ShopCtx.Provider>
  );
}

export const useShopPortal = () => useContext(ShopCtx);

export async function shopLogin(email: string, password: string) {
  const r = await shopApi.post<{
    token: string;
    customer: { id: string; name: string; code: string; email: string };
    passwordSet: boolean;
  }>('/login', { email, password });
  setShopToken(r.token);
  return r;
}
