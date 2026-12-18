import { FiCheck, FiDownload } from 'react-icons/fi';
import MultiSelectDropdown from '../MultiSelectDropdown';
import { MONTH_OPTIONS, getDateRangePreset } from '../../../../utils/time';

export const PERIOD_OPTIONS = [
  { value: 'month', label: 'Monthly' },
  { value: 'quarter', label: 'Quarterly' },
  { value: 'half', label: 'Half-yearly' },
];

export const DATE_PRESET_OPTIONS = [
  { value: 'this_quarter', label: 'This quarter' },
  { value: 'last_quarter', label: 'Last quarter' },
  { value: 'this_half', label: 'This half' },
  { value: 'last_half', label: 'Last half' },
  { value: 'ytd', label: 'YTD' },
  { value: 'last_12_months', label: 'Last 12 months' },
  { value: 'custom', label: 'Custom' },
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

export default function ReportFilterBar({
  draft,
  onDraftChange,
  onApply,
  onExportCsv,
  clientOptions,
  roleOptions,
  isFetching,
  hasPendingChanges,
  hasExportRows,
}) {
  const mergedClients = mergeOptions(clientOptions, draft.clients);
  const mergedRoles = mergeOptions(roleOptions, draft.roles);

  const handlePresetChange = (nextPreset) => {
    if (nextPreset === 'custom') {
      onDraftChange({ ...draft, preset: 'custom' });
      return;
    }
    const range = getDateRangePreset(nextPreset, draft.fyStartMonth);
    onDraftChange({
      ...draft,
      preset: nextPreset,
      from: range.from,
      to: range.to,
    });
  };

  const handleFyMonthChange = (nextMonth) => {
    const monthNum = Number(nextMonth) || 1;
    if (draft.preset && draft.preset !== 'custom') {
      const range = getDateRangePreset(draft.preset, monthNum);
      onDraftChange({
        ...draft,
        fyStartMonth: monthNum,
        from: range.from,
        to: range.to,
      });
    } else {
      onDraftChange({
        ...draft,
        fyStartMonth: monthNum,
      });
    }
  };

  return (
    <section className="report-filter-bar" aria-label="Activity report filters">
      <div className="report-filter-row">
        <div className="report-filter-group">
          <span className="live-filter-label">Period</span>
          <div className="report-segmented" role="group" aria-label="Report period">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={
                  'report-segment-btn' + (draft.period === opt.value ? ' active' : '')
                }
                aria-pressed={draft.period === opt.value}
                onClick={() => onDraftChange({ ...draft, period: opt.value })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <label className="live-threshold-field">
          <span className="live-filter-label">Date Range</span>
          <select
            value={draft.preset}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="live-select-input report-select-wide"
            aria-label="Date range preset"
          >
            {DATE_PRESET_OPTIONS.map((opt) => (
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
          <span className="live-filter-label">Fiscal Start</span>
          <select
            value={draft.fyStartMonth}
            onChange={(e) => handleFyMonthChange(e.target.value)}
            className="live-select-input"
            aria-label="Fiscal start month"
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>

        <label className="live-threshold-field">
          <span className="live-filter-label">FY Label</span>
          <select
            value={draft.labelStyle || 'start'}
            onChange={(e) =>
              onDraftChange({ ...draft, labelStyle: e.target.value })
            }
            className="live-select-input"
            aria-label="Fiscal year label style"
          >
            <option value="start">Start year</option>
            <option value="end">End year</option>
          </select>
        </label>
      </div>

      <div className="report-filter-actions">
        <button
          type="button"
          className={
            'live-btn live-btn-primary' + (hasPendingChanges ? ' report-apply-pending' : '')
          }
          onClick={onApply}
          disabled={isFetching || !draft.from || !draft.to}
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
