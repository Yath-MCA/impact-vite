/**
 * Single source of truth for status codes, labels, and state color tokens.
 */

export const SESSION_STATES = {
  ACTIVE: 'active',
  IDLE: 'idle',
  STALE: 'stale',
};

export const SESSION_STATE_RANK = {
  active: 0,
  idle: 1,
  stale: 2,
};

export const SESSION_STATE_META = {
  active: {
    key: 'active',
    label: 'Active',
    tone: 'green',
    color: '#16a34a',
    darkColor: '#22c55e',
    bgLight: '#dcfce7',
    textLight: '#166534',
    borderLight: '#86efac',
    bgDark: 'rgba(34, 197, 94, 0.18)',
    textDark: '#86efac',
    borderDark: 'rgba(34, 197, 94, 0.45)',
  },
  idle: {
    key: 'idle',
    label: 'Idle',
    tone: 'amber',
    color: '#d97706',
    darkColor: '#f59e0b',
    bgLight: '#fef3c7',
    textLight: '#92400e',
    borderLight: '#fcd34d',
    bgDark: 'rgba(245, 158, 11, 0.18)',
    textDark: '#fcd34d',
    borderDark: 'rgba(245, 158, 11, 0.45)',
  },
  stale: {
    key: 'stale',
    label: 'Stale',
    tone: 'red',
    color: '#dc2626',
    darkColor: '#ef4444',
    bgLight: '#fee2e2',
    textLight: '#991b1b',
    borderLight: '#fca5a5',
    bgDark: 'rgba(239, 68, 68, 0.18)',
    textDark: '#fca5a5',
    borderDark: 'rgba(239, 68, 68, 0.45)',
  },
};

export const DOC_STATUS_MAP = {
  '0': { code: '0', label: 'Closed', tone: 'neutral' },
  '1': { code: '1', label: 'Active', tone: 'green' },
  '2': { code: '2', label: 'Handoff archival', tone: 'blue' },
  '3': { code: '3', label: 'Handoff archival', tone: 'blue' },
  '4': { code: '4', label: 'Handoff archival', tone: 'blue' },
  '5': { code: '5', label: 'Poll archival', tone: 'purple' },
  '6': { code: '6', label: 'Poll archival', tone: 'purple' },
  '7': { code: '7', label: 'Poll archival', tone: 'purple' },
  '8': { code: '8', label: 'Stale landing', tone: 'red' },
};

export const REQUEST_STATUS_MAP = {
  '0': { code: '0', label: 'None', tone: 'neutral' },
  '1': { code: '1', label: 'Pending', tone: 'amber' },
  '2': { code: '2', label: 'Delivered', tone: 'blue' },
  '3': { code: '3', label: 'Resolved', tone: 'green' },
  '4': { code: '4', label: 'Rejected', tone: 'red' },
};

export const TONE_STYLES = {
  green: {
    bgLight: '#dcfce7',
    textLight: '#166534',
    borderLight: '#86efac',
    bgDark: 'rgba(34, 197, 94, 0.18)',
    textDark: '#86efac',
    borderDark: 'rgba(34, 197, 94, 0.45)',
    dot: '#16a34a',
  },
  amber: {
    bgLight: '#fef3c7',
    textLight: '#92400e',
    borderLight: '#fcd34d',
    bgDark: 'rgba(245, 158, 11, 0.18)',
    textDark: '#fcd34d',
    borderDark: 'rgba(245, 158, 11, 0.45)',
    dot: '#d97706',
  },
  red: {
    bgLight: '#fee2e2',
    textLight: '#991b1b',
    borderLight: '#fca5a5',
    bgDark: 'rgba(239, 68, 68, 0.18)',
    textDark: '#fca5a5',
    borderDark: 'rgba(239, 68, 68, 0.45)',
    dot: '#dc2626',
  },
  blue: {
    bgLight: '#dbeafe',
    textLight: '#1e40af',
    borderLight: '#93c5fd',
    bgDark: 'rgba(59, 130, 246, 0.18)',
    textDark: '#93c5fd',
    borderDark: 'rgba(59, 130, 246, 0.45)',
    dot: '#2563eb',
  },
  purple: {
    bgLight: '#ede9fe',
    textLight: '#5b21b6',
    borderLight: '#c4b5fd',
    bgDark: 'rgba(139, 92, 246, 0.18)',
    textDark: '#c4b5fd',
    borderDark: 'rgba(139, 92, 246, 0.45)',
    dot: '#7c3aed',
  },
  neutral: {
    bgLight: '#f1f5f9',
    textLight: '#475569',
    borderLight: '#cbd5e1',
    bgDark: 'rgba(148, 163, 184, 0.16)',
    textDark: '#cbd5e1',
    borderDark: 'rgba(148, 163, 184, 0.35)',
    dot: '#64748b',
  },
};

export function normalizeStatusCode(code, fallbackCode) {
  const defaultCode = fallbackCode === undefined ? '0' : fallbackCode;
  if (code === null || code === undefined) {
    return defaultCode;
  }
  const str = String(code).trim();
  return str === '' ? defaultCode : str;
}

export function getDocStatusMeta(code) {
  const normalized = normalizeStatusCode(code, '');
  if (normalized && Object.prototype.hasOwnProperty.call(DOC_STATUS_MAP, normalized)) {
    return DOC_STATUS_MAP[normalized];
  }
  return { code: normalized, label: 'Unknown', tone: 'neutral' };
}

export function getRequestStatusMeta(code) {
  const normalized = normalizeStatusCode(code, '0');
  if (Object.prototype.hasOwnProperty.call(REQUEST_STATUS_MAP, normalized)) {
    return REQUEST_STATUS_MAP[normalized];
  }
  return { code: normalized, label: 'Unknown', tone: 'neutral' };
}

export function getSessionStateMeta(state) {
  if (state && Object.prototype.hasOwnProperty.call(SESSION_STATE_META, state)) {
    return SESSION_STATE_META[state];
  }
  return SESSION_STATE_META.stale;
}

export function getToneStyle(tone) {
  if (tone && Object.prototype.hasOwnProperty.call(TONE_STYLES, tone)) {
    return TONE_STYLES[tone];
  }
  return TONE_STYLES.neutral;
}

/**
 * Shared chart color palette aligned with Phase 1 tones (green, blue, amber, purple, red, brand).
 */
export const REPORT_CHART_PALETTE = [
  '#16a34a',
  '#2563eb',
  '#d97706',
  '#7c3aed',
  '#dc2626',
  '#0891b2',
  '#ff8635',
  '#0d9488',
  '#db2777',
  '#4f46e5',
];

export const REPORT_CHART_PALETTE_DARK = [
  '#22c55e',
  '#60a5fa',
  '#f59e0b',
  '#a78bfa',
  '#ef4444',
  '#22d3ee',
  '#fb923c',
  '#2dd4bf',
  '#f472b6',
  '#818cf8',
];

