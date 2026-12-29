import { Button, Spinner } from '@/components/ui/primitives';
import { Notice } from '@/components/store/ConfirmDialog';

/** The bottom of every tab: what is unsaved, what the server said, and the save button. */
export function SaveBar({
  dirty,
  saving,
  error,
  problem,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  error?: string | null;
  /** Something to fix before it can be saved. */
  problem?: string;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="mt-4 space-y-2">
      {error && <Notice tone="danger">{error}</Notice>}
      {problem && dirty && <Notice>{problem}</Notice>}
      {dirty && !problem && !error && <Notice>You have unsaved changes on this tab.</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!dirty || saving || !!problem} onClick={onSave}>
          {saving && <Spinner className="text-ink" />}
          Save this tab
        </Button>
        <Button variant="ghost" disabled={!dirty || saving} onClick={onDiscard}>
          Undo my changes
        </Button>
      </div>
    </div>
  );
}
