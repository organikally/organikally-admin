import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, Spinner } from '@/components/ui/primitives';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { Pill } from '@/components/ui/StatusPill';
import { useDownload } from '@/lib/useDownload';
import { useActionRunner } from '@/lib/useActionRunner';
import {
  applyOutcome,
  BULK_MAX_ROWS,
  canApply,
  changeText,
  fieldLabel,
  fileProblem,
  previewSummary,
} from '@/lib/bulkUpdate';
import type { BulkApplyResult, BulkPreview } from '@/api/marketingTypes';

export function StoreBulkPage() {
  const download = useDownload();
  // When the products changed since the preview (409), read the file again so the table is current.
  const runner = useActionRunner(() => {
    setConfirming(false);
    if (csv) void storeApi.bulk.preview(csv).then(setPreview).catch(() => undefined);
  });
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<BulkApplyResult | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);

  function reset() {
    setFileName('');
    setCsv('');
    setPreview(null);
    setResult(null);
    setFileError(null);
    if (input.current) input.current.value = '';
  }

  async function onFile(file: File | undefined) {
    setPreview(null);
    setResult(null);
    setFileError(null);
    if (!file) return;
    const early = fileProblem(file);
    if (early) {
      setFileError(early);
      setFileName('');
      setCsv('');
      return;
    }
    const text = await file.text();
    const late = fileProblem(file, text);
    if (late) {
      setFileError(late);
      setFileName('');
      setCsv('');
      return;
    }
    setFileName(file.name);
    setCsv(text);
    void runner.run('preview', () => storeApi.bulk.preview(text), {
      onSuccess: (p) => setPreview(p),
    });
  }

  function apply() {
    if (!preview) return;
    const expected = preview.changed;
    void runner.run('apply', () => storeApi.bulk.apply(csv, expected), {
      inline: true,
      checkFirst: true,
      onSuccess: (r) => {
        setConfirming(false);
        setResult(r);
        setPreview(null);
        setCsv('');
        setFileName('');
        if (input.current) input.current.value = '';
      },
    });
  }

  const rows = preview ? (onlyProblems ? preview.rows.filter((r) => r.error) : preview.rows) : [];

  return (
    <div>
      <PageHeader
        title="Bulk price and stock"
        description={`Change many prices and stock counts at once. Download the file, edit it in Excel or Sheets, upload it, check the preview, then apply. Up to ${BULK_MAX_ROWS} products at a time.`}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="1. Download" subtitle="One row for each product: sku_code, name, price, mrp, stock" />
          <p className="mb-3 text-sm text-ink-muted">
            Prices are in rupees. MRP is the crossed-out price. Stock is what can be sold now. Change only price, mrp and stock. Leave a cell blank to keep it as it is.
          </p>
          <Button
            variant="secondary"
            disabled={download.isBusy}
            onClick={() => void download.run('csv', storeApi.bulk.download, 'products.csv')}
          >
            {download.busy === 'csv' ? <Spinner className="text-current" /> : <Download className="h-4 w-4" strokeWidth={1.5} />}
            Download products file
          </Button>
        </Card>

        <Card>
          <CardHeader title="2. Upload your edited file" subtitle="A CSV file. Nothing changes until you apply." />
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            id="bulk-file"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={runner.isBusy} onClick={() => input.current?.click()}>
              <Upload className="h-4 w-4" strokeWidth={1.5} />
              Choose file
            </Button>
            {fileName && <span className="min-w-0 truncate text-sm text-ink-muted">{fileName}</span>}
            {runner.busy === 'preview' && <Spinner />}
          </div>
          {fileError && <Notice tone="danger" className="mt-3">{fileError}</Notice>}
        </Card>
      </div>

      {result && (
        <Card className="mt-4">
          <CardHeader title="Done" subtitle="Every change is in the audit log." />
          <p className="text-sm text-ink">{applyOutcome(result)}</p>
          {result.failed.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-danger">
              {result.failed.map((f) => (
                <li key={`${f.line}-${f.sku_code}`}>Line {f.line}, {f.sku_code}: {f.error}</li>
              ))}
            </ul>
          )}
          <div className="mt-3">
            <Button variant="ghost" onClick={reset}>Start another update</Button>
          </div>
        </Card>
      )}

      {preview && (
        <Card pad={false} className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h3 className="font-display text-base leading-tight text-ink">3. Check the preview</h3>
              <p className="mt-0.5 text-sm text-ink-muted">{previewSummary(preview)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {preview.errors > 0 && (
                <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
                  Show only problems
                </label>
              )}
              <Button variant="ghost" onClick={reset}>Cancel</Button>
              <Button disabled={!canApply(preview) || runner.isBusy} onClick={() => { runner.clearError(); setConfirming(true); }}>
                Apply {preview.changed} {preview.changed === 1 ? 'change' : 'changes'}
              </Button>
            </div>
          </div>
          {preview.errors > 0 && (
            <div className="px-4 pb-3">
              <Notice>Rows with a problem are skipped. The rest can still be applied.</Notice>
            </div>
          )}
          {rows.length === 0 ? (
            <p className="border-t border-line p-4 text-sm text-ink-faint">Nothing to show.</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {rows.map((r) => (
                <li key={r.line} className="px-4 py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="tnum text-xs text-ink-faint">Line {r.line}</span>
                    <span className="font-medium tnum">{r.sku_code}</span>
                    {r.name && <span className="min-w-0 truncate text-ink-muted">{r.name}</span>}
                    {r.error ? (
                      <Pill tone="danger">problem</Pill>
                    ) : r.changes.length === 0 ? (
                      <Pill tone="neutral">no change</Pill>
                    ) : null}
                  </div>
                  {r.error && <p className="mt-1 text-xs text-danger">{r.error}</p>}
                  {!r.error && r.changes.length > 0 && (
                    <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                      {r.changes.map((c) => (
                        <li key={c.field}>
                          <span className="text-ink-faint">{fieldLabel(c.field)}: </span>
                          <span className="tnum font-medium text-ink">{changeText(c)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={confirming}
        title="Apply these changes"
        confirmLabel={preview ? `Apply ${preview.changed} ${preview.changed === 1 ? 'change' : 'changes'}` : 'Apply'}
        danger
        busy={runner.busy === 'apply'}
        error={runner.error}
        onClose={() => setConfirming(false)}
        onConfirm={apply}
        facts={
          preview
            ? [
                { label: 'File', value: fileName },
                { label: 'Products that change', value: preview.changed },
                { label: 'Rows skipped (problems)', value: preview.errors },
              ]
            : []
        }
        acknowledge="I have checked the preview. Prices change on the website straight away."
      >
        <p>Stock changes are recorded as stock adjustments. Every change goes in the audit log. If anything changed since the preview, nothing is applied and you will be asked to preview again.</p>
      </ConfirmDialog>
    </div>
  );
}
