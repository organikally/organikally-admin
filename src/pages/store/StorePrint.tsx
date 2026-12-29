import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/primitives';
import { Notice } from '@/components/store/ConfirmDialog';
import { Barcode, PrintSheet } from '@/components/store/PrintSheet';
import { errorMessage } from '@/lib/errors';
import { dateTime } from '@/lib/format';
import { isSafeHttpUrl } from '@/lib/openDocument';
import { slipPackages } from '@/lib/courier';
import type { DeliveryAddress } from '@/api/commerceTypes';

function Address({ a, big }: { a: DeliveryAddress; big?: boolean }) {
  return (
    <div className={big ? 'text-[15px] leading-snug' : 'text-sm leading-snug'}>
      <div className="font-bold">{a.name}</div>
      <div>{a.line1}</div>
      {a.line2 && <div>{a.line2}</div>}
      <div>
        {a.city}, {a.state}
      </div>
      <div className="font-bold tracking-wide">PIN {a.pincode}</div>
      <div className="mt-1">Phone: {a.phone}</div>
    </div>
  );
}

function BackLink({ id }: { id: string }) {
  return (
    <Link to={`/store/orders/${id}`} className="btn-ghost">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
      Back to the order
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Packing slip (A4)
// ---------------------------------------------------------------------------

export function PackingSlipPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const q = useQuery({
    queryKey: ['store', 'order', id, 'packing-slip'],
    queryFn: () => storeApi.orders.packingSlip(id),
    staleTime: 0,
  });
  const d = q.data;
  return (
    <div>
      <PageHeader title="Packing slip" description="Goes in the box. Prints on A4." actions={<BackLink id={id} />} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError && !d ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : d ? (
        <>
          {d.status === 'cancelled' || d.status === 'refunded' ? (
            <Notice tone="danger" className="mb-3">This order is {d.status}. Do not pack it.</Notice>
          ) : null}
          <PrintSheet paper="A4" ready autoPrint={params.get('print') === '1'} previewWidth="820px">
            <div style={{ fontFamily: 'system-ui, sans-serif' }}>
              <div className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
                <div>
                  <div className="text-xs uppercase tracking-widest">Packing slip</div>
                  <div className="text-2xl font-bold tabular-nums">{d.order_code}</div>
                  <div className="text-xs">Placed {dateTime(d.placed_at)}</div>
                  {d.invoice_number && <div className="text-xs">Invoice {d.invoice_number}</div>}
                </div>
                <div className="w-48">
                  <Barcode value={d.order_code} height={40} />
                  <div className="mt-0.5 text-center text-[10px] tabular-nums tracking-widest">{d.order_code}</div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-6">
                <div>
                  <div className="mb-1 text-xs font-bold uppercase tracking-widest">Deliver to</div>
                  <Address a={d.address} />
                </div>
                <div className="text-sm">
                  <div className="mb-1 text-xs font-bold uppercase tracking-widest">Courier</div>
                  <div>{d.courier ?? 'Not booked yet'}</div>
                  {d.awb && <div className="tabular-nums">AWB {d.awb}</div>}
                  {d.offer_name && (
                    <>
                      <div className="mb-1 mt-3 text-xs font-bold uppercase tracking-widest">Offer on this order</div>
                      <div className="break-words">{d.offer_name}</div>
                    </>
                  )}
                  {d.customer_note && (
                    <>
                      <div className="mb-1 mt-3 text-xs font-bold uppercase tracking-widest">Customer note</div>
                      <div className="break-words">{d.customer_note}</div>
                    </>
                  )}
                </div>
              </div>
              <table className="mt-5 w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b-2 border-black text-left text-xs uppercase tracking-widest">
                    <th className="py-1.5 pr-2">Item</th>
                    <th className="py-1.5 pr-2">Pack</th>
                    <th className="py-1.5 pr-2">Shelf</th>
                    <th className="py-1.5 text-right">Qty</th>
                    <th className="w-10 py-1.5 text-center">Packed</th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((it, i) => (
                    <tr key={i} className="border-b border-neutral-400">
                      <td className="py-2 pr-2 font-medium">
                        {it.name}
                        {it.sku_code && <div className="text-[11px] font-normal tabular-nums text-neutral-600">{it.sku_code}</div>}
                      </td>
                      <td className="py-2 pr-2">{it.pack_size ?? ''}</td>
                      <td className="py-2 pr-2">{it.bin_note ?? ''}</td>
                      <td className="py-2 text-right text-base font-bold tabular-nums">{it.qty}</td>
                      <td className="py-2 text-center">
                        <span className="inline-block h-4 w-4 border-2 border-black" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-6 text-xs text-neutral-600">Thank you for choosing Organikally.</div>
            </div>
          </PrintSheet>
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Parcel label (A6)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Delhivery packing slip (its own data, printed here)
// ---------------------------------------------------------------------------

export function CourierSlipPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const q = useQuery({
    queryKey: ['store', 'order', id, 'courier-label'],
    queryFn: () => storeApi.orders.courierLabel(id),
    staleTime: 0,
    retry: false,
  });
  const d = q.data;
  const link = d?.label_url && isSafeHttpUrl(d.label_url) ? d.label_url : null;
  const packages = d ? slipPackages(d.data) : [];
  return (
    <div>
      <PageHeader title="Courier packing slip" description="The courier's own slip for this parcel. Prints on A6." actions={<BackLink id={id} />} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError && !d ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : d && link ? (
        <Notice tone="info">
          The courier made a label for this parcel.{' '}
          <a className="font-semibold underline" href={link} target="_blank" rel="noopener noreferrer">
            Open the courier label
          </a>
        </Notice>
      ) : d && packages.length === 0 ? (
        <EmptyState title="The courier has no slip for this parcel yet" hint="Try again in a few minutes, or print the address label from the order page." />
      ) : d ? (
        <PrintSheet paper="A6" ready autoPrint={params.get('print') === '1'} previewWidth="400px">
          <div style={{ fontFamily: 'system-ui, sans-serif' }} className="space-y-4">
            {packages.map((p, i) => (
              <div key={`${p.title}-${i}`} className="space-y-2" style={i > 0 ? { pageBreakBefore: 'always' } : undefined}>
                <div className="text-[10px] font-bold uppercase tracking-widest">Delhivery</div>
                {p.awb && (
                  <div>
                    <Barcode value={p.awb} height={44} />
                    <div className="mt-0.5 text-center text-xs font-bold tabular-nums tracking-widest">{p.awb}</div>
                  </div>
                )}
                <table className="w-full text-[11px] leading-snug">
                  <tbody>
                    {p.lines.map((l) => (
                      <tr key={l.label}>
                        <td className="w-2/5 pr-2 align-top font-bold">{l.label}</td>
                        <td className="break-words align-top">{l.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </PrintSheet>
      ) : null}
    </div>
  );
}

export function LabelPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const q = useQuery({
    queryKey: ['store', 'order', id, 'label'],
    queryFn: () => storeApi.orders.label(id),
    staleTime: 0,
  });
  const d = q.data;
  const courierLabel = d?.courier_label_url && isSafeHttpUrl(d.courier_label_url) ? d.courier_label_url : null;
  return (
    <div>
      <PageHeader title="Parcel label" description="Sticks on the parcel. Prints on A6." actions={<BackLink id={id} />} />
      {q.isLoading ? (
        <LoadingState />
      ) : q.isError && !d ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : d ? (
        <>
          {courierLabel && (
            <Notice tone="info" className="mb-3">
              The courier made its own label for this parcel.{' '}
              <a className="font-semibold underline" href={courierLabel} target="_blank" rel="noopener noreferrer">
                Open the courier label
              </a>
              . Use that one on the parcel if the courier asks for it.
            </Notice>
          )}
          <PrintSheet paper="A6" ready autoPrint={params.get('print') === '1'} previewWidth="400px">
            <div style={{ fontFamily: 'system-ui, sans-serif' }} className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-widest">Deliver to</div>
              <Address a={d.address} big />
              <div className="border-t-2 border-black pt-2">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest">Order</div>
                    <div className="text-xl font-bold tabular-nums">{d.order_code}</div>
                  </div>
                  <div className="text-right text-xs">
                    <div>{d.courier ?? 'Courier not booked'}</div>
                    {d.awb && <div className="font-bold tabular-nums">AWB {d.awb}</div>}
                  </div>
                </div>
              </div>
              <div>
                <Barcode value={d.barcode_value} height={52} />
                <div className="mt-0.5 text-center text-[10px] tabular-nums tracking-widest">{d.barcode_value}</div>
              </div>
              <div className="text-[9px] text-neutral-600">From Organikally</div>
            </div>
          </PrintSheet>
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pick list (A4): what to take off the shelves for several orders
// ---------------------------------------------------------------------------

export function PickListPage() {
  const [params] = useSearchParams();
  const ids = (params.get('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const status = params.get('status') ?? '';
  const hasInput = ids.length > 0 || status !== '';
  const q = useQuery({
    queryKey: ['store', 'orders', 'pick-list', { ids: ids.join(','), status }],
    queryFn: () => storeApi.orders.pickList({ ids, status: status || undefined }),
    enabled: hasInput,
    staleTime: 0,
  });
  const d = q.data;
  return (
    <div>
      <PageHeader
        title="Pick list"
        description="What to take off the shelves, added up across the orders you chose. Prints on A4."
        actions={
          <Link to="/store/orders" className="btn-ghost">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            Back to orders
          </Link>
        }
      />
      {!hasInput ? (
        <EmptyState title="No orders chosen" hint="Tick orders on the orders page and press Print pick list." />
      ) : q.isLoading ? (
        <LoadingState />
      ) : q.isError && !d ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : d ? (
        <>
          {d.skipped.length > 0 && (
            <Notice tone="warning" className="mb-3">
              Left out because they are not paid or were cancelled or refunded: {d.skipped.map((s) => `${s.order_code} (${s.status.replace(/_/g, ' ')})`).join(', ')}.
            </Notice>
          )}
          {d.items.length === 0 ? (
            <EmptyState title="Nothing to pick" hint="None of the chosen orders needs packing." />
          ) : (
            <PrintSheet paper="A4" ready autoPrint={params.get('print') === '1'} previewWidth="820px">
              <div style={{ fontFamily: 'system-ui, sans-serif' }}>
                <div className="flex items-end justify-between border-b-2 border-black pb-2">
                  <div>
                    <div className="text-xs uppercase tracking-widest">Pick list</div>
                    <div className="text-xl font-bold">
                      {d.order_count} order{d.order_count === 1 ? '' : 's'}, {d.total_units} unit{d.total_units === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div className="text-xs">{new Date().toLocaleString('en-IN')}</div>
                </div>
                <table className="mt-3 w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b-2 border-black text-left text-xs uppercase tracking-widest">
                      <th className="py-1.5 pr-2">Shelf</th>
                      <th className="py-1.5 pr-2">Item</th>
                      <th className="py-1.5 pr-2">Pack</th>
                      <th className="py-1.5 pr-2 text-right">Take</th>
                      <th className="py-1.5 pr-2">For orders</th>
                      <th className="w-10 py-1.5 text-center">Done</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((g) => (
                      <tr key={g.sku_id} className="border-b border-neutral-400 align-top">
                        <td className="py-2 pr-2">{g.bin_note ?? ''}</td>
                        <td className="py-2 pr-2 font-medium">
                          {g.name}
                          {g.sku_code && <div className="text-[11px] font-normal tabular-nums text-neutral-600">{g.sku_code}</div>}
                        </td>
                        <td className="py-2 pr-2">{g.pack_size ?? ''}</td>
                        <td className="py-2 pr-2 text-right text-lg font-bold tabular-nums">{g.total_qty}</td>
                        <td className="py-2 pr-2 text-xs tabular-nums">{g.orders.map((o) => `${o.order_code} x${o.qty}`).join(', ')}</td>
                        <td className="py-2 text-center">
                          <span className="inline-block h-4 w-4 border-2 border-black" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PrintSheet>
          )}
        </>
      ) : null}
    </div>
  );
}
