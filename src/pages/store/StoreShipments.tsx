import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { AlertTriangle } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card } from '@/components/ui/primitives';
import { Notice } from '@/components/store/ConfirmDialog';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, SearchInput, Select } from '@/components/ui/Filters';
import { Pill } from '@/components/ui/StatusPill';
import { backlogText } from '@/lib/attention';
import {
  SHIPMENT_TABS,
  bookingStateLabel,
  parcelStateLabel,
  parcelStateTone,
  providerShort,
  shipmentNeedsLook,
  shipmentWhy,
} from '@/lib/courier';
import type { ShipmentTab } from '@/lib/courier';
import { errorMessage } from '@/lib/errors';
import { dateTime } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import type { CourierName, ShipmentFilter, ShipmentRow } from '@/api/types';

const PAGE_SIZE = 25;
const PROVIDERS: { value: CourierName; label: string }[] = [
  { value: 'shiprocket', label: 'Shiprocket' },
  { value: 'delhivery', label: 'Delhivery' },
  { value: 'manual', label: 'By hand' },
];

/** Every parcel: which courier has it, its AWB, where it is, and which ones need a person. */
export function StoreShipmentsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const first = params.get('filter') ?? '';
  const [tab, setTab] = useState<ShipmentTab>(SHIPMENT_TABS.some((t) => t.value === first) ? (first as ShipmentTab) : '');
  const [provider, setProvider] = useState(params.get('provider') ?? '');
  const [awb, setAwb] = useState('');
  const [q, setQ] = useState('');
  const [stale, setStale] = useState(params.get('stale') === '1');
  const [page, setPage] = useState(1);
  const dAwb = useDebounced(awb, 300);
  const dQ = useDebounced(q, 300);

  const query = useQuery({
    queryKey: ['store', 'shipments', { tab, provider, awb: dAwb, q: dQ, stale, page }],
    queryFn: () =>
      storeApi.shipments.list({
        filter: (tab || undefined) as ShipmentFilter | undefined,
        provider: (provider || undefined) as CourierName | undefined,
        awb: dAwb.trim() || undefined,
        q: dQ.trim() || undefined,
        stale: stale || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
    // Scans arrive by webhook and by the 30-minute check: keep the list fresh while it is open.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const data = query.data;
  const rows = data?.items ?? [];
  const hours = data?.stale_hours ?? 48;
  const counts = data?.counts ?? {};

  const columns: Column<ShipmentRow>[] = [
    {
      key: 'order',
      header: 'Order',
      render: (r) => (
        <div>
          <Link className="whitespace-nowrap font-medium tnum text-gold-ink hover:underline" to={`/store/orders/${r.order_id}`} onClick={(e) => e.stopPropagation()}>
            {r.code}
          </Link>
          <div className="text-xs text-ink-faint">
            {r.customer_name ?? '—'}
            {r.city ? ` · ${r.city}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'courier',
      header: 'Courier',
      render: (r) => (
        <div>
          <div>{providerShort(r.provider)}</div>
          {r.courier && r.courier !== r.provider && <div className="text-xs text-ink-faint">{r.courier}</div>}
        </div>
      ),
    },
    { key: 'awb', header: 'AWB', render: (r) => (r.awb ? <span className="tnum whitespace-nowrap text-xs">{r.awb}</span> : <span className="text-ink-faint">none yet</span>) },
    {
      key: 'state',
      header: 'Where it is',
      render: (r) =>
        r.parcel_state ? (
          <Pill tone={parcelStateTone(r.parcel_state)}>{parcelStateLabel(r.parcel_state)}</Pill>
        ) : r.booking && !r.awb ? (
          <Pill tone="danger">{bookingStateLabel(r.booking.state)}</Pill>
        ) : (
          <Pill tone="neutral">{r.order_status === 'delivered' ? 'Delivered' : r.shipment_status ?? '—'}</Pill>
        ),
    },
    {
      key: 'last',
      header: 'Last scan',
      render: (r) => (
        <div className="max-w-[16rem]">
          <div className="break-words">{r.tracking_status ?? '—'}</div>
          <div className="text-xs text-ink-faint tnum">{r.last_tracking_at ? dateTime(r.last_tracking_at) : r.shipped_at ? `Shipped ${dateTime(r.shipped_at)}` : ''}</div>
        </div>
      ),
    },
    {
      key: 'look',
      header: 'Needs a look',
      render: (r) => {
        const why = shipmentWhy(r, hours);
        return why ? (
          <span className="inline-flex items-start gap-1 text-xs font-medium text-danger">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span className="break-words">{why}</span>
          </span>
        ) : (
          <span className="text-ink-faint">—</span>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Shipments"
        description="Every parcel handed to a courier: Shiprocket, Delhivery or booked by hand. Parcels with a problem or no scan for a long time are marked."
      />

      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Parcel status">
        {SHIPMENT_TABS.map((t) => {
          const n = t.value ? counts[t.value as ShipmentFilter] : undefined;
          const on = tab === t.value;
          return (
            <button
              key={t.value || 'all'}
              role="tab"
              aria-selected={on}
              className={clsx(
                'min-h-9 rounded-pill border px-3 text-xs font-medium',
                on ? 'border-gold bg-gold/10 text-ink' : 'border-line text-ink-muted hover:bg-surface',
              )}
              onClick={() => {
                setTab(t.value);
                setPage(1);
              }}
            >
              {t.label}
              {n !== undefined && <span className={clsx('ml-1 tnum', n > 0 && t.value === 'booking_incomplete' ? 'text-danger' : 'text-ink-faint')}>{backlogText(n)}</span>}
            </button>
          );
        })}
      </div>

      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <SearchInput value={awb} onChange={(v) => { setAwb(v); setPage(1); }} placeholder="Search AWB…" />
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Order code or customer…" />
            <Select value={provider} onChange={(v) => { setProvider(v); setPage(1); }} options={PROVIDERS} placeholder="Any courier" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={stale} onChange={(e) => { setStale(e.target.checked); setPage(1); }} />
              No scan for {hours} hours
            </label>
          </FilterBar>
          {query.isError && data && (
            <Notice tone="danger">The latest refresh failed. What you see may be out of date.</Notice>
          )}
          {data && rows.some(shipmentNeedsLook) && tab === '' && !stale && (
            <p className="text-xs text-ink-faint">Parcels marked in red need a person to look at them.</p>
          )}
        </div>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.order_id}
          loading={query.isLoading}
          error={query.isError && !data ? errorMessage(query.error) : null}
          onRetry={() => query.refetch()}
          onRowClick={(r) => navigate(`/store/orders/${r.order_id}`)}
          emptyTitle="No parcels match"
          emptyHint={tab || awb || q || provider || stale ? 'Adjust the filters above.' : 'A parcel appears here once its order is booked with a courier or shipped.'}
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={data?.total ?? 0} onPage={setPage} />
        </div>
      </Card>
      {(tab || awb || q || provider || stale) && (
        <div className="mt-2">
          <Button
            variant="ghost"
            onClick={() => {
              setTab('');
              setAwb('');
              setQ('');
              setProvider('');
              setStale(false);
              setPage(1);
            }}
          >
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
}
