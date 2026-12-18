/**
 * Sample response for /dashboard/peak-hours:
 * - 2 clients ("OUP", "LWW")
 * - Visible office-hours peak (Mon-Fri 09:00-17:00, peaking Tue 14:00-15:00)
 * - Quiet weekend (Sat/Sun minimal activity)
 */
const CELLS = [];

const WEEKDAY_HOURS_CURVE = {
  8: 3.2,
  9: 8.5,
  10: 14.0,
  11: 16.5,
  12: 11.0,
  13: 13.5,
  14: 19.2,
  15: 18.0,
  16: 14.8,
  17: 9.4,
  18: 4.1,
};

for (let w = 1; w <= 7; w += 1) {
  const isWeekend = w >= 6;
  const dayFactor = w === 2 ? 1.15 : w === 5 ? 0.85 : isWeekend ? 0.12 : 1.0;

  for (let h = 0; h < 24; h += 1) {
    const base = WEEKDAY_HOURS_CURVE[h] || 0;
    if (base <= 0) {
      continue;
    }
    if (isWeekend && (h < 10 || h > 15)) {
      continue;
    }
    const avgUsers = Math.round(base * dayFactor * 100) / 100;
    const peakUsers = Math.max(1, Math.round(avgUsers * 1.45));
    const avgSessions = Math.round(avgUsers * 1.35 * 100) / 100;
    const totalActiveHours = Math.round(avgUsers * 4 * 0.72 * 100) / 100;

    CELLS.push({
      weekday: w,
      hour: h,
      avgUsers: avgUsers,
      peakUsers: peakUsers,
      avgSessions: avgSessions,
      totalActiveHours: totalActiveHours,
    });
  }
}

const BY_HOUR = [];
for (let h = 0; h < 24; h += 1) {
  const matching = CELLS.filter((c) => c.hour === h);
  let sumAvg = 0;
  let maxPeak = 0;
  for (let i = 0; i < matching.length; i += 1) {
    sumAvg += matching[i].avgUsers;
    if (matching[i].peakUsers > maxPeak) {
      maxPeak = matching[i].peakUsers;
    }
  }
  BY_HOUR.push({
    hour: h,
    avgUsers: Math.round((sumAvg / 7) * 100) / 100,
    peakUsers: maxPeak,
  });
}

const BY_WEEKDAY = [];
for (let w = 1; w <= 7; w += 1) {
  const matching = CELLS.filter((c) => c.weekday === w);
  let sumAvg = 0;
  let maxPeak = 0;
  let sumHours = 0;
  for (let i = 0; i < matching.length; i += 1) {
    sumAvg += matching[i].avgUsers;
    if (matching[i].peakUsers > maxPeak) {
      maxPeak = matching[i].peakUsers;
    }
    sumHours += matching[i].totalActiveHours;
  }
  BY_WEEKDAY.push({
    weekday: w,
    avgUsers: matching.length > 0 ? Math.round((sumAvg / matching.length) * 100) / 100 : 0,
    peakUsers: maxPeak,
    totalActiveHours: Math.round(sumHours * 100) / 100,
  });
}

const TOP_SLOTS = CELLS.slice()
  .sort((a, b) => b.avgUsers - a.avgUsers)
  .slice(0, 10);

const QUIET_SLOTS = CELLS.filter((c) => c.weekday <= 5 && c.hour >= 9 && c.hour <= 17)
  .sort((a, b) => a.avgUsers - b.avgUsers)
  .slice(0, 10);

export const samplePeakResponse = {
  from: '2026-11-19T00:00:00.000Z',
  to: '2026-12-19T00:00:00.000Z',
  timezone: 'UTC',
  maxHoursPerSession: 12,
  generatedAt: '2026-12-18T11:30:00.000Z',
  clients: ['OUP', 'LWW'],
  roles: ['Author', 'Editor', 'Collator'],
  dayCounts: {
    '1': 4,
    '2': 4,
    '3': 4,
    '4': 5,
    '5': 5,
    '6': 4,
    '7': 4,
  },
  cells: CELLS,
  byHour: BY_HOUR,
  byWeekday: BY_WEEKDAY,
  topSlots: TOP_SLOTS,
  quietSlots: QUIET_SLOTS,
};
