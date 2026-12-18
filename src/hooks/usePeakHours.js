import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchPeakHours } from '../api/peakHours';

const PEAK_STALE_TIME_MS = 5 * 60 * 1000;

/**
 * Fetches weekday x hour-of-day peak activity data on demand (when applied params change).
 * - No polling (`refetchInterval: false`)
 * - 5 minute `staleTime`
 * - Retains previous data (`keepPreviousData`)
 */
export function usePeakHours(appliedParams) {
  const params = appliedParams || {};
  const enabled = Boolean(params.from && params.to);

  const clientKey = Array.isArray(params.clients)
    ? params.clients.slice().sort().join(',')
    : '';
  const roleKey = Array.isArray(params.roles)
    ? params.roles.slice().sort().join(',')
    : '';

  const query = useQuery({
    queryKey: [
      'peak-hours',
      params.from || '',
      params.to || '',
      clientKey,
      roleKey,
      params.timezone || 'UTC',
      params.maxHoursPerSession || 12,
    ],
    queryFn: ({ signal }) => fetchPeakHours(params, { signal: signal }),
    enabled: enabled,
    staleTime: PEAK_STALE_TIME_MS,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  return {
    data: query.data || null,
    hasData: Boolean(query.data),
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    dataUpdatedAt: query.dataUpdatedAt,
    refetch: query.refetch,
  };
}
