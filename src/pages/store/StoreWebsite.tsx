import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { storeApi } from '@/api/storeClient';
import { PageHeader } from '@/components/layout/PageHeader';
import { ErrorState, LoadingState } from '@/components/ui/primitives';
import { RecordHistory } from '@/components/audit/RecordHistory';
import { AppTab } from '@/components/website/AppTab';
import { BannersTab } from '@/components/website/BannersTab';
import { CategoriesTab, FaqsTab, HomeTab, LinksTab, StripTab } from '@/components/website/OtherTabs';
import type { AnnouncementDraft } from '@/components/website/OtherTabs';
import { SaveBar } from '@/components/website/SaveBar';
import { EMPTY_APP, appProblem, appToInput, toAppDraft } from '@/lib/appContent';
import type { AppDraft } from '@/lib/appContent';
import { errorMessage } from '@/lib/errors';
import { useFormDraft } from '@/lib/useFormDraft';
import { useToast } from '@/components/ui/Toast';
import {
  DEFAULT_SITE_URL,
  announcementsToInput,
  bannerProblem,
  bannersToInput,
  departmentsToInput,
  faqsToInput,
  linksToPatch,
  toAnnouncementDrafts,
  toBannerDrafts,
  toDepartmentDrafts,
  toFaqDrafts,
  toHomeDraft,
  toLinksDraft,
} from '@/lib/websiteContent';
import type { BannerDraft, DepartmentDraft, HomeDraft, LinksDraft } from '@/lib/websiteContent';
import type { Faq, WebsiteContent, WebsiteContentPatch } from '@/api/websiteTypes';

type TabKey = 'banners' | 'strip' | 'home' | 'categories' | 'faqs' | 'links' | 'app';
const TABS: { key: TabKey; label: string }[] = [
  { key: 'banners', label: 'Banners' },
  { key: 'strip', label: 'Top strip' },
  { key: 'home', label: 'Home page' },
  { key: 'categories', label: 'Categories' },
  { key: 'faqs', label: 'FAQs' },
  { key: 'links', label: 'Links & delivery' },
  { key: 'app', label: 'Phone app' },
];

const SITE_URL = (import.meta.env.VITE_STORE_URL as string | undefined)?.trim() || DEFAULT_SITE_URL;
const KEY = ['store', 'content'] as const;

