import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { SESSION_STATE_META } from '../../../../constants/status';
import { buildWeekdaySeries } from '../../../../utils/peakShape';
import { formatHours } from '../../../../utils/time';

function WeekdayTooltip({ active, payload, isDark }) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const item = payload[0] && payload[0].payload ? payload[0].payload : null;
  if (!item) {
    return null;
  }

  return (
    <div className={'live-chart-tooltip' + (isDark ? ' dark' : '')}>
      <div className="live-chart-tooltip-label">{item.weekdayFull}</div>
      <div>Avg users: {item.avgUsers}</div>
      <div>Peak users: {item.peakUsers}</div>
      <div>Active hours: {formatHours(item.totalActiveHours)}</div>
    </div>
  );
}

export default function WeekdayChart({ data, isDark, isLoading }) {
  const series = useMemo(() => buildWeekdaySeries(data), [data]);

  if (isLoading) {
    return (
      <div className="live-chart-card">
        <h3 className="live-chart-title">By Weekday</h3>
        <div className="live-chart-skeleton" aria-hidden="true" />
      </div>
    );
  }

  const barColor = isDark
    ? SESSION_STATE_META.active.darkColor
    : SESSION_STATE_META.active.color;
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStroke = isDark ? '#2e3446' : '#e2e8f0';

  return (
    <div className="live-chart-card">
      <div className="live-chart-header">
        <h3 className="live-chart-title">By Weekday</h3>
        <span className="live-chart-meta">Total active hours</span>
      </div>

      <div className="live-chart-body">
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={series} margin={{ top: 8, right: 12, left: -8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis
              dataKey="weekdayLabel"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              axisLine={{ stroke: gridStroke }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: axisTickColor, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<WeekdayTooltip isDark={isDark} />} />
            <Bar
              dataKey="totalActiveHours"
              name="Active hours"
              fill={barColor}
              radius={[4, 4, 0, 0]}
              maxBarSize={42}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
