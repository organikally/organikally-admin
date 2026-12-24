import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Button, Card, CardHeader, EmptyState, ErrorState, Spinner } from '@/components/ui/primitives';
import { DataTable } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { Pill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { canApplyRecount, recountPlan } from '@/lib/commerce';
import { errorMessage, isConflict } from '@/lib/errors';
import { dateTime, num } from '@/lib/format';
import { useActionRunner } from '@/lib/useActionRunner';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/Toast';
import type { RecountCoupon, RecountReport, RecountResult, RecountStockRow, RecountWalletDebit } from '@/api/commerceTypes';

/**
 * Reserved-stock recount. Always a preview first: nothing changes until the person has seen the list and
 * confirmed it. The server applies exactly the previewed picture (it refuses with a 409 if anything moved),
 * and counts field-sales holds from their own open orders so they are never erased.
 */
export function RecountPanel({ onChanged }: { onChanged: () => void }) {
  const qc = useQueryClient();
  const [report, setReport] = useState<RecountReport | null>(null);
  const [result, setResult] = useState<RecountResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const runner = useActionRunner();
  const toast = useToast();

  function preview() {
    setLoadError(null);
    setResult(null);
    void runner.run('preview', () => storeApi.reconciliation.recountPreview(), {
      inline: true,
      onSuccess: (r) => setReport(r),
      onError: (e) => setLoadError(errorMessage(e)),
    });
  }

  function apply() {
    if (!report) return;
    const digest = report.digest;
    void runner.run('apply', () => storeApi.reconciliation.recountApply(digest), {
      inline: true,
      checkFirst: true,
      success: 'Reserved stock recounted.',
      onSuccess: (r) => {
        setResult(r);
        setReport(null);
        setConfirm(false);
        onChanged();
        void qc.invalidateQueries({ queryKey: ['store', 'stock'] });
        void qc.invalidateQueries({ queryKey: ['store', 'reconciliation'] });
      },
      onError: (e) => {
        // The numbers moved since the preview: close the dialog and show the new picture.
        if (isConflict(e)) {
          setConfirm(false);
          setReport(null);
          toast.error('The numbers changed since you looked, so nothing was changed. Preview again and confirm the new list.');
        }
      },
    });
  }

  const plan = report ? recountPlan(report) : null;
  const previewing = runner.busy === 'preview';

  const stockColumns: Column<RecountStockRow>[] = [
    {
      key: 'item',
      header: 'Item',
      render: (r) => (
        <div>
          <div className="font-medium">{r.sku_name ?? r.sku_id.slice(-6)}</div>
          {r.release_failures > 0 && <div className="text-xs text-danger">{r.release_failures} failed hold release{r.release_failures === 1 ? '' : 's'}</div>}
        </div>
      ),
    },
    { key: 'shown', header: 'Shown as reserved', align: 'right', render: (r) => <span className="tnum">{num(r.qty_reserved)}</span> },
    {
      key: 'expected',
      header: 'Open orders hold',
      align: 'right',
      render: (r) => (
        <div className="tnum">
          <div className="font-medium">{num(r.expected_reserved)}</div>
          <div className="text-xs text-ink-faint">
            store {num(r.expected_store)} + field sales {num(r.expected_field_sales)}
          </div>
        </div>
      ),
    },
    {
      key: 'drift',
      header: 'Difference',
      align: 'right',
      render: (r) => (
        <span className={`tnum font-medium ${r.drift > 0 ? 'text-warning' : 'text-danger'}`}>
          {r.drift > 0 ? `${num(r.drift)} held for nobody` : `${num(-r.drift)} short`}
        </span>
      ),
    },
    {
      key: 'what',
      header: 'On confirm',
      render: (r) =>
        r.fixable ? (
          <Pill tone="info" className="normal-case">set to {num(r.expected_reserved)}</Pill>
        ) : r.recent ? (
          <Pill tone="neutral" className="normal-case">left alone: changed in the last 5 minutes</Pill>
        ) : (
          <Pill tone="neutral" className="normal-case">nothing to change</Pill>
        ),
    },
  ];

  const couponColumns: Column<RecountCoupon>[] = [
    { key: 'code', header: 'Coupon', render: (c) => <span className="font-medium tnum">{c.coupon_code}</span> },
    { key: 'used', header: 'Counted as used', align: 'right', render: (c) => <span className="tnum">{num(c.used_count)}</span> },
    { key: 'real', header: 'Real uses', align: 'right', render: (c) => <span className="tnum">{num(c.real_redemptions)}</span> },
    { key: 'to', header: 'On confirm', render: (c) => <Pill tone="info" className="normal-case">set to {num(c.real_redemptions)}</Pill> },
  ];

  const walletColumns: Column<RecountWalletDebit>[] = [
    { key: 'cust', header: 'Customer', render: (w) => <Link className="text-gold-ink hover:underline" to={`/store/customers/${w.customer_id}`}>Open customer</Link> },
    { key: 'coins', header: 'Coins taken', align: 'right', render: (w) => <span className="tnum">{num(w.coins)}</span> },
    { key: 'why', header: 'Problem', render: (w) => w.problem },
    { key: 'at', header: 'When', render: (w) => dateTime(w.at) },
  ];

  return (
    <Card className="mb-4" pad={false}>
      <div className="p-4 pb-3">
        <CardHeader
          title="Recount reserved stock"
          subtitle="Finds stock that is marked as held for an order that no longer exists. You see the full list first; nothing changes until you confirm it."
          action={
            <Button variant="secondary" className="whitespace-nowrap" disabled={runner.isBusy} onClick={preview}>
              {previewing ? <Spinner className="text-current" /> : <Calculator className="h-4 w-4" strokeWidth={1.5} />}
              {report ? 'Preview again' : 'Preview recount'}
            </Button>
          }
        />
        <Notice tone="info">
          Field-sales holds are counted from their own open orders in the same warehouse and are kept, never erased.
          Rows changed in the last 5 minutes are left alone. Coin debits that have no order are only listed, never changed.
        </Notice>
      </div>

      {loadError && !report && <ErrorState message={loadError} onRetry={preview} />}

      {result && (
        <div className="border-t border-line p-4 text-sm">
          <h4 className="mb-2 font-semibold text-ink">Result of the recount</h4>
          <ul className="list-disc space-y-1 pl-5 text-ink-muted">
            <li>{result.stock_fixed.length} stock row{result.stock_fixed.length === 1 ? '' : 's'} corrected{result.stock_fixed.length ? ` (${result.stock_fixed.map((f) => `${f.from} to ${f.to}`).join(', ')})` : ''}.</li>
            <li>{result.coupons_fixed.length} coupon count{result.coupons_fixed.length === 1 ? '' : 's'} corrected.</li>
            {result.skipped.length > 0 && (
              <li className="text-warning">
                {result.skipped.length} skipped because they changed while recounting. Preview again to see them.
              </li>
            )}
            <li>Every correction is in the audit log with the number before and after.</li>
          </ul>
          {result.wallet_debits_without_order.length > 0 && (
            <p className="mt-2 text-warning">
              {result.wallet_debits_without_order.length} coin debit{result.wallet_debits_without_order.length === 1 ? '' : 's'} with no order are still listed for a person to look at.
            </p>
          )}
        </div>
      )}

      {report && plan && (
        <div className="space-y-4 border-t border-line pb-4">
          {report.stock.length === 0 && report.coupons.length === 0 ? (
            <EmptyState title="Nothing to fix" hint="Every reserved number matches what open orders hold, and every coupon count matches its real uses." />
          ) : (
            <>
              <div className="px-4 pt-4">
                <Notice tone="warning">
                  <span className="font-semibold">This is a preview. Nothing has changed.</span>{' '}
                  {plan.fixable.length} stock row{plan.fixable.length === 1 ? '' : 's'} would change
                  {plan.held > 0 ? `: ${num(plan.held)} unit${plan.held === 1 ? '' : 's'} given back to sale` : ''}
                  {plan.underHeld > 0 ? `, ${num(plan.underHeld)} unit${plan.underHeld === 1 ? '' : 's'} added to what is held` : ''}
                  {report.coupons.length > 0 ? `; ${report.coupons.length} coupon count${report.coupons.length === 1 ? '' : 's'} lowered` : ''}.
                </Notice>
              </div>
              {report.stock.length > 0 && (
                <DataTable columns={stockColumns} rows={report.stock} rowKey={(r) => r.inventory_id} />
              )}
              {report.coupons.length > 0 && (
                <div>
                  <h4 className="px-4 pb-1 text-sm font-semibold text-ink">Coupons counted as used too many times</h4>
                  <DataTable columns={couponColumns} rows={report.coupons} rowKey={(c) => c.coupon_code} />
                </div>
              )}
            </>
          )}

          {report.ended_orders_still_holding.length > 0 && (
            <div className="px-4">
              <h4 className="mb-1 text-sm font-semibold text-ink">Cancelled or refunded orders whose stock was never given back</h4>
              <ul className="space-y-1 text-sm">
                {report.ended_orders_still_holding.map((o) => (
                  <li key={o.order_id}>
                    <Link className="font-medium text-gold-ink hover:underline tnum" to={`/store/orders/${o.order_id}`}>{o.code}</Link>{' '}
                    <span className="text-ink-faint">{o.status.replace(/_/g, ' ')} · {num(o.units)} unit{o.units === 1 ? '' : 's'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.wallet_debits_without_order.length > 0 && (
            <div>
              <h4 className="px-4 pb-1 text-sm font-semibold text-ink">Coin debits with no order (listed only, never changed)</h4>
              <DataTable columns={walletColumns} rows={report.wallet_debits_without_order} rowKey={(w) => w.ledger_id} />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 px-4">
            <span className="text-xs text-ink-faint">
              {canApplyRecount(report) ? 'Looks right? Apply exactly this list.' : 'There is nothing here that a recount can change.'}
            </span>
            <Button
              disabled={!canApplyRecount(report) || runner.isBusy}
              onClick={() => {
                runner.clearError();
                setConfirm(true);
              }}
            >
              Fix these numbers
            </Button>
          </div>
        </div>
      )}

      {report && plan && (
        <ConfirmDialog
          open={confirm}
          title="Apply this recount"
          confirmLabel="Fix these numbers"
          danger
          onClose={() => setConfirm(false)}
          onConfirm={apply}
          busy={runner.busy === 'apply'}
          error={runner.error}
          acknowledge="I read the list above and I want exactly these reserved numbers and coupon counts changed."
          facts={[
            { label: 'Stock rows changed', value: String(plan.fixable.length) },
            { label: 'Units given back to sale', value: num(plan.held) },
            { label: 'Units added to what is held', value: num(plan.underHeld) },
            { label: 'Coupon counts lowered', value: String(report.coupons.length) },
            { label: 'Left alone (changed in the last 5 minutes)', value: String(plan.leftAlone.length) },
          ]}
        >
          <p>
            Each stock row is set to what the open orders actually hold, by an exact compare-and-set, so a row that moves
            while this runs is skipped. Every change goes in the audit log with the number before and after. It cannot be
            undone by a button; a wrong correction would need a manual stock adjustment.
          </p>
          <p>If anything changed since you looked, the server refuses and you will be asked to preview again.</p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
