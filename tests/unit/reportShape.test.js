import { describe, expect, it } from 'vitest';
import {
  formatHours,
  formatPercentChange,
  getDateRangePreset,
  getFiscalPeriodLabel,
} from '../../src/utils/time.js';
import { normalizeReportResponse } from '../../src/api/reports.js';
import {
  buildClientRoleMatrix,
  buildHoursByPeriodSeries,
  buildReportCsv,
  buildReportGridRows,
  buildStackedSeries,
  computeReportKpis,
  extractReportFilterOptions,
} from '../../src/utils/reportShape.js';
import { sampleReportResponse } from '../../src/pages/dashboard/data/sampleReport.js';

describe('time helpers for reports', () => {
  it('formats hours and percent change consistently', () => {
    expect(formatHours(1234.5)).toBe('1,234.5 h');
    expect(formatHours(0)).toBe('0.0 h');
    expect(formatHours(null)).toBe('0.0 h');
    expect(formatPercentChange(20)).toBe('+20.0%');
    expect(formatPercentChange(-5.25)).toBe('-5.3%');
    expect(formatPercentChange(null)).toBe('—');
  });

  it('computes monthly, quarterly, and half-yearly fiscal period labels', () => {
    expect(getFiscalPeriodLabel('2026-10-15T12:00:00Z', 'month', 1)).toBe('2026-10');
    expect(getFiscalPeriodLabel('2026-08-01T00:00:00Z', 'quarter', 1)).toBe('2026-Q3');
    expect(getFiscalPeriodLabel('2026-10-01T00:00:00Z', 'half', 1)).toBe('2026-H2');

    // With April fiscal start (fyStartMonth = 4) and labelStyle = 'start' vs 'end':
    expect(getFiscalPeriodLabel('2026-04-10T00:00:00Z', 'quarter', 4, 'start')).toBe('2026-Q1');
    expect(getFiscalPeriodLabel('2026-10-10T00:00:00Z', 'quarter', 4, 'start')).toBe('2026-Q3');
    expect(getFiscalPeriodLabel('2027-01-15T00:00:00Z', 'quarter', 4, 'start')).toBe('2026-Q4');
    expect(getFiscalPeriodLabel('2026-10-10T00:00:00Z', 'half', 4, 'start')).toBe('2026-H2');
    expect(getFiscalPeriodLabel('2027-02-10T00:00:00Z', 'half', 4, 'start')).toBe('2026-H2');

    expect(getFiscalPeriodLabel('2026-04-10T00:00:00Z', 'quarter', 4, 'end')).toBe('2027-Q1');
    expect(getFiscalPeriodLabel('2027-01-15T00:00:00Z', 'quarter', 4, 'end')).toBe('2027-Q4');
    expect(getFiscalPeriodLabel('2026-10-10T00:00:00Z', 'half', 4, 'end')).toBe('2027-H2');
  });

  it('computes date range presets respecting fyStartMonth', () => {
    const ref = '2026-11-18T10:00:00Z';

    expect(getDateRangePreset('this_quarter', 1, ref)).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
    expect(getDateRangePreset('last_quarter', 1, ref)).toEqual({
      from: '2026-07-01',
      to: '2026-09-30',
    });
    expect(getDateRangePreset('this_half', 1, ref)).toEqual({
      from: '2026-07-01',
      to: '2026-12-31',
    });
    expect(getDateRangePreset('last_half', 1, ref)).toEqual({
      from: '2026-01-01',
      to: '2026-06-30',
    });
    expect(getDateRangePreset('ytd', 4, ref)).toEqual({
      from: '2026-04-01',
      to: '2026-11-18',
    });
    expect(getDateRangePreset('last_12_months', 1, ref)).toEqual({
      from: '2025-12-01',
      to: '2026-11-18',
    });
  });
});

describe('normalizeReportResponse', () => {
  it('handles wrapped and empty payloads safely', () => {
    expect(normalizeReportResponse(null).buckets).toEqual([]);
    expect(normalizeReportResponse({ data: sampleReportResponse }).buckets).toHaveLength(2);
    expect(normalizeReportResponse(JSON.stringify(sampleReportResponse)).byClient).toHaveLength(4);
  });
});

