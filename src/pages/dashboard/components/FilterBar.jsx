import { FiRefreshCw, FiRotateCcw } from 'react-icons/fi';
import MultiSelectDropdown from './MultiSelectDropdown';
import { REFRESH_INTERVAL_OPTIONS } from '../../../hooks/useLiveSessions';
import { formatClockTime } from '../../../utils/time';

export default function FilterBar({
  clientOptions,
  roleOptions,
  processOptions,
  selectedClients,
  selectedRoles,
  selectedProcesses,
  onClientsChange,
  onRolesChange,
  onProcessesChange,
  idleMin,
  staleMin,
  onIdleMinChange,
  onStaleMinChange,
  refreshIntervalMs,
  onRefreshIntervalChange,
  onManualRefresh,
  isFetching,
  lastUpdatedAt,
  isDocumentHidden,
  onResetFilters,
}) {
  const hasActiveFilters =
    selectedClients.length > 0 ||
    selectedRoles.length > 0 ||
    selectedProcesses.length > 0;

  const handleIdleInput = (event) => {
    const val = Number(event.target.value);
    if (Number.isFinite(val) && val >= 1) {
      onIdleMinChange(Math.floor(val));
    } else if (event.target.value === '') {
      onIdleMinChange(1);
    }
  };

  const handleStaleInput = (event) => {
    const val = Number(event.target.value);
    if (Number.isFinite(val) && val >= 1) {
      onStaleMinChange(Math.floor(val));
    } else if (event.target.value === '') {
      onStaleMinChange(1);
    }
  };

  return (
    <section className="live-filter-bar" aria-label="Live activity filters">
      <div className="live-filter-controls">
        <MultiSelectDropdown
          label="Client"
          options={clientOptions}
          selected={selectedClients}
          onChange={onClientsChange}
          placeholder="All clients"
        />

        <MultiSelectDropdown
          label="Role"
          options={roleOptions}
          selected={selectedRoles}
          onChange={onRolesChange}
          placeholder="All roles"
        />

        <MultiSelectDropdown
          label="Process"
          options={processOptions}
          selected={selectedProcesses}
          onChange={onProcessesChange}
          placeholder="All processes"
        />

        <label className="live-threshold-field">
          <span className="live-filter-label">Idle (min)</span>
          <input
            type="number"
            min={1}
            max={1440}
            value={idleMin}
            onChange={handleIdleInput}
            className="live-number-input"
            aria-label="Idle threshold minutes"
          />
        </label>

        <label className="live-threshold-field">
          <span className="live-filter-label">Stale (min)</span>
          <input
            type="number"
            min={Math.max(1, idleMin + 1)}
            max={2880}
            value={staleMin}
            onChange={handleStaleInput}
            className="live-number-input"
            aria-label="Stale threshold minutes"
          />
        </label>

        {hasActiveFilters ? (
          <div className="live-reset-wrap">
            <button
              type="button"
              className="live-btn live-btn-ghost"
              onClick={onResetFilters}
              title="Reset client, role, and process filters"
            >
              <FiRotateCcw />
              <span>Reset</span>
            </button>
          </div>
        ) : null}
      </div>

      <div className="live-refresh-controls">
        <label className="live-threshold-field">
          <span className="live-filter-label">Auto-refresh</span>
          <select
            value={refreshIntervalMs}
            onChange={(e) => onRefreshIntervalChange(Number(e.target.value))}
            className="live-select-input"
            aria-label="Auto-refresh interval"
          >
            {REFRESH_INTERVAL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="live-btn live-btn-primary"
          onClick={onManualRefresh}
          disabled={isFetching}
          aria-label="Refresh sessions now"
        >
          <FiRefreshCw className={isFetching ? 'live-spin' : ''} />
          <span>{isFetching ? 'Refreshing…' : 'Refresh'}</span>
        </button>

        <div className="live-last-updated">
          <span>
            Last updated {lastUpdatedAt ? formatClockTime(lastUpdatedAt) : '--:--:--'}
          </span>
          {isDocumentHidden && refreshIntervalMs > 0 ? (
            <span className="live-paused-badge">Paused (hidden)</span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
