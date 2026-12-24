import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, PackagePlus, Plus, Warehouse as WarehouseIcon } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card } from '@/components/ui/primitives';
import { DataTable, Pagination } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { FilterBar, SearchInput } from '@/components/ui/Filters';
import { Pill } from '@/components/ui/StatusPill';
import {
  AdjustDialog,
  MovementsModal,
  ReceiveDialog,
  RowEditDialog,
  StockItemDialog,
  WarehouseDialog,
} from '@/components/store/StockDialogs';
import { useWarehouseOptions } from '@/lib/useWarehouseOptions';
import { errorMessage } from '@/lib/errors';
import { num } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { useAuth } from '@/auth/AuthContext';
import type { StockRow } from '@/api/commerceTypes';

const PAGE_SIZE = 50;

type Dialog =
  | { kind: 'receive'; row: StockRow | null }
  | { kind: 'adjust'; row: StockRow }
  | { kind: 'edit'; row: StockRow }
  | { kind: 'history'; row: StockRow | null }
  | { kind: 'item' }
  | { kind: 'warehouse' }
  | null;

export function StoreStockPage() {
  const { can } = useAuth();
  const canSettings = can('store_settings_manage');
  const [q, setQ] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [low, setLow] = useState(false);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const debouncedQ = useDebounced(q, 300);
  const whs = useWarehouseOptions();

  const query = useQuery({
    queryKey: ['store', 'stock', 'list', { q: debouncedQ, warehouse, low, page }],
    queryFn: () =>
      storeApi.stock.list({
        q: debouncedQ.trim() || undefined,
        warehouse_id: warehouse || undefined,
        low_stock: low || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  });

  const columns: Column<StockRow>[] = [
    {
      key: 'item',
      header: 'Item',
      render: (r) => (
        <div>
          <div className="font-medium">{r.sku_name ?? '—'}</div>
          <div className="text-xs text-ink-faint">
            <span className="tnum">{r.sku_code ?? ''}</span>
            {r.pack_size ? ` · ${r.pack_size}` : ''}
          </div>
        </div>
      ),
    },
    { key: 'wh', header: 'Warehouse', render: (r) => r.warehouse_name ?? '—' },
    { key: 'on', header: 'On hand', align: 'right', render: (r) => <span className="tnum">{num(r.qty_available)}</span> },
    { key: 'res', header: 'Held for orders', align: 'right', render: (r) => <span className="tnum">{num(r.qty_reserved)}</span> },
    {
      key: 'sell',
      header: 'Can sell',
      align: 'right',
      render: (r) => (
        <div className="tnum">
          <span className={`font-medium ${r.low_stock ? 'text-warning' : ''}`}>{num(r.sellable)}</span>
          {r.low_stock && (
            <div>
              <Pill tone={r.sellable === 0 ? 'danger' : 'warning'} className="normal-case">{r.sellable === 0 ? 'sold out' : 'low'}</Pill>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'shelf',
      header: 'Shelf · low level',
      render: (r) => (
        <button className="cursor-pointer text-left text-xs text-ink-muted hover:text-ink" onClick={() => setDialog({ kind: 'edit', row: r })}>
          {r.bin_note || 'No shelf note'}
          <br />
          alert at {num(r.reorder_level)}
        </button>
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          <Button className="h-8 px-2.5" onClick={() => setDialog({ kind: 'receive', row: r })}>
            Receive
          </Button>
          <Button variant="secondary" className="h-8 px-2.5" onClick={() => setDialog({ kind: 'adjust', row: r })}>
            Correct
          </Button>
          <Button variant="ghost" className="h-8 px-2" aria-label={`Stock book for ${r.sku_name ?? 'item'}`} onClick={() => setDialog({ kind: 'history', row: r })}>
            <History className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Stock"
        description="What is on the shelf, what orders are holding, and what can still be sold. Goods you receive and corrections you make are written to the stock book with who did them."
        actions={
          <>
            {canSettings && (
              <Button variant="ghost" onClick={() => setDialog({ kind: 'warehouse' })}>
                <WarehouseIcon className="h-4 w-4" strokeWidth={1.5} />
                Add warehouse
              </Button>
            )}
            <Button variant="secondary" onClick={() => setDialog({ kind: 'item' })}>
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              New stock item
            </Button>
            <Button variant="secondary" onClick={() => setDialog({ kind: 'history', row: null })}>
              <History className="h-4 w-4" strokeWidth={1.5} />
              Stock book
            </Button>
            <Button onClick={() => setDialog({ kind: 'receive', row: null })}>
              <PackagePlus className="h-4 w-4" strokeWidth={1.5} />
              Receive goods
            </Button>
          </>
        }
      />

      <Card pad={false}>
        <div className="p-3">
          <FilterBar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Item name or code…" />
            <select className="input w-auto" aria-label="Warehouse" value={warehouse} onChange={(e) => { setWarehouse(e.target.value); setPage(1); }}>
              <option value="">Every warehouse</option>
              {(whs.data?.items ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={low} onChange={(e) => { setLow(e.target.checked); setPage(1); }} />
              Low or sold out only
            </label>
          </FilterBar>
        </div>
        <DataTable
          columns={columns}
          rows={query.data?.items ?? []}
          rowKey={(r) => r.id}
          loading={query.isLoading}
          error={query.isError && !query.data ? errorMessage(query.error) : null}
          onRetry={() => query.refetch()}
          emptyTitle={low || debouncedQ ? 'No stock rows match' : 'No stock yet'}
          emptyHint={low || debouncedQ ? 'Clear the filters to see everything.' : 'Create a stock item, or receive goods into a warehouse, to start.'}
        />
        <div className="border-t border-line px-2">
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data?.total ?? 0} onPage={setPage} />
        </div>
      </Card>

      {dialog?.kind === 'receive' && <ReceiveDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'adjust' && <AdjustDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'edit' && <RowEditDialog row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'history' && <MovementsModal row={dialog.row} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'item' && <StockItemDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'warehouse' && <WarehouseDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
