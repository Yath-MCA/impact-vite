import { safeGet } from './safe';
import {
  formatHourRange,
  formatWeekdayLabel,
  parseIsoOrNull,
} from './time';

export const PEAK_METRICS = {
  AVG_USERS: 'avgUsers',
  PEAK_USERS: 'peakUsers',
  ACTIVE_HOURS: 'totalActiveHours',
};

function toNum(val, fallback) {
  const def = fallback === undefined ? 0 : fallback;
  if (val === null || val === undefined || val === '') {
    return def;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : def;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function getMetricValue(cell, metric) {
  if (!cell) {
    return 0;
  }
  if (metric === PEAK_METRICS.PEAK_USERS) {
    return toNum(safeGet(cell, 'peakUsers', 0), 0);
  }
  if (metric === PEAK_METRICS.ACTIVE_HOURS) {
    return toNum(safeGet(cell, 'totalActiveHours', 0), 0);
  }
  return toNum(safeGet(cell, 'avgUsers', 0), 0);
}

/**
 * Builds a complete 7 (Mon..Sun) x 24 (00..23) matrix from sparse `cells`.
 * Missing slots are filled with zeroes, intensity is normalized to [0, 1]
 * relative to `maxValue`, and the top 3 non-zero cells are flagged.
 */
export function fillHeatmapGrid(cells, metric) {
  const activeMetric = metric || PEAK_METRICS.AVG_USERS;
  const list = Array.isArray(cells) ? cells : [];

  const cellMap = {};
  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    const w = Math.floor(toNum(safeGet(raw, 'weekday', 0), 0));
    const h = Math.floor(toNum(safeGet(raw, 'hour', -1), -1));
    if (w < 1 || w > 7 || h < 0 || h > 23) {
      continue;
    }
    const key = String(w) + '_' + String(h);
    cellMap[key] = {
      weekday: w,
      hour: h,
      avgUsers: round2(toNum(safeGet(raw, 'avgUsers', 0), 0)),
      peakUsers: Math.round(toNum(safeGet(raw, 'peakUsers', 0), 0)),
      avgSessions: round2(toNum(safeGet(raw, 'avgSessions', 0), 0)),
      totalActiveHours: round2(toNum(safeGet(raw, 'totalActiveHours', 0), 0)),
    };
  }

  let maxValue = 0;
  const flatCells = [];

  for (let w = 1; w <= 7; w += 1) {
    for (let h = 0; h < 24; h += 1) {
      const key = String(w) + '_' + String(h);
      const base = cellMap[key] || {
        weekday: w,
        hour: h,
        avgUsers: 0,
        peakUsers: 0,
        avgSessions: 0,
        totalActiveHours: 0,
      };
      const value = getMetricValue(base, activeMetric);
      if (value > maxValue) {
        maxValue = value;
      }
      flatCells.push({
        ...base,
        key: key,
        weekdayLabel: formatWeekdayLabel(w, false),
        weekdayFull: formatWeekdayLabel(w, true),
        hourRange: formatHourRange(h),
        value: value,
        intensity: 0,
        isTop3: false,
        topRank: null,
      });
    }
  }

  // Compute normalized intensity in [0, 1]
  for (let j = 0; j < flatCells.length; j += 1) {
    const c = flatCells[j];
    c.intensity = maxValue > 0 && c.value > 0 ? round2(c.value / maxValue) : 0;
  }

  // Flag top 3 non-zero cells for the selected metric
  const ranked = flatCells
    .filter((c) => c.value > 0)
    .slice()
    .sort((a, b) => {
      if (b.value !== a.value) {
        return b.value - a.value;
      }
      if (b.peakUsers !== a.peakUsers) {
        return b.peakUsers - a.peakUsers;
      }
      return a.weekday - b.weekday || a.hour - b.hour;
    });

  const topKeys = {};
  for (let r = 0; r < Math.min(3, ranked.length); r += 1) {
    topKeys[ranked[r].key] = r + 1;
  }

  const rows = [];
  for (let w = 1; w <= 7; w += 1) {
    const rowCells = [];
    for (let h = 0; h < 24; h += 1) {
      const idx = (w - 1) * 24 + h;
      const cell = flatCells[idx];
      if (topKeys[cell.key]) {
        cell.isTop3 = true;
        cell.topRank = topKeys[cell.key];
      }
      rowCells.push(cell);
    }
    rows.push({
      weekday: w,
      weekdayLabel: formatWeekdayLabel(w, false),
      weekdayFull: formatWeekdayLabel(w, true),
      cells: rowCells,
    });
  }

  return {
    rows: rows,
    flatCells: flatCells,
    maxValue: round2(maxValue),
    minValue: 0,
    metric: activeMetric,
  };
}

/**
 * Builds ranked top slots from `topSlots` or `cells` (sorted by avgUsers desc).
 */
export function buildTopSlots(data, limit) {
  const cap = typeof limit === 'number' && limit > 0 ? limit : 10;
  const rawTop = safeGet(data, 'topSlots', null);
  const rawCells = safeGet(data, 'cells', null);
  const source =
    Array.isArray(rawTop) && rawTop.length > 0
      ? rawTop
      : Array.isArray(rawCells)
        ? rawCells
        : [];

  const normalized = source.map((s) => {
    const w = Math.floor(toNum(safeGet(s, 'weekday', 0), 0));
    const h = Math.floor(toNum(safeGet(s, 'hour', 0), 0));
    return {
      key: String(w) + '_' + String(h),
      weekday: w,
      weekdayLabel: formatWeekdayLabel(w, false),
      weekdayFull: formatWeekdayLabel(w, true),
      hour: h,
      hourRange: formatHourRange(h),
      avgUsers: round2(toNum(safeGet(s, 'avgUsers', 0), 0)),
      peakUsers: Math.round(toNum(safeGet(s, 'peakUsers', 0), 0)),
      avgSessions: round2(toNum(safeGet(s, 'avgSessions', 0), 0)),
      totalActiveHours: round2(toNum(safeGet(s, 'totalActiveHours', 0), 0)),
    };
  });

  normalized.sort((a, b) => {
    if (b.avgUsers !== a.avgUsers) {
      return b.avgUsers - a.avgUsers;
    }
    if (b.peakUsers !== a.peakUsers) {
      return b.peakUsers - a.peakUsers;
    }
    return a.weekday - b.weekday || a.hour - b.hour;
  });

  return normalized.slice(0, cap).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

/**
 * Computes the 4 Peak Hours KPIs:
 * 1. Busiest slot (weekday + hour range + avg users)
 * 2. Busiest weekday
 * 3. Quietest working-hours slot (09:00-18:00 across active weekdays, or quietSlots fallback)
 * 4. Overall peak users (value + when)
 */
export function computePeakKpis(data) {
  const cells = Array.isArray(safeGet(data, 'cells', null)) ? data.cells : [];
  const byWeekday = Array.isArray(safeGet(data, 'byWeekday', null)) ? data.byWeekday : [];
  const quietSlots = Array.isArray(safeGet(data, 'quietSlots', null)) ? data.quietSlots : [];

  if (cells.length === 0) {
    return {
      busiestSlot: null,
      busiestWeekday: null,
      quietestWorkingSlot: null,
      overallPeak: null,
    };
  }

  const topSlots = buildTopSlots(data, 1);
  const busiestSlot = topSlots.length > 0 ? topSlots[0] : null;

  // Busiest weekday by totalActiveHours (fallback to avgUsers)
  let busiestWeekday = null;
  if (byWeekday.length > 0) {
    const sortedDays = byWeekday.slice().sort((a, b) => {
      const diffHours =
        toNum(safeGet(b, 'totalActiveHours', 0), 0) -
        toNum(safeGet(a, 'totalActiveHours', 0), 0);
      if (diffHours !== 0) {
        return diffHours;
      }
      return toNum(safeGet(b, 'avgUsers', 0), 0) - toNum(safeGet(a, 'avgUsers', 0), 0);
    });
    const topDay = sortedDays[0];
    const w = Math.floor(toNum(safeGet(topDay, 'weekday', 0), 0));
    if (w >= 1 && w <= 7) {
      busiestWeekday = {
        weekday: w,
        weekdayLabel: formatWeekdayLabel(w, true),
        totalActiveHours: round2(toNum(safeGet(topDay, 'totalActiveHours', 0), 0)),
        avgUsers: round2(toNum(safeGet(topDay, 'avgUsers', 0), 0)),
      };
    }
  }

  // Overall peak users across all cells
  const byPeak = cells
    .map((c) => {
      const w = Math.floor(toNum(safeGet(c, 'weekday', 0), 0));
      const h = Math.floor(toNum(safeGet(c, 'hour', 0), 0));
      return {
        weekday: w,
        weekdayLabel: formatWeekdayLabel(w, false),
        hour: h,
        hourRange: formatHourRange(h),
        peakUsers: Math.round(toNum(safeGet(c, 'peakUsers', 0), 0)),
        avgUsers: round2(toNum(safeGet(c, 'avgUsers', 0), 0)),
      };
    })
    .sort((a, b) => {
      if (b.peakUsers !== a.peakUsers) {
        return b.peakUsers - a.peakUsers;
      }
      return b.avgUsers - a.avgUsers;
    });
  const overallPeak = byPeak.length > 0 ? byPeak[0] : null;

  // Quietest working-hours slot (Mon-Fri 09:00..17:59)
  const grid = fillHeatmapGrid(cells, PEAK_METRICS.AVG_USERS);
  const workingSlots = [];
  for (let w = 1; w <= 5; w += 1) {
    const dayRow = grid.rows[w - 1];
    for (let h = 9; h <= 17; h += 1) {
      workingSlots.push(dayRow.cells[h]);
    }
  }
  workingSlots.sort((a, b) => {
    if (a.avgUsers !== b.avgUsers) {
      return a.avgUsers - b.avgUsers;
    }
    return a.weekday - b.weekday || a.hour - b.hour;
  });

  let quietestWorkingSlot = workingSlots.length > 0 ? workingSlots[0] : null;
  if (!quietestWorkingSlot && quietSlots.length > 0) {
    const q0 = quietSlots[0];
    quietestWorkingSlot = {
      weekday: q0.weekday,
      weekdayLabel: formatWeekdayLabel(q0.weekday, false),
      hour: q0.hour,
      hourRange: formatHourRange(q0.hour),
      avgUsers: round2(toNum(safeGet(q0, 'avgUsers', 0), 0)),
    };
  }

  return {
    busiestSlot: busiestSlot,
    busiestWeekday: busiestWeekday,
    quietestWorkingSlot: quietestWorkingSlot,
    overallPeak: overallPeak,
  };
}

export function buildHourProfileSeries(data) {
  const rawByHour = Array.isArray(safeGet(data, 'byHour', null)) ? data.byHour : [];
  const byHourMap = {};
  for (let i = 0; i < rawByHour.length; i += 1) {
    const h = Math.floor(toNum(safeGet(rawByHour[i], 'hour', -1), -1));
    if (h >= 0 && h <= 23) {
      byHourMap[h] = rawByHour[i];
    }
  }

  const series = [];
  for (let h = 0; h < 24; h += 1) {
    const item = byHourMap[h];
    const hourStr = h < 10 ? '0' + String(h) + ':00' : String(h) + ':00';
    series.push({
      hour: h,
      hourLabel: hourStr,
      hourRange: formatHourRange(h),
      avgUsers: item ? round2(toNum(safeGet(item, 'avgUsers', 0), 0)) : 0,
      peakUsers: item ? Math.round(toNum(safeGet(item, 'peakUsers', 0), 0)) : 0,
    });
  }
  return series;
}

export function buildWeekdaySeries(data) {
  const rawByWeekday = Array.isArray(safeGet(data, 'byWeekday', null))
    ? data.byWeekday
    : [];
  const map = {};
  for (let i = 0; i < rawByWeekday.length; i += 1) {
    const w = Math.floor(toNum(safeGet(rawByWeekday[i], 'weekday', 0), 0));
    if (w >= 1 && w <= 7) {
      map[w] = rawByWeekday[i];
    }
  }

  const series = [];
  for (let w = 1; w <= 7; w += 1) {
    const item = map[w];
    series.push({
      weekday: w,
      weekdayLabel: formatWeekdayLabel(w, false),
      weekdayFull: formatWeekdayLabel(w, true),
      avgUsers: item ? round2(toNum(safeGet(item, 'avgUsers', 0), 0)) : 0,
      peakUsers: item ? Math.round(toNum(safeGet(item, 'peakUsers', 0), 0)) : 0,
      totalActiveHours: item
        ? round2(toNum(safeGet(item, 'totalActiveHours', 0), 0))
        : 0,
    });
  }
  return series;
}

function escapeCsv(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.indexOf(',') !== -1 || str.indexOf('"') !== -1 || str.indexOf('\n') !== -1) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

export function buildPeakCsv(topSlots) {
  const headers = [
    'Rank',
    'Weekday',
    'Hour Range',
    'Avg Users',
    'Peak Users',
    'Avg Sessions',
    'Active Hours',
  ];
  const rows = Array.isArray(topSlots) ? topSlots : [];
  const lines = [headers.map(escapeCsv).join(',')];

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    lines.push(
      [
        r.rank,
        r.weekdayFull || r.weekdayLabel,
        r.hourRange,
        r.avgUsers,
        r.peakUsers,
        r.avgSessions,
        r.totalActiveHours,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

function extractZonedParts(ms, timezone) {
  const d = new Date(ms);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(d);
  const map = {};
  for (let i = 0; i < parts.length; i += 1) {
    map[parts[i].type] = parts[i].value;
  }
  const weekdayMap = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return {
    date: map.year + '-' + map.month + '-' + map.day,
    weekday: weekdayMap[map.weekday] || 1,
    hour: Number(map.hour) % 24,
  };
}

/**
 * Pure JS reference implementation of the backend interval-slicing algorithm:
 * - Drops end <= start
 * - Caps duration at maxHoursPerSession (default 12h)
 * - Splits into hourly slices in `timezone` with exact `minutesActive` overlap
 *   (including sessions crossing midnight).
 */
export function sliceSessionIntoHours(startIso, endIso, timezone, maxHoursPerSession) {
  const startDate = parseIsoOrNull(startIso);
  const endDate = parseIsoOrNull(endIso);
  if (!startDate || !endDate) {
    return [];
  }

  const startMs = startDate.getTime();
  let endMs = endDate.getTime();
  if (endMs <= startMs) {
    return [];
  }

  const maxHours =
    typeof maxHoursPerSession === 'number' && maxHoursPerSession > 0
      ? maxHoursPerSession
      : 12;
  const capMs = maxHours * 3600000;
  if (endMs - startMs > capMs) {
    endMs = startMs + capMs;
  }

  const tz = timezone || 'UTC';
  const truncStartMs = Math.floor(startMs / 3600000) * 3600000;
  const slices = [];

  for (let slotStartMs = truncStartMs; slotStartMs < endMs; slotStartMs += 3600000) {
    const slotEndMs = slotStartMs + 3600000;
    const overlapStart = Math.max(startMs, slotStartMs);
    const overlapEnd = Math.min(endMs, slotEndMs);
    const minutesActive = Math.round(((overlapEnd - overlapStart) / 60000) * 100) / 100;
    if (minutesActive <= 0) {
      continue;
    }
    const zoned = extractZonedParts(slotStartMs, tz);
    slices.push({
      slotStartIso: new Date(slotStartMs).toISOString(),
      date: zoned.date,
      weekday: zoned.weekday,
      weekdayLabel: formatWeekdayLabel(zoned.weekday, false),
      hour: zoned.hour,
      hourRange: formatHourRange(zoned.hour),
      minutesActive: minutesActive,
    });
  }

  return slices;
}
