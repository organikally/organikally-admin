import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { couponToForm, couponToInput, EMPTY_COUPON } from '../src/lib/couponForm.ts';
import { fromLocalInput, toLocalInput } from '../src/lib/format.ts';
import type { Coupon, CouponInput } from '../src/api/types.ts';

/** Runs `check` as if this computer's clock were set to each place. */
function inZones(check: (zone: string) => void) {
  const was = process.env.TZ;
  try {
    for (const zone of ['Asia/Kolkata', 'UTC']) {
      process.env.TZ = zone;
      check(zone);
    }
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
}

const coupon = (o: Partial<Coupon>) =>
  ({ id: 'c1', code: 'DIWALI', type: 'percent', percent_off: 10, applies_to: 'all', product_ids: [], active: true, ...o }) as Coupon;

/** What the server sends back after a save: the same moment, without a zone. */
const stored = (input: CouponInput) =>
  coupon({ starts_at: input.starts_at?.replace(/Z$/, ''), ends_at: input.ends_at?.replace(/Z$/, '') });

test('opening and saving a coupon, twice, keeps its start and end at the same moment', () => {
  inZones((zone) => {
    let c = coupon({ starts_at: '2026-12-29T18:30:00', ends_at: '2026-12-31T18:29:59' });
    for (const save of [1, 2]) {
      const sent = couponToInput(couponToForm(c), c);
      assert.equal(sent.starts_at, '2026-12-29T18:30:00.000Z', `${zone}, save ${save}`);
      assert.equal(sent.ends_at, '2026-12-31T18:29:59.000Z', `${zone}, save ${save}`);
      c = stored(sent);
    }
  });
});

test('a date box shows the server moment on this device clock, and gives the same moment back', () => {
  inZones((zone) => {
    const shown = zone === 'UTC' ? '2026-12-29T18:30' : '2026-12-30T00:00';
    // With or without a zone, with or without fractions: the server sends all of these.
    for (const iso of ['2026-12-29T18:30:00', '2026-12-29T18:30:00Z', '2026-12-29T18:30:00+00:00', '2026-12-30T00:00:00+05:30']) {
      assert.equal(toLocalInput(iso), shown, `${zone} ${iso}`);
      assert.equal(fromLocalInput(shown), '2026-12-29T18:30:00.000Z', zone);
    }
    assert.equal(fromLocalInput(toLocalInput('2026-12-29T18:30:42.500000'), '2026-12-29T18:30:42.500000'), '2026-12-29T18:30:42.500Z');
  });
});

test('a changed date is sent as typed, and a cleared one is sent as nothing', () => {
  inZones((zone) => {
    const c = coupon({ starts_at: '2026-12-29T18:30:42' });
    const typed = couponToInput({ ...couponToForm(c), starts_at: '2027-01-05T10:15' }, c);
    assert.equal(typed.starts_at, zone === 'UTC' ? '2027-01-05T10:15:00.000Z' : '2027-01-05T04:45:00.000Z');
    assert.equal(couponToInput({ ...couponToForm(c), starts_at: '' }, c).starts_at, null);
    assert.equal(couponToInput({ ...EMPTY_COUPON, ends_at: '2027-01-05T10:15' }).ends_at, typed.starts_at);
  });
  assert.equal(toLocalInput(null), '');
  assert.equal(toLocalInput('not a date'), '');
});

test('a mistyped year stops the save instead of leaving a coupon that never ends', () => {
  // Browsers let a person type a year of up to six digits.
  assert.throws(() => couponToInput({ ...EMPTY_COUPON, ends_at: '20261-01-05T10:15' }), /year/);
  assert.throws(() => fromLocalInput('20261-01-05T10:15', '2026-12-29T18:30:00'), /year/);
});

test('no screen cuts or converts a date by hand for a date-and-time box', () => {
  const src = new URL('../src/', import.meta.url);
  const byHand = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .filter((f) => {
      const code = readFileSync(new URL(f, src), 'utf8');
      return /slice\(0, ?16\)|getTimezoneOffset/.test(code) || (code.includes('"datetime-local"') && /new Date\([^)]+\)\.toISOString/.test(code));
    });
  assert.deepEqual(byHand, []);
});
