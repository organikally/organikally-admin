import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { code128B } from '@/lib/code128';

/**
 * A page that prints. The same content is drawn twice: once on screen as a preview inside the app, and once
 * in a hidden copy straight under <body> that is the only thing a printer sees (the app around it is hidden
 * by the print rules in index.css, so its scrolling panels can never cut the page). `paper` sets the page
 * size; the style tag lives only while the page is open.
 */
export function PrintSheet({
  paper,
  ready,
  autoPrint,
  previewWidth,
  children,
}: {
  paper: 'A4' | 'A6';
  /** True once the data has arrived: auto print waits for it. */
  ready: boolean;
  autoPrint: boolean;
  /** Width of the on-screen preview, so an A6 label does not look like a poster. */
  previewWidth: string;
  children: ReactNode;
}) {
  const printed = useRef(false);
  useEffect(() => {
    if (!autoPrint || !ready || printed.current) return;
    printed.current = true;
    // Let the copy under <body> paint first.
    const t = window.setTimeout(() => window.print(), 350);
    return () => window.clearTimeout(t);
  }, [autoPrint, ready]);

  const margin = paper === 'A6' ? '5mm' : '12mm';
  return (
    <>
      <style>{`@page { size: ${paper}; margin: ${margin}; }`}</style>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs text-ink-faint">
          Preview. The paper size is {paper}. {paper === 'A6' ? 'Pick A6 or "fit to page" in the print window.' : ''}
        </p>
        <Button disabled={!ready} onClick={() => window.print()}>
          <Printer className="h-4 w-4" strokeWidth={1.5} />
          Print
        </Button>
      </div>
      <div className="overflow-x-auto rounded-card border border-line bg-white p-4 text-black shadow-sm" style={{ maxWidth: previewWidth }}>
        {children}
      </div>
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="print-root hidden bg-white text-black print:block" aria-hidden>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}

/** The order code as a Code 128 barcode, drawn as SVG so it prints sharp at any size. */
export function Barcode({ value, height = 44 }: { value: string; height?: number }) {
  let code;
  try {
    code = code128B(value);
  } catch {
    // A barcode that cannot be made is not printed wrong: the code is printed in words instead.
    return <div className="text-xs">{value}</div>;
  }
  const quiet = 10;
  const width = code.modules + quiet * 2;
  return (
    <svg
      role="img"
      aria-label={`Barcode of ${value}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="w-full"
      style={{ height }}
    >
      {code.bars.map((b, i) => (
        <rect key={i} x={b.x + quiet} y={0} width={b.w} height={height} fill="#000" />
      ))}
    </svg>
  );
}
