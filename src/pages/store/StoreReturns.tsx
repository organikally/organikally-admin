import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, SearchInput, Select } from '@/components/ui/Filters';
import { ReturnKindPill, ReturnStatusPill } from '@/components/ui/StatusPill';
import { dateShort, fromNow } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { EVERY } from '@/lib/live';
import { useDebounced } from '@/lib/useDebounced';
import { RETURN_STATUSES, reasonLabel, RETURN_REASON_LABEL } from '@/lib/storeReturns';
import { useState } from 'react';
import type { ReturnKind, ReturnReason, ReturnStatus, StoreReturnAdmin } from '@/api/types';

const PAGE_SIZE = 20;

export function StoreReturnsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // The filters live in the address, so a link from an alert or a refresh keeps them.
  const status = params.get('status') ?? 'requested';
  const kind = params.get('kind') ?? '';
  const reason = params.get('reason') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [q, setQ] = useState(params.get('q') ?? '');
  const debouncedQ = useDebounced(q, 300);

  function setParam(key: string, value: string) {
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== 'page') next.delete('page');
        // "All statuses" must survive a reload, so it is stored as an explicit value.
        if (key === 'status' && !value) next.set('status', 'all');
        return next;
      },
      { replace: true },
    );
  }

  const query = useQuery({
    queryKey: ['store', 'returns', { status, kind, reason, q: debouncedQ, page }],
    queryFn: () =>
      storeApi.returns.list({
        status: status && status !== 'all' ? (status as ReturnStatus) : undefined,
        kind: (kind || undefined) as ReturnKind | undefined,
        reason: (reason || undefined) as ReturnReason | undefined,
        q: debouncedQ || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
    refetchInterval: EVERY.desk,
  });

  const columns: Column<StoreReturnAdmin>[] = [
    {
      key: 'code',
      header: 'Request',
      render: (r) => (
        <div>
          <div className="font-medium tnum">{r.code}</div>
          <div className="text-xs text-ink-faint tnum">Order {r.order_code}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div className="max-w-[14rem]">
          <div className="truncate">{r.customer_name || '—'}</div>
          {r.customer_email && <div className="truncate text-xs text-ink-faint">{r.customer_email}</div>}
        </div>
      ),
    },
    { key: 'kind', header: 'Type', render: (r) => <ReturnKindPill kind={r.kind} /> },
    {
      key: 'reason',
      header: 'Reason',
      render: (r) => (
        <div className="max-w-[16rem]">
          <div>{reasonLabel(r.reason)}</div>
          {r.note && <div className="line-clamp-1 break-words text-xs text-ink-faint">{r.note}</div>}
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      render: (r) => (
        <span className="tnum">
          {r.lines.reduce((n, l) => n + l.qty, 0)} unit{r.lines.reduce((n, l) => n + l.qty, 0) === 1 ? '' : 's'}
        </span>
      ),
    },
    {
      key: 'photos',
      header: 'Photos',
      render: (r) => (
        <span className="inline-flex items-center gap-1 text-ink-muted tnum">
          <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
          {r.photo_count}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <ReturnStatusPill status={r.status} /> },
    {
      key: 'when',
      header: 'Asked',
      render: (r) => (
        <div>
          <div>{dateShort(r.created_at)}</div>
          <div className="text-xs text-ink-faint">{fromNow(r.created_at)}</div>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Returns and replacements"
        description="Customer requests to send goods back or get a replacement. Review the photos, then approve, refund or replace."
      />
      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <SearchInput
              value={q}
              onChange={(v) => {
                setQ(v);
                setParam('page', '');
              }}
              placeholder="Return or order code…"
            />
            <Select
              value={status === 'all' ? '' : status}
              onChange={(v) => setParam('status', v)}
              options={RETURN_STATUSES.map((s) => ({ value: s, label: s }))}
              placeholder="All statuses"
            />
            <Select
              value={kind}
              onChange={(v) => setParam('kind', v)}
              options={[
                { value: 'return', label: 'Return' },
                { value: 'replacement', label: 'Replacement' },
              ]}
              placeholder="Any type"
            />
            <Select
              value={reason}
              onChange={(v) => setParam('reason', v)}
              options={Object.entries(RETURN_REASON_LABEL).map(([value, label]) => ({ value, label }))}
              placeholder="Any reason"
            />
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.items ?? []}
          rowKey={(r) => r.id}
          loading={query.isLoading}
          error={query.isError && !query.data ? errorMessage(query.error) : null}
          onRetry={() => query.refetch()}
          onRowClick={(r) => navigate(`/store/returns/${r.id}`)}
          emptyTitle={status === 'requested' ? 'No requests waiting' : 'No requests match'}
          emptyHint={
            status === 'requested'
              ? 'New return requests appear here. Change the status filter to see older ones.'
              : 'Adjust the filters above.'
          }
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data?.total ?? 0} onPage={(p) => setParam('page', String(p))} />
        </div>
      </Card>
    </div>
  );
}
