import { format, formatDistanceToNow, parseISO, differenceInDays } from 'date-fns';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});
const inrCompact = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function money(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '-';
  return inr.format(n);
}

export function moneyCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '-';
  return inrCompact.format(n);
}

export function num(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '-';
  return new Intl.NumberFormat('en-IN').format(n);
}

// ---- Paise <-> INR (STORE_CONTRACT §0.1) ----
// Store money crosses the wire as integer paise. Display always converts to INR;
// inputs entered in INR are converted back to integer paise (round-half-up).
export function paiseToInr(paise: number | null | undefined): number {
  if (paise === null || paise === undefined || Number.isNaN(paise)) return 0;
  return paise / 100;
}

export function inrToPaise(rupees: number | null | undefined): number {
  if (rupees === null || rupees === undefined || Number.isNaN(rupees)) return 0;
  return Math.round(rupees * 100);
}

/** Format an integer-paise amount as an INR currency string. */
export function formatPaise(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || Number.isNaN(paise)) return '-';
  return inr.format(paise / 100);
}

/** Compact INR (e.g. ₹1.8L) from integer paise — for KPI cards / chart axes. */
export function formatPaiseCompact(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || Number.isNaN(paise)) return '-';
  return inrCompact.format(paise / 100);
}

export function pct(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '-';
  return `${n.toFixed(digits)}%`;
}

/** A time from the server. One without a zone is UTC: read as local time it would be 5½ hours off in India. */
export function serverTime(iso: string): Date {
  return parseISO(/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(iso) ? `${iso}Z` : iso);
}

/** A server time as the value of a `datetime-local` box, on this device's clock. Blank when there is none. */
export function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = serverTime(iso);
  return Number.isNaN(d.getTime()) ? '' : format(d, "yyyy-MM-dd'T'HH:mm");
}

/**
 * What was typed in a `datetime-local` box, as the moment to send to the server. Blank sends null.
 * `loaded` is the server time the box was filled from: a box nobody changed sends that exact
 * moment back, seconds included, which the box itself does not show.
 * A date that cannot be read (browsers accept a year of six digits) stops the save: sent as
 * null it would quietly remove the date, and a coupon would then never end.
 */
export function fromLocalInput(value: string, loaded?: string | null): string | null {
  if (!value) return null;
  const d = loaded && value === toLocalInput(loaded) ? serverTime(loaded) : new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error('One of the dates cannot be read. Check that its year has 4 digits.');
  return d.toISOString();
}

export function dateShort(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return format(serverTime(iso), 'd MMM yyyy');
  } catch {
    return '-';
  }
}

export function dateTime(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return format(serverTime(iso), 'd MMM yyyy, HH:mm');
  } catch {
    return '-';
  }
}

export function timeOnly(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return format(serverTime(iso), 'HH:mm');
  } catch {
    return '-';
  }
}

export function fromNow(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return formatDistanceToNow(serverTime(iso), { addSuffix: true });
  } catch {
    return '-';
  }
}

export function daysSince(iso?: string | null): number | null {
  if (!iso) return null;
  try {
    return differenceInDays(new Date(), serverTime(iso));
  } catch {
    return null;
  }
}

/** Media timecode: 4:07, or 1:02:30 past the hour. Used by the Guides player. */
export function formatDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Coarse duration for cards — "8 min", "45 sec". */
export function durationLabel(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '—';
  if (sec < 60) return `${Math.round(sec)} sec`;
  return `${Math.round(sec / 60)} min`;
}

export function growthColor(n: number | null | undefined): string {
  if (n === null || n === undefined) return 'text-ink-faint';
  if (n > 0) return 'text-success';
  if (n < 0) return 'text-danger';
  return 'text-ink-faint';
}
