import { formatHours } from '../../../../utils/time';

function computeCellStyle(hours, maxHours, isDark) {
  if (!hours || maxHours <= 0) {
    return {
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.08)' : '#f8fafc',
      color: isDark ? '#64748b' : '#94a3b8',
    };
  }
  const ratio = Math.min(1, Math.max(0.08, hours / maxHours));
  if (isDark) {
    const alpha = (0.14 + ratio * 0.52).toFixed(2);
    return {
      backgroundColor: 'rgba(34, 197, 94, ' + alpha + ')',
      color: ratio > 0.55 ? '#ffffff' : '#dcfce7',
    };
  }
  const alphaLight = (0.1 + ratio * 0.55).toFixed(2);
  return {
    backgroundColor: 'rgba(22, 163, 74, ' + alphaLight + ')',
    color: ratio > 0.58 ? '#ffffff' : '#14532d',
  };
}

export default function ClientRoleHeatmap({ matrix, isDark }) {
  const clients = matrix && Array.isArray(matrix.clients) ? matrix.clients : [];
  const roles = matrix && Array.isArray(matrix.roles) ? matrix.roles : [];
  const cells = matrix && matrix.cells ? matrix.cells : {};
  const maxHours = matrix && matrix.maxHours ? matrix.maxHours : 0;
  const rowTotals = matrix && matrix.rowTotals ? matrix.rowTotals : {};
  const colTotals = matrix && matrix.colTotals ? matrix.colTotals : {};
  const grandTotal = matrix && matrix.grandTotal ? matrix.grandTotal : 0;

  return (
    <div className="live-chart-card report-heatmap-card">
      <div className="live-chart-header">
        <h3 className="live-chart-title">Client &times; Role Active Hours Matrix</h3>
        <span className="live-chart-meta">
          {clients.length} clients &middot; {roles.length} roles
        </span>
      </div>

      {clients.length === 0 || roles.length === 0 ? (
        <div className="live-chart-empty">No Client &times; Role data for selected range.</div>
      ) : (
        <div className="report-heatmap-scroll">
          <table className="report-heatmap-table">
            <thead>
              <tr>
                <th className="report-heatmap-corner">Client / Role</th>
                {roles.map((role) => (
                  <th key={role} className="report-heatmap-col-head">
                    {role}
                  </th>
                ))}
                <th className="report-heatmap-total-head">Total</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => (
                <tr key={client}>
                  <th className="report-heatmap-row-head">{client}</th>
                  {roles.map((role) => {
                    const entry =
                      cells[client] && cells[client][role]
                        ? cells[client][role]
                        : null;
                    const hours = entry ? entry.hours : 0;
                    const sessions = entry ? entry.sessions : 0;
                    const style = computeCellStyle(hours, maxHours, isDark);

                    return (
                      <td
                        key={role}
                        className="report-heatmap-cell"
                        style={style}
                        title={
                          client +
                          ' / ' +
                          role +
                          ': ' +
                          formatHours(hours) +
                          ' (' +
                          sessions +
                          ' sessions)'
                        }
                      >
                        {hours > 0 ? formatHours(hours) : '—'}
                      </td>
                    );
                  })}
                  <td className="report-heatmap-row-total">
                    {formatHours(rowTotals[client] || 0)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th className="report-heatmap-row-head">Total</th>
                {roles.map((role) => (
                  <td key={role} className="report-heatmap-col-total">
                    {formatHours(colTotals[role] || 0)}
                  </td>
                ))}
                <td className="report-heatmap-grand-total">
                  {formatHours(grandTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
