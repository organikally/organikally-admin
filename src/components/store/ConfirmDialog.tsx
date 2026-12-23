import { useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import clsx from 'clsx';
import { Modal } from '@/components/ui/Modal';
import { Button, Spinner } from '@/components/ui/primitives';

export interface Fact {
  label: string;
  value: ReactNode;
}

/** A short label/value list for a confirmation: who, how much, which order. */
export function Facts({ items }: { items: Fact[] }) {
  return (
    <dl className="space-y-1.5 rounded-chip border border-line bg-surface/60 px-3 py-2.5 text-sm">
      {items.map((f) => (
        <div key={f.label} className="flex items-start justify-between gap-4">
          <dt className="shrink-0 text-ink-faint">{f.label}</dt>
          <dd className="min-w-0 break-words text-right font-medium text-ink">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Notice({
  tone = 'warning',
  children,
  className,
}: {
  tone?: 'warning' | 'danger' | 'info';
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'flex items-start gap-2 rounded-chip border px-3 py-2 text-xs leading-relaxed',
        tone === 'warning' && 'border-warning/30 bg-warning/10 text-warning',
        tone === 'danger' && 'border-danger/30 bg-danger/10 text-danger',
        tone === 'info' && 'border-info/30 bg-info/10 text-info',
        className,
      )}
    >
      <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** True while the request is running: the buttons lock and the dialog cannot be dismissed. */
  busy?: boolean;
  /** Failure shown inside the dialog. */
  error?: string | null;
  /** The facts that make the action unambiguous (customer, amount, order). */
  facts?: Fact[];
  /** Explanation of what happens and whether it can be undone. */
  children?: ReactNode;
  /** A box the person must tick before the confirm button works. */
  acknowledge?: string;
  /** Disable confirm for another reason (a form field is invalid). */
  disabled?: boolean;
}

/**
 * The confirmation every money-moving or irreversible action goes through. It
 * states the facts, locks while the request runs, and starts unticked every time.
 */
export function ConfirmDialog(props: Props) {
  if (!props.open) return null;
  return <ConfirmInner {...props} />;
}

function ConfirmInner({
  title,
  onClose,
  onConfirm,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger,
  busy,
  error,
  facts,
  children,
  acknowledge,
  disabled,
}: Props) {
  const [acked, setAcked] = useState(false);
  const canConfirm = !busy && !disabled && (!acknowledge || acked);
  return (
    <Modal
      open
      // A decision dialog is not dismissed by a stray click beside it.
      closeOnBackdrop={false}
      onClose={busy ? () => undefined : onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={!canConfirm}
            onClick={onConfirm}
          >
            {busy && <Spinner className="text-current" />}
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {facts && facts.length > 0 && <Facts items={facts} />}
        {children && <div className="space-y-2 text-sm text-ink-muted">{children}</div>}
        {acknowledge && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={acked}
              onChange={(e) => setAcked(e.target.checked)}
            />
            <span>{acknowledge}</span>
          </label>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}
