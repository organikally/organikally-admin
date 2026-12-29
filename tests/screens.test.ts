import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SetupChecklist } from '../src/components/store/SetupChecklist.tsx';
import { RecordHistory } from '../src/components/audit/RecordHistory.tsx';
import type { HealthItem } from '../src/api/commerceTypes.ts';

/** The text a screen shows when the server has already answered with `data`. */
function shown(screen: ReactElement, key: unknown[], data: unknown): string {
  const client = new QueryClient();
  client.setQueryData(key, data);
  const html = renderToStaticMarkup(
    createElement(StaticRouter, { location: '/' }, createElement(QueryClientProvider, { client }, screen)),
  );
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

const row = (o: Partial<HealthItem>): HealthItem => ({ key: 'email', label: 'Customer email', ok: true, status: 'green', critical: true, detail: 'Email is set up.', ...o });
const backup = (ok: boolean) =>
  row({ key: 'backup', label: 'Daily backup', ok, status: ok ? 'green' : 'red', critical: false, detail: ok ? 'The last copy is 5 hours old.' : 'No copy was made in the last 2 days.' });
const checklist = (items: HealthItem[], compact = false) =>
  shown(createElement(SetupChecklist, { compact }), ['store', 'health-checks'], {
    ready: items.every((i) => i.ok || !i.critical), all_green: items.every((i) => i.ok), production: true, items,
  });

test('a checklist row this page has never heard of is shown like any other', () => {
  const red = checklist([row({}), backup(false)]);
  assert.match(red, /Everything that blocks selling is in place/);
  assert.match(red, /1 of 2 ready/);
  assert.match(red, /Daily backup worth fixing No copy was made in the last 2 days\./);
  assert.doesNotMatch(red, /blocks selling No copy/);

  const green = checklist([row({}), backup(true)]);
  assert.match(green, /2 of 2 ready/);
  assert.match(green, /Daily backup The last copy is 5 hours old\./);
  assert.doesNotMatch(green, /worth fixing/);

  assert.match(checklist([row({}), backup(false)], true), /Daily backup/); // the dashboard strip shows it too
  assert.equal(checklist([row({}), backup(true)], true).trim(), '');
});

test('an amber row is worth fixing and never says it blocks selling', () => {
  const amber = row({ key: 'backup', label: 'Database backup', ok: false, status: 'amber', critical: false, detail: 'The last backup is 5 hours old (1.2 MB), but it is only on the server.' });
  const text = checklist([row({}), amber]);
  assert.match(text, /Everything that blocks selling is in place/);
  assert.match(text, /Database backup worth fixing The last backup is 5 hours old/);
  assert.match(checklist([row({}), amber], true), /Database backup/);
});

test('"Who did what" shows an edit in plain words', () => {
  const text = shown(createElement(RecordHistory, { id: 'r1' }), ['store', 'history', 'r1', undefined], {
    items: [{
      id: 'a1', at: '2026-12-29T04:30:00+00:00', action: 'route.update', outcome: 'success', actor_name: 'Meena', actor_role: 'asm',
      before: { day_of_week: 0, active: true }, after: { day_of_week: 2, active: false },
    }],
  });
  assert.match(text, /Meena · update/);
  assert.match(text, /Visit day: Monday → Wednesday/);
  assert.match(text, /Active: Yes → No/);
});
