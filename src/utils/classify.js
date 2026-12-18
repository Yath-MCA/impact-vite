import {
  SESSION_STATES,
  SESSION_STATE_RANK,
  getDocStatusMeta,
  getRequestStatusMeta,
  getSessionStateMeta,
  normalizeStatusCode,
} from '../constants/status';
import { cleanField, safeGet } from './safe';
import { parseIsoOrNull } from './time';

export const DEFAULT_IDLE_MIN = 15;
export const DEFAULT_STALE_MIN = 60;

function resolveRecordTimestamp(record, primaryKey, fallbackKey) {
  const primary = safeGet(record, primaryKey, undefined);
  if (primary !== undefined && primary !== null && String(primary).trim() !== '') {
    return parseIsoOrNull(primary);
  }
  if (fallbackKey) {
    return parseIsoOrNull(safeGet(record, fallbackKey, null));
  }
  return null;
}

/**
 * A record is "open" iff String(docstatus) === "1" and end time parses to null.
 * Checks `session_end_time_iso` first and falls back to `session_end_time`.
 */
export function isOpenSessionRecord(record) {
  if (!record || typeof record !== 'object') {
    return false;
  }
  const docStatus = safeGet(record, 'docstatus', '');
  if (String(docStatus).trim() !== '1') {
    return false;
  }
  const endTime = resolveRecordTimestamp(record, 'session_end_time_iso', 'session_end_time');
  return endTime === null;
}

/**
 * Activity timestamp = last_saved_time_iso (or last_saved_time),
 * falling back to session_start_time_iso (or session_start_time).
 */
export function getActivityDate(record) {
  const lastSaved = resolveRecordTimestamp(record, 'last_saved_time_iso', 'last_saved_time');
  if (lastSaved) {
    return lastSaved;
  }
  return resolveRecordTimestamp(record, 'session_start_time_iso', 'session_start_time');
}

export function classifyIdleMinutes(idleMinutes, idleMin, staleMin) {
  const idleThreshold = typeof idleMin === 'number' && Number.isFinite(idleMin) ? idleMin : DEFAULT_IDLE_MIN;
  const staleThreshold = typeof staleMin === 'number' && Number.isFinite(staleMin) ? staleMin : DEFAULT_STALE_MIN;

  if (idleMinutes === null || idleMinutes === undefined || !Number.isFinite(idleMinutes)) {
    return SESSION_STATES.STALE;
  }
  if (idleMinutes <= idleThreshold) {
    return SESSION_STATES.ACTIVE;
  }
  if (idleMinutes <= staleThreshold) {
    return SESSION_STATES.IDLE;
  }
  return SESSION_STATES.STALE;
}

function resolveNowMs(now) {
  if (now instanceof Date && !Number.isNaN(now.getTime())) {
    return now.getTime();
  }
  if (typeof now === 'number' && Number.isFinite(now)) {
    return now;
  }
  const parsed = parseIsoOrNull(now);
  return parsed ? parsed.getTime() : Date.now();
}

export function classifySessionRecord(record, index, options) {
  const opts = options || {};
  const idleMin = opts.idleMin !== undefined ? opts.idleMin : DEFAULT_IDLE_MIN;
  const staleMin = opts.staleMin !== undefined ? opts.staleMin : DEFAULT_STALE_MIN;
  const nowMs = resolveNowMs(opts.now);

  const docid = cleanField(safeGet(record, 'docid', ''), '—');
  const sessionId = cleanField(safeGet(record, 'session_id', ''), '');
  const tabid = cleanField(safeGet(record, 'tabid', ''), '');
  const client = cleanField(safeGet(record, 'client', ''), 'Unknown');
  const username = cleanField(safeGet(record, 'username', ''), 'Unknown');
  const role = cleanField(safeGet(record, 'role', ''), '');
  const rolename = cleanField(safeGet(record, 'rolename', ''), '') || (role || 'Unassigned');
  const identifier = cleanField(safeGet(record, 'identifier', ''), '—');
  const process = cleanField(safeGet(record, 'process', ''), '—');
  const remarks = cleanField(safeGet(record, 'remarks', ''), '—');

  const docstatus = normalizeStatusCode(safeGet(record, 'docstatus', ''), '');
  const requeststatus = normalizeStatusCode(safeGet(record, 'requeststatus', '0'), '0');

  const sessionStart = resolveRecordTimestamp(record, 'session_start_time_iso', 'session_start_time');
  const lastSaved = resolveRecordTimestamp(record, 'last_saved_time_iso', 'last_saved_time');
  const activityDate = lastSaved || sessionStart;
  const activityMs = activityDate ? activityDate.getTime() : null;

  const exactDiffMin = activityMs !== null ? Math.max(0, (nowMs - activityMs) / 60000) : null;
  const idleMinutes = exactDiffMin !== null ? Math.round(exactDiffMin * 10) / 10 : null;
  const state = classifyIdleMinutes(exactDiffMin, idleMin, staleMin);

  const rowKey = sessionId || (docid + '__' + username + '__' + String(index));

  return {
    rowId: rowKey,
    rowKey: rowKey,
    docid: docid,
    session_id: sessionId || '—',
    rawSessionId: sessionId,
    tabid: tabid,
    client: client,
    username: username,
    role: role,
    rolename: rolename,
    identifier: identifier,
    process: process,
    remarks: remarks,
    docstatus: docstatus,
    docStatusMeta: getDocStatusMeta(docstatus),
    requeststatus: requeststatus,
    requestStatusMeta: getRequestStatusMeta(requeststatus),
    sessionStart: sessionStart,
    sessionStartMs: sessionStart ? sessionStart.getTime() : null,
    lastSaved: lastSaved,
    lastSavedMs: lastSaved ? lastSaved.getTime() : null,
    lastActivity: activityDate,
    lastActivityMs: activityMs,
    idleMinutes: idleMinutes,
    state: state,
    stateMeta: getSessionStateMeta(state),
  };
}

