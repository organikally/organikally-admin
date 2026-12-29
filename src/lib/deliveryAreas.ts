// The delivery areas editor: one row per area, checked here before it goes to the server.
import { formatPaise } from '@/lib/format';
import { paiseToInput, parseRupees } from '@/lib/money';
import type { DeliveryArea, DeliveryAreaInput } from '@/api/marketingTypes';

export interface AreaRow {
  name: string;
  prefixes: string; // typed with spaces or commas
  flat_fee: string; // rupees
  /** Blank = use the store-wide free-shipping amount. */
  free_threshold: string; // rupees
  transit: string;
}

export const MAX_AREAS = 50;
export const MAX_FEE_RUPEES = 100_000;

export const EMPTY_AREA: AreaRow = { name: '', prefixes: '', flat_fee: '', free_threshold: '', transit: '' };

export function splitPrefixes(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function areaToRow(a: DeliveryArea): AreaRow {
  return {
    name: a.name,
    prefixes: (a.pincode_prefixes ?? []).join(', '),
    flat_fee: paiseToInput(a.flat_fee_paise),
    free_threshold: a.free_shipping_threshold_paise == null ? '' : paiseToInput(a.free_shipping_threshold_paise),
    transit: a.transit ?? '',
  };
}

export function areasToRows(areas: DeliveryArea[] | undefined): AreaRow[] {
  return (areas ?? []).map(areaToRow);
}

function amountOrZero(raw: string): { ok: true; rupees: number } | { ok: false; error: string } {
  const t = raw.trim();
  if (t === '' || /^0+(\.0{0,2})?$/.test(t)) return { ok: true, rupees: 0 };
  const p = parseRupees(t);
  return p.ok ? { ok: true, rupees: p.paise / 100 } : { ok: false, error: p.error };
}

export interface AreaResult {
  /** What the server is sent, when every row is fine. */
  areas: DeliveryAreaInput[];
  /** One sentence per problem, naming the area. */
  problems: string[];
}

export function buildAreas(rows: AreaRow[]): AreaResult {
  const problems: string[] = [];
  const areas: DeliveryAreaInput[] = [];
  if (rows.length > MAX_AREAS) problems.push(`Use at most ${MAX_AREAS} areas.`);
  const seen = new Map<string, string>();
  const names = new Set<string>();
  rows.forEach((r, i) => {
    const label = r.name.trim() || `Area ${i + 1}`;
    const name = r.name.trim();
    if (!name) problems.push(`${label}: give it a name.`);
    else if (name.length > 40) problems.push(`${label}: the name can be at most 40 characters.`);

    const prefixes = splitPrefixes(r.prefixes);
    if (prefixes.length === 0) problems.push(`${label}: add at least one pincode start, for example 110.`);
    const bad = prefixes.find((p) => !/^\d{1,6}$/.test(p));
    if (bad) problems.push(`${label}: "${bad}" is not a pincode start. Use 1 to 6 digits.`);
    for (const p of prefixes) {
      const other = seen.get(p);
      if (other && other !== label) problems.push(`${label}: "${p}" is already used by ${other}.`);
      else seen.set(p, label);
    }

    const key = name.toLowerCase();
    if (name && names.has(key)) problems.push(`${label}: another area has the same name.`);
    names.add(key);

    const fee = amountOrZero(r.flat_fee);
    if (!fee.ok) problems.push(`${label}: delivery fee. ${fee.error}`);
    else if (fee.rupees > MAX_FEE_RUPEES) problems.push(`${label}: the delivery fee can be at most ₹1,00,000.`);
    let threshold: number | null = null;
    if (r.free_threshold.trim() !== '') {
      const t = amountOrZero(r.free_threshold);
      if (!t.ok) problems.push(`${label}: free delivery amount. ${t.error}`);
      else threshold = t.rupees;
    }
    const transit = r.transit.trim();
    if (transit.length > 60) problems.push(`${label}: the delivery time can be at most 60 characters.`);

    if (fee.ok) {
      areas.push({
        name,
        pincode_prefixes: prefixes,
        flat_fee: fee.rupees,
        free_shipping_threshold: threshold,
        transit: transit || null,
      });
    }
  });
  return { areas, problems };
}

/** True when the rows differ from the saved areas (so Save lights up). */
export function areasChanged(saved: DeliveryArea[] | undefined, rows: AreaRow[]): boolean {
  return JSON.stringify(areasToRows(saved)) !== JSON.stringify(rows.map((r) => ({
    ...r,
    name: r.name.trim(),
    prefixes: splitPrefixes(r.prefixes).join(', '),
    transit: r.transit.trim(),
  })));
}

/** One line a shop owner can read: what a shopper in this area will see. */
export function areaSentence(a: DeliveryAreaInput, storeWideFreePaise: number): string {
  const fee = a.flat_fee === 0 ? 'Free delivery' : `${formatPaise(Math.round(a.flat_fee * 100))} delivery`;
  const free =
    a.free_shipping_threshold == null
      ? storeWideFreePaise > 0
        ? `free above ${formatPaise(storeWideFreePaise)}`
        : 'always free'
      : a.free_shipping_threshold === 0
        ? 'always free'
        : `free above ${formatPaise(Math.round(a.free_shipping_threshold * 100))}`;
  return `${fee}, ${free}${a.transit ? `, ${a.transit}` : ''}`;
}
