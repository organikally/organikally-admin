// Idempotency keys for refunds. The server (and Razorpay) treat a repeated key
// as "the same request": it answers with the first outcome instead of refunding
// again. So a key must be REUSED when we do not know what happened (the network
// dropped, the server crashed) and REPLACED when the answer was a clear refusal
// (a reused key would just return the old refusal, or "already failed").

/** Razorpay's rule for the key: 10 or more characters, letters, digits, - and _. */
export function isValidRefundKey(key: string): boolean {
  return /^[A-Za-z0-9_-]{10,}$/.test(key);
}

export interface FailureLike {
  status: number;
  message?: string;
}

/**
 * After a failed attempt: keep the key (true) when the outcome is unknown, so a
 * retry cannot refund twice. Drop it (false) when the server clearly refused.
 */
export function shouldKeepKey(f: FailureLike): boolean {
  if (f.status === 0) return true; // offline, dropped, timed out
  if (f.status === 408 || f.status === 429) return true; // never reached the refund step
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

export function createKeyHolder(mint: () => string): KeyHolder {
  let current: { fingerprint: string; key: string } | null = null;
  return {
    keyFor(fingerprint) {
      if (!current || current.fingerprint !== fingerprint) {
        current = { fingerprint, key: mint() };
      }
      return current.key;
    },
    settle(failure) {
      if (!failure || !shouldKeepKey(failure)) current = null;
    },
    held() {
      return current ? current.fingerprint : null;
    },
  };
}
