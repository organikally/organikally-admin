import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, Skeleton } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, SearchInput, Select } from '@/components/ui/Filters';
import { MessageStatusPill } from '@/components/ui/StatusPill';
import { Notice } from '@/components/store/ConfirmDialog';
import { MessageDetailModal } from '@/components/store/MessageDetailModal';
import { dateTime, fromNow } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useDebounced } from '@/lib/useDebounced';
import { CHANNEL_LABEL, channelLabel, deliveryWarnings, statusCount } from '@/lib/messages';
import { useAuth } from '@/auth/AuthContext';
import type { MessageChannel, MessageStatus, StoreMessageRow } from '@/api/types';

const PAGE_SIZE = 20;
const STATUS_CHIPS: MessageStatus[] = ['failed', 'pending', 'sent', 'skipped'];
const ALL_STATUSES: MessageStatus[] = ['pending', 'sending', 'sent', 'failed', 'skipped'];

export function StoreMessagesPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const channel = params.get('channel') ?? '';
  const orderCode = params.get('order') ?? '';
  const openId = params.get('message');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [q, setQ] = useState(params.get('q') ?? '');
  const debouncedQ = useDebounced(q, 300);

  function setParam(key: string, value: string) {
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== 'page' && key !== 'message') next.delete('page');
        return next;
      },
      { replace: true },
    );
  }

  const stats = useQuery({
    queryKey: ['store', 'messages', 'stats'],
    queryFn: storeApi.messages.stats,
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
  const list = useQuery({
    queryKey: ['store', 'messages', 'list', { status, channel, orderCode, q: debouncedQ, page }],
    queryFn: () =>
      storeApi.messages.list({
        status: (status || undefined) as MessageStatus | undefined,
        channel: (channel || undefined) as MessageChannel | undefined,
        order_code: orderCode || undefined,
        q: debouncedQ.trim() || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
    // Pending messages move on their own.
    refetchInterval: 30_000,
  });

  const warnings = deliveryWarnings(stats.data);
  const oldestMs = stats.data?.oldest_pending_at ? Date.now() - Date.parse(stats.data.oldest_pending_at) : 0;

  const columns: Column<StoreMessageRow>[] = [
    { key: 'status', header: 'Status', render: (m) => <MessageStatusPill status={m.status} /> },
    {
      key: 'what',
      header: 'Message',
      className: 'max-w-sm',
      render: (m) => (
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
            {channelLabel(m.channel)} · {m.event}
          </div>
          <div className="line-clamp-1 break-words">{m.subject || '—'}</div>
          {m.status === 'failed' && m.last_error && (
            <div className="line-clamp-2 break-words text-xs text-danger">{m.last_error}</div>
          )}
        </div>
      ),
    },
    {
      key: 'to',
      header: 'To',
      render: (m) => (
        <div className="max-w-[14rem]">
          <div className="truncate">{m.recipient || '—'}</div>
          <div className="text-xs text-ink-faint tnum">{m.order_code ?? ''}</div>
        </div>
      ),
    },
    { key: 'attempts', header: 'Tries', align: 'right', render: (m) => m.attempts },
    {
      key: 'when',
      header: 'When',
      render: (m) => (
        <span title={dateTime(m.created_at)} className="text-ink-muted">
          {fromNow(m.sent_at ?? m.created_at)}
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Customer message log"
        description="Every email, push, SMS and WhatsApp message to a customer is saved here before it is sent, with what it said and whether it arrived."
      />

      {warnings.map((w, i) => (
        <Notice key={`${w.channel}:${i}`} tone="danger" className="mb-3">
          {w.text}
        </Notice>
      ))}
      {oldestMs > 2 * 3600 * 1000 && (
        <Notice className="mb-3">
          The oldest waiting message was created {fromNow(stats.data?.oldest_pending_at)}. The provider may be
          down; messages keep retrying by themselves.
        </Notice>
      )}

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.isLoading
          ? STATUS_CHIPS.map((s) => <Skeleton key={s} className="h-16" />)
          : STATUS_CHIPS.map((s) => (
              <button
                key={s}
                onClick={() => setParam('status', status === s ? '' : s)}
                className={clsx(
                  'cursor-pointer rounded-card border p-3 text-left transition-colors',
                  status === s ? 'border-ink bg-surface' : 'border-line bg-paper hover:bg-surface',
                )}
              >
                <div className="text-xs capitalize text-ink-faint">{s} · last 7 days</div>
                <div className={clsx('font-display text-2xl tnum', s === 'failed' && statusCount(stats.data, s) > 0 && 'text-danger')}>
                  {stats.isError ? '—' : statusCount(stats.data, s)}
                </div>
              </button>
            ))}
      </div>
      {stats.isError && (
        <p className="mb-3 text-xs text-danger">
          Could not load the counts ({errorMessage(stats.error)}).{' '}
          <button className="underline" onClick={() => stats.refetch()}>
            Retry
          </button>
        </p>
      )}
      {stats.data && (
        <p className="mb-3 text-xs text-ink-faint">
          SMS is {stats.data.channels_enabled.sms ? 'on' : 'off'} and WhatsApp is{' '}
          {stats.data.channels_enabled.whatsapp ? 'on' : 'off'} (they switch on once their keys and templates are set).
        </p>
      )}

      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <SearchInput
              value={q}
              onChange={(v) => {
                setQ(v);
                setParam('page', '');
              }}
              placeholder="Recipient, order, subject, event…"
            />
            <Select
              value={status}
              onChange={(v) => setParam('status', v)}
              options={ALL_STATUSES.map((s) => ({ value: s, label: s }))}
              placeholder="Any status"
            />
            <Select
              value={channel}
              onChange={(v) => setParam('channel', v)}
              options={Object.entries(CHANNEL_LABEL).map(([value, label]) => ({ value, label }))}
              placeholder="Any channel"
            />
            {orderCode && (
              <Button variant="secondary" className="h-9" onClick={() => setParam('order', '')}>
                Order {orderCode} ×
              </Button>
            )}
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          rowKey={(m) => m.id}
          loading={list.isLoading}
          error={list.isError && !list.data ? errorMessage(list.error) : null}
          onRetry={() => list.refetch()}
          onRowClick={(m) => setParam('message', m.id)}
          emptyTitle="No messages match"
          emptyHint="Adjust the filters above."
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.total ?? 0} onPage={(p) => setParam('page', String(p))} />
        </div>
      </Card>

      <MessageDetailModal
        messageId={openId}
        canResend={can('store_orders_manage')}
        onClose={() => setParam('message', '')}
      />
    </div>
  );
}
