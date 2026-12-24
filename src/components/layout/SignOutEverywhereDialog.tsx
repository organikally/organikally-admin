import { ConfirmDialog } from '@/components/store/ConfirmDialog';
import { useAuth } from '@/auth/AuthContext';
import { useActionRunner } from '@/lib/useActionRunner';

/**
 * Ends every login of the signed-in account: this browser, other browsers, the phone app. Used when a device is lost
 * or a password may have leaked. Nothing happens until the person confirms.
 */
export function SignOutEverywhereDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { user, signOutEverywhere } = useAuth();
  const runner = useActionRunner();
  return (
    <ConfirmDialog
      open={open}
      title="Sign out of every device"
      confirmLabel="Sign out everywhere"
      danger
      onClose={() => {
        runner.clearError();
        onClose();
      }}
      onConfirm={() =>
        void runner.run('signout', signOutEverywhere, {
          inline: true,
          checkFirst: true,
          onSuccess: onDone,
        })
      }
      busy={runner.isBusy}
      error={runner.error}
      facts={[{ label: 'Account', value: <span className="break-all">{user?.email}</span> }]}
    >
      <p>
        Every login of this account ends: this browser, any other browser and the phone app. You will be asked for your
        password again everywhere, including here.
      </p>
      <p>If this is about a lost device, change your password too: a new password also ends all logins.</p>
    </ConfirmDialog>
  );
}
