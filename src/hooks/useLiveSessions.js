import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchSessions } from '../api/dashboard';

export const REFRESH_INTERVAL_OPTIONS = [
  { label: 'Off', value: 0 },
  { label: '10s', value: 10000 },
  { label: '30s', value: 30000 },
  { label: '60s', value: 60000 },
];

export const DEFAULT_REFRESH_INTERVAL_MS = 30000;

function readDocumentHidden() {
  if (typeof document === 'undefined') {
    return false;
  }
  return Boolean(document.hidden);
}

/**
 * Fetches live session records via React Query.
 * - Polls at `refreshIntervalMs` (default 30s) when enabled
 * - Automatically pauses polling when `document.hidden` is true
 * - Retains previous good data (`keepPreviousData`) on refetch / error
 */
export function useLiveSessions(refreshIntervalMs) {
  const intervalMs =
    typeof refreshIntervalMs === 'number' && Number.isFinite(refreshIntervalMs)
      ? refreshIntervalMs
      : DEFAULT_REFRESH_INTERVAL_MS;

  const [isDocumentHidden, setIsDocumentHidden] = useState(readDocumentHidden);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return undefined;
    }
    const handleVisibilityChange = () => {
      setIsDocumentHidden(Boolean(document.hidden));
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const effectiveInterval = !isDocumentHidden && intervalMs > 0 ? intervalMs : false;

  const query = useQuery({
    queryKey: ['live-sessions'],
    queryFn: ({ signal }) => fetchSessions({ signal: signal }),
    placeholderData: keepPreviousData,
    refetchInterval: effectiveInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });

  return {
    records: Array.isArray(query.data) ? query.data : [],
    hasData: Array.isArray(query.data),
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    dataUpdatedAt: query.dataUpdatedAt,
    refetch: query.refetch,
    isDocumentHidden: isDocumentHidden,
  };
}
