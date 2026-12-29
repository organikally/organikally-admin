// Marketing screens: newsletter checks, the send confirmation, email wording and tracking ids.
import type { Newsletter, NewsletterAudience, NewsletterInput, NewsletterStatus, TrackingIds } from '@/api/marketingTypes';

export const NEWSLETTER_LIMITS = { subject: 150, body: 5000, button_label: 30 } as const;
export const EMAIL_LIMITS = { subject: 150, note: 500 } as const;

export interface NewsletterForm {
  subject: string;
  body: string;
  button_label: string;
  button_href: string;
}

export const EMPTY_NEWSLETTER: NewsletterForm = { subject: '', body: '', button_label: '', button_href: '' };

export function newsletterToForm(n: Newsletter): NewsletterForm {
  return {
    subject: n.subject,
    body: n.body,
    button_label: n.button_label ?? '',
    button_href: n.button_href ?? '',
  };
}

export function newsletterToInput(f: NewsletterForm): NewsletterInput {
  const label = f.button_label.trim();
  const href = f.button_href.trim();
  const hasButton = label !== '' && href !== '';
  return {
    subject: f.subject.trim(),
    body: f.body.trim(),
    button_label: hasButton ? label : null,
    button_href: hasButton ? href : null,
  };
}

/** A button link is a path on the site or a full https address. */
export function validButtonLink(href: string): boolean {
  const h = href.trim();
  return /^\/(?!\/)\S*$/.test(h) || /^https:\/\/\S+$/.test(h);
}

export function newsletterProblems(f: NewsletterForm): string[] {
  const out: string[] = [];
  const subject = f.subject.trim();
  if (!subject) out.push('Write a subject.');
  else if (subject.length > NEWSLETTER_LIMITS.subject) out.push(`The subject can be at most ${NEWSLETTER_LIMITS.subject} characters.`);
  const body = f.body.trim();
  if (!body) out.push('Write the message.');
  else if (body.length > NEWSLETTER_LIMITS.body) out.push(`The message can be at most ${NEWSLETTER_LIMITS.body} characters.`);
  const label = f.button_label.trim();
  const href = f.button_href.trim();
  if ((label && !href) || (!label && href)) out.push('A button needs both a label and a link, or neither.');
  if (label.length > NEWSLETTER_LIMITS.button_label) out.push(`The button label can be at most ${NEWSLETTER_LIMITS.button_label} characters.`);
  if (href && !validButtonLink(href)) out.push('The button link must start with / (a page on the site) or https://.');
  return out;
}

export const NEWSLETTER_STATUS_LABEL: Record<NewsletterStatus, string> = {
  draft: 'Draft',
  sending: 'Sending',
  sent: 'Sent',
  cancelled: 'Cancelled',
};

/** How many days sending takes at the daily limit. */
export function sendingDays(recipients: number, dailyLimit: number): number {
  if (recipients <= 0 || dailyLimit <= 0) return 0;
  return Math.ceil(recipients / dailyLimit);
}

/** The sentence under the Send button: who gets it and how long it takes. */
export function sendPlanText(a: NewsletterAudience): string {
  if (a.count === 0) return 'No customer has agreed to marketing emails yet, so nobody would get this.';
  const days = sendingDays(a.count, a.daily_limit);
  const who = `${a.count} ${a.count === 1 ? 'customer has' : 'customers have'} agreed to marketing emails.`;
  const pace =
    days <= 1
      ? `It goes out today (limit ${a.daily_limit} a day, ${a.sent_today} already sent today).`
      : `At ${a.daily_limit} emails a day it takes about ${days} days. Order emails are never held back.`;
  return `${who} ${pace}`;
}

export function progressText(n: Pick<Newsletter, 'recipients' | 'sent' | 'failed' | 'status'>): string {
  if (n.status === 'draft') return 'Not sent';
  const failed = n.failed > 0 ? `, ${n.failed} failed` : '';
  return `${n.sent} of ${n.recipients} sent${failed}`;
}

// ---------- visitor tracking ----------
export const GA_PATTERN = /^G-[A-Z0-9]{4,14}$/;
export const PIXEL_PATTERN = /^\d{5,20}$/;

export function trackingProblems(ids: { ga: string; pixel: string }): { ga?: string; pixel?: string } {
  const out: { ga?: string; pixel?: string } = {};
  const ga = ids.ga.trim();
  const px = ids.pixel.trim();
  if (ga && !GA_PATTERN.test(ga)) out.ga = 'A Google Analytics id looks like G-ABC123XYZ. Capital letters and numbers.';
  if (px && !PIXEL_PATTERN.test(px)) out.pixel = 'A Meta pixel id is only digits, for example 123456789012345.';
  return out;
}

export function trackingToSend(ids: { ga: string; pixel: string }): TrackingIds {
  return {
    ga_measurement_id: ids.ga.trim().toUpperCase() || null,
    meta_pixel_id: ids.pixel.trim() || null,
  };
}

export function trackingSummary(t: Partial<TrackingIds> | undefined): string {
  const on = [t?.ga_measurement_id ? 'Google Analytics' : '', t?.meta_pixel_id ? 'Meta pixel' : ''].filter(Boolean);
  return on.length ? `On: ${on.join(' and ')}. Visitors are asked first.` : 'Off. Nothing loads and no cookie bar shows.';
}

// ---------- email wording ----------
export function emailWordingProblems(subject: string, note: string): string[] {
  const out: string[] = [];
  if (subject.trim().length > EMAIL_LIMITS.subject) out.push(`The subject can be at most ${EMAIL_LIMITS.subject} characters.`);
  if (note.trim().length > EMAIL_LIMITS.note) out.push(`The note can be at most ${EMAIL_LIMITS.note} characters.`);
  return out;
}

/** Placeholders the server fills in. Anything else in braces is left as typed. */
export const EMAIL_PLACEHOLDERS = ['{name}', '{order}'] as const;

/** Names in braces that are not one of the two the server fills in: shown as a gentle warning. */
export function unknownPlaceholders(text: string): string[] {
  const found = text.match(/\{[^{}\s]*\}/g) ?? [];
  return [...new Set(found.filter((f) => !(EMAIL_PLACEHOLDERS as readonly string[]).includes(f)))];
}

export function cartReminderProblem(hours: string): string | null {
  const n = Number(hours);
  if (!/^\d+$/.test(hours.trim()) || n < 1 || n > 72) return 'Wait time must be a whole number of hours from 1 to 72.';
  return null;
}

export function dailyLimitProblem(raw: string): string | null {
  const n = Number(raw);
  if (!/^\d+$/.test(raw.trim()) || n > 2000) return 'The daily limit must be a whole number from 0 to 2000. 0 pauses all marketing email.';
  return null;
}
