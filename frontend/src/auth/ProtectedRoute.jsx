
import { ShieldAlert } from 'lucide-react';

import { useAuth } from './AuthContext';

import {
  hasPermission,
  isValidRole,
} from './permissions';

export default function ProtectedRoute({
  children,
  fallback = null,
  permission = null,
}) {
  const {
    user,
    isAuthenticated,
    logout,
  } = useAuth();

  if (!isAuthenticated || !user) {
    return fallback;
  }

  if (!isValidRole(user.role)) {
    return fallback;
  }

  if (
    permission &&
    !hasPermission(user.role, permission)
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="panel w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-danger/10 text-danger">
            <ShieldAlert size={28} />
          </div>

          <h1 className="text-xl font-semibold">
            Access restricted
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-muted">
            Your assigned institutional role
            does not have permission to
            access this workspace.
          </p>

          <button
            type="button"
            onClick={logout}
            className="btn-primary mt-6 w-full justify-center"
          >
            Return to login
          </button>
        </div>
      </div>
    );
  }

  return children;
}
