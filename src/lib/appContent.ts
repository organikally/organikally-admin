// The "Phone app" tab's form logic: what the tab shows for the saved content, and exactly what it
// sends back. No React here, so it can be tested.
import { fromLocalInput, toLocalInput } from '@/lib/format';
import { APP_SECTION_KEYS } from '@/api/websiteTypes';
import type { AppAudience, AppBanner, AppContent, AppSectionKey } from '@/api/websiteTypes';

export const MAX_APP_BANNERS = 8;
export const MAX_APP_FIRST = 50;

export const APP_SECTION_INFO: Record<AppSectionKey, { title: string; text: string }> = {
  categories: { title: 'Category circles', text: 'The round pictures that lead to each category.' },
  offer: { title: 'Banners and offer', text: 'The banners above, and the current offer.' },
  buy_again: { title: 'Buy again (their past orders)', text: 'Products the customer has bought before.' },
  best_sellers: { title: 'Best sellers', text: 'The products that sell most.' },
  club: { title: 'Club strip', text: 'The Organikally Club strip.' },
  category_shelf: { title: 'One category shelf', text: 'A row of products from one category.' },
  recipes: { title: 'Recipes', text: 'Recipes to cook with our products.' },
};

export const AUDIENCE_LABEL: Record<AppAudience, string> = {
  all: 'Everyone',
  members: 'Club members',
  non_members: 'Not yet members',
};

export interface AppBannerDraft {
  id: string;
  title: string;
  body: string;
  image_url: string;
  link: string;
  audience: AppAudience;
  active: boolean;
  starts_at: string;
  ends_at: string;
}

export interface AppDraft {
  banners: AppBannerDraft[];
  /** Always all seven parts, in the order shown. */
  sections: { key: AppSectionKey; on: boolean }[];
  /** Ids of products NOT shown in the app. */
  hidden: string[];
  /** product id -> "New until" day (yyyy-mm-dd). */
  newUntil: Record<string, string>;
  /** Ids of products shown first, in order. */
  first: string[];
}

export const EMPTY_APP: AppDraft = {
  banners: [],
  sections: APP_SECTION_KEYS.map((key) => ({ key, on: true })),
  hidden: [],
  newUntil: {},
  first: [],
};

export const SHOP_LINK = '/(tabs)/shop';
export const APP_FIXED_LINKS: { value: string; label: string }[] = [
  { value: SHOP_LINK, label: 'Shop' },
  { value: '/(tabs)/membership', label: 'Club' },
  { value: '/recipes', label: 'Recipes' },
];
// Encoded, so a name such as "Ghee & Honey" stays one value in the link.
export const categoryLink = (name: string) => `${SHOP_LINK}?category=${encodeURIComponent(name)}`;
export const productLink = (slug: string) => `/product/${slug}`;

export function emptyAppBanner(id: string): AppBannerDraft {
  return { id, title: '', body: '', image_url: '', link: SHOP_LINK, audience: 'all', active: true, starts_at: '', ends_at: '' };
}

/** Parts in the saved order, then any part the saved list lacks at the end, switched on. */
export function normalizeSections(saved: { key: AppSectionKey; on: boolean }[] | undefined): AppDraft['sections'] {
  const seen = new Set<string>();
  const out: AppDraft['sections'] = [];
  for (const s of saved ?? []) {
    if (!APP_SECTION_KEYS.includes(s.key) || seen.has(s.key)) continue;
    seen.add(s.key);
    out.push({ key: s.key, on: s.on });
  }
  for (const key of APP_SECTION_KEYS) if (!seen.has(key)) out.push({ key, on: true });
  return out;
}

/** The day (yyyy-mm-dd) of a saved moment, on this device's clock. */
export function toDayInput(iso?: string | null): string {
  return toLocalInput(iso).slice(0, 10);
}

