// One feed for the order page: status changes, courier scans and refunds,
// newest first. Pure, so it can be tested.
import type { StoreOrderAdmin } from '@/api/types';
import { formatPaise } from '@/lib/format';
import type { TimelineItem } from '@/components/store/Timeline';

const REFUND_TONE: Record<string, TimelineItem['tone']> = {
  processed: 'success',
  failed: 'danger',
  pending: 'warning',
};

const STAGE_LABEL: Record<string, string> = {
  picked_up: 'Picked up',
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  undelivered: 'Could not deliver',
  rto: 'Coming back to us',
  cancelled: 'Cancelled by courier',
};

type Source = Pick<StoreOrderAdmin, 'status_history' | 'tracking_events' | 'refund_events'>;

export function buildOrderTimeline(o: Source): TimelineItem[] {
  const items: (TimelineItem & { ts: number })[] = [];
  const ts = (at: string | null | undefined) => {
    const t = at ? Date.parse(at) : NaN;
    return Number.isNaN(t) ? 0 : t;
  };

  (o.status_history ?? []).forEach((h, i) => {
    items.push({
      key: `s-${i}-${h.at}`,
      ts: ts(h.at),
      at: h.at,
      title: `Order ${h.status.replace(/_/g, ' ')}`,
      detail: [h.by ? `by ${h.by_name ?? h.by}` : null, h.note].filter(Boolean).join(': ') || undefined,
      tone: h.status === 'cancelled' || h.status === 'refunded' || h.status === 'payment_failed' ? 'danger' : h.status === 'delivered' ? 'success' : 'default',
    });
  });
  (o.tracking_events ?? []).forEach((t, i) => {
    items.push({
      key: `t-${i}-${t.at}`,
      ts: ts(t.at),
      at: t.at,
      title: `Courier: ${t.status}`,
      detail: [t.stage ? STAGE_LABEL[t.stage] : null, t.location].filter(Boolean).join(' · ') || undefined,
      tone: t.stage === 'delivered' ? 'success' : t.stage === 'rto' || t.stage === 'undelivered' || t.stage === 'cancelled' ? 'warning' : 'info',
    });
  });
  (o.refund_events ?? []).forEach((r, i) => {
    items.push({
      key: `r-${i}-${r.at}`,
      ts: ts(r.at),
      at: r.at,
      title: `Refund of ${formatPaise(r.amount_paise)} ${r.status}`,
      detail: [r.reason, r.status === 'failed' ? r.error : null].filter(Boolean).join(' · ') || undefined,
      tone: REFUND_TONE[r.status] ?? 'default',
    });
  });

  // Newest first. Equal times keep their order of arrival (a stable sort).
  items.sort((a, b) => b.ts - a.ts);
  return items.map(({ ts: _ts, ...rest }) => rest);
}

/** The courier's own scans only: what it said, where, and when. Newest first. */
export function buildScanList(o: Pick<StoreOrderAdmin, 'tracking_events'>): TimelineItem[] {
  const ts = (at: string | null | undefined) => {
    const t = at ? Date.parse(at) : NaN;
    return Number.isNaN(t) ? 0 : t;
  };
  return (o.tracking_events ?? [])
    .map((t, i) => ({
      key: `scan-${i}-${t.at}`,
      ts: ts(t.at),
      at: t.at,
      title: t.status,
      detail: [t.stage ? STAGE_LABEL[t.stage] : null, t.location].filter(Boolean).join(' · ') || undefined,
      tone: (t.stage === 'delivered'
        ? 'success'
        : t.stage === 'rto' || t.stage === 'undelivered' || t.stage === 'cancelled'
          ? 'warning'
          : 'info') as TimelineItem['tone'],
    }))
    .sort((a, b) => b.ts - a.ts)
    .map(({ ts: _ts, ...rest }) => rest);
}
