import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * How often a screen asks for news while it is open and in front (ms). React Query stops asking
 * in a hidden tab and asks once on return, so an idle portal costs the server nothing.
 */
export const EVERY = { orders: 30_000, desk: 60_000, finished: 5 * 60_000 } as const;

/** What a customer, a courier or a payment can change while staff are looking at it. */
const STORE = new Set([
  'orders', 'order', 'returns', 'return', 'tickets', 'ticket', 'attention', 'analytics',
  'shipments', 'reviews', 'stock', 'messages', 'reconciliation', 'disputes',
]);
const FIELD = new Set(['orders', 'order', 'outlets', 'outlet', 'inventory', 'payments', 'receivables', 'analytics']);

export function isLive([area, name]: QueryKey): boolean {
  return area === 'store' ? STORE.has(String(name)) : FIELD.has(String(area));
}

/** An alert arrived, so something on screen may be old. Only what is open is asked for again. */
export function refreshLive(qc: QueryClient): void {
  void qc.invalidateQueries({ predicate: (q) => isLive(q.queryKey) });
}
