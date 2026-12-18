/**
 * Time parsing and formatting helpers for session records.
 * Handles ISO strings, epoch millis (number or numeric string), {"$date": ...}, and "0" sentinels.
 */

export function parseIsoOrNull(v) {
  if (v === null || v === undefined || v === '' || v === 0 || v === '0') {
    return null;
  }

  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null : new Date(v.getTime());
  }

  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v <= 0) {
      return null;
    }
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  if (typeof v === 'object') {
    if (Object.prototype.hasOwnProperty.call(v, '$date')) {
      return parseIsoOrNull(v.$date);
    }
    if (Object.prototype.hasOwnProperty.call(v, '$numberLong')) {
      return parseIsoOrNull(v.$numberLong);
    }
    return null;
  }

  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (
      trimmed === '' ||
      trimmed === '0' ||
      trimmed.toLowerCase() === 'null' ||
      trimmed.toLowerCase() === 'undefined'
    ) {
      return null;
    }

    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const numeric = Number(trimmed);
      if (!Number.isFinite(numeric) || numeric <= 0) {
        return null;
      }
      const d = new Date(numeric);
      return Number.isNaN(d.getTime()) ? null : d;
    }

    const parsedMs = Date.parse(trimmed);
    if (Number.isNaN(parsedMs)) {
      return null;
    }
    return new Date(parsedMs);
  }

  return null;
}

export function toTimestampMs(v) {
  const d = parseIsoOrNull(v);
  return d ? d.getTime() : null;
}

export function formatRelativeTime(value, nowValue) {
  const target = parseIsoOrNull(value);
  if (!target) {
    return '—';
  }
  const nowDate = parseIsoOrNull(nowValue) || new Date();
  const diffMs = Math.max(0, nowDate.getTime() - target.getTime());
  const totalMinutes = Math.floor(diffMs / 60000);

  if (totalMinutes < 1) {
    return 'just now';
  }
  if (totalMinutes < 60) {
    return totalMinutes + ' min ago';
  }
  const hours = Math.floor(totalMinutes / 60);
  const remMin = totalMinutes % 60;
  if (hours < 24) {
    return remMin > 0 ? hours + 'h ' + remMin + 'm ago' : hours + 'h ago';
  }
  const days = Math.floor(hours / 24);
  return days + 'd ago';
}

function pad2(num) {
  return num < 10 ? '0' + String(num) : String(num);
}

export function formatTimestamp(value) {
  const d = parseIsoOrNull(value);
  if (!d) {
    return '—';
  }
  const year = d.getFullYear();
  const month = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  const hours = pad2(d.getHours());
  const minutes = pad2(d.getMinutes());
  const seconds = pad2(d.getSeconds());
  return year + '-' + month + '-' + day + ' ' + hours + ':' + minutes + ':' + seconds;
}

export function formatClockTime(value) {
  const d = parseIsoOrNull(value);
  if (!d) {
    return '--:--:--';
  }
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

export const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

/**
 * Shared hours formatter (e.g. "1,234.5 h").
 */
export function formatHours(value) {
  if (value === null || value === undefined || value === '') {
    return '0.0 h';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '0.0 h';
  }
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }) + ' h';
}

export function formatInteger(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '0';
  }
  return Math.round(num).toLocaleString('en-US');
}

export function formatPercentChange(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '—';
  }
  const num = Number(value);
  const sign = num > 0 ? '+' : '';
  return sign + num.toFixed(1) + '%';
}

export function formatIsoDateInput(value) {
  const d = parseIsoOrNull(value);
  if (!d) {
    return '';
  }
  return (
    d.getUTCFullYear() +
    '-' +
    pad2(d.getUTCMonth() + 1) +
    '-' +
    pad2(d.getUTCDate())
  );
}

/**
 * Computes bucket label from an ISO/Date timestamp using `fyStartMonth` (1..12)
 * and `labelStyle` ('start' | 'end', default 'start') in UTC:
 * - month: "2026-10"
 * - quarter: "2026-Q3"
 * - half: "2026-H2"
 */
export function getFiscalPeriodLabel(dateValue, period, fyStartMonth, labelStyle) {
  const d = parseIsoOrNull(dateValue);
  if (!d) {
    return '';
  }
  const mode = period || 'quarter';
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;

  if (mode === 'month') {
    return String(year) + '-' + pad2(month);
  }

  const startMonth =
    typeof fyStartMonth === 'number' && fyStartMonth >= 1 && fyStartMonth <= 12
      ? Math.floor(fyStartMonth)
      : 1;
  const style = labelStyle === 'end' ? 'end' : 'start';

  let fyYear = year;
  if (startMonth > 1) {
    if (style === 'end') {
      fyYear = month >= startMonth ? year + 1 : year;
    } else {
      fyYear = month >= startMonth ? year : year - 1;
    }
  }

  const offset = (month - startMonth + 12) % 12;

  if (mode === 'quarter') {
    const q = Math.floor(offset / 3) + 1;
    return String(fyYear) + '-Q' + String(q);
  }

  if (mode === 'half') {
    const h = Math.floor(offset / 6) + 1;
    return String(fyYear) + '-H' + String(h);
  }

  return String(year) + '-' + pad2(month);
}

