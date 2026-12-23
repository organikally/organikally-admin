import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, Skeleton } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, Select } from '@/components/ui/Filters';
import { Pill } from '@/components/ui/StatusPill';
import { dateTime, fromNow } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import type { FeedbackAdmin } from '@/api/types';

const PAGE_SIZE = 20;

export function StoreFeedbackPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'low-open' | 'low' | 'all'>('low-open');
  const [page, setPage] = useState(1);

  const stats = useQuery({ queryKey: ['store', 'feedback', 'stats'], queryFn: storeApi.feedback.stats });
  const list = useQuery({
    queryKey: ['store', 'feedback', 'list', { filter, page }],
    queryFn: () =>
      storeApi.feedback.list({
        max_rating: filter === 'all' ? undefined : 2,
        reviewed: filter === 'low-open' ? false : undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  });
  const runner = useActionRunner(() => void list.refetch());

  function markReviewed(f: FeedbackAdmin) {
    void runner.run('review', () => storeApi.feedback.review(f.id), {
      success: `Marked ${f.order_code} as reviewed.`,
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: ['store', 'feedback'] });
        void qc.invalidateQueries({ queryKey: ['store', 'attention'] });
      },
    });
  }

  const columns: Column<FeedbackAdmin>[] = [
    {
      key: 'rating',
      header: 'Rating',
      render: (f) => (
        <span className={f.rating <= 2 ? 'text-danger' : 'text-yellow-deep'} aria-label={`${f.rating} out of 5`}>
          {'★'.repeat(f.rating)}
          <span className="text-line">{'★'.repeat(5 - f.rating)}</span>
        </span>
      ),
    },
    {
      key: 'order',
      header: 'Order',
      render: (f) => (
        <Link
          className="font-medium text-gold-ink tnum hover:underline"
          to={`/store/orders/${f.order_id}`}
          onClick={(e) => e.stopPropagation()}
        >
          {f.order_code}
        </Link>
      ),
    },
    {
      key: 'comment',
      header: 'Comment',
      className: 'max-w-md',
      render: (f) =>
        f.comment ? (
          <div className="line-clamp-4 whitespace-pre-wrap break-words">{f.comment}</div>
        ) : (
          <span className="text-ink-faint">No comment</span>
        ),
    },
    {
      key: 'when',
      header: 'Rated',
      render: (f) => <span title={dateTime(f.created_at)}>{fromNow(f.created_at)}</span>,
    },
    {
      key: 'reviewed',
      header: 'Reviewed',
      align: 'right',
      render: (f) =>
        f.reviewed_at ? (
          <Pill tone="success">reviewed {fromNow(f.reviewed_at)}</Pill>
        ) : (
          <Button variant="secondary" className="h-8 px-2.5" disabled={runner.isBusy} onClick={() => markReviewed(f)}>
            <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
            Mark reviewed
          </Button>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Delivery feedback"
        description="How customers rated their delivery. A rating of 1 or 2 alerts the team: read it, reach out if needed, then mark it reviewed."
      />

      <Card className="mb-4">
        <CardHeader title="Ratings" subtitle="All time" />
        {stats.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : stats.isError || !stats.data ? (
          <ErrorState message={errorMessage(stats.error)} onRetry={() => stats.refetch()} />
        ) : stats.data.count === 0 ? (
          <p className="text-sm text-ink-faint">No customer has rated a delivery yet.</p>
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="shrink-0">
              <div className="font-display text-3xl tnum">{stats.data.average?.toFixed(2) ?? '—'}</div>
              <div className="text-xs text-ink-faint tnum">average of {stats.data.count} rating{stats.data.count === 1 ? '' : 's'}</div>
            </div>
            <div className="flex-1 space-y-1">
              {(['5', '4', '3', '2', '1'] as const).map((k) => {
                const n = stats.data.distribution[k] ?? 0;
                const pct = stats.data.count ? (n / stats.data.count) * 100 : 0;
                return (
                  <div key={k} className="flex items-center gap-2 text-xs">
                    <span className="w-6 shrink-0 tnum">{k}★</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-pill bg-surface">
                      <div
                        className={Number(k) <= 2 ? 'h-full bg-danger' : 'h-full bg-success'}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-8 shrink-0 text-right tnum text-ink-faint">{n}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <Select
              value={filter}
              onChange={(v) => {
                setFilter(v as typeof filter);
                setPage(1);
              }}
              options={[
                { value: 'low-open', label: 'Low ratings not yet reviewed' },
                { value: 'low', label: 'All low ratings (1 or 2)' },
                { value: 'all', label: 'Every rating' },
              ]}
            />
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          rowKey={(f) => f.id}
          loading={list.isLoading}
          error={list.isError && !list.data ? errorMessage(list.error) : null}
          onRetry={() => list.refetch()}
          emptyTitle={filter === 'low-open' ? 'No low ratings waiting' : 'Nothing here'}
          emptyHint={filter === 'low-open' ? 'Every unhappy delivery has been reviewed.' : undefined}
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.total ?? 0} onPage={setPage} />
        </div>
      </Card>
    </div>
  );
}
