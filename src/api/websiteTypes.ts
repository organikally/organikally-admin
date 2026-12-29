// What the shop's website shows and staff can change (GET/PATCH /admin/store/content).

export interface Announcement {
  text: string;
  href?: string | null;
  active: boolean;
}

export interface Banner {
  id: string;
  title: string;
  body: string;
  cta_label: string;
  cta_href: string;
  image_url: string;
  phone_image_url?: string | null;
  film_url?: string | null;
  phone_film_url?: string | null;
  alt: string;
  ground: string;
  active: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
}

export interface Department {
  name: string;
  label: string;
  hidden: boolean;
  image_url?: string | null;
  intro?: string | null;
}

export const SECTION_KEYS = [
  'departments',
  'starters',
  'meal_tabs',
  'snack_stall',
  'household',
  'stories',
  'kitchen',
  'family_film',
  'delivery',
  'club',
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export type HomeSections = Record<SectionKey, boolean>;

export interface Faq {
  q: string;
  a: string;
}

export interface SocialLinks {
  whatsapp_number?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  youtube?: string | null;
}

export interface DeliveryWording {
  dispatch: string;
  transit: string;
  refund: string;
}

import type { TrackingIds } from './marketingTypes';

export interface WebsiteContent {
  /** The record's id, when the server returns it. The "Who did what" panel needs it. */
  id?: string;
  announcements: Announcement[];
  banners: Banner[];
  departments: Department[];
  sections: HomeSections;
  starters: string[];
  faqs: Faq[];
  links: SocialLinks;
  delivery: DeliveryWording;
  closed_message?: string | null;
  /** Visitor tracking ids. Changing them needs the marketing permission. */
  tracking?: TrackingIds;
  updated_at?: string | null;
}

export type WebsiteContentPatch = Partial<Omit<WebsiteContent, 'id' | 'updated_at'>>;

export interface NutritionRow {
  label: string;
  value: string;
  sub: boolean;
}
