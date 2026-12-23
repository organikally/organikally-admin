import { useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Button, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { openFreshLink } from '@/lib/openDocument';

/** Opens one invoice or credit note in a new tab, with a fresh signed link each click. */
export function DocumentButton({
  docId,
  label = 'View / print',
}: {
  docId: string;
  label?: string;
}) {
  const toast = useToast();
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);

  async function open() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setFallback(null);
    try {
      const r = await openFreshLink(async () => {
        const doc = await storeApi.invoices.link(docId);
        if (!doc.url) throw new Error('The server did not send a link for this document.');
        return doc.url;
      });
      if (!r.opened) setFallback(r.url);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button variant="secondary" className="h-8 whitespace-nowrap px-2.5" disabled={loading} onClick={open}>
        {loading ? <Spinner className="text-current" /> : <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />}
        {label}
      </Button>
      {fallback && (
        <a
          href={fallback}
          target="_blank"
          rel="noreferrer noopener"
          className="text-xs font-medium text-gold-ink underline"
        >
          Your browser blocked the new tab. Click here to open it.
        </a>
      )}
    </span>
  );
}
