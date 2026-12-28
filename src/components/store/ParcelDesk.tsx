import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { MapPin, MessageSquarePlus, PackagePlus } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Modal } from '@/components/ui/Modal';
import { Button, Card, CardHeader, Field } from '@/components/ui/primitives';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { PARCEL_STEPS, PARCEL_REASONS, addressProblem, deliveredEarly, needsReason } from '@/lib/parcel';
import type { Address, ParcelEvent, StoreOrderAdmin } from '@/api/types';

type Open = null | { kind: 'step'; event: ParcelEvent } | { kind: 'again' } | { kind: 'address' } | { kind: 'complaint' };

/** What staff do with a parcel by hand: move it along, record problems, send it again,
 * fix the address and write down a complaint that came by phone. */
export function ParcelDesk({
  order,
  onChanged,
  onReload,
}: {
  order: StoreOrderAdmin;
  onChanged: (next: StoreOrderAdmin) => void;
  onReload: () => void;
}) {
  const [open, setOpen] = useState<Open>(null);
  const steps = order.parcel_updates ?? [];
  return (
    <Card>
      <CardHeader
        title="Parcel and problems"
        subtitle={steps.length ? 'Tap what has happened. The customer sees it on their order page.' : undefined}
      />
      <div className="space-y-3">
        {order.reshipped_as && (
          <Notice tone="info">
            Sent again as order{' '}
            <Link className="underline" to={`/store/orders?q=${encodeURIComponent(order.reshipped_as)}`}>
              {order.reshipped_as}
            </Link>
            .
          </Notice>
        )}
        {steps.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {steps.map((event) => (
              <Button
                key={event}
                variant={PARCEL_STEPS[event].problem ? 'ghost' : 'secondary'}
                className="h-8 px-2.5"
                onClick={() => setOpen({ kind: 'step', event })}
              >
                {PARCEL_STEPS[event].button}
              </Button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          {order.can_send_again && (
            <Button variant="secondary" className="h-8 px-2.5" onClick={() => setOpen({ kind: 'again' })}>
              <PackagePlus className="h-4 w-4" strokeWidth={1.5} />
              Send again, free
            </Button>
          )}
          {order.can_change_address && (
            <Button variant="ghost" className="h-8 px-2.5" onClick={() => setOpen({ kind: 'address' })}>
              <MapPin className="h-4 w-4" strokeWidth={1.5} />
              Change address
            </Button>
          )}
          <Button variant="ghost" className="h-8 px-2.5" onClick={() => setOpen({ kind: 'complaint' })}>
            <MessageSquarePlus className="h-4 w-4" strokeWidth={1.5} />
            Log a complaint
          </Button>
        </div>
      </div>

      {open?.kind === 'step' && (
        <StepDialog order={order} event={open.event} onClose={() => setOpen(null)} onChanged={onChanged} onReload={onReload} />
      )}
      {open?.kind === 'again' && <AgainDialog order={order} onClose={() => setOpen(null)} onChanged={onChanged} />}
      {open?.kind === 'address' && <AddressDialog order={order} onClose={() => setOpen(null)} onChanged={onChanged} />}
      {open?.kind === 'complaint' && <ComplaintDialog order={order} onClose={() => setOpen(null)} onLogged={onReload} />}
    </Card>
  );
}

interface DialogProps {
  order: StoreOrderAdmin;
  onClose: () => void;
  onChanged: (next: StoreOrderAdmin) => void;
}

function StepDialog({ order, event, onClose, onChanged, onReload }: DialogProps & { event: ParcelEvent; onReload: () => void }) {
  const toast = useToast();
  const step = PARCEL_STEPS[event];
  const [reason, setReason] = useState('');
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      storeApi.orders.parcelUpdate(order.id, {
        event,
        reason: reason || undefined,
        location: location.trim() || undefined,
        note: note.trim() || undefined,
        restock: event === 'returned' ? restock : undefined,
      }),
    onSuccess: (next) => {
      toast.success('Saved.');
      onChanged(next);
      onClose();
    },
    // Someone else may have moved it: show what it is now, keep the message on screen.
    onError: () => onReload(),
  });
  const missing = needsReason(event) && !reason;
  const early = event === 'delivered' ? deliveredEarly(order.shipment.shipped_at) : null;
  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={save.isPending ? () => undefined : onClose}
      title={step.button}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={save.isPending || missing} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Notice tone="info">{step.effect}</Notice>
        {early && <Notice tone="warning">{early}</Notice>}
        {needsReason(event) && (
          <Field label="Reason" required hint="The customer is told this.">
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Choose…</option>
              {PARCEL_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {event === 'returned' && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
            <span>
              Put the items back in stock
              <span className="block text-xs text-ink-faint">Only if you have checked they are fine to sell.</span>
            </span>
          </label>
        )}
        {event !== 'returned' && (
          <Field label="Place" hint="Optional. The customer sees it.">
            <input className="input" maxLength={100} value={location} onChange={(e) => setLocation(e.target.value)} />
          </Field>
        )}
        <Field label="Note for staff" hint="Optional. The customer never sees it.">
          <textarea className="input h-16 py-2" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {save.isError && <Notice tone="danger">{errorMessage(save.error)}</Notice>}
      </div>
    </Modal>
  );
}

function AgainDialog({ order, onClose, onChanged }: DialogProps) {
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => storeApi.orders.sendAgain(order.id),
    onSuccess: (next) => {
      toast.success(`New order ${next.reshipped_as ?? ''} created. Pack and ship it as usual.`);
      onChanged(next);
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      title="Send the same goods again"
      confirmLabel="Create the free order"
      onClose={onClose}
      onConfirm={() => save.mutate()}
      busy={save.isPending}
      error={save.isError ? errorMessage(save.error) : null}
      facts={[{ label: 'Order', value: order.code }]}
    >
      <p>A second order with the same items and address is created at no charge, takes the items from stock, and the customer is told.</p>
      <p>Do not also refund this order.</p>
    </ConfirmDialog>
  );
}

function AddressDialog({ order, onClose, onChanged }: DialogProps) {
  const toast = useToast();
  const [a, setA] = useState<Address>({ ...order.shipping_address });
  const save = useMutation({
    mutationFn: () => storeApi.orders.changeAddress(order.id, a),
    onSuccess: (next) => {
      toast.success('Address changed. The customer has been told.');
      onChanged(next);
      onClose();
    },
  });
  const problem = addressProblem(a);
  const input = (key: 'name' | 'phone' | 'line1' | 'line2' | 'city' | 'state' | 'pincode', label: string, required = true) => (
    <Field label={label} required={required}>
      <input className="input" maxLength={200} value={a[key] ?? ''} onChange={(e) => setA((v) => ({ ...v, [key]: e.target.value }))} />
    </Field>
  );
  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={save.isPending ? () => undefined : onClose}
      title="Change the delivery address"
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={save.isPending || !!problem} onClick={() => save.mutate()}>
            Save address
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {input('name', 'Name')}
        {input('phone', 'Phone')}
        {input('line1', 'Address')}
        {input('line2', 'Address line 2', false)}
        {input('city', 'City')}
        {input('state', 'State')}
        {input('pincode', 'Pincode')}
        {problem && <p className="text-xs text-danger">{problem}</p>}
        {save.isError && <Notice tone="danger">{errorMessage(save.error)}</Notice>}
      </div>
    </Modal>
  );
}

function ComplaintDialog({ order, onClose, onLogged }: { order: StoreOrderAdmin; onClose: () => void; onLogged: () => void }) {
  const toast = useToast();
  const [channel, setChannel] = useState('phone');
  const [category, setCategory] = useState('product');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const save = useMutation({
    mutationFn: () => storeApi.orders.complaint(order.id, { channel, category, subject: subject.trim(), body: body.trim() }),
    onSuccess: (t) => {
      toast.success(`Complaint ${t.code} saved. Find it under Support.`);
      onLogged();
      onClose();
    },
  });
  return (
    <Modal
      open
      closeOnBackdrop={false}
      onClose={save.isPending ? () => undefined : onClose}
      title="Log a complaint"
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={save.isPending || !subject.trim() || !body.trim()} onClick={() => save.mutate()}>
            Save complaint
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Notice tone="info">The customer gets a ticket number by email. Reply within 48 hours and settle it within a month.</Notice>
        <Field label="How it came in" required>
          <select className="input" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="phone">Phone call</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
            <option value="in_person">In person</option>
          </select>
        </Field>
        <Field label="About" required>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="product">The product</option>
            <option value="delivery">Delivery</option>
            <option value="payment">Payment</option>
            <option value="return_refund">Return or refund</option>
            <option value="other">Something else</option>
          </select>
        </Field>
        <Field label="Short subject" required>
          <input className="input" maxLength={160} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="What the customer said" required>
          <textarea className="input h-24 py-2" maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        {save.isError && <Notice tone="danger">{errorMessage(save.error)}</Notice>}
      </div>
    </Modal>
  );
}
