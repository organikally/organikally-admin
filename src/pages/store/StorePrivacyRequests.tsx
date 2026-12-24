import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, Select } from '@/components/ui/Filters';
import { Pill } from '@/components/ui/StatusPill';
import { Notice } from '@/components/store/ConfirmDialog';
import { storeApi } from '@/api/storeClient';
import { errorMessage } from '@/lib/errors';
import { privacyStatusTone } from '@/lib/commerce';
import { dateShort } from '@/lib/format';
import type { PrivacyRequestRow } from '@/api/commerceTypes';

const PAGE_SIZE = 20;

export function StorePrivacyRequestsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('pending');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ['store', 'privacy', 'list', { status, kind, page }],
    queryFn: () => storeApi.privacy.list({ status: status || undefined, kind: kind || undefined, page, page_size: PAGE_SIZE }),
    placeholderData: (prev) => prev,
  });

  const columns: Column<PrivacyRequestRow>[] = [
    {
      key: 'when',
      header: 'Received',
      render: (r) => <span className="whitespace-nowrap">{dateShort(r.created_at)}</span>,
    },
    {
      key: 'kind',
      header: 'Asks for',
      render: (r) => <Pill tone={r.kind === 'delete' ? 'danger' : 'info'} className="normal-case">{r.kind === 'delete' ? 'delete account' : 'copy of data'}</Pill>,
    },
    { key: 'email', header: 'Email', render: (r) => <span className="break-all">{r.email}</span> },
    {
      key: 'source',
      header: 'How',
      render: (r) =>
        r.source === 'account' ? (
          <span className="text-xs text-ink-muted">Signed in, password checked</span>
        ) : (
          <span className="text-xs text-warning">Public form: check who is asking</span>
        ),
    },
    {
      key: 'due',
      header: 'Answer due',
      render: (r) =>
        r.status !== 'pending' ? (
          <span className="text-ink-faint">—</span>
        ) : (
          <span className={r.overdue ? 'font-semibold text-danger' : ''}>
            {dateShort(r.due_at)}
            {r.overdue ? ' (overdue)' : ''}
          </span>
        ),
    },
    { key: 'status', header: 'Status', render: (r) => <Pill tone={privacyStatusTone(r.status)} className="normal-case">{r.status}</Pill> },
  ];

  const pending = q.data?.pending_count ?? 0;

  return (
    <div>
      <PageHeader
        title="Privacy requests"
        description="Customers asking to close their account or to get a copy of their data. A deletion request has already switched their sign-in off. Nothing is erased until you confirm it here."
      />
      {pending > 0 && status !== 'pending' && (
        <Notice tone="warning" className="mb-3">
          {pending} request{pending === 1 ? ' is' : 's are'} waiting for an answer.
        </Notice>
      )}
      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <Select
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={[
                { value: 'pending', label: `Waiting${pending ? ` (${pending})` : ''}` },
                { value: 'done', label: 'Done' },
                { value: 'rejected', label: 'Turned down' },
              ]}
              placeholder="Every status"
            />
            <Select
              value={kind}
              onChange={(v) => {
                setKind(v);
                setPage(1);
              }}
              options={[
                { value: 'delete', label: 'Delete account' },
                { value: 'export', label: 'Copy of data' },
              ]}
              placeholder="Every kind"
            />
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={q.data?.items ?? []}
          rowKey={(r) => r.id}
          loading={q.isLoading}
          error={q.isError && !q.data ? errorMessage(q.error) : null}
          onRetry={() => q.refetch()}
          onRowClick={(r) => navigate(`/store/privacy-requests/${r.id}`)}
          emptyTitle={status === 'pending' ? 'No requests waiting' : 'No requests here'}
          emptyHint="Requests appear when a customer uses their account page or the public privacy form."
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={q.data?.total ?? 0} onPage={setPage} />
        </div>
      </Card>
    </div>
  );
}
