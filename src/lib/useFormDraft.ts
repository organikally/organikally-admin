import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

/**
 * A form filled from a server record. Fresh data replaces the form only while nobody has typed in
 * it, so a refresh in the background never wipes unsaved work. `key` is the record's id: opening
 * another record always starts from that record.
 *
 * Call `saved()` once a save succeeds: what is on screen then counts as the server's own copy.
 */
export function useFormDraft<S, D>(
  key: string,
  source: S | undefined,
  toDraft: (source: S) => D,
  empty: D,
): [D, Dispatch<SetStateAction<D>>, () => void] {
  const [draft, setDraft] = useState<D>(empty);
  const now = useRef(draft);
  now.current = draft;
  const base = useRef({ key, text: JSON.stringify(empty) });
  const convert = useRef(toDraft);
  convert.current = toDraft;

  useEffect(() => {
    if (source === undefined) return;
    const next = convert.current(source);
    const untouched = JSON.stringify(now.current) === base.current.text;
    if (untouched || base.current.key !== key) setDraft(next);
    base.current = { key, text: JSON.stringify(next) };
  }, [key, source]);

  const saved = useCallback(() => {
    base.current.text = JSON.stringify(now.current);
  }, []);
  return [draft, setDraft, saved];
}
