import { Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardHeader, Field } from '@/components/ui/primitives';
import { Notice } from '@/components/store/ConfirmDialog';
import { areaSentence, buildAreas, EMPTY_AREA, MAX_AREAS } from '@/lib/deliveryAreas';
import type { AreaRow } from '@/lib/deliveryAreas';

/**
 * Different delivery fee and wording for different parts of the country. It never changes which
 * pincodes can order: that stays in "Pincode serviceability".
 */
export function DeliveryAreasCard({
  rows,
  onChange,
  problems,
  storeFreePaise,
}: {
  rows: AreaRow[];
  onChange: (rows: AreaRow[]) => void;
  problems: string[];
  storeFreePaise: number;
}) {
  const set = (i: number, patch: Partial<AreaRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card className="xl:col-span-2">
      <CardHeader
        title="Delivery areas"
        subtitle="A different fee, free-delivery amount and delivery time for some pincodes"
        action={
          <Button variant="secondary" disabled={rows.length >= MAX_AREAS} onClick={() => onChange([...rows, { ...EMPTY_AREA }])}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add area
          </Button>
        }
      />
      <p className="mb-3 text-xs text-ink-faint">
        A pincode that starts with one of an area's numbers gets that area's fee. If two areas match, the longer number wins (1100 beats 110). A pincode that matches no area uses the store-wide fee above. Areas never decide who can order.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-faint">No areas. Everyone pays the store-wide fee.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r, i) => {
            const one = buildAreas([r]);
            const input = one.problems.length === 0 ? one.areas[0] : undefined;
            return (
              <li key={i} className="rounded-chip border border-line p-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Area name" required hint="Up to 40 characters">
                    <input className="input" value={r.name} maxLength={40} onChange={(e) => set(i, { name: e.target.value })} placeholder="Delhi NCR" />
                  </Field>
                  <Field label="Pincodes start with" required hint="Separate with commas: 110, 201">
                    <input className="input tnum" value={r.prefixes} onChange={(e) => set(i, { prefixes: e.target.value })} placeholder="110, 201" />
                  </Field>
                  <Field label="Delivery fee (₹)" hint="0 = free">
                    <input className="input tnum" inputMode="decimal" value={r.flat_fee} onChange={(e) => set(i, { flat_fee: e.target.value })} />
                  </Field>
                  <Field label="Free above (₹)" hint="Blank = the store-wide amount. 0 = always free">
                    <input className="input tnum" inputMode="decimal" value={r.free_threshold} onChange={(e) => set(i, { free_threshold: e.target.value })} />
                  </Field>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Field label="Delivery time shown to shoppers" hint="For example 2 to 3 days. Optional, up to 60 characters.">
                      <input className="input" value={r.transit} maxLength={60} onChange={(e) => set(i, { transit: e.target.value })} />
                    </Field>
                  </div>
                  <div className="flex items-end">
                    <Button variant="ghost" className="h-10 text-danger" onClick={() => onChange(rows.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      Remove
                    </Button>
                  </div>
                </div>
                {input && <p className="mt-2 text-xs text-ink-muted">Shoppers will see: {areaSentence(input, storeFreePaise)}.</p>}
              </li>
            );
          })}
        </ul>
      )}
      {problems.length > 0 && (
        <Notice tone="danger" className="mt-3">
          <ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </Notice>
      )}
    </Card>
  );
}
