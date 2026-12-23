// Rupee input handling for money that moves. Everything here works on strings
// and integers so there is no floating-point rounding (19.99 * 100 is
// 1998.9999999999998 in JavaScript).

export type ParsedRupees = { ok: true; paise: number } | { ok: false; error: string };

// Nothing in this store is worth more than this; a bigger number is a typo.
export const MAX_RUPEES = 10_000_000; // one crore

/**
 * Turns what a person typed ("1,250.5", "₹ 99") into integer paise.
 * Rejects empty input, zero, negatives, more than two decimals, exponents.
 */
export function parseRupees(input: string): ParsedRupees {
  const raw = (input ?? '').trim().replace(/^₹\s*/, '').replace(/,/g, '');
  if (raw === '') return { ok: false, error: 'Enter an amount.' };
  if (raw.startsWith('-')) return { ok: false, error: 'The amount cannot be negative.' };
  if (!/^\d*\.?\d*$/.test(raw) || raw === '.') {
    return { ok: false, error: 'Use digits only, for example 250 or 250.50.' };
  }
  const [whole = '', frac = ''] = raw.split('.');
  if (frac.length > 2) return { ok: false, error: 'Use at most two decimal places (paise).' };
  if (whole.length > 9) return { ok: false, error: 'That amount is too large.' };
  const paise = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
  if (paise <= 0) return { ok: false, error: 'The amount must be more than ₹0.' };
  if (paise > MAX_RUPEES * 100) return { ok: false, error: 'That amount is too large.' };
  return { ok: true, paise };
}

/** Integer paise as a plain rupee string for an input box: 12345 -> "123.45". */
export function paiseToInput(paise: number): string {
  if (!Number.isFinite(paise)) return '';
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(paise));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

/** How much of an order can still be refunded (never below zero). */
export function refundableBalance(order: {
  total_paise: number;
  refund_total_paise?: number | null;
  refund_pending_paise?: number | null;
}): number {
  const left =
    (order.total_paise ?? 0) - (order.refund_total_paise ?? 0) - (order.refund_pending_paise ?? 0);
  return Math.max(0, left);
}
