import type { UseQueryResult } from '@tanstack/react-query';
import clsx from 'clsx';
import { Card, CardHeader, ErrorState, Field, LoadingState } from '@/components/ui/primitives';
import { Pill } from '@/components/ui/StatusPill';
import { Notice } from '@/components/store/ConfirmDialog';
import { errorMessage } from '@/lib/errors';
import { providerLabel, providerReadiness } from '@/lib/courier';
import { BOX_FIELDS } from '@/lib/storeSettings';
import type { BoxField, SettingsErrors, SettingsForm } from '@/lib/storeSettings';
import type { CourierProviderStatus, CourierStatus } from '@/api/types';

const BOX_LABEL: Record<BoxField, string> = {
  box_length_cm: 'Length (cm)',
  box_breadth_cm: 'Width (cm)',
  box_height_cm: 'Height (cm)',
};

// Shown before the server's list arrives, or when it cannot be read.
const FALLBACK: CourierProviderStatus[] = ['manual', 'shiprocket', 'delhivery'].map((name) => ({
  name,
  label: providerLabel(name),
  configured: name === 'manual',
  missing: [],
  selectable: name === 'manual',
  active: false,
  webhook_token_set: null,
  webhook_path: null,
  webhook_header: null,
}));

/**
 * Which courier books new parcels, and the parcel box. The list says whether each courier is set up on the
 * server. A courier with missing settings cannot be chosen: the server refuses it and names what is missing.
 */
export function CourierSettingsCard({
  form,
  errors,
  show,
  update,
  status,
}: {
  form: SettingsForm;
  errors: SettingsErrors;
  show: (k: keyof SettingsForm) => string | undefined;
  update: <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => void;
  status: UseQueryResult<CourierStatus>;
}) {
  const providers = status.data?.providers ?? FALLBACK;
  const chosen = form.courier_provider;
  const current = providers.find((p) => p.name === chosen);

  return (
    <Card className="xl:col-span-2">
      <CardHeader
        title="Courier"
        subtitle="Who books the parcel when staff press Book courier"
      />
      {status.isLoading ? (
        <LoadingState />
      ) : status.isError && !status.data ? (
        <ErrorState message={errorMessage(status.error)} onRetry={() => void status.refetch()} />
      ) : (
        <>
          {status.data?.selected_but_unconfigured && (
            <Notice tone="danger" className="mb-3">
              A courier is chosen but its settings are missing on the server, so parcels are being booked by hand. Finish its setup on the
              server, or choose another courier.
            </Notice>
          )}
          <div role="radiogroup" aria-label="Courier for new bookings" className="grid grid-cols-1 gap-2 md:grid-cols-3">
            {providers.map((p) => {
              const picked = chosen === p.name;
              const ready = providerReadiness(p);
              const blocked = !p.selectable && !picked;
              return (
                <label
                  key={p.name}
                  className={clsx(
                    'flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-chip border px-3 py-2.5 text-sm',
                    picked ? 'border-gold bg-gold/5' : 'border-line',
                    blocked && 'cursor-not-allowed opacity-70',
                  )}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <input
                      type="radio"
                      name="courier_provider"
                      value={p.name}
                      checked={picked}
                      disabled={blocked}
                      onChange={() => update('courier_provider', p.name)}
                    />
                    <span className="font-medium">{p.name === 'manual' ? 'By hand' : p.label}</span>
                    {p.active && <Pill tone="success">in use</Pill>}
                    {!ready.ok && <Pill tone="warning">not set up</Pill>}
                  </span>
                  <span className={clsx('break-words text-xs', ready.ok ? 'text-ink-faint' : 'text-warning')}>{ready.text}</span>
                  {p.name !== 'manual' && p.configured && p.webhook_token_set === false && (
                    <span className="break-words text-xs text-warning">
                      Its tracking webhook is closed (no token on the server). Parcels are still checked by asking the courier, so updates
                      arrive later.
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          {show('courier_provider') && <p className="mt-1 text-xs text-danger">{errors.courier_provider}</p>}
          <p className="mt-2 text-xs text-ink-faint">
            {status.data?.provider_source === 'env'
              ? 'No courier was chosen here yet, so the server default is used.'
              : 'Parcels already booked stay with the courier that took them. Their tracking, label and cancel keep going to that courier.'}
            {current && current.name !== 'manual' && current.webhook_path && (
              <>
                {' '}
                Tracking webhook: <span className="tnum break-all">{current.webhook_path}</span>
              </>
            )}
          </p>
        </>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <div className="text-sm font-medium">Parcel box</div>
        <p className="mb-2 text-xs text-ink-faint">
          Sent to the courier with every booking. Too small and the courier charges for the difference in weight; too big and you pay for
          air. Between 1 and 150 cm.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {BOX_FIELDS.map((k) => (
            <div key={k}>
              <Field label={BOX_LABEL[k]}>
                <input
                  className={clsx('input tnum', show(k) && 'border-danger')}
                  inputMode="numeric"
                  value={form[k]}
                  aria-invalid={!!show(k)}
                  onChange={(e) => update(k, e.target.value)}
                />
              </Field>
              {show(k) && <p className="mt-1 text-[11px] text-danger">{errors[k]}</p>}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
