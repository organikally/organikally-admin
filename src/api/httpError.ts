// The error type every API call throws. Kept free of browser-only code (no
// import.meta, no fetch) so pure helpers and their tests can import it.
import type { ApiError } from './types';

export type HttpErrorKind = 'http' | 'network' | 'timeout';

/**
 * What a refund `502` says about the payment provider (COMMERCE_API 2.1): `rejected` = Razorpay refused and
 * nothing exists there (the next attempt needs a NEW key); `unknown` = the answer was lost, the refund may
 * exist (repeat the SAME request with the SAME key).
 */
export type RefundOutcome = 'rejected' | 'unknown';

export class HttpError extends Error {
  status: number;
  detail: ApiError['detail'] | Record<string, unknown>;
  /** `network`/`timeout` mean no answer arrived: we do not know whether the server acted. */
  kind: HttpErrorKind;
  /** Set only on a refund 502. Absent on every other error. */
  outcome: RefundOutcome | null;
  constructor(
    status: number,
    detail: ApiError['detail'] | Record<string, unknown>,
    kind: HttpErrorKind = 'http',
    outcome: RefundOutcome | null = null,
  ) {
    super(typeof detail === 'string' ? detail : 'Request failed');
    this.status = status;
    this.detail = detail;
    this.kind = kind;
    this.outcome = outcome;
    this.name = 'HttpError';
  }
}

/** Reads the `outcome` field of an error body, ignoring anything but the two known values. */
export function outcomeFrom(body: unknown): RefundOutcome | null {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const o = (body as { outcome?: unknown }).outcome;
    if (o === 'rejected' || o === 'unknown') return o;
  }
  return null;
}
