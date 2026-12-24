import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';
import { newIdempotencyKey } from '@/api/http';
import { Button, ErrorState, Field, Skeleton, Spinner } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { Pill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { movementLabel } from '@/lib/commerce';
import { useWarehouseOptions } from '@/lib/useWarehouseOptions';
import { errorMessage } from '@/lib/errors';
import { dateTime, num } from '@/lib/format';
import { useActionRunner } from '@/lib/useActionRunner';
import {
  EMPTY_STOCK_ITEM,
  checkAdjust,
  checkReceive,
  checkStockItem,
  checkWarehouse,
} from '@/lib/stockForms';
import type { AdjustForm, ReceiveForm, StockItemForm, WarehouseForm } from '@/lib/stockForms';
import type { StockItemCreated, StockMovement, StockRow, WarehouseCreated } from '@/api/commerceTypes';

function invalidateStock(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ['store', 'stock'] });
  void qc.invalidateQueries({ queryKey: ['store', 'skus'] });
  void qc.invalidateQueries({ queryKey: ['store', 'warehouses'] });
  void qc.invalidateQueries({ queryKey: ['store', 'products'] });
  void qc.invalidateQueries({ queryKey: ['store', 'analytics'] });
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-xs text-danger">{msg}</p> : null;
}

// ---------------------------------------------------------------------------
// Receive goods
// ---------------------------------------------------------------------------

