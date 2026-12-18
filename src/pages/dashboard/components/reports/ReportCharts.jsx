import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  REPORT_CHART_PALETTE,
  REPORT_CHART_PALETTE_DARK,
  SESSION_STATE_META,
} from '../../../../constants/status';
import { formatHours, formatInteger } from '../../../../utils/time';
import {
  buildClientRoleMatrix,
  buildHoursByPeriodSeries,
  buildStackedSeries,
} from '../../../../utils/reportShape';
import ClientRoleHeatmap from './ClientRoleHeatmap';

function ReportChartTooltip({ active, payload, label, valueKind, isDark }) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  return (
    <div className={'live-chart-tooltip' + (isDark ? ' dark' : '')}>
      <div className="live-chart-tooltip-label">{label}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey || entry.name} className="report-tooltip-row">
          <span
            className="report-tooltip-swatch"
            style={{ backgroundColor: entry.color || '#16a34a' }}
          />
          <span>{entry.name}: </span>
          <strong>
            {valueKind === 'users'
              ? formatInteger(entry.value) + ' users'
              : formatHours(entry.value)}
          </strong>
        </div>
      ))}
    </div>
  );
}

function ChartSkeleton({ title }) {
  return (
    <div className="live-chart-card">
      <h3 className="live-chart-title">{title}</h3>
      <div className="live-chart-skeleton" aria-hidden="true" />
    </div>
  );
}

export default function ReportCharts({ report, isDark, isLoading }) {
  const periodSeries = useMemo(() => buildHoursByPeriodSeries(report), [report]);
  const clientStacked = useMemo(
    () =>
      buildStackedSeries(
        report ? report.byClient : [],
        'client',
        report ? report.buckets : []
      ),
    [report]
  );
  const roleStacked = useMemo(
    () =>
      buildStackedSeries(
        report ? report.byRole : [],
        'rolename',
        report ? report.buckets : []
      ),
    [report]
  );
  const clientRoleMatrix = useMemo(
    () => buildClientRoleMatrix(report ? report.byClientRole : []),
    [report]
  );

  if (isLoading) {
    return (
      <section className="report-charts-wrap" aria-label="Report charts loading">
        <div className="report-charts-grid">
          <ChartSkeleton title="Hours per Period" />
          <ChartSkeleton title="Active Users per Period" />
          <ChartSkeleton title="Client-wise Hours by Period" />
          <ChartSkeleton title="Role-wise Hours by Period" />
        </div>
        <ChartSkeleton title="Client &times; Role Active Hours Matrix" />
      </section>
    );
  }

  const palette = isDark ? REPORT_CHART_PALETTE_DARK : REPORT_CHART_PALETTE;
  const activeGreen = isDark
    ? SESSION_STATE_META.active.darkColor
    : SESSION_STATE_META.active.color;
  const usersBlue = isDark ? '#60a5fa' : '#2563eb';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStroke = isDark ? '#2e3446' : '#e2e8f0';

  return (
    <section className="report-charts-wrap" aria-label="Activity report charts">
      <div className="report-charts-grid">
        <div className="live-chart-card">
          <div className="live-chart-header">
            <h3 className="live-chart-title">Hours per Period</h3>
            <span className="live-chart-meta">{periodSeries.length} periods</span>
          </div>
          {periodSeries.length === 0 ? (
            <div className="live-chart-empty">No hours recorded in this range.</div>
          ) : (
            <div className="live-chart-body">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={periodSeries}
                  margin={{ top: 8, right: 12, left: -4, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<ReportChartTooltip valueKind="hours" isDark={isDark} />}
                  />
                  <Bar
                    dataKey="hours"
                    name="Active hours"
                    fill={activeGreen}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="live-chart-card">
          <div className="live-chart-header">
            <h3 className="live-chart-title">Active Users per Period</h3>
            <span className="live-chart-meta">{periodSeries.length} periods</span>
          </div>
          {periodSeries.length === 0 ? (
            <div className="live-chart-empty">No user activity in this range.</div>
          ) : (
            <div className="live-chart-body">
              <ResponsiveContainer width="100%" height={240}>
                <LineChart
                  data={periodSeries}
                  margin={{ top: 8, right: 12, left: -8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<ReportChartTooltip valueKind="users" isDark={isDark} />}
                  />
                  <Line
                    type="monotone"
                    dataKey="users"
                    name="Distinct users"
                    stroke={usersBlue}
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: usersBlue }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="live-chart-card">
          <div className="live-chart-header">
            <h3 className="live-chart-title">Client-wise Hours by Period</h3>
            <span className="live-chart-meta">{clientStacked.keys.length} clients</span>
          </div>
          {clientStacked.data.length === 0 || clientStacked.keys.length === 0 ? (
            <div className="live-chart-empty">No client breakdown for this range.</div>
          ) : (
            <div className="live-chart-body">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={clientStacked.data}
                  margin={{ top: 8, right: 12, left: -4, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="bucket"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<ReportChartTooltip valueKind="hours" isDark={isDark} />}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 12 }}
                    formatter={(value) => (
                      <span style={{ color: isDark ? '#cbd5e1' : '#334155' }}>
                        {value}
                      </span>
                    )}
                  />
                  {clientStacked.keys.map((clientKey, idx) => (
                    <Bar
                      key={clientKey}
                      dataKey={clientKey}
                      stackId="client"
                      fill={palette[idx % palette.length]}
                      maxBarSize={48}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="live-chart-card">
          <div className="live-chart-header">
            <h3 className="live-chart-title">Role-wise Hours by Period</h3>
            <span className="live-chart-meta">{roleStacked.keys.length} roles</span>
          </div>
          {roleStacked.data.length === 0 || roleStacked.keys.length === 0 ? (
            <div className="live-chart-empty">No role breakdown for this range.</div>
          ) : (
            <div className="live-chart-body">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={roleStacked.data}
                  margin={{ top: 8, right: 12, left: -4, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="bucket"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<ReportChartTooltip valueKind="hours" isDark={isDark} />}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 12 }}
                    formatter={(value) => (
                      <span style={{ color: isDark ? '#cbd5e1' : '#334155' }}>
                        {value}
                      </span>
                    )}
                  />
                  {roleStacked.keys.map((roleKey, idx) => (
                    <Bar
                      key={roleKey}
                      dataKey={roleKey}
                      stackId="role"
                      fill={palette[idx % palette.length]}
                      maxBarSize={48}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <ClientRoleHeatmap matrix={clientRoleMatrix} isDark={isDark} />
    </section>
  );
}
