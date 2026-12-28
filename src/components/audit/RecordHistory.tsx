import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { HttpError } from '@/api/httpError';
import { storeApi } from '@/api/storeClient';
import { Button, Card, CardHeader } from '@/components/ui/primitives';
import { computeDiff, formatAuditValue, historyLine, humanizeKey } from '@/lib/audit';
import { errorMessage } from '@/lib/errors';
import { dateTime } from '@/lib/format';

const FIRST = 8;

/** Who did what to this record, newest first: staff, the customer and the system itself. */
export function RecordHistory({ id, version }: { id: string; /** Changes whenever the record does, so its history is read again. */ version?: string | null }) {
  const [all, setAll] = useState(false);
  const history = useQuery({
    queryKey: ['store', 'history', id, version],
    queryFn: () => storeApi.history(id),
    placeholderData: (prev) => prev,
    staleTime: 0,
  });
  const items = history.data?.items ?? [];
  // Not every role may read it: then the panel is simply not there.
  if (history.error instanceof HttpError && history.error.status === 403) return null;
  return (
    <Card>
      <CardHeader title="Who did what" subtitle="Staff, the customer and the system, newest first" />
      {history.isError ? (
        <p className="text-xs text-danger">{errorMessage(history.error)}</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-ink-faint">{history.isLoading ? 'Loading…' : 'Nothing recorded yet.'}</p>
      ) : (
        <ol className="space-y-3 text-sm">
          {(all ? items : items.slice(0, FIRST)).map((e) => {
            const { who, what } = historyLine(e);
            return (
              <li key={e.id} className="border-l-2 border-line pl-3">
                <div className={e.outcome === 'failure' ? 'text-danger' : 'text-ink'}>
                  <span className="font-medium">{who}</span> · {what}
                </div>
                <div className="tnum text-xs text-ink-faint">{dateTime(e.at)}</div>
                {computeDiff(e.before, e.after)
                  .changed.slice(0, 6)
                  .map((c) => (
                    <div key={c.key} className="break-words text-xs text-ink-muted">
                      {humanizeKey(c.key)}:{' '}
                      {c.kind === 'changed' && `${formatAuditValue(c.key, c.before)} → `}
                      {formatAuditValue(c.key, c.kind === 'removed' ? c.before : c.after)}
                    </div>
                  ))}
              </li>
            );
          })}
        </ol>
      )}
      {items.length > FIRST && (
        <Button variant="ghost" className="mt-3 h-8 px-2 text-xs" onClick={() => setAll(!all)}>
          {all ? 'Show less' : `Show all ${items.length}`}
        </Button>
      )}
    </Card>
  );
}
