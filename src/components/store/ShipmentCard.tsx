import { Check, Circle, RotateCw, X } from 'lucide-react';
import { Button, Card, CardHeader } from '@/components/ui/primitives';
import { Pill, ShipmentStatusPill } from '@/components/ui/StatusPill';
import { Notice } from '@/components/store/ConfirmDialog';
import { Timeline } from '@/components/store/Timeline';
import { dateTime } from '@/lib/format';
import { isSafeHttpUrl } from '@/lib/openDocument';
import {
  bookingAdvice,
  bookingStateLabel,
  bookingStateTone,
  bookingStepLabel,
  isProblemState,
  parcelStateLabel,
  parcelStateTone,
  plainCourierError,
  providerShort,
} from '@/lib/courier';
import { buildScanList } from '@/lib/orderTimeline';
import type { StoreOrderActions } from '@/lib/storeOrderLifecycle';
import type { StoreOrderAdmin } from '@/api/types';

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

/** The parcel: which courier has it, where it is, the booking steps, and the courier's scans. */
export function ShipmentCard({
  o,
  actions,
  canOrders,
  busy,
  refreshing,
  onRefresh,
  onLabel,
}: {
  o: StoreOrderAdmin;
  actions: StoreOrderActions;
  canOrders: boolean;
  busy: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onLabel: () => void;
}) {
  const sh = o.shipment;
  const bk = o.booking ?? null;
  const advice = bookingAdvice(bk, o.status);
  const scans = buildScanList(o);
  const real = !!o.courier_provider && o.courier_provider !== 'manual';
  const stage = sh?.tracking_stage;
  const state = o.parcel_state;
  const steps = bk ? [...bk.done.map((k) => ({ k, kind: 'done' as const })), ...bk.pending.map((k) => ({ k, kind: 'todo' as const }))] : [];

  return (
    <Card>
      <CardHeader
        title="Shipment and tracking"
        action={
          canOrders && actions.refreshTracking.allowed ? (
            <Button variant="ghost" className="h-8 px-2" disabled={busy || refreshing} onClick={onRefresh} aria-label="Ask the courier for the latest scans">
              <RotateCw className={refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} strokeWidth={1.5} />
              Refresh tracking
            </Button>
          ) : undefined
        }
      />
      <dl className="space-y-2 text-sm">
        <Row label="Status" value={<ShipmentStatusPill status={sh?.status ?? 'pending'} />} />
        {state && <Row label="Parcel" value={<Pill tone={parcelStateTone(state)}>{parcelStateLabel(state)}</Pill>} />}
        {o.courier_provider && <Row label="Booked with" value={providerShort(o.courier_provider)} />}
        <Row label="Courier" value={sh?.courier ?? '—'} />
        <Row label="AWB" value={<Mono>{sh?.awb ?? '—'}</Mono>} />
        <Row
          label="Tracking page"
          value={
            sh?.tracking_url && isSafeHttpUrl(sh.tracking_url) ? (
              <a href={sh.tracking_url} target="_blank" rel="noreferrer noopener" className="text-gold-ink hover:underline">
                Open
              </a>
            ) : (
              '—'
            )
          }
        />
        {sh?.tracking_status && (
          <Row
            label={real ? 'Courier says' : 'Latest update'}
            value={
              <span className="break-words">
                {sh.tracking_status}
                {sh.last_tracking_at && <span className="block text-xs font-normal text-ink-faint">{dateTime(sh.last_tracking_at)}</span>}
              </span>
            }
          />
        )}
        <Row label="Shipped" value={sh?.shipped_at ? dateTime(sh.shipped_at) : '—'} />
        <Row label="Delivered" value={sh?.delivered_at ? dateTime(sh.delivered_at) : '—'} />
        {sh?.returned_at && <Row label="Came back" value={dateTime(sh.returned_at)} />}
        {canOrders && real && sh?.awb && (
          <Row
            label="Courier label"
            value={
              <button className="text-gold-ink underline" disabled={busy} onClick={onLabel}>
                {o.courier_provider === 'delhivery' ? 'Print packing slip' : 'Open'}
              </button>
            }
          />
        )}
      </dl>

      {bk && (
        <div className="mt-3 rounded-chip border border-line px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Courier booking</span>
            <Pill tone={bookingStateTone(bk.state)}>{bookingStateLabel(bk.state)}</Pill>
            <span className="text-xs text-ink-faint">{providerShort(bk.provider)}</span>
          </div>
          {bk.reference && <div className="mt-1 text-xs text-ink-faint">Order number sent to the courier: <span className="tnum">{bk.reference}</span></div>}
          {steps.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs">
              {steps.map(({ k, kind }) => {
                const failed = kind === 'todo' && bk.failed_step === k;
                return (
                  <li key={k} className="flex items-center gap-2">
                    {kind === 'done' ? (
                      <Check className="h-3.5 w-3.5 text-success" strokeWidth={2} />
                    ) : failed ? (
                      <X className="h-3.5 w-3.5 text-danger" strokeWidth={2} />
                    ) : (
                      <Circle className="h-3.5 w-3.5 text-ink-faint" strokeWidth={1.5} />
                    )}
                    <span className={failed ? 'font-medium text-danger' : kind === 'done' ? 'text-ink' : 'text-ink-muted'}>
                      {bookingStepLabel(k)}
                      {failed ? ' (stopped here)' : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {bk.error && bk.state !== 'booked' && (
            <Notice tone="danger" className="mt-2">
              {plainCourierError(bk.error)}
            </Notice>
          )}
          {advice && <p className="mt-2 text-xs text-ink-muted">{advice}</p>}
          {bk.updated_at && <div className="mt-1 text-[11px] text-ink-faint">Last change {dateTime(bk.updated_at)}</div>}
        </div>
      )}

      {stage === 'rto' && state === 'returned' && <Notice className="mt-3">The parcel is back with us. The order is flagged: restock the goods if they are fine, and decide on a refund or a re-send.</Notice>}
      {stage === 'rto' && state !== 'returned' && <Notice className="mt-3">The courier is sending this parcel back. The order is flagged for a person to decide on a refund.</Notice>}
      {stage === 'undelivered' && <Notice className="mt-3">The courier could not deliver this parcel. Chase the courier or contact the customer.</Notice>}
      {state === 'lost' && <Notice tone="danger" className="mt-3">The courier reports this parcel lost or damaged. Contact the courier, then decide on a refund or a replacement.</Notice>}
      {state === 'cancelled' && <Notice className="mt-3">The courier cancelled this booking on its side. Check with the courier before booking again.</Notice>}
      {isProblemState(state) && state !== 'lost' && state !== 'cancelled' && state !== 'undelivered' && (
        <Notice className="mt-3">The courier reports a problem with this parcel. Open the courier's tracking page or ask the courier.</Notice>
      )}
      {actions.bookCourier.why && o.status === 'packed' && !sh?.awb && !bk && (
        <p className="mt-2 text-xs text-ink-faint">{actions.bookCourier.why}</p>
      )}

      {scans.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="mb-2 text-sm font-medium">Courier scans</div>
          <Timeline items={scans} />
        </div>
      )}
    </Card>
  );
}
