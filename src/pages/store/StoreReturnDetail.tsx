import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, IndianRupee, PackageCheck, Repeat2, X } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { newIdempotencyKey } from '@/api/http';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, Field, LoadingState } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { ReturnKindPill, ReturnStatusPill, RefundStatusPill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Facts, Notice } from '@/components/store/ConfirmDialog';
import { ReturnPhotos } from '@/components/store/ReturnPhotos';
import { Timeline } from '@/components/store/Timeline';
import { dateTime, formatPaise } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { refundableBalance } from '@/lib/money';
import { useActionRunner } from '@/lib/useActionRunner';
import { createKeyHolder, shouldKeepKey } from '@/lib/idempotency';
import { assertSameAmount, readAgain } from '@/lib/confirmAmount';
import { unconfirmedRefund } from '@/lib/storeOrderLifecycle';
import { HttpError } from '@/api/httpError';
import {
  availableReturnActions,
  checkSelection,
  estimateRefund,
  exactReturnRefund,
  reasonLabel,
  remainingQty,
  totalRemaining,
} from '@/lib/storeReturns';
import type { Selection } from '@/lib/storeReturns';
import { useAuth } from '@/auth/AuthContext';
import type { StoreOrderAdmin, StoreReturnAdmin } from '@/api/types';

type Dialog = null | 'approve' | 'reject' | 'received' | 'refund' | 'replace';

