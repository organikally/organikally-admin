import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';
import { Button, Card, CardHeader, ErrorState, Field, LoadingState, Spinner } from '@/components/ui/primitives';
import { Notice } from '@/components/store/ConfirmDialog';
import { SaveBar } from '@/components/website/SaveBar';
import { Modal } from '@/components/ui/Modal';
import { Pill } from '@/components/ui/StatusPill';
import { useFormDraft } from '@/lib/useFormDraft';
import { useActionRunner } from '@/lib/useActionRunner';
import { errorMessage } from '@/lib/errors';
import {
  cartReminderProblem,
  dailyLimitProblem,
  EMAIL_LIMITS,
  EMAIL_PLACEHOLDERS,
  emailWordingProblems,
  trackingProblems,
  trackingSummary,
  trackingToSend,
  unknownPlaceholders,
} from '@/lib/marketing';
import type { EmailText, MarketingSettings } from '@/api/marketingTypes';

// ---------- cart reminder + daily limit ----------
interface CartForm {
  cart_email: boolean;
  hours: string;
  daily_limit: string;
}
const EMPTY_CART: CartForm = { cart_email: false, hours: '4', daily_limit: '60' };

export function CartReminderTab() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['store', 'marketing'], queryFn: storeApi.marketing.get, refetchOnWindowFocus: false });
  const runner = useActionRunner(() => void query.refetch());
  const [form, setForm, saved] = useFormDraft<MarketingSettings, CartForm>(
    'marketing',
    query.data,
    (m) => ({ cart_email: m.cart_email, hours: String(m.cart_email_after_hours), daily_limit: String(m.daily_limit) }),
    EMPTY_CART,
  );
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  const m = query.data;
  const problem = (form.cart_email ? cartReminderProblem(form.hours) : null) ?? dailyLimitProblem(form.daily_limit) ?? undefined;
  const dirty =
    form.cart_email !== m.cart_email ||
    form.hours !== String(m.cart_email_after_hours) ||
    form.daily_limit !== String(m.daily_limit);

  function save() {
    void runner.run(
      'save',
      () =>
        storeApi.marketing.update({
          cart_email: form.cart_email,
          cart_email_after_hours: Number(form.hours),
          daily_limit: Number(form.daily_limit),
        }),
      {
        inline: true,
        success: 'Saved.',
        onSuccess: (r) => {
          qc.setQueryData(['store', 'marketing'], r);
          saved();
        },
      },
    );
  }

  return (
    <div>
      <Card>
        <CardHeader title="Cart reminder email" subtitle="A friendly email to someone who left things in their cart" />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={form.cart_email} onChange={(e) => setForm({ ...form, cart_email: e.target.checked })} />
          <span>
            Send cart reminder emails
            <span className="block text-xs text-ink-faint">
              Off by default. Only customers who agreed to marketing emails and kept cart reminders on get one. One email for each cart, never at night, never after they ordered.
            </span>
          </span>
        </label>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Wait this many hours first" hint="1 to 72">
            <input className="input" inputMode="numeric" disabled={!form.cart_email} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
          </Field>
          <Field label="Marketing emails a day, at most" hint="Newsletters and cart reminders share this. 0 pauses them. Order emails are never held back.">
            <input className="input" inputMode="numeric" value={form.daily_limit} onChange={(e) => setForm({ ...form, daily_limit: e.target.value })} />
          </Field>
        </div>
      </Card>
      <SaveBar
        dirty={dirty}
        saving={runner.busy === 'save'}
        error={runner.error}
        problem={problem}
        onSave={save}
        onDiscard={() => setForm({ cart_email: m.cart_email, hours: String(m.cart_email_after_hours), daily_limit: String(m.daily_limit) })}
      />
    </div>
  );
}

// ---------- email wording ----------
export function EmailWordingTab() {
  const query = useQuery({ queryKey: ['store', 'emails'], queryFn: storeApi.emails.list });
  const [editing, setEditing] = useState<EmailText | null>(null);

  if (query.isLoading) return <LoadingState />;
  if (query.isError) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  const items = query.data?.items ?? [];

  return (
    <div>
      <p className="mb-3 max-w-[72ch] text-sm text-ink-muted">
        Add a short note near the top of a customer email, or change its subject. You can use {EMAIL_PLACEHOLDERS.join(' and ')} to put in the customer's name and the order number.
      </p>
      <Card pad={false}>
        <ul className="divide-y divide-line">
          {items.map((e) => (
            <li key={e.event} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium text-ink">{e.label}</div>
                <div className="truncate text-xs text-ink-faint">Subject: {e.subject || e.default_subject}</div>
                {e.note && <div className="truncate text-xs text-ink-muted">Note: {e.note}</div>}
              </div>
              {e.subject || e.note ? <Pill tone="info">changed</Pill> : <Pill tone="neutral">standard</Pill>}
              <Button variant="ghost" className="h-9 px-3" onClick={() => setEditing(e)}>Edit</Button>
            </li>
          ))}
        </ul>
      </Card>
      {editing && <EmailEditor email={editing} onClose={() => setEditing(null)} onSaved={() => void query.refetch()} />}
    </div>
  );
}

