import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, Field } from '@/components/ui/primitives';
import { MediaField } from '@/components/ui/MediaField';
import { Pill } from '@/components/ui/StatusPill';
import { ProductPicker } from '@/components/store/ProductPicker';
import {
  MAX_ANNOUNCEMENTS,
  MAX_STARTERS,
  SECTION_INFO,
  missingCategories,
  moveItem,
  removeAt,
} from '@/lib/websiteContent';
import type { DepartmentDraft, HomeDraft, LinksDraft } from '@/lib/websiteContent';
import type { Faq } from '@/api/websiteTypes';

function Arrows({ i, n, onMove, onRemove }: { i: number; n: number; onMove: (step: -1 | 1) => void; onRemove?: () => void }) {
  const cls = 'grid h-9 w-9 place-items-center text-ink-faint hover:text-ink disabled:opacity-30';
  return (
    <div className="flex shrink-0 items-center">
      <button type="button" className={cls} disabled={i === 0} aria-label="Move up" title="Move up" onClick={() => onMove(-1)}>
        <ArrowUp className="h-4 w-4" strokeWidth={1.5} />
      </button>
      <button type="button" className={cls} disabled={i === n - 1} aria-label="Move down" title="Move down" onClick={() => onMove(1)}>
        <ArrowDown className="h-4 w-4" strokeWidth={1.5} />
      </button>
      {onRemove && (
        <button type="button" className="grid h-9 w-9 place-items-center text-ink-faint hover:text-danger" aria-label="Remove" title="Remove" onClick={onRemove}>
          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
        </button>
      )}
    </div>
  );
}

// ---------- Top strip ----------

export interface AnnouncementDraft {
  text: string;
  href: string;
  active: boolean;
}

