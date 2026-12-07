import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setCsrfToken } from '../lib/api';
import type { User } from '../lib/types';

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  login(email: string, password: string): Promise<User>;
  register(data: { name: string; email: string; phone: string; password: string }): Promise<User>;
  logout(): Promise<void>;
  refresh(): Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

interface MeResponse {
  user: User | null;
  csrfToken: string;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get<MeResponse>('/api/auth/me');
      setCsrfToken(me.csrfToken);
      setUser(me.user);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (email: string, password: string) => {
    const r = await api.post<MeResponse>('/api/auth/login', { email, password });
    setCsrfToken(r.csrfToken);
    setUser(r.user);
    return r.user!;
  };
  const register = async (data: { name: string; email: string; phone: string; password: string }) => {
    const r = await api.post<MeResponse>('/api/auth/register', data);
    setCsrfToken(r.csrfToken);
    setUser(r.user);
    return r.user!;
  };
  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      setUser(null);
      setCsrfToken(null);
      await refresh(); // lấy phiên khách mới + CSRF mới
    }
  };

  return <Ctx.Provider value={{ user, loading, error, login, register, logout, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used within AuthProvider');
  return c;
};
