import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { BootScreen } from './BootScreen.jsx';

/**
 * Route guard. This is convenience, not security — the same checks run again on
 * the server for every request the page makes. Its real job is to avoid showing
 * a signed-out visitor a broken screen, and to avoid rendering ANYTHING until
 * the session has been confirmed.
 */
export function ProtectedRoute({ permission }) {
  const { status, user, can } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <BootScreen />;

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (permission && !can(permission)) {
    return <Navigate to="/no-access" replace state={{ attempted: location.pathname, role: user.role }} />;
  }

  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { status } = useAuth();
  if (status === 'loading') return <BootScreen />;
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
