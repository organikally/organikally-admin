// Idempotency keys for refunds. The server (and Razorpay) treat a repeated key
// as "the same request": it answers with the first outcome instead of refunding
// again. So a key must be REUSED when we do not know what happened (the network
// dropped, the server crashed) and REPLACED when the answer was a clear refusal
// (a reused key would just return the old refusal, or "already failed").

import { HttpError } from '@/api/httpError';
import { errorMessage } from '@/lib/errors';

/** The facts about a failed refund attempt that decide whether its key is kept. */
export function failureOf(e: unknown): FailureLike {
  return {
    status: e instanceof HttpError ? e.status : 0,
    message: errorMessage(e),
    outcome: e instanceof HttpError ? e.outcome : null,
  };
}

/** Razorpay's rule for the key: 10 or more characters, letters, digits, - and _. */
export function isValidRefundKey(key: string): boolean {
  return /^[A-Za-z0-9_-]{10,}$/.test(key);
}

export interface FailureLike {
  status: number;
  message?: string;
  /** The server's own word on a refund 502 (COMMERCE_API 2.1). Preferred over reading the sentence. */
  outcome?: 'rejected' | 'unknown' | null;
}

/**
 * After a failed attempt: keep the key (true) when the outcome is unknown, so a
 * retry cannot refund twice. Drop it (false) when the server clearly refused.
 */
export function shouldKeepKey(f: FailureLike): boolean {
  if (f.outcome === 'rejected') return false; // Razorpay refused: nothing exists there, a new key is needed
  if (f.outcome === 'unknown') return true; // the answer was lost: the refund may exist
  if (f.status === 0) return true; // offline, dropped, timed out
  if (f.status === 408 || f.status === 429) return true; // never reached the refund step
  // An older server sends no `outcome`: fall back to the sentence.
  if (f.status === 502 && /rejected by razorpay/i.test(f.message ?? '')) return false;
  if (f.status >= 500) return true; // the server may have got as far as Razorpay
  return false; // 4xx: refused; the request did nothing
}

export interface KeyHolder {
  /** The key for this exact request. The same request gets the same key. */
  keyFor(fingerprint: string): string;
  /** Call after an attempt. `failure` is undefined on success. */
  settle(failure?: FailureLike): void;
  /** The held fingerprint, if any (for tests and display). */
  held(): string | null;
}

/** A held key is forgotten after this long: a retry hours later is a new decision, not a repeat. */
export const KEY_HOLD_MS = 30 * 60_000;

export function createKeyHolder(
  mint: () => string,
  now: () => number = Date.now,
  holdMs: number = KEY_HOLD_MS,
): KeyHolder {
  let current: { fingerprint: string; key: string; at: number } | null = null;
  const fresh = () => (current && now() - current.at <= holdMs ? current : null);
  return {
    keyFor(fingerprint) {
      const held = fresh();
      if (!held || held.fingerprint !== fingerprint) {
        current = { fingerprint, key: mint(), at: now() };
      }
      return (current as { key: string }).key;
    },
    settle(failure) {
      if (!failure || !shouldKeepKey(failure)) current = null;
    },
    held() {
      const held = fresh();
      return held ? held.fingerprint : null;
    },
  };
}
