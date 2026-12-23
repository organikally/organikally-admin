// Customer message log helpers (COMMERCE_API 2.7, section 5).
import type { MessageStats } from '@/api/types';

export const CHANNEL_LABEL: Record<string, string> = {
  email: 'Email',
  push: 'Push',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
};

export function channelLabel(channel: string): string {
  return CHANNEL_LABEL[channel] ?? channel;
}

/** Providers that only write to the log: nobody receives the message. */
export function onlyLogged(provider: string | null | undefined): boolean {
  return provider === 'console' || provider === 'expo-dev';
}

export interface DeliveryWarning {
  channel: 'email' | 'push' | 'server';
  text: string;
}

/**
 * Warnings for the top of the message log. A development provider looks like it
 * works (messages show as sent) but reaches nobody.
 */
export function deliveryWarnings(
  stats: (Pick<MessageStats, 'providers'> & { warnings?: string[] }) | undefined,
): DeliveryWarning[] {
  if (!stats) return [];
  // The server's own list of problems to fix is the word of record. Only an older server sends none, and
  // then the provider names are read here instead.
  const fromServer = (stats.warnings ?? []).filter((w) => typeof w === 'string' && w.trim());
  const out: DeliveryWarning[] = fromServer.map((text) => ({ channel: 'server', text }));
  if (fromServer.length === 0 && onlyLogged(stats.providers.email)) {
    out.push({
      channel: 'email',
      text: `Email is set to "${stats.providers.email}": messages are only written to the server log and no customer receives them, even when they show as sent.`,
    });
  }
  if (onlyLogged(stats.providers.push)) {
    out.push({
      channel: 'push',
      text: `Push is set to "${stats.providers.push}": notifications are only written to the server log and reach no phone.`,
    });
  }
  return out;
}

/** Sum of one status across the 7-day stats (0 when absent). */
export function statusCount(stats: Pick<MessageStats, 'by_status'> | undefined, status: string): number {
  return stats?.by_status?.[status] ?? 0;
}
