import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, RotateCw, XCircle } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Button, Card, CardHeader, ErrorState, Skeleton } from '@/components/ui/primitives';
import { Pill } from '@/components/ui/StatusPill';
import { checklistCounts } from '@/lib/commerce';
import { errorMessage } from '@/lib/errors';
import type { HealthItem } from '@/api/commerceTypes';

// Where to go to fix each red row. A row with no screen (a server setting) says so in its sentence.
const FIX: Record<string, { to: string; label: string }> = {
  warehouse: { to: '/store/settings', label: 'Choose the warehouse' },
  serviceable_pincodes: { to: '/store/settings', label: 'Set the pincodes' },
  courier: { to: '/store/settings', label: 'Open courier settings' },
  seller_details: { to: '/store/business', label: 'Fill in business details' },
};

/**
 * The launch checklist: green or red rows with a plain sentence each. The server answers yes or no and
 * counts only, never a key or a secret. A red row marked "blocks selling" must be fixed before real orders.
 */
export function SetupChecklist({ compact = false }: { compact?: boolean }) {
  const q = useQuery({
    queryKey: ['store', 'health-checks'],
    queryFn: storeApi.health.checks,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const d = q.data;
  const counts = d ? checklistCounts(d.items) : null;
  // The dashboard strip stays out of the way when everything is fine.
  if (compact && d && d.all_green) return null;

  return (
    <Card className="mb-4">
      <CardHeader
        title="Setup checklist"
        subtitle={
          d
            ? d.ready
              ? 'Everything that blocks selling is in place.'
              : 'Fix the red rows marked "blocks selling" before taking real orders.'
            : 'Is this store ready to take real orders?'
        }
        action={
          <div className="flex items-center gap-2">
            {counts && (
              <Pill tone={counts.redCritical > 0 ? 'danger' : counts.redWarning > 0 ? 'warning' : 'success'} className="normal-case">
                {counts.green} of {counts.total} ready
              </Pill>
            )}
            <Button variant="ghost" className="h-8 px-2" aria-label="Check again" disabled={q.isFetching} onClick={() => q.refetch()}>
              <RotateCw className={q.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} strokeWidth={1.5} />
            </Button>
          </div>
        }
      />
      {q.isLoading ? (
        <Skeleton className="h-28 w-full" />
      ) : q.isError && !d ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : d ? (
        <>
          {d.production && (
            <p className="mb-2 text-xs text-ink-faint">This is a live server: test payment keys and a missing email setup count as red.</p>
          )}
          <ul className="divide-y divide-line">
            {(compact ? d.items.filter((i) => !i.ok) : d.items).map((i) => (
              <Row key={i.key} item={i} />
            ))}
          </ul>
          {compact && (
            <div className="mt-3 text-right">
              <Link to="/store/setup" className="text-xs font-medium text-gold-ink underline">
                Open the full checklist
              </Link>
            </div>
          )}
        </>
      ) : null}
    </Card>
  );
}

function Row({ item }: { item: HealthItem }) {
  const fix = !item.ok ? FIX[item.key] : undefined;
  return (
    <li className="flex items-start gap-3 py-2.5 text-sm">
      {item.ok ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" strokeWidth={1.5} aria-label="Ready" />
      ) : (
        <XCircle className={`mt-0.5 h-5 w-5 shrink-0 ${item.critical ? 'text-danger' : 'text-warning'}`} strokeWidth={1.5} aria-label="Not ready" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink">{item.label}</span>
          {!item.ok && item.critical && <Pill tone="danger" className="normal-case">blocks selling</Pill>}
          {!item.ok && !item.critical && <Pill tone="warning" className="normal-case">worth fixing</Pill>}
        </div>
        <p className="mt-0.5 break-words text-ink-muted">{item.detail}</p>
        {fix && (
          <Link to={fix.to} className="mt-1 inline-block text-xs font-medium text-gold-ink underline">
            {fix.label}
          </Link>
        )}
      </div>
    </li>
  );
}
