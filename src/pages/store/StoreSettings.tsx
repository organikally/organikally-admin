import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { CourierSettingsCard } from '@/components/store/CourierSettingsCard';
import { WarehouseDialog } from '@/components/store/StockDialogs';
import { Button, Card, CardHeader, ErrorState, Field, LoadingState, Spinner } from '@/components/ui/primitives';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { errorMessage } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import { buildSettingsPatch, isTestKey, riskyChanges, toSettingsForm } from '@/lib/storeSettings';
import type { SettingsForm } from '@/lib/storeSettings';
import { areasChanged, areasToRows, buildAreas } from '@/lib/deliveryAreas';
import type { AreaRow } from '@/lib/deliveryAreas';
import { DeliveryAreasCard } from '@/components/store/DeliveryAreasCard';
import type { ServiceabilityMode, StoreConfig } from '@/api/types';

export function StoreSettingsPage() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['store', 'settings'],
    queryFn: storeApi.settings.get,
    // A refresh must never wipe what someone is typing.
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
  const whQuery = useQuery({
    queryKey: ['store', 'warehouses', 'for-settings'],
    queryFn: storeApi.warehouses,
    staleTime: 5 * 60_000,
  });
  const courierStatus = useQuery({
    queryKey: ['store', 'courier'],
    queryFn: storeApi.attention.courier,
    staleTime: 60_000,
  });
  const runner = useActionRunner(() => void query.refetch());

  const [base, setBase] = useState<StoreConfig | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [areaRows, setAreaRows] = useState<AreaRow[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [touched, setTouched] = useState(false);
  const [addingWarehouse, setAddingWarehouse] = useState(false);
  const baseRef = useRef(base);
  const formRef = useRef(form);
  const touchedRef = useRef(touched);
  baseRef.current = base;
  formRef.current = form;
  touchedRef.current = touched;

  useEffect(() => {
    if (!query.data) return;
    if (touchedRef.current) return; // keep what is being typed
    setBase(query.data);
    setForm(toSettingsForm(query.data));
    setAreaRows(areasToRows(query.data.delivery_areas));
  }, [query.data]);

  const built = base && form ? buildSettingsPatch(base, form) : null;
  const areaResult = buildAreas(areaRows);
  const areasDirty = !!base && areasChanged(base.delivery_areas, areaRows);
  const result = built
    ? {
        errors: built.errors,
        patch: areasDirty && areaResult.problems.length === 0 ? { ...built.patch, delivery_areas: areaResult.areas } : built.patch,
      }
    : null;
  const dirty = !!result && (Object.keys(result.patch).length > 0 || areasDirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (query.isLoading) return <LoadingState />;
  if (query.isError && !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  if (!base || !form || !result) return <LoadingState />;

  const { patch, errors } = result;
  const hasErrors = Object.keys(errors).length > 0 || (areasDirty && areaResult.problems.length > 0);
  const risky = riskyChanges(base, patch, form);

  function update<K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) {
    setTouched(true);
    setForm((f) => (f ? { ...f, [key]: value } : f));
  }

  function save() {
    void runner.run('save', () => storeApi.settings.update(patch), {
      inline: true,
      success: 'Store settings saved.',
      onSuccess: (saved) => {
        setConfirming(false);
        setTouched(false);
        qc.setQueryData(['store', 'settings'], saved);
        setBase(saved);
        setForm(toSettingsForm(saved));
        setAreaRows(areasToRows(saved.delivery_areas));
        void qc.invalidateQueries({ queryKey: ['store', 'business'] });
        void qc.invalidateQueries({ queryKey: ['store', 'courier'] });
        void qc.invalidateQueries({ queryKey: ['store', 'health-checks'] });
      },
    });
  }

  function onSaveClick() {
    if (!dirty || hasErrors) return;
    runner.clearError();
    if (risky.length > 0) setConfirming(true);
    else save();
  }

  const show = (k: keyof SettingsForm) => (touched && errors[k] ? errors[k] : undefined);

  return (
    <div>
      <PageHeader
        title="Store settings"
        description="Shipping, the courier, serviceability, the payment and return windows, and the fulfillment warehouse. Changes are audited. The seller's legal details are under Business details."
        actions={
          <Button disabled={!dirty || hasErrors || runner.isBusy} onClick={onSaveClick}>
            {runner.isBusy && <Spinner className="text-ink" />}
            Save changes
          </Button>
        }
      />

      {query.isError && (
        <Notice tone="danger" className="mb-3">
          The latest refresh failed. What you see may be out of date.
        </Notice>
      )}
      {runner.error && !confirming && (
        <Notice tone="danger" className="mb-3">
          {runner.error}
        </Notice>
      )}
      {dirty && !hasErrors && <Notice className="mb-3">You have unsaved changes.</Notice>}
      {hasErrors && touched && (
        <Notice tone="danger" className="mb-3">
          Fix the highlighted boxes to save.
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Store status" subtitle="The kill switch checkout and the cart obey" />
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              Store enabled
              <span className="ml-1 text-xs text-ink-faint">(off: checkout is refused)</span>
            </span>
            <input type="checkbox" checked={form.store_enabled} onChange={(e) => update('store_enabled', e.target.checked)} />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="Currency" hint="Fixed.">
              <input className="input" value={base.currency} readOnly disabled />
            </Field>
            <Field label="Order code prefix" hint="Fixed.">
              <input className="input" value={base.order_prefix} readOnly disabled />
            </Field>
            <NumberField
              label="Payment window (minutes)"
              hint="How long an unpaid order holds its stock before it is cancelled."
              value={form.payment_ttl_min}
              error={show('payment_ttl_min')}
              onChange={(v) => update('payment_ttl_min', v)}
            />
            <NumberField
              label="Return window (hours)"
              hint="How long after delivery a customer can ask to return (1 to 720)."
              value={form.return_window_hours}
              error={show('return_window_hours')}
              disabled={base.return_window_hours === undefined}
              onChange={(v) => update('return_window_hours', v)}
            />
            <NumberField
              label="Packaging allowance (grams)"
              hint="Added to the items' weight when a courier is booked (box, tape, filler). 0 to 5,000."
              value={form.packaging_allowance_grams}
              error={show('packaging_allowance_grams')}
              disabled={base.packaging_allowance_grams === undefined}
              onChange={(v) => update('packaging_allowance_grams', v)}
            />
            <NumberField
              label="Low-stock threshold"
              hint="At or below this, a product shows the low-stock badge."
              value={form.low_stock_threshold}
              error={show('low_stock_threshold')}
              onChange={(v) => update('low_stock_threshold', v)}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Shipping" subtitle="Entered in rupees, saved in paise" />
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Flat shipping fee (₹)"
              value={form.flat_fee}
              decimal
              error={show('flat_fee')}
              onChange={(v) => update('flat_fee', v)}
            />
            <NumberField
              label="Free-shipping threshold (₹)"
              hint="Orders at or above this, after discounts, ship free. 0 means every order ships free."
              value={form.free_threshold}
              decimal
              error={show('free_threshold')}
              onChange={(v) => update('free_threshold', v)}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Fulfillment" subtitle="Where store stock comes from" />
          <Field label="Fulfillment warehouse" hint="Store reservations and decrements use this warehouse's inventory.">
            <select
              className={`input ${show('fulfillment_warehouse_id') ? 'border-danger' : ''}`}
              value={form.fulfillment_warehouse_id}
              onChange={(e) => update('fulfillment_warehouse_id', e.target.value)}
              disabled={whQuery.isLoading}
            >
              <option value="">{whQuery.isLoading ? 'Loading warehouses…' : 'Select a warehouse…'}</option>
              {(whQuery.data?.items ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
              {/* Keep the saved value visible even when the list did not load. */}
              {form.fulfillment_warehouse_id && !(whQuery.data?.items ?? []).some((w) => w.id === form.fulfillment_warehouse_id) && !whQuery.isLoading && (
                <option value={form.fulfillment_warehouse_id}>Current warehouse (name not available)</option>
              )}
            </select>
          </Field>
          <div className="mt-2">
            <Button variant="ghost" className="h-8 px-2" onClick={() => setAddingWarehouse(true)}>
              Add a warehouse
            </Button>
          </div>
          {whQuery.isError && (
            <p className="mt-1 text-xs text-danger">
              The warehouse list did not load ({errorMessage(whQuery.error)}).{' '}
              <button className="underline" onClick={() => whQuery.refetch()}>
                Retry
              </button>
            </p>
          )}
        </Card>

        <Card>
          <CardHeader title="Payments" />
          <Field
            label="Razorpay key id"
            hint="The public key checkout hands to Razorpay. It looks like rzp_live_… The secret key is never entered here."
          >
            <input
              className={`input tnum ${show('razorpay_key_id') ? 'border-danger' : ''}`}
              value={form.razorpay_key_id}
              onChange={(e) => update('razorpay_key_id', e.target.value)}
              placeholder="rzp_live_…"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          {show('razorpay_key_id') && <p className="mt-1 text-xs text-danger">{errors.razorpay_key_id}</p>}
          {isTestKey(form.razorpay_key_id) && (
            <Notice className="mt-2">A test key (rzp_test_…) only works for test payments. The server refuses it on the live store.</Notice>
          )}
          <p className="mt-3 text-xs text-ink-faint">
            Support phone and email are in{' '}
            <Link to="/store/business" className="font-medium text-gold-ink underline">
              Business details
            </Link>
            .
          </p>
        </Card>

        <DeliveryAreasCard
          rows={areaRows}
          onChange={(r) => { setTouched(true); setAreaRows(r); }}
          problems={touched ? areaResult.problems : []}
          storeFreePaise={base.free_shipping_threshold_paise}
        />

        <CourierSettingsCard form={form} errors={errors} show={show} update={update} status={courierStatus} />

        <Card className="xl:col-span-2">
          <CardHeader title="Pincode serviceability" subtitle="Which delivery pincodes may check out" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label="Mode">
              <select className="input" value={form.serviceability_mode} onChange={(e) => update('serviceability_mode', e.target.value as ServiceabilityMode)}>
                <option value="all">All India (no block)</option>
                <option value="list">Exact pincode list</option>
                <option value="prefix">Pincode prefixes</option>
              </select>
            </Field>
            <Field label="Serviceable pincodes" hint="One per line or separated by commas. Used when the mode is the exact list.">
              <textarea
                className={`input h-28 py-2 tnum ${show('pincodes') ? 'border-danger' : ''}`}
                value={form.pincodes}
                onChange={(e) => update('pincodes', e.target.value)}
                placeholder={'110001\n110002'}
              />
            </Field>
            <Field label="Serviceable prefixes" hint="One per line or separated by commas. Used when the mode is prefixes.">
              <textarea
                className={`input h-28 py-2 tnum ${show('prefixes') ? 'border-danger' : ''}`}
                value={form.prefixes}
                onChange={(e) => update('prefixes', e.target.value)}
                placeholder={'110\n201'}
              />
            </Field>
          </div>
          {show('pincodes') && <p className="mt-1 text-xs text-danger">{errors.pincodes}</p>}
          {show('prefixes') && <p className="mt-1 text-xs text-danger">{errors.prefixes}</p>}
        </Card>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Confirm these changes"
        confirmLabel="Save anyway"
        danger
        onClose={() => {
          setConfirming(false);
          runner.clearError();
        }}
        onConfirm={save}
        busy={runner.isBusy}
        error={runner.error}
        acknowledge="I understand this takes effect straight away."
      >
        <ul className="space-y-2">
          {risky.map((r) => (
            <li key={r.title}>
              <span className="font-semibold text-ink">{r.title}.</span> {r.text}
            </li>
          ))}
        </ul>
      </ConfirmDialog>

      {addingWarehouse && (
        <WarehouseDialog
          onClose={() => setAddingWarehouse(false)}
          onCreated={() => {
            void whQuery.refetch();
            if (!touchedRef.current) void query.refetch();
          }}
        />
      )}
    </div>
  );
}

function NumberField({
  label,
  hint,
  value,
  error,
  decimal,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  error?: string;
  decimal?: boolean;
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <Field label={label} hint={error ? undefined : hint}>
        <input
          className={`input tnum ${error ? 'border-danger' : ''}`}
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={value}
          disabled={disabled}
          aria-invalid={!!error}
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
      {error && <p className="mt-1 text-[11px] text-danger">{error}</p>}
    </div>
  );
}
