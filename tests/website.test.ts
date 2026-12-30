import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as w from '../src/lib/websiteContent.ts';
import * as img from '../src/lib/imageResize.ts';
import { auditActionLabel, auditEntityLabel, auditEventLabel } from '../src/lib/audit.ts';

test('moving an item up or down never leaves the list', () => {
  assert.deepEqual(w.moveItem(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(w.moveItem(['a', 'b', 'c'], 1, 1), ['a', 'c', 'b']);
  const list = ['a', 'b'];
  assert.equal(w.moveItem(list, 0, -1), list);
  assert.equal(w.moveItem(list, 1, 1), list);
  assert.deepEqual(w.removeAt(['a', 'b', 'c'], 1), ['a', 'c']);
});

test('a new banner gets a name no other banner has', () => {
  assert.equal(w.newBannerId('Diwali Sale!', []), 'diwali-sale');
  assert.equal(w.newBannerId('Diwali Sale!', ['diwali-sale']), 'diwali-sale-2');
  assert.equal(w.newBannerId('Diwali Sale!', ['diwali-sale', 'diwali-sale-2']), 'diwali-sale-3');
  assert.equal(w.newBannerId('   ', []), 'banner');
  assert.ok(w.newBannerId('x'.repeat(100), []).length <= 40);
});

test('a path on the website is previewed from the website address', () => {
  assert.equal(w.assetUrl('/media/a.jpg'), 'https://organikaly.com/media/a.jpg');
  assert.equal(w.assetUrl('/media/a.jpg', 'https://shop.example.in/'), 'https://shop.example.in/media/a.jpg');
  assert.equal(w.assetUrl('https://cdn.example.in/a.jpg'), 'https://cdn.example.in/a.jpg');
  assert.equal(w.assetUrl('//evil.example/a.jpg'), '//evil.example/a.jpg');
  assert.equal(w.assetUrl('  '), '');
  assert.equal(w.assetUrl(null), '');
});

const saved = [
  { id: 'b1', title: 'Hello', body: '', cta_label: '', cta_href: '/store/', image_url: '/a.jpg', phone_image_url: null, film_url: null, phone_film_url: null, alt: '', ground: '#e9dccb', active: true, starts_at: '2026-01-01T10:00:00+00:00', ends_at: null },
];

test('banners go back to the server as they came, with blanks sent as nothing', () => {
  const drafts = w.toBannerDrafts(saved);
  assert.equal(drafts[0].phone_image_url, '');
  const out = w.bannersToInput(drafts, saved);
  assert.equal(out[0].phone_image_url, null);
  assert.equal(out[0].ends_at, null);
  // A date nobody touched is sent back as the exact moment the server gave.
  assert.equal(new Date(out[0].starts_at as string).getTime(), new Date('2026-01-01T10:00:00Z').getTime());
  drafts[0].cta_href = '  ';
  assert.equal(w.bannersToInput(drafts, saved)[0].cta_href, '/store/');
});

test('a banner problem is said in plain words', () => {
  const b = w.emptyBanner('x');
  assert.match(w.bannerProblem(b), /title/i);
  b.title = 'T';
  assert.match(w.bannerProblem(b), /picture/i);
  b.image_url = '/a.jpg';
  assert.equal(w.bannerProblem(b), '');
  b.ground = 'red';
  assert.match(w.bannerProblem(b), /colour/i);
  b.ground = '#112233';
  b.starts_at = '2026-05-02T10:00';
  b.ends_at = '2026-05-01T10:00';
  assert.match(w.bannerProblem(b), /end date/i);
});

test('banner state follows the switch and the dates', () => {
  const now = new Date('2026-05-10T12:00:00');
  assert.equal(w.bannerState({ active: false, starts_at: '', ends_at: '' }, now), 'off');
  assert.equal(w.bannerState({ active: true, starts_at: '', ends_at: '' }, now), 'showing');
  assert.equal(w.bannerState({ active: true, starts_at: '2026-05-11T00:00', ends_at: '' }, now), 'waiting');
  assert.equal(w.bannerState({ active: true, starts_at: '', ends_at: '2026-05-10T11:00' }, now), 'finished');
});

test('categories in use but not listed are offered, ignoring capital letters', () => {
  const inUse = [{ name: 'Oils', count: 5 }, { name: 'Pulses', count: 2 }, { name: ' ', count: 1 }];
  assert.deepEqual(w.missingCategories(inUse, [{ name: 'oils' }]), [{ name: 'Pulses', count: 2 }]);
  assert.deepEqual(w.missingCategories(inUse, []).length, 2);
});

test('the home page shows the first four starters that are on sale and in stock', () => {
  const shop: Record<string, { status: 'draft' | 'published' | 'archived'; in_stock?: boolean }> = {
    a: { status: 'published', in_stock: false },
    b: { status: 'draft', in_stock: true },
    c: { status: 'published', in_stock: true },
    d: { status: 'published' },
    e: { status: 'published', in_stock: true },
    f: { status: 'published', in_stock: true },
    g: { status: 'published', in_stock: true },
  };
  const find = (k: string) => shop[k];
  assert.deepEqual(w.startersShown(['a', 'b', 'c', 'd', 'e', 'f', 'g'], find), ['c', 'd', 'e', 'f']);
  assert.match(w.starterNote(shop.a), /out of stock/i);
  assert.match(w.starterNote(shop.b), /hidden/i);
  assert.match(w.starterNote(undefined), /not found/i);
  assert.equal(w.starterNote(shop.c), '');
});

test('links and delivery wording are sent trimmed, with empty links as nothing', () => {
  const patch = w.linksToPatch({ ...w.toLinksDraft({ links: {}, delivery: { dispatch: '1', transit: '2', refund: '3' } } as never), instagram: ' https://i.example/x ', closed_message: ' ' });
  assert.equal(patch.links.instagram, 'https://i.example/x');
  assert.equal(patch.links.whatsapp_number, null);
  assert.equal(patch.closed_message, null);
  assert.deepEqual(patch.delivery, { dispatch: '1', transit: '2', refund: '3' });
});

test('nutrition rows: empty rows are dropped and half-filled rows are explained', () => {
  const rows = [{ label: ' Energy ', value: '900 kcal', sub: false }, { label: '', value: '', sub: false }];
  assert.deepEqual(w.cleanNutritionRows(rows), [{ label: 'Energy', value: '900 kcal', sub: false }]);
  assert.equal(w.nutritionProblem(rows, '100 g'), '');
  assert.equal(w.nutritionProblem([], ''), '');
  assert.match(w.nutritionProblem(rows, ''), /per/);
  assert.match(w.nutritionProblem([{ label: 'Fat', value: '', sub: false }], '100 g'), /name and a figure/);
  assert.match(w.nutritionProblem([{ label: 'Fat', value: '1 g', sub: true }], '100 g'), /first row/);
});

test('pictures are shrunk to 1600 px on the long side and never enlarged', () => {
  assert.deepEqual(img.fitWithin(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(img.fitWithin(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(img.fitWithin(800, 600), { width: 800, height: 600 });
  assert.deepEqual(img.fitWithin(1600, 1600), { width: 1600, height: 1600 });
  assert.ok(img.fitWithin(100000, 1).height >= 1);
});

test('only still pictures are redrawn; films and animated pictures go up as they are', () => {
  assert.equal(img.canResize('image/jpeg'), true);
  assert.equal(img.canResize('image/png'), true);
  assert.equal(img.canResize('image/gif'), false);
  assert.equal(img.canResize('image/svg+xml'), false);
  assert.equal(img.canResize('video/mp4'), false);
});

test('without a browser the original file is kept', async () => {
  const file = new File(['abc'], 'a.jpg', { type: 'image/jpeg' });
  assert.equal(await img.prepareImage(file), file);
  const film = new File(['abc'], 'a.mp4', { type: 'video/mp4' });
  assert.equal(await img.prepareImage(film), film);
});

test('website changes read plainly in the history', () => {
  assert.equal(auditActionLabel('store_content.update'), 'Website content changed');
  assert.equal(auditActionLabel('store_product.pack_change'), 'Pack size or unit changed');
  assert.equal(auditEventLabel('store_content.update'), 'Website content changed');
  assert.equal(auditEntityLabel('store_content'), 'Website content');
});

import * as app from '../src/lib/appContent.ts';

test('the app home screen always lists all seven parts, missing ones last and on', () => {
  const s = app.normalizeSections([{ key: 'recipes', on: false }, { key: 'club', on: true }, { key: 'club', on: false }]);
  assert.equal(s.length, 7);
  assert.deepEqual(s.slice(0, 2), [{ key: 'recipes', on: false }, { key: 'club', on: true }]);
  assert.ok(s.slice(2).every((x) => x.on));
  assert.equal(app.normalizeSections(undefined).length, 7);
});

test('app content round-trips: hidden, new and first are kept as they were', () => {
  const saved = {
    banners: [{ id: 'b1', title: 'Hi', body: '', image_url: '/m/a.jpg', link: '/recipes', audience: 'members' as const, active: true, starts_at: null, ends_at: null }],
    sections: app.EMPTY_APP.sections,
    hidden: ['p1'],
    new: [{ product_id: 'p2', until: '2027-02-10T18:29:59.000Z' }],
    first: ['p3', 'p2'],
  };
  const draft = app.toAppDraft({ app: saved });
  assert.equal(draft.banners[0].audience, 'members');
  assert.deepEqual(draft.first, ['p3', 'p2']);
  assert.deepEqual(app.appToInput(draft, saved), saved);
});

test('switching a product off in the app also takes it off the "shown first" list', () => {
  let d = app.setShownFirst(app.EMPTY_APP, 'p1', true);
  d = app.setShownFirst(d, 'p1', true);
  assert.deepEqual(d.first, ['p1']);
  d = app.setShownInApp(d, 'p1', false);
  assert.deepEqual(d.hidden, ['p1']);
  assert.deepEqual(d.first, []);
  assert.deepEqual(app.setShownInApp(d, 'p1', true).hidden, []);
});

test('a "New until" day sends the end of that day; clearing it removes the tag', () => {
  let d = app.setNewUntil(app.EMPTY_APP, 'p1', '2027-03-01');
  const out = app.appToInput(d);
  assert.equal(out.new.length, 1);
  assert.equal(out.new[0].product_id, 'p1');
  assert.equal(app.toDayInput(out.new[0].until), '2027-03-01');
  d = app.setNewUntil(d, 'p1', '');
  assert.deepEqual(app.appToInput(d).new, []);
});

test('app banner problems are named in plain words', () => {
  const b = app.emptyAppBanner('x');
  assert.match(app.appBannerProblem(b), /title/);
  assert.match(app.appBannerProblem({ ...b, title: 'A' }), /picture/);
  assert.equal(app.appBannerProblem({ ...b, title: 'A', image_url: '/a.jpg' }), '');
  assert.match(app.appBannerProblem({ ...b, title: 'A', image_url: '/a.jpg', starts_at: '2027-01-02T10:00', ends_at: '2027-01-01T10:00' }), /end date/);
});
