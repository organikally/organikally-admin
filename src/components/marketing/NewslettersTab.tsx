import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { listItems, storeApi } from '@/api/storeClient';
import { Button, Card, CardHeader, Field } from '@/components/ui/primitives';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { Pill } from '@/components/ui/StatusPill';
import { RecordHistory } from '@/components/audit/RecordHistory';
import { useToast } from '@/components/ui/Toast';
import { useActionRunner } from '@/lib/useActionRunner';
import { errorMessage } from '@/lib/errors';
import { dateTime, num } from '@/lib/format';
import {
  EMPTY_NEWSLETTER,
  NEWSLETTER_LIMITS,
  NEWSLETTER_STATUS_LABEL,
  newsletterProblems,
  newsletterToForm,
  newsletterToInput,
  progressText,
  sendPlanText,
} from '@/lib/marketing';
import type { NewsletterForm } from '@/lib/marketing';
import type { Newsletter, NewsletterAudience, NewsletterStatus } from '@/api/marketingTypes';

const TONE: Record<NewsletterStatus, 'neutral' | 'info' | 'success' | 'danger'> = {
  draft: 'neutral',
  sending: 'info',
  sent: 'success',
  cancelled: 'danger',
};

export function NewslettersTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const runner = useActionRunner();
  const [editing, setEditing] = useState<Newsletter | null>(null);
  const [form, setForm] = useState<NewsletterForm>(EMPTY_NEWSLETTER);
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [sendTarget, setSendTarget] = useState<Newsletter | null>(null);
  const [audience, setAudience] = useState<NewsletterAudience | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Newsletter | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Newsletter | null>(null);

  const list = useQuery({
    queryKey: ['store', 'newsletters'],
    queryFn: () => storeApi.newsletters.list({ page_size: 50 }),
    // A send in progress moves on its own: keep the counts fresh.
    refetchInterval: (q) => (listItems(q.state.data).some((n) => n.status === 'sending') ? 15_000 : false),
  });
  const aud = useQuery({ queryKey: ['store', 'newsletters', 'audience'], queryFn: storeApi.newsletters.audience });
  const items = listItems(list.data);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['store', 'newsletters'] });
  };

  const problems = newsletterProblems(form);

  const save = useMutation({
    mutationFn: () => {
      const body = newsletterToInput(form);
      return editing ? storeApi.newsletters.update(editing.id, body) : storeApi.newsletters.create(body);
    },
    onSuccess: () => {
      toast.success(editing ? 'Draft saved' : 'Draft created');
      setOpen(false);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_NEWSLETTER);
    setTouched(false);
    setOpen(true);
  }
  function openEdit(n: Newsletter) {
    setEditing(n);
    setForm(newsletterToForm(n));
    setTouched(false);
    setOpen(true);
  }
  function patch<K extends keyof NewsletterForm>(k: K, v: NewsletterForm[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  /** Reads the audience again at the moment of asking, so the confirm shows today's number. */
  async function askToSend(n: Newsletter) {
    runner.clearError();
    const fresh = await runner.run('audience', () => storeApi.newsletters.audience());
    if (!fresh) return;
    setAudience(fresh);
    setSendTarget(n);
  }

  function send() {
    const n = sendTarget;
    if (!n || !audience) return;
    void runner.run('send', () => storeApi.newsletters.send(n.id, audience.count), {
      inline: true,
      checkFirst: true,
      success: `Sending started to ${audience.count} ${audience.count === 1 ? 'customer' : 'customers'}.`,
      onSuccess: () => {
        setSendTarget(null);
        refresh();
      },
      // The number moved since it was read: show the new one in the dialog.
      onError: () => void storeApi.newsletters.audience().then(setAudience).catch(() => undefined),
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Who can get a newsletter"
          subtitle="Only customers who ticked Email me offers and news. Blocked and erased customers are never included."
          action={<Button onClick={openCreate}><Plus className="h-4 w-4" strokeWidth={1.5} />New newsletter</Button>}
        />
        {aud.isError ? (
          <p className="text-sm text-danger">{errorMessage(aud.error)}</p>
        ) : (
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-xs text-ink-faint">Agreed to emails</dt>
              <dd className="tnum font-display text-xl">{aud.data ? num(aud.data.count) : '…'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-faint">Daily limit</dt>
              <dd className="tnum font-display text-xl">{aud.data ? num(aud.data.daily_limit) : '…'}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-faint">Sent today</dt>
              <dd className="tnum font-display text-xl">{aud.data ? num(aud.data.sent_today) : '…'}</dd>
            </div>
          </dl>
        )}
      </Card>

      <Card pad={false}>
        {list.isLoading ? (
          <p className="p-4 text-sm text-ink-faint">Loading…</p>
        ) : list.isError ? (
          <p className="p-4 text-sm text-danger">{errorMessage(list.error)}</p>
        ) : items.length === 0 ? (
          <p className="p-4 text-sm text-ink-faint">No newsletters yet. Write one, send yourself a test, then send it.</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <button className="min-w-0 flex-1 text-left" onClick={() => openEdit(n)}>
                  <div className="truncate font-medium text-ink">{n.subject}</div>
                  <div className="text-xs text-ink-faint">
                    {progressText(n)}
                    {n.created_at ? ` · ${dateTime(n.created_at)}` : ''}
                  </div>
                </button>
                <Pill tone={TONE[n.status]}>{NEWSLETTER_STATUS_LABEL[n.status]}</Pill>
                <div className="flex flex-wrap gap-1">
                  {n.status === 'draft' && (
                    <>
                      <Button variant="ghost" className="h-9 px-2.5" onClick={() => openEdit(n)}>Edit</Button>
                      <Button
                        variant="ghost"
                        className="h-9 px-2.5"
                        disabled={runner.isBusy}
                        onClick={() => void runner.run('test', () => storeApi.newsletters.test(n.id), { success: (r) => `Test email sent to ${(r as { to?: string }).to ?? 'your own address'}.` })}
                      >
                        Send me a test
                      </Button>
                      <Button className="h-9 px-3" disabled={runner.isBusy} onClick={() => void askToSend(n)}>Send</Button>
                      <Button variant="ghost" className="h-9 px-2.5 text-danger" onClick={() => { runner.clearError(); setDeleteTarget(n); }}>Delete</Button>
                    </>
                  )}
                  {n.status === 'sending' && (
                    <Button variant="ghost" className="h-9 px-2.5 text-danger" onClick={() => { runner.clearError(); setCancelTarget(n); }}>Stop sending</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeOnBackdrop={false}
        title={editing ? 'Edit draft' : 'New newsletter'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>{editing && editing.status !== 'draft' ? 'Close' : 'Cancel'}</Button>
            {(!editing || editing.status === 'draft') && (
              <Button
                disabled={save.isPending}
                onClick={() => {
                  setTouched(true);
                  if (problems.length === 0) save.mutate();
                }}
              >
                Save draft
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          {editing && editing.status !== 'draft' && <Notice tone="info">This newsletter has been {editing.status === 'sent' ? 'sent' : editing.status}. It can no longer be changed.</Notice>}
          <fieldset disabled={!!editing && editing.status !== 'draft'} className="space-y-3">
            <Field label="Subject" required hint={`${form.subject.length}/${NEWSLETTER_LIMITS.subject}`}>
              <input className="input" value={form.subject} maxLength={NEWSLETTER_LIMITS.subject} onChange={(e) => patch('subject', e.target.value)} />
            </Field>
            <Field label="Message" required hint={`A blank line starts a new paragraph. ${form.body.length}/${NEWSLETTER_LIMITS.body}`}>
              <textarea className="input h-48 py-2" value={form.body} maxLength={NEWSLETTER_LIMITS.body} onChange={(e) => patch('body', e.target.value)} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Button label" hint="Optional, for example Shop now">
                <input className="input" value={form.button_label} maxLength={NEWSLETTER_LIMITS.button_label} onChange={(e) => patch('button_label', e.target.value)} />
              </Field>
              <Field label="Button link" hint="A page like /store/ or a full https:// address">
                <input className="input" value={form.button_href} onChange={(e) => patch('button_href', e.target.value)} placeholder="/store/" />
              </Field>
            </div>
          </fieldset>
          <p className="text-xs text-ink-faint">Every newsletter ends with an unsubscribe link. It is added for you.</p>
          {touched && problems.length > 0 && (
            <Notice tone="danger">
              <ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </Notice>
          )}
          {editing && <RecordHistory id={editing.id} version={editing.updated_at} />}
        </div>
      </Modal>

      <ConfirmDialog
        open={sendTarget !== null}
        title="Send this newsletter"
        confirmLabel={audience ? `Send to ${audience.count} ${audience.count === 1 ? 'customer' : 'customers'}` : 'Send'}
        danger
        busy={runner.busy === 'send'}
        error={runner.error}
        disabled={!audience || audience.count === 0}
        onClose={() => setSendTarget(null)}
        onConfirm={send}
        facts={
          sendTarget && audience
            ? [
                { label: 'Subject', value: sendTarget.subject },
                { label: 'Customers who will get it', value: audience.count },
                { label: 'Daily limit', value: audience.daily_limit },
              ]
            : []
        }
        acknowledge="I have sent myself a test and I am happy with it. Emails cannot be taken back."
      >
        {audience && <p>{sendPlanText(audience)}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Stop sending"
        confirmLabel="Stop sending"
        danger
        busy={runner.busy === 'cancel'}
        error={runner.error}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          const n = cancelTarget;
          if (!n) return;
          void runner.run('cancel', () => storeApi.newsletters.cancel(n.id), {
            inline: true,
            success: 'Sending stopped.',
            onSuccess: () => { setCancelTarget(null); refresh(); },
          });
        }}
        facts={cancelTarget ? [{ label: 'Subject', value: cancelTarget.subject }, { label: 'Already sent', value: progressText(cancelTarget) }] : []}
      >
        <p>Emails already sent cannot be taken back. The rest will not be sent.</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this draft"
        confirmLabel="Delete draft"
        danger
        busy={runner.busy === 'delete'}
        error={runner.error}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          const n = deleteTarget;
          if (!n) return;
          void runner.run('delete', () => storeApi.newsletters.remove(n.id), {
            inline: true,
            success: 'Draft deleted.',
            onSuccess: () => { setDeleteTarget(null); refresh(); },
          });
        }}
        facts={deleteTarget ? [{ label: 'Subject', value: deleteTarget.subject }] : []}
      />
    </div>
  );
}
