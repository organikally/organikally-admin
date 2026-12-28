import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';
import { gramsLabel, weightProblem } from '@/lib/commerce';
import { Modal } from '@/components/ui/Modal';
import { Button, Field } from '@/components/ui/primitives';
import { ConfirmDialog, Facts, Notice } from '@/components/store/ConfirmDialog';
import { formatPaise } from '@/lib/format';
import { parseRupees, paiseToInput, refundableBalance } from '@/lib/money';
import { cancelImpact, invoiceIsLate } from '@/lib/storeOrderLifecycle';
import { isSafeHttpUrl } from '@/lib/openDocument';
import { checkStateCode, fixLinkFor } from '@/lib/invoices';
import type { InvoiceBlocker, StoreOrderAdmin } from '@/api/types';
import { Link } from 'react-router-dom';
import { STORE_ACTION_NOTE } from '@/lib/storeOrderLifecycle';
import { useAuth } from '@/auth/AuthContext';
import { customerLabel } from '@/lib/customerLabel';
import { bookingStepLabel, HAND_COURIERS, OTHER_COURIER, OWN_DELIVERY, providerShort, trackingProblem } from '@/lib/courier';
import { deliveredEarly } from '@/lib/parcel';

interface Common {
  order: StoreOrderAdmin;
  busy: boolean;
  error: string | null;
  onClose: () => void;
}

// ---------------------------------------------------------------------------
// Refund
// ---------------------------------------------------------------------------

