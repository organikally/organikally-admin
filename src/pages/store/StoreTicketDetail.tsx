import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, Lock, Send, UserCheck } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, CardHeader, ErrorState, Field, LoadingState, Spinner } from '@/components/ui/primitives';
import { TicketStatusPill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { dateTime, fromNow } from '@/lib/format';
import { RecordHistory } from '@/components/audit/RecordHistory';
import { errorMessage } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import { HttpError } from '@/api/httpError';
import { EVERY } from '@/lib/live';
import { useDraft } from '@/lib/useDraft';
import {
  MAX_REPLY_CHARS,
  MAX_THREAD_MESSAGES,
  STATUS_LABEL,
  TICKET_STATUSES,
  categoryLabel,
  checkReply,
  replyAlreadyLanded,
} from '@/lib/tickets';
import type { UnsureReply } from '@/lib/tickets';
import { useAuth } from '@/auth/AuthContext';
import type { TicketAdmin, TicketStatus } from '@/api/types';

export function StoreTicketDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, can } = useAuth();
  const canAct = can('store_orders_manage');

  const ticket = useQuery({
    queryKey: ['store', 'ticket', id],
    queryFn: () => storeApi.tickets.get(id),
    refetchOnWindowFocus: true,
    // A customer may reply while this is open.
    refetchInterval: (q) => (q.state.data?.status === 'closed' ? EVERY.finished : EVERY.orders),
    staleTime: 0,
  });
  const runner = useActionRunner(() => void ticket.refetch());
  // Colleagues a ticket can be handed to. A store-only role cannot read the full user list; this lookup is theirs.
  const staff = useQuery({
    queryKey: ['store', 'staff'],
    queryFn: () => storeApi.staff(),
    enabled: canAct,
    staleTime: 5 * 60_000,
  });

  const [body, setBody, clearBody] = useDraft(`ticket.${id}`);
  const [internal, setInternal] = useState(false);
  const [replyStatus, setReplyStatus] = useState<'' | TicketStatus>('');
  const [closing, setClosing] = useState(false);
  // A reply whose answer never came back. It goes to the customer by email and cannot be taken back, so
  // the next send first looks in the thread to see whether it already landed.
  const unsure = useRef<UnsureReply | null>(null);

  function refreshed(next: TicketAdmin) {
    qc.setQueryData(['store', 'ticket', id], next);
    void qc.invalidateQueries({ queryKey: ['store', 'tickets'] });
    void qc.invalidateQueries({ queryKey: ['store', 'attention'] });
  }

  if (ticket.isLoading) return <LoadingState />;
  if (ticket.isError && !ticket.data) return <ErrorState message={errorMessage(ticket.error)} onRetry={() => ticket.refetch()} />;
  if (!ticket.data) return <LoadingState />;

  const t = ticket.data;
  const messages = t.messages ?? [];
  const check = checkReply(body);
  const full = messages.length >= MAX_THREAD_MESSAGES;
  const isClosed = t.status === 'closed';
  const mine = !!user && t.assigned_to === user.id;
  const who = t.customer_name || 'the customer';
  // The name comes with the ticket; "A colleague" only when that person has since left.
  const assigneeName = t.assigned_to_name || 'A colleague (no longer on the team)';
  const staffList = staff.data?.items ?? [];
  const assignable = t.assigned_to && !staffList.some((m) => m.id === t.assigned_to)
    ? [{ id: t.assigned_to, name: assigneeName, role: '' }, ...staffList]
    : staffList;

  function send() {
    if (!check.ok) return;
    const text = body.trim();
    const kind = internal;
    const idsBefore = (ticket.data?.messages ?? []).map((m) => m.id);
    void runner.run(
      'reply',
      async () => {
        const earlier = unsure.current;
        if (earlier && earlier.body === text && earlier.internal === kind) {
          const r = await ticket.refetch();
          if (r.isError || !r.data) {
            throw new Error('Could not check whether your earlier send went through. Nothing was sent now. Try again.');
          }
          if (replyAlreadyLanded(r.data.messages ?? [], earlier)) {
            unsure.current = null;
            return { landed: true as const, ticket: r.data };
          }
        }
        unsure.current = { body: text, internal: kind, idsBefore: earlier?.body === text && earlier.internal === kind ? earlier.idsBefore : idsBefore };
        const next = await storeApi.tickets.reply(t.id, {
          body: text,
          internal: kind,
          status: !kind && replyStatus ? replyStatus : undefined,
        });
        return { landed: false as const, ticket: next };
      },
      {
        success: (res) =>
          res.landed
            ? 'That reply had already gone through earlier. It was not sent again.'
            : kind
              ? 'Note saved. The customer cannot see it.'
              : `Reply sent to ${who}.`,
        onSuccess: (res) => {
          unsure.current = null;
          clearBody();
          setReplyStatus('');
          refreshed(res.ticket);
        },
        onError: (e) => {
          // A clear refusal sent nothing, so the next try is a fresh one. Anything else may have landed.
          if (e instanceof HttpError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) {
            unsure.current = null;
          }
        },
      },
    );
  }

  function setStatus(status: TicketStatus) {
    void runner.run('status', () => storeApi.tickets.setStatus(t.id, status), {
      inline: status === 'closed',
      success: `Marked ${STATUS_LABEL[status].toLowerCase()}.`,
      onSuccess: (next) => {
        refreshed(next);
        setClosing(false);
      },
    });
  }

  function assign(userId: string | null) {
    void runner.run('assign', () => storeApi.tickets.assign(t.id, userId), {
      success: !userId ? 'Unassigned.' : userId === user?.id ? 'Assigned to you.' : 'Assigned.',
      onSuccess: refreshed,
    });
  }

  return (
    <div>
      <PageHeader
        eyebrow={`Opened ${dateTime(t.created_at)}`}
        title={`${t.code}: ${t.subject}`}
        description={`${t.customer_name ?? 'Customer'}${t.customer_email ? ` · ${t.customer_email}` : ''}`}
        actions={
          <Button variant="ghost" onClick={() => navigate('/store/support')}>
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            All tickets
          </Button>
        }
      />

      {ticket.isError && (
        <Notice tone="danger" className="mb-3">
          The latest refresh failed. The thread may be missing newer messages.
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card pad={false}>
            <div className="border-b border-line px-4 py-3">
              <h3 className="font-display text-base leading-tight text-ink">
                Conversation <span className="text-xs font-normal text-ink-faint tnum">({messages.length})</span>
              </h3>
            </div>
            <ul className="space-y-3 p-4">
              {messages.length === 0 && <li className="text-sm text-ink-faint">No messages.</li>}
              {messages.map((m) => {
                const staff = m.author === 'staff';
                return (
                  <li key={m.id} className={clsx('flex', staff ? 'justify-end' : 'justify-start')}>
                    <div
                      className={clsx(
                        'max-w-[92%] rounded-card border px-3 py-2 sm:max-w-[80%]',
                        m.internal
                          ? 'border-warning/40 bg-warning/10'
                          : staff
                            ? 'border-gold-ink/30 bg-yellow/15'
                            : 'border-line bg-surface/60',
                      )}
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-faint">
                        <span className="font-semibold text-ink-muted">
                          {staff ? (m.author_name || 'Staff') : (t.customer_name || 'Customer')}
                        </span>
                        {m.internal && (
                          <span className="inline-flex items-center gap-1 font-semibold text-warning">
                            <Lock className="h-3 w-3" strokeWidth={2} /> Internal note: the customer never sees this
                          </span>
                        )}
                        <span className="tnum">{dateTime(m.at)}</span>
                      </div>
                      <div className="whitespace-pre-wrap break-words text-sm text-ink">{m.body}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {canAct && (
            <Card>
              <CardHeader
                title={internal ? 'Add an internal note' : `Reply to ${who}`}
                subtitle={
                  internal
                    ? 'Only staff can read this. It is never emailed.'
                    : 'Sent to the customer by email and push straight away. It cannot be taken back.'
                }
              />
              {isClosed ? (
                <Notice tone="info">
                  This ticket is closed, so the customer cannot reply and no more replies go out. You can still add
                  an internal note, or reopen it by changing its status.
                </Notice>
              ) : full ? (
                <Notice tone="danger">This thread has reached its limit of {MAX_THREAD_MESSAGES} messages. No more can be added.</Notice>
              ) : null}
              <div className="mt-3 space-y-3">
                <div className="flex gap-1 rounded-chip bg-surface p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setInternal(false)}
                    className={clsx(
                      'flex-1 cursor-pointer rounded-[0.5rem] px-2 py-1.5',
                      !internal ? 'bg-paper text-ink shadow-sm' : 'text-ink-faint',
                    )}
                  >
                    Reply to customer
                  </button>
                  <button
                    type="button"
                    onClick={() => setInternal(true)}
                    className={clsx(
                      'flex-1 cursor-pointer rounded-[0.5rem] px-2 py-1.5',
                      internal ? 'bg-paper text-ink shadow-sm' : 'text-ink-faint',
                    )}
                  >
                    Internal note
                  </button>
                </div>
                <textarea
                  className="input h-32 py-2"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={internal ? 'A note for the team…' : 'Write your reply…'}
                  aria-label={internal ? 'Internal note' : 'Reply to the customer'}
                  disabled={full || (isClosed && !internal)}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={clsx('text-xs tnum', body.trim().length > MAX_REPLY_CHARS ? 'text-danger' : 'text-ink-faint')}>
                    {body.trim().length} / {MAX_REPLY_CHARS}
                    {body && !check.ok && body.trim().length > 0 ? ` · ${check.error}` : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {!internal && (
                      <select
                        className="input w-auto"
                        value={replyStatus}
                        onChange={(e) => setReplyStatus(e.target.value as '' | TicketStatus)}
                        aria-label="Status after replying"
                      >
                        <option value="">Then: waiting for customer</option>
                        <option value="resolved">Then: resolved</option>
                        <option value="open">Then: keep open</option>
                      </select>
                    )}
                    <Button
                      disabled={!check.ok || runner.isBusy || full || (isClosed && !internal)}
                      onClick={send}
                    >
                      {runner.busy === 'reply' ? <Spinner className="text-ink" /> : <Send className="h-4 w-4" strokeWidth={1.5} />}
                      {internal ? 'Save note' : 'Send reply'}
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Ticket" action={<TicketStatusPill status={t.status} />} />
            <dl className="space-y-2 text-sm">
              <Row label="Topic" value={categoryLabel(t.category)} />
              <Row
                label="Order"
                value={
                  t.order_id && t.order_code ? (
                    <Link className="text-gold-ink tnum hover:underline" to={`/store/orders/${t.order_id}`}>
                      {t.order_code}
                    </Link>
                  ) : (
                    t.order_code ?? '—'
                  )
                }
              />
              <Row
                label="Customer"
                value={
                  t.customer_id ? (
                    <Link className="break-words text-gold-ink hover:underline" to={`/store/customers/${t.customer_id}`}>
                      {t.customer_name ?? 'Customer'}
                    </Link>
                  ) : (
                    t.customer_name ?? '—'
                  )
                }
              />
              {t.customer_phone && (
                <Row
                  label="Phone"
                  value={
                    <a className="text-gold-ink tnum hover:underline" href={`tel:${t.customer_phone.replace(/[^+\d]/g, '')}`}>
                      {t.customer_phone}
                    </a>
                  }
                />
              )}
              {!t.customer_id && <Row label="Account" value="None: sent from the complaint form. Replies go by email." />}
              <Row label="Last customer message" value={t.last_customer_message_at ? fromNow(t.last_customer_message_at) : '—'} />
              <Row label="Last staff reply" value={t.last_staff_message_at ? fromNow(t.last_staff_message_at) : '—'} />
              <Row label="Assigned" value={mine ? 'You' : t.assigned_to ? assigneeName : 'Nobody'} />
            </dl>
            {canAct && (
              <div className="mt-3 space-y-2 border-t border-line pt-3">
                <Field label="Assigned to" hint={staff.isError ? 'Could not load your colleagues. You can still assign it to yourself.' : undefined}>
                  <select
                    className="input"
                    value={t.assigned_to ?? ''}
                    disabled={runner.isBusy || staff.isLoading}
                    onChange={(e) => {
                      const next = e.target.value || null;
                      if (next !== (t.assigned_to ?? null)) assign(next);
                    }}
                  >
                    <option value="">Nobody</option>
                    {assignable.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.id === user?.id ? ' (you)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
                {!mine && (
                  <Button variant="secondary" className="w-full" disabled={runner.isBusy || !user} onClick={() => user && assign(user.id)}>
                    <UserCheck className="h-4 w-4" strokeWidth={1.5} />
                    {t.assigned_to ? 'Take over' : 'Assign to me'}
                  </Button>
                )}
                <Field label="Change status">
                  <select
                    className="input"
                    value={t.status}
                    disabled={runner.isBusy}
                    onChange={(e) => {
                      const next = e.target.value as TicketStatus;
                      if (next === t.status) return;
                      if (next === 'closed') setClosing(true);
                      else setStatus(next);
                    }}
                  >
                    {TICKET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
          </Card>

          <RecordHistory id={t.id} version={`${t.status}-${t.assigned_to ?? ''}`} />
        </div>
      </div>

      <ConfirmDialog
        open={closing}
        title="Close this ticket"
        confirmLabel="Close ticket"
        danger
        onClose={() => {
          setClosing(false);
          runner.clearError();
        }}
        onConfirm={() => setStatus('closed')}
        busy={runner.isBusy}
        error={runner.error}
        facts={[
          { label: 'Ticket', value: t.code },
          { label: 'Customer', value: t.customer_email ? `${who} (${t.customer_email})` : who },
        ]}
      >
        <p>A closed ticket takes no replies from the customer or from you. To talk again, change the status back.</p>
      </ConfirmDialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{value}</dd>
    </div>
  );
}
