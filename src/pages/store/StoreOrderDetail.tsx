import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ArrowLeft,
  Ban,
  Check,
  FileText,
  IndianRupee,
  Mail,
  Package,
  PackageCheck,
  Printer,
  Tag,
  RotateCw,
  Truck,
  Undo2,
  XCircle,
} from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { newIdempotencyKey } from '@/api/http';
import { HttpError } from '@/api/httpError';
import { assertSameAmount, readAgain } from '@/lib/confirmAmount';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, LoadingState } from '@/components/ui/primitives';
import {
  InvoiceStatePill,
  MessageStatusPill,
  PaymentStatusPill,
  Pill,
  RefundStatusPill,
  ReturnStatusPill,
  StoreOrderStatusPill,
} from '@/components/ui/StatusPill';
import { DataTable } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { ParcelDesk } from '@/components/store/ParcelDesk';
import { ShipmentCard } from '@/components/store/ShipmentCard';
import { Timeline } from '@/components/store/Timeline';
import type { TimelineItem } from '@/components/store/Timeline';
import { DocumentButton } from '@/components/store/DocumentButton';
import { MessageDetailModal } from '@/components/store/MessageDetailModal';
import {
  BookCourierDialog,
  CancelBookingDialog,
  CancelDialog,
  DeliverDialog,
  InvoiceDialog,
  MarkReturnedDialog,
  RefundDialog,
  ResolveDialog,
  ResumeRefundDialog,
  ShipDialog,
} from '@/components/store/OrderDialogs';
import { orderFinished } from '@/lib/storeOrderLifecycle';
import { dateTime, formatPaise } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { refundableBalance } from '@/lib/money';
import { EVERY } from '@/lib/live';
import { useActionRunner } from '@/lib/useActionRunner';
import { RecordHistory } from '@/components/audit/RecordHistory';
import { createKeyHolder, failureOf, shouldKeepKey } from '@/lib/idempotency';
import {
  STORE_ORDER_FLOW,
  availableStoreActions,
  cancelImpact,
  hasFailedRefund,
  isStoreTerminal,
  unconfirmedRefund,
} from '@/lib/storeOrderLifecycle';
import { fixLinkFor, needsStateCode } from '@/lib/invoices';
import { buildOrderTimeline } from '@/lib/orderTimeline';
import { channelLabel } from '@/lib/messages';
import { reasonLabel } from '@/lib/storeReturns';
import { useAuth } from '@/auth/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { openFreshLink } from '@/lib/openDocument';
import { settlementLabel, settlementTone } from '@/lib/commerce';
import type { StoreLineItem, StoreOrderAdmin, StoreOrderStatus } from '@/api/types';

type Dialog = null | 'ship' | 'deliver' | 'book' | 'cancelbook' | 'cancel' | 'refund' | 'resume' | 'returned' | 'resolve' | 'invoice' | 'email';

// Orders that have a parcel to pack: the packing slip and label make sense from payment onwards.
const NO_PARCEL = new Set(['created', 'pending_payment', 'payment_failed', 'cancelled', 'refunded']);

const REFUND_KIND_LABEL: Record<string, string> = {
  admin: 'Refund by staff',
  cancel: 'Cancellation refund',
  return: 'Return refund',
  auto: 'Automatic refund of a late payment',
  dashboard: 'Started in the Razorpay dashboard',
  stray: 'Duplicate or wrong-amount payment',
};

