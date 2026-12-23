import type { ReactNode } from 'react';
import clsx from 'clsx';
import { dateTime } from '@/lib/format';

export interface TimelineItem {
  key: string;
  at: string | null | undefined;
  title: ReactNode;
  detail?: ReactNode;
  /** Dot colour. */
  tone?: 'default' | 'success' | 'danger' | 'warning' | 'info';
}

const DOT: Record<NonNullable<TimelineItem['tone']>, string> = {
  default: 'bg-gold-ink',
  success: 'bg-success',
  danger: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-info',
};

/** A vertical list of dated events, oldest first. Long text wraps instead of stretching the page. */
export function Timeline({ items, empty = 'Nothing yet.' }: { items: TimelineItem[]; empty?: string }) {
  if (items.length === 0) return <p className="text-sm text-ink-faint">{empty}</p>;
  return (
    <ol>
      {items.map((it, i) => (
        <li key={it.key} className="flex gap-3">
          <div className="flex flex-col items-center">
            <span className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', DOT[it.tone ?? 'default'])} />
            {i < items.length - 1 && <span className="mt-0.5 w-px flex-1 bg-line" />}
          </div>
          <div className="min-w-0 pb-3">
            <div className="break-words text-sm font-medium text-ink">{it.title}</div>
            <div className="text-xs text-ink-faint tnum">{dateTime(it.at)}</div>
            {it.detail && <div className="mt-0.5 break-words text-xs text-ink-muted">{it.detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}