function compareStates(aState, bState) {
  const rankA = Object.prototype.hasOwnProperty.call(SESSION_STATE_RANK, aState) ? SESSION_STATE_RANK[aState] : 99;
  const rankB = Object.prototype.hasOwnProperty.call(SESSION_STATE_RANK, bState) ? SESSION_STATE_RANK[bState] : 99;
  return rankA - rankB;
}

/**
 * Aggregates classified open session rows by username.
 */
export function aggregateUsers(sessions) {
  const byUser = {};

  for (let i = 0; i < sessions.length; i += 1) {
    const s = sessions[i];
    const uname = s.username;

    if (!Object.prototype.hasOwnProperty.call(byUser, uname)) {
      byUser[uname] = {
        rowId: uname,
        username: uname,
        client: s.client,
        rolename: s.rolename,
        state: s.state,
        stateMeta: s.stateMeta,
        lastSeen: s.lastActivity,
        lastSeenMs: s.lastActivityMs,
        idleMinutes: s.idleMinutes,
        sessionIds: new Set(),
        docIds: new Set(),
        sessions: [],
        _mostRecentMs: s.lastActivityMs !== null ? s.lastActivityMs : -1,
      };
    }

    const entry = byUser[uname];
    entry.sessions.push(s);

    const sessionKey = s.rawSessionId || s.rowKey;
    if (sessionKey) {
      entry.sessionIds.add(sessionKey);
    }
    if (s.docid && s.docid !== '—') {
      entry.docIds.add(s.docid);
    }

    if (compareStates(s.state, entry.state) < 0) {
      entry.state = s.state;
      entry.stateMeta = s.stateMeta;
    }

    const sMs = s.lastActivityMs !== null ? s.lastActivityMs : -1;
    if (sMs > entry._mostRecentMs) {
      entry._mostRecentMs = sMs;
      entry.lastSeen = s.lastActivity;
      entry.lastSeenMs = s.lastActivityMs;
      entry.idleMinutes = s.idleMinutes;
      entry.client = s.client;
      entry.rolename = s.rolename;
    }
  }

  const users = [];
  const usernames = Object.keys(byUser);
  for (let j = 0; j < usernames.length; j += 1) {
    const u = byUser[usernames[j]];
    u.sessions.sort(function sortUserSessions(a, b) {
      const aMs = a.lastActivityMs !== null ? a.lastActivityMs : -1;
      const bMs = b.lastActivityMs !== null ? b.lastActivityMs : -1;
      return bMs - aMs;
    });

    users.push({
      rowId: u.rowId,
      username: u.username,
      client: u.client,
      rolename: u.rolename,
      state: u.state,
      stateMeta: u.stateMeta,
      sessionCount: u.sessionIds.size,
      docCount: u.docIds.size,
      lastSeen: u.lastSeen,
      lastSeenMs: u.lastSeenMs,
      idleMinutes: u.idleMinutes,
      sessions: u.sessions,
    });
  }

  users.sort(function sortUsersDefault(a, b) {
    const stateCmp = compareStates(a.state, b.state);
    if (stateCmp !== 0) {
      return stateCmp;
    }
    const aMs = a.lastSeenMs !== null ? a.lastSeenMs : -1;
    const bMs = b.lastSeenMs !== null ? b.lastSeenMs : -1;
    if (bMs !== aMs) {
      return bMs - aMs;
    }
    return a.username.localeCompare(b.username);
  });

  return users;
}

/**
 * Extracts sorted unique filter options from open session rows.
 */
