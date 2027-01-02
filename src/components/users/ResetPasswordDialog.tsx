import { useState } from 'react';
import { Copy } from 'lucide-react';
import { users } from '@/api/client';
import type { User } from '@/api/types';
import { roleLabel } from '@/auth/rbac';
import { ConfirmDialog, Notice } from '@/components/store/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { passwordProblem } from '@/lib/passwordReset';
import { useActionRunner } from '@/lib/useActionRunner';

/**
 * A super admin gives one staff account a new password. The server answers with it once; it is
 * held only in this dialog and gone when it closes. Render it only while it is open.
 */
export function ResetPasswordDialog({
  user,
  isSelf,
  onClose,
  onSelfReset,
}: {
  user: User;
  /** Your own account: you type the password, and this browser is signed out afterwards. */
  isSelf: boolean;
  onClose: () => void;
  onSelfReset: () => void;
}) {
  const toast = useToast();
  const runner = useActionRunner();
  const [typing, setTyping] = useState(isSelf);
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState<string | null>(null);
  const problem = typing ? passwordProblem(typed) : null;

  function reset() {
    void runner.run('reset', () => users.resetPassword(user.id, typing ? typed : undefined), {
      inline: true,
      onSuccess: (r) => {
        if (!isSelf) return setPassword(r.password);
        toast.success('Your password was changed. Sign in with the new one.');
        onSelfReset();
      },
    });
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Password copied');
    } catch {
      toast.error('Could not copy. Select the password and copy it by hand.');
    }
  }

  if (password !== null) {
    return (
      <Modal
        open
        closeOnBackdrop={false}
        onClose={onClose}
        title={`New password for ${user.name}`}
        size="sm"
        footer={<Button onClick={onClose}>Done</Button>}
      >
        <div className="space-y-3 text-sm text-ink-muted">
          <div className="flex items-center gap-2 rounded-chip border border-line bg-surface/60 px-3 py-2.5">
            <span className="min-w-0 flex-1 select-all break-all font-mono text-base font-semibold text-ink">{password}</span>
            <Button variant="secondary" onClick={() => void copy(password)}>
              <Copy className="h-4 w-4" strokeWidth={1.5} />
              Copy
            </Button>
          </div>
          <p>
            Shown only now. Copy it and give it to them privately. They sign in with <span className="break-all">{user.email}</span>.
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <ConfirmDialog
      open
      title="Reset password"
      confirmLabel="Reset password"
      danger
      onClose={onClose}
      onConfirm={reset}
      busy={runner.isBusy}
      error={runner.error}
      disabled={problem !== null}
      facts={[
        { label: 'Account', value: `${user.name} (${user.email})` },
        { label: 'Role', value: roleLabel(user.role) },
      ]}
    >
      {isSelf ? (
        <p>This is your own account. You will be signed out here and everywhere else, then sign in with the new password.</p>
      ) : (
        <p>Their old password stops working and they are signed out on every device.</p>
      )}
      {user.status === 'disabled' && (
        <Notice>This account is disabled. They still cannot sign in until you set it to Active.</Notice>
      )}
      {!isSelf && (
        <div className="space-y-1">
          {[
            { value: false, label: 'Make a password for me' },
            { value: true, label: 'I will type one' },
          ].map((o) => (
            <label key={o.label} className="flex min-h-9 items-center gap-2 text-ink">
              <input type="radio" name="password-source" checked={typing === o.value} onChange={() => setTyping(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      )}
      {typing && (
        <div>
          <input
            className="input"
            type="text"
            aria-label="New password"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="New password, 8 characters or more"
          />
          {typed !== '' && problem && <p className="mt-1 text-xs text-danger">{problem}</p>}
        </div>
      )}
      <p>It is recorded in the audit log, without the password.</p>
    </ConfirmDialog>
  );
}
