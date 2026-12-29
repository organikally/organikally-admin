import { useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { TabBar } from '@/components/ui/TabBar';
import { NewslettersTab } from '@/components/marketing/NewslettersTab';
import { CartReminderTab, EmailWordingTab, TrackingTab } from '@/components/marketing/SettingsTabs';

type Tab = 'newsletters' | 'cart' | 'wording' | 'tracking';
const TABS: { key: Tab; label: string }[] = [
  { key: 'newsletters', label: 'Newsletters' },
  { key: 'cart', label: 'Cart reminder' },
  { key: 'wording', label: 'Email wording' },
  { key: 'tracking', label: 'Visitor tracking' },
];

export function StoreMarketingPage() {
  const [tab, setTab] = useState<Tab>('newsletters');
  return (
    <div>
      <PageHeader
        title="Marketing"
        description="Emails to customers who agreed to hear from you, the wording of order emails, and visitor counting on the website. Every email has an unsubscribe link."
      />
      <TabBar tabs={TABS} value={tab} onChange={setTab} label="Marketing parts" />
      {tab === 'newsletters' && <NewslettersTab />}
      {tab === 'cart' && <CartReminderTab />}
      {tab === 'wording' && <EmailWordingTab />}
      {tab === 'tracking' && <TrackingTab />}
    </div>
  );
}
