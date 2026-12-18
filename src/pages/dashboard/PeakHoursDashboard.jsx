import { useMemo, useState } from 'react';
import {
  FiAlertTriangle,
  FiCalendar,
  FiClock,
  FiMoon,
  FiRefreshCw,
  FiTrendingUp,
} from 'react-icons/fi';
import { useDarkMode } from '../../hooks/useDarkMode';
import { usePeakHours } from '../../hooks/usePeakHours';
import {
  PEAK_METRICS,
  buildPeakCsv,
  buildTopSlots,
  computePeakKpis,
} from '../../utils/peakShape';
import {
  formatHours,
  getBrowserTimezone,
  getRollingDaysPreset,
} from '../../utils/time';
import KpiCard, { KpiCardSkeleton } from './components/KpiCard';
import HourProfileChart from './components/peak/HourProfileChart';
import PeakFilterBar from './components/peak/PeakFilterBar';
import PeakHeatmap from './components/peak/PeakHeatmap';
import PeakSlotsGrid from './components/peak/PeakSlotsGrid';
import WeekdayChart from './components/peak/WeekdayChart';
import './LiveDashboard.css';
import './ReportsDashboard.css';
import './PeakHoursDashboard.css';

function createInitialPeakFilters() {
  const range = getRollingDaysPreset(30);
  const tz = getBrowserTimezone();
  return {
    preset: 'last_30_days',
    from: range.from,
    to: range.to,
    clients: [],
    roles: [],
    timezone: tz,
    timezoneMode: 'preset',
  };
}

function arePeakFiltersEqual(a, b) {
  if (!a || !b) {
    return false;
  }
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.timezone === b.timezone &&
    a.clients.join(',') === b.clients.join(',') &&
    a.roles.join(',') === b.roles.join(',')
  );
}

