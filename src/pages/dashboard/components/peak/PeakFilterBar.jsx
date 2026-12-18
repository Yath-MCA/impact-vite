import { FiCheck, FiDownload } from 'react-icons/fi';
import MultiSelectDropdown from '../MultiSelectDropdown';
import { PEAK_METRICS } from '../../../../utils/peakShape';
import {
  formatTimezoneLabel,
  getBrowserTimezone,
  getRollingDaysPreset,
} from '../../../../utils/time';

export const PEAK_PRESET_OPTIONS = [
  { value: 'last_7_days', label: 'Last 7 days', days: 7 },
  { value: 'last_30_days', label: 'Last 30 days', days: 30 },
  { value: 'last_90_days', label: 'Last 90 days', days: 90 },
  { value: 'last_12_months', label: 'Last 12 months', days: 365 },
  { value: 'custom', label: 'Custom', days: null },
];

export const PEAK_METRIC_OPTIONS = [
  { value: PEAK_METRICS.AVG_USERS, label: 'Avg users' },
  { value: PEAK_METRICS.PEAK_USERS, label: 'Peak users' },
  { value: PEAK_METRICS.ACTIVE_HOURS, label: 'Active hours' },
];

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Australia/Sydney',
];

function mergeOptions(available, selected) {
  const set = new Set(Array.isArray(available) ? available : []);
  const sel = Array.isArray(selected) ? selected : [];
  for (let i = 0; i < sel.length; i += 1) {
    if (sel[i]) {
      set.add(sel[i]);
    }
  }
  return Array.from(set).sort();
}

export default function PeakFilterBar({
  draft,
  onDraftChange,
  onApply,
  onExportCsv,
  clientOptions,
  roleOptions,
  metric,
  onMetricChange,
  isFetching,
  hasPendingChanges,
  hasExportRows,
}) {
  const browserTz = getBrowserTimezone();
  const tzOptionsSet = new Set([browserTz].concat(COMMON_TIMEZONES));
  const tzOptions = Array.from(tzOptionsSet);
  const isCustomTz = !tzOptionsSet.has(draft.timezone);

  const mergedClients = mergeOptions(clientOptions, draft.clients);
  const mergedRoles = mergeOptions(roleOptions, draft.roles);

  const handlePresetChange = (nextPreset) => {
    if (nextPreset === 'custom') {
      onDraftChange({ ...draft, preset: 'custom' });
      return;
    }
    const found = PEAK_PRESET_OPTIONS.find((opt) => opt.value === nextPreset);
    const days = found && found.days ? found.days : 30;
    const range = getRollingDaysPreset(days);
    onDraftChange({
      ...draft,
      preset: nextPreset,
      from: range.from,
      to: range.to,
    });
  };

  const handleTimezoneSelect = (val) => {
    if (val === '__custom__') {
      onDraftChange({ ...draft, timezoneMode: 'custom', timezone: '' });
    } else {
      onDraftChange({ ...draft, timezoneMode: 'preset', timezone: val });
    }
  };

  return (
    <section className="report-filter-bar" aria-label="Peak hours filters">
      <div className="report-filter-row">
        <label className="live-threshold-field">
          <span className="live-filter-label">Date Range</span>
          <select
            value={draft.preset}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="live-select-input report-select-wide"
            aria-label="Date range preset"
          >
            {PEAK_PRESET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="live-threshold-field">
          <span className="live-filter-label">From</span>
          <input
            type="date"
            value={draft.from}
            onChange={(e) =>
              onDraftChange({ ...draft, preset: 'custom', from: e.target.value })
            }
            className="report-date-input"
            aria-label="From date"
          />
        </label>

        <label className="live-threshold-field">
          <span className="live-filter-label">To</span>
          <input
            type="date"
            value={draft.to}
            onChange={(e) =>
              onDraftChange({ ...draft, preset: 'custom', to: e.target.value })
            }
            className="report-date-input"
            aria-label="To date"
          />
        </label>

        <MultiSelectDropdown
          label="Client"
          options={mergedClients}
          selected={draft.clients}
          onChange={(nextClients) => onDraftChange({ ...draft, clients: nextClients })}
          placeholder="All clients"
        />

        <MultiSelectDropdown
          label="Role"
          options={mergedRoles}
          selected={draft.roles}
          onChange={(nextRoles) => onDraftChange({ ...draft, roles: nextRoles })}
          placeholder="All roles"
        />

        <label className="live-threshold-field">
          <span className="live-filter-label">Timezone</span>
          <select
            value={
              draft.timezoneMode === 'custom' || isCustomTz
                ? '__custom__'
                : draft.timezone
            }
            onChange={(e) => handleTimezoneSelect(e.target.value)}
            className="live-select-input peak-tz-select"
            aria-label="Timezone"
          >
            {tzOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz === browserTz ? 'Browser: ' + formatTimezoneLabel(tz) : formatTimezoneLabel(tz)}
              </option>
            ))}
            <option value="__custom__">Custom IANA…</option>
          </select>
        </label>

        {draft.timezoneMode === 'custom' || isCustomTz ? (
          <label className="live-threshold-field">
            <span className="live-filter-label">Custom IANA</span>
            <input
              type="text"
              value={draft.timezone}
              onChange={(e) =>
                onDraftChange({
                  ...draft,
                  timezoneMode: 'custom',
                  timezone: e.target.value,
                })
              }
              placeholder="e.g. Europe/Paris"
              className="report-date-input peak-tz-input"
              aria-label="Custom IANA timezone"
            />
          </label>
        ) : null}

        <div className="report-filter-group">
          <span className="live-filter-label">Metric</span>
          <div className="report-segmented" role="group" aria-label="Heatmap metric">
            {PEAK_METRIC_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={
                  'report-segment-btn' + (metric === opt.value ? ' active' : '')
                }
                aria-pressed={metric === opt.value}
                onClick={() => onMetricChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="report-filter-actions">
        <button
          type="button"
          className={
            'live-btn live-btn-primary' + (hasPendingChanges ? ' report-apply-pending' : '')
          }
          onClick={onApply}
          disabled={
            isFetching || !draft.from || !draft.to || !String(draft.timezone || '').trim()
          }
        >
          <FiCheck />
          <span>{isFetching ? 'Loading…' : 'Apply'}</span>
        </button>

        <button
          type="button"
          className="live-btn live-btn-secondary"
          onClick={onExportCsv}
          disabled={!hasExportRows}
        >
          <FiDownload />
          <span>Export CSV</span>
        </button>
      </div>
    </section>
  );
}