export function extractFilterOptions(openRecords) {
  const clients = new Set();
  const roles = new Set();
  const processes = new Set();

  const list = Array.isArray(openRecords) ? openRecords : [];
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    if (!isOpenSessionRecord(r)) {
      continue;
    }
    const client = cleanField(safeGet(r, 'client', ''), 'Unknown');
    const role = cleanField(safeGet(r, 'rolename', ''), '') || cleanField(safeGet(r, 'role', ''), 'Unassigned');
    const process = cleanField(safeGet(r, 'process', ''), '—');
    if (client) {
      clients.add(client);
    }
    if (role) {
      roles.add(role);
    }
    if (process && process !== '—') {
      processes.add(process);
    }
  }

  return {
    clients: Array.from(clients).sort(),
    roles: Array.from(roles).sort(),
    processes: Array.from(processes).sort(),
  };
}

/**
 * Filters raw records to open records matching the active FilterBar selections.
 */
export function filterOpenRecords(records, filters) {
  const list = Array.isArray(records) ? records : [];
  const f = filters || {};
  const selectedClients = Array.isArray(f.clients) ? f.clients : [];
  const selectedRoles = Array.isArray(f.roles) ? f.roles : [];
  const selectedProcesses = Array.isArray(f.processes) ? f.processes : [];

  const result = [];
  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    if (!isOpenSessionRecord(r)) {
      continue;
    }
    if (selectedClients.length > 0) {
      const client = cleanField(safeGet(r, 'client', ''), 'Unknown');
      if (selectedClients.indexOf(client) === -1) {
        continue;
      }
    }
    if (selectedRoles.length > 0) {
      const role = cleanField(safeGet(r, 'rolename', ''), '') || cleanField(safeGet(r, 'role', ''), 'Unassigned');
      if (selectedRoles.indexOf(role) === -1) {
        continue;
      }
    }
    if (selectedProcesses.length > 0) {
      const proc = cleanField(safeGet(r, 'process', ''), '—');
      if (selectedProcesses.indexOf(proc) === -1) {
        continue;
      }
    }
    result.push(r);
  }
  return result;
}

/**
 * Main classification entry point:
 * - Filters out closed/non-active records (docstatus !== "1" or end time !== null)
 * - Classifies each open session as active / idle / stale
 * - Aggregates per username (best state, distinct sessionCount & docCount, most recent client & rolename)
 * - Computes the 6 dashboard KPIs
 */
export function classifySessions(records, options) {
  const list = Array.isArray(records) ? records : [];
  const opts = options || {};
  const idleMin = opts.idleMin !== undefined ? Number(opts.idleMin) : DEFAULT_IDLE_MIN;
  const staleMin = opts.staleMin !== undefined ? Number(opts.staleMin) : DEFAULT_STALE_MIN;
  const now = opts.now !== undefined ? opts.now : new Date();

  const openRecords = [];
  for (let i = 0; i < list.length; i += 1) {
    if (isOpenSessionRecord(list[i])) {
      openRecords.push(list[i]);
    }
  }

  const sessions = [];
  for (let j = 0; j < openRecords.length; j += 1) {
    sessions.push(
      classifySessionRecord(openRecords[j], j, {
        idleMin: idleMin,
        staleMin: staleMin,
        now: now,
      })
    );
  }

  sessions.sort(function sortSessionsDefault(a, b) {
    const stateCmp = compareStates(a.state, b.state);
    if (stateCmp !== 0) {
      return stateCmp;
    }
    const aMs = a.lastActivityMs !== null ? a.lastActivityMs : -1;
    const bMs = b.lastActivityMs !== null ? b.lastActivityMs : -1;
    return bMs - aMs;
  });

  const users = aggregateUsers(sessions);

  let activeUsers = 0;
  let idleUsers = 0;
  let staleUsers = 0;
  for (let u = 0; u < users.length; u += 1) {
    if (users[u].state === SESSION_STATES.ACTIVE) {
      activeUsers += 1;
    } else if (users[u].state === SESSION_STATES.IDLE) {
      idleUsers += 1;
    } else {
      staleUsers += 1;
    }
  }

  const openDocIds = new Set();
  let pendingRequests = 0;
  for (let k = 0; k < sessions.length; k += 1) {
    if (sessions[k].docid && sessions[k].docid !== '—') {
      openDocIds.add(sessions[k].docid);
    }
    if (String(sessions[k].requeststatus) === '1') {
      pendingRequests += 1;
    }
  }

  return {
    sessions: sessions,
    users: users,
    kpis: {
      activeUsers: activeUsers,
      idleUsers: idleUsers,
      staleUsers: staleUsers,
      openSessions: sessions.length,
      openDocuments: openDocIds.size,
      pendingRequests: pendingRequests,
    },
    meta: {
      totalRecords: list.length,
      openRecords: openRecords.length,
      ignoredRecords: list.length - openRecords.length,
    },
  };
}
