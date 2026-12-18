import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../middleware/providers/AuthProvider';
import { resolveAuthRedirect } from './resolveAuthRedirect.js';

export default function ProtectedRoute({ children, requireAdmin = false }) {
  const { isAuthenticated, isAdmin, loading } = useAuth();
  const location = useLocation();
  const redirect = resolveAuthRedirect({
    loading,
    isAuthenticated,
    requireAdmin,
    isAdmin,
  });
  if (redirect === 'loading') return <div className="auth-loading">Loading…</div>;
  if (redirect) {
    if (redirect === '/login') {
      const from = (location.pathname || '/dashboard') + (location.search || '');
      return <Navigate to={redirect} replace state={{ from: from }} />;
    }
    return <Navigate to={redirect} replace />;
  }
  return children;
}
