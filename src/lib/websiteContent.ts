// The website screen's form logic: what each tab shows for the saved content, and exactly what it
// sends back. No React here, so it can be tested.
import { fromLocalInput, toLocalInput } from '@/lib/format';
import type {
  Announcement,
  Banner,
  Department,
  Faq,
  HomeSections,
  NutritionRow,
  SectionKey,
  WebsiteContent,
} from '@/api/websiteTypes';

export const DEFAULT_SITE_URL = 'https://organikaly.com';
export const MAX_ANNOUNCEMENTS = 5;
export const MAX_BANNERS = 8;
export const MAX_STARTERS = 8;
/** The home page shows this many of the chosen products, taking the ones in stock first. */
export const STARTERS_SHOWN = 4;
export const DEFAULT_GROUND = '#E9DCCB';

/** Plain words for each switch on the Home page tab. */
export const SECTION_INFO: { key: SectionKey; title: string; text: string }[] = [
  { key: 'departments', title: 'Shop by department', text: 'A row of picture tiles, one for each category.' },
  { key: 'starters', title: 'Start with these', text: 'The few products you pick below, shown first to new visitors.' },
  { key: 'meal_tabs', title: 'What are you cooking?', text: 'Tabs that lead visitors to products by meal.' },
  { key: 'snack_stall', title: 'Chai-time snack stall', text: 'The snacks corner of the home page.' },
  { key: 'household', title: 'How many eat at home', text: 'The bag builder that suggests a basket for the family size.' },
  { key: 'stories', title: 'Village stories', text: 'The painted stories about where the food comes from.' },
  { key: 'kitchen', title: 'Recipes and journal', text: 'Latest recipes and journal posts.' },
  { key: 'family_film', title: 'Family video', text: 'The family film on the home page.' },
  { key: 'delivery', title: 'Free delivery panel', text: 'The panel about free delivery and delivery times.' },
  { key: 'club', title: 'Club card', text: 'The Organikally Club card at the bottom of the page.' },
];

// ---------- small list helpers ----------

/** The list with the item at `index` moved one place up (-1) or down (+1). The same list when it cannot move. */
export function moveItem<T>(list: T[], index: number, step: -1 | 1): T[] {
  const to = index + step;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export function removeAt<T>(list: T[], index: number): T[] {
  return list.filter((_, i) => i !== index);
}

/** A banner id from its title that no other banner has: "diwali-sale", then "diwali-sale-2". */
export function newBannerId(title: string, taken: string[]): string {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'banner';
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const id = `${base}-${n}`;
    if (!used.has(id)) return id;
  }
}

/** A picture or film address for the preview. A path starting with "/" is a file on the website itself. */
export function assetUrl(path: string | null | undefined, siteUrl = DEFAULT_SITE_URL): string {
  const p = (path ?? '').trim();
  if (!p) return '';
  if (p.startsWith('/') && !p.startsWith('//')) return `${siteUrl.replace(/\/+$/, '')}${p}`;
  return p;
}

// ---------- banners ----------

export interface BannerDraft {
  id: string;
  title: string;
  body: string;
  cta_label: string;
  cta_href: string;
  image_url: string;
  phone_image_url: string;
  film_url: string;
  phone_film_url: string;
  alt: string;
  ground: string;
  active: boolean;
  starts_at: string; // datetime-local, this device's time
  ends_at: string;
}

export function emptyBanner(id: string): BannerDraft {
  return {
    id,
    title: '',
    body: '',
    cta_label: '',
    cta_href: '/store/',
    image_url: '',
    phone_image_url: '',
    film_url: '',
    phone_film_url: '',
    alt: '',
    ground: DEFAULT_GROUND,
    active: true,
    starts_at: '',
    ends_at: '',
  };
}

export function toBannerDrafts(banners: Banner[]): BannerDraft[] {
  return banners.map((b) => ({
    id: b.id,
    title: b.title,
    body: b.body ?? '',
    cta_label: b.cta_label ?? '',
    cta_href: b.cta_href ?? '/store/',
    image_url: b.image_url,
    phone_image_url: b.phone_image_url ?? '',
    film_url: b.film_url ?? '',
    phone_film_url: b.phone_film_url ?? '',
    alt: b.alt ?? '',
    ground: b.ground || DEFAULT_GROUND,
    active: b.active,
    starts_at: toLocalInput(b.starts_at),
    ends_at: toLocalInput(b.ends_at),
  }));
}

const orNull = (v: string) => v.trim() || null;

export function bannersToInput(drafts: BannerDraft[], saved: Banner[]): Banner[] {
  return drafts.map((d) => {
    const was = saved.find((b) => b.id === d.id);
    return {
      id: d.id,
      title: d.title.trim(),
      body: d.body.trim(),
      cta_label: d.cta_label.trim(),
      cta_href: d.cta_href.trim() || '/store/',
      image_url: d.image_url.trim(),
      phone_image_url: orNull(d.phone_image_url),
      film_url: orNull(d.film_url),
      phone_film_url: orNull(d.phone_film_url),
      alt: d.alt.trim(),
      ground: d.ground.trim(),
      active: d.active,
      starts_at: fromLocalInput(d.starts_at, was?.starts_at),
      ends_at: fromLocalInput(d.ends_at, was?.ends_at),
    };
  });
}

