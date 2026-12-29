/** The server counts days like this: Monday is 0, Sunday is 6. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** A message when the "from" date is after the "to" date (both YYYY-MM-DD), else null. */
export function dateRangeError(from: string, to: string): string | null {
  if (from && to && from > to) return 'The "from" date is after the "to" date. Swap them to see results.';
  return null;
}
