// Support ticket labels and rules (COMMERCE_API 1.6, 2.3, 4.4).
import type { TicketCategory, TicketStatus } from '@/api/types';

export const TICKET_STATUSES: TicketStatus[] = ['open', 'awaiting_customer', 'resolved', 'closed'];

export const CATEGORY_LABEL: Record<TicketCategory, string> = {
  order: 'Order',
  payment: 'Payment',
  delivery: 'Delivery',
  product: 'Product',
  return_refund: 'Return or refund',
  account: 'Account',
  grievance: 'Complaint',
  other: 'Other',
};

export function categoryLabel(c: string): string {
  return CATEGORY_LABEL[c as TicketCategory] ?? c.replace(/_/g, ' ');
}

export const STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Open',
  awaiting_customer: 'Waiting for customer',
  resolved: 'Resolved',
  closed: 'Closed',
};

/** The server refuses a reply once a thread holds this many messages. */
export const MAX_THREAD_MESSAGES = 200;
export const MAX_REPLY_CHARS = 4000;

export interface ReplyCheck {
  ok: boolean;
  error?: string;
}

/** Can this text be sent as a reply? (1 to 4000 characters, not only spaces.) */
export function checkReply(body: string): ReplyCheck {
  const t = body.trim();
  if (!t) return { ok: false, error: 'Write a message first.' };
  if (t.length > MAX_REPLY_CHARS) {
    return { ok: false, error: `That is ${t.length - MAX_REPLY_CHARS} characters over the ${MAX_REPLY_CHARS} limit.` };
  }
  return { ok: true };
}

/** A reply that was sent and whose answer never came back: it may be in the thread already. */
export interface UnsureReply {
  body: string;
  internal: boolean;
  /** Ids of the messages the thread held when it was sent. */
  idsBefore: string[];
}

/**
 * Did an earlier, unanswered attempt actually land? True when the thread now holds a NEW staff
 * message with the same text and the same kind (reply or internal note). A reply cannot be taken back
 * and goes to the customer by email, so a second send of the same words must not go out on a guess.
 */
export function replyAlreadyLanded(
  thread: { id: string; author: string; body: string; internal?: boolean }[],
  attempt: UnsureReply,
): boolean {
  const before = new Set(attempt.idsBefore);
  return thread.some(
    (m) =>
      !before.has(m.id) &&
      m.author === 'staff' &&
      !!m.internal === attempt.internal &&
      m.body.trim() === attempt.body.trim(),
  );
}
