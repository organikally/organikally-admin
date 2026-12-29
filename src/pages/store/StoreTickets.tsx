import { complaintFlag } from '@/lib/parcel';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, SearchInput, Select } from '@/components/ui/Filters';
import { Pill, TicketStatusPill } from '@/components/ui/StatusPill';
import { fromNow } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { EVERY } from '@/lib/live';
import { useDebounced } from '@/lib/useDebounced';
import { CATEGORY_LABEL, TICKET_STATUSES, categoryLabel } from '@/lib/tickets';
import { useAuth } from '@/auth/AuthContext';
import type { TicketAdmin, TicketCategory, TicketStatus } from '@/api/types';

const PAGE_SIZE = 20;

export function StoreTicketsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'open';
  const category = params.get('category') ?? '';
  const mine = params.get('mine') === '1';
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
        if (key === 'status' && !value) next.set('status', 'all');
        return next;
      },
      { replace: true },
    );
  }

  const query = useQuery({
    queryKey: ['store', 'tickets', { status, category, mine, q: debouncedQ, page, me: user?.id }],
    queryFn: () =>
      storeApi.tickets.list({
        status: status && status !== 'all' ? (status as TicketStatus) : undefined,
        category: (category || undefined) as TicketCategory | undefined,
        assigned_to: mine ? user?.id : undefined,
        q: debouncedQ || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
    refetchInterval: EVERY.desk,
  });

  const columns: Column<TicketAdmin>[] = [
    {
      key: 'subject',
      header: 'Ticket',
      className: 'max-w-sm',
      render: (t) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-medium tnum">{t.code}</span>
            {t.assigned_to && user && t.assigned_to === user.id ? (
              <Pill tone="brand">yours</Pill>
            ) : t.assigned_to ? (
              <Pill tone="neutral">{t.assigned_to_name || 'a former colleague'}</Pill>
            ) : null}
          </div>
          <div className="line-clamp-1 break-words">{t.subject}</div>
          {t.last_message && (
            <div className="line-clamp-1 break-words text-xs text-ink-faint">
              {t.last_message.author === 'staff' ? 'You: ' : ''}
              {t.last_message.preview}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (t) => (
        <div className="max-w-[14rem]">
          <div className="truncate">{t.customer_name ?? '—'}</div>
          <div className="truncate text-xs text-ink-faint">{t.customer_email ?? ''}</div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Topic',
      render: (t) => (t.category === 'grievance' ? <Pill tone="danger">Complaint</Pill> : categoryLabel(t.category)),
    },
    { key: 'order', header: 'Order', render: (t) => <span className="tnum">{t.order_code ?? '—'}</span> },
    {
      key: 'status',
      header: 'Status',
      render: (t) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <TicketStatusPill status={t.status} />
          {complaintFlag(t) && <Pill tone="danger">{complaintFlag(t)}</Pill>}
        </span>
      ),
    },
    {
      key: 'updated',
      header: 'Updated',
      render: (t) => <span className="text-ink-muted">{fromNow(t.updated_at)}</span>,
    },
  ];

  return (
    <div>
      <PageHeader title="Support tickets" description="Customers asking for help, and complaints from the website. Replies go to them by email and push; internal notes stay with staff." />
      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <SearchInput
              value={q}
              onChange={(v) => {
                setQ(v);
                setParam('page', '');
              }}
              placeholder="Ticket, subject, email, order…"
            />
            <Select
              value={status === 'all' ? '' : status}
              onChange={(v) => setParam('status', v)}
              options={TICKET_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
              placeholder="All statuses"
            />
            <Select
              value={category}
              onChange={(v) => setParam('category', v)}
              options={Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label }))}
              placeholder="Any topic"
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={mine} onChange={(e) => setParam('mine', e.target.checked ? '1' : '')} />
              Assigned to me
            </label>
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.items ?? []}
          rowKey={(t) => t.id}
          loading={query.isLoading}
          error={query.isError && !query.data ? errorMessage(query.error) : null}
          onRetry={() => query.refetch()}
          onRowClick={(t) => navigate(`/store/support/${t.id}`)}
          emptyTitle={status === 'open' ? 'No open tickets' : 'No tickets match'}
          emptyHint={status === 'open' ? 'Everyone has been answered. Change the status filter to see older tickets.' : 'Adjust the filters above.'}
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data?.total ?? 0} onPage={(p) => setParam('page', String(p))} />
        </div>
      </Card>
    </div>
  );
}
