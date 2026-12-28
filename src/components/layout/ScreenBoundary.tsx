import { Component } from 'react';
import type { ReactNode } from 'react';
import { ErrorState } from '@/components/ui/primitives';

const RELOADED_AT = 'organikaly.admin.reloadedAt';

/** After a new release the old screen files are gone, so a tab left open cannot load them. */
export const isMissingScreen = (e: unknown): boolean =>
  /dynamically imported module|importing a module script failed|unable to preload css/i.test(
    e instanceof Error ? e.message : '',
  );

/**
 * One broken screen does not blank the whole portal. A screen missing because of a new release
 * reloads the page by itself, at most once a minute. `screen` is the address: moving on clears it.
 */
export class ScreenBoundary extends Component<{ screen: string; children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown) {
    if (!isMissingScreen(error)) return;
    try {
      const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    } catch {
      return; // no storage: we could not tell a first reload from an endless one
    }
    window.location.reload();
  }

  componentDidUpdate(prev: { screen: string }) {
    if (prev.screen !== this.props.screen && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <ErrorState
        message={
          isMissingScreen(this.state.error)
            ? 'The portal has been updated. Reload to get the new version.'
            : 'This screen ran into a problem. The rest of the portal still works.'
        }
        onRetry={() => window.location.reload()}
      />
    );
  }
}
