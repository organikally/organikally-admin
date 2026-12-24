import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { DailyRevenueChart } from '@/components/charts/Charts';
import { Button, Card, CardHeader, ErrorState, Skeleton } from '@/components/ui/primitives';
import { DataTable } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { Notice } from '@/components/store/ConfirmDialog';
import { dailyRangeError, indiaDate } from '@/lib/commerce';
import { errorMessage } from '@/lib/errors';
import { dateShort, formatPaise, num } from '@/lib/format';
import { useDownload } from '@/lib/useDownload';
import type { DailyBreakdown, DailyDay } from '@/api/commerceTypes';

const DAY = 86_400_000;

function defaultRange(): { from: string; to: string } {
  const now = new Date();
  return { from: indiaDate(new Date(now.getTime() - 29 * DAY)), to: indiaDate(now) };
}

/**
 * Day-by-day sales, in India days: orders and revenue on the day the payment arrived, refunds on the day Razorpay
 * finished them. Read-only, so there is no confirm step; the file downloads are audited by the server.
 */
export function DailySales() {
  const [range, setRange] = useState(defaultRange);
  const problem = dailyRangeError(range.from, range.to);
  const dl = useDownload();

  const q = useQuery({
    queryKey: ['store', 'analytics', 'daily', range],
    queryFn: () => storeApi.analytics.daily(range),
    enabled: !problem,
    placeholderData: (prev) => prev,
  });

  const rows = useMemo(() => [...(q.data?.days ?? [])].reverse(), [q.data]);
  const t = q.data?.totals;

  function file(breakdown: DailyBreakdown) {
    void dl.run(
      `csv-${breakdown}`,
      () => storeApi.analytics.dailyCsv({ ...range, breakdown }),
      `daily-${breakdown}-${range.from}_${range.to}.csv`,
    );
  }

  const columns: Column<DailyDay>[] = [
    { key: 'date', header: 'Day', render: (d) => <span className="whitespace-nowrap tnum">{dateShort(d.date)}</span> },
    { key: 'orders', header: 'Orders', align: 'right', render: (d) => <span className="tnum">{num(d.orders)}</span> },
    { key: 'rev', header: 'Revenue', align: 'right', render: (d) => <span className="tnum">{formatPaise(d.revenue_paise)}</span> },
    {
      key: 'ref',
      header: 'Refunds',
      align: 'right',
      render: (d) => <span className={`tnum ${d.refunds_paise > 0 ? 'text-danger' : ''}`}>{formatPaise(d.refunds_paise)}</span>,
    },
    { key: 'net', header: 'Net', align: 'right', render: (d) => <span className="tnum font-medium">{formatPaise(d.net_paise)}</span> },
    { key: 'aov', header: 'Average order', align: 'right', render: (d) => <span className="tnum">{formatPaise(d.aov_paise)}</span> },
  ];

  return (
    <Card className="mt-4" pad={false}>
      <div className="p-4 pb-0">
        <CardHeader
          title="Daily sales"
          subtitle="Orders and revenue count on the day the payment arrived (India time). Refunds count on the day Razorpay finished them."
          action={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <input type="date" className="input w-auto" aria-label="From day" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
              <span className="text-xs text-ink-faint">to</span>
              <input type="date" className="input w-auto" aria-label="To day" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
            </div>
          }
        />
        {problem && <Notice tone="danger" className="mb-3">{problem}</Notice>}
      </div>

      {q.isLoading ? (
        <div className="p-4 pt-0">
          <Skeleton className="h-64 w-full" />
        </div>
      ) : q.isError && !q.data ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : q.data ? (
        <>
          <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-4">
            <Mini label="Orders" value={num(t?.orders)} />
            <Mini label="Revenue" value={formatPaise(t?.revenue_paise)} />
            <Mini label="Refunds" value={formatPaise(t?.refunds_paise)} />
            <Mini label="Net" value={formatPaise(t?.net_paise)} />
          </div>
          <div className="px-4 pt-3">
            <DailyRevenueChart data={q.data.days} />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
            <span className="text-xs text-ink-faint">Download as a spreadsheet file:</span>
            <Button variant="secondary" className="h-8 px-2.5" disabled={dl.isBusy || !!problem} onClick={() => file('none')}>
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              Per day
            </Button>
            <Button variant="secondary" className="h-8 px-2.5" disabled={dl.isBusy || !!problem} onClick={() => file('category')}>
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              By category
            </Button>
            <Button variant="secondary" className="h-8 px-2.5" disabled={dl.isBusy || !!problem} onClick={() => file('state')}>
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              By state
            </Button>
          </div>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(d) => d.date}
            emptyTitle="No days in this range"
          />
        </>
      ) : null}
    </Card>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card border border-line bg-surface/60 p-3">
      <div className="text-xs text-ink-faint">{label}</div>
      <div className="tnum mt-0.5 text-lg font-semibold">{value}</div>
    </div>
  );
}
