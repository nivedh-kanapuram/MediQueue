import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, Compass } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getRoleHomePath } from '../../utils/formatters';

export function UnauthorizedPage() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-ivory bg-gradient-atmosphere flex items-center justify-center p-6">
      <div className="mq-card max-w-md w-full p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 border border-rose-200">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-charcoal">Access Restricted</h1>
        <p className="mt-2 text-sm text-charcoal-muted">
          Your account role does not have permission to view this workspace.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to={user ? getRoleHomePath(user.role) : '/login'} className="mq-btn-primary">
            Return to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-ivory bg-gradient-atmosphere flex items-center justify-center p-6">
      <div className="mq-card max-w-md w-full p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-mint text-forest border border-sage-muted">
          <Compass className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-charcoal">Page Not Found</h1>
        <p className="mt-2 text-sm text-charcoal-muted">
          The page you requested does not exist or may have been moved.
        </p>
        <div className="mt-6 flex justify-center">
          <Link to={user ? getRoleHomePath(user.role) : '/login'} className="mq-btn-primary">
            Go Home
          </Link>
        </div>
      </div>
    </div>
  );
}
