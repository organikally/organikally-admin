// Reading the stock forms (create item, receive goods, adjust, add warehouse) the way the
// server does, so a bad entry is explained on the form instead of as a 422 afterwards.
// Nothing is defaulted: an HSN code or GST rate that was not typed is not sent.
import type { AdjustBody, ReceiveBody, StockItemBody, WarehouseBody } from '@/api/commerceTypes';
import { checkGstRate, checkHsn } from '@/lib/tax';

export const MAX_QTY = 1_000_000;

export interface Checked<B, K extends string> {
  ok: boolean;
  body?: B;
  errors: Partial<Record<K, string>>;
}

const WHOLE = /^\d+$/;

function whole(raw: string, min: number, max: number, what: string): { value?: number; error?: string } {
  const t = raw.trim();
  if (!WHOLE.test(t)) return { error: `${what} must be a whole number.` };
  const n = Number(t);
  if (n < min || n > max) return { error: `${what} must be between ${min.toLocaleString('en-IN')} and ${max.toLocaleString('en-IN')}.` };
  return { value: n };
}

/** A signed whole number such as -3 or 12. */
function signed(raw: string, max: number, what: string): { value?: number; error?: string } {
  const t = raw.trim();
  if (!/^-?\d+$/.test(t)) return { error: `${what} must be a whole number.` };
  const n = Number(t);
  if (Math.abs(n) > max) return { error: `${what} cannot be more than ${max.toLocaleString('en-IN')}.` };
  return { value: n };
}

// ---------- Create a stock item ----------
export interface StockItemForm {
  name: string;
  pack_size: string;
  category: string;
  unit: string;
  mrp: string; // rupees
  hsn: string;
  gst_rate: string;
  code: string;
  warehouse_id: string;
  qty: string;
  reorder_level: string;
  bin_note: string;
}

export const EMPTY_STOCK_ITEM: StockItemForm = {
  name: '', pack_size: '', category: '', unit: '', mrp: '', hsn: '', gst_rate: '', code: '', warehouse_id: '', qty: '', reorder_level: '', bin_note: '',
};

type StockItemKey = keyof StockItemForm;

export function checkStockItem(f: StockItemForm): Checked<StockItemBody, StockItemKey> {
  const errors: Partial<Record<StockItemKey, string>> = {};
  const name = f.name.trim();
  if (!name) errors.name = 'Enter the item name.';
  else if (name.length > 200) errors.name = 'The name is too long (200 characters at most).';

  let mrp = NaN;
  const mrpText = f.mrp.trim().replace(/^₹\s*/, '');
  if (!mrpText) errors.mrp = 'Enter the MRP in rupees.';
  else if (!/^\d{1,9}(\.\d{1,2})?$/.test(mrpText)) errors.mrp = 'The MRP is a number of rupees such as 199 or 199.50, not below zero.';
  else mrp = Number(mrpText);

  const hsn = checkHsn(f.hsn);
  if (!hsn.ok) errors.hsn = hsn.error;
  const rate = checkGstRate(f.gst_rate);
  if (!rate.ok) errors.gst_rate = rate.error;

  const code = f.code.trim();
  if (code && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(code)) {
    errors.code = 'The item code uses letters, digits, - and _ only (40 characters at most). Leave it blank to have one made up.';
  }

  let qty: number | undefined;
  if (f.qty.trim()) {
    const q = whole(f.qty, 0, MAX_QTY, 'The first stock');
    if (q.error) errors.qty = q.error;
    else qty = q.value;
  }
  let reorder: number | undefined;
  if (f.reorder_level.trim()) {
    const r = whole(f.reorder_level, 0, MAX_QTY, 'The low-stock level');
    if (r.error) errors.reorder_level = r.error;
    else reorder = r.value;
  }
  if (f.pack_size.trim().length > 60) errors.pack_size = 'The pack size is too long (60 characters at most).';
  if (f.category.trim().length > 80) errors.category = 'The category is too long (80 characters at most).';
  if (f.unit.trim().length > 20) errors.unit = 'The unit is too long (20 characters at most).';
  if (f.bin_note.trim().length > 120) errors.bin_note = 'The shelf note is too long (120 characters at most).';

  if (Object.keys(errors).length) return { ok: false, errors };
  const body: StockItemBody = { name, mrp };
  if (f.pack_size.trim()) body.pack_size = f.pack_size.trim();
  if (f.category.trim()) body.category = f.category.trim();
  if (f.unit.trim()) body.unit = f.unit.trim();
  // Only what was typed. A blank HSN or rate is left out, never filled in.
  if (hsn.value !== null) body.hsn = hsn.value;
  if (rate.value !== null) body.gst_rate_percent = rate.value;
  if (code) body.code = code.toUpperCase();
  if (f.warehouse_id) body.warehouse_id = f.warehouse_id;
  if (qty !== undefined && qty > 0) body.qty = qty;
  if (reorder !== undefined) body.reorder_level = reorder;
  if (f.bin_note.trim()) body.bin_note = f.bin_note.trim();
  return { ok: true, body, errors };
}

