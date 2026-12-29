import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { turnOffAlerts } from '@/lib/webpush';
import type { ReactNode } from 'react';
import { auth } from '@/api/client';
import { getToken, setToken, setUnauthorizedHandler } from '@/api/http';
import type { Capability } from './rbac';
import { can } from './rbac';
import { SESSION_EXPIRED_KEY } from './sessionFlag';
import { queryClient } from '@/lib/queryClient';
import { isRefused } from '@/lib/errors';
import type { User } from '@/api/types';

/** Forget the person: their login, and everything of theirs this tab has read. */
function forget(setUser: (u: null) => void): void {
  setToken(null);
  setUser(null);
  queryClient.clear();
}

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
    forget(setUser);
    // best-effort server logout; ignore failures
    void auth.logout().catch(() => undefined);
  }, []);

  const signOutEverywhere = useCallback(async () => {
    // Only forget the session here once the server confirmed: a failed call leaves every login as it was.
    await auth.signOutEverywhere();
    void turnOffAlerts().catch(() => undefined);
    forget(setUser);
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
      forget(setUser);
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
    let again: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const me = await auth.me();
        if (!cancelled) setUser(me);
      } catch (e) {
        if (cancelled) return;
        // A server restart or a dropped line says nothing about the login: keep it and ask again.
        if (!isRefused(e)) {
          again = setTimeout(() => void check(), 3_000);
          return;
        }
        forget(setUser);
      }
      if (!cancelled) setLoading(false);
    };
    void check();
    return () => {
      cancelled = true;
      clearTimeout(again);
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
      can: (cap: Capability) => can(user?.role, cap, user?.store_caps),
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