export default function PeakHoursDashboard() {
  const isDark = useDarkMode();

  const [draftFilters, setDraftFilters] = useState(createInitialPeakFilters);
  const [appliedFilters, setAppliedFilters] = useState(createInitialPeakFilters);
  const [metric, setMetric] = useState(PEAK_METRICS.AVG_USERS);
  const [highlightedCellKey, setHighlightedCellKey] = useState(null);

  const {
    data,
    hasData,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = usePeakHours(appliedFilters);

  const kpis = useMemo(() => computePeakKpis(data), [data]);
  const topSlots = useMemo(() => buildTopSlots(data, 10), [data]);

  const hasPendingChanges = !arePeakFiltersEqual(draftFilters, appliedFilters);

  const handleApply = () => {
    setHighlightedCellKey(null);
    setAppliedFilters({
      ...draftFilters,
      clients: draftFilters.clients.slice(),
      roles: draftFilters.roles.slice(),
    });
  };

  const handleExportCsv = () => {
    const csv = buildPeakCsv(topSlots);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      'peak-hours-' +
      appliedFilters.from +
      '_to_' +
      appliedFilters.to +
      '.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const showInitialSkeleton = isLoading && !hasData;
  const errorMessage =
    error && error.message
      ? error.message
      : 'Unable to fetch peak hours data from the server.';

  const clientOptions = data && Array.isArray(data.clients) ? data.clients : [];
  const roleOptions = data && Array.isArray(data.roles) ? data.roles : [];
  const cells = data && Array.isArray(data.cells) ? data.cells : [];

  return (
    <div
      className={
        'live-dashboard-root peak-dashboard-root' + (isDark ? ' is-dark' : '')
      }
    >
      <div className="live-page-header">
        <div>
          <h2 className="live-page-title">Peak Hours</h2>
          <p className="live-page-subtitle">
            Weekday &times; hour-of-day activity intensity across open editing sessions
          </p>
        </div>
      </div>

      <PeakFilterBar
        draft={draftFilters}
        onDraftChange={setDraftFilters}
        onApply={handleApply}
        onExportCsv={handleExportCsv}
        clientOptions={clientOptions}
        roleOptions={roleOptions}
        metric={metric}
        onMetricChange={setMetric}
        isFetching={isFetching}
        hasPendingChanges={hasPendingChanges}
        hasExportRows={topSlots.length > 0}
      />

      {isError ? (
        <div className="live-error-banner" role="alert">
          <div className="live-error-content">
            <FiAlertTriangle className="live-error-icon" aria-hidden="true" />
            <div>
              <strong>Peak hours load failed:</strong> {errorMessage}
              {hasData ? (
                <span className="live-error-stale-note">
                  {' '}
                  Showing last loaded data.
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            className="live-btn live-btn-danger"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <FiRefreshCw className={isFetching ? 'live-spin' : ''} />
            <span>Retry</span>
          </button>
        </div>
      ) : null}

      <section className="peak-kpi-grid" aria-label="Peak hours KPIs">
        {showInitialSkeleton ? (
          <>
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
          </>
        ) : (
          <>
            <KpiCard
              title="Busiest slot"
              value={
                kpis.busiestSlot
                  ? kpis.busiestSlot.weekdayLabel + ' ' + kpis.busiestSlot.hourRange
                  : '—'
              }
              subtitle={
                kpis.busiestSlot
                  ? kpis.busiestSlot.avgUsers + ' avg users'
                  : 'No data'
              }
              tone="green"
              icon={FiClock}
            />
            <KpiCard
              title="Busiest weekday"
              value={
                kpis.busiestWeekday ? kpis.busiestWeekday.weekdayLabel : '—'
              }
              subtitle={
                kpis.busiestWeekday
                  ? formatHours(kpis.busiestWeekday.totalActiveHours) + ' total'
                  : 'No data'
              }
              tone="brand"
              icon={FiCalendar}
            />
            <KpiCard
              title="Quietest working slot"
              value={
                kpis.quietestWorkingSlot
                  ? kpis.quietestWorkingSlot.weekdayLabel +
                    ' ' +
                    kpis.quietestWorkingSlot.hourRange
                  : '—'
              }
              subtitle={
                kpis.quietestWorkingSlot
                  ? kpis.quietestWorkingSlot.avgUsers + ' avg users (Mon–Fri 09–18)'
                  : 'No data'
              }
              tone="amber"
              icon={FiMoon}
            />
            <KpiCard
              title="Overall peak users"
              value={
                kpis.overallPeak ? String(kpis.overallPeak.peakUsers) + ' users' : '—'
              }
              subtitle={
                kpis.overallPeak
                  ? kpis.overallPeak.weekdayLabel + ' ' + kpis.overallPeak.hourRange
                  : 'No data'
              }
              tone="blue"
              icon={FiTrendingUp}
            />
          </>
        )}
      </section>

      {!showInitialSkeleton && !isError && data && cells.length === 0 ? (
        <div className="report-empty-state" role="status">
          <h3>No hourly activity recorded</h3>
          <p>
            No valid sessions matched <strong>{appliedFilters.from}</strong> to{' '}
            <strong>{appliedFilters.to}</strong> in{' '}
            <strong>{appliedFilters.timezone}</strong>.
          </p>
        </div>
      ) : null}

      {showInitialSkeleton ? (
        <div className="live-chart-card">
          <h3 className="live-chart-title">Activity Heatmap (Weekday &times; Hour of Day)</h3>
          <div className="live-chart-skeleton" aria-hidden="true" />
        </div>
      ) : (
        <PeakHeatmap
          cells={cells}
          metric={metric}
          timezone={(data && data.timezone) || appliedFilters.timezone}
          from={appliedFilters.from}
          to={appliedFilters.to}
          dayCounts={data ? data.dayCounts : null}
          highlightedCellKey={highlightedCellKey}
          onSelectCell={(key) =>
            setHighlightedCellKey((prev) => (prev === key ? null : key))
          }
          isDark={isDark}
        />
      )}

      <section className="report-charts-grid" aria-label="Peak hours charts">
        <HourProfileChart
          data={data}
          isDark={isDark}
          isLoading={showInitialSkeleton}
        />
        <WeekdayChart
          data={data}
          isDark={isDark}
          isLoading={showInitialSkeleton}
        />
      </section>

      {showInitialSkeleton ? (
        <section className="live-grids-section" aria-hidden="true">
          <div className="live-grid-skeleton">
            <div className="live-skeleton-line live-skeleton-md" />
            <div className="live-skeleton-table-rows">
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
            </div>
          </div>
        </section>
      ) : (
        <PeakSlotsGrid
          rows={topSlots}
          highlightedCellKey={highlightedCellKey}
          onSelectSlot={(key) => setHighlightedCellKey(key)}
          isDark={isDark}
        />
      )}
    </div>
  );
}
