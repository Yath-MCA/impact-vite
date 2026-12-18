import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchActivityReport } from '../api/reports';

const REPORT_STALE_TIME_MS = 5 * 60 * 1000;

/**
 * Fetches aggregated activity report data on demand (when applied params change or Retry is clicked).
 * - No polling (`refetchInterval: false`)
 * - 5 minute `staleTime`
 * - Retains previous data (`keepPreviousData`) while loading updated filters
 */
export function useReport(appliedParams) {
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
      'activity-report',
      params.period || 'quarter',
      params.from || '',
      params.to || '',
      clientKey,
      roleKey,
      params.fyStartMonth || 1,
      params.labelStyle || 'start',
      params.timezone || 'UTC',
      params.maxHoursPerSession || 12,
    ],
    queryFn: ({ signal }) => fetchActivityReport(params, { signal: signal }),
    enabled: enabled,
    staleTime: REPORT_STALE_TIME_MS,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  return {
    report: query.data || null,
    hasData: Boolean(query.data),
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    dataUpdatedAt: query.dataUpdatedAt,
    refetch: query.refetch,
  };
}
