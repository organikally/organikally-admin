// The seller-details form (COMMERCE_API 2.8): turning server values into form
// text, and form text into a PATCH that holds only what changed.
import { BUSINESS_FIELDS } from '@/api/types';
import type { BusinessField, BusinessSettings } from '@/api/types';

export type BusinessForm = Record<BusinessField, string>;

export function toForm(b: Partial<Record<BusinessField, string | null>> | undefined): BusinessForm {
  const out = {} as BusinessForm;
  for (const f of BUSINESS_FIELDS) out[f] = (b?.[f] ?? '') as string;
  return out;
}

/**
 * Only the fields the person changed. An emptied field is sent as `null`, which
 * clears it on the server. Text is trimmed so a stray space is not a change.
 */
export function diffForm(base: BusinessForm, now: BusinessForm): Record<string, string | null> {
  const patch: Record<string, string | null> = {};
  for (const f of BUSINESS_FIELDS) {
    const a = (base[f] ?? '').trim();
    const b = (now[f] ?? '').trim();
    if (a === b) continue;
    patch[f] = b === '' ? null : b;
  }
  return patch;
}

export function isDirty(base: BusinessForm, now: BusinessForm): boolean {
  return Object.keys(diffForm(base, now)).length > 0;
}

export const FIELD_LABEL: Record<BusinessField, string> = {
  legal_name: 'Legal name of the business',
  trade_name: 'Trade name (the brand customers see)',
  address_line1: 'Address line 1',
  address_line2: 'Address line 2',
  city: 'City',
  pincode: 'Pincode',
  state_code: 'State (GST state code)',
  gstin: 'GSTIN',
  fssai: 'FSSAI licence number',
  invoice_prefix: 'Invoice number prefix',
  grievance_name: 'Grievance officer: name',
  grievance_designation: 'Grievance officer: designation',
  grievance_email: 'Grievance officer: email',
  grievance_phone: 'Grievance officer: phone',
  support_phone: 'Customer support phone',
  support_email: 'Customer support email',
};

/** Upper limits the server enforces, so the box stops typing there. */
export const FIELD_MAX: Record<BusinessField, number> = {
  legal_name: 150,
  trade_name: 150,
  address_line1: 120,
  address_line2: 120,
  city: 60,
  pincode: 6,
  state_code: 2,
  gstin: 15,
  fssai: 14,
  invoice_prefix: 4,
  grievance_name: 80,
  grievance_designation: 80,
  grievance_email: 254,
  grievance_phone: 20,
  support_phone: 20,
  support_email: 254,
};

export function isBusinessField(v: string | null | undefined): v is BusinessField {
  return !!v && (BUSINESS_FIELDS as readonly string[]).includes(v);
}

/** Fields the server still wants, from both lists, without repeats. */
export function missingFields(b: Pick<BusinessSettings, 'invoice_missing' | 'website_missing'> | undefined): string[] {
  const seen = new Set<string>();
  for (const m of [...(b?.invoice_missing ?? []), ...(b?.website_missing ?? [])]) seen.add(m.field);
  return [...seen];
}
