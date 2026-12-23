// Opening a signed invoice link (COMMERCE_API 1.7). The link needs no login header
// and lasts about 10 minutes, so a fresh one is fetched on every click. Browsers
// (Safari and phones above all) block a tab opened after an await, so the tab is
// opened first, empty, and pointed at the link when it arrives.

export function isSafeHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface OpenResult {
  url: string;
  /** False when the browser refused the new tab: show the link instead. */
  opened: boolean;
}

export async function openFreshLink(getUrl: () => Promise<string>): Promise<OpenResult> {
  const tab = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  let url: string;
  try {
    url = await getUrl();
    if (!isSafeHttpUrl(url)) throw new Error('The server sent a link that cannot be opened.');
  } catch (e) {
    tab?.close();
    throw e;
  }
  if (!tab) return { url, opened: false };
  try {
    tab.opener = null;
  } catch {
    /* ignore */
  }
  tab.location.href = url;
  return { url, opened: true };
}