export function StoreReturnDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { can } = useAuth();
  const canAct = can('store_orders_manage');

  const ret = useQuery({
    queryKey: ['store', 'return', id],
    queryFn: () => storeApi.returns.get(id),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const orderId = ret.data?.order_id;
  // The order tells us whether shipping was already refunded, and who the customer is.
  const order = useQuery({
    queryKey: ['store', 'order', orderId],
    queryFn: () => storeApi.orders.get(orderId as string),
    enabled: !!orderId,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const [dialog, setDialog] = useState<Dialog>(null);
  const runner = useActionRunner(() => {
    void ret.refetch();
    void order.refetch();
  });
  const keys = useRef(createKeyHolder(newIdempotencyKey));
  // True after a refund attempt whose outcome is unknown: no new refund until the window is closed and the lists checked.
  const [refundUnsure, setRefundUnsure] = useState(false);

  function close() {
    setDialog(null);
    setRefundUnsure(false);
    runner.clearError();
  }
  function done(next: StoreReturnAdmin) {
    qc.setQueryData(['store', 'return', id], next);
    void qc.invalidateQueries({ queryKey: ['store', 'returns'] });
    void qc.invalidateQueries({ queryKey: ['store', 'order', next.order_id] });
    void qc.invalidateQueries({ queryKey: ['store', 'orders'] });
    void qc.invalidateQueries({ queryKey: ['store', 'attention'] });
    close();
  }

  const r = ret.data;
  // A refund the server asked Razorpay for and never heard back on. Until it is resumed from the order page
  // (which finishes that same refund), another refund here could pay the same goods out twice.
  const waiting = unconfirmedRefund(order.data?.refund_events);
  const actions = useMemo(() => {
    if (!r) return null;
    const base = availableReturnActions(r);
    if (waiting && base.refund.allowed) {
      base.refund = {
        allowed: false,
        why: 'A refund on this order is waiting for Razorpay\'s answer. Resume it from the order page first.',
      };
    }
    return base;
  }, [r, waiting]);

  // When a reload shows the action is no longer possible, the dialog goes away rather than staying open
  // on a button the server would refuse (or accept with different figures).
  const busyNow = runner.isBusy;
  useEffect(() => {
    if (!actions || busyNow || dialog === null) return;
    const gone =
      (dialog === 'approve' && !actions.approve.allowed) ||
      (dialog === 'reject' && !actions.reject.allowed) ||
      (dialog === 'received' && !actions.received.allowed) ||
      (dialog === 'refund' && !actions.refund.allowed) ||
      (dialog === 'replace' && !actions.replace.allowed);
    if (gone) {
      setDialog(null);
      setRefundUnsure(false);
      runner.clearError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, dialog, busyNow]);

  if (ret.isLoading) return <LoadingState />;
  if (ret.isError && !r) return <ErrorState message={errorMessage(ret.error)} onRetry={() => ret.refetch()} />;
  if (!r || !actions) return <LoadingState />;

  const o = r.order;
  const customer = o?.customer_name || order.data?.customer_name || 'the customer';
  const email = o?.customer_email || order.data?.customer_email || '';
  const who = email ? `${customer} (${email})` : customer;
  const unitsLeft = totalRemaining(r.lines);

  return (
    <div>
      <PageHeader
        eyebrow={`Asked ${dateTime(r.created_at)}`}
        title={`${r.kind === 'replacement' ? 'Replacement' : 'Return'} ${r.code}`}
        description={`Order ${r.order_code} · ${customer}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => navigate('/store/returns')}>
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              All requests
            </Button>
            {canAct && actions.approve.allowed && (
              <Button disabled={runner.isBusy} onClick={() => setDialog('approve')}>
                <Check className="h-4 w-4" strokeWidth={1.5} />
                Approve
              </Button>
            )}
            {canAct && actions.received.allowed && (
              <Button variant="secondary" disabled={runner.isBusy} onClick={() => setDialog('received')}>
                <PackageCheck className="h-4 w-4" strokeWidth={1.5} />
                Goods received
              </Button>
            )}
            {canAct && actions.refund.allowed && (
              <Button variant="secondary" disabled={runner.isBusy} onClick={() => setDialog('refund')}>
                <IndianRupee className="h-4 w-4" strokeWidth={1.5} />
                Refund
              </Button>
            )}
            {canAct && actions.replace.allowed && (
              <Button variant="secondary" disabled={runner.isBusy} onClick={() => setDialog('replace')}>
                <Repeat2 className="h-4 w-4" strokeWidth={1.5} />
                Replace
              </Button>
            )}
            {canAct && actions.reject.allowed && (
              <Button variant="danger" disabled={runner.isBusy} onClick={() => setDialog('reject')}>
                <X className="h-4 w-4" strokeWidth={1.5} />
                Reject
              </Button>
            )}
          </div>
        }
      />

      {ret.isError && (
        <Notice tone="danger" className="mb-3">
          The latest refresh failed. What you see may be out of date.
        </Notice>
      )}
      {o?.dispute_open && (
        <Notice tone="danger" className="mb-3">
          A payment dispute is open on this order. Refunds are blocked until it is settled.
        </Notice>
      )}
      {waiting && (
        <Notice className="mb-3">
          <span className="font-semibold">A refund of {formatPaise(waiting.amount_paise)} on this order is waiting for Razorpay's answer.</span>{' '}
          No new refund can start until it is finished.{' '}
          <Link className="underline" to={`/store/orders/${r.order_id}`}>
            Open the order and use Resume refund
          </Link>
          .
        </Notice>
      )}
      {r.refund_pending_paise > 0 && (
        <Notice tone="info" className="mb-3">
          {formatPaise(r.refund_pending_paise)} is with Razorpay and not confirmed yet. It is counted as refunded
          for now; a failed refund gives its units back.
        </Notice>
      )}
      {r.status === 'rejected' && r.rejection_reason && (
        <Notice tone="danger" className="mb-3">
          Rejected: {r.rejection_reason}
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader
              title="The request"
              action={
                <span className="flex items-center gap-2">
                  <ReturnKindPill kind={r.kind} />
                  <ReturnStatusPill status={r.status} />
                </span>
              }
            />
            <dl className="space-y-2 text-sm">
              <Row label="Reason" value={reasonLabel(r.reason)} />
              <Row label="Customer's note" value={r.note ? <span className="whitespace-pre-wrap break-words">{r.note}</span> : '—'} />
              {r.admin_note && <Row label="Staff note" value={<span className="whitespace-pre-wrap break-words">{r.admin_note}</span>} />}
              {(r.pickup_courier || r.pickup_awb) && (
                <Row label="Pickup" value={[r.pickup_courier, r.pickup_awb].filter(Boolean).join(' · ')} />
              )}
              {r.received_at && (
                <Row label="Received" value={`${dateTime(r.received_at)}${r.restock ? ' · put back on the shelf' : ' · not restocked'}`} />
              )}
            </dl>
          </Card>

          <Card pad={false}>
            <div className="border-b border-line px-4 py-3">
              <h3 className="font-display text-base leading-tight text-ink">Items</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface/60">
                    <th className="th">Item</th>
                    <th className="th text-right">Asked</th>
                    <th className="th text-right">Refunded</th>
                    <th className="th text-right">Replaced</th>
                    <th className="th text-right">Left</th>
                    <th className="th text-right">Refund if all left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.lines.map((l) => {
                    const p = r.refund_preview?.find((x) => x.sku_id === l.sku_id);
                    return (
                      <tr key={l.sku_id}>
                        <td className="td min-w-[10rem] break-words font-medium">{l.name}</td>
                        <td className="td text-right tnum">{l.qty}</td>
                        <td className="td text-right tnum">{l.refunded_qty}</td>
                        <td className="td text-right tnum">{l.replaced_qty}</td>
                        <td className="td text-right tnum font-semibold">{remainingQty(l)}</td>
                        <td className="td text-right tnum">{p ? formatPaise(p.refund_if_all_remaining_paise) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader title="Customer photos" subtitle={`${r.photo_count} sent`} />
            <ReturnPhotos
              urls={r.photo_urls ?? []}
              expected={r.photo_count}
              loadedAt={ret.dataUpdatedAt}
              refreshing={ret.isFetching}
              onRefresh={() => void ret.refetch()}
            />
          </Card>

          {(r.refunds?.length ?? 0) > 0 && (
            <Card pad={false}>
              <div className="border-b border-line px-4 py-3">
                <h3 className="font-display text-base leading-tight text-ink">Refunds</h3>
              </div>
              <div className="divide-y divide-line">
                {r.refunds?.map((x) => (
                  <div key={x.idem_key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="flex items-center gap-2">
                      <RefundStatusPill status={x.status} />
                      <span className="text-xs text-ink-faint">{dateTime(x.at)}</span>
                    </span>
                    <span className="text-right">
                      <span className="tnum font-medium">{formatPaise(x.amount_paise)}</span>
                      {x.shipping_paise > 0 && (
                        <span className="block text-xs text-ink-faint">includes {formatPaise(x.shipping_paise)} shipping</span>
                      )}
                      {x.status === 'failed' && (
                        <span className="block text-xs text-danger">It failed. The units were given back; you can refund again.</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Order" />
            <dl className="space-y-2 text-sm">
              <Row label="Order" value={<Link className="text-gold-ink hover:underline tnum" to={`/store/orders/${r.order_id}`}>{r.order_code}</Link>} />
              <Row label="Customer" value={<span className="break-words">{customer}</span>} />
              {email && <Row label="Email" value={<span className="break-all">{email}</span>} />}
              {o && <Row label="Order total" value={formatPaise(o.total_paise)} />}
              {o && <Row label="Shipping paid" value={formatPaise(o.shipping_fee_paise)} />}
              {o && <Row label="Refunded so far" value={formatPaise(o.refund_total_paise)} />}
              {o && o.refund_pending_paise > 0 && <Row label="Refund pending" value={formatPaise(o.refund_pending_paise)} />}
              {r.replacement_order_code && (
                <Row
                  label="Replacement order"
                  value={
                    r.replacement_order_id ? (
                      <Link className="text-gold-ink hover:underline tnum" to={`/store/orders/${r.replacement_order_id}`}>
                        {r.replacement_order_code}
                      </Link>
                    ) : (
                      r.replacement_order_code
                    )
                  }
                />
              )}
            </dl>
          </Card>

          <Card>
            <CardHeader title="History" />
            <Timeline
              items={(r.history?.length ? r.history : r.timeline.map((t) => ({ ...t, by: null, note: null }))).map((h, i) => ({
                key: `${h.status}-${h.at}-${i}`,
                at: h.at,
                title: <span className="capitalize">{h.status.replace(/_/g, ' ')}</span>,
                detail: [h.by ? `by ${h.by}` : null, h.note].filter(Boolean).join(': ') || undefined,
              }))}
            />
          </Card>
        </div>
      </div>

      {/* ---------------- dialogs ---------------- */}
      {dialog === 'approve' && (
        <ApproveDialog
          ret={r}
          who={who}
          busy={runner.isBusy}
          error={runner.error}
          onClose={close}
          onSubmit={(body) =>
            void runner.run('approve', () => storeApi.returns.approve(r.id, body), {
              inline: true,
              success: 'Approved. The customer has been told.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'reject' && (
        <RejectDialog
          ret={r}
          who={who}
          busy={runner.isBusy}
          error={runner.error}
          onClose={close}
          onSubmit={(reason) =>
            void runner.run('reject', () => storeApi.returns.reject(r.id, reason), {
              inline: true,
              success: 'Rejected. The customer has been told.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'received' && (
        <ReceivedDialog
          ret={r}
          busy={runner.isBusy}
          error={runner.error}
          onClose={close}
          onSubmit={(body) =>
            void runner.run('received', () => storeApi.returns.received(r.id, body), {
              inline: true,
              success: body.restock ? 'Marked received and put back on the shelf.' : 'Marked received.',
              onSuccess: done,
            })
          }
        />
      )}
      {dialog === 'refund' && (
        <RefundDialog
          ret={r}
          who={who}
          orderFull={order.data}
          shippingRefunded={!!order.data?.return_shipping_refunded}
          orderLoaded={!order.isLoading}
          busy={runner.isBusy}
          error={runner.error}
          locked={refundUnsure}
          onClose={close}
          onSubmit={(body, fingerprint, expected, exactFigure) => {
            const key = keys.current.keyFor(fingerprint);
            void runner.run('refund', async () => {
              // The server prices a return refund from the order's discounts and from the refunds already
              // made. Read both again and send only if the figure confirmed is still the figure it will use.
              const [freshRet, freshOrder] = await Promise.all([
                readAgain(() => ret.refetch()),
                readAgain(() => order.refetch()),
              ]);
              if (unconfirmedRefund(freshOrder.refund_events)) {
                throw new HttpError(409, 'A refund on this order is waiting for Razorpay\'s answer. Resume it from the order page first.');
              }
              const picked = Object.fromEntries(body.lines.map((l) => [l.sku_id, l.qty]));
              const still = checkSelection(freshRet.lines, picked);
              if (!still.ok) throw new HttpError(409, still.error ?? 'Those units are no longer available to refund.');
              const now = exactReturnRefund({
                lines: freshRet.lines,
                selection: picked,
                includeShipping: body.include_shipping,
                order: freshOrder,
                refundableBalancePaise: refundableBalance(freshOrder),
              });
              if (exactFigure) {
                if (!now) throw new Error('Could not work the refund out again just before sending. Nothing was sent. Try again.');
                assertSameAmount(expected, now.total_paise);
                if (now.over_balance) {
                  throw new HttpError(409, `That is more than is still refundable on the order (${formatPaise(refundableBalance(freshOrder))}).`);
                }
              }
              return storeApi.returns.refund(r.id, body, key);
            }, {
              inline: true,
              checkFirst: true,
              success: (next) => {
                const last = next.refunds?.[next.refunds.length - 1];
                return `Refund of ${formatPaise(last?.amount_paise ?? expected)} started with Razorpay.`;
              },
              onSuccess: (next) => {
                keys.current.settle();
                done(next);
              },
              onError: (e) => {
                const status = e instanceof HttpError ? e.status : 0;
                const failure = { status, message: errorMessage(e) };
                keys.current.settle(failure);
                // Our own refusals (409, plain Error) sent nothing. Any other failure with a held key may have moved money.
                if (e instanceof HttpError && shouldKeepKey(failure)) setRefundUnsure(true);
              },
            });
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === 'replace'}
        title="Send a replacement"
        confirmLabel="Create replacement order"
        onClose={close}
        onConfirm={() =>
          void runner.run('replace', () => storeApi.returns.replace(r.id), {
            inline: true,
            checkFirst: true,
            success: 'Replacement order created. It is waiting to be packed.',
            onSuccess: done,
          })
        }
        busy={runner.isBusy}
        error={runner.error}
        facts={[
          { label: 'Customer', value: who },
          { label: 'Return', value: r.code },
          {
            label: 'Units to send',
            value: (
              <ul className="space-y-0.5">
                {r.lines
                  .filter((l) => remainingQty(l) > 0)
                  .map((l) => (
                    <li key={l.sku_id} className="break-words">
                      {remainingQty(l)} × {l.name}
                    </li>
                  ))}
              </ul>
            ),
          },
        ]}
      >
        <p>
          This creates a free order that is already paid, for the {unitsLeft} unit{unitsLeft === 1 ? '' : 's'} not
          refunded. It appears in the order list to be packed and shipped. It cannot be undone.
        </p>
        <p>Asking again returns the same replacement order, never a second one.</p>
      </ConfirmDialog>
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

// ---------------------------------------------------------------------------

function ApproveDialog({
  ret,
  who,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  ret: StoreReturnAdmin;
  who: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (body: { note?: string; pickup_courier?: string; pickup_awb?: string }) => void;
}) {
  const [note, setNote] = useState('');
  const [courier, setCourier] = useState('');
  const [awb, setAwb] = useState('');
  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={busy ? () => undefined : onClose}
      title={`Approve ${ret.code}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              onSubmit({
                note: note.trim() || undefined,
                pickup_courier: courier.trim() || undefined,
                pickup_awb: awb.trim() || undefined,
              })
            }
          >
            Approve request
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-muted">
          {who} is told the request is approved. Approving does not refund anything: refund or replace after.
        </p>
        <Field label="Note to the customer (optional)">
          <textarea className="input h-20 py-2" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pickup courier">
            <input className="input" maxLength={100} value={courier} onChange={(e) => setCourier(e.target.value)} />
          </Field>
          <Field label="Pickup AWB">
            <input className="input" maxLength={100} value={awb} onChange={(e) => setAwb(e.target.value)} />
          </Field>
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}

function RejectDialog({
  ret,
  who,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  ret: StoreReturnAdmin;
  who: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();
  const valid = trimmed.length >= 3 && trimmed.length <= 500;
  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={busy ? () => undefined : onClose}
      title={`Reject ${ret.code}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Keep request
          </Button>
          <Button variant="danger" disabled={busy || !valid} onClick={() => onSubmit(trimmed)}>
            Reject request
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-muted">
          {who} is told it was rejected, with your reason. The units become available to ask for again. This cannot
          be undone.
        </p>
        <Field label="Reason (the customer sees this)" required hint={`${trimmed.length} / 500 · at least 3 characters`}>
          <textarea className="input h-24 py-2" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}

function ReceivedDialog({
  ret,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  ret: StoreReturnAdmin;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (body: { restock: boolean; note?: string }) => void;
}) {
  // Off by default: damaged, leaking or expired goods must not go back on the shelf.
  const [restock, setRestock] = useState(false);
  const [note, setNote] = useState('');
  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={busy ? () => undefined : onClose}
      title={`Goods received for ${ret.code}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => onSubmit({ restock, note: note.trim() || undefined })}>
            Mark received
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
          <span>
            Put the units back on the shelf to sell again
            <span className="block text-xs text-ink-faint">
              Leave this off for damaged, leaking or expired goods. It happens once and cannot be repeated.
            </span>
          </span>
        </label>
        {restock && (ret.reason === 'damaged' || ret.reason === 'leaking' || ret.reason === 'expired' || ret.reason === 'defective') && (
          <Notice>
            The customer's reason was "{reasonLabel(ret.reason)}". Only tick this if the goods are really fit to sell.
          </Notice>
        )}
        <Field label="Note (optional)">
          <textarea className="input h-20 py-2" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------

function RefundDialog({
  ret,
  who,
  orderFull,
  shippingRefunded,
  orderLoaded,
  busy,
  error,
  locked,
  onClose,
  onSubmit,
}: {
  ret: StoreReturnAdmin;
  who: string;
  /** The full order: with it the refund is worked out to the paisa, the way the server does it. */
  orderFull?: StoreOrderAdmin;
  shippingRefunded: boolean;
  orderLoaded: boolean;
  busy: boolean;
  error: string | null;
  /** An earlier attempt has an unknown outcome: sending again is held until this window is closed and reopened. */
  locked?: boolean;
  onClose: () => void;
  onSubmit: (
    body: { lines: { sku_id: string; qty: number }[]; include_shipping: boolean; reason?: string },
    fingerprint: string,
    expectedPaise: number,
    exactFigure: boolean,
  ) => void;
}) {
  const preview = ret.refund_preview ?? [];
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(ret.lines.map((l) => [l.sku_id, String(remainingQty(l))])),
  );
  const [shipping, setShipping] = useState(false);
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form');

  const order = ret.order;
  const shippingFee = order?.shipping_fee_paise ?? 0;
  const shippingBlocked = shippingFee <= 0 || shippingRefunded;
  const balance = orderFull
    ? refundableBalance(orderFull)
    : order
      ? refundableBalance(order)
      : Number.MAX_SAFE_INTEGER;

  const selection: Selection = Object.fromEntries(
    ret.lines.map((l) => [l.sku_id, qty[l.sku_id] === '' ? 0 : Number(qty[l.sku_id])]),
  );
  const check = checkSelection(ret.lines, selection);
  const exactFigure = exactReturnRefund({
    lines: ret.lines,
    selection,
    includeShipping: shipping && !shippingBlocked,
    order: orderFull,
    refundableBalancePaise: balance,
  });
  const est =
    exactFigure ??
    estimateRefund({
      lines: ret.lines,
      preview,
      selection,
      includeShipping: shipping && !shippingBlocked,
      shippingPaise: shippingFee,
      refundableBalancePaise: balance,
    });
  const overBalance = !!exactFigure?.over_balance;
  const reasonOk = reason.length <= 300;
  const canReview = check.ok && reasonOk && est.total_paise >= 100 && !!order && !overBalance;

  const body = {
    lines: check.lines,
    include_shipping: shipping && !shippingBlocked,
    reason: reason.trim() || undefined,
  };
  // The same return, units, shipping choice and reason is the same request, so a retry after a lost answer
  // reuses its key and the server answers with the first refund instead of making a second.
  const fingerprint = JSON.stringify([ret.id, body.lines, body.include_shipping, body.reason ?? '']);
  const amountText = `${est.exact ? '' : 'about '}${formatPaise(est.total_paise)}`;

  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={busy ? () => undefined : onClose}
      title={step === 'form' ? `Refund for ${ret.code}` : 'Confirm the refund'}
      size="md"
      footer={
        step === 'form' ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!canReview} onClick={() => setStep('confirm')}>
              Review refund
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setStep('form')}>
              Back
            </Button>
            <Button
              disabled={busy || !canReview || locked}
              onClick={() => onSubmit(body, fingerprint, est.total_paise, !!exactFigure)}
            >
              Refund {amountText} to {order?.customer_name?.split(' ')[0] ?? 'customer'}
            </Button>
          </>
        )
      }
    >
      {!order ? (
        <Notice tone="danger">The order details did not load, so the refund cannot be worked out. Close this and reload the page.</Notice>
      ) : step === 'form' ? (
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="th">Item</th>
                  <th className="th text-right">Left</th>
                  <th className="th text-right">Refund</th>
                  <th className="th text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ret.lines.map((l) => {
                  const left = remainingQty(l);
                  const n = selection[l.sku_id] ?? 0;
                  const p = preview.find((x) => x.sku_id === l.sku_id);
                  const lineAmount = !p || n <= 0 ? 0 : n === p.remaining_qty ? p.refund_if_all_remaining_paise : n * p.refund_per_unit_paise;
                  return (
                    <tr key={l.sku_id}>
                      <td className="td break-words">{l.name}</td>
                      <td className="td text-right tnum">{left}</td>
                      <td className="td text-right">
                        <input
                          className="input ml-auto h-8 w-20 text-right tnum"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={left}
                          step={1}
                          disabled={left === 0}
                          aria-label={`Units of ${l.name} to refund`}
                          value={qty[l.sku_id] ?? ''}
                          onChange={(e) => setQty((s) => ({ ...s, [l.sku_id]: e.target.value }))}
                        />
                      </td>
                      <td className="td text-right tnum">{formatPaise(lineAmount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!check.ok && <p className="text-xs text-danger">{check.error}</p>}

          <label className={`flex items-start gap-2 text-sm ${shippingBlocked ? 'opacity-60' : ''}`}>
            <input
              type="checkbox"
              className="mt-0.5"
              checked={shipping && !shippingBlocked}
              disabled={shippingBlocked}
              onChange={(e) => setShipping(e.target.checked)}
            />
            <span>
              Also refund the shipping fee ({formatPaise(shippingFee)})
              <span className="block text-xs text-ink-faint">
                {shippingFee <= 0
                  ? 'This order had no shipping fee.'
                  : shippingRefunded
                    ? 'Shipping was already refunded on this order. It can only be refunded once.'
                    : !orderLoaded
                      ? 'Checking whether shipping was already refunded…'
                      : 'Only once per order.'}
              </span>
            </span>
          </label>

          <Field label="Reason (optional)" hint={`${reason.length} / 300`}>
            <textarea className="input h-16 py-2" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>

          <div className="rounded-chip border border-line bg-surface/60 px-3 py-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-ink-faint">Refund total</span>
              <span className="tnum text-base font-semibold">{amountText}</span>
            </div>
            {est.shipping_paise > 0 && (
              <div className="mt-1 text-xs text-ink-faint">
                Goods {formatPaise(est.goods_paise)} + shipping {formatPaise(est.shipping_paise)}
              </div>
            )}
            {overBalance && (
              <div className="mt-1 text-xs text-danger">
                That is more than is still refundable on this order ({formatPaise(balance)}). It cannot be sent.
              </div>
            )}
            {est.capped && !overBalance && (
              <div className="mt-1 text-xs text-warning">
                {exactFigure
                  ? 'Cut down to what the goods are worth after discounts, less refunds already made on this order.'
                  : `Cut down to ${formatPaise(balance)}, the most still refundable on this order.`}
              </div>
            )}
            {!est.exact && !est.capped && (
              <div className="mt-1 text-xs text-ink-faint">
                Each line is worked out after its share of the discounts and rounded down, so the real figure can be a few
                paise lower for part of a line.
              </div>
            )}
          </div>
          {est.total_paise < 100 && check.ok && (
            <p className="text-xs text-danger">These items come to less than ₹1 after discounts, so they cannot be refunded.</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {!canReview && (
            <Notice tone="danger">
              This request changed while the dialog was open: {check.error ?? 'the amount no longer fits.'} Go back to check it.
            </Notice>
          )}
          <Facts
            items={[
              { label: 'Customer', value: who },
              { label: 'Order', value: ret.order_code },
              { label: 'Return', value: ret.code },
              {
                label: 'Items',
                value: (
                  <ul className="space-y-0.5">
                    {check.lines.map((l) => (
                      <li key={l.sku_id} className="break-words">
                        {l.qty} × {ret.lines.find((x) => x.sku_id === l.sku_id)?.name}
                      </li>
                    ))}
                  </ul>
                ),
              },
              ...(body.include_shipping ? [{ label: 'Shipping', value: formatPaise(est.shipping_paise) }] : []),
              { label: 'Amount', value: <span className="text-base font-semibold">{amountText}</span> },
            ]}
          />
          <p className="text-sm text-ink-muted">
            Razorpay sends this to the customer's original payment method. It is asked of Razorpay now and cannot be
            taken back. Pressing the button twice cannot refund twice.
          </p>
          {locked && (
            <Notice tone="danger">
              We could not confirm whether this refund went through. Close this window and look at the Refunds list
              before doing anything else. Opening it again and sending the same refund reuses the same request number,
              so it still cannot pay twice.
            </Notice>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
      )}
      {error && step === 'form' && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </Modal>
  );
}
