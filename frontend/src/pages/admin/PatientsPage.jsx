import React, { useCallback, useEffect, useState } from 'react';
import { UserRound, Search, Trash2 } from 'lucide-react';
import { patientService } from '../../services';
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

export default function PatientsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [patients, setPatients] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await patientService.list({
        search: search.trim() || undefined,
        page,
        limit: 15,
      });
      setPatients(res.data || []);
      setMeta(res.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await patientService.remove(deleteTarget.id);
      toast.success('Patient deactivated');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow={isAdmin ? 'Patient Registry' : 'Assigned Care List'}
        title={isAdmin ? 'Patients' : 'My Patients'}
        description={
          isAdmin
            ? 'Hospital-wide patient directory and profile overview.'
            : 'Patients linked to your assigned appointments.'
        }
      />

      <div className="mb-5 mq-card p-4 flex items-center gap-3">
        <Search className="h-4 w-4 text-charcoal-muted" />
        <input
          className="w-full bg-transparent text-sm focus:outline-none"
          placeholder="Search by name, email, or patient code..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : patients.length === 0 ? (
        <EmptyState
          icon={UserRound}
          title="No patients found"
          description={isAdmin ? 'Registered patients will appear here.' : 'Patients who book with you will appear here automatically.'}
        />
      ) : (
        <div className="mq-card overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">Patient</th>
                  <th className="mq-table-th">Code</th>
                  <th className="mq-table-th">Blood Group</th>
                  <th className="mq-table-th">Gender</th>
                  <th className="mq-table-th">Allergies</th>
                  <th className="mq-table-th">Status</th>
                  {isAdmin && <th className="mq-table-th text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {patients.map((p) => (
                  <tr key={p.id} className="hover:bg-mint-soft/40">
                    <td className="mq-table-td">
                      <p className="font-semibold text-charcoal">{p.user?.fullName}</p>
                      <p className="text-xs text-charcoal-muted">{p.user?.email}</p>
                    </td>
                    <td className="mq-table-td font-medium text-forest">{p.patientCode}</td>
                    <td className="mq-table-td">{p.bloodGroup || '—'}</td>
                    <td className="mq-table-td capitalize">{(p.gender || '—').replace(/_/g, ' ')}</td>
                    <td className="mq-table-td text-xs text-charcoal-secondary">
                      {p.allergies?.length > 0 ? p.allergies.join(', ') : 'None reported'}
                    </td>
                    <td className="mq-table-td">
                      <StatusBadge status={p.isActive ? 'active' : 'inactive'} />
                    </td>
                    {isAdmin && (
                      <td className="mq-table-td text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                          title="Deactivate"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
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
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Deactivate Patient"
        message={`Soft-delete "${deleteTarget?.user?.fullName}" (${deleteTarget?.patientCode}) and revoke active tokens?`}
        confirmLabel="Deactivate"
      />
    </div>
  );
}
