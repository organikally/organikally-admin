/** The server takes this many records in one bulk action. */
export const BULK_LIMIT = 50;

export interface BulkResult {
  done: number;
  failed: number;
  results: { id: string; ok: boolean; error: string | null }[];
}

/** One line for each record that could not be done, with the name staff know it by. */
export function bulkProblems(result: BulkResult, nameOf: (id: string) => string): string[] {
  return result.results.filter((r) => !r.ok).map((r) => `${nameOf(r.id)}: ${r.error ?? 'not done'}`);
}
