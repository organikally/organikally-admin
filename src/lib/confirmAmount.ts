// "The amount on the confirmation is the amount that moves." Some refunds are worked out
// by the server at the moment they run (a cancel refunds whatever is left; a membership
// refund returns the rest of the price; a return refund is priced from the order's
// discounts). The page can be minutes old by then. So the page reads the record again
// just before sending, and sends only if the figure the person confirmed still holds.
import { HttpError } from '@/api/httpError';
import { formatPaise } from '@/lib/format';

/**
 * Throws a 409 (so the screen reloads, and no request is sent) when the amount the
 * person confirmed is not the amount the latest record gives.
 */
export function assertSameAmount(confirmedPaise: number, latestPaise: number): void {
  if (confirmedPaise === latestPaise) return;
  throw new HttpError(
    409,
    `The amount changed from ${formatPaise(confirmedPaise)} to ${formatPaise(latestPaise)} while you were looking at it. Nothing was sent. Check the new figure and confirm again.`,
  );
}

/**
 * Reads a record again and returns the fresh copy. A failed read stops the action (a plain
 * Error: nothing was sent, so the screen does not claim the outcome is unknown) instead of
 * quietly falling back to the old copy the person confirmed against.
 */
export async function readAgain<T>(
  refetch: () => Promise<{ data?: T | undefined; isError: boolean }>,
): Promise<T> {
  const r = await refetch();
  if (r.isError || r.data === undefined) {
    throw new Error('Could not re-check the latest figures just before sending. Nothing was sent. Try again.');
  }
  return r.data;
}
