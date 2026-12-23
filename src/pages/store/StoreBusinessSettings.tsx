import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, LoadingState, Spinner } from '@/components/ui/primitives';
import { Notice } from '@/components/store/ConfirmDialog';
import { errorMessage, fieldErrors } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import {
  FIELD_LABEL,
  FIELD_MAX,
  diffForm,
  isBusinessField,
  isDirty,
  toForm,
} from '@/lib/businessSettings';
import type { BusinessField, BusinessProblem, BusinessSettings } from '@/api/types';
import type { BusinessForm } from '@/lib/businessSettings';

const HINTS: Partial<Record<BusinessField, string>> = {
  gstin: '15 characters. The first two digits must match the state.',
  state_code: 'The 2-digit GST state code, for example 07 for Delhi or 27 for Maharashtra.',
  fssai: '14 digits.',
  invoice_prefix: '1 to 4 letters or digits. It starts every invoice number.',
  pincode: '6 digits, not starting with 0.',
  grievance_phone: 'A 10-digit mobile, a landline with its STD code, or a 1800 number.',
  support_phone: 'A 10-digit mobile, a landline with its STD code, or a 1800 number.',
};

const SECTIONS: { title: string; subtitle: string; fields: BusinessField[] }[] = [
  {
    title: 'Seller',
    subtitle: 'Printed on every GST invoice and shown on the website.',
    fields: ['legal_name', 'trade_name', 'address_line1', 'address_line2', 'city', 'pincode', 'state_code', 'gstin', 'fssai', 'invoice_prefix'],
  },
  {
    title: 'Grievance officer',
    subtitle: 'Required on the website by the e-commerce rules.',
    fields: ['grievance_name', 'grievance_designation', 'grievance_email', 'grievance_phone'],
  },
  {
    title: 'Customer support',
    subtitle: 'Shown in customer emails and on the contact page.',
    fields: ['support_phone', 'support_email'],
  },
];

