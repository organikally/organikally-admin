import clsx from 'clsx';

/** A row of pill tabs that wraps on a phone. */
export function TabBar<K extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { key: K; label: string; dirty?: boolean }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          className={clsx(
            'min-h-9 rounded-pill border px-3 text-xs font-medium',
            value === t.key ? 'border-gold bg-gold/10 text-ink' : 'border-line text-ink-muted hover:bg-surface',
          )}
          onClick={() => onChange(t.key)}
        >
          {t.label}
          {t.dirty && <span className="ml-1 text-warning" title="Unsaved changes">●</span>}
        </button>
      ))}
    </div>
  );
}
