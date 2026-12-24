// One way to download a file the server builds (CSV, JSON): it needs the sign-in header, so a
// plain link will not do. One download at a time per button, and a failure is a plain sentence.
import { useCallback, useRef, useState } from 'react';
import type { BlobResponse } from '@/api/http';
import { useToast } from '@/components/ui/Toast';
import { downloadBlob } from '@/lib/download';
import { errorMessage } from '@/lib/errors';

export function useDownload() {
  const toast = useToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async (name: string, fetcher: () => Promise<BlobResponse>, fallbackFile: string, done?: string) => {
      if (lock.current) return;
      lock.current = true;
      setBusy(name);
      try {
        const { blob, filename } = await fetcher();
        downloadBlob(blob, filename ?? fallbackFile);
        if (done) toast.success(done);
      } catch (e) {
        toast.error(errorMessage(e));
      } finally {
        lock.current = false;
        setBusy(null);
      }
    },
    [toast],
  );

  return { run, busy, isBusy: busy !== null };
}