// ---------- Receive goods ----------
export interface ReceiveForm {
  sku_id: string;
  warehouse_id: string;
  qty: string;
  supplier: string;
  batch: string;
  expiry: string;
  note: string;
}

type ReceiveKey = keyof ReceiveForm;

export function isRealDate(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function checkReceive(f: ReceiveForm): Checked<ReceiveBody, ReceiveKey> {
  const errors: Partial<Record<ReceiveKey, string>> = {};
  if (!f.sku_id) errors.sku_id = 'Choose the item that arrived.';
  const q = whole(f.qty, 1, MAX_QTY, 'The quantity');
  if (!f.qty.trim()) errors.qty = 'Enter how many units arrived.';
  else if (q.error) errors.qty = q.error;
  if (f.expiry.trim() && !isRealDate(f.expiry.trim())) errors.expiry = 'Use a real date, for example 2027-01-31.';
  if (f.supplier.trim().length > 120) errors.supplier = 'The supplier name is too long (120 characters at most).';
  if (f.batch.trim().length > 60) errors.batch = 'The batch is too long (60 characters at most).';
  if (f.note.trim().length > 300) errors.note = 'The note is too long (300 characters at most).';
  if (Object.keys(errors).length) return { ok: false, errors };
  const body: ReceiveBody = { sku_id: f.sku_id, qty: q.value! };
  if (f.warehouse_id) body.warehouse_id = f.warehouse_id;
  if (f.supplier.trim()) body.supplier = f.supplier.trim();
  if (f.batch.trim()) body.batch = f.batch.trim();
  if (f.expiry.trim()) body.expiry = f.expiry.trim();
  if (f.note.trim()) body.note = f.note.trim();
  return { ok: true, body, errors };
}

// ---------- Adjust / recount ----------
export interface AdjustForm {
  type: 'delta' | 'recount';
  delta: string;
  counted: string;
  reason: string;
  note: string;
}

type AdjustKey = 'delta' | 'counted' | 'reason' | 'note';

export function checkAdjust(
  f: AdjustForm,
  row: { qty_available: number; qty_reserved: number },
): Checked<AdjustBody, AdjustKey> {
  const errors: Partial<Record<AdjustKey, string>> = {};
  const reason = f.reason.trim();
  if (reason.length < 3) errors.reason = 'Give a reason of at least 3 characters. It is kept in the stock book.';
  if (reason.length > 300) errors.reason = 'The reason is too long (300 characters at most).';
  if (f.note.trim().length > 300) errors.note = 'The note is too long (300 characters at most).';
  let delta = 0;
  let counted = 0;
  if (f.type === 'delta') {
    const d = signed(f.delta, MAX_QTY, 'The change');
    if (!f.delta.trim()) errors.delta = 'Enter how many units to add (3) or remove (-3).';
    else if (d.error) errors.delta = d.error;
    else if (d.value === 0) errors.delta = 'The change must be a number other than 0.';
    else {
      delta = d.value!;
      if (row.qty_available + delta < row.qty_reserved) {
        errors.delta = `${row.qty_reserved} units are reserved for orders, so on-hand cannot go below that. The most you can remove is ${Math.max(0, row.qty_available - row.qty_reserved)}.`;
      }
    }
  } else {
    const c = whole(f.counted, 0, MAX_QTY, 'The counted number');
    if (!f.counted.trim()) errors.counted = 'Enter the number you counted on the shelf.';
    else if (c.error) errors.counted = c.error;
    else {
      counted = c.value!;
      if (counted < row.qty_reserved) {
        errors.counted = `${row.qty_reserved} units are reserved for orders, so the count cannot be lower than that.`;
      }
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const note = f.note.trim() || undefined;
  const body: AdjustBody =
    f.type === 'delta'
      ? { type: 'delta', delta, reason, ...(note ? { note } : {}) }
      : { type: 'recount', counted_qty: counted, reason, ...(note ? { note } : {}) };
  return { ok: true, body, errors };
}

// ---------- Warehouse ----------
export interface WarehouseForm {
  name: string;
  address: string;
  pincode: string;
  make_default: boolean;
}

type WarehouseKey = 'name' | 'address' | 'pincode';

export function checkWarehouse(f: WarehouseForm): Checked<WarehouseBody, WarehouseKey> {
  const errors: Partial<Record<WarehouseKey, string>> = {};
  const name = f.name.trim();
  if (!name) errors.name = 'Enter the warehouse name.';
  else if (name.length > 120) errors.name = 'The name is too long (120 characters at most).';
  if (f.pincode.trim() && !/^\d{6}$/.test(f.pincode.trim())) errors.pincode = 'A pincode is 6 digits.';
  if (f.address.trim().length > 300) errors.address = 'The address is too long (300 characters at most).';
  if (Object.keys(errors).length) return { ok: false, errors };
  const body: WarehouseBody = { name };
  if (f.address.trim()) body.address = f.address.trim();
  if (f.pincode.trim()) body.pincode = f.pincode.trim();
  if (f.make_default) body.make_default = true;
  return { ok: true, body, errors };
}