export function ReceiveDialog({
  row,
  onClose,
}: {
  /** Set when started from a stock row; otherwise the person picks the item. */
  row?: StockRow | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const skus = useQuery({
    queryKey: ['store', 'skus', 'for-stock'],
    queryFn: () => storeApi.skus({ active: true, page_size: 200 }),
    staleTime: 60_000,
    enabled: !row,
  });
  const whs = useWarehouseOptions();
  const [f, setF] = useState<ReceiveForm>({
    sku_id: row?.sku_id ?? '',
    warehouse_id: row?.warehouse_id ?? '',
    qty: '',
    supplier: '',
    batch: '',
    expiry: '',
    note: '',
  });
  const [show, setShow] = useState(false);
  // One id for this delivery: a double click or a retry after a dropped connection is not counted twice.
  const [requestId] = useState(() => newIdempotencyKey());
  const runner = useActionRunner(() => invalidateStock(qc));
  const check = checkReceive(f);
  const set = <K extends keyof ReceiveForm>(k: K, v: ReceiveForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const e = show ? check.errors : {};

  const skuName = row ? `${row.sku_name ?? ''}${row.pack_size ? ` (${row.pack_size})` : ''}` : (skus.data?.items ?? []).find((s) => s.id === f.sku_id)?.name;
  const whName = (whs.data?.items ?? []).find((w) => w.id === f.warehouse_id)?.name ?? row?.warehouse_name;

  function submit() {
    setShow(true);
    if (!check.ok || !check.body) return;
    const body = { ...check.body, request_id: requestId };
    void runner.run('receive', () => storeApi.stock.receive(body), {
      inline: true,
      checkFirst: true,
      success: `Received ${num(body.qty)} unit${body.qty === 1 ? '' : 's'}.`,
      onSuccess: () => {
        invalidateStock(qc);
        onClose();
      },
    });
  }

  const after = row && check.body ? row.qty_available + check.body.qty : null;

  return (
    <ConfirmDialog
      open
      title="Receive goods"
      confirmLabel="Add to stock"
      onClose={onClose}
      onConfirm={submit}
      busy={runner.isBusy}
      error={runner.error}
      facts={[
        ...(skuName ? [{ label: 'Item', value: skuName }] : []),
        ...(whName ? [{ label: 'Warehouse', value: whName }] : []),
        ...(check.body ? [{ label: 'Adding', value: `${num(check.body.qty)} unit${check.body.qty === 1 ? '' : 's'}` }] : []),
        ...(after !== null ? [{ label: 'On hand after', value: `${num(row!.qty_available)} to ${num(after)}` }] : []),
      ]}
    >
      <p>Receiving adds to what is on hand and is written to the stock book with who received it. Press the button once; pressing it twice adds the goods twice.</p>
      {!row && (
        <Field label="Item" required>
          <select className="input" value={f.sku_id} onChange={(ev) => set('sku_id', ev.target.value)} disabled={skus.isLoading}>
            <option value="">{skus.isLoading ? 'Loading items…' : 'Choose an item…'}</option>
            {(skus.data?.items ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
                {s.pack_size ? ` (${s.pack_size})` : ''}
              </option>
            ))}
          </select>
          <FieldError msg={e.sku_id} />
          {skus.isError && <FieldError msg={`The item list did not load: ${errorMessage(skus.error)}`} />}
        </Field>
      )}
      {!row && (
        <Field label="Warehouse" hint="Blank uses the store's fulfilment warehouse.">
          <select className="input" value={f.warehouse_id} onChange={(ev) => set('warehouse_id', ev.target.value)}>
            <option value="">The store warehouse</option>
            {(whs.data?.items ?? []).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Quantity received" required>
        <input className="input tnum" inputMode="numeric" value={f.qty} onChange={(ev) => set('qty', ev.target.value.replace(/[^\d]/g, ''))} />
        <FieldError msg={e.qty} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Supplier">
          <input className="input" maxLength={120} value={f.supplier} onChange={(ev) => set('supplier', ev.target.value)} />
          <FieldError msg={e.supplier} />
        </Field>
        <Field label="Batch">
          <input className="input" maxLength={60} value={f.batch} onChange={(ev) => set('batch', ev.target.value)} />
          <FieldError msg={e.batch} />
        </Field>
      </div>
      <Field label="Best before / expiry">
        <input type="date" className="input w-auto" value={f.expiry} onChange={(ev) => set('expiry', ev.target.value)} />
        <FieldError msg={e.expiry} />
      </Field>
      <Field label="Note">
        <input className="input" maxLength={300} value={f.note} onChange={(ev) => set('note', ev.target.value)} />
        <FieldError msg={e.note} />
      </Field>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Correct stock (delta or recount)
// ---------------------------------------------------------------------------

export function AdjustDialog({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<AdjustForm>({ type: 'delta', delta: '', counted: '', reason: '', note: '' });
  const [show, setShow] = useState(false);
  const runner = useActionRunner(() => invalidateStock(qc));
  const check = checkAdjust(f, row);
  const set = <K extends keyof AdjustForm>(k: K, v: AdjustForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const e = show ? check.errors : {};

  const newQty = check.body
    ? check.body.type === 'delta'
      ? row.qty_available + check.body.delta
      : check.body.counted_qty
    : null;

  function submit() {
    setShow(true);
    if (!check.ok || !check.body) return;
    const body = check.body;
    void runner.run('adjust', () => storeApi.stock.adjust(row.sku_id, row.warehouse_id, body), {
      inline: true,
      checkFirst: true,
      success: 'Stock corrected.',
      onSuccess: () => {
        invalidateStock(qc);
        onClose();
      },
    });
  }

  return (
    <ConfirmDialog
      open
      title="Correct stock"
      confirmLabel={f.type === 'delta' ? 'Apply the change' : 'Set to the counted number'}
      onClose={onClose}
      onConfirm={submit}
      busy={runner.isBusy}
      error={runner.error}
      facts={[
        { label: 'Item', value: `${row.sku_name ?? ''}${row.pack_size ? ` (${row.pack_size})` : ''}` },
        { label: 'Warehouse', value: row.warehouse_name ?? '—' },
        { label: 'On hand now', value: num(row.qty_available) },
        { label: 'Held for orders', value: num(row.qty_reserved) },
        ...(newQty !== null ? [{ label: 'On hand after', value: num(newQty) }] : []),
      ]}
    >
      <div className="flex gap-2" role="radiogroup" aria-label="Kind of correction">
        <Button variant={f.type === 'delta' ? 'primary' : 'secondary'} className="h-8 px-3" onClick={() => set('type', 'delta')} role="radio" aria-checked={f.type === 'delta'}>
          Add or remove units
        </Button>
        <Button variant={f.type === 'recount' ? 'primary' : 'secondary'} className="h-8 px-3" onClick={() => set('type', 'recount')} role="radio" aria-checked={f.type === 'recount'}>
          I counted the shelf
        </Button>
      </div>
      {f.type === 'delta' ? (
        <Field label="Change (use a minus to remove)" required hint="For example 12 to add twelve, or -3 to remove three broken ones.">
          <input className="input tnum" inputMode="numeric" value={f.delta} onChange={(ev) => set('delta', ev.target.value.replace(/[^\d-]/g, ''))} />
          <FieldError msg={e.delta} />
        </Field>
      ) : (
        <Field label="Counted number on the shelf" required hint="Sets the on-hand number. The stock book keeps the number before and after.">
          <input className="input tnum" inputMode="numeric" value={f.counted} onChange={(ev) => set('counted', ev.target.value.replace(/[^\d]/g, ''))} />
          <FieldError msg={e.counted} />
        </Field>
      )}
      <Field label="Reason" required hint="Kept in the stock book. For example: broken jars, found on a recount.">
        <input className="input" maxLength={300} value={f.reason} onChange={(ev) => set('reason', ev.target.value)} />
        <FieldError msg={e.reason} />
      </Field>
      <Field label="Note">
        <input className="input" maxLength={300} value={f.note} onChange={(ev) => set('note', ev.target.value)} />
        <FieldError msg={e.note} />
      </Field>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------------------
// Low-stock level and shelf note (no quantity changes)
// ---------------------------------------------------------------------------

export function RowEditDialog({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const qc = useQueryClient();
  const [level, setLevel] = useState(String(row.reorder_level));
  const [bin, setBin] = useState(row.bin_note ?? '');
  const runner = useActionRunner(() => invalidateStock(qc));
  const levelOk = /^\d{1,7}$/.test(level.trim());
  return (
    <Modal
      open
      onClose={runner.isBusy ? () => undefined : onClose}
      title="Shelf note and low-stock level"
      size="sm"
      closeOnBackdrop={false}
      footer={
        <>
          <Button variant="ghost" disabled={runner.isBusy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={runner.isBusy || !levelOk}
            onClick={() =>
              void runner.run('edit', () => storeApi.stock.patchRow(row.id, { reorder_level: Number(level), bin_note: bin.trim() }), {
                inline: true,
                success: 'Saved.',
                onSuccess: () => {
                  invalidateStock(qc);
                  onClose();
                },
              })
            }
          >
            {runner.isBusy && <Spinner className="text-ink" />}
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-muted">
          {row.sku_name} in {row.warehouse_name}. The quantities themselves change only through Receive and Correct.
        </p>
        <Field label="Low-stock level" hint="An alert fires when sellable units fall to this number.">
          <input className="input tnum" inputMode="numeric" value={level} onChange={(ev) => setLevel(ev.target.value.replace(/[^\d]/g, ''))} />
          {!levelOk && <FieldError msg="Enter a whole number, 0 or more." />}
        </Field>
        <Field label="Shelf note" hint="Printed on packing slips and the pick list, for example A2 or Cold room.">
          <input className="input" maxLength={120} value={bin} onChange={(ev) => setBin(ev.target.value)} />
        </Field>
        {runner.error && <Notice tone="danger">{runner.error}</Notice>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// New stock item
// ---------------------------------------------------------------------------

export function StockItemDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (r: StockItemCreated) => void;
}) {
  const qc = useQueryClient();
  const whs = useWarehouseOptions();
  const [f, setF] = useState<StockItemForm>(EMPTY_STOCK_ITEM);
  const [show, setShow] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const runner = useActionRunner();
  const cats = useQuery({ queryKey: ['store', 'categories'], queryFn: storeApi.categories, staleTime: 60_000 });
  const check = checkStockItem(f);
  const set = <K extends keyof StockItemForm>(k: K, v: StockItemForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const e = show ? check.errors : {};
  const hasStock = !!check.body?.qty;

  function create() {
    if (!check.ok || !check.body) return;
    const body = check.body;
    void runner.run('create', () => storeApi.stock.createItem(body), {
      inline: true,
      checkFirst: true,
      success: (r) => `Item ${r.sku.code} created.`,
      onSuccess: (r) => {
        invalidateStock(qc);
        onCreated?.(r);
        onClose();
      },
    });
  }

  function submit() {
    setShow(true);
    if (!check.ok) return;
    runner.clearError();
    if (hasStock) setConfirm(true);
    else create();
  }

  return (
    <>
      <Modal
        open
        onClose={runner.isBusy ? () => undefined : onClose}
        title="New stock item"
        size="md"
        closeOnBackdrop={false}
        footer={
          <>
            <Button variant="ghost" disabled={runner.isBusy} onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={runner.isBusy} onClick={submit}>
              {runner.isBusy && <Spinner className="text-ink" />}
              Create item
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Field label="Name" required>
              <input className="input" maxLength={200} value={f.name} onChange={(ev) => set('name', ev.target.value)} />
              <FieldError msg={e.name} />
            </Field>
          </div>
          <Field label="Pack size" hint="For example 1 L or 500 g.">
            <input className="input" maxLength={60} value={f.pack_size} onChange={(ev) => set('pack_size', ev.target.value)} />
            <FieldError msg={e.pack_size} />
          </Field>
          <Field label="Unit" hint="For example L, kg, pack.">
            <input className="input" maxLength={20} value={f.unit} onChange={(ev) => set('unit', ev.target.value)} />
            <FieldError msg={e.unit} />
          </Field>
          <Field label="Category">
            <input className="input" list="stock-item-categories" maxLength={80} value={f.category} onChange={(ev) => set('category', ev.target.value)} />
            <datalist id="stock-item-categories">
              {(cats.data?.items ?? []).map((c) => (
                <option key={c.name} value={c.name} />
              ))}
            </datalist>
            <FieldError msg={e.category} />
          </Field>
          <Field label="MRP (₹)" required>
            <input className="input tnum" inputMode="decimal" value={f.mrp} onChange={(ev) => set('mrp', ev.target.value)} />
            <FieldError msg={e.mrp} />
          </Field>
          <Field label="HSN code" hint="4, 6 or 8 digits. Leave blank if not decided. Nothing is filled in for you.">
            <input className="input tnum" inputMode="numeric" maxLength={8} value={f.hsn} onChange={(ev) => set('hsn', ev.target.value.replace(/[^\d]/g, ''))} />
            <FieldError msg={e.hsn} />
          </Field>
          <Field label="GST rate (%)" hint="0 to 40. Leave blank if not decided.">
            <input className="input tnum" inputMode="decimal" maxLength={5} value={f.gst_rate} onChange={(ev) => set('gst_rate', ev.target.value)} />
            <FieldError msg={e.gst_rate} />
          </Field>
          <Field label="Item code" hint="Leave blank to have one made up from the name and pack size.">
            <input className="input tnum" maxLength={40} value={f.code} onChange={(ev) => set('code', ev.target.value)} />
            <FieldError msg={e.code} />
          </Field>
          <Field label="Warehouse" hint="Blank uses the store's fulfilment warehouse.">
            <select className="input" value={f.warehouse_id} onChange={(ev) => set('warehouse_id', ev.target.value)}>
              <option value="">The store warehouse</option>
              {(whs.data?.items ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="First stock (units)" hint="Optional. Written to the stock book as opening stock.">
            <input className="input tnum" inputMode="numeric" value={f.qty} onChange={(ev) => set('qty', ev.target.value.replace(/[^\d]/g, ''))} />
            <FieldError msg={e.qty} />
          </Field>
          <Field label="Low-stock level">
            <input className="input tnum" inputMode="numeric" value={f.reorder_level} onChange={(ev) => set('reorder_level', ev.target.value.replace(/[^\d]/g, ''))} />
            <FieldError msg={e.reorder_level} />
          </Field>
          <div className="col-span-2">
            <Field label="Shelf note" hint="Printed on packing slips and the pick list.">
              <input className="input" maxLength={120} value={f.bin_note} onChange={(ev) => set('bin_note', ev.target.value)} />
              <FieldError msg={e.bin_note} />
            </Field>
          </div>
        </div>
        {!confirm && runner.error && <Notice tone="danger" className="mt-3">{runner.error}</Notice>}
      </Modal>
      <ConfirmDialog
        open={confirm}
        title="Create the item with opening stock"
        confirmLabel="Create item and add stock"
        onClose={() => setConfirm(false)}
        onConfirm={create}
        busy={runner.isBusy}
        error={runner.error}
        facts={[
          { label: 'Item', value: f.name.trim() },
          { label: 'Opening stock', value: `${num(check.body?.qty ?? 0)} units` },
          { label: 'Warehouse', value: (whs.data?.items ?? []).find((w) => w.id === f.warehouse_id)?.name ?? 'The store warehouse' },
        ]}
      >
        <p>The item is created and its first stock is written to the stock book. Pressing the button once is enough.</p>
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------------------
// Add a warehouse
// ---------------------------------------------------------------------------

export function WarehouseDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated?: (w: WarehouseCreated) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<WarehouseForm>({ name: '', address: '', pincode: '', make_default: false });
  const [show, setShow] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const runner = useActionRunner();
  const check = checkWarehouse(f);
  const e = show ? check.errors : {};

  function create() {
    if (!check.ok || !check.body) return;
    const body = check.body;
    void runner.run('warehouse', () => storeApi.stock.createWarehouse(body), {
      inline: true,
      checkFirst: true,
      success: 'Warehouse added.',
      onSuccess: (w) => {
        invalidateStock(qc);
        void qc.invalidateQueries({ queryKey: ['store', 'settings'] });
        void qc.invalidateQueries({ queryKey: ['store', 'health-checks'] });
        onCreated?.(w);
        if (w.warning) {
          setConfirm(false);
          setWarning(w.warning);
        } else onClose();
      },
    });
  }

  function submit() {
    setShow(true);
    if (!check.ok) return;
    runner.clearError();
    // Switching the warehouse the store sells from changes what can be sold, so it is confirmed.
    if (f.make_default) setConfirm(true);
    else create();
  }

  if (warning) {
    return (
      <Modal open onClose={onClose} title="Warehouse added" size="sm" footer={<Button onClick={onClose}>Done</Button>}>
        <Notice tone="warning">{warning}</Notice>
      </Modal>
    );
  }

  return (
    <>
      <Modal
        open
        onClose={runner.isBusy ? () => undefined : onClose}
        title="Add a warehouse"
        size="sm"
        closeOnBackdrop={false}
        footer={
          <>
            <Button variant="ghost" disabled={runner.isBusy} onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={runner.isBusy} onClick={submit}>
              {runner.isBusy && <Spinner className="text-ink" />}
              Add warehouse
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Name" required>
            <input className="input" maxLength={120} value={f.name} onChange={(ev) => setF({ ...f, name: ev.target.value })} />
            <FieldError msg={e.name} />
          </Field>
          <Field label="Address">
            <textarea className="input h-16 py-2" maxLength={300} value={f.address} onChange={(ev) => setF({ ...f, address: ev.target.value })} />
            <FieldError msg={e.address} />
          </Field>
          <Field label="Pincode">
            <input className="input tnum" inputMode="numeric" maxLength={6} value={f.pincode} onChange={(ev) => setF({ ...f, pincode: ev.target.value.replace(/[^\d]/g, '') })} />
            <FieldError msg={e.pincode} />
          </Field>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={f.make_default} onChange={(ev) => setF({ ...f, make_default: ev.target.checked })} />
            <span>Make this the warehouse the store sells from. (The first warehouse always becomes the default.)</span>
          </label>
          {!confirm && runner.error && <Notice tone="danger">{runner.error}</Notice>}
        </div>
      </Modal>
      <ConfirmDialog
        open={confirm}
        title="Sell from this warehouse"
        confirmLabel="Add and make it the default"
        onClose={() => setConfirm(false)}
        onConfirm={create}
        busy={runner.isBusy}
        error={runner.error}
        facts={[{ label: 'New warehouse', value: f.name.trim() }]}
      >
        <Notice tone="warning">
          From now on the store sells from this warehouse. An item sells only once stock is received into it: use Receive goods for each item. Orders already placed keep holding stock where they were placed.
        </Notice>
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------------------
// Movement history
// ---------------------------------------------------------------------------

const TYPES = ['reserve', 'release', 'sale', 'ship', 'cancel', 'return', 'receive', 'adjust', 'recount', 'opening'];

export function MovementsModal({
  row,
  onClose,
}: {
  row: Pick<StockRow, 'sku_id' | 'sku_name' | 'warehouse_id' | 'warehouse_name'> | null;
  onClose: () => void;
}) {
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const bad = from && to && from > to ? 'The "from" date is after the "to" date.' : null;
  const q = useQuery({
    queryKey: ['store', 'stock', 'movements', { sku: row?.sku_id, wh: row?.warehouse_id, type, from, to, page }],
    queryFn: () =>
      storeApi.stock.movements({
        sku_id: row?.sku_id,
        warehouse_id: row?.warehouse_id,
        type: type || undefined,
        from: from || undefined,
        to: to || undefined,
        page,
        page_size: 25,
      }),
    enabled: !bad,
    placeholderData: (prev) => prev,
  });

  const columns: Column<StockMovement>[] = [
    { key: 'at', header: 'When', render: (m) => <span className="whitespace-nowrap text-xs">{dateTime(m.at)}</span> },
    ...(row ? [] : [{ key: 'item', header: 'Item', render: (m: StockMovement) => <span>{m.sku_name ?? m.sku_code ?? '—'}</span> }]),
    { key: 'type', header: 'What', render: (m) => <Pill tone={m.type === 'receive' || m.type === 'opening' ? 'success' : m.type === 'adjust' || m.type === 'recount' ? 'warning' : 'neutral'} className="normal-case">{movementLabel(m.type)}</Pill> },
    {
      key: 'delta',
      header: 'On hand',
      align: 'right',
      render: (m) => (
        <span className={`tnum ${m.qty_available_delta > 0 ? 'text-success' : m.qty_available_delta < 0 ? 'text-danger' : 'text-ink-faint'}`}>
          {m.qty_available_delta > 0 ? '+' : ''}
          {num(m.qty_available_delta)}
        </span>
      ),
    },
    {
      key: 'res',
      header: 'Held',
      align: 'right',
      render: (m) => (
        <span className="tnum text-ink-muted">
          {m.qty_reserved_delta > 0 ? '+' : ''}
          {num(m.qty_reserved_delta)}
        </span>
      ),
    },
    {
      key: 'after',
      header: 'After',
      align: 'right',
      render: (m) => (
        <span className="tnum text-xs">
          {num(m.available_after)} on hand
          <br />
          {num(m.reserved_after)} held
        </span>
      ),
    },
    {
      key: 'why',
      header: 'Who and why',
      render: (m) => (
        <div className="max-w-[28ch] text-xs text-ink-muted">
          <div>{m.actor_name ?? (m.actor_id ? 'Staff' : 'System')}</div>
          {[m.reason, m.supplier && `from ${m.supplier}`, m.batch && `batch ${m.batch}`, m.note].filter(Boolean).map((t, i) => (
            <div key={i} className="break-words">
              {t}
            </div>
          ))}
        </div>
      ),
    },
  ];

  return (
    <Modal open onClose={onClose} title={row ? `Stock book: ${row.sku_name ?? 'item'}${row.warehouse_name ? ` in ${row.warehouse_name}` : ''}` : 'Stock book'} size="lg">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select className="input w-auto" aria-label="Kind of movement" value={type} onChange={(ev) => { setType(ev.target.value); setPage(1); }}>
          <option value="">Every kind</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {movementLabel(t)}
            </option>
          ))}
        </select>
        <input type="date" className="input w-auto" aria-label="From date" value={from} onChange={(ev) => { setFrom(ev.target.value); setPage(1); }} />
        <span className="text-xs text-ink-faint">to</span>
        <input type="date" className="input w-auto" aria-label="To date" value={to} onChange={(ev) => { setTo(ev.target.value); setPage(1); }} />
      </div>
      {bad && <Notice tone="danger" className="mb-2">{bad}</Notice>}
      {q.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : q.isError && !q.data ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <>
          <DataTable columns={columns} rows={q.data?.items ?? []} rowKey={(m) => m.id} emptyTitle="No stock movements" emptyHint="Every change to stock is written here with who did it." />
          <Pagination page={page} pageSize={25} total={q.data?.total ?? 0} onPage={setPage} />
        </>
      )}
    </Modal>
  );
}
