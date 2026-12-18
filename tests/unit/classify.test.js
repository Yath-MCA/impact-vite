import { describe, expect, it } from 'vitest';
import {
  classifySessions,
  extractFilterOptions,
  filterOpenRecords,
  isOpenSessionRecord,
} from '../../src/utils/classify.js';
import { parseIsoOrNull } from '../../src/utils/time.js';
import {
  getDocStatusMeta,
  getRequestStatusMeta,
  getSessionStateMeta,
} from '../../src/constants/status.js';
import { normalizeResponse } from '../../src/api/dashboard.js';
import {
  SAMPLE_NOW_ISO,
  sampleSessions,
} from '../../src/pages/dashboard/data/sampleSessions.js';

describe('parseIsoOrNull', () => {
  it('returns null for "0", 0, null, undefined, and empty strings', () => {
    expect(parseIsoOrNull('0')).toBeNull();
    expect(parseIsoOrNull(0)).toBeNull();
    expect(parseIsoOrNull('')).toBeNull();
    expect(parseIsoOrNull('  ')).toBeNull();
    expect(parseIsoOrNull(null)).toBeNull();
    expect(parseIsoOrNull(undefined)).toBeNull();
  });

  it('parses ISO strings, epoch millis, numeric strings, and {"$date": ...} objects', () => {
    const iso = parseIsoOrNull('2026-12-18T09:30:00.000Z');
    expect(iso).toBeInstanceOf(Date);
    expect(iso.toISOString()).toBe('2026-12-18T09:30:00.000Z');

    const ms = Date.parse('2026-12-18T09:30:00.000Z');
    expect(parseIsoOrNull(ms).toISOString()).toBe('2026-12-18T09:30:00.000Z');
    expect(parseIsoOrNull(String(ms)).toISOString()).toBe('2026-12-18T09:30:00.000Z');
    expect(parseIsoOrNull({ $date: '2026-12-18T09:30:00.000Z' }).toISOString()).toBe(
      '2026-12-18T09:30:00.000Z'
    );
    expect(parseIsoOrNull({ $date: ms }).toISOString()).toBe('2026-12-18T09:30:00.000Z');
    expect(parseIsoOrNull({ $date: { $numberLong: String(ms) } }).toISOString()).toBe(
      '2026-12-18T09:30:00.000Z'
    );
  });
});

describe('status helpers', () => {
  it('maps docstatus, requeststatus, and session states to labels without raw codes', () => {
    expect(getDocStatusMeta('0').label).toBe('Closed');
    expect(getDocStatusMeta('1').label).toBe('Active');
    expect(getDocStatusMeta('3').label).toBe('Handoff archival');
    expect(getDocStatusMeta('6').label).toBe('Poll archival');
    expect(getDocStatusMeta('8').label).toBe('Stale landing');

    expect(getRequestStatusMeta('0').label).toBe('None');
    expect(getRequestStatusMeta('1').label).toBe('Pending');
    expect(getRequestStatusMeta('2').label).toBe('Delivered');
    expect(getRequestStatusMeta('3').label).toBe('Resolved');
    expect(getRequestStatusMeta('4').label).toBe('Rejected');

    expect(getSessionStateMeta('active').tone).toBe('green');
    expect(getSessionStateMeta('idle').tone).toBe('amber');
    expect(getSessionStateMeta('stale').tone).toBe('red');
  });
});

describe('normalizeResponse', () => {
  it('handles array, { data: [...] }, { records: [...] }, and JSON string wrappers', () => {
    const arr = [{ docid: 'D1' }];
    expect(normalizeResponse(arr)).toEqual(arr);
    expect(normalizeResponse({ data: arr })).toEqual(arr);
    expect(normalizeResponse({ records: arr })).toEqual(arr);
    expect(normalizeResponse({ data: JSON.stringify(arr) })).toEqual(arr);
    expect(normalizeResponse(null)).toEqual([]);
  });
});

