import { apiService, API_ENDPOINTS } from '../middleware/providers/apiService';

function toArray(val) {
  return Array.isArray(val) ? val : [];
}

function normalizeTotals(rawTotals) {
  if (!rawTotals || typeof rawTotals !== 'object' || Array.isArray(rawTotals)) {
    return null;
  }
  return {
    users: Number(rawTotals.users) || 0,
    sessions: Number(rawTotals.sessions) || 0,
    docs: Number(rawTotals.docs) || 0,
    hours: Number(rawTotals.hours) || 0,
  };
}

/**
 * Normalizes the `/dashboard/report` backend response into a consistent contract.
 */
export function normalizeReportResponse(raw) {
  let payload = raw;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch (_err) {
      payload = null;
    }
  }

  if (!payload || typeof payload !== 'object') {
    return {
      period: 'quarter',
      from: '',
      to: '',
      timezone: 'UTC',
      labelStyle: 'start',
      maxHoursPerSession: 12,
      generatedAt: '',
      totals: null,
      buckets: [],
      byClient: [],
      byRole: [],
      byClientRole: [],
    };
  }

  const root =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? payload.data
      : payload;

  return {
    period: root.period || 'quarter',
    from: root.from || '',
    to: root.to || '',
    timezone: root.timezone || 'UTC',
    labelStyle: root.labelStyle || 'start',
    maxHoursPerSession:
      root.maxHoursPerSession !== undefined ? Number(root.maxHoursPerSession) : 12,
    generatedAt: root.generatedAt || '',
    totals: normalizeTotals(root.totals),
    buckets: toArray(root.buckets),
    byClient: toArray(root.byClient),
    byRole: toArray(root.byRole),
    byClientRole: toArray(root.byClientRole),
  };
}

/**
 * Fetches aggregated active-hours report data from `POST /dashboard/report`.
 * Reuses `apiService` HTTP client and `appkey` / `apikey` auth headers.
 */
export async function fetchActivityReport(params, options) {
  const opts = options || {};
  const queryParams = params || {};

  const requestBody = {
    period: queryParams.period || 'quarter',
    from: queryParams.from || '',
    to: queryParams.to || '',
    fyStartMonth:
      queryParams.fyStartMonth !== undefined ? Number(queryParams.fyStartMonth) : 1,
    labelStyle: queryParams.labelStyle === 'end' ? 'end' : 'start',
  };

  if (queryParams.timezone) {
    requestBody.timezone = queryParams.timezone;
  }
  if (queryParams.maxHoursPerSession !== undefined) {
    requestBody.maxHoursPerSession = Number(queryParams.maxHoursPerSession);
  }

  if (Array.isArray(queryParams.clients) && queryParams.clients.length > 0) {
    requestBody.client = queryParams.clients.join(',');
  } else if (typeof queryParams.client === 'string' && queryParams.client.trim() !== '') {
    requestBody.client = queryParams.client.trim();
  }

  if (Array.isArray(queryParams.roles) && queryParams.roles.length > 0) {
    requestBody.rolename = queryParams.roles.join(',');
  } else if (typeof queryParams.rolename === 'string' && queryParams.rolename.trim() !== '') {
    requestBody.rolename = queryParams.rolename.trim();
  }

  let storedApiKey = '';
  try {
    if (typeof localStorage !== 'undefined') {
      storedApiKey = localStorage.getItem('xmleditor:apikey') || '';
    }
  } catch (_err) {
    storedApiKey = '';
  }

  const requestOptions = {};
  if (opts.signal) {
    requestOptions.signal = opts.signal;
  }
  if (storedApiKey) {
    requestOptions.headers = { apikey: storedApiKey };
  }

  const response = await apiService.makeRequest(
    API_ENDPOINTS.DASHBOARD_REPORT,
    requestBody,
    requestOptions
  );
  return normalizeReportResponse(response);
}
