// Product tax fields (COMMERCE_API 2.8): HSN code and GST rate. Nothing is
// defaulted anywhere: blank means "not filled in", and the server then refuses
// to issue an invoice that contains the product.

export interface FieldCheck<T> {
  ok: boolean;
  /** The value to send: `null` clears the field. */
  value: T | null;
  error?: string;
}

/** An HSN code is 4, 6 or 8 digits. Blank clears it. */
export function checkHsn(raw: string): FieldCheck<string> {
  const v = raw.trim();
  if (v === '') return { ok: true, value: null };
  if (!/^(\d{4}|\d{6}|\d{8})$/.test(v)) {
    return { ok: false, value: null, error: 'An HSN code is 4, 6 or 8 digits, with no spaces.' };
  }
  return { ok: true, value: v };
}

/** A GST rate is 0 to 40 percent with at most two decimals. 0 is a real rate; blank clears it. */
export function checkGstRate(raw: string): FieldCheck<number> {
  const v = raw.trim().replace(/%$/, '').trim();
  if (v === '') return { ok: true, value: null };
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(v)) {
    return { ok: false, value: null, error: 'Enter a percentage like 5, 12 or 18.5, with at most two decimals.' };
  }
  const n = Number(v);
  if (n < 0 || n > 40) return { ok: false, value: null, error: 'A GST rate is between 0 and 40 percent.' };
  return { ok: true, value: n };
}

export function taxReady(p: { hsn?: string | null; gst_rate_percent?: number | null }): boolean {
  return !!p.hsn && p.gst_rate_percent !== null && p.gst_rate_percent !== undefined;
}
