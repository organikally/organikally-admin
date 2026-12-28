import { useCallback, useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { notifications } from '@/api/client';
import { Button } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/errors';
import { alertState, refreshAlerts, turnOffAlerts, turnOnAlerts } from '@/lib/webpush';
import type { AlertState } from '@/lib/webpush';

const DISMISSED = 'organikaly.admin.alerts-dismissed';

const HELP: Record<AlertState, string> = {
  on: 'New orders and other alerts reach this device, even with the portal closed.',
  off: 'Get a notification here when an order comes in, even with the portal closed.',
  blocked: 'Notifications are blocked for this site. Allow them in your browser or phone settings, then reload.',
  'needs-install': 'On an iPhone: tap Share, then "Add to Home Screen". Open Organikally from that icon and turn alerts on.',
  unsupported: 'This browser cannot show notifications. Use Chrome on Android, or add the portal to your iPhone Home Screen.',
};

function useAlerts() {
  const toast = useToast();
  const [state, setState] = useState<AlertState | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useCallback(() => void alertState().then(setState), []);
  useEffect(() => {
    void refreshAlerts().catch(() => undefined);
    read();
  }, [read]);

  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      read();
    }
  };
  return {
    state,
    busy,
    turnOn: () => run(turnOnAlerts),
    turnOff: () => run(turnOffAlerts),
    test: () =>
      run(async () => {
        const { sent } = await notifications.pushTest();
        if (sent) toast.success('Test alert sent');
        else toast.error('The test alert could not be sent. Turn alerts off and on again.');
      }),
  };
}

/** The full control, at the top of the Notifications page. */
export function DeviceAlertsCard() {
  const { state, busy, turnOn, turnOff, test } = useAlerts();
  if (!state) return null;
  return (
    <div className="card mb-3 flex flex-wrap items-center gap-3 p-3.5">
      <BellRing className="h-5 w-5 shrink-0 text-gold-ink" strokeWidth={1.5} />
      <div className="min-w-0 flex-1 basis-56">
        <div className="text-sm font-semibold text-ink">
          Alerts on this device: {state === 'on' ? 'on' : 'off'}
        </div>
        <p className="text-xs text-ink-faint">{HELP[state]}</p>
      </div>
      {state === 'off' && (
        <Button onClick={turnOn} disabled={busy}>
          Turn on alerts
        </Button>
      )}
      {state === 'on' && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={test} disabled={busy}>
            Send a test
          </Button>
          <Button variant="ghost" onClick={turnOff} disabled={busy}>
            Turn off
          </Button>
        </div>
      )}
    </div>
  );
}

/** A one-line nudge under the top bar until alerts are on or the person says no. */
export function DeviceAlertsBanner() {
  const { state, busy, turnOn } = useAlerts();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED) === '1');
  if (dismissed || (state !== 'off' && state !== 'needs-install')) return null;
  return (
    <div className="flex items-center gap-2 border-b border-line bg-yellow/12 px-3 py-2 text-xs text-ink">
      <BellRing className="h-4 w-4 shrink-0 text-gold-ink" strokeWidth={1.5} />
      <span className="min-w-0 flex-1">
        {state === 'off' ? 'Hear about new orders on this device.' : HELP['needs-install']}
      </span>
      {state === 'off' && (
        <button className="shrink-0 cursor-pointer rounded-pill bg-yellow px-3 py-1.5 font-semibold" onClick={turnOn} disabled={busy}>
          Turn on
        </button>
      )}
      <button
        aria-label="Not now"
        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center text-ink-faint"
        onClick={() => {
          localStorage.setItem(DISMISSED, '1');
          setDismissed(true);
        }}
      >
        <X className="h-4 w-4" strokeWidth={1.5} />
      </button>
    </div>
  );
}
