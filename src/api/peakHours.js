import { apiService, API_ENDPOINTS } from '../middleware/providers/apiService';

function toArray(val) {
  return Array.isArray(val) ? val : [];
}

function normalizeDayCounts(rawCounts) {
  const result = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  if (!rawCounts || typeof rawCounts !== 'object') {
    return result;
  }
  for (let w = 1; w <= 7; w += 1) {
    const val = rawCounts[String(w)] !== undefined ? rawCounts[String(w)] : rawCounts[w];
    const num = Number(val);
    result[w] = Number.isFinite(num) && num >= 0 ? num : 0;
  }
  return result;
}

/**
 * Normalizes the `/dashboard/peak-hours` backend response.
 */
export function normalizePeakResponse(raw) {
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
      from: '',
      to: '',
      timezone: 'UTC',
      maxHoursPerSession: 12,
      generatedAt: '',
      dayCounts: normalizeDayCounts(null),
      cells: [],
      byHour: [],
      byWeekday: [],
      topSlots: [],
      quietSlots: [],
      clients: [],
      roles: [],
    };
  }

  const root =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? payload.data
      : payload;

  return {
    from: root.from || '',
    to: root.to || '',
    timezone: root.timezone || 'UTC',
    maxHoursPerSession:
      root.maxHoursPerSession !== undefined ? Number(root.maxHoursPerSession) : 12,
    generatedAt: root.generatedAt || '',
    dayCounts: normalizeDayCounts(root.dayCounts),
    cells: toArray(root.cells),
    byHour: toArray(root.byHour),
    byWeekday: toArray(root.byWeekday),
    topSlots: toArray(root.topSlots),
    quietSlots: toArray(root.quietSlots),
    clients: toArray(root.clients),
    roles: toArray(root.roles),
  };
}

/**
 * Fetches weekday x hour-of-day peak activity data from `/dashboard/peak-hours`.
 * Reuses `apiService` HTTP client and `appkey` / `apikey` auth headers.
 */
export async function fetchPeakHours(params, options) {
  const opts = options || {};
  const queryParams = params || {};

  const requestBody = {
    from: queryParams.from || '',
    to: queryParams.to || '',
    timezone: queryParams.timezone || 'UTC',
    maxHoursPerSession:
      queryParams.maxHoursPerSession !== undefined
        ? Number(queryParams.maxHoursPerSession)
        : 12,
  };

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
    API_ENDPOINTS.DASHBOARD_PEAK_HOURS,
    requestBody,
    requestOptions
  );
  return normalizePeakResponse(response);
}
