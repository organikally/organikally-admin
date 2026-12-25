// Alerts on this phone or computer (Web Push), so a new order is heard with the portal closed.

import { notifications } from '@/api/client';

export type AlertState =
  | 'on'
  | 'off'
  | 'blocked'
  | 'needs-install' // iPhone: only the app added to the Home Screen may show alerts
  | 'unsupported';

const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isInstalled = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;

async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

export async function alertState(): Promise<AlertState> {
  if (!supported()) return isIos() && !isInstalled() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function send(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  await notifications.pushSubscribe({
    endpoint: sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
  });
}

/** Must be called from a tap: browsers only ask for permission then. */
export async function turnOnAlerts(): Promise<AlertState> {
  if (!supported()) return alertState();
  if ((await Notification.requestPermission()) !== 'granted') return alertState();
  const reg = await registration();
  const { public_key } = await notifications.pushKey();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(public_key) }));
  await send(sub);
  return 'on';
}

/** Tell the server about this browser again (after a new password, or a new sign-in). */
export async function refreshAlerts(): Promise<void> {
  if (!supported() || Notification.permission !== 'granted') return;
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription();
  if (sub) await send(sub);
}

/**
 * Stops alerts on this device. Also used on sign-out: the browser drops the subscription,
 * and the server forgets it the next time it tries.
 */
export async function turnOffAlerts(): Promise<void> {
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await notifications.pushUnsubscribe(endpoint).catch(() => undefined);
}
