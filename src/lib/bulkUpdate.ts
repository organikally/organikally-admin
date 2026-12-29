// The bulk price and stock screen: what a file looks like before it goes to the server, and
// the plain sentences about what a preview means.
import type { BulkApplyResult, BulkChange, BulkPreview, BulkPreviewRow } from '@/api/marketingTypes';

/** The server takes this many product rows in one file. */
export const BULK_MAX_ROWS = 500;
/** A file bigger than this is almost certainly not a price list. */
export const BULK_MAX_BYTES = 1_000_000;

export function countCsvRows(text: string): number {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  return Math.max(0, lines.length - 1);
}

/** Why a chosen file cannot be used, or null when it can be previewed. */
export function fileProblem(file: { name: string; size: number }, text?: string): string | null {
  if (file.size === 0) return 'That file is empty.';
  if (file.size > BULK_MAX_BYTES) return 'That file is too big. Upload the CSV you downloaded here, edited.';
  if (!/\.csv$/i.test(file.name)) return 'Choose a CSV file. In Excel or Sheets use Save as, then CSV.';
  if (text !== undefined) {
    if (!/sku_code/i.test(text.split(/\r?\n/)[0] ?? '')) {
      return 'The first line must have a sku_code column. Start from the file you can download here.';
    }
    const rows = countCsvRows(text);
    if (rows === 0) return 'The file has a header but no products.';
    if (rows > BULK_MAX_ROWS) return `The file has ${rows} products. Upload at most ${BULK_MAX_ROWS} at a time.`;
  }
  return null;
}

export const FIELD_LABELS: Record<string, string> = {
  price: 'Price',
  mrp: 'MRP',
  stock: 'Stock',
};

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

/** "₹120 to ₹135" for money columns, "40 to 55" for stock. */
export function changeText(c: BulkChange): string {
  const show = (v: string | number | null) => {
    if (v === null || v === '') return 'none';
    return c.field === 'price' || c.field === 'mrp' ? `₹${v}` : String(v);
  };
  return `${show(c.from)} to ${show(c.to)}`;
}

export function previewSummary(p: BulkPreview): string {
  const total = p.rows.length;
  const parts = [`${total} ${total === 1 ? 'row' : 'rows'} read`, `${p.changed} will change`];
  if (p.errors > 0) parts.push(`${p.errors} ${p.errors === 1 ? 'has a problem' : 'have problems'}`);
  return parts.join(', ') + '.';
}

/** Rows that change something and have no error: what Apply would do. */
export function changingRows(p: BulkPreview): BulkPreviewRow[] {
  return p.rows.filter((r) => !r.error && r.changes.length > 0);
}

export function canApply(p: BulkPreview | null): boolean {
  return !!p && p.changed > 0;
}

export function applyOutcome(r: BulkApplyResult): string {
  const done = `${r.applied} ${r.applied === 1 ? 'product' : 'products'} updated.`;
  return r.failed.length > 0 ? `${done} ${r.failed.length} could not be updated.` : done;
}
