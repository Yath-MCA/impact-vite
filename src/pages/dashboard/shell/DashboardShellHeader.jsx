import { FiLogOut, FiUser } from 'react-icons/fi';
import { useAuth } from '../../../middleware/providers/AuthProvider';

/** Static top-right user + logout controls inside .dashboard-header. */
export default function DashboardShellHeader() {
  const { user, logout } = useAuth();
  const displayName = user && user.username ? user.username : 'User';

  return (
    <div className="dashboard-shell-header">
      <span className="dashboard-user-pill" title={displayName}>
        <FiUser aria-hidden="true" />
        <span>{displayName}</span>
      </span>
      <button
        type="button"
        className="dashboard-logout-btn"
        onClick={() => logout()}
      >
        <FiLogOut aria-hidden="true" />
        <span>Log out</span>
      </button>
    </div>
  );
}