const EMPTY_HOME: HomeDraft = {
  sections: {
    departments: true, starters: true, meal_tabs: true, snack_stall: true, household: true,
    stories: true, kitchen: true, family_film: true, delivery: true, club: true,
  },
  starters: [],
};
const EMPTY_LINKS: LinksDraft = {
  whatsapp_number: '', instagram: '', facebook: '', youtube: '', dispatch: '', transit: '', refund: '', closed_message: '',
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function StoreWebsitePage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>('banners');
  const [errors, setErrors] = useState<Partial<Record<TabKey, string>>>({});

  const query = useQuery({ queryKey: KEY, queryFn: storeApi.content.get });
  const cats = useQuery({ queryKey: ['store', 'categories'], queryFn: storeApi.categories, staleTime: 60_000 });
  const c = query.data;
  const key = c?.id ?? 'content';

  const [banners, setBanners, bannersSaved] = useFormDraft<WebsiteContent, BannerDraft[]>(key, c, (x) => toBannerDrafts(x.banners), []);
  const [strip, setStrip, stripSaved] = useFormDraft<WebsiteContent, AnnouncementDraft[]>(key, c, (x) => toAnnouncementDrafts(x.announcements), []);
  const [home, setHome, homeSaved] = useFormDraft<WebsiteContent, HomeDraft>(key, c, toHomeDraft, EMPTY_HOME);
  const [depts, setDepts, deptsSaved] = useFormDraft<WebsiteContent, DepartmentDraft[]>(key, c, (x) => toDepartmentDrafts(x.departments), []);
  const [faqs, setFaqs, faqsSaved] = useFormDraft<WebsiteContent, Faq[]>(key, c, (x) => toFaqDrafts(x.faqs), []);
  const [links, setLinks, linksSaved] = useFormDraft<WebsiteContent, LinksDraft>(key, c, toLinksDraft, EMPTY_LINKS);

  const [app, setApp, appSaved] = useFormDraft<WebsiteContent, AppDraft>(key, c, toAppDraft, EMPTY_APP);

  const dirty: Record<TabKey, boolean> = {
    banners: !!c && !same(banners, toBannerDrafts(c.banners)),
    strip: !!c && !same(strip, toAnnouncementDrafts(c.announcements)),
    home: !!c && !same(home, toHomeDraft(c)),
    categories: !!c && !same(depts, toDepartmentDrafts(c.departments)),
    faqs: !!c && !same(faqs, toFaqDrafts(c.faqs)),
    links: !!c && !same(links, toLinksDraft(c)),
    app: !!c && !same(app, toAppDraft(c)),
  };
  const anyDirty = Object.values(dirty).some(Boolean);
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  const save = useMutation({
    mutationFn: (v: { tab: TabKey; patch: WebsiteContentPatch }) => storeApi.content.update(v.patch),
  });

  /** Sends only this tab's parts. A problem found while building them is shown on the tab, not sent. */
  function saveTab(which: TabKey, build: (saved: WebsiteContent) => WebsiteContentPatch, done: () => void) {
    if (!c) return;
    let patch: WebsiteContentPatch;
    try {
      patch = build(c);
    } catch (e) {
      setErrors((x) => ({ ...x, [which]: errorMessage(e) }));
      return;
    }
    setErrors((x) => ({ ...x, [which]: undefined }));
    save.mutate(
      { tab: which, patch },
      {
        onSuccess: (res) => {
          done();
          qc.setQueryData(KEY, res);
          toast.success('Saved. The website updates within a few minutes.');
        },
        onError: (e) => {
          setErrors((x) => ({ ...x, [which]: errorMessage(e) }));
          toast.error(errorMessage(e));
        },
      },
    );
  }

  if (query.isLoading) return <LoadingState />;
  if (query.isError || !c) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;

  const saving = (t: TabKey) => save.isPending && save.variables?.tab === t;
  const bar = (t: TabKey, build: (saved: WebsiteContent) => WebsiteContentPatch, done: () => void, undo: () => void, problem?: string) => (
    <SaveBar
      dirty={dirty[t]}
      saving={saving(t)}
      error={errors[t]}
      problem={problem}
      onSave={() => saveTab(t, build, done)}
      onDiscard={() => { undo(); setErrors((x) => ({ ...x, [t]: undefined })); }}
    />
  );

  const bannerFix = banners.map(bannerProblem).find(Boolean);
  const stripFix = strip.some((a) => !a.text.trim()) ? 'Every message needs some text.' : undefined;
  const deptFix = depts.some((d) => !d.label.trim()) ? 'Every category needs a name to show.' : undefined;
  const faqFix = faqs.some((f) => f.q.trim().length < 3 || f.a.trim().length < 3) ? 'Every question and answer needs some text.' : undefined;
  const appFix = appProblem(app) || undefined;
  const linksFix = !links.dispatch.trim() || !links.transit.trim() || !links.refund.trim() ? 'Fill in all three delivery times.' : undefined;

  return (
    <div>
      <PageHeader
        title="Website"
        description="What customers see on the website and in the phone app: banners, the top strip, the home page, menus, questions, contact links, and the app's home screen and products. Each tab saves on its own."
      />

      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Website parts">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={clsx(
              'min-h-9 rounded-pill border px-3 text-xs font-medium',
              tab === t.key ? 'border-gold bg-gold/10 text-ink' : 'border-line text-ink-muted hover:bg-surface',
            )}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {dirty[t.key] && <span className="ml-1 text-warning" title="Unsaved changes">●</span>}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          {tab === 'banners' && (
            <>
              <BannersTab banners={banners} onChange={setBanners} siteUrl={SITE_URL} />
              {bar('banners', (s) => ({ banners: bannersToInput(banners, s.banners) }), bannersSaved, () => setBanners(toBannerDrafts(c.banners)), bannerFix)}
            </>
          )}
          {tab === 'strip' && (
            <>
              <StripTab items={strip} onChange={setStrip} />
              {bar('strip', () => ({ announcements: announcementsToInput(strip) }), stripSaved, () => setStrip(toAnnouncementDrafts(c.announcements)), stripFix)}
            </>
          )}
          {tab === 'home' && (
            <>
              <HomeTab draft={home} onChange={setHome} />
              {bar('home', () => ({ sections: home.sections, starters: home.starters }), homeSaved, () => setHome(toHomeDraft(c)))}
            </>
          )}
          {tab === 'categories' && (
            <>
              <CategoriesTab
                items={depts}
                savedNames={c.departments.map((d) => d.name)}
                inUse={cats.data?.items ?? []}
                inUseError={cats.isError ? errorMessage(cats.error) : undefined}
                onChange={setDepts}
                siteUrl={SITE_URL}
              />
              {bar('categories', () => ({ departments: departmentsToInput(depts) }), deptsSaved, () => setDepts(toDepartmentDrafts(c.departments)), deptFix)}
            </>
          )}
          {tab === 'faqs' && (
            <>
              <FaqsTab items={faqs} onChange={setFaqs} />
              {bar('faqs', () => ({ faqs: faqsToInput(faqs) }), faqsSaved, () => setFaqs(toFaqDrafts(c.faqs)), faqFix)}
            </>
          )}
          {tab === 'links' && (
            <>
              <LinksTab draft={links} onChange={setLinks} />
              {bar('links', () => linksToPatch(links), linksSaved, () => setLinks(toLinksDraft(c)), linksFix)}
            </>
          )}
          {tab === 'app' && (
            <>
              <AppTab draft={app} onChange={setApp} siteUrl={SITE_URL} categories={(cats.data?.items ?? []).map((x) => x.name).filter(Boolean)} />
              {bar('app', (s) => ({ app: appToInput(app, s.app) }), appSaved, () => setApp(toAppDraft(c)), appFix)}
            </>
          )}
        </div>
        <div>{c.id && <RecordHistory id={c.id} version={c.updated_at} />}</div>
      </div>
    </div>
  );
}
