import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileText } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, ErrorState, Field, Skeleton } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, SearchInput, Select } from '@/components/ui/Filters';
import { Pill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { DocumentButton } from '@/components/store/DocumentButton';
import { dateShort, formatPaise } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import { useDebounced } from '@/lib/useDebounced';
import { normaliseFy, summariseIssuePending } from '@/lib/invoices';
import { useAuth } from '@/auth/AuthContext';
import { GstRegister } from '@/components/store/GstRegister';
import type { DocumentKind, IssuePendingResult, StoreDocument } from '@/api/types';

const PAGE_SIZE = 25;
const LIMITS = [25, 100, 250, 500];

export function StoreInvoicesPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const [kind, setKind] = useState('');
  const [fy, setFy] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const debouncedQ = useDebounced(q, 300);
  const debouncedFy = useDebounced(fy, 400);

  const readiness = useQuery({
    queryKey: ['store', 'invoices', 'readiness'],
    queryFn: storeApi.invoices.readiness,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const list = useQuery({
    queryKey: ['store', 'invoices', 'list', { kind, fy: debouncedFy, q: debouncedQ, page }],
    queryFn: () =>
      storeApi.invoices.list({
        kind: (kind || undefined) as DocumentKind | undefined,
        fy: normaliseFy(debouncedFy) || undefined,
        q: debouncedQ.trim() || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  });

  const runner = useActionRunner(() => {
    void readiness.refetch();
    void list.refetch();
  });
  const [issuing, setIssuing] = useState(false);
  const [limit, setLimit] = useState(100);
  const [result, setResult] = useState<IssuePendingResult | null>(null);

  const r = readiness.data;
  const waiting = r?.orders_waiting_for_invoice ?? 0;

  function issue() {
    void runner.run('issue', () => storeApi.invoices.issuePending(limit), {
      inline: true,
      checkFirst: true,
      onSuccess: (res) => {
        setResult(res);
        setIssuing(false);
        void qc.invalidateQueries({ queryKey: ['store', 'invoices'] });
        void qc.invalidateQueries({ queryKey: ['store', 'order'] });
        void qc.invalidateQueries({ queryKey: ['store', 'attention'] });
      },
    });
  }

  const columns: Column<StoreDocument>[] = [
    {
      key: 'number',
      header: 'Number',
      render: (d) => (
        <div>
          <div className="whitespace-nowrap font-medium tnum">{d.number}</div>
          {d.ref_invoice_number && <div className="text-xs text-ink-faint tnum">for {d.ref_invoice_number}</div>}
        </div>
      ),
    },
    {
      key: 'kind',
      header: 'Type',
      render: (d) => <Pill tone={d.kind === 'credit_note' ? 'warning' : 'info'}>{d.kind === 'credit_note' ? 'credit note' : 'invoice'}</Pill>,
    },
    {
      key: 'order',
      header: 'Order',
      render: (d) => (
        <Link className="text-gold-ink tnum hover:underline" to={`/store/orders/${d.order_id}`}>
          {d.order_code}
        </Link>
      ),
    },
    { key: 'date', header: 'Issued', render: (d) => dateShort(d.issued_at) },
    { key: 'taxable', header: 'Taxable', align: 'right', render: (d) => formatPaise(d.taxable_paise) },
    { key: 'tax', header: 'GST', align: 'right', render: (d) => formatPaise(d.tax_paise) },
    { key: 'total', header: 'Total', align: 'right', render: (d) => formatPaise(d.total_paise) },
    { key: 'open', header: '', align: 'right', render: (d) => <DocumentButton docId={d.id} /> },
  ];

  return (
    <div>
      <PageHeader
        title="GST invoices"
        description="Tax invoices and credit notes for store orders. An invoice is issued automatically when an order is packed, once the seller details and each product's HSN code and GST rate are filled in."
        actions={
          <Button
            disabled={!r || !r.ready || waiting === 0 || runner.isBusy}
            onClick={() => {
              runner.clearError();
              setIssuing(true);
            }}
          >
            <FileText className="h-4 w-4" strokeWidth={1.5} />
            Issue pending invoices{waiting > 0 ? ` (${waiting})` : ''}
          </Button>
        }
      />

      <Card className="mb-4">
        {readiness.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : readiness.isError && !r ? (
          <ErrorState message={errorMessage(readiness.error)} onRetry={() => readiness.refetch()} />
        ) : r ? (
          r.ready ? (
            <div className="flex items-start gap-3 text-sm">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" strokeWidth={1.5} />
              <div>
                <div className="font-medium text-ink">Invoices can be issued.</div>
                <div className="text-ink-faint">
                  {waiting > 0
                    ? `${waiting} packed, shipped or delivered order${waiting === 1 ? ' has' : 's have'} no invoice yet.`
                    : 'Every order that needs an invoice has one.'}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <Notice tone="danger">
                <span className="font-semibold">No invoice can be issued yet.</span> Fill in what is missing below.
                {waiting > 0 && ` ${waiting} order${waiting === 1 ? ' is' : 's are'} waiting.`}
              </Notice>
              {r.settings_missing.length > 0 && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-ink">Seller details missing</h4>
                    {can('store_settings_manage') ? (
                      <Link className="text-xs font-medium text-gold-ink underline" to="/store/business">
                        Open business details
                      </Link>
                    ) : (
                      <span className="text-xs text-ink-faint">Ask an admin to fill these in</span>
                    )}
                  </div>
                  <ul className="space-y-1 text-sm">
                    {r.settings_missing.map((m) => (
                      <li key={m.field} className="break-words">
                        <span className="font-medium">{m.label}</span>
                        {m.problem && <span className="text-ink-faint"> · {m.problem}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {r.products_missing.length > 0 && (
                <div>
                  <h4 className="mb-1 text-sm font-semibold text-ink">
                    Products missing tax details ({r.products_missing.length})
                  </h4>
                  <ul className="space-y-1 text-sm">
                    {r.products_missing.map((p) => (
                      <li key={p.product_id} className="flex flex-wrap items-center gap-x-2 break-words">
                        {can('store_products_manage') ? (
                          <Link className="font-medium text-gold-ink hover:underline" to={`/store/products/${p.product_id}`}>
                            {p.name}
                          </Link>
                        ) : (
                          <span className="font-medium">{p.name}</span>
                        )}
                        <span className="text-ink-faint">
                          needs {p.missing.map((m) => (m === 'hsn' ? 'HSN code' : m === 'gst_rate' ? 'GST rate' : m)).join(' and ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )
        ) : null}
      </Card>

      <GstRegister />

      {result && (
        <Notice tone={result.errors > 0 || result.blocked > 0 ? 'warning' : 'info'} className="mb-4">
          {summariseIssuePending(result)}
        </Notice>
      )}

      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <SearchInput
              value={q}
              onChange={(v) => {
                setQ(v);
                setPage(1);
              }}
              placeholder="Invoice or order number…"
            />
            <Select
              value={kind}
              onChange={(v) => {
                setKind(v);
                setPage(1);
              }}
              options={[
                { value: 'invoice', label: 'Invoices' },
                { value: 'credit_note', label: 'Credit notes' },
              ]}
              placeholder="Invoices and credit notes"
            />
            <input
              className="input w-40"
              value={fy}
              inputMode="numeric"
              maxLength={9}
              placeholder="Year, e.g. 2627"
              aria-label="Financial year code"
              onChange={(e) => {
                setFy(e.target.value);
                setPage(1);
              }}
            />
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          rowKey={(d) => d.id}
          loading={list.isLoading}
          error={list.isError && !list.data ? errorMessage(list.error) : null}
          onRetry={() => list.refetch()}
          emptyTitle="No documents yet"
          emptyHint="Invoices appear here once orders are packed and the seller and product details are complete."
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.total ?? 0} onPage={setPage} />
        </div>
      </Card>

      <ConfirmDialog
        open={issuing}
        title="Issue pending invoices"
        confirmLabel={`Issue up to ${limit} invoice${limit === 1 ? '' : 's'}`}
        onClose={() => setIssuing(false)}
        onConfirm={issue}
        busy={runner.isBusy}
        error={runner.error}
        acknowledge="I understand these invoices carry today's date, and I have decided to issue them now."
        facts={[
          { label: 'Orders waiting', value: String(waiting) },
          { label: 'Will be issued now', value: `at most ${Math.min(limit, waiting || limit)}` },
        ]}
      >
        <Notice tone="warning">
          <span className="font-semibold">This is a tax decision, not just a button.</span> Each invoice takes
          today's date and the next number in the series. For goods that already left the warehouse that is a late
          invoice. Whether to issue late is for whoever files your GST returns to decide. An invoice cannot be
          deleted once issued.
        </Notice>
        <Field label="How many to issue in this run">
          <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {LIMITS.map((n) => (
              <option key={n} value={n}>
                Up to {n}
              </option>
            ))}
          </select>
        </Field>
        {waiting > limit && (
          <p className="text-xs text-ink-faint">There are more waiting than this run covers. Run it again for the rest.</p>
        )}
      </ConfirmDialog>
    </div>
  );
}

