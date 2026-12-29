import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { Button, Card, Field } from '@/components/ui/primitives';
import { MediaField } from '@/components/ui/MediaField';
import { Pill } from '@/components/ui/StatusPill';
import {
  MAX_BANNERS,
  assetUrl,
  bannerProblem,
  bannerState,
  emptyBanner,
  moveItem,
  newBannerId,
  removeAt,
} from '@/lib/websiteContent';
import type { BannerDraft } from '@/lib/websiteContent';

const STATE_PILL = {
  showing: { tone: 'success', text: 'showing' },
  off: { tone: 'neutral', text: 'switched off' },
  waiting: { tone: 'info', text: 'starts later' },
  finished: { tone: 'warning', text: 'ended' },
} as const;

export function BannersTab({
  banners,
  onChange,
  siteUrl,
}: {
  banners: BannerDraft[];
  onChange: (next: BannerDraft[]) => void;
  siteUrl: string;
}) {
  const [open, setOpen] = useState<string | null>(null);

  function patch(i: number, part: Partial<BannerDraft>) {
    onChange(banners.map((b, idx) => (idx === i ? { ...b, ...part } : b)));
  }
  function add() {
    const id = newBannerId('banner', banners.map((b) => b.id));
    onChange([...banners, emptyBanner(id)]);
    setOpen(id);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">
          The big pictures at the top of the home page. The first one that is on and inside its dates is shown first. Up to {MAX_BANNERS}.
        </p>
        <Button variant="secondary" disabled={banners.length >= MAX_BANNERS} onClick={add}>
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Add a banner
        </Button>
      </div>

      {banners.length === 0 && (
        <Card>
          <p className="py-6 text-center text-sm text-ink-faint">No banners. The home page will have no big picture at the top.</p>
        </Card>
      )}

      {banners.map((b, i) => {
        const isOpen = open === b.id;
        const state = STATE_PILL[bannerState(b)];
        const problem = bannerProblem(b);
        return (
          <Card key={b.id} pad={false}>
            <div className="flex flex-wrap items-center gap-3 p-3">
              <Preview b={b} siteUrl={siteUrl} small />
              <div className="min-w-0 flex-1 basis-44">
                <div className="truncate font-medium">{b.title.trim() || 'Untitled banner'}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Pill tone={state.tone}>{state.text}</Pill>
                  {problem && <span className="text-xs text-danger">{problem}</span>}
                </div>
              </div>
              <label className="flex min-h-9 items-center gap-2 text-xs text-ink-muted">
                <input type="checkbox" className="h-4 w-4" checked={b.active} onChange={(e) => patch(i, { active: e.target.checked })} />
                On
              </label>
              <div className="flex items-center">
                <IconBtn label="Move up" disabled={i === 0} onClick={() => onChange(moveItem(banners, i, -1))}><ArrowUp className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
                <IconBtn label="Move down" disabled={i === banners.length - 1} onClick={() => onChange(moveItem(banners, i, 1))}><ArrowDown className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
                <IconBtn label="Remove this banner" danger onClick={() => onChange(removeAt(banners, i))}><Trash2 className="h-4 w-4" strokeWidth={1.5} /></IconBtn>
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
                  <Field label="Line of text" hint="Shown under the title. Up to 140 letters.">
                    <textarea className="input h-20 py-2" maxLength={140} value={b.body} onChange={(e) => patch(i, { body: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Button text" hint="Leave empty for no button.">
                      <input className="input" maxLength={30} value={b.cta_label} onChange={(e) => patch(i, { cta_label: e.target.value })} />
                    </Field>
                    <Field label="Button link" hint="A page like /store/ or a full address.">
                      <input className="input" value={b.cta_href} onChange={(e) => patch(i, { cta_href: e.target.value })} />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Background colour" hint="The plain left side of the picture, so the words sit on it.">
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          className="h-10 w-12 shrink-0 cursor-pointer rounded-chip border border-line bg-paper p-1"
                          value={/^#[0-9a-fA-F]{6}$/.test(b.ground) ? b.ground : '#E9DCCB'}
                          onChange={(e) => patch(i, { ground: e.target.value.toUpperCase() })}
                        />
                        <input className="input tnum" maxLength={7} value={b.ground} onChange={(e) => patch(i, { ground: e.target.value })} />
                      </div>
                    </Field>
                    <Field label="Picture description" hint="Read aloud to people who cannot see it.">
                      <input className="input" maxLength={200} value={b.alt} onChange={(e) => patch(i, { alt: e.target.value })} />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Starts on" hint="Empty = shows right away.">
                      <input className="input" type="datetime-local" value={b.starts_at} onChange={(e) => patch(i, { starts_at: e.target.value })} />
                    </Field>
                    <Field label="Ends on" hint="Empty = never ends.">
                      <input className="input" type="datetime-local" value={b.ends_at} onChange={(e) => patch(i, { ends_at: e.target.value })} />
                    </Field>
                  </div>
                </div>

                <div className="space-y-3">
                  <Field label="Picture" required hint="Wide screens. Upload one, or type a path on the website like /media/banner.jpg.">
                    <MediaField value={b.image_url} onChange={(v) => patch(i, { image_url: v })} siteUrl={siteUrl} />
                  </Field>
                  <Field label="Phone picture (optional)" hint="A taller picture for phones. Empty = the picture above is used.">
                    <MediaField value={b.phone_image_url} onChange={(v) => patch(i, { phone_image_url: v })} siteUrl={siteUrl} />
                  </Field>
                  <details className="rounded-chip border border-line p-3">
                    <summary className="cursor-pointer text-sm font-medium">Silent film over the picture (optional)</summary>
                    <div className="mt-3 space-y-3">
                      <Field label="Film for wide screens" hint="Give both films, or neither.">
                        <MediaField accept="video" value={b.film_url} onChange={(v) => patch(i, { film_url: v })} siteUrl={siteUrl} />
                      </Field>
                      <Field label="Film for phones">
                        <MediaField accept="video" value={b.phone_film_url} onChange={(v) => patch(i, { phone_film_url: v })} siteUrl={siteUrl} />
                      </Field>
                    </div>
                  </details>
                  <div>
                    <div className="label">Preview</div>
                    <Preview b={b} siteUrl={siteUrl} />
                  </div>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-9 w-9 place-items-center text-ink-faint disabled:opacity-30 ${danger ? 'hover:text-danger' : 'hover:text-ink'}`}
    >
      {children}
    </button>
  );
}

/** A rough look at the banner: words on the plain colour, picture on the right. */
function Preview({ b, siteUrl, small }: { b: BannerDraft; siteUrl: string; small?: boolean }) {
  const img = assetUrl(b.image_url, siteUrl);
  const bg = /^#[0-9a-fA-F]{6}$/.test(b.ground) ? b.ground : '#E9DCCB';
  return (
    <div
      className={`relative flex shrink-0 overflow-hidden rounded-chip border border-line ${small ? 'h-14 w-24' : 'aspect-[16/6] w-full'}`}
      style={{ backgroundColor: bg }}
    >
      <div className={`z-10 flex w-1/2 flex-col justify-center ${small ? 'p-1' : 'p-4'}`}>
        <div className={`font-display leading-tight text-ink ${small ? 'truncate text-[8px]' : 'text-base'}`}>{b.title || 'Title'}</div>
        {!small && b.body && <div className="mt-1 text-xs text-ink-muted">{b.body}</div>}
        {!small && b.cta_label && <span className="mt-2 inline-block w-fit rounded-pill bg-ink px-3 py-1 text-[11px] text-paper">{b.cta_label}</span>}
      </div>
      {img ? (
        <img src={img} alt="" className="absolute inset-y-0 right-0 h-full w-3/5 object-cover" loading="lazy" />
      ) : (
        <span className="absolute inset-y-0 right-0 grid w-3/5 place-items-center text-[10px] text-ink-faint">{small ? '' : 'No picture'}</span>
      )}
    </div>
  );
}
