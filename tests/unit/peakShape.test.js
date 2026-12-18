import { describe, expect, it } from 'vitest';
import {
  PEAK_METRICS,
  buildHourProfileSeries,
  buildPeakCsv,
  buildTopSlots,
  buildWeekdaySeries,
  computePeakKpis,
  fillHeatmapGrid,
  sliceSessionIntoHours,
} from '../../src/utils/peakShape.js';
import {
  formatHourRange,
  formatTimezoneLabel,
  formatWeekdayLabel,
} from '../../src/utils/time.js';
import { normalizePeakResponse } from '../../src/api/peakHours.js';
import { samplePeakResponse } from '../../src/pages/dashboard/data/samplePeak.js';

describe('weekday & timezone label formatting', () => {
  it('formats ISO weekdays (1..7) and hour ranges (0..23)', () => {
    expect(formatWeekdayLabel(1)).toBe('Mon');
    expect(formatWeekdayLabel(2, true)).toBe('Tuesday');
    expect(formatWeekdayLabel(7)).toBe('Sun');
    expect(formatWeekdayLabel(0)).toBe('—');

    expect(formatHourRange(0)).toBe('00:00-01:00');
    expect(formatHourRange(14)).toBe('14:00-15:00');
    expect(formatHourRange(23)).toBe('23:00-00:00');
  });

  it('formats timezone labels cleanly', () => {
    expect(formatTimezoneLabel('UTC')).toBe('UTC (Coordinated Universal Time)');
    expect(formatTimezoneLabel('Asia/Kolkata')).toContain('Asia/Kolkata');
  });
});

describe('normalizePeakResponse', () => {
  it('normalizes sparse payloads and dayCounts safely', () => {
    const empty = normalizePeakResponse(null);
    expect(empty.cells).toEqual([]);
    expect(empty.dayCounts['1']).toBe(0);

    const normalized = normalizePeakResponse({ data: samplePeakResponse });
    expect(normalized.cells.length).toBeGreaterThan(0);
    expect(normalized.dayCounts[1]).toBe(4);
  });
});

describe('peakShape utilities', () => {
  it('fills 7x24 heatmap grid with zero defaults, normalizes scale, and marks top 3', () => {
    const grid = fillHeatmapGrid(samplePeakResponse.cells, PEAK_METRICS.AVG_USERS);
    expect(grid.rows).toHaveLength(7);
    expect(grid.flatCells).toHaveLength(168);

    // Midnight Mon (weekday 1, hour 0) is omitted from samplePeakResponse -> zero-filled
    const mon00 = grid.rows[0].cells[0];
    expect(mon00.avgUsers).toBe(0);
    expect(mon00.intensity).toBe(0);
    expect(mon00.isTop3).toBe(false);

    // Tue 14:00-15:00 is the peak slot -> intensity = 1, topRank = 1
    const tue14 = grid.rows[1].cells[14];
    expect(tue14.value).toBe(grid.maxValue);
    expect(tue14.intensity).toBe(1);
    expect(tue14.isTop3).toBe(true);
    expect(tue14.topRank).toBe(1);

    const top3Count = grid.flatCells.filter((c) => c.isTop3).length;
    expect(top3Count).toBe(3);
  });

  it('computes top slots, KPIs, hour profile, weekday series, and CSV', () => {
    const topSlots = buildTopSlots(samplePeakResponse, 10);
    expect(topSlots).toHaveLength(10);
    expect(topSlots[0].rank).toBe(1);
    expect(topSlots[0].weekdayLabel).toBe('Tue');
    expect(topSlots[0].hourRange).toBe('14:00-15:00');

    const kpis = computePeakKpis(samplePeakResponse);
    expect(kpis.busiestSlot.weekdayLabel).toBe('Tue');
    expect(kpis.busiestWeekday.weekdayLabel).toBe('Tuesday');
    expect(kpis.quietestWorkingSlot).not.toBeNull();
    expect(kpis.overallPeak.peakUsers).toBeGreaterThan(0);

    expect(buildHourProfileSeries(samplePeakResponse)).toHaveLength(24);
    expect(buildWeekdaySeries(samplePeakResponse)).toHaveLength(7);

    const csv = buildPeakCsv(topSlots);
    expect(csv).toContain('Rank,Weekday,Hour Range,Avg Users,Peak Users,Avg Sessions,Active Hours');
    expect(csv).toContain('Tuesday,14:00-15:00');
  });
});

describe('sliceSessionIntoHours (interval slicing across midnight & capping)', () => {
  it('splits a session crossing midnight into exact hourly slices with minutesActive', () => {
    // 2026-12-18 22:30 UTC -> 2026-12-19 01:15 UTC (2h 45m across 4 hour buckets)
    const slices = sliceSessionIntoHours(
      '2026-12-18T22:30:00.000Z',
      '2026-12-19T01:15:00.000Z',
      'UTC',
      12
    );

    expect(slices).toHaveLength(4);
    expect(slices[0]).toMatchObject({
      date: '2026-12-18',
      weekday: 5, // Friday
      hour: 22,
      minutesActive: 30,
    });
    expect(slices[1]).toMatchObject({
      date: '2026-12-18',
      weekday: 5,
      hour: 23,
      minutesActive: 60,
    });
    expect(slices[2]).toMatchObject({
      date: '2026-12-19',
      weekday: 6, // Saturday
      hour: 0,
      minutesActive: 60,
    });
    expect(slices[3]).toMatchObject({
      date: '2026-12-19',
      weekday: 6,
      hour: 1,
      minutesActive: 15,
    });
  });

  it('caps intervals exceeding maxHoursPerSession and drops invalid end <= start', () => {
    expect(
      sliceSessionIntoHours('2026-12-18T10:00:00Z', '2026-12-18T09:00:00Z', 'UTC', 12)
    ).toEqual([]);

    // 20-hour session capped at 12h -> exactly 12 hours (720 minutes) across <= 13 slices
    const capped = sliceSessionIntoHours(
      '2026-12-18T08:15:00.000Z',
      '2026-12-19T04:15:00.000Z',
      'UTC',
      12
    );
    expect(capped.length).toBeLessThanOrEqual(13);
    const totalMinutes = capped.reduce((sum, s) => sum + s.minutesActive, 0);
    expect(totalMinutes).toBe(720);
  });
});
