import React, { useCallback, useEffect, useState } from 'react';
import { Stethoscope, Plus, Trash2, Search } from 'lucide-react';
import { doctorService, departmentService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader,
  EmptyState,
  LoadingSkeleton,
  Modal,
  ConfirmDialog,
  StatusBadge,
} from '../../components/common/UI';
import { formatCurrency } from '../../utils/formatters';

export default function DoctorsPage() {
  const toast = useToast();
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    departmentId: '',
    specialization: '',
    experienceYears: 5,
    consultationFee: 600,
    avgConsultationMinutes: 15,
    maxDailyPatients: 20,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [docRes, deptRes] = await Promise.all([
        doctorService.list({ search: search.trim() || undefined, limit: 100 }),
        departmentService.list({ activeOnly: true, limit: 100 }),
      ]);
      setDoctors(docRes.data || []);
      setDepartments(deptRes.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await doctorService.create({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        password: form.password,
        departmentId: form.departmentId,
        specialization: form.specialization.trim(),
        experienceYears: Number(form.experienceYears),
        consultationFee: Number(form.consultationFee),
        avgConsultationMinutes: Number(form.avgConsultationMinutes),
        maxDailyPatients: Number(form.maxDailyPatients),
        weeklySchedule: [1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) => [
          {
            dayOfWeek,
            startTime: '09:00',
            endTime: '13:00',
            slotDurationMinutes: Number(form.avgConsultationMinutes),
          },
          {
            dayOfWeek,
            startTime: '16:00',
            endTime: '22:30',
            slotDurationMinutes: Number(form.avgConsultationMinutes),
          },
        ]),
      });
      toast.success('Doctor account created with Morning (9 AM–1 PM) & Evening (4 PM–10:30 PM) sessions');
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await doctorService.remove(deleteTarget.id);
      toast.success('Doctor deactivated and sessions revoked');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Medical Staff"
        title="Doctors"
        description="Manage clinician profiles, departments, fees, and daily patient limits."
        actions={
          <button
            type="button"
            onClick={() => {
              setForm((prev) => ({ ...prev, departmentId: departments[0]?._id || '' }));
              setModalOpen(true);
            }}
            className="mq-btn-primary"
          >
            <Plus className="h-4 w-4" /> Add Doctor
          </button>
        }
      />

      <div className="mb-5 mq-card p-4 flex items-center gap-3">
        <Search className="h-4 w-4 text-charcoal-muted" />
        <input
          className="w-full bg-transparent text-sm focus:outline-none"
          placeholder="Search doctors by name, code, or specialization..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : doctors.length === 0 ? (
        <EmptyState icon={Stethoscope} title="No doctors found" description="Add a doctor to begin scheduling." />
      ) : (
        <div className="mq-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">Doctor</th>
                  <th className="mq-table-th">Department</th>
                  <th className="mq-table-th">Fee</th>
                  <th className="mq-table-th">Daily Limit</th>
                  <th className="mq-table-th">Avg Consult</th>
                  <th className="mq-table-th">Availability</th>
                  <th className="mq-table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {doctors.map((doc) => (
                  <tr key={doc.id} className="hover:bg-mint-soft/40">
                    <td className="mq-table-td">
                      <p className="font-semibold text-charcoal">{doc.user?.fullName}</p>
                      <p className="text-xs text-charcoal-muted">
                        {doc.doctorCode} &middot; {doc.specialization}
                      </p>
                    </td>
                    <td className="mq-table-td">{doc.department?.name || '—'}</td>
                    <td className="mq-table-td font-medium">{formatCurrency(doc.consultationFee)}</td>
                    <td className="mq-table-td tabular-nums">{doc.maxDailyPatients} / day</td>
                    <td className="mq-table-td tabular-nums">{doc.avgConsultationMinutes} mins</td>
                    <td className="mq-table-td">
                      <StatusBadge status={doc.isAvailable ? 'active' : 'inactive'} label={doc.isAvailable ? 'Available' : 'Unavailable'} />
                    </td>
                    <td className="mq-table-td text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(doc)}
                        className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                        title="Deactivate doctor"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add New Doctor" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">Full Name</label>
              <input required className="mq-input" placeholder="Dr. Kavya Rao" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Email</label>
              <input required type="email" className="mq-input" placeholder="dr.rao@hospital.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">Temporary Password</label>
              <input required type="password" minLength={8} className="mq-input" placeholder="Min 8 chars, letter + digit" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Department</label>
              <select required className="mq-input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">Select department...</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>{d.name} ({d.code})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">Specialization</label>
              <input required className="mq-input" placeholder="Orthopedics" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Phone</label>
              <input className="mq-input" placeholder="9876543210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="mq-label">Fee (INR)</label>
              <input type="number" required min={0} className="mq-input" value={form.consultationFee} onChange={(e) => setForm({ ...form, consultationFee: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Exp (Yrs)</label>
              <input type="number" min={0} className="mq-input" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Slot Mins</label>
              <input type="number" min={5} max={120} className="mq-input" value={form.avgConsultationMinutes} onChange={(e) => setForm({ ...form, avgConsultationMinutes: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Daily Cap</label>
              <input type="number" min={1} max={200} className="mq-input" value={form.maxDailyPatients} onChange={(e) => setForm({ ...form, maxDailyPatients: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="mq-btn-secondary">Cancel</button>
            <button type="submit" className="mq-btn-primary">Create Doctor</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Deactivate Doctor"
        message={`Soft-delete "${deleteTarget?.user?.fullName}" and revoke their active login tokens?`}
        confirmLabel="Deactivate"
      />
    </div>
  );
}
