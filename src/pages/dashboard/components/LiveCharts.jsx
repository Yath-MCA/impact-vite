import { useMemo } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { SESSION_STATES, SESSION_STATE_META } from '../../../constants/status';

function ChartTooltip({ active, payload, label, isDark }) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const first = payload[0];
  const itemName = label || (first && first.name) || '';
  const itemValue = first && first.value !== undefined ? first.value : 0;

  return (
    <div className={'live-chart-tooltip' + (isDark ? ' dark' : '')}>
      <div className="live-chart-tooltip-label">{itemName}</div>
      <div className="live-chart-tooltip-value">{itemValue} users</div>
    </div>
  );
}

function ChartCardSkeleton({ title }) {
  return (
    <div className="live-chart-card">
      <h3 className="live-chart-title">{title}</h3>
      <div className="live-chart-skeleton" aria-hidden="true" />
    </div>
  );
}

function countActiveUsersByField(users, field) {
  const counts = {};
  const list = Array.isArray(users) ? users : [];
  for (let i = 0; i < list.length; i += 1) {
    const user = list[i];
    if (user.state !== SESSION_STATES.ACTIVE) {
      continue;
    }
    const key = user[field] || 'Unknown';
    counts[key] = (counts[key] || 0) + 1;
  }

  return Object.keys(counts)
    .map((key) => ({ name: key, count: counts[key] }))
    .sort((a, b) => {
      if (b.count !== a.count) {
        return b.count - a.count;
      }
      return a.name.localeCompare(b.name);
    });
}

export default function LiveCharts({ users, kpis, isDark, isLoading }) {
  const stateData = useMemo(() => {
    const activeCount = kpis && kpis.activeUsers ? kpis.activeUsers : 0;
    const idleCount = kpis && kpis.idleUsers ? kpis.idleUsers : 0;
    const staleCount = kpis && kpis.staleUsers ? kpis.staleUsers : 0;

    return [
      {
        key: SESSION_STATES.ACTIVE,
        name: SESSION_STATE_META.active.label,
        value: activeCount,
        color: isDark ? SESSION_STATE_META.active.darkColor : SESSION_STATE_META.active.color,
      },
      {
        key: SESSION_STATES.IDLE,
        name: SESSION_STATE_META.idle.label,
        value: idleCount,
        color: isDark ? SESSION_STATE_META.idle.darkColor : SESSION_STATE_META.idle.color,
      },
      {
        key: SESSION_STATES.STALE,
        name: SESSION_STATE_META.stale.label,
        value: staleCount,
        color: isDark ? SESSION_STATE_META.stale.darkColor : SESSION_STATE_META.stale.color,
      },
    ];
  }, [kpis, isDark]);

  const activeByClient = useMemo(() => countActiveUsersByField(users, 'client'), [users]);
  const activeByRole = useMemo(() => countActiveUsersByField(users, 'rolename'), [users]);

  if (isLoading) {
    return (
      <section className="live-charts-grid" aria-label="Activity charts loading">
        <ChartCardSkeleton title="Users by State" />
        <ChartCardSkeleton title="Active Users by Client" />
        <ChartCardSkeleton title="Active Users by Role" />
      </section>
    );
  }

  const totalUsers = stateData.reduce((acc, item) => acc + item.value, 0);
  const nonZeroStateData = stateData.filter((item) => item.value > 0);
  const activeColor = isDark ? SESSION_STATE_META.active.darkColor : SESSION_STATE_META.active.color;
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStroke = isDark ? '#2e3446' : '#e2e8f0';

  return (
    <section className="live-charts-grid" aria-label="Activity charts">
      <div className="live-chart-card">
        <div className="live-chart-header">
          <h3 className="live-chart-title">Users by State</h3>
          <span className="live-chart-meta">{totalUsers} total</span>
        </div>
        {totalUsers === 0 ? (
          <div className="live-chart-empty">No open users match current filters.</div>
        ) : (
          <div className="live-chart-body">
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie
                  data={nonZeroStateData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {nonZeroStateData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip isDark={isDark} />} />
                <Legend
                  verticalAlign="bottom"
                  height={28}
                  formatter={(value) => (
                    <span style={{ color: isDark ? '#cbd5e1' : '#334155', fontSize: 12 }}>
                      {value}
                    </span>
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="live-chart-card">
        <div className="live-chart-header">
          <h3 className="live-chart-title">Active Users by Client</h3>
          <span className="live-chart-meta">{activeByClient.length} clients</span>
        </div>
        {activeByClient.length === 0 ? (
          <div className="live-chart-empty">No active users for current filters.</div>
        ) : (
          <div className="live-chart-body">
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={activeByClient} margin={{ top: 8, right: 12, left: -12, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                  interval={0}
                  angle={activeByClient.length > 5 ? -20 : 0}
                  textAnchor={activeByClient.length > 5 ? 'end' : 'middle'}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip isDark={isDark} />} />
                <Bar dataKey="count" name="Active users" fill={activeColor} radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="live-chart-card">
        <div className="live-chart-header">
          <h3 className="live-chart-title">Active Users by Role</h3>
          <span className="live-chart-meta">{activeByRole.length} roles</span>
        </div>
        {activeByRole.length === 0 ? (
          <div className="live-chart-empty">No active users for current filters.</div>
        ) : (
          <div className="live-chart-body">
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={activeByRole} margin={{ top: 8, right: 12, left: -12, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                  interval={0}
                  angle={activeByRole.length > 5 ? -20 : 0}
                  textAnchor={activeByRole.length > 5 ? 'end' : 'middle'}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisTickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip isDark={isDark} />} />
                <Bar dataKey="count" name="Active users" fill={activeColor} radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
