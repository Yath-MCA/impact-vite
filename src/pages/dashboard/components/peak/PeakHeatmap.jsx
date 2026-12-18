import { useMemo, useState } from 'react';
import {
  PEAK_METRICS,
  fillHeatmapGrid,
} from '../../../../utils/peakShape';
import { formatHours, formatTimezoneLabel } from '../../../../utils/time';

function getCellBackground(intensity, isDark) {
  if (!intensity || intensity <= 0) {
    return isDark ? '#162032' : '#f1f5f9';
  }
  if (isDark) {
    const alpha = (0.18 + intensity * 0.72).toFixed(2);
    return 'rgba(34, 197, 94, ' + alpha + ')';
  }
  const alphaLight = (0.14 + intensity * 0.76).toFixed(2);
  return 'rgba(22, 163, 74, ' + alphaLight + ')';
}

function getCellTextColor(intensity, isDark) {
  if (!intensity || intensity <= 0) {
    return isDark ? '#64748b' : '#94a3b8';
  }
  if (isDark) {
    return intensity > 0.5 ? '#ffffff' : '#dcfce7';
  }
  return intensity > 0.55 ? '#ffffff' : '#14532d';
}

function formatMetricBadge(value, metric) {
  if (!value || value <= 0) {
    return '';
  }
  if (metric === PEAK_METRICS.PEAK_USERS) {
    return String(Math.round(value));
  }
  return value >= 10 ? String(Math.round(value)) : value.toFixed(1);
}

function formatMetricDisplay(value, metric) {
  if (metric === PEAK_METRICS.ACTIVE_HOURS) {
    return formatHours(value);
  }
  if (metric === PEAK_METRICS.PEAK_USERS) {
    return String(Math.round(value)) + ' users';
  }
  return Number(value).toFixed(1) + ' users';
}

export default function PeakHeatmap({
  cells,
  metric,
  timezone,
  from,
  to,
  dayCounts,
  highlightedCellKey,
  onSelectCell,
  isDark,
}) {
  const [showNumbers, setShowNumbers] = useState(false);
  const [activeCell, setActiveCell] = useState(null);

  const grid = useMemo(() => fillHeatmapGrid(cells, metric), [cells, metric]);

  const hours = [];
  for (let h = 0; h < 24; h += 1) {
    hours.push(h < 10 ? '0' + String(h) : String(h));
  }

  const mondayCount = dayCounts && dayCounts[1] ? dayCounts[1] : 0;

  return (
    <section className="live-chart-card peak-heatmap-card" aria-label="Weekday by hour heatmap">
      <div className="peak-heatmap-header">
        <div>
          <h3 className="live-chart-title">Activity Heatmap (Weekday &times; Hour of Day)</h3>
          <p className="peak-heatmap-subtitle">
            Top 3 slots outlined &middot; Hover or focus any cell for details
          </p>
        </div>

        <div className="peak-heatmap-controls">
          <label className="peak-toggle-label">
            <input
              type="checkbox"
              checked={showNumbers}
              onChange={(e) => setShowNumbers(e.target.checked)}
            />
            <span>Show numbers</span>
          </label>

          <div className="peak-legend" aria-label="Color scale legend">
            <span className="peak-legend-label">0</span>
            <div className="peak-legend-ramp" aria-hidden="true">
              {[0, 0.25, 0.5, 0.75, 1].map((step) => (
                <span
                  key={step}
                  className="peak-legend-swatch"
                  style={{ backgroundColor: getCellBackground(step, isDark) }}
                />
              ))}
            </div>
            <span className="peak-legend-label">
              {formatMetricDisplay(grid.maxValue, metric)}
            </span>
          </div>
        </div>
      </div>

      <div className="peak-heatmap-scroll">
        <div className="peak-heatmap-grid" role="grid" aria-label="Weekday and hour activity matrix">
          <div className="peak-heatmap-corner" role="columnheader">
            Day / Hr
          </div>
          {hours.map((hrLabel, hIdx) => (
            <div key={hIdx} className="peak-heatmap-hour-head" role="columnheader">
              {hrLabel}
            </div>
          ))}

          {grid.rows.map((row) => (
            <div key={row.weekday} className="peak-heatmap-row-group" role="row">
              <div className="peak-heatmap-day-label" role="rowheader">
                {row.weekdayLabel}
              </div>

              {row.cells.map((cell) => {
                const isSelected = highlightedCellKey === cell.key;
                const bg = getCellBackground(cell.intensity, isDark);
                const fg = getCellTextColor(cell.intensity, isDark);
                const labelText =
                  cell.weekdayLabel +
                  ' ' +
                  cell.hourRange +
                  ': avg ' +
                  cell.avgUsers +
                  ' users, peak ' +
                  cell.peakUsers +
                  ' users, avg ' +
                  cell.avgSessions +
                  ' sessions, ' +
                  formatHours(cell.totalActiveHours);

                return (
                  <button
                    key={cell.key}
                    type="button"
                    role="gridcell"
                    className={
                      'peak-heatmap-cell' +
                      (cell.isTop3 ? ' is-top3' : '') +
                      (isSelected ? ' is-selected' : '')
                    }
                    style={{ backgroundColor: bg, color: fg }}
                    aria-label={labelText}
                    onMouseEnter={() => setActiveCell(cell)}
                    onFocus={() => setActiveCell(cell)}
                    onMouseLeave={() => setActiveCell(null)}
                    onClick={() => {
                      setActiveCell(cell);
                      if (typeof onSelectCell === 'function') {
                        onSelectCell(cell.key);
                      }
                    }}
                  >
                    {showNumbers ? formatMetricBadge(cell.value, metric) : ''}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {activeCell ? (
        <div className="peak-cell-inspector" role="status">
          <strong>
            {activeCell.weekdayLabel} {activeCell.hourRange}
          </strong>
          <span>Avg users: {activeCell.avgUsers}</span>
          <span>Peak users: {activeCell.peakUsers}</span>
          <span>Avg sessions: {activeCell.avgSessions}</span>
          <span>Active hours: {formatHours(activeCell.totalActiveHours)}</span>
        </div>
      ) : (
        <div className="peak-cell-inspector is-idle">
          <span>Select or focus a cell to inspect its hourly metrics.</span>
        </div>
      )}

      <div className="peak-notes-strip">
        <span>
          <strong>Timezone:</strong> {formatTimezoneLabel(timezone)}
        </span>
        <span>
          <strong>Range:</strong> {from || '—'} to {to || '—'}
        </span>
        <span>
          avg = average distinct users over all{' '}
          {mondayCount > 0 ? mondayCount : 'N'} &lt;weekday&gt;s in range
        </span>
      </div>
    </section>
  );
}
