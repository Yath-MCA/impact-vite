import { useMemo, useState } from 'react';
import {
  FiActivity,
  FiAlertTriangle,
  FiClock,
  FiFileText,
  FiRefreshCw,
  FiTrendingUp,
  FiUserCheck,
  FiUsers,
} from 'react-icons/fi';
import { useDarkMode } from '../../hooks/useDarkMode';
import { useReport } from '../../hooks/useReport';
import {
  formatHours,
  formatInteger,
  formatPercentChange,
  getDateRangePreset,
} from '../../utils/time';
import {
  buildReportCsv,
  buildReportGridRows,
  computeReportKpis,
  extractReportFilterOptions,
} from '../../utils/reportShape';
import KpiCard, { KpiCardSkeleton } from './components/KpiCard';
import ReportCharts from './components/reports/ReportCharts';
import ReportFilterBar from './components/reports/ReportFilterBar';
import ReportGrid from './components/reports/ReportGrid';
import './LiveDashboard.css';
import './ReportsDashboard.css';

function createInitialFilters() {
  const defaultRange = getDateRangePreset('this_quarter', 1);
  return {
    period: 'quarter',
    preset: 'this_quarter',
    from: defaultRange.from,
    to: defaultRange.to,
    clients: [],
    roles: [],
    fyStartMonth: 1,
    labelStyle: 'start',
  };
}

function areFilterStatesEqual(a, b) {
  if (!a || !b) {
    return false;
  }
  return (
    a.period === b.period &&
    a.from === b.from &&
    a.to === b.to &&
    a.fyStartMonth === b.fyStartMonth &&
    (a.labelStyle || 'start') === (b.labelStyle || 'start') &&
    a.clients.join(',') === b.clients.join(',') &&
    a.roles.join(',') === b.roles.join(',')
  );
}

export default function ReportsDashboard() {
  const isDark = useDarkMode();

  const [draftFilters, setDraftFilters] = useState(createInitialFilters);
  const [appliedFilters, setAppliedFilters] = useState(createInitialFilters);
  const [viewBy, setViewBy] = useState('client');

  const {
    report,
    hasData,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useReport(appliedFilters);

  const filterOptions = useMemo(() => extractReportFilterOptions(report), [report]);
  const kpis = useMemo(() => computeReportKpis(report), [report]);
  const gridData = useMemo(
    () => buildReportGridRows(report, viewBy),
    [report, viewBy]
  );

  const hasPendingChanges = !areFilterStatesEqual(draftFilters, appliedFilters);

  const handleApply = () => {
    setAppliedFilters({
      ...draftFilters,
      clients: draftFilters.clients.slice(),
      roles: draftFilters.roles.slice(),
    });
  };

  const handleExportCsv = () => {
    const csv = buildReportCsv(gridData.rows, gridData.pinnedBottomRow);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      'activity-report-' +
      appliedFilters.period +
      '-' +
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
      : 'Unable to fetch activity report from the server.';

  let changeTone = 'neutral';
  if (kpis.changePct !== null) {
    if (kpis.changePct > 0) {
      changeTone = 'green';
    } else if (kpis.changePct < 0) {
      changeTone = 'red';
    }
  }

  const changeSubtitle =
    kpis.previousBucketLabel && kpis.latestBucketLabel
      ? kpis.latestBucketLabel + ' vs ' + kpis.previousBucketLabel
      : 'Requires 2+ periods';

  return (
    <div
      className={
        'live-dashboard-root reports-dashboard-root' + (isDark ? ' is-dark' : '')
      }
    >
      <div className="live-page-header">
        <div>
          <h2 className="live-page-title">Activity Reports</h2>
          <p className="live-page-subtitle">
            Monthly, quarterly, and half-yearly client-wise and role-wise active hours
          </p>
        </div>
      </div>

      <ReportFilterBar
        draft={draftFilters}
        onDraftChange={setDraftFilters}
        onApply={handleApply}
        onExportCsv={handleExportCsv}
        clientOptions={filterOptions.clients}
        roleOptions={filterOptions.roles}
        isFetching={isFetching}
        hasPendingChanges={hasPendingChanges}
        hasExportRows={gridData.rows.length > 0}
      />

      {isError ? (
        <div className="live-error-banner" role="alert">
          <div className="live-error-content">
            <FiAlertTriangle className="live-error-icon" aria-hidden="true" />
            <div>
              <strong>Report load failed:</strong> {errorMessage}
              {hasData ? (
                <span className="live-error-stale-note">
                  {' '}
                  Showing last loaded report.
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

      <section className="live-kpi-grid" aria-label="Activity report KPIs">
        {showInitialSkeleton ? (
          <>
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
          </>
        ) : (
          <>
            <KpiCard
              title="Total hours"
              value={formatHours(kpis.totalHours)}
              subtitle={kpis.bucketCount + ' period bucket(s)'}
              tone="green"
              icon={FiClock}
            />
            <KpiCard
              title="Active users"
              value={formatInteger(kpis.activeUsers)}
              subtitle={
                kpis.isApproximateTotals
                  ? 'Approximate (summed across periods)'
                  : 'Distinct users across range'
              }
              tone="blue"
              icon={FiUsers}
            />
            <KpiCard
              title="Sessions"
              value={formatInteger(kpis.sessions)}
              subtitle="Deduplicated tab sessions"
              tone="brand"
              icon={FiActivity}
            />
            <KpiCard
              title="Documents"
              value={formatInteger(kpis.documents)}
              subtitle={
                kpis.isApproximateTotals
                  ? 'Approximate (summed across periods)'
                  : 'Distinct docs across range'
              }
              tone="blue"
              icon={FiFileText}
            />
            <KpiCard
              title="Avg hours / user"
              value={formatHours(kpis.avgHoursPerUser)}
              subtitle="Total hours / active users"
              tone="amber"
              icon={FiUserCheck}
            />
            <KpiCard
              title="Change vs previous"
              value={formatPercentChange(kpis.changePct)}
              subtitle={changeSubtitle}
              tone={changeTone}
              icon={FiTrendingUp}
            />
          </>
        )}
      </section>

      {!showInitialSkeleton && !isError && report && report.buckets.length === 0 ? (
        <div className="report-empty-state" role="status">
          <h3>No active hours recorded</h3>
          <p>
            No valid sessions (0 &lt; duration &le; 12 h) matched{' '}
            <strong>{appliedFilters.from}</strong> to{' '}
            <strong>{appliedFilters.to}</strong>. Try widening the date range or
            clearing Client/Role filters.
          </p>
        </div>
      ) : null}

      <ReportCharts
        report={report}
        isDark={isDark}
        isLoading={showInitialSkeleton}
      />

      {showInitialSkeleton ? (
        <section className="live-grids-section" aria-hidden="true">
          <div className="live-grid-skeleton">
            <div className="live-skeleton-line live-skeleton-md" />
            <div className="live-skeleton-table-rows">
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
            </div>
          </div>
        </section>
      ) : (
        <ReportGrid
          rows={gridData.rows}
          pinnedBottomRow={gridData.pinnedBottomRow}
          viewBy={viewBy}
          onViewByChange={setViewBy}
          isDark={isDark}
        />
      )}
    </div>
  );
}
