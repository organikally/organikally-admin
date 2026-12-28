import { QueryClient } from '@tanstack/react-query';
import { HttpError } from '@/api/httpError';

/** "Not allowed", "not found" and the like stay the same however often they are asked. */
export function worthAnotherTry(failures: number, error: unknown): boolean {
  const refused = error instanceof HttpError && error.status >= 400 && error.status < 500;
  return !refused && failures < 1;
}

/** One for the whole portal, so signing out can empty it: the next person must not see the last one's data. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: worthAnotherTry,
      // Coming back to the tab brings the screen up to date, unless it was read just now.
      refetchOnWindowFocus: true,
      staleTime: 30_000,
    },
  },
});
