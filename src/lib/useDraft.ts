import { useCallback, useEffect, useState } from 'react';

/**
 * Text kept in this browser tab's session storage, so a half-written reply
 * survives a reload or a forced sign-in. Storage can be full or blocked (private
 * mode): then it quietly behaves like plain state.
 */
export function useDraft(key: string): [string, (v: string) => void, () => void] {
  const storageKey = `organikaly.admin.draft.${key}`;
  const [value, setValue] = useState<string>(() => {
    try {
      return sessionStorage.getItem(storageKey) ?? '';
    } catch {
      return '';
    }
  });

  // A different ticket opens: load its draft.
  useEffect(() => {
    try {
      setValue(sessionStorage.getItem(storageKey) ?? '');
    } catch {
      setValue('');
    }
  }, [storageKey]);

  const set = useCallback(
    (v: string) => {
      setValue(v);
      try {
        if (v) sessionStorage.setItem(storageKey, v);
        else sessionStorage.removeItem(storageKey);
      } catch {
        /* storage unavailable: keep it in memory only */
      }
    },
    [storageKey],
  );
  const clear = useCallback(() => set(''), [set]);
  return [value, set, clear];
}
