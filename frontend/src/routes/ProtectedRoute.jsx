import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { PageLoader } from '../components/feedback/Feedback.jsx';

export function ProtectedRoute({ children, allowedRoles = [] }) {
  const { isAuthenticated, isLoading, hasRole } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-nexus-canvas">
        <PageLoader label="Restoring secure session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  if (allowedRoles.length > 0 && !hasRole(allowedRoles)) {
    return (
      <div className="max-w-lg mx-auto my-16 p-6 bg-white border border-nexus-border rounded-lg text-center">
        <h1 className="text-base font-semibold text-nexus-text">Access Restricted</h1>
        <p className="text-sm text-nexus-muted mt-1.5">
          Your current role does not have permission to view this section.
        </p>
      </div>
    );
  }

  return children;
}
