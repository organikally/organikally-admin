import { useQuery } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';
import { useAuth } from '@/auth/AuthContext';

const POLL_MS = 60_000;

/**
 * The whole needs-attention queue. One query feeds the sidebar count and the
 * queue screen, so they never disagree. The queue is read-only on the server and
 * rebuilt on every call, so the poll is slow (once a minute) and stops in
 * background tabs.
 */
export function useAttentionQueue(enabled = true) {
  const { can } = useAuth();
  const allowed = enabled && can('store_orders_manage');
  return useQuery({
    queryKey: ['store', 'attention'],
    queryFn: () => storeApi.attention.list(),
    enabled: allowed,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    staleTime: 20_000,
  });
}
