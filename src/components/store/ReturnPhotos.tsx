import { useEffect, useState } from 'react';
import { ImageOff, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';

// The photo links are signed and stop working after 5 minutes (COMMERCE_API 1.4).
// Reload a little before that, and let the person reload by hand any time.
const REFRESH_AFTER_MS = 4 * 60_000;

export function ReturnPhotos({
  urls,
  expected,
  loadedAt,
  refreshing,
  onRefresh,
}: {
  urls: string[];
  /** How many photos the customer sent (`photo_count`). */
  expected: number;
  /** When the links were fetched (react-query `dataUpdatedAt`). */
  loadedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState<string | null>(null);

  // A new set of links resets the failures.
  useEffect(() => setBroken({}), [urls]);

  useEffect(() => {
    // At least 30 s, so a failing reload (offline) does not hammer the server.
    const wait = Math.max(30_000, REFRESH_AFTER_MS - (Date.now() - loadedAt));
    const t = window.setTimeout(onRefresh, wait);
    return () => window.clearTimeout(t);
  }, [loadedAt, onRefresh]);

  const anyBroken = Object.values(broken).some(Boolean);
  const missing = expected > urls.length;

  return (
    <div>
      {urls.length === 0 ? (
        <p className="text-sm text-ink-faint">
          {expected > 0
            ? `The customer sent ${expected} photo${expected === 1 ? '' : 's'}, but no viewing links came back.`
            : 'No photos were sent.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {urls.map((u, i) =>
            broken[u] ? (
              <div
                key={u}
                className="grid aspect-square place-items-center rounded-chip border border-line bg-surface p-2 text-center text-xs text-ink-faint"
              >
                <div>
                  <ImageOff className="mx-auto mb-1 h-5 w-5" strokeWidth={1.5} />
                  Photo {i + 1} did not load. Its link may have expired.
                </div>
              </div>
            ) : (
              <button
                key={u}
                type="button"
                onClick={() => setZoom(u)}
                className="group relative aspect-square cursor-zoom-in overflow-hidden rounded-chip border border-line bg-surface"
                aria-label={`Open photo ${i + 1}`}
              >
                <img
                  src={u}
                  alt={`Customer photo ${i + 1}`}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  onError={() => setBroken((b) => ({ ...b, [u]: true }))}
                />
              </button>
            ),
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
        {(anyBroken || missing) && (
          <span className="text-warning">
            {missing && !anyBroken ? 'Some photos are missing from the list.' : 'Some photos did not load.'}
          </span>
        )}
        <Button variant="ghost" className="h-7 px-2 text-xs" disabled={refreshing} onClick={onRefresh}>
          <RotateCw className={refreshing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} strokeWidth={1.5} />
          Reload photos
        </Button>
        <span>Photo links expire after 5 minutes.</span>
      </div>
      <Modal open={!!zoom} onClose={() => setZoom(null)} title="Customer photo" size="lg">
        {zoom && (
          <img
            src={zoom}
            alt="Customer photo, enlarged"
            className="mx-auto max-h-[65vh] max-w-full rounded-chip object-contain"
          />
        )}
      </Modal>
    </div>
  );
}
