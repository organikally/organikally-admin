import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Modal } from '@/components/ui/Modal';
import { Button, ErrorState, LoadingState } from '@/components/ui/primitives';
import { MessageStatusPill } from '@/components/ui/StatusPill';
import { ConfirmDialog, Facts, Notice } from '@/components/store/ConfirmDialog';
import { dateTime } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useActionRunner } from '@/lib/useActionRunner';
import { channelLabel, onlyLogged } from '@/lib/messages';

/**
 * One customer message: what it said, whether it arrived, and (for a failed one)
 * a resend. The email body is shown in a sandboxed frame: scripts and forms in it
 * cannot run.
 */
export function MessageDetailModal({
  messageId,
  canResend,
  onClose,
}: {
  messageId: string | null;
  canResend: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);

  const q = useQuery({
    queryKey: ['store', 'message', messageId],
    queryFn: () => storeApi.messages.get(messageId as string),
    enabled: !!messageId,
    staleTime: 0,
  });
  const runner = useActionRunner(() => void q.refetch());

  // The confirmation belongs to the message it was opened for. Closing the message (or opening another)
  // must not leave a "Resend now" waiting on the next one.
  useEffect(() => {
    setConfirm(false);
    runner.clearError();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messageId]);

  function resend() {
    if (!messageId) return;
    void runner.run('resend', () => storeApi.messages.resend(messageId), {
      inline: true,
      onSuccess: (m) => {
        qc.setQueryData(['store', 'message', messageId], m);
        void qc.invalidateQueries({ queryKey: ['store', 'messages'] });
        void qc.invalidateQueries({ queryKey: ['store', 'order'] });
        setConfirm(false);
      },
    });
  }

  const m = q.data;
  const canResendNow = !!m?.can_resend;
  useEffect(() => {
    // The message is no longer failed (a resend landed, or it moved on): drop the question.
    if (!canResendNow) setConfirm(false);
  }, [canResendNow]);
  return (
    <>
      <Modal open={!!messageId} onClose={onClose} title="Customer message" size="lg">
        {q.isLoading ? (
          <LoadingState />
        ) : q.isError || !m ? (
          <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <MessageStatusPill status={m.status} />
              <span className="text-sm font-medium">{channelLabel(m.channel)}</span>
              <span className="text-xs text-ink-faint">{m.event}</span>
              {m.can_resend && canResend && (
                <Button className="ml-auto" onClick={() => setConfirm(true)} disabled={runner.isBusy}>
                  <Send className="h-4 w-4" strokeWidth={1.5} />
                  Resend
                </Button>
              )}
            </div>

            {m.status === 'failed' && m.last_error && (
              <Notice tone="danger">
                <span className="font-semibold">Why it failed:</span> {m.last_error}
              </Notice>
            )}
            {m.status === 'skipped' && (
              <Notice tone="info">
                Not sent on purpose{m.skip_reason ? `: ${m.skip_reason}` : ' (nothing to do for this customer).'}
              </Notice>
            )}
            {onlyLogged(m.provider) && (
              <Notice>
                This message went through a development provider ({m.provider}). It was only written to the
                log: nobody received it.
              </Notice>
            )}

            <Facts
              items={[
                { label: 'To', value: m.recipient || '—' },
                { label: 'Order', value: m.order_code || '—' },
                { label: 'Subject', value: m.subject || '—' },
                { label: 'Attempts', value: String(m.attempts) },
                { label: 'Created', value: dateTime(m.created_at) },
                { label: 'Sent', value: m.sent_at ? dateTime(m.sent_at) : '—' },
                ...(m.next_attempt_at ? [{ label: 'Next try', value: dateTime(m.next_attempt_at) }] : []),
                { label: 'Provider', value: m.provider || '—' },
                ...(m.resend_count > 0 ? [{ label: 'Resent', value: `${m.resend_count} time(s)` }] : []),
              ]}
            />

            {m.channel === 'email' ? (
              m.html ? (
                <iframe
                  title="Email as the customer saw it"
                  sandbox=""
                  srcDoc={m.html}
                  className="h-96 w-full rounded-chip border border-line bg-white"
                />
              ) : (
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-chip border border-line bg-surface/60 p-3 text-xs">
                  {m.text || 'No content was stored.'}
                </pre>
              )
            ) : (
              <div className="space-y-1 rounded-chip border border-line bg-surface/60 p-3 text-sm">
                {m.title && <div className="font-semibold">{m.title}</div>}
                <div className="whitespace-pre-wrap break-words">{m.body || m.text || 'No content was stored.'}</div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirm && !!m && m.can_resend}
        title="Resend this message"
        confirmLabel="Resend now"
        onClose={() => {
          setConfirm(false);
          runner.clearError();
        }}
        onConfirm={resend}
        busy={runner.isBusy}
        error={runner.error}
        facts={
          m
            ? [
                { label: 'Channel', value: channelLabel(m.channel) },
                { label: 'To', value: m.recipient || '—' },
                { label: 'Event', value: m.event },
                { label: 'Order', value: m.order_code || '—' },
              ]
            : []
        }
      >
        <p>
          It is sent again straight away, and the customer receives it. If the first attempt did reach them
          after all, they will get it twice.
        </p>
        {m && onlyLogged(m.provider) && (
          <p className="text-warning">
            The provider for this channel is a development one: resending only writes to the log.
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
