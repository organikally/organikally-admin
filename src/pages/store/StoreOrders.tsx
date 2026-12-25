import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, ListChecks } from 'lucide-react';
import { AWAITING_PAYMENT, storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card } from '@/components/ui/primitives';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { useDownload } from '@/lib/useDownload';
import { hasFailedRefund, unconfirmedRefund } from '@/lib/storeOrderLifecycle';
import { dateRangeError } from '@/lib/dates';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, SearchInput, Select } from '@/components/ui/Filters';
import { Pill, PaymentStatusPill, StoreOrderStatusPill } from '@/components/ui/StatusPill';
import { dateShort, formatPaise } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useDebounced } from '@/lib/useDebounced';
import type { PaymentStatus, StoreOrderAdmin, StoreOrderStatus } from '@/api/types';

const PAGE_SIZE = 20;
const PICK_LIMIT = 200;

const ORDER_STATUSES: StoreOrderStatus[] = [
  'created',
  'pending_payment',
  'paid',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
  'payment_failed',
  'cancelled',
  'refunded',
];
const PAYMENT_STATUSES: PaymentStatus[] = [
  'created',
  'authorized',
  'captured',
  'failed',
  'refunded',
  'partially_refunded',
];

export function StoreOrdersPage() {
  const navigate = useNavigate();
  // Filters can be set from the address (a link from reconciliation or an alert).
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [paymentStatus, setPaymentStatus] = useState(params.get('payment_status') ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reconOnly, setReconOnly] = useState(params.get('needs_reconciliation') === '1');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const dl = useDownload();
  const debouncedQ = useDebounced(q, 300);
  const rangeError = dateRangeError(from, to);

  const query = useQuery({
    queryKey: ['store', 'orders', { q: debouncedQ, status, paymentStatus, from, to, reconOnly, page }],
    queryFn: () =>
      storeApi.orders.list({
        q: debouncedQ || undefined,
        status: (status || undefined) as StoreOrderStatus | typeof AWAITING_PAYMENT | undefined,
        payment_status: (paymentStatus || undefined) as PaymentStatus | undefined,
        from: from || undefined,
        to: to || undefined,
        needs_reconciliation: reconOnly || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    // An inverted range is a typing slip: do not ask the server for it.
    enabled: !rangeError,
    placeholderData: (prev) => prev,
  });

  const rows = query.data?.items ?? [];
  const pageAllSelected = rows.length > 0 && rows.every((o) => selected.has(o.id));
  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function togglePage() {
    setSelected((s) => {
      const n = new Set(s);
      if (pageAllSelected) rows.forEach((o) => n.delete(o.id));
      else rows.forEach((o) => n.add(o.id));
      return n;
    });
  }

  const columns: Column<StoreOrderAdmin>[] = [
    {
      key: 'pick',
      label: 'Select',
      header: (
        <input type="checkbox" aria-label="Select every order on this page" checked={pageAllSelected} onChange={togglePage} onClick={(e) => e.stopPropagation()} />
      ),
      render: (o) => (
        <input
          type="checkbox"
          aria-label={`Select order ${o.code}`}
          checked={selected.has(o.id)}
          onChange={() => toggle(o.id)}
          onClick={(e) => e.stopPropagation()}
        />
      ),
    },
    {
      key: 'code',
      header: 'Order',
      render: (o) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5 font-medium tnum">
            {o.code}
            {o.needs_reconciliation && (
              <span title="Needs review" className="text-danger">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
            )}
            {o.dispute_open && <Pill tone="danger">dispute</Pill>}
            {o.cancel_requested && <Pill tone="warning">cancelling</Pill>}
            {hasFailedRefund(o.refund_events) && <Pill tone="danger">refund failed</Pill>}
            {unconfirmedRefund(o.refund_events) ? (
              <Pill tone="warning">refund unconfirmed</Pill>
            ) : (o.refund_pending_paise ?? 0) > 0 ? (
              <Pill tone="warning">refund pending</Pill>
            ) : null}
            {o.is_replacement && <Pill tone="info">replacement</Pill>}
          </div>
          <div className="text-xs text-ink-faint">{dateShort(o.created_at)}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (o) => (
        <div>
          <div>{o.customer_name ?? '—'}</div>
          <div className="text-xs text-ink-faint">{o.customer_email ?? ''}</div>
        </div>
      ),
    },
    { key: 'items', header: 'Items', align: 'right', render: (o) => o.items?.length ?? 0 },
    { key: 'total', header: 'Total', align: 'right', render: (o) => formatPaise(o.total_paise) },
    {
      key: 'invoice',
      header: 'Invoice',
      render: (o) =>
        o.invoice_number ? (
          <span className="break-all text-xs tnum">{o.invoice_number}</span>
        ) : (
          <span className="text-ink-faint">—</span>
        ),
    },
    { key: 'payment', header: 'Payment', render: (o) => <PaymentStatusPill status={o.payment_status} /> },
    { key: 'status', header: 'Status', render: (o) => <StoreOrderStatusPill status={o.status} /> },
    {
      key: 'coupon',
      header: 'Coupon',
      render: (o) => (o.coupon_code ? <Pill tone="neutral">{o.coupon_code}</Pill> : <span className="text-ink-faint">—</span>),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Store Orders"
        description="D2C orders through the payment + fulfillment lifecycle. Razorpay webhooks are the source of truth for paid/refunded."
        actions={
          <>
            <Button variant="ghost" onClick={() => setExporting(true)}>
              <Download className="h-4 w-4" strokeWidth={1.5} />
              Export orders
            </Button>
            <Button variant="secondary" onClick={() => navigate('/store/orders/pick-list?status=to_pack')}>
              <ListChecks className="h-4 w-4" strokeWidth={1.5} />
              Pick list: all paid
            </Button>
            <Button
              disabled={selected.size === 0 || selected.size > PICK_LIMIT}
              onClick={() => navigate(`/store/orders/pick-list?ids=${[...selected].join(',')}`)}
            >
              <ListChecks className="h-4 w-4" strokeWidth={1.5} />
              Print pick list{selected.size > 0 ? ` (${selected.size})` : ''}
            </Button>
          </>
        }
      />
      {selected.size > PICK_LIMIT && (
        <Notice tone="warning" className="mb-3">A pick list covers at most {PICK_LIMIT} orders. Untick some.</Notice>
      )}
      {selected.size > 0 && (
        <p className="mb-2 text-xs text-ink-muted">
          {selected.size} order{selected.size === 1 ? '' : 's'} chosen.{' '}
          <button className="underline" onClick={() => setSelected(new Set())}>Clear</button>
        </p>
      )}

      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search code / customer…" />
            <Select
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={[
                // One group for every order still waiting for the customer's money.
                { value: AWAITING_PAYMENT, label: 'waiting for payment (all)' },
                ...ORDER_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') })),
              ]}
              placeholder="All statuses"
            />
            <Select
              value={paymentStatus}
              onChange={(v) => { setPaymentStatus(v); setPage(1); }}
              options={PAYMENT_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
              placeholder="Any payment"
            />
            <div className="flex items-center gap-1 text-xs text-ink-faint">
              <input type="date" className="input w-auto" aria-label="From date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
              <span>to</span>
              <input type="date" className="input w-auto" aria-label="To date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={reconOnly} onChange={(e) => { setReconOnly(e.target.checked); setPage(1); }} />
              Needs review
            </label>
          </FilterBar>
          {rangeError && <Notice tone="danger">{rangeError}</Notice>}
        </div>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(o) => o.id}
          loading={query.isLoading}
          error={query.isError && !query.data ? errorMessage(query.error) : null}
          onRetry={() => query.refetch()}
          onRowClick={(o) => navigate(`/store/orders/${o.id}`)}
          emptyTitle="No orders match"
          emptyHint="Adjust the filters above."
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data?.total ?? 0} onPage={setPage} />
        </div>
      </Card>

      <ConfirmDialog
        open={exporting}
        title="Export orders as a spreadsheet file"
        confirmLabel="Download file"
        onClose={() => setExporting(false)}
        onConfirm={() =>
          void dl
            .run(
              'orders',
              () =>
                storeApi.orders.exportCsv({
                  from: from || undefined,
                  to: to || undefined,
                  status: status || undefined,
                  payment_status: paymentStatus || undefined,
                }),
              `orders-${from || 'all'}_${to || 'now'}.csv`,
              'Downloaded. The download is recorded in the audit log.',
            )
            .then(() => setExporting(false))
        }
        busy={dl.isBusy}
        disabled={!!rangeError}
        facts={[
          { label: 'From', value: from || 'the first order' },
          { label: 'To', value: to || 'today' },
          { label: 'Status', value: status ? status.replace(/_/g, ' ') : 'every status' },
          { label: 'Payment', value: paymentStatus ? paymentStatus.replace(/_/g, ' ') : 'any' },
        ]}
      >
        <p>
          The file has one row per order, with the customer's name, city, state and pincode, the items, money in rupees, the
          Razorpay payment id, the courier and the AWB. It follows the dates and filters chosen on this page (the search box and
          the needs-review tick are not used).
        </p>
        <p>The download is recorded in the audit log. Up to 50,000 orders: narrow the dates if the server says there are too many.</p>
      </ConfirmDialog>
    </div>
  );
}
