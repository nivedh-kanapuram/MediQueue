import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { authService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader, StatusBadge } from '../../components/common/UI';

export default function AccountSettingsPage() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [submitting, setSubmitting] = useState(false);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (form.newPassword !== form.confirmPassword) {
      toast.error('New password and confirmation do not match');
      return;
    }
    setSubmitting(true);
    try {
      await authService.changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      toast.success('Password changed. Please sign in again with your new password.');
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Account Security"
        title="Security & Password"
        description="Changing your password immediately revokes all previously issued JWT sessions."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 mq-card p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-mint text-forest">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-charcoal">{user?.fullName}</h2>
              <p className="text-xs text-charcoal-muted">{user?.email}</p>
            </div>
          </div>
          <div className="border-t border-sage-border pt-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-charcoal-muted">Role</span>
              <StatusBadge status={user?.role} />
            </div>
            <div className="flex justify-between">
              <span className="text-charcoal-muted">Account Status</span>
              <StatusBadge status={user?.isActive ? 'active' : 'inactive'} />
            </div>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="lg:col-span-7 mq-card p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <KeyRound className="h-4 w-4 text-emerald-brand" />
            <h2 className="font-display text-base font-bold text-charcoal">Update Password</h2>
          </div>

          <div>
            <label className="mq-label">Current Password</label>
            <input
              type="password"
              required
              className="mq-input"
              value={form.currentPassword}
              onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                className="mq-input"
                placeholder="Min 8 chars, letter + digit"
                value={form.newPassword}
                onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={8}
                className="mq-input"
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
              />
            </div>
          </div>
          <div className="pt-2">
            <button type="submit" disabled={submitting} className="mq-btn-primary">
              {submitting ? 'Updating...' : 'Change Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
