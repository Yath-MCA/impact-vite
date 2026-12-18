import { safeGet } from './safe';

function toNumber(val, fallback) {
  const def = fallback === undefined ? 0 : fallback;
  if (val === null || val === undefined || val === '') {
    return def;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : def;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function sortBucketsAsc(buckets) {
  const list = Array.isArray(buckets) ? buckets.slice() : [];
  list.sort((a, b) => {
    const la = String(safeGet(a, 'label', ''));
    const lb = String(safeGet(b, 'label', ''));
    return la.localeCompare(lb);
  });
  return list;
}

/**
 * Computes the 6 range KPIs:
 * - Reads Active users, Sessions, Documents, and Total hours from `report.totals`
 *   (distinct counts over the whole range).
 * - Falls back to summing `buckets` when `report.totals` is absent (older backend)
 *   and flags `isApproximateTotals: true`.
 * - Uses `buckets` exclusively for "change vs previous bucket".
 */
export function computeReportKpis(report) {
  const buckets = sortBucketsAsc(safeGet(report, 'buckets', []));
  const totalsObj = safeGet(report, 'totals', null);
  const hasTotals =
    totalsObj !== null &&
    totalsObj !== undefined &&
    typeof totalsObj === 'object' &&
    !Array.isArray(totalsObj);

  if (!hasTotals && buckets.length === 0) {
    return {
      totalHours: 0,
      activeUsers: 0,
      sessions: 0,
      documents: 0,
      avgHoursPerUser: 0,
      changePct: null,
      latestBucketLabel: '',
      previousBucketLabel: '',
      bucketCount: 0,
      isApproximateTotals: false,
    };
  }

  let totalHours = 0;
  let activeUsers = 0;
  let sessions = 0;
  let documents = 0;

  if (hasTotals) {
    totalHours = round2(toNumber(safeGet(totalsObj, 'hours', 0), 0));
    activeUsers = toNumber(safeGet(totalsObj, 'users', 0), 0);
    sessions = toNumber(safeGet(totalsObj, 'sessions', 0), 0);
    documents = toNumber(safeGet(totalsObj, 'docs', 0), 0);
  } else {
    for (let i = 0; i < buckets.length; i += 1) {
      const b = buckets[i];
      totalHours += toNumber(safeGet(b, 'hours', 0), 0);
      activeUsers += toNumber(safeGet(b, 'users', 0), 0);
      sessions += toNumber(safeGet(b, 'sessions', 0), 0);
      documents += toNumber(safeGet(b, 'docs', 0), 0);
    }
    totalHours = round2(totalHours);
  }

  const avgHoursPerUser = activeUsers > 0 ? round1(totalHours / activeUsers) : 0;

  let changePct = null;
  let latestBucketLabel =
    buckets.length > 0 ? String(safeGet(buckets[buckets.length - 1], 'label', '')) : '';
  let previousBucketLabel = '';

  if (buckets.length >= 2) {
    const prev = buckets[buckets.length - 2];
    const curr = buckets[buckets.length - 1];
    previousBucketLabel = String(safeGet(prev, 'label', ''));
    latestBucketLabel = String(safeGet(curr, 'label', ''));
    const prevHours = toNumber(safeGet(prev, 'hours', 0), 0);
    const currHours = toNumber(safeGet(curr, 'hours', 0), 0);
    if (prevHours > 0) {
      changePct = round1(((currHours - prevHours) / prevHours) * 100);
    }
  }

  return {
    totalHours: totalHours,
    activeUsers: activeUsers,
    sessions: sessions,
    documents: documents,
    avgHoursPerUser: avgHoursPerUser,
    changePct: changePct,
    latestBucketLabel: latestBucketLabel,
    previousBucketLabel: previousBucketLabel,
    bucketCount: buckets.length,
    isApproximateTotals: !hasTotals && buckets.length > 0,
  };
}

/**
 * Shapes `report.buckets` for period bar (hours) and line (users) charts.
 */
export function buildHoursByPeriodSeries(report) {
  const buckets = sortBucketsAsc(safeGet(report, 'buckets', []));
  return buckets.map((b) => ({
    label: String(safeGet(b, 'label', '')),
    from: String(safeGet(b, 'from', '')),
    to: String(safeGet(b, 'to', '')),
    hours: round2(toNumber(safeGet(b, 'hours', 0), 0)),
    users: toNumber(safeGet(b, 'users', 0), 0),
    sessions: toNumber(safeGet(b, 'sessions', 0), 0),
    docs: toNumber(safeGet(b, 'docs', 0), 0),
  }));
}

/**
 * Pivots `byClient` or `byRole` rows into stacked bar series:
 * `{ data: [{ bucket, KeyA: hours, KeyB: hours }], keys: ['KeyA', 'KeyB'] }`
 */
export function buildStackedSeries(rows, groupField, buckets) {
  const list = Array.isArray(rows) ? rows : [];
  const sortedBuckets = sortBucketsAsc(buckets);
  const bucketLabels = sortedBuckets.map((b) => String(safeGet(b, 'label', '')));
  const bucketSet = new Set(bucketLabels);

  const totalsByGroup = {};
  const byBucket = {};

  for (let i = 0; i < bucketLabels.length; i += 1) {
    byBucket[bucketLabels[i]] = { bucket: bucketLabels[i] };
  }

  for (let j = 0; j < list.length; j += 1) {
    const row = list[j];
    const bucket = String(safeGet(row, 'bucket', ''));
    const groupKey = String(safeGet(row, groupField, 'Unknown')) || 'Unknown';
    const hours = round2(toNumber(safeGet(row, 'hours', 0), 0));

    if (!bucket) {
      continue;
    }
    if (!bucketSet.has(bucket)) {
      bucketSet.add(bucket);
      bucketLabels.push(bucket);
      byBucket[bucket] = { bucket: bucket };
    }

    byBucket[bucket][groupKey] = round2((byBucket[bucket][groupKey] || 0) + hours);
    totalsByGroup[groupKey] = (totalsByGroup[groupKey] || 0) + hours;
  }

  bucketLabels.sort((a, b) => a.localeCompare(b));

  const keys = Object.keys(totalsByGroup).sort((a, b) => {
    const diff = totalsByGroup[b] - totalsByGroup[a];
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  const data = bucketLabels.map((label) => {
    const point = { bucket: label };
    for (let k = 0; k < keys.length; k += 1) {
      const key = keys[k];
      point[key] = byBucket[label] && byBucket[label][key] !== undefined ? byBucket[label][key] : 0;
    }
    return point;
  });

  return { data: data, keys: keys };
}

/**
 * Builds Client x Role matrix aggregated across all periods in `report.byClientRole`.
 */
export function buildClientRoleMatrix(byClientRole) {
  const list = Array.isArray(byClientRole) ? byClientRole : [];
  const clientTotals = {};
  const roleTotals = {};
  const cells = {};
  let maxHours = 0;
  let grandTotal = 0;

  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    const client = String(safeGet(row, 'client', 'Unknown')) || 'Unknown';
    const rolename = String(safeGet(row, 'rolename', 'Unassigned')) || 'Unassigned';
    const hours = toNumber(safeGet(row, 'hours', 0), 0);
    const sessions = toNumber(safeGet(row, 'sessions', 0), 0);
    const users = toNumber(safeGet(row, 'users', 0), 0);

    if (!cells[client]) {
      cells[client] = {};
    }
    if (!cells[client][rolename]) {
      cells[client][rolename] = { hours: 0, sessions: 0, users: 0 };
    }

    cells[client][rolename].hours = round2(cells[client][rolename].hours + hours);
    cells[client][rolename].sessions += sessions;
    cells[client][rolename].users += users;

    clientTotals[client] = round2((clientTotals[client] || 0) + hours);
    roleTotals[rolename] = round2((roleTotals[rolename] || 0) + hours);
    grandTotal = round2(grandTotal + hours);

    if (cells[client][rolename].hours > maxHours) {
      maxHours = cells[client][rolename].hours;
    }
  }

  const clients = Object.keys(clientTotals).sort((a, b) => {
    const diff = clientTotals[b] - clientTotals[a];
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  const roles = Object.keys(roleTotals).sort((a, b) => {
    const diff = roleTotals[b] - roleTotals[a];
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  return {
    clients: clients,
    roles: roles,
    cells: cells,
    maxHours: maxHours,
    rowTotals: clientTotals,
    colTotals: roleTotals,
    grandTotal: grandTotal,
  };
}

/**
 * Extracts unique sorted client & role options from report data for filter dropdowns.
 */
export function extractReportFilterOptions(report) {
  const clientsSet = new Set();
  const rolesSet = new Set();

  const byClient = Array.isArray(safeGet(report, 'byClient', null)) ? report.byClient : [];
  const byRole = Array.isArray(safeGet(report, 'byRole', null)) ? report.byRole : [];
  const byClientRole = Array.isArray(safeGet(report, 'byClientRole', null)) ? report.byClientRole : [];

  for (let i = 0; i < byClient.length; i += 1) {
    const c = safeGet(byClient[i], 'client', '');
    if (c) clientsSet.add(String(c));
  }
  for (let j = 0; j < byRole.length; j += 1) {
    const r = safeGet(byRole[j], 'rolename', '');
    if (r) rolesSet.add(String(r));
  }
  for (let k = 0; k < byClientRole.length; k += 1) {
    const c = safeGet(byClientRole[k], 'client', '');
    const r = safeGet(byClientRole[k], 'rolename', '');
    if (c) clientsSet.add(String(c));
    if (r) rolesSet.add(String(r));
  }

  return {
    clients: Array.from(clientsSet).sort(),
    roles: Array.from(rolesSet).sort(),
  };
}

/**
 * Builds flat AG-Grid rows + pinned Total row for `viewBy`:
 * - 'client'
 * - 'role'
 * - 'clientRole'
 * Computes `avgHoursPerUser` and `pctChange` vs the immediately previous bucket for each group.
 */
export function buildReportGridRows(report, viewBy) {
  const mode = viewBy || 'client';
  const buckets = sortBucketsAsc(safeGet(report, 'buckets', []));
  const bucketOrder = buckets.map((b) => String(safeGet(b, 'label', '')));

  let sourceRows;
  if (mode === 'role') {
    sourceRows = safeGet(report, 'byRole', []);
  } else if (mode === 'clientRole') {
    sourceRows = safeGet(report, 'byClientRole', []);
  } else {
    sourceRows = safeGet(report, 'byClient', []);
  }

  const list = Array.isArray(sourceRows) ? sourceRows : [];

  const bucketIndexMap = {};
  for (let b = 0; b < bucketOrder.length; b += 1) {
    bucketIndexMap[bucketOrder[b]] = b;
  }

  // Track hours per (groupKey, bucketLabel) for previous-period % change lookup
  const groupBucketHours = {};
  const extraBucketLabels = [];
  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    const bucket = String(safeGet(row, 'bucket', ''));
    if (bucket && !Object.prototype.hasOwnProperty.call(bucketIndexMap, bucket)) {
      extraBucketLabels.push(bucket);
    }
    const client = mode === 'role' ? 'All' : String(safeGet(row, 'client', 'Unknown'));
    const rolename = mode === 'client' ? 'All' : String(safeGet(row, 'rolename', 'Unassigned'));
    const groupKey = client + '||' + rolename;
    if (!groupBucketHours[groupKey]) {
      groupBucketHours[groupKey] = {};
    }
    groupBucketHours[groupKey][bucket] = round2(
      (groupBucketHours[groupKey][bucket] || 0) + toNumber(safeGet(row, 'hours', 0), 0)
    );
  }

  const fullBucketOrder = bucketOrder
    .concat(extraBucketLabels.filter((lbl, idx, arr) => arr.indexOf(lbl) === idx))
    .sort((a, b) => a.localeCompare(b));

  const fullBucketIndex = {};
  for (let idx = 0; idx < fullBucketOrder.length; idx += 1) {
    fullBucketIndex[fullBucketOrder[idx]] = idx;
  }

  let totalUsers = 0;
  let totalSessions = 0;
  let totalDocs = 0;
  let hasAnyDocs = false;
  let totalHours = 0;

  const rows = list.map((row, index) => {
    const period = String(safeGet(row, 'bucket', ''));
    const client = mode === 'role' ? '—' : String(safeGet(row, 'client', 'Unknown'));
    const rolename = mode === 'client' ? '—' : String(safeGet(row, 'rolename', 'Unassigned'));
    const users = toNumber(safeGet(row, 'users', 0), 0);
    const sessions = toNumber(safeGet(row, 'sessions', 0), 0);
    const rawDocs = safeGet(row, 'docs', null);
    const docs = rawDocs !== null && rawDocs !== undefined ? toNumber(rawDocs, 0) : null;
    const hours = round2(toNumber(safeGet(row, 'hours', 0), 0));
    const avgHoursPerUser = users > 0 ? round1(hours / users) : 0;

    if (docs !== null) {
      hasAnyDocs = true;
      totalDocs += docs;
    }
    totalUsers += users;
    totalSessions += sessions;
    totalHours += hours;

    const gClient = mode === 'role' ? 'All' : client;
    const gRole = mode === 'client' ? 'All' : rolename;
    const groupKey = gClient + '||' + gRole;
    const bIdx = Object.prototype.hasOwnProperty.call(fullBucketIndex, period)
      ? fullBucketIndex[period]
      : -1;

    let pctChange = null;
    if (bIdx > 0) {
      const prevBucketLabel = fullBucketOrder[bIdx - 1];
      const prevHours =
        groupBucketHours[groupKey] && groupBucketHours[groupKey][prevBucketLabel] !== undefined
          ? groupBucketHours[groupKey][prevBucketLabel]
          : 0;
      if (prevHours > 0) {
        pctChange = round1(((hours - prevHours) / prevHours) * 100);
      }
    }

    return {
      rowId: period + '__' + client + '__' + rolename + '__' + String(index),
      period: period,
      client: client,
      rolename: rolename,
      users: users,
      sessions: sessions,
      docs: docs,
      hours: hours,
      avgHoursPerUser: avgHoursPerUser,
      pctChange: pctChange,
    };
  });

  rows.sort((a, b) => {
    const pCmp = a.period.localeCompare(b.period);
    if (pCmp !== 0) {
      return pCmp;
    }
    return b.hours - a.hours;
  });

  totalHours = round2(totalHours);
  const pinnedBottomRow = {
    rowId: '__TOTAL__',
    period: 'Total',
    client: mode === 'role' ? '—' : 'All Clients',
    rolename: mode === 'client' ? '—' : 'All Roles',
    users: totalUsers,
    sessions: totalSessions,
    docs: hasAnyDocs ? totalDocs : null,
    hours: totalHours,
    avgHoursPerUser: totalUsers > 0 ? round1(totalHours / totalUsers) : 0,
    pctChange: null,
    isTotal: true,
  };

  return {
    rows: rows,
    pinnedBottomRow: pinnedBottomRow,
  };
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.indexOf(',') !== -1 || str.indexOf('"') !== -1 || str.indexOf('\n') !== -1) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/**
 * Generates CSV text for the active report grid rows and total row.
 */
export function buildReportCsv(rows, pinnedBottomRow) {
  const headers = [
    'Period',
    'Client',
    'Role',
    'Users',
    'Sessions',
    'Docs',
    'Hours',
    'Avg Hours / User',
    '% Change vs Prev',
  ];

  const allRows = Array.isArray(rows) ? rows.slice() : [];
  if (pinnedBottomRow) {
    allRows.push(pinnedBottomRow);
  }

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (let i = 0; i < allRows.length; i += 1) {
    const r = allRows[i];
    lines.push(
      [
        r.period,
        r.client,
        r.rolename,
        r.users,
        r.sessions,
        r.docs !== null && r.docs !== undefined ? r.docs : '',
        r.hours,
        r.avgHoursPerUser,
        r.pctChange !== null && r.pctChange !== undefined ? r.pctChange + '%' : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}
