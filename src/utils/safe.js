/**
 * Safe property access without optional chaining (?.) or nullish coalescing (??).
 * Keeps build output compatible with older browser targets.
 */

export function safeGet(obj, key, fallback) {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return fallback;
  }
  const value = obj[key];
  return value === undefined || value === null ? fallback : value;
}

/**
 * Normalizes backend string fields where "0", null, undefined, or "" mean "not set".
 */
export function cleanField(value, fallback) {
  const defaultVal = fallback === undefined ? '' : fallback;
  if (value === null || value === undefined) {
    return defaultVal;
  }
  const str = String(value).trim();
  if (str === '' || str === '0') {
    return defaultVal;
  }
  return str;
}
