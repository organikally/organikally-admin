import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RotateCw } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, EmptyState, ErrorState, TableSkeleton } from '@/components/ui/primitives';
import { SeverityPill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { fromNow } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import { useAttentionQueue } from '@/lib/useAttentionQueue';
import { attentionTarget, backlogText, cutKinds, kindCountText, kindLabel, sortAttention } from '@/lib/attention';
import { useAuth } from '@/auth/AuthContext';
import type { AttentionItem, AttentionSeverity } from '@/api/types';
import clsx from 'clsx';

const SEVERITIES: { value: AttentionSeverity | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export function StoreAttentionPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const q = useAttentionQueue();
  // The filters can arrive in the address (a link from reconciliation).
  const [params] = useSearchParams();
  const [severity, setSeverity] = useState<AttentionSeverity | ''>(() => {
    const s = params.get('severity');
    return s === 'high' || s === 'medium' || s === 'low' ? s : '';
  });
  const [kind, setKind] = useState(params.get('kind') ?? '');
  const [replaying, setReplaying] = useState<AttentionItem | null>(null);
  const runner = useActionRunner(() => void q.refetch());

  const data = q.data;
  const all = useMemo(() => sortAttention(data?.items ?? []), [data]);
  const visible = useMemo(
    () => all.filter((i) => (!severity || i.severity === severity) && (!kind || i.kind === kind)),
    [all, severity, kind],
  );
  const kinds = useMemo(
    () => Object.entries(data?.counts ?? {}).sort((a, b) => b[1] - a[1]),
    [data],
  );
  const cut = useMemo(() => cutKinds(data?.counts ?? {}, data?.items ?? []), [data]);
  const anyHidden = cut.length > 0;
  const sevCounts = useMemo(() => {
    const c: Record<string, number> = { high: 0, medium: 0, low: 0 };
    for (const i of all) c[i.severity] = (c[i.severity] ?? 0) + 1;
    return c;
  }, [all]);

  function replay() {
    if (!replaying) return;
    const item = replaying;
    void runner.run('replay', () => storeApi.attention.replay(item.code ?? item.entity_id), {
      inline: true,
      onSuccess: async () => {
        setReplaying(null);
        await qc.invalidateQueries({ queryKey: ['store', 'attention'] });
      },
      success: (r) =>
        r.processing_state === 'processed'
          ? 'Event replayed and finished.'
          : `Event replayed. It is now "${r.processing_state}"${r.error ? `: ${r.error}` : '.'}`,
    });
  }

  return (
    <div>
      <PageHeader
        title="Needs attention"
        description="Everything in the online store that a person has to look at, most urgent first."
        actions={
          <Button variant="secondary" disabled={q.isFetching} onClick={() => q.refetch()}>
            <RotateCw className={clsx('h-4 w-4', q.isFetching && 'animate-spin')} strokeWidth={1.5} />
            Refresh
          </Button>
        }
      />

      {q.isLoading ? (
        <Card pad={false}>
          <TableSkeleton rows={5} cols={4} />
        </Card>
      ) : q.isError && !data ? (
        <Card>
          <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        </Card>
      ) : (
        <>
          {q.isError && (
            <Notice tone="danger" className="mb-3">
              The latest refresh failed ({errorMessage(q.error)}). The list below may be out of date.
            </Notice>
          )}

          <div className="mb-3 flex flex-wrap items-center gap-2">
            {SEVERITIES.map((s) => {
              // "All" is the real backlog. A severity count can only be read from the listed items, so it
              // carries a "+" while some items are not listed.
              const n = s.value ? `${sevCounts[s.value] ?? 0}${anyHidden ? '+' : ''}` : backlogText(data?.total ?? all.length);
              return (
                <button
                  key={s.label}
                  onClick={() => setSeverity(s.value)}
                  className={clsx(
                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-pill border px-3 text-xs font-semibold transition-colors',
                    severity === s.value
                      ? 'border-ink bg-ink text-paper'
                      : 'border-line bg-paper text-ink-muted hover:bg-surface',
                  )}
                >
                  {s.label}
                  <span className="tnum opacity-70">{n}</span>
                </button>
              );
            })}
            <select
              className="input ml-auto w-auto max-w-full"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              aria-label="Filter by kind"
            >
              <option value="">All kinds ({backlogText(data?.total ?? all.length)})</option>
              {kinds.map(([k]) => (
                <option key={k} value={k}>
                  {kindLabel(k)} ({kindCountText(k, data?.counts[k] ?? 0, data?.items ?? [])})
                </option>
              ))}
            </select>
          </div>

          {cut.length > 0 && (
            <Notice tone="info" className="mb-3">
              Only the first items of each kind are listed. Still waiting:{' '}
              {cut.map((c) => `${kindLabel(c.kind)} (${c.shown} of ${backlogText(c.total)})`).join(', ')}. Clear the ones
              shown and refresh to see the next ones.
            </Notice>
          )}

          {all.length === 0 ? (
            <Card>
              <EmptyState
                title="Nothing needs attention"
                hint="No failed refunds, stuck payments, waiting returns or unanswered customers right now. This page checks again every minute."
                icon={<CheckCircle2 className="h-5 w-5 text-success" strokeWidth={1.5} />}
              />
            </Card>
          ) : visible.length === 0 ? (
            <Card>
              <EmptyState
                title="Nothing matches these filters"
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSeverity('');
                      setKind('');
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </Card>
          ) : (
            <ul className="space-y-2">
              {visible.map((item) => (
                <AttentionRow
                  key={`${item.kind}:${item.entity_id}`}
                  item={item}
                  canAct={can('store_orders_manage')}
                  onReplay={() => {
                    runner.clearError();
                    setReplaying(item);
                  }}
                />
              ))}
            </ul>
          )}

          <p className="mt-4 text-xs text-ink-faint">
            Payment problems are also on{' '}
            <Link to="/store/reconciliation" className="font-medium text-gold-ink underline">
              Reconciliation
            </Link>
            , and open payment disputes are on{' '}
            <Link to="/store/disputes" className="font-medium text-gold-ink underline">
              Disputes
            </Link>
            .
          </p>
        </>
      )}

      <ConfirmDialog
        open={!!replaying}
        title="Replay this payment event"
        confirmLabel="Replay event"
        onClose={() => setReplaying(null)}
        onConfirm={replay}
        busy={runner.isBusy}
        error={runner.error}
        facts={
          replaying
            ? [
                { label: 'Event', value: replaying.title },
                { label: 'Id', value: <span className="tnum text-xs">{replaying.code ?? replaying.entity_id}</span> },
                { label: 'Tried so far', value: String(replaying.attempts ?? 1) },
              ]
            : []
        }
      >
        <p>
          This runs the Razorpay event through the server again. Every step it takes is built to be repeated
          safely: it cannot pay, ship, refund or credit anything twice.
        </p>
        <p>If it fails again, the order it belongs to is the next place to look.</p>
      </ConfirmDialog>
    </div>
  );
}

function AttentionRow({
  item,
  canAct,
  onReplay,
}: {
  item: AttentionItem;
  canAct: boolean;
  onReplay: () => void;
}) {
  const target = attentionTarget(item);
  return (
    <li
      className={clsx(
        'card flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:gap-4 sm:p-4',
        item.severity === 'high' && 'border-danger/40',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityPill severity={item.severity} />
          <span className="rounded-pill border border-line bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
            {kindLabel(item.kind)}
          </span>
          {item.since && <span className="text-xs text-ink-faint">since {fromNow(item.since)}</span>}
        </div>
        <div className="mt-1.5 break-words font-medium text-ink">{item.title}</div>
        {item.detail && <div className="mt-0.5 line-clamp-3 break-words text-sm text-ink-muted">{item.detail}</div>}
        {item.action && <div className="mt-1 break-words text-xs text-ink-faint">What to do: {item.action}</div>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {item.can_replay && canAct && (
          <Button variant="secondary" onClick={onReplay}>
            Replay
          </Button>
        )}
        {target && (
          <Link to={target.to} className="btn-primary">
            {target.label}
          </Link>
        )}
      </div>
    </li>
  );
}
