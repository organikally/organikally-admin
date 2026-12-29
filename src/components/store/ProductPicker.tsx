import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Button } from '@/components/ui/primitives';
import { SearchInput } from '@/components/ui/Filters';
import { Pill } from '@/components/ui/StatusPill';
import { errorMessage } from '@/lib/errors';
import { useDebounced } from '@/lib/useDebounced';
import { moveItem, removeAt, starterNote, startersShown, STARTERS_SHOWN } from '@/lib/websiteContent';
import type { StoreProductAdmin } from '@/api/types';

/**
 * Search the shop's products and pick some. Used for "Start with these" on the website screen
 * and for the products a coupon applies to. `by` says what is stored: the product's id or its web name (slug).
 */
export function ProductPicker({
  value,
  onChange,
  by,
  max,
  ordered = false,
  stockNotes = false,
}: {
  value: string[];
  onChange: (keys: string[]) => void;
  by: 'id' | 'slug';
  max?: number;
  /** Show move up / move down, because the order matters. */
  ordered?: boolean;
  /** Say when a chosen product is hidden or out of stock. */
  stockNotes?: boolean;
}) {
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 300);
  const keyOf = (p: StoreProductAdmin) => (by === 'id' ? p.id : p.slug);

  // The shop's products, to name what is already chosen. Searching below asks the server again.
  const known = useQuery({
    queryKey: ['store', 'products', 'picker'],
    queryFn: () => storeApi.products.list({ page_size: 100 }),
    staleTime: 60_000,
  });
  const found = useQuery({
    queryKey: ['store', 'products', 'picker', { q: debounced }],
    queryFn: () => storeApi.products.list({ q: debounced, page_size: 12 }),
    enabled: debounced.trim().length > 0,
  });

  const byKey = useMemo(() => {
    const m = new Map<string, StoreProductAdmin>();
    for (const p of [...(known.data?.items ?? []), ...(found.data?.items ?? [])]) m.set(keyOf(p), p);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known.data, found.data, by]);

  const shown = stockNotes && !known.isLoading ? startersShown(value, (k) => byKey.get(k)).map((k) => byKey.get(k)?.name ?? k) : [];
  const full = max !== undefined && value.length >= max;
  const results = (found.data?.items ?? []).filter((p) => p.status !== 'archived');

  return (
    <div className="space-y-3">
      {value.length === 0 ? (
        <p className="text-sm text-ink-faint">No products chosen yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-chip border border-line">
          {value.map((key, i) => {
            const p = byKey.get(key);
            const note = stockNotes ? starterNote(known.isLoading ? { status: 'published' } : p) : '';
            return (
              <li key={key} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                {p?.images?.[0] ? (
                  <img src={p.images[0]} alt="" className="h-9 w-9 shrink-0 rounded-chip border border-line object-cover" loading="lazy" />
                ) : (
                  <span className="h-9 w-9 shrink-0 rounded-chip bg-surface" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p ? p.name : known.isLoading ? 'Loading…' : 'A product that was removed'}</div>
                  {note && <div className="text-xs text-warning">{note}</div>}
                </div>
                {ordered && (
                  <>
                    <button type="button" className="p-1 text-ink-faint hover:text-ink disabled:opacity-30" disabled={i === 0} aria-label="Move up" onClick={() => onChange(moveItem(value, i, -1))}>
                      <ArrowUp className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                    <button type="button" className="p-1 text-ink-faint hover:text-ink disabled:opacity-30" disabled={i === value.length - 1} aria-label="Move down" onClick={() => onChange(moveItem(value, i, 1))}>
                      <ArrowDown className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </>
                )}
                <button type="button" className="p-1 text-ink-faint hover:text-danger" aria-label="Remove" onClick={() => onChange(removeAt(value, i))}>
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {stockNotes && value.length > 0 && !known.isLoading && (
        <p className="text-xs text-ink-muted">
          The website shows the first {STARTERS_SHOWN} that are on sale and in stock
          {shown.length > 0 ? `: ${shown.join(', ')}.` : '. None of these qualify right now.'}
        </p>
      )}

      {full ? (
        <p className="text-xs text-ink-faint">You can choose up to {max} products. Remove one to add another.</p>
      ) : (
        <div className="space-y-2">
          <SearchInput value={q} onChange={setQ} placeholder="Search products by name…" />
          {known.isError && <p className="text-xs text-danger">{errorMessage(known.error)}</p>}
          {found.isError && <p className="text-xs text-danger">{errorMessage(found.error)}</p>}
          {debounced.trim() && !found.isLoading && results.length === 0 && !found.isError && (
            <p className="text-xs text-ink-faint">No product matches that.</p>
          )}
          {results.length > 0 && (
            <ul className="divide-y divide-line rounded-chip border border-line">
              {results.map((p) => {
                const on = value.includes(keyOf(p));
                return (
                  <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium">{p.name}</span>
                      <span className="ml-2 text-xs text-ink-faint">{p.category}</span>
                    </div>
                    {p.status !== 'published' && <Pill tone="neutral">{p.status}</Pill>}
                    <Button variant="ghost" className="h-8 px-2.5" disabled={on} onClick={() => { onChange([...value, keyOf(p)]); setQ(''); }}>
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      {on ? 'Added' : 'Add'}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