export function RefundDialog({
  order,
  busy,
  error,
  locked,
  onClose,
  onSubmit,
}: Common & {
  /** Set after an attempt whose outcome is unknown: the person must close and check before sending again. */
  locked?: boolean;
  onSubmit: (body: { amount_paise: number; reason: string }, fingerprint: string) => void;
}) {
  const left = refundableBalance(order);
  // Starts as the full balance so the common case is one click, but it is an
  // explicit figure: what the confirmation shows is exactly what is asked.
  const [amount, setAmount] = useState(paiseToInput(left));
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form');

  const parsed = parseRupees(amount);
  const trimmedReason = reason.trim();
  let amountError: string | null = null;
  if (!parsed.ok) amountError = parsed.error;
  else if (parsed.paise < 100) amountError = 'The smallest refund Razorpay takes is ₹1.';
  else if (parsed.paise > left) amountError = `That is more than what is left to refund (${formatPaise(left)}).`;
  const reasonError = trimmedReason.length === 0 ? 'Give a reason.' : trimmedReason.length > 300 ? 'Keep it under 300 characters.' : null;
  const valid = parsed.ok && !amountError && !reasonError;
  const paise = parsed.ok ? parsed.paise : 0;
  const isFull = paise === left;

  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={busy ? () => undefined : onClose}
      title={step === 'form' ? 'Refund payment' : 'Confirm the refund'}
      size="sm"
      footer={
        step === 'form' ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!valid} onClick={() => setStep('confirm')}>
              Review refund
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setStep('form')}>
              Back
            </Button>
            <Button
              disabled={busy || !valid || locked}
              onClick={() =>
                onSubmit(
                  { amount_paise: paise, reason: trimmedReason },
                  // The same order, amount and reason is the same request, so a retry after a lost answer
                  // reuses its key and Razorpay answers with the first refund instead of making a second.
                  JSON.stringify([order.id, paise, trimmedReason]),
                )
              }
            >
              Refund {formatPaise(paise)}
            </Button>
          </>
        )
      }
    >
      {step === 'form' ? (
        <div className="space-y-3">
          <Facts
            items={[
              { label: 'Paid by customer', value: formatPaise(order.total_paise) },
              { label: 'Already refunded', value: formatPaise(order.refund_total_paise) },
              ...((order.refund_pending_paise ?? 0) > 0
                ? [{ label: 'Refund pending', value: formatPaise(order.refund_pending_paise ?? 0) }]
                : []),
              { label: 'Still refundable', value: <span className="font-semibold">{formatPaise(left)}</span> },
            ]}
          />
          <Field label="Amount to refund (₹)" required>
            <input
              className="input tnum"
              inputMode="decimal"
              value={amount}
              aria-invalid={!!amountError}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          {amountError && <p className="-mt-2 text-xs text-danger">{amountError}</p>}
          <Field label="Reason" required>
            <textarea className="input h-20 py-2" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {reason.length > 0 && reasonError && <p className="-mt-2 text-xs text-danger">{reasonError}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {!valid && (
            <Notice tone="danger">
              The order changed while this was open: {amountError ?? reasonError}
            </Notice>
          )}
          <Facts
            items={[
              { label: 'Customer', value: customerLabel(order) },
              { label: 'Order', value: order.code },
              { label: 'Refund amount', value: <span className="text-base font-semibold">{formatPaise(paise)}</span> },
              { label: 'Left after this', value: formatPaise(Math.max(0, left - paise)) },
              { label: 'Reason', value: <span className="whitespace-pre-wrap">{trimmedReason}</span> },
            ]}
          />
          <p className="text-sm text-ink-muted">
            {isFull ? 'This is everything still refundable on the order. ' : 'This is a part refund. '}
            Razorpay sends the money to the customer's original payment method. It is asked of Razorpay now and cannot be
            taken back. Pressing the button twice cannot refund twice.
          </p>
          {locked && (
            <Notice tone="danger">
              We could not confirm whether this refund went through. Close this window and look at the Refunds list on
              the order before doing anything else. If the same refund is still wanted, opening this again sends it with
              the same request number, so it still cannot pay twice.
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

/** A refund whose answer from Razorpay was lost. Asking again picks it up; it cannot double. */
export function ResumeRefundDialog({
  order,
  amountPaise,
  open,
  busy,
  error,
  onClose,
  onConfirm,
}: Common & { amountPaise: number; open: boolean; onConfirm: () => void }) {
  return (
    <ConfirmDialog
      open={open}
      title="Resume the refund"
      confirmLabel={`Resume refund of ${formatPaise(amountPaise)}`}
      onClose={onClose}
      onConfirm={onConfirm}
      busy={busy}
      error={error}
      facts={[
        { label: 'Customer', value: customerLabel(order) },
        { label: 'Order', value: order.code },
        { label: 'Amount', value: <span className="font-semibold">{formatPaise(amountPaise)}</span> },
      ]}
    >
      <p>
        This refund was sent to Razorpay but its answer never came back, so we do not know whether it went through. Resuming
        checks with Razorpay and finishes it. It uses the same request, so it can never refund the money twice.
      </p>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Cancel
// ---------------------------------------------------------------------------

export function CancelDialog({
  order,
  busy,
  error,
  onClose,
  onSubmit,
}: Common & {
  /** `confirmedRefundPaise` is the figure on screen: the page checks it still holds before it sends. */
  onSubmit: (reason: string, confirmedRefundPaise: number) => void;
}) {
  const [reason, setReason] = useState('');
  const impact = cancelImpact(order);
  const trimmed = reason.trim();
  const valid = trimmed.length > 0 && trimmed.length <= 300;
  return (
    <ConfirmDialog
      open
      title={impact.paid ? 'Cancel and refund this order' : 'Cancel this order'}
      confirmLabel={impact.paid ? `Cancel and refund ${formatPaise(impact.refund_paise)}` : 'Cancel order'}
      danger
      onClose={onClose}
      onConfirm={() => onSubmit(trimmed, impact.refund_paise)}
      busy={busy}
      error={error}
      disabled={!valid}
      facts={[
        { label: 'Customer', value: customerLabel(order) },
        { label: 'Order', value: `${order.code} · ${formatPaise(order.total_paise)}` },
        ...(impact.paid ? [{ label: 'Refunded to customer', value: <span className="font-semibold">{formatPaise(impact.refund_paise)}</span> }] : []),
      ]}
    >
      {impact.paid ? (
        <>
          <p>
            {order.refund_total_paise > 0
              ? `The rest of the payment (${formatPaise(impact.refund_paise)}) is refunded through Razorpay; ${formatPaise(order.refund_total_paise)} was already refunded.`
              : 'The customer is refunded in full through Razorpay.'}{' '}
            The order keeps its current status, shown as "cancelling",
            until Razorpay confirms the refund; only then does it become cancelled. If the refund fails the order stays
            active and you can try again.
          </p>
          <p>Stock goes back on the shelf, and any coupon and coins are returned.</p>
        </>
      ) : (
        <p>
          The order is cancelled at once. Its stock, coupon and coins are released and the items go back in the customer's
          cart.
        </p>
      )}
      {order.status === 'packed' && (
        <Notice>This order is already packed. Make sure the parcel does not go out.</Notice>
      )}
      {order.payment_status === 'authorized' && (
        <Notice>
          The bank has approved a payment that is not captured yet. If it is captured later, it is refunded automatically.
        </Notice>
      )}
      <Field label="Reason" required>
        <textarea className="input h-20 py-2" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Ship / book courier
// ---------------------------------------------------------------------------

export function ShipDialog({
  busy,
  error,
  onClose,
  onSubmit,
}: Omit<Common, 'order'> & {
  onSubmit: (body: { courier: string; awb: string; tracking_url?: string }) => void;
}) {
  const [choice, setChoice] = useState('');
  const [otherName, setOtherName] = useState('');
  const [awb, setAwb] = useState('');
  const [url, setUrl] = useState('');
  const own = choice === OWN_DELIVERY;
  const courier = choice === OTHER_COURIER ? otherName.trim() : choice;
  const awbBad = choice ? trackingProblem(choice, awb) : null;
  const urlTrim = url.trim();
  const urlBad = urlTrim !== '' && !isSafeHttpUrl(urlTrim);
  const valid = courier.length >= 3 && !awbBad && (own || !urlBad);
  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={busy ? () => undefined : onClose}
      title="Ship order"
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !valid}
            onClick={() =>
              onSubmit({ courier, awb: own ? '' : awb.trim(), tracking_url: own ? undefined : urlTrim || undefined })
            }
          >
            Mark shipped
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Notice tone="info">{STORE_ACTION_NOTE.ship}</Notice>
        <Field label="Courier" required>
          <select className="input" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Choose…</option>
            {HAND_COURIERS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
        {choice === OTHER_COURIER && (
          <Field label="Courier's name" required hint="The customer sees this name.">
            <input className="input" maxLength={100} value={otherName} onChange={(e) => setOtherName(e.target.value)} />
          </Field>
        )}
        {choice !== '' && !own && (
          <>
            <Field
              label="Tracking number"
              required={choice !== OTHER_COURIER}
              hint="From the courier's receipt. It is emailed to the customer."
            >
              <input className="input tnum" maxLength={100} value={awb} onChange={(e) => setAwb(e.target.value)} />
            </Field>
            {awb.trim() !== '' && awbBad && <p className="text-xs text-danger">{awbBad}</p>}
            <Field label="Tracking link" hint="Optional. Must start with https://">
              <input className="input" maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
            </Field>
            {urlBad && <p className="text-xs text-danger">That does not look like a web link.</p>}
          </>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}

export function DeliverDialog({ order, busy, error, onClose, onSubmit }: Common & { onSubmit: () => void }) {
  const early = deliveredEarly(order.shipment.shipped_at);
  return (
    <ConfirmDialog
      open
      title="Mark this order delivered"
      confirmLabel="Yes, it was delivered"
      onClose={onClose}
      onConfirm={onSubmit}
      busy={busy}
      error={error}
      facts={[
        { label: 'Customer', value: customerLabel(order) },
        { label: 'Order', value: `${order.code} · ${formatPaise(order.total_paise)}` },
      ]}
    >
      {early && <Notice tone="warning">{early}</Notice>}
      <p>The customer is emailed at once, and their time to ask for a return starts now. This cannot be undone.</p>
    </ConfirmDialog>
  );
}

export function BookCourierDialog({
  order,
  provider,
  busy,
  error,
  onClose,
  onSubmit,
}: Common & { provider: string; onSubmit: (weightGrams?: number) => void }) {
  // A booking that stopped halfway is finished by the courier that started it, even if another courier is chosen today.
  const resuming = !!order.booking && !!order.can_resume_booking;
  const bk = order.booking ?? null;
  const courierName = resuming && bk ? bk.provider : provider;
  // Once the courier has the order, its weight is fixed: asking for a new one would change nothing.
  const weightFixed = resuming && !!bk && bk.done.includes('create');
  // The server works out a starting weight: pack weights times quantities plus the packaging allowance.
  const suggestion = useQuery({
    queryKey: ['store', 'order', order.id, 'shipping-weight'],
    queryFn: () => storeApi.orders.shippingWeight(order.id),
    staleTime: 0,
    retry: false,
    enabled: !weightFixed,
  });
  const [weight, setWeight] = useState('');
  const [typed, setTyped] = useState(false);
  useEffect(() => {
    if (!typed && suggestion.data) setWeight(String(suggestion.data.suggested_weight_grams));
  }, [suggestion.data, typed]);
  const problem = weightFixed ? null : weightProblem(weight, 50, 30000);
  const w = Number(weight);
  const s = suggestion.data;
  const waiting = !weightFixed && suggestion.isLoading;
  return (
    <ConfirmDialog
      open
      title={resuming ? 'Resume the courier booking' : 'Book a courier pickup'}
      confirmLabel={resuming ? 'Resume booking' : 'Book courier and ship'}
      onClose={onClose}
      onConfirm={() => onSubmit(weightFixed ? undefined : w)}
      busy={busy}
      error={error}
      disabled={!!problem || waiting}
      facts={[
        { label: 'Courier service', value: providerShort(courierName) },
        { label: 'Order', value: order.code },
        { label: 'Deliver to', value: `${order.shipping_address?.city ?? ''} ${order.shipping_address?.pincode ?? ''}`.trim() || '—' },
        ...(resuming && bk
          ? [
              { label: 'Already done', value: bk.done.length ? bk.done.map(bookingStepLabel).join(', ') : 'Nothing yet' },
              { label: 'Still to do', value: bk.pending.length ? bk.pending.map(bookingStepLabel).join(', ') : '—' },
            ]
          : []),
      ]}
    >
      {resuming ? (
        <p>
          This carries on from where the booking stopped. Steps that already worked are not repeated, so the courier does not get a
          second parcel for this order.
          {order.status === 'packed' ? ' When the AWB is given, the order is marked shipped and the customer is told once.' : ''}
        </p>
      ) : (
        <p>
          This books the parcel with the courier, gets its AWB and marks the order shipped. The customer is told. Before the courier
          picks the parcel up it can be cancelled from this page with Cancel booking.
        </p>
      )}
      {!weightFixed && (
        <Field label="Parcel weight (grams)" hint="Between 50 and 30,000.">
          <input
            className="input tnum"
            inputMode="numeric"
            value={weight}
            disabled={suggestion.isLoading}
            placeholder={suggestion.isLoading ? 'Working out the weight…' : ''}
            onChange={(e) => {
              setTyped(true);
              setWeight(e.target.value.replace(/[^\d]/g, ''));
            }}
          />
        </Field>
      )}
      {s && (
        <p className="text-xs text-ink-faint">
          {s.basis === 'items'
            ? `Suggested ${gramsLabel(s.suggested_weight_grams)}: items ${gramsLabel(s.items_weight_grams)} plus ${gramsLabel(s.packaging_allowance_grams)} packaging.`
            : s.basis === 'partial'
              ? `Suggested ${gramsLabel(s.suggested_weight_grams)}, but some products have no weight entered, so it is too low.`
              : `No product has a weight entered, so ${gramsLabel(s.suggested_weight_grams)} is a rough default.`}
        </p>
      )}
      {s && s.products_without_weight.length > 0 && (
        <Notice tone="warning">Weight is missing for: {s.products_without_weight.join(', ')}. Check the weight before booking, and enter pack weights on the products.</Notice>
      )}
      {suggestion.isError && !weightFixed && (
        <Notice tone="warning">The suggested weight could not be worked out. Type the weight of the parcel.</Notice>
      )}
      {weight !== '' && problem && <p className="text-xs text-danger">{problem}</p>}
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Cancel the courier booking (before pickup)
// ---------------------------------------------------------------------------

export function CancelBookingDialog({
  order,
  busy,
  error,
  onClose,
  onSubmit,
}: Common & { onSubmit: (reason?: string) => void }) {
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();
  const shipped = order.status === 'shipped';
  return (
    <ConfirmDialog
      open
      title="Cancel the courier booking"
      confirmLabel="Cancel booking"
      danger
      onClose={onClose}
      onConfirm={() => onSubmit(trimmed || undefined)}
      busy={busy}
      error={error}
      disabled={trimmed.length > 300}
      facts={[
        { label: 'Order', value: order.code },
        { label: 'Courier service', value: providerShort(order.booking?.provider ?? order.courier_provider) },
        { label: 'AWB', value: order.shipment?.awb ?? 'none yet' },
      ]}
    >
      <p>
        The booking is cancelled with the courier. The order goes back to packed, so you can book again with either courier.
        {shipped ? ' The customer was already told this parcel shipped; when you book again they get a new message with the new AWB.' : ''}
      </p>
      <p>This only works before the courier has picked the parcel up. After that, the courier has to bring it back.</p>
      <Field label="Reason (optional)" hint="Kept in the audit log.">
        <textarea className="input h-16 py-2" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {trimmed.length > 300 && <p className="text-xs text-danger">Keep it under 300 characters.</p>}
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Mark returned (parcel came back undelivered)
// ---------------------------------------------------------------------------

export function MarkReturnedDialog({
  order,
  busy,
  error,
  onClose,
  onSubmit,
}: Common & { onSubmit: (restock: boolean) => void }) {
  // Off by default: a parcel that came back may be damaged or opened.
  const [restock, setRestock] = useState(false);
  return (
    <ConfirmDialog
      open
      title="Mark the parcel as returned"
      confirmLabel="Mark returned"
      onClose={onClose}
      onConfirm={() => onSubmit(restock)}
      busy={busy}
      error={error}
      facts={[
        { label: 'Order', value: order.code },
        { label: 'Customer', value: customerLabel(order) },
      ]}
    >
      <p>{STORE_ACTION_NOTE['mark-returned']}</p>
      <p>This does not refund the customer. Refund separately if they should be paid back.</p>
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" className="mt-0.5" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
        <span>
          Put the units back on the shelf to sell again
          <span className="block text-xs text-ink-faint">Leave this off unless you have looked at the goods.</span>
        </span>
      </label>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Resolve reconciliation flag
// ---------------------------------------------------------------------------

export function ResolveDialog({
  order,
  busy,
  error,
  onClose,
  onSubmit,
}: Common & { onSubmit: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <ConfirmDialog
      open
      title="Mark this order as reviewed"
      confirmLabel="Mark reviewed"
      onClose={onClose}
      onConfirm={() => onSubmit(note.trim())}
      busy={busy}
      error={error}
      acknowledge="I have checked this order against Razorpay."
      facts={[
        { label: 'Order', value: order.code },
        { label: 'Flagged because', value: order.reconciliation_reason || 'No reason recorded' },
      ]}
    >
      <p>This clears the "needs review" flag and takes the order out of the attention queue. It does not change any money.</p>
      <Field label="Note (optional)" hint="What you found. Up to 300 characters.">
        <textarea className="input h-16 py-2" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Generate invoice
// ---------------------------------------------------------------------------

export function InvoiceDialog({
  order,
  blockers,
  needsState,
  busy,
  error,
  onClose,
  onSubmit,
}: Common & {
  blockers: InvoiceBlocker[];
  needsState: boolean;
  onSubmit: (stateCode?: string) => void;
}) {
  const { can } = useAuth();
  const [state, setState] = useState('');
  const late = invoiceIsLate(order.status);
  const stateOk = !needsState || checkStateCode(state) !== null;
  return (
    <ConfirmDialog
      open
      title="Generate the GST invoice"
      confirmLabel="Generate invoice"
      onClose={onClose}
      onConfirm={() => onSubmit(needsState ? state.trim() : undefined)}
      busy={busy}
      error={error}
      disabled={!stateOk}
      acknowledge={late ? "I understand this invoice will carry today's date, and I have decided to issue it now." : undefined}
      facts={[
        { label: 'Order', value: `${order.code} · ${formatPaise(order.total_paise)}` },
        { label: 'Customer', value: customerLabel(order) },
      ]}
    >
      {late && (
        <Notice tone="warning">
          <span className="font-semibold">This order has already left the warehouse.</span> The invoice takes today's date and the
          next number in the series, so it is a late invoice. Whether to issue it late is for whoever files your GST returns to
          decide. An issued invoice cannot be deleted.
        </Notice>
      )}
      {blockers.length > 0 && (
        <div>
          <p className="mb-1 font-medium text-ink">Still missing:</p>
          <ul className="space-y-1">
            {blockers.map((b, i) => {
              const fix = fixLinkFor(b);
              return (
                <li key={`${b.field}-${i}`} className="break-words text-sm">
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
      {needsState && (
        <Field
          label="GST state code of the delivery address"
          hint="The server could not read the state the customer typed. Enter its 2-digit GST state code, with the leading zero (07, not 7)."
          required
        >
          <input
            className="input tnum"
            inputMode="numeric"
            maxLength={2}
            value={state}
            onChange={(e) => setState(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="e.g. 07"
          />
        </Field>
      )}
      <p>If anything is still missing the server refuses and tells you what. Asking again after fixing it is safe.</p>
    </ConfirmDialog>
  );
}