export function StoreOrderDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useAuth();
  const toast = useToast();
  const canOrders = can('store_orders_manage');

  const order = useQuery({
    queryKey: ['store', 'order', id],
    queryFn: () => storeApi.orders.get(id),
    // Webhooks and other staff change this order while the page is open.
    refetchOnWindowFocus: true,
    refetchInterval: (q) => (orderFinished(q.state.data) ? EVERY.finished : EVERY.orders),
    staleTime: 0,
  });
  const docs = useQuery({
    queryKey: ['store', 'order', id, 'documents'],
    queryFn: () => storeApi.orders.documents(id),
    enabled: order.isSuccess,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const courier = useQuery({
    queryKey: ['store', 'courier'],
    queryFn: storeApi.attention.courier,
    enabled: canOrders,
    staleTime: 5 * 60_000,
  });

  const [dialog, setDialog] = useState<Dialog>(null);
  const [openMessage, setOpenMessage] = useState<string | null>(null);
  const keys = useRef(createKeyHolder(newIdempotencyKey));
  // True after a refund attempt whose outcome is unknown. The refund window stays shut until the person
  // has closed it and looked at the Refunds list.
  const [refundUnsure, setRefundUnsure] = useState(false);

  function reload() {
    void order.refetch();
    void docs.refetch();
  }
  const runner = useActionRunner(reload);

  function close() {
    setDialog(null);
    setRefundUnsure(false);
    runner.clearError();
  }
  /** Show the answer at once, then fetch the full record (the answer has no returns or messages). */
  function done(next: StoreOrderAdmin) {
    qc.setQueryData<StoreOrderAdmin>(['store', 'order', id], (old) =>
      old
        ? {
            ...old,
            ...next,
            returns: old.returns,
            messages: old.messages,
            payment_events: next.payment_events?.length ? next.payment_events : old.payment_events,
          }
        : next,
    );
    void qc.invalidateQueries({ queryKey: ['store', 'order', id] });
    void qc.invalidateQueries({ queryKey: ['store', 'orders'] });
    void qc.invalidateQueries({ queryKey: ['store', 'attention'] });
    void qc.invalidateQueries({ queryKey: ['store', 'invoices'] });
    close();
  }

  const o = order.data;
  const actions = useMemo(
    () => (o ? availableStoreActions(o, { courierManual: !courier.data || courier.data.provider === 'manual' }) : null),
    [o, courier.data],
  );
  const timeline = useMemo<TimelineItem[]>(() => (o ? buildOrderTimeline(o) : []), [o]);

  // A dialog is a decision about the order as it was when it opened. When a reload shows the action is
  // no longer possible (a refund is now waiting on Razorpay, the order has shipped, a customer cancelled),
  // the dialog goes away instead of staying open on a button the server will refuse, or worse, accept
  // with different figures.
  const busyNow = runner.isBusy;
  useEffect(() => {
    if (!actions || busyNow || dialog === null) return;
    const gone =
      (dialog === 'ship' && !actions.ship.allowed) ||
      // A failed booking leaves the order packed with a booking to resume: the window stays open on its error.
      (dialog === 'book' && !actions.bookCourier.allowed && !actions.resumeBooking.allowed) ||
      (dialog === 'cancelbook' && !actions.cancelBooking.allowed) ||
      (dialog === 'cancel' && !actions.cancel.allowed) ||
      (dialog === 'refund' && !actions.refund.allowed) ||
      (dialog === 'resume' && !actions.resumeRefund.allowed) ||
      (dialog === 'returned' && !actions.markReturned.allowed) ||
      (dialog === 'invoice' && !actions.generateInvoice.allowed) ||
      (dialog === 'email' && invoice?.status !== 'issued') ||
      (dialog === 'resolve' && !o?.needs_reconciliation);
    if (gone) {
      setDialog(null);
      setRefundUnsure(false);
      runner.clearError();
    }
    // runner.clearError is stable enough; the rest are the inputs of `gone`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, dialog, busyNow, o?.needs_reconciliation]);

  if (order.isLoading) return <LoadingState />;
  if (order.isError && !o) return <ErrorState message={errorMessage(order.error)} onRetry={() => order.refetch()} />;
  if (!o || !actions) return <LoadingState />;

  const pending = unconfirmedRefund(o.refund_events);
  const left = refundableBalance(o);
  const failed = hasFailedRefund(o.refund_events);
  const blockers = docs.data?.blockers ?? o.invoice_blockers ?? [];
  const invoice = docs.data?.invoice ?? o.invoice;
  const cancelling = !!o.cancel_requested;

  const lineColumns: Column<StoreLineItem>[] = [
    {
      key: 'name',
      header: 'Item',
      render: (l) => (
        <div className="flex items-center gap-2">
          {l.image && <img src={l.image} alt="" className="h-8 w-8 shrink-0 rounded-chip border border-line object-cover" loading="lazy" />}
          <div className="min-w-0">
            <div className="break-words font-medium">{l.name}</div>
            <div className="text-xs text-ink-faint">{l.category}</div>
          </div>
        </div>
      ),
    },
    { key: 'qty', header: 'Qty', align: 'right', render: (l) => l.qty },
    { key: 'unit', header: 'Unit', align: 'right', render: (l) => formatPaise(l.unit_price_paise) },
    { key: 'total', header: 'Line total', align: 'right', render: (l) => formatPaise(l.line_total_paise) },
  ];

  const busy = runner.isBusy;

  // Shiprocket gives a link to its own label. Delhivery gives data, printed on its own page.
  function openCourierLabel() {
    if (o?.courier_provider === 'delhivery') {
      navigate(`/store/orders/${id}/courier-label?print=1`);
      return;
    }
    void openFreshLink(async () => {
      const r = await storeApi.orders.courierLabel(id);
      if (!r.label_url) throw new Error('The courier has no label for this parcel yet.');
      return r.label_url;
    })
      .then((r) => {
        if (!r.opened) toast.info('Your browser blocked the new tab. Use the courier label link on this page.');
      })
      .catch((e) => toast.error(errorMessage(e)));
  }

  return (
    <div>
      <PageHeader
        eyebrow={`Placed ${dateTime(o.created_at)}`}
        title={`Order ${o.code}`}
        description={`${o.customer_name ?? ''}${o.customer_email ? ` · ${o.customer_email}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => navigate('/store/orders')}>
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              All orders
            </Button>
            <Button variant="ghost" disabled={order.isFetching} onClick={reload} aria-label="Reload this order">
              <RotateCw className={clsx('h-4 w-4', order.isFetching && 'animate-spin')} strokeWidth={1.5} />
            </Button>
            {canOrders && !NO_PARCEL.has(o.status) && (
              <>
                <Link className="btn-secondary" to={`/store/orders/${id}/packing-slip?print=1`}>
                  <Printer className="h-4 w-4" strokeWidth={1.5} />
                  Packing slip
                </Link>
                <Link className="btn-secondary" to={`/store/orders/${id}/label?print=1`}>
                  <Tag className="h-4 w-4" strokeWidth={1.5} />
                  Parcel label
                </Link>
              </>
            )}
            {canOrders && (
              <>
                {actions.pack.allowed && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void runner.run('pack', () => storeApi.orders.pack(id), { success: 'Marked packed.', onSuccess: done })
                    }
                  >
                    <Package className="h-4 w-4" strokeWidth={1.5} />
                    Mark packed
                  </Button>
                )}
                {actions.ship.allowed && (
                  <Button disabled={busy} onClick={() => setDialog('ship')}>
                    <Truck className="h-4 w-4" strokeWidth={1.5} />
                    Ship
                  </Button>
                )}
                {actions.bookCourier.allowed && (
                  <Button variant="secondary" disabled={busy} onClick={() => setDialog('book')}>
                    <Truck className="h-4 w-4" strokeWidth={1.5} />
                    Book courier
                  </Button>
                )}
                {actions.resumeBooking.allowed && (
                  <Button variant="secondary" disabled={busy} onClick={() => setDialog('book')}>
                    <RotateCw className="h-4 w-4" strokeWidth={1.5} />
                    Resume booking
                  </Button>
                )}
                {actions.cancelBooking.allowed && (
                  <Button variant="ghost" disabled={busy} onClick={() => setDialog('cancelbook')}>
                    <XCircle className="h-4 w-4" strokeWidth={1.5} />
                    Cancel booking
                  </Button>
                )}
                {actions.deliver.allowed && (
                  <Button
                    disabled={busy}
                    onClick={() => setDialog('deliver')}
                  >
                    <PackageCheck className="h-4 w-4" strokeWidth={1.5} />
                    Mark delivered
                  </Button>
                )}
                {actions.generateInvoice.allowed && (
                  <Button variant="secondary" disabled={busy} onClick={() => setDialog('invoice')}>
                    <FileText className="h-4 w-4" strokeWidth={1.5} />
                    Generate invoice
                  </Button>
                )}
                {actions.markReturned.allowed && (
                  <Button variant="secondary" disabled={busy} onClick={() => setDialog('returned')}>
                    <Undo2 className="h-4 w-4" strokeWidth={1.5} />
                    Parcel came back
                  </Button>
                )}
                {actions.resumeRefund.allowed && (
                  <Button variant="secondary" disabled={busy} onClick={() => setDialog('resume')}>
                    <IndianRupee className="h-4 w-4" strokeWidth={1.5} />
                    Resume refund
                  </Button>
                )}
                {actions.refund.allowed && (
                  <Button variant="secondary" disabled={busy} onClick={() => setDialog('refund')}>
                    <IndianRupee className="h-4 w-4" strokeWidth={1.5} />
                    Refund
                  </Button>
                )}
                {actions.cancel.allowed && (
                  <Button variant="danger" disabled={busy} onClick={() => setDialog('cancel')}>
                    <Ban className="h-4 w-4" strokeWidth={1.5} />
                    Cancel order
                  </Button>
                )}
              </>
            )}
          </div>
        }
      />

      {/* ---------- things a person must know before acting ---------- */}
      <div className="mb-4 space-y-2">
        {order.isError && (
          <Notice tone="danger">The latest refresh failed. What you see may be out of date: use the reload button.</Notice>
        )}
        {o.needs_reconciliation && (
          <Notice tone="danger">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className="font-semibold">Needs review.</span>{' '}
                {o.reconciliation_reason ?? 'A payment or stock check did not match. Check Razorpay, fix it, then mark it reviewed.'}
              </span>
              {canOrders && (
                <Button variant="secondary" className="h-8 px-2.5" disabled={busy} onClick={() => setDialog('resolve')}>
                  Mark reviewed
                </Button>
              )}
            </div>
          </Notice>
        )}
        {o.dispute_open && (
          <Notice tone="danger">
            <span className="font-semibold">A payment dispute is open.</span> Refunds and cancels are blocked until it is settled.{' '}
            <Link to="/store/disputes" className="underline">
              See disputes
            </Link>
          </Notice>
        )}
        {(o.dispute_lost_paise ?? 0) > 0 && (
          <Notice tone="danger">A dispute on this order was lost: {formatPaise(o.dispute_lost_paise ?? 0)} was taken back by the bank.</Notice>
        )}
        {failed && (
          <Notice tone="danger">
            <span className="font-semibold">A refund failed.</span> The customer has not been paid back by that attempt. See the refunds below,
            then retry or investigate in Razorpay.
          </Notice>
        )}
        {pending && (
          <Notice>
            <span className="font-semibold">A refund of {formatPaise(pending.amount_paise)} is waiting for Razorpay's answer.</span> Do not start
            another; use "Resume refund" to finish this one.
          </Notice>
        )}
        {cancelling && (
          <Notice tone="info">
            <span className="font-semibold">Cancelling.</span> The customer asked to cancel (or you did) and the refund is not finished. The order
            becomes cancelled when Razorpay confirms it. Do not pack or ship it.
          </Notice>
        )}
        {o.is_replacement && (
          <Notice tone="info">
            This is a free replacement order
            {o.replacement_of_order_id && (
              <>
                {' '}
                for{' '}
                <Link className="underline" to={`/store/orders/${o.replacement_of_order_id}`}>
                  the original order
                </Link>
              </>
            )}
            . It has no payment and no invoice of its own.
          </Notice>
        )}
        {o.status === 'pending_payment' && o.payment_status === 'failed' && (
          <Notice>
            The last payment attempt failed{o.payment_failure_reason ? `: ${o.payment_failure_reason}` : ''}. The customer can pay again
            {o.payment_expires_at ? ` until ${dateTime(o.payment_expires_at)}` : ''}.
          </Notice>
        )}
        {o.swept && o.status === 'cancelled' && (
          <Notice tone="info">This order was cancelled automatically because it was not paid in time. If nothing was captured, the customer can still pay again.</Notice>
        )}
        {o.payment_status === 'authorized' && (
          <Notice>The bank has approved the payment but it is not captured yet. The order moves on once it is.</Notice>
        )}
        {(o.coins_unrecovered ?? 0) > 0 && (
          <Notice>{o.coins_unrecovered} bonus coins could not be taken back from the customer's wallet.</Notice>
        )}
      </div>

      {o.is_test && (
        <Notice tone="info" className="mb-4">
          <span className="font-semibold">Test order.</span> Paid at ₹1. It gets no GST invoice and is not counted in sales.
        </Notice>
      )}

      <Card className="mb-4">
        <StoreStepper current={o.status} cancelling={cancelling} />
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card pad={false}>
            <div className="border-b border-line px-4 py-3">
              <h3 className="font-display text-base leading-tight text-ink">Line items</h3>
            </div>
            <DataTable columns={lineColumns} rows={o.items ?? []} rowKey={(l) => `${l.store_product_id}-${l.sku_id}`} emptyTitle="No items" />
            <div className="border-t border-line p-4">
              <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
                <TotalRow label="Subtotal" paise={o.subtotal_paise} />
                {o.coupon_discount_paise > 0 && (
                  <TotalRow label={`Coupon${o.coupon_code ? ` (${o.coupon_code})` : ''}`} paise={-o.coupon_discount_paise} />
                )}
                {(o.offer_discount_paise ?? 0) > 0 && (
                  <TotalRow label={`Offer${o.offer_name ? ` (${o.offer_name})` : ''}`} paise={-(o.offer_discount_paise ?? 0)} />
                )}
                {(o.member_discount_paise ?? 0) > 0 && <TotalRow label="Member discount" paise={-(o.member_discount_paise ?? 0)} />}
                {(o.coin_discount_paise ?? 0) > 0 && (
                  <TotalRow label={`Coins (${o.coins_redeemed ?? 0})`} paise={-(o.coin_discount_paise ?? 0)} />
                )}
                <TotalRow label="Shipping" paise={o.shipping_fee_paise} />
                <div className="flex items-center justify-between border-t border-line pt-1.5 text-base font-semibold">
                  <span>Total</span>
                  <span className="tnum">{formatPaise(o.total_paise)}</span>
                </div>
                {o.refund_total_paise > 0 && (
                  <div className="flex items-center justify-between pt-1 text-danger">
                    <span>Refunded</span>
                    <span className="tnum">{formatPaise(o.refund_total_paise)}</span>
                  </div>
                )}
                {(o.refund_pending_paise ?? 0) > 0 && (
                  <div className="flex items-center justify-between text-warning">
                    <span>Refund pending</span>
                    <span className="tnum">{formatPaise(o.refund_pending_paise ?? 0)}</span>
                  </div>
                )}
                {o.total_paise > 0 && (o.payment_status === 'captured' || o.payment_status === 'partially_refunded') && (
                  <div className="flex items-center justify-between text-ink-faint">
                    <span>Still refundable</span>
                    <span className="tnum">{formatPaise(left)}</span>
                  </div>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Timeline" subtitle="Status changes, courier scans and refunds, newest first." />
            <Timeline items={timeline} empty="No history yet." />
          </Card>

          <RecordHistory id={o.id} version={`${o.status}-${o.payment_status}-${timeline.length}`} />

          {((o.refund_events?.length ?? 0) > 0 || (o.stray_refunds?.length ?? 0) > 0) && (
            <Card pad={false}>
              <div className="border-b border-line px-4 py-3">
                <h3 className="font-display text-base leading-tight text-ink">Refunds</h3>
              </div>
              <div className="divide-y divide-line">
                {o.refund_events.map((r) => (
                  <div key={r.refund_id} className="px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2">
                        <RefundStatusPill status={r.status} />
                        {r.unconfirmed && <Pill tone="warning">answer lost</Pill>}
                        <span className="text-xs text-ink-faint">{REFUND_KIND_LABEL[r.kind ?? ''] ?? r.kind ?? ''}</span>
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="tnum font-medium">{formatPaise(r.amount_paise)}</span>
                        <span className="text-xs text-ink-faint">{dateTime(r.at)}</span>
                      </span>
                    </div>
                    {r.reason && <div className="mt-1 break-words text-xs text-ink-muted">Reason: {r.reason}</div>}
                    {r.status === 'failed' && (
                      <div className="mt-1 break-words text-xs text-danger">{r.error ? `Failed: ${r.error}` : 'This refund failed.'}</div>
                    )}
                    <div className="mt-0.5 break-all text-[11px] text-ink-faint tnum">{r.refund_id}</div>
                  </div>
                ))}
                {o.stray_refunds?.map((r) => (
                  <div key={r.refund_id} className="px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <RefundStatusPill status={r.status} />
                        <span className="text-xs text-ink-faint">{REFUND_KIND_LABEL.stray}</span>
                      </span>
                      <span className="tnum font-medium">{formatPaise(r.amount_paise)}</span>
                    </div>
                    {r.reason && <div className="mt-1 break-words text-xs text-ink-muted">{r.reason}</div>}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {(o.returns?.length ?? 0) > 0 && (
            <Card pad={false}>
              <div className="border-b border-line px-4 py-3">
                <h3 className="font-display text-base leading-tight text-ink">Returns and replacements</h3>
              </div>
              <div className="divide-y divide-line">
                {o.returns?.map((r) => (
                  <Link key={r.id} to={`/store/returns/${r.id}`} className="row-hover flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                    <span className="flex items-center gap-2">
                      <span className="font-medium tnum">{r.code}</span>
                      <ReturnStatusPill status={r.status} />
                    </span>
                    <span className="text-ink-muted">
                      {r.kind === 'replacement' ? 'Replacement' : 'Return'} · {reasonLabel(r.reason)}
                      {r.refunded_paise > 0 ? ` · ${formatPaise(r.refunded_paise)} refunded` : ''}
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          <Card pad={false}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h3 className="font-display text-base leading-tight text-ink">Messages to the customer</h3>
              <Link className="text-xs font-medium text-gold-ink underline" to={`/store/messages?order=${encodeURIComponent(o.code)}`}>
                Open in the message log
              </Link>
            </div>
            {(o.messages?.length ?? 0) === 0 ? (
              <p className="px-4 py-4 text-sm text-ink-faint">No message has been sent about this order yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {o.messages?.map((m) => (
                  <li key={m.id}>
                    <button
                      onClick={() => setOpenMessage(m.id)}
                      className="row-hover flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <MessageStatusPill status={m.status} />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-ink-faint">
                            {channelLabel(m.channel)} · {m.event}
                          </span>
                          <span className="block truncate">{m.subject ?? '—'}</span>
                        </span>
                      </span>
                      <span className="text-xs text-ink-faint">{dateTime(m.sent_at ?? m.created_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {(o.payment_events?.length ?? 0) > 0 && (
            <Card pad={false}>
              <div className="border-b border-line px-4 py-3">
                <h3 className="font-display text-base leading-tight text-ink">Razorpay webhook events</h3>
              </div>
              <div className="divide-y divide-line">
                {o.payment_events.map((e) => (
                  <div key={e.event_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="break-all font-medium">{e.event_type}</span>
                    <span className="flex items-center gap-3">
                      <Pill tone={e.processing_state === 'processed' ? 'success' : e.processing_state === 'error' ? 'danger' : 'neutral'}>
                        {e.processing_state}
                      </Pill>
                      <span className="text-xs text-ink-faint">{dateTime(e.received_at)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Payment" />
            <dl className="space-y-2 text-sm">
              <Row label="Order status" value={<StoreOrderStatusPill status={o.status} />} />
              <Row label="Payment" value={<PaymentStatusPill status={o.payment_status} />} />
              <Row label="Provider" value={o.provider ?? 'razorpay'} />
              <Row label="Paid at" value={o.paid_at ? dateTime(o.paid_at) : '—'} />
              {(o.payment_attempts ?? 0) > 0 && <Row label="Payment attempts" value={String(o.payment_attempts)} />}
              {(o.repay_count ?? 0) > 0 && <Row label="Pay-again used" value={`${o.repay_count} time${o.repay_count === 1 ? '' : 's'}`} />}
              {o.payment_expires_at && o.status === 'pending_payment' && <Row label="Pay by" value={dateTime(o.payment_expires_at)} />}
              {o.customer_cancelled && <Row label="Cancelled by" value="The customer" />}
              {o.cancel_reason && <Row label="Cancel reason" value={<span className="break-words">{o.cancel_reason}</span>} />}
              {o.paid_with && <Row label="Paid with" value={o.paid_with.label} />}
              <Row label="Razorpay order" value={<Mono>{o.razorpay_order_id ?? '—'}</Mono>} />
              <Row label="Razorpay payment" value={<Mono>{o.razorpay_payment_id ?? '—'}</Mono>} />
            </dl>
          </Card>

          {canOrders && <ParcelDesk order={o} onChanged={done} onReload={reload} />}

          <ShipmentCard
            o={o}
            actions={actions}
            canOrders={canOrders}
            busy={busy}
            refreshing={runner.busy === 'refresh'}
            onRefresh={() =>
              void runner.run('refresh', () => storeApi.orders.refreshTracking(id), {
                success: (next) => {
                  const n = next.refresh?.scans ?? 0;
                  return n > 0 ? `${n} new scan${n === 1 ? '' : 's'} from the courier.` : 'The courier has nothing new.';
                },
                onSuccess: done,
              })
            }
            onLabel={openCourierLabel}
          />

          {o.settlement && (
            <Card>
              <CardHeader title="Razorpay settlement" action={<Pill tone={settlementTone(o.settlement.match_state)}>{settlementLabel(o.settlement.match_state)}</Pill>} />
              <dl className="space-y-2 text-sm">
                <Row label="Settlement" value={<Link className="text-gold-ink hover:underline" to="/store/settlements"><Mono>{o.settlement.settlement_id}</Mono></Link>} />
                <Row label="UTR" value={<Mono>{o.settlement.utr ?? '—'}</Mono>} />
                <Row label="Settled" value={o.settlement.settled_at ? dateTime(o.settlement.settled_at) : '—'} />
                <Row label="Razorpay fee" value={formatPaise(o.settlement.fee_paise)} />
                <Row label="Tax on fee" value={formatPaise(o.settlement.tax_paise)} />
                {o.settlement.refunds.length > 0 && <Row label="Refund lines" value={String(o.settlement.refunds.length)} />}
              </dl>
            </Card>
          )}

          <Card>
            <CardHeader
              title="GST invoice"
              action={invoice ? <InvoiceStatePill status={invoice.status} /> : undefined}
            />
            {docs.isLoading ? (
              <p className="text-sm text-ink-faint">Loading…</p>
            ) : docs.isError && !docs.data ? (
              <div className="text-sm">
                <p className="text-danger">{errorMessage(docs.error)}</p>
                <Button variant="secondary" className="mt-2 h-8" onClick={() => docs.refetch()}>
                  Retry
                </Button>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                {invoice?.status === 'issued' && (
                  <dl className="space-y-2">
                    <Row label="Number" value={<Mono>{invoice.number}</Mono>} />
                    <Row label="Issued" value={invoice.issued_at ? dateTime(invoice.issued_at) : '—'} />
                    {invoice.credit_notes > 0 && <Row label="Credit notes" value={String(invoice.credit_notes)} />}
                  </dl>
                )}
                {invoice?.status === 'issued' && canOrders && o.customer_email && !o.customer_email.endsWith('@invalid') && (
                  <Button variant="secondary" className="h-8" disabled={busy} onClick={() => { runner.clearError(); setDialog('email'); }}>
                    <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Email the invoice link again
                  </Button>
                )}
                {invoice?.status !== 'issued' && blockers.length === 0 && (
                  <p className="text-ink-faint">
                    {o.is_replacement
                      ? 'A replacement order is covered by the original invoice.'
                      : o.status === 'confirmed' || o.status === 'paid' || o.status === 'created' || o.status === 'pending_payment'
                        ? 'An invoice is issued when the order is packed.'
                        : 'No invoice has been issued.'}
                  </p>
                )}
                {blockers.length > 0 && invoice?.status !== 'issued' && (
                  <div>
                    <p className="mb-1 font-medium text-danger">Stopped by:</p>
                    <ul className="space-y-1">
                      {blockers.map((b, i) => {
                        const fix = fixLinkFor(b);
                        return (
                          <li key={`${b.field}-${i}`} className="break-words">
                            {b.label}
                            {b.problem && <span className="text-ink-faint"> · {b.problem}</span>}
                            {fix && can(fix.cap) && (
                              <>
                                {' '}
                                <Link to={fix.to} className="text-xs font-medium text-gold-ink underline">
                                  {fix.label}
                                </Link>
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {(docs.data?.documents?.length ?? 0) > 0 && (
                  <ul className="space-y-2 border-t border-line pt-3">
                    {docs.data?.documents.map((d) => (
                      <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <span className="block font-medium tnum">{d.number}</span>
                          <span className="block text-xs text-ink-faint">
                            {d.kind === 'credit_note' ? 'Credit note' : 'Invoice'} · {formatPaise(d.total_paise)} · {dateTime(d.issued_at)}
                          </span>
                          {d.reason && <span className="block break-words text-xs text-ink-faint">{d.reason}</span>}
                        </span>
                        <DocumentButton docId={d.id} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Customer & shipping" />
            <div className="space-y-1 text-sm">
              {o.customer_id && (
                <Link className="text-gold-ink hover:underline" to={`/store/customers/${o.customer_id}`}>
                  {o.customer_name ?? 'Customer'}
                </Link>
              )}
              <div className="break-all text-ink-faint">{o.customer_email}</div>
              <div className="mt-2 break-words border-t border-line pt-2 text-ink-muted">
                <div className="font-medium text-ink">{o.shipping_address?.name}</div>
                <div>{o.shipping_address?.phone}</div>
                <div>{o.shipping_address?.line1}</div>
                {o.shipping_address?.line2 && <div>{o.shipping_address.line2}</div>}
                <div>
                  {o.shipping_address?.city}, {o.shipping_address?.state} {o.shipping_address?.pincode}
                </div>
              </div>
            </div>
          </Card>

          {o.customer_note && (
            <Card>
              <CardHeader title="Note from the customer" subtitle="Typed at checkout. It is on the packing slip, not on the invoice." />
              <p className="whitespace-pre-wrap break-words text-sm text-ink">{o.customer_note}</p>
            </Card>
          )}

          {o.notes && (
            <Card>
              <CardHeader title="Internal notes" />
              <p className="whitespace-pre-wrap break-words text-sm text-ink-muted">{o.notes}</p>
            </Card>
          )}
        </div>
      </div>

      {/* ---------------- dialogs ---------------- */}
      {dialog === 'ship' && (
        <ShipDialog
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={(body) =>
            void runner.run('ship', () => storeApi.orders.ship(id, body), {
              inline: true,
              checkFirst: true,
              success: 'Shipped. The customer has been told.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'deliver' && (
        <DeliverDialog
          order={o}
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={() =>
            void runner.run('deliver', () => storeApi.orders.deliver(id), {
              inline: true,
              success: 'Marked delivered. The customer has been told.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'book' && (
        <BookCourierDialog
          order={o}
          provider={courier.data?.provider ?? ''}
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={(w) =>
            void runner.run('book', () => storeApi.orders.bookCourier(id, w), {
              inline: true,
              checkFirst: true,
              success: (next) =>
                next.booking && next.booking.state !== 'booked'
                  ? 'The parcel is booked and shipped, but the last steps are not finished. Resume the booking.'
                  : 'Courier booked. The order is shipped.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'cancelbook' && (
        <CancelBookingDialog
          order={o}
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={(reason) =>
            void runner.run('cancelbook', () => storeApi.orders.cancelBooking(id, reason), {
              inline: true,
              checkFirst: true,
              success: 'Booking cancelled. The order is back to packed.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'cancel' && (
        <CancelDialog
          order={o}
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={(reason, confirmedRefund) =>
            void runner.run(
              'cancel',
              async () => {
                // A cancel refunds whatever is left when it runs. Read the order again and send only if
                // that is still the figure that was confirmed.
                const fresh = await readAgain(() => order.refetch());
                assertSameAmount(confirmedRefund, cancelImpact(fresh).refund_paise);
                return storeApi.orders.cancel(id, reason);
              },
              {
                inline: true,
                checkFirst: true,
                success: (next) =>
                  next.cancel_requested ? 'Cancelling: waiting for Razorpay to confirm the refund.' : 'Order cancelled.',
                onSuccess: done,
              },
            )
          }
        />
      )}
      {dialog === 'refund' && (
        <RefundDialog
          order={o}
          busy={busy}
          error={runner.error}
          locked={refundUnsure}
          onClose={close}
          onSubmit={(body, fingerprint) => {
            const key = keys.current.keyFor(fingerprint);
            // The amount on the confirmation goes along: if another refund landed since, the server answers 409
            // and refunds nothing.
            void runner.run('refund', () => storeApi.orders.refund(id, { ...body, expected_amount_paise: body.amount_paise }, key), {
              inline: true,
              checkFirst: true,
              success: `Refund of ${formatPaise(body.amount_paise)} started with Razorpay.`,
              onSuccess: (next) => {
                keys.current.settle();
                done(next);
              },
              onError: (e) => {
                const failure = failureOf(e);
                keys.current.settle(failure);
                // A plain Error is our own "nothing was sent"; every other failure with a held key is a
                // refund that may or may not have happened.
                if (e instanceof HttpError && shouldKeepKey(failure)) setRefundUnsure(true);
              },
            });
          }}
        />
      )}
      <ResumeRefundDialog
        order={o}
        open={dialog === 'resume' && !!pending}
        amountPaise={pending?.amount_paise ?? 0}
        busy={busy}
        error={runner.error}
        onClose={close}
        onConfirm={() =>
          // No key: the server finds the waiting refund itself and finishes that one.
          void runner.run(
            'resume',
            () =>
              storeApi.orders.refund(id, {
                amount_paise: pending?.amount_paise,
                reason: pending?.reason ?? undefined,
                // The amount the person saw on the confirmation.
                expected_amount_paise: pending?.amount_paise,
              }),
            { inline: true, checkFirst: true, success: 'Refund resumed.', onSuccess: done },
          )
        }
      />
      {dialog === 'returned' && (
        <MarkReturnedDialog
          order={o}
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={(restock) =>
            void runner.run('returned', () => storeApi.orders.markReturned(id, restock), {
              inline: true,
              checkFirst: true,
              success: restock ? 'Marked returned and restocked.' : 'Marked returned.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'resolve' && (
        <ResolveDialog
          order={o}
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={(note) =>
            void runner.run('resolve', () => storeApi.orders.resolveReconciliation(id, note), {
              inline: true,
              success: 'Marked as reviewed.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'invoice' && (
        <InvoiceDialog
          order={o}
          blockers={blockers}
          needsState={needsStateCode(blockers)}
          busy={busy}
          error={runner.error}
          onClose={close}
          onSubmit={(state) =>
            void runner.run('invoice', () => storeApi.orders.issueInvoice(id, state), {
              inline: true,
              checkFirst: true,
              success: (r) => (r.status === 'exists' ? `Invoice ${r.number} already existed.` : `Invoice ${r.number} issued.`),
              onSuccess: () => {
                void docs.refetch();
                void qc.invalidateQueries({ queryKey: ['store', 'invoices'] });
                void qc.invalidateQueries({ queryKey: ['store', 'attention'] });
                void order.refetch();
                close();
              },
            })
          }
        />
      )}

      <ConfirmDialog
        open={dialog === 'email'}
        title="Email the invoice link again"
        confirmLabel="Send the email"
        onClose={close}
        onConfirm={() =>
          void runner.run('email', () => storeApi.orders.emailInvoice(id), {
            inline: true,
            checkFirst: true,
            onSuccess: (r) => {
              const skipped = r.messages.length > 0 && r.messages.every((m) => m.status === 'skipped');
              if (skipped) toast.info('Email is not set up on the server, so nothing was sent. See the setup checklist.');
              else toast.success('Queued. The customer gets a fresh link that lasts 7 days.');
              void order.refetch();
              close();
            },
          })
        }
        busy={runner.busy === 'email'}
        error={runner.error}
        facts={[
          { label: 'Order', value: o.code },
          { label: 'Invoice', value: invoice?.number ?? '—' },
          { label: 'To', value: <span className="break-all">{o.customer_email ?? '—'}</span> },
        ]}
      >
        <p>The customer gets an email with a new link to the printable invoice. Earlier links keep working until they expire. You can send it five times an hour for one order.</p>
      </ConfirmDialog>

      <MessageDetailModal messageId={openMessage} canResend={canOrders} onClose={() => setOpenMessage(null)} />
    </div>
  );
}

function StoreStepper({ current, cancelling }: { current: StoreOrderStatus; cancelling: boolean }) {
  if (isStoreTerminal(current) && current !== 'delivered') {
    return (
      <div className="flex items-center gap-2">
        <StoreOrderStatusPill status={current} />
        <span className="text-xs text-ink-faint">This order has ended off the usual path.</span>
      </div>
    );
  }
  const idx = STORE_ORDER_FLOW.indexOf(current);
  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-0 sm:overflow-x-auto sm:pb-1">
        {STORE_ORDER_FLOW.map((s, i) => {
          const done = i < idx;
          const active = i === idx;
          return (
            <div key={s} className="flex items-center">
              <div className="flex items-center gap-2 sm:flex-col sm:gap-1 sm:px-1">
                <span
                  className={clsx(
                    'tnum grid h-7 w-7 place-items-center rounded-full text-xs font-semibold',
                    active && (cancelling ? 'bg-warning/30 text-ink' : 'bg-yellow text-ink'),
                    done && 'bg-success/20 text-success',
                    !active && !done && 'bg-surface text-ink-faint',
                  )}
                >
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={2} /> : i + 1}
                </span>
                <span className={clsx('whitespace-nowrap text-[11px] capitalize', active ? 'font-semibold text-ink' : 'text-ink-faint')}>
                  {s.replace(/_/g, ' ')}
                </span>
              </div>
              {i < STORE_ORDER_FLOW.length - 1 && <span className={clsx('mx-1 hidden h-px sm:block sm:w-10', i < idx ? 'bg-success' : 'bg-line')} />}
            </div>
          );
        })}
      </div>
      {cancelling && <p className="mt-1 text-xs text-warning">Cancelling: waiting for the refund to finish.</p>}
    </div>
  );
}

function TotalRow({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex items-center justify-between gap-3 text-ink-faint">
      <span className="min-w-0 break-words">{label}</span>
      <span className="tnum shrink-0">{formatPaise(paise)}</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{value}</dd>
    </div>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="tnum break-all text-xs">{children}</span>;
}
