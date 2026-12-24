import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { Download, RotateCw, Upload } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, Field, Skeleton, Spinner } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { Pill } from '@/components/ui/StatusPill';
import { Notice } from '@/components/store/ConfirmDialog';
import { fileProblem, settlementLabel, settlementTone } from '@/lib/commerce';
import { errorMessage } from '@/lib/errors';
import { dateShort, formatPaise, num } from '@/lib/format';
import { useActionRunner } from '@/lib/useActionRunner';
import { useDownload } from '@/lib/useDownload';
import type { SettlementImportResult, SettlementLine, SettlementPayments, SettlementRow } from '@/api/commerceTypes';

type CapturedRow = SettlementPayments['captured_not_in_any_settlement'][number];

const PAGE_SIZE = 25;
type Unit = 'auto' | 'rupees' | 'paise';

export function StoreSettlementsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<'settlements' | 'payments'>('settlements');

  const list = useQuery({
    queryKey: ['store', 'settlements', 'list', page],
    queryFn: () => storeApi.settlements.list({ page, page_size: PAGE_SIZE }),
    placeholderData: (prev) => prev,
  });
  const payments = useQuery({
    queryKey: ['store', 'settlements', 'payments'],
    queryFn: () => storeApi.settlements.payments(),
    enabled: tab === 'payments',
  });

  function refresh() {
    void qc.invalidateQueries({ queryKey: ['store', 'settlements'] });
    void qc.invalidateQueries({ queryKey: ['store', 'order'] });
  }

  const columns: Column<SettlementRow>[] = [
    {
      key: 'id',
      header: 'Settlement',
      render: (s) => (
        <div>
          <div className="break-all font-medium tnum">{s.settlement_id}</div>
          <div className="text-xs text-ink-faint">UTR {s.utr ?? '—'}</div>
        </div>
      ),
    },
    { key: 'date', header: 'Settled', render: (s) => (s.settled_at ? dateShort(s.settled_at) : '—') },
    { key: 'pay', header: 'Payments', align: 'right', render: (s) => <span className="tnum">{formatPaise(s.payments_paise)}</span> },
    { key: 'ref', header: 'Refunds', align: 'right', render: (s) => <span className="tnum">{formatPaise(s.refunds_paise)}</span> },
    { key: 'fee', header: 'Fee + tax', align: 'right', render: (s) => <span className="tnum">{formatPaise(s.fee_paise + s.tax_paise)}</span> },
    { key: 'net', header: 'Paid to bank', align: 'right', render: (s) => <span className="tnum font-medium">{formatPaise(s.net_paise)}</span> },
    {
      key: 'flags',
      header: 'Check',
      render: (s) =>
        s.mismatch_rows > 0 || s.unmatched_rows > 0 ? (
          <div className="flex flex-wrap gap-1">
            {s.mismatch_rows > 0 && <Pill tone="danger" className="normal-case">{s.mismatch_rows} amount differs</Pill>}
            {s.unmatched_rows > 0 && <Pill tone="warning" className="normal-case">{s.unmatched_rows} not matched</Pill>}
          </div>
        ) : (
          <Pill tone="success" className="normal-case">all matched</Pill>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Razorpay settlements"
        description="Upload the settlement report from the Razorpay dashboard to match every payment and refund to an order and see the fees. Nothing is fetched from Razorpay."
        actions={
          <Link to="/store/reconciliation" className="btn-secondary">
            Payment reconciliation
          </Link>
        }
      />

      <UploadCard onDone={refresh} />

      <div className="mb-3 flex gap-1 border-b border-line">
        <TabButton active={tab === 'settlements'} onClick={() => setTab('settlements')}>
          Settlements
        </TabButton>
        <TabButton active={tab === 'payments'} onClick={() => setTab('payments')}>
          Payments by status
        </TabButton>
      </div>

      {tab === 'settlements' ? (
        <>
          <Card pad={false}>
            <DataTable
              columns={columns}
              rows={list.data?.items ?? []}
              rowKey={(s) => s.settlement_id}
              loading={list.isLoading}
              error={list.isError && !list.data ? errorMessage(list.error) : null}
              onRetry={() => list.refetch()}
              onRowClick={(s) => setOpen(s.settlement_id)}
              emptyTitle="No settlement report uploaded yet"
              emptyHint="Download Settlements or Payments from the Razorpay dashboard (Reports), then upload the CSV above."
            />
            <div className="border-t border-line px-2">
              <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.total ?? 0} onPage={setPage} />
            </div>
          </Card>
          <DailyDownload />
        </>
      ) : (
        <PaymentsByStatus q={payments} />
      )}

      {open && <SettlementModal id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm font-medium ${active ? 'border-gold-ink text-ink' : 'border-transparent text-ink-faint hover:text-ink-muted'}`}
    >
      {children}
    </button>
  );
}

// ---------- Upload ----------
function UploadCard({ onDone }: { onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [unit, setUnit] = useState<Unit>('auto');
  const [result, setResult] = useState<SettlementImportResult | null>(null);
  const runner = useActionRunner();
  const problem = file ? fileProblem(file) : null;
  // The server refuses to guess between rupees and paise; say so next to the choice.
  const unitNeeded = !!runner.error && /rupees or paise|amount_unit/i.test(runner.error);

  function upload() {
    if (!file || problem) return;
    setResult(null);
    void runner.run('import', () => storeApi.settlements.import(file, unit), {
      inline: true,
      checkFirst: true,
      success: 'Report read and matched.',
      onSuccess: (r) => {
        setResult(r);
        onDone();
      },
    });
  }

  return (
    <Card className="mb-4">
      <CardHeader
        title="Upload a settlement report"
        subtitle="A CSV from Razorpay (Reports, Settlements or Payments). Uploading the same file twice changes nothing."
      />
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <span className="label">Report file (CSV, up to 5 MB)</span>
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            className="input"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setResult(null);
              runner.clearError();
            }}
          />
        </div>
        <Field label="Amounts in the file are in" hint={unitNeeded ? 'The server could not tell. Choose one.' : 'Leave on automatic unless the server asks.'}>
          <select className={`input w-auto ${unitNeeded ? 'border-danger' : ''}`} value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
            <option value="auto">Work it out</option>
            <option value="rupees">Rupees</option>
            <option value="paise">Paise</option>
          </select>
        </Field>
        <Button disabled={!file || !!problem || runner.isBusy} onClick={upload}>
          {runner.isBusy ? <Spinner className="text-ink" /> : <Upload className="h-4 w-4" strokeWidth={1.5} />}
          Upload and match
        </Button>
      </div>
      {problem && <p className="mt-2 text-xs text-danger">{problem}</p>}
      {runner.error && <Notice tone="danger" className="mt-3">{runner.error}</Notice>}

      {result && (
        <div className="mt-4 space-y-2 text-sm">
          <div className="flex flex-wrap gap-2">
            <Pill tone="success" className="normal-case">{num(result.matched)} matched</Pill>
            {result.amount_mismatch > 0 && <Pill tone="danger" className="normal-case">{num(result.amount_mismatch)} amount differs</Pill>}
            {result.unmatched > 0 && <Pill tone="warning" className="normal-case">{num(result.unmatched)} not matched</Pill>}
            <Pill tone="neutral" className="normal-case">{num(result.inserted)} new</Pill>
            <Pill tone="neutral" className="normal-case">{num(result.updated)} changed</Pill>
            <Pill tone="neutral" className="normal-case">{num(result.unchanged)} already known</Pill>
          </div>
          <p className="text-ink-muted">
            {num(result.lines_in_file)} lines in the file, read as {result.amount_unit}. {result.settlements.length} settlement
            {result.settlements.length === 1 ? '' : 's'} updated.
            {result.skipped_not_yet_settled > 0 && ` ${num(result.skipped_not_yet_settled)} line(s) not settled yet were skipped.`}
          </p>
          {result.amount_mismatch > 0 && (
            <Notice tone="danger">
              {num(result.amount_mismatch)} line(s) have a different amount from our order. That is money that differs: open them
              under Payments by status.
            </Notice>
          )}
          {result.skipped_unreadable > 0 && (
            <Notice tone="warning">
              {num(result.skipped_unreadable)} line(s) could not be read and were skipped.
              {result.errors.length > 0 && ` First problems: ${result.errors.slice(0, 5).join('; ')}`}
            </Notice>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------- One settlement ----------
function lineColumns(): Column<SettlementLine>[] {
  return [
    {
      key: 'type',
      header: 'Line',
      render: (l) => (
        <div>
          <div className="capitalize">{l.type}</div>
          <div className="break-all text-xs text-ink-faint tnum">{l.entity_id}</div>
        </div>
      ),
    },
    {
      key: 'order',
      header: 'Order',
      render: (l) =>
        l.store_order_id ? (
          <Link className="text-gold-ink hover:underline tnum" to={`/store/orders/${l.store_order_id}`}>
            {l.store_order_code ?? 'Open'}
          </Link>
        ) : (
          <span className="text-ink-faint">—</span>
        ),
    },
    { key: 'amount', header: 'Amount', align: 'right', render: (l) => <span className="tnum">{formatPaise(l.amount_paise)}</span> },
    { key: 'fee', header: 'Fee + tax', align: 'right', render: (l) => <span className="tnum">{formatPaise(l.fee_paise + l.tax_paise)}</span> },
    { key: 'net', header: 'Net', align: 'right', render: (l) => <span className="tnum">{formatPaise(l.net_paise)}</span> },
    {
      key: 'state',
      header: 'Match',
      render: (l) => (
        <div>
          <Pill tone={settlementTone(l.match_state)} className="normal-case">{settlementLabel(l.match_state)}</Pill>
          {l.match_note && <div className="mt-0.5 max-w-[24ch] text-xs text-ink-faint">{l.match_note}</div>}
        </div>
      ),
    },
  ];
}

function SettlementModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['store', 'settlements', 'one', id], queryFn: () => storeApi.settlements.get(id) });
  return (
    <Modal open onClose={onClose} title={`Settlement ${id}`} size="lg">
      {q.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : q.data ? (
        <div className="space-y-3">
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Fact k="UTR" v={q.data.utr ?? '—'} />
            <Fact k="Payments" v={formatPaise(q.data.payments_paise)} />
            <Fact k="Refunds" v={formatPaise(q.data.refunds_paise)} />
            <Fact k="Paid to bank" v={formatPaise(q.data.net_paise)} />
          </dl>
          <DataTable columns={lineColumns()} rows={q.data.rows} rowKey={(l) => `${l.type}-${l.entity_id}`} emptyTitle="No lines" />
        </div>
      ) : null}
    </Modal>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-chip border border-line bg-surface/60 px-3 py-2">
      <dt className="text-xs text-ink-faint">{k}</dt>
      <dd className="break-all font-medium tnum">{v}</dd>
    </div>
  );
}

// ---------- Payments by status ----------
function PaymentsByStatus({ q }: { q: UseQueryResult<SettlementPayments> }) {
  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.isError && !q.data) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  if (!d) return null;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Where payments stand"
          subtitle={d.note}
          action={
            <Button variant="ghost" className="h-8 px-2" aria-label="Reload" disabled={q.isFetching} onClick={() => q.refetch()}>
              <RotateCw className={q.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} strokeWidth={1.5} />
            </Button>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Count label="Matched" value={d.counts.matched ?? 0} tone="success" />
          <Count label="Amount differs" value={d.counts.amount_mismatch ?? 0} tone={d.counts.amount_mismatch ? 'danger' : 'success'} />
          <Count label="In Razorpay, not matched here" value={d.counts.unmatched ?? 0} tone={d.counts.unmatched ? 'warning' : 'success'} />
          <Count label="Paid here, not settled yet" value={d.captured_not_in_any_settlement_total} tone={d.captured_not_in_any_settlement_total ? 'warning' : 'success'} />
        </div>
      </Card>

      <Card pad={false}>
        <div className="border-b border-line px-4 py-3">
          <h3 className="font-display text-base text-ink">In Razorpay but not matched here, or with a different amount</h3>
        </div>
        <DataTable
          columns={lineColumns()}
          rows={d.in_razorpay_not_matched}
          rowKey={(l) => `${l.settlement_id}-${l.type}-${l.entity_id}`}
          emptyTitle="Nothing to look at"
          emptyHint="Every uploaded line matched an order and its amount."
        />
      </Card>

      <Card pad={false}>
        <div className="border-b border-line px-4 py-3">
          <h3 className="font-display text-base text-ink">Paid here but in no uploaded settlement</h3>
          <p className="text-xs text-ink-faint">Only orders paid more than {d.grace_days} days ago are listed.</p>
        </div>
        <DataTable<CapturedRow>
          columns={[
            {
              key: 'order',
              header: 'Order',
              render: (o) => (
                <Link className="font-medium text-gold-ink hover:underline tnum" to={`/store/orders/${o.order_id}`}>
                  {o.order_code ?? 'Open'}
                </Link>
              ),
            },
            { key: 'pid', header: 'Razorpay payment', render: (o) => <span className="break-all text-xs tnum">{o.payment_id}</span> },
            { key: 'paid', header: 'Paid on', render: (o) => dateShort(o.paid_on) },
            { key: 'total', header: 'Total', align: 'right', render: (o) => <span className="tnum">{formatPaise(o.total_paise)}</span> },
          ]}
          rows={d.captured_not_in_any_settlement}
          rowKey={(o) => o.order_id}
          emptyTitle="Nothing waiting"
          emptyHint="Every payment older than the grace days is in an uploaded settlement."
        />
        {d.captured_not_in_any_settlement_total > d.captured_not_in_any_settlement.length && (
          <p className="border-t border-line px-4 py-2 text-xs text-ink-faint">
            Showing the first {d.captured_not_in_any_settlement.length} of {num(d.captured_not_in_any_settlement_total)}.
          </p>
        )}
      </Card>
    </div>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone: 'success' | 'warning' | 'danger' }) {
  const color = tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-danger' : 'text-warning';
  return (
    <div className="rounded-card border border-line bg-surface/60 p-3">
      <div className="text-xs text-ink-faint">{label}</div>
      <div className={`font-display text-3xl tnum ${color}`}>{num(value)}</div>
    </div>
  );
}

// ---------- By-day file ----------
function DailyDownload() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const dl = useDownload();
  const bad = from && to && from > to ? 'The "from" date is after the "to" date.' : null;
  return (
    <Card className="mt-4">
      <CardHeader title="Settled money by day" subtitle="One row per day Razorpay paid out: captured, refunds, fees, tax on fees, net, settlement ids and UTRs. India days." />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="From (optional)">
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To (optional)">
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Button
          variant="secondary"
          disabled={dl.isBusy || !!bad}
          onClick={() =>
            void dl.run('daily', () => storeApi.settlements.dailyCsv({ from: from || undefined, to: to || undefined }), `settlements-${from || 'all'}_${to || 'now'}.csv`)
          }
        >
          <Download className="h-4 w-4" strokeWidth={1.5} />
          Download CSV
        </Button>
      </div>
      {bad && <p className="mt-2 text-xs text-danger">{bad}</p>}
    </Card>
  );
}
