import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import type { Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/primitives';
import { BULK_LIMIT, bulkProblems } from '@/lib/bulk';
import type { BulkResult } from '@/lib/bulk';
import { useActionRunner } from '@/lib/useActionRunner';
import type { Selection } from '@/lib/useSelection';

/** The tick-box column, with a box in the header for the whole page. */
export function pickColumn<T extends { id: string }>(
  selection: Selection,
  rows: T[],
  nameOf: (row: T) => string,
): Column<T> {
  const named = (list: T[]) => list.map((r) => ({ id: r.id, name: nameOf(r) }));
  const all = rows.length > 0 && rows.every((r) => selection.has(r.id));
  return {
    key: 'pick',
    label: 'Select',
    header: (
      <input
        type="checkbox"
        aria-label="Select everything on this page"
        checked={all}
        onChange={() => selection.set(named(rows), !all)}
        onClick={(e) => e.stopPropagation()}
      />
    ),
    render: (r) => (
      <input
        type="checkbox"
        aria-label={`Select ${nameOf(r)}`}
        checked={selection.has(r.id)}
        onChange={(e) => selection.set(named([r]), e.target.checked)}
        onClick={(e) => e.stopPropagation()}
      />
    ),
  };
}

export interface BulkAction {
  /** Button text, such as "Mark packed". */
  label: string;
  /** What will happen, in plain words, for the confirmation. */
  explain: ReactNode;
  call: (ids: string[]) => Promise<BulkResult>;
}

/** Appears once rows are ticked: what is chosen, what can be done with it, and what did not work. */
export function BulkBar({
  selection,
  noun,
  actions,
  refresh,
}: {
  selection: Selection;
  /** One of them, such as "order". */
  noun: string;
  actions: BulkAction[];
  /** Data to read again afterwards. */
  refresh: readonly unknown[][];
}) {
  const qc = useQueryClient();
  const [asking, setAsking] = useState<BulkAction | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const reload = () => refresh.forEach((queryKey) => void qc.invalidateQueries({ queryKey }));
  const runner = useActionRunner(reload);
  const count = `${selection.size} ${noun}${selection.size === 1 ? '' : 's'}`;
  const tooMany = selection.size > BULK_LIMIT;

  const run = (action: BulkAction) =>
    runner
      .run(action.label, () => action.call(selection.ids), {
        checkFirst: true,
        success: (r) => `${action.label}: ${r.done} done${r.failed ? `, ${r.failed} not done` : ''}`,
        onSuccess: (r) => {
          setProblems(bulkProblems(r, selection.nameOf));
          // What failed stays ticked, so it can be looked at or tried again.
          selection.set(r.results.filter((x) => x.ok).map((x) => ({ id: x.id, name: '' })), false);
          reload();
        },
      })
      .finally(() => setAsking(null));

  return (
    <>
      {problems.length > 0 && (
        <Notice tone="warning" className="mb-3">
          <ul className="space-y-0.5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <button className="mt-1 underline" onClick={() => setProblems([])}>
            Close
          </button>
        </Notice>
      )}
      {selection.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <span>{count} chosen</span>
          {actions.map((a) => (
            <Button
              key={a.label}
              variant="secondary"
              className="h-8 px-3"
              disabled={runner.isBusy || tooMany}
              onClick={() => setAsking(a)}
            >
              {a.label}
            </Button>
          ))}
          <button className="text-xs underline" onClick={selection.clear}>
            Clear
          </button>
          {tooMany && <span className="text-xs text-warning">At most {BULK_LIMIT} at a time for these buttons.</span>}
        </div>
      )}
      <ConfirmDialog
        open={!!asking}
        title={asking ? `${asking.label}: ${count}?` : ''}
        confirmLabel={asking?.label ?? ''}
        busy={runner.isBusy}
        onClose={() => setAsking(null)}
        onConfirm={() => asking && void run(asking)}
      >
        {asking?.explain}
      </ConfirmDialog>
    </>
  );
}