/** What is wrong with one banner before it is sent, in plain words. Empty when it is fine. */
export function bannerProblem(d: BannerDraft): string {
  if (!d.title.trim()) return 'Give the banner a title.';
  if (!d.image_url.trim()) return 'Add a picture.';
  if (!/^#[0-9a-fA-F]{6}$/.test(d.ground.trim())) return 'Choose a background colour like #E9DCCB.';
  if (d.starts_at && d.ends_at && new Date(d.ends_at) <= new Date(d.starts_at)) return 'The end date must be after the start date.';
  return '';
}

/** Where the banner stands right now: on, switched off, waiting for its start date, or finished. */
export function bannerState(d: Pick<BannerDraft, 'active' | 'starts_at' | 'ends_at'>, now = new Date()): 'showing' | 'off' | 'waiting' | 'finished' {
  if (!d.active) return 'off';
  if (d.starts_at && new Date(d.starts_at) > now) return 'waiting';
  if (d.ends_at && new Date(d.ends_at) <= now) return 'finished';
  return 'showing';
}

// ---------- top strip ----------

export function toAnnouncementDrafts(list: Announcement[]): { text: string; href: string; active: boolean }[] {
  return list.map((a) => ({ text: a.text, href: a.href ?? '', active: a.active }));
}

export function announcementsToInput(list: { text: string; href: string; active: boolean }[]): Announcement[] {
  return list.map((a) => ({ text: a.text.trim(), href: orNull(a.href), active: a.active }));
}

// ---------- categories ----------

export interface DepartmentDraft {
  name: string;
  label: string;
  hidden: boolean;
  image_url: string;
  intro: string;
}

export function toDepartmentDrafts(list: Department[]): DepartmentDraft[] {
  return list.map((d) => ({ name: d.name, label: d.label, hidden: d.hidden, image_url: d.image_url ?? '', intro: d.intro ?? '' }));
}

export function departmentsToInput(list: DepartmentDraft[]): Department[] {
  return list.map((d) => ({
    name: d.name,
    label: d.label.trim(),
    hidden: d.hidden,
    image_url: orNull(d.image_url),
    intro: orNull(d.intro),
  }));
}

/** Categories that products use but the menu list does not have yet (compared ignoring capital letters). */
export function missingCategories(inUse: { name: string; count: number }[], listed: { name: string }[]): { name: string; count: number }[] {
  const have = new Set(listed.map((d) => d.name.trim().toLowerCase()));
  return inUse.filter((c) => c.name.trim() && !have.has(c.name.trim().toLowerCase()));
}

// ---------- FAQs, links, delivery ----------

export function toFaqDrafts(list: Faq[]): Faq[] {
  return list.map((f) => ({ q: f.q, a: f.a }));
}

export function faqsToInput(list: Faq[]): Faq[] {
  return list.map((f) => ({ q: f.q.trim(), a: f.a.trim() }));
}

export interface LinksDraft {
  whatsapp_number: string;
  instagram: string;
  facebook: string;
  youtube: string;
  dispatch: string;
  transit: string;
  refund: string;
  closed_message: string;
}

export function toLinksDraft(c: WebsiteContent): LinksDraft {
  return {
    whatsapp_number: c.links?.whatsapp_number ?? '',
    instagram: c.links?.instagram ?? '',
    facebook: c.links?.facebook ?? '',
    youtube: c.links?.youtube ?? '',
    dispatch: c.delivery?.dispatch ?? '',
    transit: c.delivery?.transit ?? '',
    refund: c.delivery?.refund ?? '',
    closed_message: c.closed_message ?? '',
  };
}

export function linksToPatch(d: LinksDraft) {
  return {
    links: {
      whatsapp_number: orNull(d.whatsapp_number),
      instagram: orNull(d.instagram),
      facebook: orNull(d.facebook),
      youtube: orNull(d.youtube),
    },
    delivery: { dispatch: d.dispatch.trim(), transit: d.transit.trim(), refund: d.refund.trim() },
    closed_message: orNull(d.closed_message),
  };
}

// ---------- home page ----------

export interface HomeDraft {
  sections: HomeSections;
  starters: string[];
}

export function toHomeDraft(c: WebsiteContent): HomeDraft {
  return { sections: { ...c.sections }, starters: [...c.starters] };
}

export interface StarterFacts {
  status: 'draft' | 'published' | 'archived';
  in_stock?: boolean;
}

/** Why a chosen product may not show: it is not on sale, or has no stock. Empty when it will show. */
export function starterNote(p: StarterFacts | undefined): string {
  if (!p) return 'Not found. It may have been removed.';
  if (p.status !== 'published') return 'Hidden: not on sale, so the website skips it.';
  if (p.in_stock === false) return 'Out of stock right now, so the website skips it.';
  return '';
}

/** The keys the home page will actually show: the first four that are on sale and in stock. */
export function startersShown(keys: string[], find: (key: string) => StarterFacts | undefined): string[] {
  return keys.filter((k) => starterNote(find(k)) === '').slice(0, STARTERS_SHOWN);
}

// ---------- product facts ----------

export interface NutritionDraft {
  label: string;
  value: string;
  sub: boolean;
}

/** Rows with something typed. A row with a name but no figure (or the reverse) is returned as is, so the server explains it. */
export function cleanNutritionRows(rows: NutritionDraft[]): NutritionRow[] {
  return rows
    .map((r) => ({ label: r.label.trim(), value: r.value.trim(), sub: r.sub }))
    .filter((r) => r.label || r.value);
}

export function nutritionProblem(rows: NutritionDraft[], per: string): string {
  const kept = cleanNutritionRows(rows);
  if (kept.some((r) => !r.label || !r.value)) return 'Each nutrition row needs a name and a figure.';
  if (kept.length > 0 && !per.trim()) return 'Say what the figures are per, like "100 g".';
  if (kept.length > 0 && kept[0].sub) return 'The first row cannot be "part of the line above".';
  return '';
}
