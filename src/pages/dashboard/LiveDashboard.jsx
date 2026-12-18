import { useEffect, useMemo, useState } from 'react';
import {
  FiActivity,
  FiAlertCircle,
  FiAlertTriangle,
  FiClock,
  FiFileText,
  FiInbox,
  FiRefreshCw,
  FiUserCheck,
} from 'react-icons/fi';
import { useDarkMode } from '../../hooks/useDarkMode';
import {
  DEFAULT_REFRESH_INTERVAL_MS,
  useLiveSessions,
} from '../../hooks/useLiveSessions';
import {
  DEFAULT_IDLE_MIN,
  DEFAULT_STALE_MIN,
  classifySessions,
  extractFilterOptions,
  filterOpenRecords,
} from '../../utils/classify';
import FilterBar from './components/FilterBar';
import KpiCard, { KpiCardSkeleton } from './components/KpiCard';
import LiveCharts from './components/LiveCharts';
import SessionsGrid from './components/SessionsGrid';
import UserDrawer from './components/UserDrawer';
import UsersGrid from './components/UsersGrid';
import './LiveDashboard.css';

export default function LiveDashboard() {
  const isDark = useDarkMode();

  const [selectedClients, setSelectedClients] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [selectedProcesses, setSelectedProcesses] = useState([]);
  const [idleMin, setIdleMin] = useState(DEFAULT_IDLE_MIN);
  const [staleMin, setStaleMin] = useState(DEFAULT_STALE_MIN);
  const [refreshIntervalMs, setRefreshIntervalMs] = useState(DEFAULT_REFRESH_INTERVAL_MS);
  const [activeTab, setActiveTab] = useState('users');
  const [selectedUsername, setSelectedUsername] = useState(null);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const {
    records,
    hasData,
    isLoading,
    isFetching,
    isError,
    error,
    dataUpdatedAt,
    refetch,
    isDocumentHidden,
  } = useLiveSessions(refreshIntervalMs);

  useEffect(() => {
    if (isDocumentHidden) {
      return undefined;
    }
    const timerId = setInterval(() => {
      setClockTick(Date.now());
    }, 30000);
    return () => {
      clearInterval(timerId);
    };
  }, [isDocumentHidden]);

  const filterOptions = useMemo(() => extractFilterOptions(records), [records]);

  const filteredRecords = useMemo(
    () =>
      filterOpenRecords(records, {
        clients: selectedClients,
        roles: selectedRoles,
        processes: selectedProcesses,
      }),
    [records, selectedClients, selectedRoles, selectedProcesses]
  );

  const evaluationNow = useMemo(() => {
    const latest = Math.max(clockTick || 0, dataUpdatedAt || 0);
    return latest > 0 ? new Date(latest) : new Date();
  }, [clockTick, dataUpdatedAt]);

  const effectiveStaleMin = staleMin <= idleMin ? idleMin + 1 : staleMin;

  const classified = useMemo(
    () =>
      classifySessions(filteredRecords, {
        idleMin: idleMin,
        staleMin: effectiveStaleMin,
        now: evaluationNow,
      }),
    [filteredRecords, idleMin, effectiveStaleMin, evaluationNow]
  );

  const selectedUser = useMemo(() => {
    if (!selectedUsername) {
      return null;
    }
    for (let i = 0; i < classified.users.length; i += 1) {
      if (classified.users[i].username === selectedUsername) {
        return classified.users[i];
      }
    }
    return null;
  }, [classified.users, selectedUsername]);

  const handleResetFilters = () => {
    setSelectedClients([]);
    setSelectedRoles([]);
    setSelectedProcesses([]);
  };

  const handleIdleMinChange = (nextIdle) => {
    setIdleMin(nextIdle);
    if (staleMin <= nextIdle) {
      setStaleMin(nextIdle + 1);
    }
  };

  const handleStaleMinChange = (nextStale) => {
    setStaleMin(nextStale);
  };

  const errorMessage =
    error && error.message
      ? error.message
      : 'Unable to fetch live sessions from the server.';

  const kpis = classified.kpis;
  const showInitialSkeleton = isLoading && !hasData;

  return (
    <div className={'live-dashboard-root' + (isDark ? ' is-dark' : '')}>
      <div className="live-page-header">
        <div>
          <h2 className="live-page-title">Live Activity Dashboard</h2>
          <p className="live-page-subtitle">
            Real-time open sessions, user activity states, and pending requests
          </p>
        </div>
      </div>

      <FilterBar
        clientOptions={filterOptions.clients}
        roleOptions={filterOptions.roles}
        processOptions={filterOptions.processes}
        selectedClients={selectedClients}
        selectedRoles={selectedRoles}
        selectedProcesses={selectedProcesses}
        onClientsChange={setSelectedClients}
        onRolesChange={setSelectedRoles}
        onProcessesChange={setSelectedProcesses}
        idleMin={idleMin}
        staleMin={staleMin}
        onIdleMinChange={handleIdleMinChange}
        onStaleMinChange={handleStaleMinChange}
        refreshIntervalMs={refreshIntervalMs}
        onRefreshIntervalChange={setRefreshIntervalMs}
        onManualRefresh={() => refetch()}
        isFetching={isFetching}
        lastUpdatedAt={dataUpdatedAt}
        isDocumentHidden={isDocumentHidden}
        onResetFilters={handleResetFilters}
      />

      {isError ? (
        <div className="live-error-banner" role="alert">
          <div className="live-error-content">
            <FiAlertTriangle className="live-error-icon" aria-hidden="true" />
            <div>
              <strong>Refresh failed:</strong> {errorMessage}
              {hasData ? (
                <span className="live-error-stale-note">
                  {' '}
                  Showing last known data.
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

      <section className="live-kpi-grid" aria-label="Live activity KPIs">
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
              title="Active users"
              value={kpis.activeUsers}
              subtitle={'\u2264 ' + idleMin + ' min since activity'}
              tone="green"
              icon={FiUserCheck}
            />
            <KpiCard
              title="Idle users"
              value={kpis.idleUsers}
              subtitle={idleMin + ' - ' + effectiveStaleMin + ' min'}
              tone="amber"
              icon={FiClock}
            />
            <KpiCard
              title="Stale users"
              value={kpis.staleUsers}
              subtitle={'> ' + effectiveStaleMin + ' min'}
              tone="red"
              icon={FiAlertCircle}
            />
            <KpiCard
              title="Open sessions"
              value={kpis.openSessions}
              subtitle="Active docstatus & no end time"
              tone="brand"
              icon={FiActivity}
            />
            <KpiCard
              title="Open documents"
              value={kpis.openDocuments}
              subtitle="Distinct docids"
              tone="blue"
              icon={FiFileText}
            />
            <KpiCard
              title="Pending requests"
              value={kpis.pendingRequests}
              subtitle="Awaiting action"
              tone="amber"
              icon={FiInbox}
            />
          </>
        )}
      </section>

      <LiveCharts
        users={classified.users}
        kpis={kpis}
        isDark={isDark}
        isLoading={showInitialSkeleton}
      />

      <section className="live-grids-section" aria-label="Live activity tables">
        <div className="live-tabs-bar" role="tablist" aria-label="Live data views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            className={'live-tab-btn' + (activeTab === 'users' ? ' active' : '')}
            onClick={() => setActiveTab('users')}
          >
            <span>Users</span>
            <span className="live-tab-count">{classified.users.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sessions'}
            className={'live-tab-btn' + (activeTab === 'sessions' ? ' active' : '')}
            onClick={() => setActiveTab('sessions')}
          >
            <span>Sessions</span>
            <span className="live-tab-count">{classified.sessions.length}</span>
          </button>
        </div>

        {showInitialSkeleton ? (
          <div className="live-grid-skeleton" aria-hidden="true">
            <div className="live-skeleton-line live-skeleton-md" />
            <div className="live-skeleton-table-rows">
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
              <div className="live-skeleton-line" />
            </div>
          </div>
        ) : activeTab === 'users' ? (
          <UsersGrid
            rows={classified.users}
            now={evaluationNow}
            dataUpdatedAt={dataUpdatedAt}
            isDark={isDark}
            onSelectUser={(userRow) => setSelectedUsername(userRow.username)}
          />
        ) : (
          <SessionsGrid
            rows={classified.sessions}
            dataUpdatedAt={dataUpdatedAt}
            isDark={isDark}
          />
        )}
      </section>

      <UserDrawer
        user={selectedUser}
        now={evaluationNow}
        isDark={isDark}
        onClose={() => setSelectedUsername(null)}
      />
    </div>
  );
}
