// Small decisions the new store screens share: what a checklist counts, whether a recount can
// be applied, whether a customer can be erased, and how ranges and files are checked.
import type {
  HealthItem,
  PrivacyRequestDetail,
  RecountReport,
  RecountStockRow,
  SettlementState,
} from '@/api/commerceTypes';

// ---------- Setup checklist ----------
export function checklistCounts(items: HealthItem[]) {
  let green = 0;
  let redCritical = 0;
  let redWarning = 0;
  for (const i of items) {
    if (i.ok) green += 1;
    else if (i.critical) redCritical += 1;
    else redWarning += 1;
  }
  return { green, redCritical, redWarning, total: items.length };
}

// ---------- Reserved-stock recount ----------
export interface RecountPlan {
  /** Rows a confirmed recount would change. */
  fixable: RecountStockRow[];
  /** Rows that differ but were touched in the last minutes: left alone. */
  leftAlone: RecountStockRow[];
  /** Units held for nobody across the fixable rows (they would be given back). */
  held: number;
  /** Units orders hold that the rows do not show (they would be added). */
  underHeld: number;
}

export function recountPlan(report: RecountReport): RecountPlan {
  const fixable = report.stock.filter((r) => r.fixable);
  const leftAlone = report.stock.filter((r) => !r.fixable);
  let held = 0;
  let underHeld = 0;
  for (const r of fixable) {
    if (r.drift > 0) held += r.drift;
    else underHeld += -r.drift;
  }
  return { fixable, leftAlone, held, underHeld };
}

/** Coin debits are only listed by the server, so they alone never enable the button. */
export function canApplyRecount(report: RecountReport): boolean {
  return report.stock.some((r) => r.fixable) || report.coupons.length > 0;
}

// ---------- Privacy requests ----------
export function canEraseCustomer(
  req: PrivacyRequestDetail,
  identityTicked: boolean,
): { ok: boolean; why?: string } {
  if (req.kind !== 'delete') return { ok: false, why: 'This is a data-copy request, not a deletion.' };
  if (req.status !== 'pending') return { ok: false, why: `This request is already ${req.status}.` };
  if (!req.customer_id) return { ok: false, why: 'No account matches this request. Close it as done instead.' };
  const p = req.erasure_preview;
  if (!p) return { ok: false, why: 'The preview of what would be erased has not loaded.' };
  if (p.already_erased) return { ok: false, why: 'This account has already been erased.' };
  if (p.blockers.length > 0) return { ok: false, why: `Not yet: ${p.blockers.join('; ')}.` };
  if (!req.identity_verified && !identityTicked) {
    return { ok: false, why: 'This request came from the public form. Tick the box to confirm you checked who is asking.' };
  }
  return { ok: true };
}

// ---------- Ranges, months, files, weights ----------
const DAY_MS = 86_400_000;

export function dailyRangeError(from: string, to: string): string | null {
  if (!from || !to) return 'Choose both a from and a to date.';
  if (from > to) return 'The "from" date is after the "to" date.';
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days > 366) return 'Choose at most 366 days.';
  return null;
}

export function isMonth(v: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

const IST_OFFSET_MS = 5.5 * 3_600_000;

/** `YYYY-MM-DD` of a moment in India time. */
export function indiaDate(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** This month first, then back, as `YYYY-MM`. The months are India months, like the server's. */
export function monthChoices(now: Date, count: number): string[] {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  let y = ist.getUTCFullYear();
  let m = ist.getUTCMonth() + 1;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

export const SETTLEMENT_MAX_BYTES = 5 * 1024 * 1024;

export function fileProblem(f: { name: string; size: number }): string | null {
  if (!/\.csv$/i.test(f.name)) return 'Upload the settlement report as a CSV file. If it is an Excel file, use Save As CSV first.';
  if (f.size === 0) return 'The file is empty.';
  if (f.size > SETTLEMENT_MAX_BYTES) return 'The file is larger than 5 MB.';
  return null;
}

export function weightProblem(
  raw: string,
  min: number,
  max: number,
  opts: { allowBlank?: boolean } = {},
): string | null {
  const t = raw.trim();
  if (t === '') return opts.allowBlank ? null : 'Enter the weight in grams.';
  if (!/^\d+$/.test(t)) return 'Use a whole number of grams.';
  const n = Number(t);
  if (n < min || n > max) return `Enter a weight between ${min.toLocaleString('en-IN')} and ${max.toLocaleString('en-IN')} grams.`;
  return null;
}

// ---------- Labels ----------
export function settlementTone(s: SettlementState | string): 'success' | 'danger' | 'warning' | 'neutral' {
  if (s === 'matched') return 'success';
  if (s === 'amount_mismatch') return 'danger';
  if (s === 'unmatched') return 'warning';
  return 'neutral';
}

export function settlementLabel(s: SettlementState | string): string {
  switch (s) {
    case 'matched':
      return 'matched';
    case 'amount_mismatch':
      return 'amount differs';
    case 'unmatched':
      return 'not matched';
    case 'other':
      return 'other';
    default:
      return String(s).replace(/_/g, ' ');
  }
}

const MOVEMENT_LABELS: Record<string, string> = {
  reserve: 'Held for an order',
  release: 'Hold given back',
  sale: 'Sold (paid order)',
  ship: 'Shipped (field sales)',
  cancel: 'Cancelled, restocked',
  return: 'Returned, restocked',
  receive: 'Goods received',
  adjust: 'Corrected',
  recount: 'Counted',
  opening: 'Opening stock',
};

export function movementLabel(type: string): string {
  const known = MOVEMENT_LABELS[type];
  if (known) return known;
  const spaced = type.replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** 500 -> "500 g", 1500 -> "1.5 kg". */
export function gramsLabel(g: number): string {
  if (g >= 1000) return `${Number((g / 1000).toFixed(2))} kg`;
  return `${g} g`;
}

/** Colour of a privacy request status. */
export function privacyStatusTone(s: string): 'warning' | 'success' | 'neutral' | 'danger' {
  if (s === 'pending') return 'warning';
  if (s === 'done') return 'success';
  if (s === 'rejected') return 'danger';
  return 'neutral';
}