export function StoreBusinessSettingsPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const focusField = params.get('field');

  const query = useQuery({
    queryKey: ['store', 'business'],
    queryFn: storeApi.business.get,
    // A refresh must never wipe what someone is typing.
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
  const runner = useActionRunner(() => void query.refetch());

  const [base, setBase] = useState<BusinessForm | null>(null);
  const [form, setForm] = useState<BusinessForm | null>(null);
  const baseRef = useRef(base);
  const formRef = useRef(form);
  baseRef.current = base;
  formRef.current = form;
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const inputs = useRef<Partial<Record<BusinessField, HTMLInputElement | null>>>({});

  // Load once, and again after a save. A background refresh while editing is ignored.
  const server = query.data;
  useEffect(() => {
    if (!server) return;
    if (baseRef.current && formRef.current && isDirty(baseRef.current, formRef.current)) return;
    const next = toForm(server);
    setBase(next);
    setForm(next);
  }, [server]);

  const dirty = !!base && !!form && isDirty(base, form);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Jump to the field named in the link (?field=gstin).
  useEffect(() => {
    if (form && isBusinessField(focusField)) {
      const el = inputs.current[focusField];
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!form, focusField]);

  if (query.isLoading) return <LoadingState />;
  if (query.isError && !server)
    return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  if (!form || !base || !server) return <LoadingState />;

  const patch = diffForm(base, form);

  function set(field: BusinessField, value: string) {
    setForm((f) => (f ? { ...f, [field]: value } : f));
    setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
  }

  function save() {
    if (!base || !form || Object.keys(patch).length === 0) return;
    setErrors({});
    void runner.run('save', () => storeApi.business.update(patch), {
      inline: true,
      success: 'Business details saved.',
      onSuccess: (saved: BusinessSettings) => {
        qc.setQueryData(['store', 'business'], saved);
        void qc.invalidateQueries({ queryKey: ['store', 'settings'] });
        void qc.invalidateQueries({ queryKey: ['store', 'invoices'] });
        const next = toForm(saved);
        setBase(next);
        setForm(next);
      },
      onError: (e) => {
        const fe = fieldErrors(e);
        setErrors(fe);
        const first = Object.keys(fe).find(isBusinessField);
        if (first) inputs.current[first as BusinessField]?.focus();
      },
    });
  }

  const unfilled = (list: BusinessProblem[]) => list.filter((m) => !(m.field in patch));

  return (
    <div>
      <PageHeader
        title="Business details"
        description="The seller's legal details. GST invoices cannot be issued, and the website cannot show your legal pages, until these are filled in. Nothing is guessed or pre-filled."
        actions={
          <Button disabled={!dirty || runner.isBusy} onClick={save}>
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
      {runner.error && (
        <Notice tone="danger" className="mb-3">
          {runner.error} Nothing was saved.
        </Notice>
      )}
      {dirty && <Notice className="mb-3">You have unsaved changes.</Notice>}

      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Checklist
          title="Needed to issue GST invoices"
          ready={server.invoice_ready}
          missing={unfilled(server.invoice_missing)}
          onPick={(f) => inputs.current[f as BusinessField]?.focus()}
        />
        <Checklist
          title="Needed on the website"
          ready={server.website_missing.length === 0}
          missing={unfilled(server.website_missing)}
          onPick={(f) => inputs.current[f as BusinessField]?.focus()}
        />
      </div>

      <div className="space-y-4">
        {SECTIONS.map((sec) => (
          <Card key={sec.title}>
            <CardHeader title={sec.title} subtitle={sec.subtitle} />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {sec.fields.map((f) => (
                <div key={f} className={f === 'legal_name' || f === 'address_line1' || f === 'address_line2' ? 'md:col-span-2' : undefined}>
                  <label className="block">
                    <span className="label">{FIELD_LABEL[f]}</span>
                    <input
                      ref={(el) => {
                        inputs.current[f] = el;
                      }}
                      className={`input ${errors[f] ? 'border-danger focus:border-danger focus:ring-danger/20' : ''} ${f === 'gstin' || f === 'invoice_prefix' ? 'uppercase tnum' : ''}`}
                      value={form[f]}
                      maxLength={FIELD_MAX[f]}
                      aria-invalid={!!errors[f]}
                      aria-describedby={`${f}-note`}
                      autoComplete="off"
                      inputMode={f === 'pincode' || f === 'fssai' || f === 'state_code' ? 'numeric' : undefined}
                      onChange={(e) => set(f, e.target.value)}
                    />
                    <span id={`${f}-note`} className="mt-1 block text-[11px]">
                      {errors[f] ? (
                        <span className="text-danger">{errors[f]}</span>
                      ) : f === 'state_code' && server.state_name && form.state_code.trim() === (base.state_code ?? '').trim() ? (
                        <span className="text-ink-faint">{server.state_name}</span>
                      ) : HINTS[f] ? (
                        <span className="text-ink-faint">{HINTS[f]}</span>
                      ) : null}
                    </span>
                  </label>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

      <p className="mt-4 text-xs text-ink-faint">
        Clearing a box and saving removes that detail. Every change is recorded in the audit log. If any box is
        invalid, nothing at all is saved. Operational settings (shipping, serviceability, payment window) are on the{' '}
        <Link to="/store/settings" className="font-medium text-gold-ink underline">
          Settings
        </Link>{' '}
        page.
      </p>
    </div>
  );
}

function Checklist({
  title,
  ready,
  missing,
  onPick,
}: {
  title: string;
  ready: boolean;
  missing: BusinessProblem[];
  onPick: (field: string) => void;
}) {
  return (
    <Card>
      <h3 className="mb-2 flex items-center gap-2 font-display text-base leading-tight text-ink">
        {ready && missing.length === 0 && <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.5} />}
        {title}
      </h3>
      {missing.length === 0 ? (
        <p className="text-sm text-ink-faint">{ready ? 'Everything is filled in.' : 'The details you are entering cover what was missing. Save to check.'}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {missing.map((m) => (
            <li key={m.field}>
              <button type="button" onClick={() => onPick(m.field)} className="cursor-pointer break-words text-left hover:underline">
                <span className="font-medium">{m.label}</span>
                {m.problem && <span className="text-ink-faint"> · {m.problem}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