export function StripTab({ items, onChange }: { items: AnnouncementDraft[]; onChange: (next: AnnouncementDraft[]) => void }) {
  function patch(i: number, part: Partial<AnnouncementDraft>) {
    onChange(items.map((a, idx) => (idx === i ? { ...a, ...part } : a)));
  }
  return (
    <Card>
      <CardHeader
        title="Top strip"
        subtitle={`Short messages in the thin bar at the very top of every page. Up to ${MAX_ANNOUNCEMENTS}. They take turns.`}
        action={
          <Button variant="secondary" disabled={items.length >= MAX_ANNOUNCEMENTS} onClick={() => onChange([...items, { text: '', href: '', active: true }])}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add
          </Button>
        }
      />
      {items.length === 0 && <p className="py-4 text-sm text-ink-faint">No messages. The strip is not shown.</p>}
      <div className="space-y-3">
        {items.map((a, i) => (
          <div key={i} className="grid grid-cols-1 items-end gap-3 rounded-chip border border-line p-3 md:grid-cols-[1fr_1fr_auto_auto]">
            <Field label="Message" hint={`${a.text.length}/90 letters`}>
              <input className="input" maxLength={90} value={a.text} onChange={(e) => patch(i, { text: e.target.value })} />
            </Field>
            <Field label="Link (optional)" hint="A page like /store/ or a full address.">
              <input className="input" value={a.href} onChange={(e) => patch(i, { href: e.target.value })} />
            </Field>
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={a.active} onChange={(e) => patch(i, { active: e.target.checked })} />
              On
            </label>
            <Arrows i={i} n={items.length} onMove={(s) => onChange(moveItem(items, i, s))} onRemove={() => onChange(removeAt(items, i))} />
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------- Home page ----------

export function HomeTab({ draft, onChange }: { draft: HomeDraft; onChange: (next: HomeDraft) => void }) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Parts of the home page" subtitle="Switch a part off and it disappears from the home page. Nothing is deleted." />
        <ul className="divide-y divide-line">
          {SECTION_INFO.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-medium">{s.title}</div>
                <div className="text-xs text-ink-faint">{s.text}</div>
              </div>
              <label className="flex min-h-10 shrink-0 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={draft.sections[s.key]}
                  onChange={(e) => onChange({ ...draft, sections: { ...draft.sections, [s.key]: e.target.checked } })}
                />
                {draft.sections[s.key] ? 'On' : 'Off'}
              </label>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="Start with these"
          subtitle={`Pick up to ${MAX_STARTERS} products, in the order you want. The website shows the first 4 that are on sale and in stock, so the extra ones are the back-ups.`}
        />
        <ProductPicker by="slug" ordered stockNotes max={MAX_STARTERS} value={draft.starters} onChange={(starters) => onChange({ ...draft, starters })} />
        {!draft.sections.starters && <p className="mt-3 text-xs text-warning">This part is switched off above, so these are not shown.</p>}
      </Card>
    </div>
  );
}

// ---------- Categories ----------

export function CategoriesTab({
  items,
  savedNames,
  inUse,
  inUseError,
  onChange,
  siteUrl,
}: {
  items: DepartmentDraft[];
  savedNames: string[];
  inUse: { name: string; count: number }[];
  inUseError?: string;
  onChange: (next: DepartmentDraft[]) => void;
  siteUrl: string;
}) {
  const [typed, setTyped] = useState('');
  const missing = missingCategories(inUse, items);
  const isSaved = (name: string) => savedNames.includes(name);
  const add = (name: string) => onChange([...items, { name, label: name, hidden: false, image_url: '', intro: '' }]);
  function patch(i: number, part: Partial<DepartmentDraft>) {
    onChange(items.map((d, idx) => (idx === i ? { ...d, ...part } : d)));
  }
  const typedName = typed.trim();
  const typedTaken = items.some((d) => d.name.trim().toLowerCase() === typedName.toLowerCase());

  return (
    <div className="space-y-4">
      {(missing.length > 0 || inUseError) && (
        <Card>
          <CardHeader title="Categories your products use that are not in the list" subtitle="Add them so they show in the menus and on the home page." />
          {inUseError && <p className="text-xs text-danger">{inUseError}</p>}
          <ul className="divide-y divide-line">
            {missing.map((c) => (
              <li key={c.name} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                <span className="text-xs text-ink-faint">{c.count} {c.count === 1 ? 'product' : 'products'}</span>
                <Button variant="secondary" className="h-8 px-2.5" onClick={() => add(c.name)}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Add
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="Menu order and names" subtitle="The order here is the order in the website menus and on the home page tiles." />
        <div className="space-y-3">
          {items.map((d, i) => (
            <div key={d.name} className="rounded-chip border border-line p-3">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-ink-faint">Product category</span>
                <span className="text-sm font-medium">{d.name}</span>
                {d.hidden && <Pill tone="neutral">hidden from menus</Pill>}
                <span className="flex-1" />
                <label className="flex min-h-9 items-center gap-2 text-xs text-ink-muted">
                  <input type="checkbox" className="h-4 w-4" checked={!d.hidden} onChange={(e) => patch(i, { hidden: !e.target.checked })} />
                  Show in menus
                </label>
                <Arrows
                  i={i}
                  n={items.length}
                  onMove={(s) => onChange(moveItem(items, i, s))}
                  onRemove={isSaved(d.name) ? undefined : () => onChange(removeAt(items, i))}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label="Name shown on the website" hint="Up to 40 letters.">
                  <input className="input" maxLength={40} value={d.label} onChange={(e) => patch(i, { label: e.target.value })} />
                </Field>
                <Field label="Short intro (optional)" hint="One or two lines on the category page.">
                  <input className="input" maxLength={300} value={d.intro} onChange={(e) => patch(i, { intro: e.target.value })} />
                </Field>
                <div className="md:col-span-2">
                  <Field label="Picture (optional)">
                    <MediaField value={d.image_url} onChange={(v) => patch(i, { image_url: v })} siteUrl={siteUrl} />
                  </Field>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <div className="w-64 max-w-full">
            <Field label="Add a category that has no products yet" hint="It must match the category you type on a product.">
              <input className="input" value={typed} maxLength={60} onChange={(e) => setTyped(e.target.value)} />
            </Field>
          </div>
          <Button variant="secondary" disabled={!typedName || typedTaken} onClick={() => { add(typedName); setTyped(''); }}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add
          </Button>
          {typedTaken && typedName && <span className="pb-2 text-xs text-ink-faint">Already in the list.</span>}
        </div>
      </Card>
    </div>
  );
}

// ---------- FAQs ----------

export function FaqsTab({ items, onChange }: { items: Faq[]; onChange: (next: Faq[]) => void }) {
  function patch(i: number, part: Partial<Faq>) {
    onChange(items.map((f, idx) => (idx === i ? { ...f, ...part } : f)));
  }
  return (
    <Card>
      <CardHeader
        title="Questions and answers"
        subtitle="Shown on the help page, in this order."
        action={
          <Button variant="secondary" disabled={items.length >= 60} onClick={() => onChange([...items, { q: '', a: '' }])}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add a question
          </Button>
        }
      />
      {items.length === 0 && <p className="py-4 text-sm text-ink-faint">No questions yet.</p>}
      <div className="space-y-3">
        {items.map((f, i) => (
          <div key={i} className="rounded-chip border border-line p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1 space-y-3">
                <Field label="Question" hint={`${f.q.length}/200 letters`}>
                  <input className="input" maxLength={200} value={f.q} onChange={(e) => patch(i, { q: e.target.value })} />
                </Field>
                <Field label="Answer" hint={`${f.a.length}/1500 letters`}>
                  <textarea className="input h-24 py-2" maxLength={1500} value={f.a} onChange={(e) => patch(i, { a: e.target.value })} />
                </Field>
              </div>
              <Arrows i={i} n={items.length} onMove={(s) => onChange(moveItem(items, i, s))} onRemove={() => onChange(removeAt(items, i))} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------- Links and delivery ----------

export function LinksTab({ draft, onChange }: { draft: LinksDraft; onChange: (next: LinksDraft) => void }) {
  const set = (part: Partial<LinksDraft>) => onChange({ ...draft, ...part });
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Contact and social links" subtitle="Shown in the footer and the help page. Leave one empty to hide it." />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="WhatsApp number" hint="With country code, like 919812345678. A 10-digit number is read as an Indian number.">
            <input className="input tnum" inputMode="tel" value={draft.whatsapp_number} onChange={(e) => set({ whatsapp_number: e.target.value })} />
          </Field>
          <Field label="Instagram" hint="The full profile address, starting with https://">
            <input className="input" value={draft.instagram} onChange={(e) => set({ instagram: e.target.value })} />
          </Field>
          <Field label="Facebook" hint="The full profile address, starting with https://">
            <input className="input" value={draft.facebook} onChange={(e) => set({ facebook: e.target.value })} />
          </Field>
          <Field label="YouTube" hint="The full channel address, starting with https://">
            <input className="input" value={draft.youtube} onChange={(e) => set({ youtube: e.target.value })} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Delivery wording" subtitle="The times customers read on the website. Change the words here; the real handling times are up to you." />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="We send it within" hint="Like 1–2 business days.">
            <input className="input" maxLength={60} value={draft.dispatch} onChange={(e) => set({ dispatch: e.target.value })} />
          </Field>
          <Field label="Courier takes" hint="Like 2–7 business days.">
            <input className="input" maxLength={60} value={draft.transit} onChange={(e) => set({ transit: e.target.value })} />
          </Field>
          <Field label="Refund reaches you in" hint="Like 5–7 business days.">
            <input className="input" maxLength={60} value={draft.refund} onChange={(e) => set({ refund: e.target.value })} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Message while the shop is off" subtitle="Customers read this when ordering is switched off." />
        <Field label="Message" hint={`${draft.closed_message.length}/200 letters. Empty = the website's usual message.`}>
          <textarea className="input h-20 py-2" maxLength={200} value={draft.closed_message} onChange={(e) => set({ closed_message: e.target.value })} />
        </Field>
        <p className="mt-2 text-xs text-ink-faint">
          The switch that turns the shop on or off is in <Link className="text-gold-ink underline" to="/store/settings">Store settings</Link>.
        </p>
      </Card>
    </div>
  );
}