/** The end of a chosen day as a moment to send. A day nobody changed sends the saved moment back. */
export function fromDayInput(day: string, loaded?: string | null): string {
  if (loaded && day === toDayInput(loaded)) return loaded;
  const d = new Date(`${day}T23:59:59`);
  if (Number.isNaN(d.getTime())) throw new Error('One of the "New until" dates cannot be read.');
  return d.toISOString();
}

export function toAppDraft(c: { app?: AppContent | null } | undefined): AppDraft {
  const a = c?.app;
  if (!a) return EMPTY_APP;
  const newUntil: Record<string, string> = {};
  for (const n of a.new ?? []) {
    const day = toDayInput(n.until);
    if (day) newUntil[n.product_id] = day;
  }
  return {
    banners: (a.banners ?? []).map((b) => ({
      id: b.id,
      title: b.title,
      body: b.body ?? '',
      image_url: b.image_url,
      link: b.link || SHOP_LINK,
      audience: b.audience ?? 'all',
      active: b.active,
      starts_at: toLocalInput(b.starts_at),
      ends_at: toLocalInput(b.ends_at),
    })),
    sections: normalizeSections(a.sections),
    hidden: [...(a.hidden ?? [])],
    newUntil,
    first: [...(a.first ?? [])],
  };
}

export function appToInput(d: AppDraft, saved?: AppContent | null): AppContent {
  const banners: AppBanner[] = d.banners.map((b) => {
    const was = saved?.banners?.find((x) => x.id === b.id);
    return {
      id: b.id,
      title: b.title.trim(),
      body: b.body.trim(),
      image_url: b.image_url.trim(),
      link: b.link.trim() || SHOP_LINK,
      audience: b.audience,
      active: b.active,
      starts_at: fromLocalInput(b.starts_at, was?.starts_at),
      ends_at: fromLocalInput(b.ends_at, was?.ends_at),
    };
  });
  const savedNew = new Map((saved?.new ?? []).map((n) => [n.product_id, n.until]));
  return {
    banners,
    sections: d.sections.map((s) => ({ key: s.key, on: s.on })),
    hidden: [...new Set(d.hidden)],
    new: Object.entries(d.newUntil)
      .filter(([, day]) => day)
      .map(([product_id, day]) => ({ product_id, until: fromDayInput(day, savedNew.get(product_id)) })),
    first: [...new Set(d.first)],
  };
}

export function appBannerProblem(b: AppBannerDraft): string {
  if (!b.title.trim()) return 'Give the banner a title.';
  if (!b.image_url.trim()) return 'Add a picture.';
  if (b.starts_at && b.ends_at && new Date(b.ends_at) <= new Date(b.starts_at)) return 'The end date must be after the start date.';
  return '';
}

export function appProblem(d: AppDraft): string {
  const banner = d.banners.map(appBannerProblem).find(Boolean);
  if (banner) return banner;
  if (d.first.length > MAX_APP_FIRST) return `At most ${MAX_APP_FIRST} products can be shown first.`;
  return '';
}

/** Switch a product on or off in the app. Switching off also takes it out of "shown first". */
export function setShownInApp(d: AppDraft, id: string, shown: boolean): AppDraft {
  if (shown) return { ...d, hidden: d.hidden.filter((x) => x !== id) };
  return { ...d, hidden: d.hidden.includes(id) ? d.hidden : [...d.hidden, id], first: d.first.filter((x) => x !== id) };
}

export function setShownFirst(d: AppDraft, id: string, on: boolean): AppDraft {
  if (!on) return { ...d, first: d.first.filter((x) => x !== id) };
  return d.first.includes(id) || d.first.length >= MAX_APP_FIRST ? d : { ...d, first: [...d.first, id] };
}

export function setNewUntil(d: AppDraft, id: string, day: string): AppDraft {
  const next = { ...d.newUntil };
  if (day) next[id] = day;
  else delete next[id];
  return { ...d, newUntil: next };
}