describe('classifySessions', () => {
  it('ignores non-open records (docstatus != 1 or non-null end time)', () => {
    expect(isOpenSessionRecord(sampleSessions[0])).toBe(true);
    expect(isOpenSessionRecord(sampleSessions[9])).toBe(false); // docstatus "0"
    expect(isOpenSessionRecord(sampleSessions[10])).toBe(false); // docstatus "1" with end time
    expect(isOpenSessionRecord(sampleSessions[11])).toBe(false); // docstatus "3"
    expect(isOpenSessionRecord(sampleSessions[12])).toBe(false); // docstatus "6"
    expect(isOpenSessionRecord(sampleSessions[13])).toBe(false); // docstatus "8"
  });

  it('classifies sampleSessions accurately with default thresholds (15 / 60)', () => {
    const result = classifySessions(sampleSessions, {
      idleMin: 15,
      staleMin: 60,
      now: SAMPLE_NOW_ISO,
    });

    expect(result.meta.totalRecords).toBe(14);
    expect(result.meta.openRecords).toBe(9);
    expect(result.meta.ignoredRecords).toBe(5);

    // 8 distinct open usernames:
    // Active: alice (3m & 30m -> best active), henry (1m), bob (10m via start fallback), eve (15m exact) -> 4
    // Idle: carol (25m), frank (60m exact) -> 2
    // Stale: grace (90m), dave (120m) -> 2
    expect(result.kpis.activeUsers).toBe(4);
    expect(result.kpis.idleUsers).toBe(2);
    expect(result.kpis.staleUsers).toBe(2);
    expect(result.kpis.openSessions).toBe(9);
    expect(result.kpis.openDocuments).toBe(9);
    expect(result.kpis.pendingRequests).toBe(2); // alice DOC-1002 & carol DOC-1004 (mallory ignored)

    // Default user sort: active first, then lastSeen descending
    expect(result.users.map((u) => u.username)).toEqual([
      'henry@newgen.co',
      'alice@newgen.co',
      'bob@newgen.co',
      'eve@newgen.co',
      'carol@newgen.co',
      'frank@newgen.co',
      'grace@newgen.co',
      'dave@newgen.co',
    ]);

    // Multi-session user aggregation for alice@newgen.co
    const alice = result.users.find((u) => u.username === 'alice@newgen.co');
    expect(alice.state).toBe('active');
    expect(alice.sessionCount).toBe(2);
    expect(alice.docCount).toBe(2);
    expect(alice.idleMinutes).toBe(3);
    expect(alice.client).toBe('OUP');
    expect(alice.rolename).toBe('Author');

    // "0" sentinels cleaned to fallback display values
    const henrySession = result.sessions.find((s) => s.username === 'henry@newgen.co');
    expect(henrySession.identifier).toBe('—');
    expect(henrySession.process).toBe('—');
    expect(henrySession.remarks).toBe('—');
  });

  it('counts distinct docid and session_id when a user has duplicate docid/session_id', () => {
    const duplicateRecords = [
      {
        docid: 'DOC-DUP',
        session_id: 'S-1',
        client: 'OUP',
        username: 'multi@newgen.co',
        rolename: 'Editor',
        docstatus: '1',
        requeststatus: '0',
        session_start_time_iso: '2026-12-18T09:40:00.000Z',
        session_end_time_iso: '0',
        last_saved_time_iso: '2026-12-18T09:50:00.000Z',
      },
      {
        docid: 'DOC-DUP',
        session_id: 'S-2',
        client: 'LWW',
        username: 'multi@newgen.co',
        rolename: 'Author',
        docstatus: '1',
        requeststatus: '1',
        session_start_time_iso: '2026-12-18T09:55:00.000Z',
        session_end_time_iso: '0',
        last_saved_time_iso: '2026-12-18T09:58:00.000Z',
      },
    ];

    const res = classifySessions(duplicateRecords, { now: SAMPLE_NOW_ISO });
    expect(res.users).toHaveLength(1);
    expect(res.users[0].sessionCount).toBe(2);
    expect(res.users[0].docCount).toBe(1);
    expect(res.users[0].client).toBe('LWW');
    expect(res.users[0].rolename).toBe('Author');
    expect(res.kpis.openDocuments).toBe(1);
  });

  it('falls back to non-ISO timestamp fields when *_iso fields are omitted', () => {
    const nowMs = Date.parse(SAMPLE_NOW_ISO);
    const legacyRecords = [
      {
        docid: 'DOC-LEG-OPEN',
        session_id: 'S-LEG-1',
        client: 'OUP',
        username: 'legacy-open@newgen.co',
        rolename: 'Author',
        docstatus: '1',
        requeststatus: '0',
        session_start_time: String(nowMs - 5 * 60000),
        session_end_time: '0',
        last_saved_time: '0',
      },
      {
        docid: 'DOC-LEG-CLOSED',
        session_id: 'S-LEG-2',
        client: 'OUP',
        username: 'legacy-closed@newgen.co',
        rolename: 'Author',
        docstatus: '1',
        requeststatus: '0',
        session_start_time: String(nowMs - 20 * 60000),
        session_end_time: String(nowMs - 2 * 60000),
        last_saved_time: String(nowMs - 3 * 60000),
      },
    ];

    const res = classifySessions(legacyRecords, { now: SAMPLE_NOW_ISO });
    expect(res.meta.openRecords).toBe(1);
    expect(res.meta.ignoredRecords).toBe(1);
    expect(res.sessions[0].docid).toBe('DOC-LEG-OPEN');
    expect(res.sessions[0].idleMinutes).toBe(5);
    expect(res.sessions[0].state).toBe('active');
  });

  it('recomputes classification when thresholds or filters change client-side', () => {
    const options = extractFilterOptions(sampleSessions);
    expect(options.clients).toEqual(['ACS', 'Brill', 'LWW', 'OUP', 'PLOS', 'TNF']);

    const oupOnly = filterOpenRecords(sampleSessions, { clients: ['OUP'] });
    const oupResult = classifySessions(oupOnly, {
      idleMin: 5,
      staleMin: 12,
      now: SAMPLE_NOW_ISO,
    });

    // OUP open sessions: alice (3m), bob (10m), henry (1m)
    // With idleMin=5, staleMin=12: henry(1m)=active, alice(3m)=active, bob(10m)=idle
    expect(oupResult.kpis.activeUsers).toBe(2);
    expect(oupResult.kpis.idleUsers).toBe(1);
    expect(oupResult.kpis.staleUsers).toBe(0);
    expect(oupResult.kpis.openSessions).toBe(3);
  });
});