function addUtcMonths(year, month1Based, deltaMonths) {
  const totalMonths = year * 12 + (month1Based - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

function utcMonthStartDateStr(year, month1Based) {
  return String(year) + '-' + pad2(month1Based) + '-01';
}

function utcMonthEndInclusiveDateStr(year, month1Based) {
  const d = new Date(Date.UTC(year, month1Based, 0));
  return formatIsoDateInput(d);
}

/**
 * Resolves YYYY-MM-DD `from` and `to` (inclusive UI dates) for date-range presets
 * honoring `fyStartMonth` (1..12).
 */
export function getDateRangePreset(presetKey, fyStartMonth, referenceDate) {
  const ref = parseIsoOrNull(referenceDate) || new Date();
  const curYear = ref.getUTCFullYear();
  const curMonth = ref.getUTCMonth() + 1;
  const startMonth =
    typeof fyStartMonth === 'number' && fyStartMonth >= 1 && fyStartMonth <= 12
      ? Math.floor(fyStartMonth)
      : 1;

  const fyStartYear = curMonth >= startMonth ? curYear : curYear - 1;
  const offset = (curMonth - startMonth + 12) % 12;

  if (presetKey === 'this_quarter' || presetKey === 'last_quarter') {
    const qIndex = Math.floor(offset / 3);
    const targetQStartOffset =
      presetKey === 'this_quarter' ? qIndex * 3 : (qIndex - 1) * 3;
    const startYm = addUtcMonths(fyStartYear, startMonth, targetQStartOffset);
    const endYm = addUtcMonths(startYm.year, startYm.month, 2);
    return {
      from: utcMonthStartDateStr(startYm.year, startYm.month),
      to: utcMonthEndInclusiveDateStr(endYm.year, endYm.month),
    };
  }

  if (presetKey === 'this_half' || presetKey === 'last_half') {
    const hIndex = Math.floor(offset / 6);
    const targetHStartOffset =
      presetKey === 'this_half' ? hIndex * 6 : (hIndex - 1) * 6;
    const startYm = addUtcMonths(fyStartYear, startMonth, targetHStartOffset);
    const endYm = addUtcMonths(startYm.year, startYm.month, 5);
    return {
      from: utcMonthStartDateStr(startYm.year, startYm.month),
      to: utcMonthEndInclusiveDateStr(endYm.year, endYm.month),
    };
  }

  if (presetKey === 'ytd') {
    return {
      from: utcMonthStartDateStr(fyStartYear, startMonth),
      to: formatIsoDateInput(ref),
    };
  }

  if (presetKey === 'last_12_months') {
    const startYm = addUtcMonths(curYear, curMonth, -11);
    return {
      from: utcMonthStartDateStr(startYm.year, startYm.month),
      to: formatIsoDateInput(ref),
    };
  }

  // Fallback: this quarter
  return getDateRangePreset('this_quarter', startMonth, ref);
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAY_FULL_LABELS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/**
 * Formats ISO weekday (1=Mon..7=Sun) to short ("Mon") or full ("Monday") label.
 */
export function formatWeekdayLabel(weekday, full) {
  const num = Number(weekday);
  if (!Number.isFinite(num) || num < 1 || num > 7) {
    return '—';
  }
  const idx = Math.floor(num) - 1;
  return full ? WEEKDAY_FULL_LABELS[idx] : WEEKDAY_LABELS[idx];
}

/**
 * Formats hour 0..23 as a range label, e.g. 14 -> "14:00-15:00".
 */
export function formatHourRange(hour) {
  const h = Number(hour);
  if (!Number.isFinite(h) || h < 0 || h > 23) {
    return '—';
  }
  const start = Math.floor(h);
  const end = (start + 1) % 24;
  return pad2(start) + ':00-' + pad2(end) + ':00';
}

export function getBrowserTimezone() {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
      const resolved = Intl.DateTimeFormat().resolvedOptions();
      if (resolved && resolved.timeZone) {
        return resolved.timeZone;
      }
    }
  } catch (_err) {
    // Fall back to UTC
  }
  return 'UTC';
}

export function formatTimezoneLabel(tz) {
  const zone = tz && String(tz).trim() ? String(tz).trim() : 'UTC';
  if (zone === 'UTC') {
    return 'UTC (Coordinated Universal Time)';
  }
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      timeZoneName: 'shortOffset',
    }).formatToParts(now);
    let offsetPart = '';
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i].type === 'timeZoneName') {
        offsetPart = parts[i].value;
        break;
      }
    }
    return offsetPart ? zone + ' (' + offsetPart + ')' : zone;
  } catch (_err) {
    return zone;
  }
}

export function getRollingDaysPreset(days, referenceDate) {
  const ref = parseIsoOrNull(referenceDate) || new Date();
  const count = typeof days === 'number' && days > 0 ? Math.floor(days) : 30;
  const endMs = ref.getTime();
  const startDate = new Date(endMs - (count - 1) * 86400000);
  return {
    from: formatIsoDateInput(startDate),
    to: formatIsoDateInput(ref),
  };
}


