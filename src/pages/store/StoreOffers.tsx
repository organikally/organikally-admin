import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { listItems, storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, Field } from '@/components/ui/primitives';
import { DataTable } from '@/components/ui/DataTable';
import type { Column } from '@/components/ui/DataTable';
import { ProductPicker } from '@/components/store/ProductPicker';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { RecordHistory } from '@/components/audit/RecordHistory';
import { Modal } from '@/components/ui/Modal';
import { Pill } from '@/components/ui/StatusPill';
import { formatPaise, num, dateShort } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useToast } from '@/components/ui/Toast';
import { useActionRunner } from '@/lib/useActionRunner';
import {
  EMPTY_OFFER,
  OFFER_STATE_LABEL,
  offerProblems,
  offerReward,
  offerState,
  offerToForm,
  offerToInput,
} from '@/lib/offerForm';
import type { OfferForm } from '@/lib/offerForm';
import type { Offer, OfferScope, OfferType } from '@/api/marketingTypes';

const STATE_TONE = { live: 'success', scheduled: 'info', ended: 'neutral', off: 'neutral' } as const;

export function StoreOffersPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<Offer | null>(null);
  const [form, setForm] = useState<OfferForm>(EMPTY_OFFER);
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [switchOff, setSwitchOff] = useState<Offer | null>(null);
  const runner = useActionRunner();

  const query = useQuery({
    queryKey: ['store', 'offers'],
    queryFn: () => storeApi.offers.list({ page_size: 100 }),
  });
  const offers = listItems(query.data);

  const refresh = () => qc.invalidateQueries({ queryKey: ['store', 'offers'] });

  const problems = offerProblems(form);

  const save = useMutation({
    mutationFn: () => {
      const body = offerToInput(form, editing);
      return editing ? storeApi.offers.update(editing.id, body) : storeApi.offers.create(body);
    },
    onSuccess: () => {
      toast.success(editing ? 'Offer saved' : 'Offer created');
      setOpen(false);
      void refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_OFFER);
    setTouched(false);
    setOpen(true);
  }
  function openEdit(o: Offer) {
    setEditing(o);
    setForm(offerToForm(o));
    setTouched(false);
    setOpen(true);
  }
  function patch<K extends keyof OfferForm>(key: K, value: OfferForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }
  function onSave() {
    setTouched(true);
    if (problems.length > 0) return;
    save.mutate();
  }

  const columns: Column<Offer>[] = [
    {
      key: 'name',
      header: 'Offer',
      render: (o) => (
        <div>
          <div className="font-medium">{o.name}</div>
          {o.members_only && <div className="text-xs font-medium text-ink-soft">Club members only</div>}
          {o.combine_with_coupon && <div className="text-xs text-ink-faint">Can be used with a coupon</div>}
        </div>
      ),
    },
    { key: 'reward', header: 'Reward', render: (o) => offerReward(o) },
    {
      key: 'scope',
      header: 'For',
      render: (o) => (
        <span className="text-xs text-ink-faint">
          {o.applies_to === 'all' ? 'All products' : o.applies_to === 'category' ? `Category: ${o.category}` : `${o.product_ids?.length ?? 0} products`}
        </span>
      ),
    },
    { key: 'min', header: 'Min order', align: 'right', render: (o) => (o.min_order_value_paise ? formatPaise(o.min_order_value_paise) : '—') },
    { key: 'used', header: 'Orders', align: 'right', render: (o) => <span className="tnum">{num(o.orders_count ?? 0)}</span> },
    { key: 'ends', header: 'Ends', render: (o) => (o.ends_at ? dateShort(o.ends_at) : 'No end date') },
    {
      key: 'status',
      header: 'Status',
      render: (o) => {
        const s = offerState(o);
        return <Pill tone={STATE_TONE[s]}>{OFFER_STATE_LABEL[s]}</Pill>;
      },
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (o) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" className="h-9 px-2.5 md:h-7" onClick={(e) => { e.stopPropagation(); openEdit(o); }}>
            Edit
          </Button>
          {o.active && (
            <Button
              variant="ghost"
              className="h-9 px-2.5 text-danger md:h-7"
              onClick={(e) => { e.stopPropagation(); runner.clearError(); setSwitchOff(o); }}
            >
              Switch off
            </Button>
          )}
        </div>
      ),
    },
  ];

  const liveCount = offers.filter((o) => offerState(o) === 'live').length;

  return (
    <div>
      <PageHeader
        title="Offers"
        description="Discounts that apply by themselves, with no code. Shoppers get the one offer that saves them the most, never two. New offers start switched off."
        actions={<Button onClick={openCreate}><Plus className="h-4 w-4" strokeWidth={1.5} />New offer</Button>}
      />

      {!query.isLoading && !query.isError && (
        <p className="mb-3 text-sm text-ink-muted">
          {liveCount === 0 ? 'No offer is live. Shoppers pay the normal price.' : `${liveCount} ${liveCount === 1 ? 'offer is' : 'offers are'} live now.`}
        </p>
      )}

      <Card pad={false}>
        <DataTable
          columns={columns}
          rows={offers}
          rowKey={(o) => o.id}
          loading={query.isLoading}
          error={query.isError ? errorMessage(query.error) : null}
          onRetry={() => query.refetch()}
          onRowClick={openEdit}
          emptyTitle="No offers yet"
          emptyHint="Create one, for example 10% off orders above ₹999, or Buy 2 get 1 free on one oil."
        />
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeOnBackdrop={false}
        title={editing ? `Edit ${editing.name}` : 'New offer'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={save.isPending} onClick={onSave}>
              {editing ? 'Save changes' : 'Create offer'}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Name shoppers see" required hint="Shown in the cart and on the order, for example Festival offer. Up to 60 characters.">
              <input className="input" value={form.name} maxLength={60} onChange={(e) => patch('name', e.target.value)} />
            </Field>
          </div>
          <Field label="Type">
            <select className="input" value={form.type} onChange={(e) => patch('type', e.target.value as OfferType)}>
              <option value="percent">Percent off</option>
              <option value="amount">Rupees off</option>
              <option value="buy_x_get_y">Buy some, get some free</option>
            </select>
          </Field>
          <Field label="Priority" hint="If two offers save the same, the higher number wins.">
            <input className="input" inputMode="numeric" value={form.priority} onChange={(e) => patch('priority', e.target.value)} />
          </Field>

          {form.type === 'percent' && (
            <>
              <Field label="Percent off (%)" required>
                <input className="input" inputMode="numeric" value={form.percent_off} onChange={(e) => patch('percent_off', e.target.value)} />
              </Field>
              <Field label="Most it can take off (₹)" hint="Optional cap on the saving">
                <input className="input" inputMode="decimal" value={form.max_discount} onChange={(e) => patch('max_discount', e.target.value)} />
              </Field>
            </>
          )}
          {form.type === 'amount' && (
            <Field label="Amount off (₹)" required>
              <input className="input" inputMode="decimal" value={form.amount_off} onChange={(e) => patch('amount_off', e.target.value)} />
            </Field>
          )}
          {form.type === 'buy_x_get_y' && (
            <>
              <Field label="Customer buys" required hint="Units">
                <input className="input" inputMode="numeric" value={form.buy_qty} onChange={(e) => patch('buy_qty', e.target.value)} />
              </Field>
              <Field label="And gets free" required hint="Units">
                <input className="input" inputMode="numeric" value={form.get_qty} onChange={(e) => patch('get_qty', e.target.value)} />
              </Field>
              <p className="text-xs text-ink-faint sm:col-span-2">
                For each product, every {Number(form.buy_qty || 0) + Number(form.get_qty || 0) || '?'} units in the cart, {form.get_qty || '?'} {Number(form.get_qty) === 1 ? 'is' : 'are'} free.
              </p>
            </>
          )}

          <Field label="Minimum order (₹)" hint="Leave blank for no minimum">
            <input className="input" inputMode="decimal" value={form.min_order_value} onChange={(e) => patch('min_order_value', e.target.value)} />
          </Field>
          <Field label="Applies to">
            <select className="input" value={form.applies_to} onChange={(e) => patch('applies_to', e.target.value as OfferScope)}>
              <option value="all">All products</option>
              <option value="category">One category</option>
              <option value="product">Chosen products</option>
            </select>
          </Field>
          {form.applies_to === 'category' && (
            <div className="sm:col-span-2">
              <Field label="Category" required>
                <input className="input" value={form.category} onChange={(e) => patch('category', e.target.value)} placeholder="Oils" />
              </Field>
            </div>
          )}
          {form.applies_to === 'product' && (
            <div className="sm:col-span-2">
              <span className="label">Products <span className="text-danger">*</span></span>
              <ProductPicker by="id" value={form.product_ids} onChange={(ids) => patch('product_ids', ids)} />
            </div>
          )}

          <Field label="Starts" hint="Blank = as soon as it is switched on">
            <input className="input" type="datetime-local" value={form.starts_at} onChange={(e) => patch('starts_at', e.target.value)} />
          </Field>
          <Field label="Ends" hint="Blank = no end date">
            <input className="input" type="datetime-local" value={form.ends_at} onChange={(e) => patch('ends_at', e.target.value)} />
          </Field>

          <label className="flex min-h-9 items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={form.members_only} onChange={(e) => patch('members_only', e.target.checked)} />
            Organikally Club members only
          </label>
          <label className="flex min-h-9 items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-1" checked={form.combine_with_coupon} onChange={(e) => patch('combine_with_coupon', e.target.checked)} />
            <span>
              Allow with a coupon code
              <span className="block text-xs text-ink-faint">
                Off: a shopper with a code gets whichever saves more, not both. A free-delivery code always works with an offer.
              </span>
            </span>
          </label>
          <label className="flex min-h-9 items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-1" checked={form.active} onChange={(e) => patch('active', e.target.checked)} />
            <span>
              Switched on
              <span className="block text-xs text-ink-faint">
                {form.active ? 'Shoppers get this offer as soon as its start time passes.' : 'Off: saved, but no shopper gets it yet.'}
              </span>
            </span>
          </label>
          {touched && problems.length > 0 && (
            <div className="sm:col-span-2">
              <Notice tone="danger">
                <ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
              </Notice>
            </div>
          )}
          {editing && (
            <div className="sm:col-span-2">
              <RecordHistory id={editing.id} version={editing.updated_at} />
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={switchOff !== null}
        title="Switch this offer off"
        confirmLabel="Switch off"
        danger
        busy={runner.isBusy}
        error={runner.error}
        facts={switchOff ? [{ label: 'Offer', value: switchOff.name }, { label: 'Reward', value: offerReward(switchOff) }] : []}
        onClose={() => setSwitchOff(null)}
        onConfirm={() => {
          const target = switchOff;
          if (!target) return;
          void runner.run('off', () => storeApi.offers.remove(target.id), {
            inline: true,
            success: 'Offer switched off',
            onSuccess: () => { setSwitchOff(null); void refresh(); },
          });
        }}
      >
        <p>New orders stop getting it straight away. Orders that already used it keep their discount. You can switch it on again by editing it.</p>
      </ConfirmDialog>
    </div>
  );
}
