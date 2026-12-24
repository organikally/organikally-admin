import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCw, Scale } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, Skeleton } from '@/components/ui/primitives';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { errorMessage } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import { statRows } from '@/lib/reconciliation';
import { RecountPanel } from '@/components/store/RecountPanel';
import type { ReconciliationRun } from '@/api/types';

export function StoreReconciliationPage() {
  const qc = useQueryClient();
  const summary = useQuery({
    queryKey: ['store', 'reconciliation', 'summary'],
    queryFn: storeApi.reconciliation.summary,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const runner = useActionRunner(() => void summary.refetch());
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<ReconciliationRun | null>(null);

  function run() {
    void runner.run('run', () => storeApi.reconciliation.run(), {
      inline: true,
      onSuccess: (r) => {
        setResult(r);
        setConfirm(false);
        void qc.invalidateQueries({ queryKey: ['store', 'reconciliation'] });
        void qc.invalidateQueries({ queryKey: ['store', 'attention'] });
        void qc.invalidateQueries({ queryKey: ['store', 'orders'] });
      },
    });
  }

  const s = summary.data;
  const rows = statRows(result?.stats);

  return (
    <div>
      <PageHeader
        title="Payment reconciliation"
        description="Checks the store's records against Razorpay and repairs what got stuck: lost webhooks, unfinished refunds, orders paid but not marked paid."
        actions={
          <>
            <Link to="/store/settlements" className="btn-secondary">
              Razorpay settlements
            </Link>
            <Button onClick={() => { runner.clearError(); setConfirm(true); }} disabled={runner.isBusy}>
              <Scale className="h-4 w-4" strokeWidth={1.5} />
              Run reconciliation
            </Button>
          </>
        }
      />

      <Card className="mb-4">
        <CardHeader
          title="What needs a person"
          action={
            <Button variant="ghost" className="h-8 px-2" disabled={summary.isFetching} onClick={() => summary.refetch()}>
              <RotateCw className={summary.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} strokeWidth={1.5} />
            </Button>
          }
        />
        {summary.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : summary.isError && !s ? (
          <ErrorState message={errorMessage(summary.error)} onRetry={() => summary.refetch()} />
        ) : s ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              label="Orders flagged for review"
              value={s.orders_needing_review}
              to="/store/orders?needs_reconciliation=1"
              cta="See the orders"
            />
            <Tile
              label="Payment events that failed"
              value={s.events_in_error}
              to="/store/attention?kind=webhook_stuck"
              cta="Replay them"
            />
            <Tile
              label="Events matching no order"
              value={s.events_unmatched}
              to="/store/attention?kind=webhook_stuck"
              cta="See them"
            />
            <Tile
              label="Stock holds not given back"
              value={s.stock_release_failures ?? 0}
              to="#recount"
              cta="Recount reserved stock"
            />
          </div>
        ) : null}
      </Card>

      <div id="recount">
        <RecountPanel onChanged={() => void summary.refetch()} />
      </div>

      {result && (
        <Card pad={false}>
          <div className="border-b border-line px-4 py-3">
            <h3 className="font-display text-base leading-tight text-ink">Result of the last run</h3>
            <p className="text-xs text-ink-faint">{rows.some((r) => r.changed) ? 'Some things were repaired.' : 'Nothing needed repairing.'}</p>
          </div>
          <dl className="divide-y divide-line">
            {rows.map((r) => (
              <div key={r.key} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <dt className={r.changed ? 'font-medium text-ink' : 'text-ink-faint'}>{r.label}</dt>
                <dd className="tnum">{r.value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      <ConfirmDialog
        open={confirm}
        title="Run reconciliation now"
        confirmLabel="Run reconciliation"
        onClose={() => setConfirm(false)}
        onConfirm={run}
        busy={runner.isBusy}
        error={runner.error}
      >
        <p>
          The server asks Razorpay about every order, refund and payment event that looks stuck, and repairs them. It
          can take a minute. It is safe to run more than once.
        </p>
        <Notice tone="info">
          Repairs can finish refunds and mark orders paid, and the customer messages that go with them (paid,
          delivered, refund) are sent as normal.
        </Notice>
      </ConfirmDialog>
    </div>
  );
}

function Tile({ label, value, to, cta }: { label: string; value: number; to: string; cta: string }) {
  return (
    <div className="rounded-card border border-line bg-surface/60 p-3">
      <div className="text-xs text-ink-faint">{label}</div>
      <div className={`font-display text-3xl tnum ${value > 0 ? 'text-danger' : 'text-success'}`}>{value}</div>
      {value > 0 && (
        to.startsWith('#') ? (
          <a href={to} className="text-xs font-medium text-gold-ink underline">
            {cta}
          </a>
        ) : (
          <Link to={to} className="text-xs font-medium text-gold-ink underline">
            {cta}
          </Link>
        )
      )}
    </div>
  );
}
