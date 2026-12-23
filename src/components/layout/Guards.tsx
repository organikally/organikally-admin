import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '@/auth/AuthContext';
import type { Capability } from '@/auth/rbac';
import { LoadingState } from '@/components/ui/primitives';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Restoring session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  return <>{children}</>;
}

export function RequireCap({
  caps,
  children,
}: {
  caps: Capability[];
  children: ReactNode;
}) {
  const { can } = useAuth();
  const allowed = caps.some((c) => can(c));
  if (!allowed) return <Forbidden />;
  return <>{children}</>;
}

export function Forbidden() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-24 text-center">
      <div className="font-display text-xl leading-tight text-ink">Access restricted</div>
      <p className="max-w-md text-sm text-ink-faint">
        Your role does not have permission to view this section. Contact an administrator if you
        believe this is an error.
      </p>
    </div>
  );
}
