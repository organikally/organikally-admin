import { PageHeader } from '@/components/layout/PageHeader';
import { SetupChecklist } from '@/components/store/SetupChecklist';
import { Notice } from '@/components/store/ConfirmDialog';

export function StoreSetupPage() {
  return (
    <div>
      <PageHeader
        title="Setup checklist"
        description="Whether this server is ready to take real orders. It shows yes or no for each item and never shows a key or a secret."
      />
      <SetupChecklist />
      <Notice tone="info">
        Items that are server settings (email, Razorpay keys, the webhook secret, the urgent-alert address) are changed on
        the server itself, not here. After a change on the server, press the refresh button above to check again.
      </Notice>
    </div>
  );
}
