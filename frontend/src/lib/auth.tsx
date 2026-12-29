'use client';
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from 'react';
import { api, getToken, setToken } from './api';
import { clearCache } from './live';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'CEO' | 'SENIOR_ADMIN' | 'ADMIN';
  initials: string;
  avatarGradient: string;
  status: string;
  phone?: string;
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  isCEO: boolean;
  isAdmin: boolean;
  isSeniorAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get<User>('/auth/me')
      .then((u) => setUser(u))
      .catch(() => {
        setToken(null);
        setUser(null);
        clearCache();
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>('/auth/login', {
      email,
      password,
    });
    /*
     * Pichle bande ki naqlein pehle mita do.
     *
     * Ek hi computer par doosra banda login kare to usay ek lamhe ke liye
     * pichle bande ka data nazar aa sakta hai — aur yahan wo data khaton
     * aur paise ka hai. Ye us se pehle hi hat jana chahiye.
     */
    clearCache();
    setToken(res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    clearCache();
    if (typeof window !== 'undefined') window.location.href = '/';
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const u = await api.get<User>('/auth/me');
      setUser(u);
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <Ctx.Provider
      value={{
        user,
        loading,
        isCEO: user?.role === 'CEO',
        isAdmin: user?.role === 'ADMIN' || user?.role === 'SENIOR_ADMIN' || user?.role === 'CEO',
        isSeniorAdmin: user?.role === 'SENIOR_ADMIN' || user?.role === 'CEO',
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
