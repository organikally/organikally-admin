import { useCallback, useMemo, useState } from 'react';

/** Ticked rows of a table. Ticks stay while paging; `names` remembers what each one is called. */
export function useSelection() {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const set = useCallback((rows: { id: string; name: string }[], on: boolean) => {
    setNames((old) => {
      const next = new Map(old);
      for (const r of rows) {
        if (on) next.set(r.id, r.name);
        else next.delete(r.id);
      }
      return next;
    });
  }, []);
  const clear = useCallback(() => setNames(new Map()), []);
  return useMemo(
    () => ({
      ids: [...names.keys()],
      size: names.size,
      has: (id: string) => names.has(id),
      nameOf: (id: string) => names.get(id) ?? id.slice(-6),
      set,
      clear,
    }),
    [names, set, clear],
  );
}

export type Selection = ReturnType<typeof useSelection>;
