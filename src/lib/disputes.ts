// Payment disputes (COMMERCE_API 2.5, 4.5).
import type { DisputeAdmin } from '@/api/types';

/** open, under_review and action_required block refunds and cancels. */
export function isOpenDispute(status: string): boolean {
  return status === 'open' || status === 'under_review' || status === 'action_required';
}

export type RespondByState = 'overdue' | 'soon' | 'later' | 'none';

/** How close the response deadline is. "soon" is within two days. */
export function respondByState(
  d: Pick<DisputeAdmin, 'respond_by' | 'status'>,
  now: number = Date.now(),
): RespondByState {
  if (!d.respond_by || !isOpenDispute(d.status)) return 'none';
  const t = Date.parse(d.respond_by);
  if (Number.isNaN(t)) return 'none';
  if (t < now) return 'overdue';
  if (t < now + 2 * 24 * 3600 * 1000) return 'soon';
  return 'later';
}
