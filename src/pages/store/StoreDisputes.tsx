import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, Select } from '@/components/ui/Filters';
import { DisputeStatusPill } from '@/components/ui/StatusPill';
import { Notice } from '@/components/store/ConfirmDialog';
import { dateTime, formatPaise, fromNow } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { isOpenDispute, respondByState } from '@/lib/disputes';
import type { DisputeAdmin } from '@/api/types';

const PAGE_SIZE = 20;
const STATUSES = ['open', 'under_review', 'action_required', 'won', 'lost', 'closed'];

export function StoreDisputesPage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['store', 'disputes', { status, page }],
    queryFn: () => storeApi.disputes.list({ status: status || undefined, page, page_size: PAGE_SIZE }),
    placeholderData: (prev) => prev,
  });

  const columns: Column<DisputeAdmin>[] = [
    {
      key: 'id',
      header: 'Dispute',
      render: (d) => (
        <div>
          <div className="break-all font-medium tnum">{d.dispute_id}</div>
          <div className="text-xs text-ink-faint">{dateTime(d.created_at)}</div>
        </div>
      ),
    },
    {
      key: 'target',
      header: 'On',
      render: (d) =>
        d.store_order_id ? (
          <Link className="text-gold-ink hover:underline" to={`/store/orders/${d.store_order_id}`}>
            Open order
          </Link>
        ) : d.membership_id ? (
          <Link className="text-gold-ink hover:underline" to={`/store/members/${d.membership_id}`}>
            Open membership
          </Link>
        ) : (
          <span className="text-ink-faint">Payment matches no order</span>
        ),
    },
    { key: 'amount', header: 'Amount', align: 'right', render: (d) => formatPaise(d.amount_paise) },
    {
      key: 'status',
      header: 'Status',
      render: (d) => (
        <div>
          <DisputeStatusPill status={d.status} />
          {d.phase && <div className="mt-0.5 text-xs capitalize text-ink-faint">{d.phase.replace(/_/g, ' ')}</div>}
        </div>
      ),
    },
    { key: 'reason', header: 'Reason', render: (d) => d.reason_code ?? '—' },
    {
      key: 'respond',
      header: 'Respond by',
      render: (d) => {
        if (!d.respond_by) return <span className="text-ink-faint">—</span>;
        const s = respondByState(d);
        return (
          <div className={s === 'overdue' ? 'text-danger' : s === 'soon' ? 'text-warning' : undefined}>
            <div>{dateTime(d.respond_by)}</div>
            {isOpenDispute(d.status) && (
              <div className="text-xs">{s === 'overdue' ? 'Overdue' : fromNow(d.respond_by)}</div>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Payment disputes"
        description="Chargebacks raised by customers' banks. While one is open, refunds and cancels on that order are blocked."
      />
      <Notice tone="info" className="mb-3">
        Evidence is submitted in the Razorpay dashboard, not here. This page shows where each dispute stands and by
        when you must respond.
      </Notice>
      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <Select
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
              placeholder="All statuses"
            />
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.items ?? []}
          rowKey={(d) => d.id}
          loading={query.isLoading}
          error={query.isError && !query.data ? errorMessage(query.error) : null}
          onRetry={() => query.refetch()}
          emptyTitle="No disputes"
          emptyHint="No customer has disputed a payment. That is the good outcome."
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data?.total ?? 0} onPage={setPage} />
        </div>
      </Card>
    </div>
  );
}
