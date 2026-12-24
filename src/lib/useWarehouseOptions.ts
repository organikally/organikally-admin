import { useQuery } from '@tanstack/react-query';
import { storeApi } from '@/api/storeClient';

/** The store's warehouses, for a picker. */
export function useWarehouseOptions() {
  return useQuery({
    queryKey: ['store', 'warehouses', 'options'],
    queryFn: storeApi.warehouses,
    staleTime: 60_000,
  });
}
