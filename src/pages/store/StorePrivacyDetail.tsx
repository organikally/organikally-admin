import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, RotateCw } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, Field, LoadingState } from '@/components/ui/primitives';
import { Pill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Facts, Notice } from '@/components/store/ConfirmDialog';
import { canEraseCustomer, privacyStatusTone } from '@/lib/commerce';
import { errorMessage } from '@/lib/errors';
import { dateTime, num } from '@/lib/format';
import { useActionRunner } from '@/lib/useActionRunner';
import { useDownload } from '@/lib/useDownload';

type Dialog = null | 'erase' | 'export' | 'complete' | 'reject';

export function StorePrivacyDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [identity, setIdentity] = useState(false);
  const [note, setNote] = useState('');

  const q = useQuery({
    queryKey: ['store', 'privacy', 'one', id],
    queryFn: () => storeApi.privacy.get(id),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const dl = useDownload();
  const runner = useActionRunner(() => void q.refetch());

  const r = q.data;
  if (q.isLoading) return <LoadingState />;
  if (q.isError && !r) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  if (!r) return <LoadingState />;

  const pending = r.status === 'pending';
  const fromForm = r.source === 'public_form' && !r.identity_verified;
  // The button is ready when erasing would be allowed once the identity box is ticked (that box is in the dialog).
  const eraseReady = canEraseCustomer(r, true);
  const p = r.erasure_preview;

  function close() {
    setDialog(null);
    setIdentity(false);
    setNote('');
    runner.clearError();
  }
  function done() {
    close();
    void qc.invalidateQueries({ queryKey: ['store', 'privacy'] });
    void q.refetch();
  }

  return (
    <div>
      <PageHeader
        eyebrow={`Received ${dateTime(r.created_at)}`}
        title={r.kind === 'delete' ? 'Account deletion request' : 'Data copy request'}
        description={r.email}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => navigate('/store/privacy-requests')}>
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              All requests
            </Button>
            <Button variant="ghost" aria-label="Reload" disabled={q.isFetching} onClick={() => q.refetch()}>
              <RotateCw className={q.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} strokeWidth={1.5} />
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title="The request" />
            <Facts
              items={[
                { label: 'Status', value: <Pill tone={privacyStatusTone(r.status)} className="normal-case">{r.status}</Pill> },
                { label: 'Asks for', value: r.kind === 'delete' ? 'Close the account and erase personal details' : 'A copy of their data' },
                { label: 'Email', value: <span className="break-all">{r.email}</span> },
                { label: 'How it arrived', value: r.source === 'account' ? 'From their signed-in account (password checked)' : 'From the public form (only an email address was typed)' },
                { label: 'Identity', value: r.identity_verified ? 'Verified by their password' : 'Not verified yet' },
                { label: 'Answer due', value: pending ? <span className={r.overdue ? 'font-semibold text-danger' : ''}>{dateTime(r.due_at)}{r.overdue ? ' (overdue)' : ''}</span> : '—' },
                { label: 'Account', value: r.customer_id ? <Link className="text-gold-ink hover:underline" to={`/store/customers/${r.customer_id}`}>Open customer{r.customer_status ? ` (${r.customer_status.replace(/_/g, ' ')})` : ''}</Link> : 'No account matches this email' },
                ...(r.handled_at ? [{ label: 'Handled', value: dateTime(r.handled_at) }] : []),
                ...(r.note ? [{ label: 'Note', value: r.note }] : []),
              ]}
            />
            {fromForm && pending && (
              <Notice tone="warning" className="mt-3">
                This came from the public form, so nobody has proved who is asking. Check it is really the account owner (for
                example by replying to their email address) before you send a copy or erase anything.
              </Notice>
            )}
            {r.result && (
              <div className="mt-3 text-sm">
                <div className="mb-1 font-semibold text-ink">What erasing did (counts only)</div>
                <ul className="list-disc space-y-0.5 pl-5 text-ink-muted">
                  {Object.entries(r.result).map(([k, v]) => (
                    <li key={k}>
                      {k.replace(/_/g, ' ')}: {String(v)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          {r.kind === 'delete' && p && (
            <Card>
              <CardHeader title="What erasing would do" subtitle="Orders and GST invoices are always kept." />
              {p.already_erased ? (
                <p className="text-sm text-ink-muted">This account has already been erased.</p>
              ) : (
                <div className="space-y-3 text-sm">
                  {p.blockers.length > 0 && (
                    <Notice tone="danger">
                      <div className="font-semibold">Cannot be erased yet</div>
                      <ul className="mt-1 list-disc pl-4">
                        {p.blockers.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </Notice>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-card border border-line bg-surface/60 p-3">
                      <div className="mb-1 font-semibold text-ink">Kept, for tax</div>
                      <p>
                        {num(p.kept_for_tax.orders)} order{p.kept_for_tax.orders === 1 ? '' : 's'} and {num(p.kept_for_tax.invoices_and_credit_notes)} GST invoice
                        {p.kept_for_tax.invoices_and_credit_notes === 1 ? '' : 's'} or credit note{p.kept_for_tax.invoices_and_credit_notes === 1 ? '' : 's'}, unchanged,
                        with the name and address as printed on them.
                      </p>
                      <p className="mt-1 text-xs text-ink-faint">{p.kept_for_tax.note}</p>
                    </div>
                    <div className="rounded-card border border-line bg-surface/60 p-3">
                      <div className="mb-1 font-semibold text-ink">Removed</div>
                      <ul className="list-disc space-y-0.5 pl-4">
                        <li>Name, email and phone</li>
                        <li>{num(p.will_be_removed.saved_addresses)} saved address{p.will_be_removed.saved_addresses === 1 ? '' : 'es'}</li>
                        <li>{num(p.will_be_removed.phone_app_devices)} phone app device{p.will_be_removed.phone_app_devices === 1 ? '' : 's'}</li>
                        <li>{num(p.will_be_removed.reviews_made_anonymous)} review{p.will_be_removed.reviews_made_anonymous === 1 ? '' : 's'} made anonymous</li>
                        <li>{num(p.will_be_removed.support_tickets_made_anonymous)} support ticket{p.will_be_removed.support_tickets_made_anonymous === 1 ? '' : 's'} made anonymous</li>
                      </ul>
                    </div>
                  </div>
                  {p.coins_that_will_be_lost > 0 && (
                    <Notice tone="warning">{num(p.coins_that_will_be_lost)} coins in their wallet will stay unused after erasing.</Notice>
                  )}
                  {p.active_membership && (
                    <Notice tone="warning">They have an active Organikally Club membership. Check whether it needs a refund first.</Notice>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="What you can do" />
            {!pending ? (
              <p className="text-sm text-ink-muted">This request is already {r.status}. There is nothing more to do.</p>
            ) : (
              <div className="space-y-2">
                {r.customer_id && r.customer_status !== 'erased' && (
                  <Button variant="secondary" className="w-full" disabled={runner.isBusy || dl.isBusy} onClick={() => setDialog('export')}>
                    <Download className="h-4 w-4" strokeWidth={1.5} />
                    Download their data copy
                  </Button>
                )}
                {r.kind === 'delete' && (
                  <Button variant="danger" className="w-full" disabled={runner.isBusy || !eraseReady.ok} onClick={() => { runner.clearError(); setDialog('erase'); }}>
                    Erase this customer
                  </Button>
                )}
                {r.kind === 'delete' && !eraseReady.ok && eraseReady.why && <p className="text-xs text-ink-faint">{eraseReady.why}</p>}
                {r.kind === 'delete' && eraseReady.ok && fromForm && (
                  <p className="text-xs text-ink-faint">You confirm who is asking inside the erase dialog.</p>
                )}
                {(r.kind === 'export' || !r.customer_id || r.customer_status === 'erased') && (
                  <Button variant="secondary" className="w-full" disabled={runner.isBusy} onClick={() => { runner.clearError(); setDialog('complete'); }}>
                    Mark as done
                  </Button>
                )}
                <Button variant="ghost" className="w-full" disabled={runner.isBusy} onClick={() => { runner.clearError(); setDialog('reject'); }}>
                  Turn the request down
                </Button>
              </div>
            )}
          </Card>
          <Notice tone="info">The customer is owed an answer by the due date. Orders and GST invoices are kept as long as tax law requires.</Notice>
        </div>
      </div>

      {/* Erase */}
      <ConfirmDialog
        open={dialog === 'erase'}
        title="Erase this customer"
        confirmLabel="Erase personal details"
        danger
        onClose={close}
        onConfirm={() =>
          void runner.run('erase', () => storeApi.privacy.erase(id, identity || r.identity_verified), {
            inline: true,
            checkFirst: true,
            success: 'The customer was erased. Orders and invoices were kept.',
            onSuccess: done,
          })
        }
        busy={runner.busy === 'erase'}
        error={runner.error}
        disabled={!canEraseCustomer(r, identity).ok}
        acknowledge="I understand this cannot be undone. Their profile, addresses and devices will be erased."
        facts={[
          { label: 'Email', value: <span className="break-all">{r.email}</span> },
          { label: 'Orders kept', value: String(p?.kept_for_tax.orders ?? 0) },
          { label: 'Invoices and credit notes kept', value: String(p?.kept_for_tax.invoices_and_credit_notes ?? 0) },
          { label: 'Coins left unused', value: num(p?.coins_that_will_be_lost ?? 0) },
        ]}
      >
        <p>Name, email, phone, saved addresses, cart and phone devices are removed, and the sign-in can never be used again. It cannot be undone.</p>
        {fromForm && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={identity} onChange={(e) => setIdentity(e.target.checked)} />
            <span>I checked who is asking (the public form only asked for an email address).</span>
          </label>
        )}
      </ConfirmDialog>

      {/* Data copy */}
      <ConfirmDialog
        open={dialog === 'export'}
        title="Download their data copy"
        confirmLabel="Download the file"
        onClose={close}
        onConfirm={() =>
          void dl.run('export', () => storeApi.privacy.exportData(id), 'customer-data.json', 'Downloaded. The download is recorded in the audit log.').then(close)
        }
        busy={dl.isBusy}
        disabled={fromForm && !identity}
        facts={[{ label: 'Customer', value: <span className="break-all">{r.email}</span> }]}
      >
        <p>The file holds their profile, addresses, orders, returns, reviews and tickets. It has no passwords and no staff notes. The download is recorded in the audit log.</p>
        {fromForm ? (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={identity} onChange={(e) => setIdentity(e.target.checked)} />
            <span>I checked who is asking before sending this to them.</span>
          </label>
        ) : (
          <p>Send it only to the email address on the account.</p>
        )}
      </ConfirmDialog>

      {/* Done */}
      <ConfirmDialog
        open={dialog === 'complete'}
        title="Mark this request as done"
        confirmLabel="Mark as done"
        onClose={close}
        onConfirm={() =>
          void runner.run('complete', () => storeApi.privacy.complete(id, { note: note.trim() || undefined, identity_checked: fromForm ? identity : undefined }), {
            inline: true,
            success: 'Marked as done.',
            onSuccess: done,
          })
        }
        busy={runner.busy === 'complete'}
        error={runner.error}
        disabled={fromForm && !identity}
      >
        <p>Use this once you have sent the copy, or when no account matches the email address.</p>
        <Field label="Note (optional)" hint="What you did. Kept with the request.">
          <textarea className="input h-20 py-2" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {fromForm && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5" checked={identity} onChange={(e) => setIdentity(e.target.checked)} />
            <span>I checked who is asking.</span>
          </label>
        )}
      </ConfirmDialog>

      {/* Turn down */}
      <ConfirmDialog
        open={dialog === 'reject'}
        title="Turn this request down"
        confirmLabel="Turn it down"
        danger
        onClose={close}
        onConfirm={() =>
          void runner.run('reject', () => storeApi.privacy.reject(id, note.trim()), {
            inline: true,
            success: 'Request turned down.',
            onSuccess: done,
          })
        }
        busy={runner.busy === 'reject'}
        error={runner.error}
        disabled={note.trim().length === 0}
      >
        <p>
          {r.customer_status === 'deletion_requested'
            ? 'Their sign-in was switched off for this request. Turning it down switches sign-in back on.'
            : 'Nothing about their account changes.'}
        </p>
        <Field label="Why (required)" hint="Kept with the request.">
          <textarea className="input h-20 py-2" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
