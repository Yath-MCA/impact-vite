import { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { SESSION_STATE_META } from '../../../../constants/status';
import { buildHourProfileSeries } from '../../../../utils/peakShape';

function HourTooltip({ active, payload, isDark }) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const first = payload[0] && payload[0].payload ? payload[0].payload : null;
  const title = first ? first.hourRange : '';

  return (
    <div className={'live-chart-tooltip' + (isDark ? ' dark' : '')}>
      <div className="live-chart-tooltip-label">{title}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="report-tooltip-row">
          <span
            className="report-tooltip-swatch"
            style={{ backgroundColor: entry.color }}
          />
          <span>{entry.name}: </span>
          <strong>{entry.value} users</strong>
        </div>
      ))}
    </div>
  );
}

export default function HourProfileChart({ data, isDark, isLoading }) {
  const series = useMemo(() => buildHourProfileSeries(data), [data]);

  if (isLoading) {
    return (
      <div className="live-chart-card">
        <h3 className="live-chart-title">Hour-of-Day Profile</h3>
        <div className="live-chart-skeleton" aria-hidden="true" />
      </div>
    );
  }

  const avgColor = isDark
    ? SESSION_STATE_META.active.darkColor
    : SESSION_STATE_META.active.color;
  const peakColor = isDark ? '#60a5fa' : '#2563eb';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStroke = isDark ? '#2e3446' : '#e2e8f0';

  return (
    <div className="live-chart-card">
      <div className="live-chart-header">
        <h3 className="live-chart-title">Hour-of-Day Profile</h3>
        <span className="live-chart-meta">All days (00:00–23:00)</span>
      </div>

      <div className="live-chart-body">
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={series} margin={{ top: 8, right: 12, left: -10, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis
              dataKey="hourLabel"
              tick={{ fill: axisTickColor, fontSize: 11 }}
              axisLine={{ stroke: gridStroke }}
              tickLine={false}
              interval={2}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: axisTickColor, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<HourTooltip isDark={isDark} />} />
            <Legend
              wrapperStyle={{ fontSize: 12 }}
              formatter={(value) => (
                <span style={{ color: isDark ? '#cbd5e1' : '#334155' }}>
                  {value}
                </span>
              )}
            />
            <Area
              type="monotone"
              dataKey="peakUsers"
              name="Peak users"
              stroke={peakColor}
              fill={peakColor}
              fillOpacity={0.14}
              strokeWidth={2}
            />
            <Area
              type="monotone"
              dataKey="avgUsers"
              name="Avg users"
              stroke={avgColor}
              fill={avgColor}
              fillOpacity={0.24}
              strokeWidth={2.5}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