describe('reportShape utilities', () => {
  it('computes KPIs from totals when present, and falls back to bucket sums with approximate flag when missing', () => {
    const kpis = computeReportKpis(sampleReportResponse);

    expect(kpis.totalHours).toBe(687.5);
    // Distinct whole-range users from totals (48), NOT bucket sum (62) or byClient sum (67)
    expect(kpis.activeUsers).toBe(48);
    expect(kpis.sessions).toBe(316);
    expect(kpis.documents).toBe(185);
    // 687.5 / 48 = 14.322 -> 14.3
    expect(kpis.avgHoursPerUser).toBe(14.3);
    expect(kpis.isApproximateTotals).toBe(false);
    // (375 - 312.5) / 312.5 = +20.0%
    expect(kpis.changePct).toBe(20);
    expect(kpis.previousBucketLabel).toBe('2026-Q3');
    expect(kpis.latestBucketLabel).toBe('2026-Q4');

    // Old backend without `totals`: falls back to bucket sums and sets isApproximateTotals: true
    const legacyShape = { ...sampleReportResponse, totals: null };
    const fallbackKpis = computeReportKpis(legacyShape);
    expect(fallbackKpis.activeUsers).toBe(62);
    expect(fallbackKpis.documents).toBe(214);
    expect(fallbackKpis.isApproximateTotals).toBe(true);
  });

  it('builds period series and stacked series for clients and roles', () => {
    const periodSeries = buildHoursByPeriodSeries(sampleReportResponse);
    expect(periodSeries).toHaveLength(2);
    expect(periodSeries[0].label).toBe('2026-Q3');
    expect(periodSeries[1].hours).toBe(375);

    const clientStack = buildStackedSeries(
      sampleReportResponse.byClient,
      'client',
      sampleReportResponse.buckets
    );
    expect(clientStack.keys).toEqual(['OUP', 'LWW']);
    expect(clientStack.data).toEqual([
      { bucket: '2026-Q3', OUP: 198.5, LWW: 114 },
      { bucket: '2026-Q4', OUP: 240, LWW: 135 },
    ]);

    const roleStack = buildStackedSeries(
      sampleReportResponse.byRole,
      'rolename',
      sampleReportResponse.buckets
    );
    expect(roleStack.keys).toEqual(['Author', 'Editor', 'Collator']);
  });

  it('builds Client x Role heatmap matrix across all buckets', () => {
    const matrix = buildClientRoleMatrix(sampleReportResponse.byClientRole);
    expect(matrix.clients).toEqual(['OUP', 'LWW']);
    expect(matrix.roles).toEqual(['Author', 'Editor', 'Collator']);
    expect(matrix.cells.OUP.Author.hours).toBe(207.5);
    expect(matrix.rowTotals.OUP).toBe(438.5);
    expect(matrix.rowTotals.LWW).toBe(249);
    expect(matrix.grandTotal).toBe(687.5);
    expect(matrix.maxHours).toBe(207.5);
  });

  it('builds AG-Grid rows for Client, Role, and Client+Role views with % change and pinned Total', () => {
    const byClient = buildReportGridRows(sampleReportResponse, 'client');
    expect(byClient.rows).toHaveLength(4);
    const oupQ4 = byClient.rows.find((r) => r.period === '2026-Q4' && r.client === 'OUP');
    // (240 - 198.5) / 198.5 = +20.9%
    expect(oupQ4.pctChange).toBe(20.9);
    expect(byClient.pinnedBottomRow.period).toBe('Total');
    expect(byClient.pinnedBottomRow.hours).toBe(687.5);

    const byRole = buildReportGridRows(sampleReportResponse, 'role');
    expect(byRole.rows).toHaveLength(6);

    const byClientRole = buildReportGridRows(sampleReportResponse, 'clientRole');
    expect(byClientRole.rows).toHaveLength(12);
    expect(byClientRole.pinnedBottomRow.hours).toBe(687.5);

    const options = extractReportFilterOptions(sampleReportResponse);
    expect(options.clients).toEqual(['LWW', 'OUP']);
    expect(options.roles).toEqual(['Author', 'Collator', 'Editor']);

    const csv = buildReportCsv(byClient.rows, byClient.pinnedBottomRow);
    expect(csv).toContain('Period,Client,Role,Users,Sessions,Docs,Hours,Avg Hours / User,% Change vs Prev');
    expect(csv).toContain('Total,All Clients');
  });
});
