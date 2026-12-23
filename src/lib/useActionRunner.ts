// One place that runs a write action (refund, cancel, reply, resend ...) so every
// screen behaves the same way:
//   - one action at a time per screen: a second click while one is running is ignored
//     (a ref, so it holds even when two clicks land before React re-renders);
//   - every failure becomes a plain sentence, as a toast or inline in the dialog;
//   - when the record changed under the user (409), or when no answer arrived so
//     nobody knows whether it happened, the screen is reloaded and the person is told.
import { useCallback, useRef, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { errorMessage, isConflict, isUnknownOutcome, statusMessage } from '@/lib/errors';
import { HttpError } from '@/api/httpError';

export interface RunOptions<T> {
  /** Toast on success. */
  success?: string | ((result: T) => string);
  /** The action moves money or cannot be undone: when no answer arrives, say "check first". */
  checkFirst?: boolean;
  /** Show the failure inside the dialog (`runner.error`) instead of as a toast. */
  inline?: boolean;
  onSuccess?: (result: T) => void | Promise<void>;
  onError?: (error: unknown) => void;
}

export interface ActionRunner {
  run: <T>(name: string, fn: () => Promise<T>, opts?: RunOptions<T>) => Promise<T | undefined>;
  /** Name of the action in flight, or null. */
  busy: string | null;
  isBusy: boolean;
  error: string | null;
  clearError: () => void;
}

export function useActionRunner(onRefresh?: () => void): ActionRunner {
  const toast = useToast();
  const lock = useRef(false);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async <T,>(name: string, fn: () => Promise<T>, opts: RunOptions<T> = {}): Promise<T | undefined> => {
      if (lock.current) return undefined;
      lock.current = true;
      setBusy(name);
      setError(null);
      try {
        const result = await fn();
        if (opts.success) {
          toast.success(typeof opts.success === 'function' ? opts.success(result) : opts.success);
        }
        await opts.onSuccess?.(result);
        return result;
      } catch (e) {
        let message = errorMessage(e);
        // No answer at all, or only a bare gateway error with nothing useful in it: the
        // action may or may not have happened. A server sentence ("retrying is safe") is kept.
        const noAnswer =
          e instanceof HttpError && (e.status === 0 || (e.status >= 500 && message === statusMessage(e.status)));
        if (noAnswer && opts.checkFirst) {
          message =
            'We could not confirm whether this went through. The page has been reloaded: check it before trying again.';
        } else if (isConflict(e)) {
          message = `${message} The page has been reloaded with the latest details.`;
        }
        if (opts.inline) setError(message);
        else toast.error(message);
        if (isConflict(e) || isUnknownOutcome(e)) refreshRef.current?.();
        opts.onError?.(e);
        return undefined;
      } finally {
        lock.current = false;
        setBusy(null);
      }
    },
    [toast],
  );

  return {
    run,
    busy,
    isBusy: busy !== null,
    error,
    clearError: () => setError(null),
  };
}
