import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { storeApi } from '@/api/storeClient';
import { Button, Card, CardHeader, Field } from '@/components/ui/primitives';
import { MediaField } from '@/components/ui/MediaField';
import { SearchInput } from '@/components/ui/Filters';
import { Pill } from '@/components/ui/StatusPill';
import { errorMessage } from '@/lib/errors';
import { bannerState, moveItem, newBannerId, removeAt } from '@/lib/websiteContent';
import {
  APP_FIXED_LINKS,
  APP_SECTION_INFO,
  AUDIENCE_LABEL,
  MAX_APP_BANNERS,
  MAX_APP_FIRST,
  appBannerProblem,
  categoryLink,
  emptyAppBanner,
  productLink,
  setNewUntil,
  setShownFirst,
  setShownInApp,
} from '@/lib/appContent';
import type { AppBannerDraft, AppDraft } from '@/lib/appContent';
import type { AppAudience } from '@/api/websiteTypes';
import type { StoreProductAdmin } from '@/api/types';

const STATE_PILL = {
  showing: { tone: 'success', text: 'showing' },
  off: { tone: 'neutral', text: 'switched off' },
  waiting: { tone: 'info', text: 'starts later' },
  finished: { tone: 'warning', text: 'ended' },
} as const;

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-9 w-9 shrink-0 place-items-center text-ink-faint disabled:opacity-30 ${danger ? 'hover:text-danger' : 'hover:text-ink'}`}
    >
      {children}
    </button>
  );
}

export function AppTab({
  draft,
  onChange,
  siteUrl,
  categories,
}: {
  draft: AppDraft;
  onChange: (next: AppDraft) => void;
  siteUrl: string;
  categories: string[];
}) {
  const products = useQuery({
    queryKey: ['store', 'products', 'app-tab'],
    queryFn: () => storeApi.products.list({ status: 'published', page_size: 100 }),
    staleTime: 60_000,
  });
  const items = products.data?.items ?? [];

  return (
    <div className="space-y-4">
      <BannersBlock draft={draft} onChange={onChange} siteUrl={siteUrl} categories={categories} products={items} />
      <SectionsBlock draft={draft} onChange={onChange} />
      <ProductsBlock draft={draft} onChange={onChange} products={items} loading={products.isLoading} error={products.isError ? errorMessage(products.error) : undefined} />
    </div>
  );
}

// ---------- 1. banners ----------

function BannersBlock({
  draft,
  onChange,
  siteUrl,
  categories,
  products,
}: {
  draft: AppDraft;
  onChange: (next: AppDraft) => void;
  siteUrl: string;
  categories: string[];
  products: StoreProductAdmin[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const banners = draft.banners;
  const set = (next: AppBannerDraft[]) => onChange({ ...draft, banners: next });
  const patch = (i: number, part: Partial<AppBannerDraft>) => set(banners.map((b, idx) => (idx === i ? { ...b, ...part } : b)));

  function add() {
    const id = newBannerId('banner', banners.map((b) => b.id));
    set([...banners, emptyAppBanner(id)]);
    setOpen(id);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-medium">App banners</h2>
          <p className="text-sm text-ink-muted">The pictures at the top of the phone app's home screen. Up to {MAX_APP_BANNERS}.</p>
        </div>
        <Button variant="secondary" disabled={banners.length >= MAX_APP_BANNERS} onClick={add}>
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Add a banner
        </Button>
      </div>

      {banners.length === 0 && (
        <Card>
          <p className="py-6 text-center text-sm text-ink-faint">No banners. The app will show no banner at the top.</p>
        </Card>
      )}

      {banners.map((b, i) => {
        const isOpen = open === b.id;
        const state = STATE_PILL[bannerState(b)];
        const problem = appBannerProblem(b);
        const img = b.image_url.trim();
        const known = APP_FIXED_LINKS.some((l) => l.value === b.link) || b.link.startsWith('/product/') || b.link.startsWith('/(tabs)/shop?category=');
        return (
          <Card key={b.id} pad={false}>
            <div className="flex flex-wrap items-center gap-3 p-3">
              <div className="h-12 w-24 shrink-0 overflow-hidden rounded-chip border border-line bg-surface">
                {img && <img src={img.startsWith('/') ? `${siteUrl.replace(/\/+$/, '')}${img}` : img} alt="" className="h-full w-full object-cover" loading="lazy" />}
              </div>
              <div className="min-w-0 flex-1 basis-40">
                <div className="truncate font-medium">{b.title.trim() || 'Untitled banner'}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Pill tone={state.tone}>{state.text}</Pill>
                  <span className="text-xs text-ink-muted">{AUDIENCE_LABEL[b.audience]}</span>
                  {problem && <span className="text-xs text-danger">{problem}</span>}
                </div>
              </div>
              <label className="flex min-h-9 items-center gap-2 text-xs text-ink-muted">
                <input type="checkbox" className="h-4 w-4" checked={b.active} onChange={(e) => patch(i, { active: e.target.checked })} />
                On
              </label>
              <div className="flex items-center">
                <IconBtn label="Move up" disabled={i === 0} onClick={() => set(moveItem(banners, i, -1))}><ArrowUp className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
                <IconBtn label="Move down" disabled={i === banners.length - 1} onClick={() => set(moveItem(banners, i, 1))}><ArrowDown className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
                <IconBtn label="Remove this banner" danger onClick={() => set(removeAt(banners, i))}><Trash2 className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
              </div>
              <Button variant="ghost" className="h-9 px-2.5" onClick={() => setOpen(isOpen ? null : b.id)}>
                {isOpen ? 'Close' : 'Edit'}
                {isOpen ? <ChevronUp className="h-4 w-4" strokeWidth={1.5} /> : <ChevronDown className="h-4 w-4" strokeWidth={1.5} />}
              </Button>
            </div>

            {isOpen && (
              <div className="grid grid-cols-1 gap-4 border-t border-line p-4 lg:grid-cols-2">
                <div className="space-y-3">
                  <Field label="Title" required hint="Up to 60 letters.">
                    <input className="input" maxLength={60} value={b.title} onChange={(e) => patch(i, { title: e.target.value })} />
                  </Field>
                  <Field label="Line of text" hint="Shown under the title. Up to 100 letters.">
                    <input className="input" maxLength={100} value={b.body} onChange={(e) => patch(i, { body: e.target.value })} />
                  </Field>
                  <Field label="Opens" hint="The screen the customer lands on when they tap the banner.">
                    <select className="input" value={b.link} onChange={(e) => patch(i, { link: e.target.value })}>
                      {!known && <option value={b.link}>Other: {b.link}</option>}
                      {APP_FIXED_LINKS.filter((l) => l.label === 'Shop').map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                      <optgroup label="One category">
                        {categories.map((c) => <option key={c} value={categoryLink(c)}>{c}</option>)}
                      </optgroup>
                      <optgroup label="One product">
                        {products.map((p) => <option key={p.id} value={productLink(p.slug)}>{p.name}</option>)}
                        {b.link.startsWith('/product/') && !products.some((p) => productLink(p.slug) === b.link) && <option value={b.link}>{b.link}</option>}
                      </optgroup>
                      {APP_FIXED_LINKS.filter((l) => l.label !== 'Shop').map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                    </select>
                  </Field>
                  <Field label="Who sees it">
                    <select className="input" value={b.audience} onChange={(e) => patch(i, { audience: e.target.value as AppAudience })}>
                      {(Object.keys(AUDIENCE_LABEL) as AppAudience[]).map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
                    </select>
                  </Field>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Starts on" hint="Empty = shows right away.">
                      <input className="input" type="datetime-local" value={b.starts_at} onChange={(e) => patch(i, { starts_at: e.target.value })} />
                    </Field>
                    <Field label="Ends on" hint="Empty = never ends.">
                      <input className="input" type="datetime-local" value={b.ends_at} onChange={(e) => patch(i, { ends_at: e.target.value })} />
                    </Field>
                  </div>
                </div>
                <div>
                  <Field label="Picture" required hint="A wide picture, about 2:1 (twice as wide as tall).">
                    <MediaField value={b.image_url} onChange={(v) => patch(i, { image_url: v })} siteUrl={siteUrl} />
                  </Field>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

// ---------- 2. home screen order ----------

function SectionsBlock({ draft, onChange }: { draft: AppDraft; onChange: (next: AppDraft) => void }) {
  const list = draft.sections;
  return (
    <Card>
      <CardHeader title="Home screen, top to bottom" />
      <p className="mb-3 text-sm text-ink-muted">Switch parts off, or move them up and down. A part that is off is skipped in the app.</p>
      <ul className="divide-y divide-line">
        {list.map((s, i) => (
          <li key={s.key} className="flex items-center gap-3 py-2">
            <label className="flex min-h-9 min-w-0 flex-1 items-start gap-3">
              <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={s.on} onChange={(e) => onChange({ ...draft, sections: list.map((x) => (x.key === s.key ? { ...x, on: e.target.checked } : x)) })} />
              <span className="min-w-0">
                <span className={`block text-sm font-medium ${s.on ? '' : 'text-ink-faint'}`}>{APP_SECTION_INFO[s.key].title}</span>
                <span className="block text-xs text-ink-muted">{APP_SECTION_INFO[s.key].text}</span>
              </span>
            </label>
            <div className="flex shrink-0 items-center">
              <IconBtn label="Move up" disabled={i === 0} onClick={() => onChange({ ...draft, sections: moveItem(list, i, -1) })}><ArrowUp className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
              <IconBtn label="Move down" disabled={i === list.length - 1} onClick={() => onChange({ ...draft, sections: moveItem(list, i, 1) })}><ArrowDown className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------- 3. products ----------

function ProductsBlock({
  draft,
  onChange,
  products,
  loading,
  error,
}: {
  draft: AppDraft;
  onChange: (next: AppDraft) => void;
  products: StoreProductAdmin[];
  loading: boolean;
  error?: string;
}) {
  const [q, setQ] = useState('');
  const hidden = useMemo(() => new Set(draft.hidden), [draft.hidden]);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const needle = q.trim().toLowerCase();
  const rows = useMemo(
    () => (needle ? products.filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(needle)) : products),
    [products, needle],
  );
  const shownCount = products.filter((p) => !hidden.has(p.id)).length;
  const newCount = products.filter((p) => draft.newUntil[p.id]).length;
  const firstList = draft.first.filter((id) => byId.has(id));

  function moveFirst(id: string, step: -1 | 1) {
    const i = draft.first.indexOf(id);
    onChange({ ...draft, first: moveItem(draft.first, i, step) });
  }

  return (
    <Card>
      <CardHeader title="Products in the app" />
      <p className="mb-3 text-sm text-ink-muted">
        Untick a product to hide it in the app only. Give a product a "New until" date to show a New tag. Switch on "Show first" to put it at the top of its lists.
      </p>
      {loading && <p className="text-sm text-ink-faint">Loading products…</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
      {!loading && !error && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
            <span>{shownCount} of {products.length} shown in the app</span>
            <span>{newCount} marked New</span>
            <span>{firstList.length} shown first</span>
          </div>
          <div className="mb-3">
            <SearchInput value={q} onChange={setQ} placeholder="Search products" />
          </div>
          {rows.length === 0 && <p className="py-4 text-center text-sm text-ink-faint">No product matches.</p>}
          <ul className="divide-y divide-line">
            {rows.map((p) => {
              const shown = !hidden.has(p.id);
              const isFirst = draft.first.includes(p.id);
              const pos = firstList.indexOf(p.id);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
                  <div className="min-w-0 flex-1 basis-48">
                    <div className={`truncate text-sm font-medium ${shown ? '' : 'text-ink-faint line-through'}`}>{p.name}</div>
                    <div className="text-xs text-ink-muted">{p.category}</div>
                  </div>
                  <label className="flex min-h-9 items-center gap-2 text-xs">
                    <input type="checkbox" className="h-4 w-4" checked={shown} onChange={(e) => onChange(setShownInApp(draft, p.id, e.target.checked))} />
                    Show in app
                  </label>
                  <label className="flex items-center gap-2 text-xs text-ink-muted">
                    New until
                    <input
                      type="date"
                      className="input h-9 w-auto py-0"
                      value={draft.newUntil[p.id] ?? ''}
                      onChange={(e) => onChange(setNewUntil(draft, p.id, e.target.value))}
                    />
                  </label>
                  <label className={`flex min-h-9 items-center gap-2 text-xs ${shown ? '' : 'opacity-40'}`}>
                    <input type="checkbox" className="h-4 w-4" disabled={!shown || (!isFirst && draft.first.length >= MAX_APP_FIRST)} checked={isFirst} onChange={(e) => onChange(setShownFirst(draft, p.id, e.target.checked))} />
                    Show first
                  </label>
                  {isFirst && pos >= 0 && (
                    <div className="flex items-center text-xs text-ink-muted">
                      <span className="mr-1 tnum">#{pos + 1}</span>
                      <IconBtn label="Move earlier" disabled={draft.first.indexOf(p.id) === 0} onClick={() => moveFirst(p.id, -1)}><ArrowUp className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
                      <IconBtn label="Move later" disabled={draft.first.indexOf(p.id) === draft.first.length - 1} onClick={() => moveFirst(p.id, 1)}><ArrowDown className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
