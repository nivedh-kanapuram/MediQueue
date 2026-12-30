import React, { useCallback, useEffect, useState } from 'react';
import { Users, Search } from 'lucide-react';
import { userService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader,
  EmptyState,
  LoadingSkeleton,
  Pagination,
  ConfirmDialog,
  StatusBadge,
} from '../../components/common/UI';
import { formatDateTime } from '../../utils/formatters';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [statusTarget, setStatusTarget] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userService.list({
        search: search.trim() || undefined,
        role: roleFilter || undefined,
        page,
        limit: 15,
      });
      setUsers(res.data || []);
      setMeta(res.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setUpdatingStatus(true);
    const nextActive = !statusTarget.isActive;
    try {
      await userService.updateStatus(statusTarget.id, nextActive);
      toast.success(`User ${nextActive ? 'activated' : 'deactivated'}`);
      setStatusTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Access Control"
        title="User Management"
        description="View accounts, roles, and activate or deactivate users (revokes active JWTs immediately)."
      />

      <div className="mb-5 mq-card p-4 flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center gap-2.5">
          <Search className="h-4 w-4 text-charcoal-muted" />
          <input
            className="w-full bg-transparent text-sm focus:outline-none"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className="mq-input sm:w-44"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Roles</option>
          <option value="admin">Admin</option>
          <option value="doctor">Doctor</option>
          <option value="patient">Patient</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : users.length === 0 ? (
        <EmptyState icon={Users} title="No users found" />
      ) : (
        <div className="mq-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">User</th>
                  <th className="mq-table-th">Role</th>
                  <th className="mq-table-th">Status</th>
                  <th className="mq-table-th">Last Login</th>
                  <th className="mq-table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-mint-soft/40">
                    <td className="mq-table-td">
                      <p className="font-semibold text-charcoal">{u.fullName}</p>
                      <p className="text-xs text-charcoal-muted">{u.email}</p>
                    </td>
                    <td className="mq-table-td"><StatusBadge status={u.role} /></td>
                    <td className="mq-table-td"><StatusBadge status={u.isActive ? 'active' : 'inactive'} /></td>
                    <td className="mq-table-td text-xs text-charcoal-muted">{formatDateTime(u.lastLoginAt)}</td>
                    <td className="mq-table-td text-right">
                      {u.id !== currentUser?.id && (
                        <button
                          type="button"
                          onClick={() => setStatusTarget(u)}
                          className="mq-btn-secondary px-3 py-1.5 text-xs"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-4 pt-0">
            <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
        loading={updatingStatus}
        danger={Boolean(statusTarget?.isActive)}
        title={statusTarget?.isActive ? 'Deactivate User Account' : 'Activate User Account'}
        message={
          statusTarget?.isActive
            ? `Deactivate "${statusTarget?.fullName}" (${statusTarget?.email})? This will immediately revoke all of their active login sessions.`
            : `Reactivate "${statusTarget?.fullName}" (${statusTarget?.email}) so they can sign in again?`
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate User' : 'Activate User'}
      />
    </div>
  );
}
