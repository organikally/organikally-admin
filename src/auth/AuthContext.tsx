import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { turnOffAlerts } from '@/lib/webpush';
import type { ReactNode } from 'react';
import { auth } from '@/api/client';
import { getToken, setToken, setUnauthorizedHandler } from '@/api/http';
import type { Capability } from './rbac';
import { can } from './rbac';
import { SESSION_EXPIRED_KEY } from './sessionFlag';
import type { User } from '@/api/types';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  /** Ends every login of this account on every device, then signs out here. Throws if the server did not confirm. */
  signOutEverywhere: () => Promise<void>;
  can: (cap: Capability) => boolean;
}

const AuthCtx = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(!!getToken());

  const logout = useCallback(() => {
    // This device stops getting the alerts of the person who just left.
    void turnOffAlerts().catch(() => undefined);
    setToken(null);
    setUser(null);
    // best-effort server logout; ignore failures
    void auth.logout().catch(() => undefined);
  }, []);

  const signOutEverywhere = useCallback(async () => {
    // Only forget the session here once the server confirmed: a failed call leaves every login as it was.
    await auth.signOutEverywhere();
    void turnOffAlerts().catch(() => undefined);
    setToken(null);
    setUser(null);
  }, []);

  // Force logout on any 401 from the API layer.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Only a signed-in person whose token stopped working has "expired"; a
      // wrong password on the login form is not that.
      if (getToken()) {
        try {
          sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
        } catch {
          /* storage blocked: the login page just will not explain */
        }
      }
      setToken(null);
      setUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Restore session from a persisted token.
  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    auth
      .me()
      .then((u) => {
        if (!cancelled) setUser(u);
      })
      .catch(() => {
        if (!cancelled) {
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await auth.login(email, password);
    setToken(res.access_token);
    setUser(res.user);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      login,
      logout,
      signOutEverywhere,
      can: (cap: Capability) => can(user?.role, cap),
    }),
    [user, loading, login, logout, signOutEverywhere],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
