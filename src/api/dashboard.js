import { apiService, API_ENDPOINTS } from '../middleware/providers/apiService';

/**
 * Normalizes the raw `getdocs` API response into an array of session records.
 *
 * TODO: Verify the exact `getdocs` response wrapper returned by your Java backend
 * for the Live Activity Dashboard context (e.g. direct array vs `{ data: [...] }`
 * vs `{ records: [...] }` or JSON-encoded string inside `data`).
 */
export function normalizeResponse(raw) {
  if (!raw) {
    return [];
  }

  if (Array.isArray(raw)) {
    return raw;
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return normalizeResponse(parsed);
    } catch (_err) {
      return [];
    }
  }

  if (typeof raw === 'object') {
    if (typeof raw.data === 'string') {
      try {
        const parsedData = JSON.parse(raw.data);
        if (Array.isArray(parsedData)) {
          return parsedData;
        }
      } catch (_err) {
        // Fall through to object property inspection.
      }
    }

    const candidateKeys = ['data', 'records', 'rows', 'results', 'items', 'list'];
    for (let i = 0; i < candidateKeys.length; i += 1) {
      const key = candidateKeys[i];
      if (Array.isArray(raw[key])) {
        return raw[key];
      }
    }

    const keys = Object.keys(raw);
    for (let j = 0; j < keys.length; j += 1) {
      const prop = raw[keys[j]];
      if (Array.isArray(prop)) {
        return prop;
      }
    }
  }

  return [];
}

/**
 * Fetches all open session records for the current context from the `getdocs` REST API.
 * Reuses the existing `apiService` HTTP client and auth headers (`appkey`, `apikey`).
 *
 * Uses `docstatus: "1"` + `session_end_time: "0"` (matching LinkSessionCore's active-row
 * index) without legacy's 30-minute cutoff so Idle and Stale (> 60m) sessions are returned.
 *
 * TODO: Adjust `payload` (`tbl`, `find`, `sort`, `length`) if your `getdocs` endpoint
 * requires client scoping or different field names in your environment.
 */
export async function fetchSessions(options) {
  const opts = options || {};
  const payload = opts.params || {
    tbl: 'linksharing',
    find: {
      docstatus: '1',
      session_end_time: '0',
    },
    sort: {
      time_c: -1,
    },
    length: 5000,
  };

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

  const response = await apiService.makeRequest(API_ENDPOINTS.GET_DOCS, payload, requestOptions);
  return normalizeResponse(response);
}
