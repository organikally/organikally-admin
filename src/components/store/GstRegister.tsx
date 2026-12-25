import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Button, Card, CardHeader, ErrorState, Skeleton } from '@/components/ui/primitives';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { monthChoices } from '@/lib/commerce';
import { errorMessage } from '@/lib/errors';
import { formatPaise, num } from '@/lib/format';
import { useDownload } from '@/lib/useDownload';
import type { GstBucket } from '@/api/commerceTypes';

type FileKind = 'register' | 'hsn';

const FILES: Record<FileKind, { label: string; what: string }> = {
  register: {
    label: 'Sales register',
    what: 'one row per invoice and credit note, with the buyer name, place of supply, taxable value and CGST, SGST or IGST',
  },
  hsn: {
    label: 'HSN summary',
    what: 'one row per HSN code and tax rate, with credit notes netted off and the quantity in packs sold (unit code PAC)',
  },
};

function monthLabel(m: string): string {
  const [y, mm] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mm - 1, 1)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * The GST register for one India month, read from the stored invoices and credit notes only (nothing is
 * recomputed). Credit notes count as minus. Paid orders that are missing from it are listed with a warning,
 * so a short register is never silent.
 */
export function GstRegister() {
  const months = useMemo(() => monthChoices(new Date(), 24), []);
  const [month, setMonth] = useState(months[0]);
  const [pending, setPending] = useState<FileKind | null>(null);
  const dl = useDownload();

  const q = useQuery({
    queryKey: ['store', 'invoices', 'summary', month],
    queryFn: () => storeApi.invoices.summary(month),
    placeholderData: (prev) => prev,
  });
  const d = q.data;

  function download() {
    const kind = pending;
    if (!kind) return;
    void dl
      .run(
        kind,
        () => (kind === 'register' ? storeApi.invoices.exportRegister(month) : storeApi.invoices.exportHsn(month)),
        kind === 'register' ? `sales-register-${month}.csv` : `hsn-summary-${month}.csv`,
        'Downloaded. The download is recorded in the audit log.',
      )
      .then(() => setPending(null));
  }

  return (
    <Card className="mb-4">
      <CardHeader
        title="GST sales register"
        subtitle="Totals and files for your accountant. Read from the invoices and credit notes as issued, by India month. Credit notes count as minus."
        action={
          <select className="input w-auto" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        }
      />
      {q.isLoading ? (
        <Skeleton className="h-28 w-full" />
      ) : q.isError && !d ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : d ? (
        <div className="space-y-3">
          {d.warnings.map((w) => (
            <Notice key={w} tone={/short by/i.test(w) ? 'danger' : 'warning'}>
              {w}
            </Notice>
          ))}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Bucket title="Invoices" b={d.invoices} />
            <Bucket title="Credit notes" b={d.credit_notes} negative />
            <Bucket title="Net for the month" b={d.net} strong />
          </div>

          {d.by_rate.length > 0 && (
            <div className="overflow-x-auto">
              <table className="stack-table w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-ink-faint">
                    <th className="py-1 pr-3 font-medium">GST rate</th>
                    <th className="py-1 pr-3 text-right font-medium">Taxable value</th>
                    <th className="py-1 pr-3 text-right font-medium">Tax</th>
                    <th className="py-1 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.by_rate.map((r) => (
                    <tr key={r.rate_bps}>
                      <td data-label="GST rate" className="py-1 pr-3 tnum">{r.rate_bps / 100}%</td>
                      <td data-label="Taxable value" className="py-1 pr-3 text-right tnum">{formatPaise(r.taxable_paise)}</td>
                      <td data-label="Tax" className="py-1 pr-3 text-right tnum">{formatPaise(r.tax_paise)}</td>
                      <td data-label="Total" className="py-1 text-right tnum">{formatPaise(r.total_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(d.orders_blocked_from_invoicing.length > 0 || d.orders_waiting_for_invoice > 0) && (
            <div className="rounded-card border border-line bg-surface/60 p-3 text-sm">
              {d.orders_blocked_from_invoicing.length > 0 && (
                <>
                  <div className="mb-1 font-semibold text-ink">Paid orders missing from this register (details missing)</div>
                  <ul className="mb-2 space-y-0.5">
                    {d.orders_blocked_from_invoicing.map((o) => (
                      <li key={o.order_code} className="tnum">
                        <span className="font-medium">{o.order_code}</span>
                        {Array.isArray(o.missing) && o.missing.length > 0 && (
                          <span className="text-ink-faint"> · missing {o.missing.join(', ')}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-ink-faint">
                    Fill in the missing details (business details, product HSN and GST rate), then issue the invoices above.{' '}
                    <Link className="font-medium text-gold-ink underline" to="/store/business">
                      Business details
                    </Link>
                  </p>
                </>
              )}
              {d.orders_waiting_for_invoice > 0 && (
                <p className="text-ink-muted">{num(d.orders_waiting_for_invoice)} paid order(s) have no invoice yet because they are not packed.</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className="text-xs text-ink-faint">Download for {monthLabel(month)} (CSV, opens in Excel):</span>
            <Button variant="secondary" className="h-8 px-2.5" disabled={dl.isBusy} onClick={() => setPending('register')}>
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              Sales register
            </Button>
            <Button variant="secondary" className="h-8 px-2.5" disabled={dl.isBusy} onClick={() => setPending('hsn')}>
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              HSN summary
            </Button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        title={pending ? `Download the ${FILES[pending].label.toLowerCase()}` : 'Download'}
        confirmLabel="Download file"
        onClose={() => setPending(null)}
        onConfirm={download}
        busy={dl.isBusy}
        facts={pending ? [{ label: 'File', value: FILES[pending].label }, { label: 'Month', value: monthLabel(month) }] : []}
      >
        {pending && <p>This file has {FILES[pending].what}.</p>}
        <p>It holds customer names. The download is recorded in the audit log. Share it only with whoever files your GST returns.</p>
      </ConfirmDialog>
    </Card>
  );
}

function Bucket({ title, b, negative, strong }: { title: string; b: GstBucket; negative?: boolean; strong?: boolean }) {
  return (
    <div className={`rounded-card border p-3 ${strong ? 'border-gold-ink/40 bg-yellow/10' : 'border-line bg-surface/60'}`}>
      <div className="flex items-baseline justify-between">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{title}</div>
        <div className="text-xs text-ink-faint tnum">{num(b.count)} document{b.count === 1 ? '' : 's'}</div>
      </div>
      <div className={`tnum mt-1 font-display text-2xl ${negative && b.total_paise > 0 ? 'text-danger' : ''}`}>
        {negative && b.total_paise > 0 ? '−' : ''}
        {formatPaise(b.total_paise)}
      </div>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 text-xs text-ink-muted">
        <dt>Taxable</dt>
        <dd className="text-right tnum">{formatPaise(b.taxable_paise)}</dd>
        <dt>CGST</dt>
        <dd className="text-right tnum">{formatPaise(b.cgst_paise)}</dd>
        <dt>SGST / UTGST</dt>
        <dd className="text-right tnum">{formatPaise(b.sgst_paise)}</dd>
        <dt>IGST</dt>
        <dd className="text-right tnum">{formatPaise(b.igst_paise)}</dd>
      </dl>
    </div>
  );
}