function EmailEditor({ email, onClose, onSaved }: { email: EmailText; onClose: () => void; onSaved: () => void }) {
  const runner = useActionRunner();
  const [subject, setSubject] = useState(email.subject ?? '');
  const [note, setNote] = useState(email.note ?? '');
  const [html, setHtml] = useState<{ subject: string; html: string } | null>(null);
  const problems = emailWordingProblems(subject, note);
  const odd = unknownPlaceholders(`${subject} ${note}`);

  function save(clear: boolean) {
    void runner.run(
      'save',
      () =>
        storeApi.emails.update({
          event: email.event,
          subject: clear ? null : subject.trim() || null,
          note: clear ? null : note.trim() || null,
        }),
      {
        inline: true,
        success: clear ? 'Back to the standard wording.' : 'Saved.',
        onSuccess: () => { onSaved(); onClose(); },
      },
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      closeOnBackdrop={false}
      title={email.label}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => save(true)} disabled={runner.isBusy}>Use standard wording</Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={runner.isBusy || problems.length > 0} onClick={() => save(false)}>
            {runner.busy === 'save' && <Spinner className="text-ink" />}
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Subject" hint={`Blank = "${email.default_subject}". Up to ${EMAIL_LIMITS.subject} characters.`}>
          <input className="input" value={subject} maxLength={EMAIL_LIMITS.subject} onChange={(e) => setSubject(e.target.value)} placeholder={email.default_subject} />
        </Field>
        <Field label="Note near the top" hint={`Plain text, up to ${EMAIL_LIMITS.note} characters (${note.length} used).`}>
          <textarea className="input h-28 py-2" value={note} maxLength={EMAIL_LIMITS.note} onChange={(e) => setNote(e.target.value)} placeholder="Thank you for choosing us, {name}." />
        </Field>
        {odd.length > 0 && <Notice>{odd.join(', ')} will be sent exactly as typed. Only {EMAIL_PLACEHOLDERS.join(' and ')} are filled in.</Notice>}
        {problems.map((p) => <Notice key={p} tone="danger">{p}</Notice>)}
        {runner.error && <Notice tone="danger">{runner.error}</Notice>}
        <div>
          <Button
            variant="secondary"
            disabled={runner.isBusy}
            onClick={() => void runner.run('preview', () => storeApi.emails.preview(email.event), { onSuccess: (p) => setHtml(p) })}
          >
            {runner.busy === 'preview' && <Spinner className="text-current" />}
            Preview the saved email
          </Button>
          <span className="ml-2 text-xs text-ink-faint">Shows the last saved wording. Save first to see a change.</span>
        </div>
        {html && (
          <div>
            <div className="mb-1 text-xs text-ink-faint">Subject: {html.subject}</div>
            {/* The email is shown in a sandbox so nothing in it can run or reach this page. */}
            <iframe title="Email preview" sandbox="" srcDoc={html.html} className="h-96 w-full rounded-chip border border-line bg-white" />
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------- visitor tracking ----------
interface TrackForm { ga: string; pixel: string }
const EMPTY_TRACK: TrackForm = { ga: '', pixel: '' };

export function TrackingTab() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['store', 'content'], queryFn: storeApi.content.get, refetchOnWindowFocus: false });
  const runner = useActionRunner(() => void query.refetch());
  const [form, setForm, saved] = useFormDraft(
    'tracking',
    query.data,
    (c): TrackForm => ({ ga: c.tracking?.ga_measurement_id ?? '', pixel: c.tracking?.meta_pixel_id ?? '' }),
    EMPTY_TRACK,
  );
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  const c = query.data;
  const bad = trackingProblems(form);
  const problem = bad.ga ?? bad.pixel;
  const base: TrackForm = { ga: c.tracking?.ga_measurement_id ?? '', pixel: c.tracking?.meta_pixel_id ?? '' };
  const dirty = form.ga.trim() !== base.ga || form.pixel.trim() !== base.pixel;

  return (
    <div>
      <Card>
        <CardHeader title="Visitor tracking" subtitle={trackingSummary(c.tracking)} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Google Analytics id" hint="From Google Analytics, Admin, Data streams. Starts with G-. Blank = off.">
            <input className="input tnum" value={form.ga} onChange={(e) => setForm({ ...form, ga: e.target.value })} placeholder="G-ABC123XYZ" autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="Meta pixel id" hint="From Meta Events Manager. Only digits. Blank = off.">
            <input className="input tnum" inputMode="numeric" value={form.pixel} onChange={(e) => setForm({ ...form, pixel: e.target.value })} placeholder="123456789012345" autoComplete="off" spellCheck={false} />
          </Field>
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          With an id set, visitors see a small bar asking to count their visits. Nothing loads until they press Accept. Names, emails, phone numbers and addresses are never sent.
        </p>
      </Card>
      <SaveBar
        dirty={dirty}
        saving={runner.busy === 'save'}
        error={runner.error}
        problem={problem}
        onSave={() =>
          void runner.run('save', () => storeApi.content.update({ tracking: trackingToSend(form) }), {
            inline: true,
            success: 'Tracking saved.',
            onSuccess: (r) => {
              qc.setQueryData(['store', 'content'], r);
              saved();
            },
          })
        }
        onDiscard={() => setForm(base)}
      />
    </div>
  );
}
