import { useEffect } from 'react';
import { FiX } from 'react-icons/fi';
import { formatRelativeTime, formatTimestamp } from '../../../utils/time';
import StateChip from './StateChip';

export default function UserDrawer({ user, now, isDark, onClose }) {
  useEffect(() => {
    if (!user) {
      return undefined;
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [user, onClose]);

  if (!user) {
    return null;
  }

  const sessions = Array.isArray(user.sessions) ? user.sessions : [];

  return (
    <div className="live-drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="live-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={'Sessions for ' + user.username}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="live-drawer-header">
          <div className="live-drawer-title-group">
            <div className="live-drawer-title-row">
              <h2 className="live-drawer-title">{user.username}</h2>
              <StateChip value={user.state} kind="session" isDark={isDark} />
            </div>
            <p className="live-drawer-subtitle">
              {user.client} &middot; {user.rolename} &middot; Last seen{' '}
              {formatRelativeTime(user.lastSeen, now)}
            </p>
          </div>
          <button
            type="button"
            className="live-drawer-close"
            onClick={onClose}
            aria-label="Close user details drawer"
          >
            <FiX />
          </button>
        </div>

        <div className="live-drawer-stats">
          <div className="live-drawer-stat">
            <span className="live-drawer-stat-label">Open Sessions</span>
            <strong className="live-drawer-stat-value">{user.sessionCount}</strong>
          </div>
          <div className="live-drawer-stat">
            <span className="live-drawer-stat-label">Open Documents</span>
            <strong className="live-drawer-stat-value">{user.docCount}</strong>
          </div>
          <div className="live-drawer-stat">
            <span className="live-drawer-stat-label">Idle</span>
            <strong className="live-drawer-stat-value">
              {user.idleMinutes !== null && user.idleMinutes !== undefined
                ? user.idleMinutes + ' min'
                : '—'}
            </strong>
          </div>
        </div>

        <div className="live-drawer-body">
          <h3 className="live-drawer-section-title">
            Open Sessions ({sessions.length})
          </h3>

          {sessions.length === 0 ? (
            <div className="live-drawer-empty">
              This user currently has no open sessions matching the active filters.
            </div>
          ) : (
            <div className="live-drawer-sessions">
              {sessions.map((session) => (
                <div key={session.rowId} className="live-drawer-session-card">
                  <div className="live-drawer-session-top">
                    <div className="live-drawer-docid" title={session.docid}>
                      {session.docid}
                    </div>
                    <div className="live-drawer-chips">
                      <StateChip value={session.state} kind="session" isDark={isDark} />
                      {session.requeststatus && session.requeststatus !== '0' ? (
                        <StateChip
                          value={session.requeststatus}
                          kind="request"
                          isDark={isDark}
                        />
                      ) : null}
                    </div>
                  </div>

                  <dl className="live-drawer-meta-grid">
                    <div>
                      <dt>Identifier</dt>
                      <dd>{session.identifier}</dd>
                    </div>
                    <div>
                      <dt>Process</dt>
                      <dd>{session.process}</dd>
                    </div>
                    <div>
                      <dt>Start</dt>
                      <dd>{formatTimestamp(session.sessionStart)}</dd>
                    </div>
                    <div>
                      <dt>Last Saved</dt>
                      <dd>
                        {session.lastSaved
                          ? formatTimestamp(session.lastSaved)
                          : 'Not saved yet'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
