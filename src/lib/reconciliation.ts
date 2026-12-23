// Reconciliation run results (COMMERCE_API 2.5): readable labels and a flat list.
export const STAT_LABEL: Record<string, string> = {
  events_retried: 'Payment events retried',
  orders_paid: 'Orders marked paid',
  refunds_settled: 'Order refunds settled',
  effects_finished: 'Half-finished steps completed',
  refund_effects_finished: 'Half-finished refund steps completed',
  memberships_activated: 'Memberships activated',
  membership_refunds_settled: 'Membership refunds settled',
  returns_settled: 'Return refunds settled',
  delivery_notices_sent: 'Delivery messages sent',
  milestone_notices_stored: 'Order update messages queued',
  ticket_notices_stored: 'Ticket messages queued',
  invoices_repaired: 'Invoices repaired',
  stuck_flagged: 'Orders flagged as stuck',
  messages_tried: 'Customer messages tried',
};

export interface StatRow {
  key: string;
  label: string;
  value: string;
  /** True when the pass changed something. */
  changed: boolean;
}

/** Turns the server's stats object into rows. `messages_tried` is itself an object. */
export function statRows(stats: Record<string, number | Record<string, number>> | undefined): StatRow[] {
  const out: StatRow[] = [];
  for (const [key, v] of Object.entries(stats ?? {})) {
    const label = STAT_LABEL[key] ?? key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    if (typeof v === 'number') {
      out.push({ key, label, value: String(v), changed: v > 0 });
    } else if (v && typeof v === 'object') {
      const parts = Object.entries(v).map(([k, n]) => `${n} ${k}`);
      const any = Object.values(v).some((n) => typeof n === 'number' && n > 0);
      out.push({ key, label, value: parts.join(', ') || '0', changed: any });
    }
  }
  return out;
}
