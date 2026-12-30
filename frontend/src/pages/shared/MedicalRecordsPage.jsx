import React, { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Plus,
  Upload,
  Download,
  Trash2,
  Paperclip,
  FileDown,
} from 'lucide-react';
import {
  medicalRecordService,
  patientService,
  appointmentService,
} from '../../services';
import { downloadBlob, extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader,
  EmptyState,
  LoadingSkeleton,
  Modal,
  ConfirmDialog,
  StatusBadge,
} from '../../components/common/UI';
import { formatBytes, formatDateOnly, formatDateTime } from '../../utils/formatters';

export default function MedicalRecordsPage() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const role = user?.role;
  const canAuthor = role === 'admin' || role === 'doctor';

  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeRecord, setActiveRecord] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [appointments, setAppointments] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    appointmentId: '',
    diagnosis: '',
    symptoms: '',
    bloodPressure: '',
    heartRateBpm: '',
    followUpDate: '',
    notes: '',
    medicineName: '',
    dosage: '',
    frequency: '',
    durationDays: '7',
  });

  useEffect(() => {
    const init = async () => {
      if (role === 'patient') {
        setSelectedPatientId(profile?._id || '');
        return;
      }
      try {
        const res = await patientService.list({ limit: 100 });
        const list = res.data || [];
        setPatients(list);
        if (list.length > 0) setSelectedPatientId(list[0].id);
        else setLoading(false);
      } catch (err) {
        toast.error(extractErrorMessage(err));
        setLoading(false);
      }
    };
    init();
  }, [role, profile, toast]);

  const loadRecords = useCallback(async () => {
    if (!selectedPatientId) {
      setRecords([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await medicalRecordService.listByPatient(selectedPatientId, { limit: 50 });
      setRecords(res.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedPatientId, toast]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const openCreateModal = async () => {
    try {
      const res = await appointmentService.list({ limit: 100 });
      setAppointments((res.data || []).filter((a) => a.status !== 'cancelled'));
      setCreateOpen(true);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        appointmentId: form.appointmentId,
        diagnosis: form.diagnosis.trim(),
        symptoms: form.symptoms
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        notes: form.notes.trim(),
        followUpDate: form.followUpDate || null,
      };
      if (form.bloodPressure || form.heartRateBpm) {
        payload.vitals = {
          bloodPressure: form.bloodPressure.trim(),
          heartRateBpm: form.heartRateBpm ? Number(form.heartRateBpm) : null,
        };
      }
      if (form.medicineName.trim() && form.dosage.trim() && form.frequency.trim()) {
        payload.prescriptions = [
          {
            medicineName: form.medicineName.trim(),
            dosage: form.dosage.trim(),
            frequency: form.frequency.trim(),
            durationDays: Number(form.durationDays || 7),
          },
        ];
      }
      await medicalRecordService.create(payload);
      toast.success('Medical record created');
      setCreateOpen(false);
      setForm({
        appointmentId: '',
        diagnosis: '',
        symptoms: '',
        bloodPressure: '',
        heartRateBpm: '',
        followUpDate: '',
        notes: '',
        medicineName: '',
        dosage: '',
        frequency: '',
        durationDays: '7',
      });
      loadRecords();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleUpload = async (recordId, file) => {
    if (!file) return;
    setUploading(true);
    try {
      await medicalRecordService.uploadDocument(recordId, file);
      toast.success('Document uploaded & verified');
      const updated = await medicalRecordService.getById(recordId);
      setActiveRecord(updated);
      loadRecords();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (recordId, doc) => {
    try {
      const blob = await medicalRecordService.downloadDocument(recordId, doc.docId);
      downloadBlob(blob, doc.originalName || 'medical-document');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDeleteDoc = async () => {
    if (!deleteTarget) return;
    try {
      await medicalRecordService.deleteDocument(deleteTarget.recordId, deleteTarget.docId);
      toast.success('Document deleted');
      const updated = await medicalRecordService.getById(deleteTarget.recordId);
      setActiveRecord(updated);
      setDeleteTarget(null);
      loadRecords();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleExportCsv = async () => {
    if (!selectedPatientId) return;
    try {
      const blob = await medicalRecordService.exportPatientCsv(selectedPatientId);
      downloadBlob(blob, `medical-history-${selectedPatientId}.csv`);
      toast.success('CSV medical history downloaded');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Clinical Documentation"
        title="Medical Records"
        description="Diagnoses, prescriptions, vitals, and securely verified PDF/image attachments."
        actions={
          <>
            {selectedPatientId && (
              <button type="button" onClick={handleExportCsv} className="mq-btn-secondary">
                <FileDown className="h-4 w-4" />
                Export CSV
              </button>
            )}
            {canAuthor && (
              <button type="button" onClick={openCreateModal} className="mq-btn-primary">
                <Plus className="h-4 w-4" />
                New Record
              </button>
            )}
          </>
        }
      />

      {canAuthor && (
        <div className="mb-5 mq-card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-xs font-semibold uppercase tracking-wider text-charcoal-secondary whitespace-nowrap">
            Select Patient
          </label>
          <select
            className="mq-input sm:max-w-sm"
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
          >
            {patients.length === 0 && <option value="">No patients available</option>}
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.user?.fullName || p.patientCode} ({p.patientCode})
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : records.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No medical records found"
          description={
            canAuthor
              ? 'Create a consultation record for an assigned appointment to get started.'
              : 'Your completed consultation records and prescriptions will appear here.'
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {records.map((rec) => (
            <div key={rec.id} className="mq-card p-5 flex flex-col justify-between gap-4 hover:border-sage-muted transition-colors">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-brand">
                      {rec.recordCode}
                    </span>
                    <h3 className="mt-1 font-display text-base font-bold text-charcoal line-clamp-2">
                      {rec.diagnosis}
                    </h3>
                  </div>
                  <StatusBadge status={rec.appointment?.status || 'completed'} />
                </div>
                <p className="mt-2 text-xs text-charcoal-muted">
                  Dr. {rec.doctor?.fullName || rec.doctor?.doctorCode} &middot;{' '}
                  {formatDateOnly(rec.appointment?.queueDate || rec.createdAt)}
                </p>

                {rec.prescriptions?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {rec.prescriptions.map((rx, i) => (
                      <span key={i} className="rounded-lg bg-mint px-2.5 py-1 text-xs font-medium text-forest">
                        {rx.medicineName} {rx.dosage}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-sage-border pt-3">
                <span className="inline-flex items-center gap-1.5 text-xs text-charcoal-muted">
                  <Paperclip className="h-3.5 w-3.5" />
                  {rec.documents?.length || 0} document(s)
                </span>
                <button
                  type="button"
                  onClick={() => setActiveRecord(rec)}
                  className="mq-btn-secondary px-3 py-1.5 text-xs"
                >
                  Open Details
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Record Detail & Document Management Modal */}
      <Modal
        open={Boolean(activeRecord)}
        onClose={() => setActiveRecord(null)}
        title={activeRecord ? `${activeRecord.recordCode} — Consultation Record` : ''}
        subtitle={
          activeRecord
            ? `Patient: ${activeRecord.patient?.fullName || activeRecord.patient?.patientCode} · Doctor: ${activeRecord.doctor?.fullName || activeRecord.doctor?.doctorCode}`
            : ''
        }
        size="lg"
      >
        {activeRecord && (
          <div className="space-y-5">
            <div>
              <p className="mq-label">Diagnosis</p>
              <p className="text-sm text-charcoal bg-mint-soft rounded-xl p-3 border border-sage-border">
                {activeRecord.diagnosis}
              </p>
            </div>

            {activeRecord.symptoms?.length > 0 && (
              <div>
                <p className="mq-label">Symptoms</p>
                <div className="flex flex-wrap gap-2">
                  {activeRecord.symptoms.map((s) => (
                    <span key={s} className="rounded-full bg-sage/60 px-3 py-1 text-xs font-medium text-forest">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeRecord.prescriptions?.length > 0 && (
              <div>
                <p className="mq-label">Prescriptions</p>
                <div className="overflow-x-auto rounded-xl border border-sage-border">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="mq-table-th">Medicine</th>
                        <th className="mq-table-th">Dosage</th>
                        <th className="mq-table-th">Frequency</th>
                        <th className="mq-table-th">Days</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeRecord.prescriptions.map((rx, i) => (
                        <tr key={i}>
                          <td className="mq-table-td font-medium">{rx.medicineName}</td>
                          <td className="mq-table-td">{rx.dosage}</td>
                          <td className="mq-table-td">{rx.frequency}</td>
                          <td className="mq-table-td">{rx.durationDays}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeRecord.notes && (
              <div>
                <p className="mq-label">Clinical Notes</p>
                <p className="text-sm text-charcoal-secondary">{activeRecord.notes}</p>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="mq-label mb-0">Medical Documents (PDF / PNG / JPEG)</p>
                {canAuthor && (
                  <label className="mq-btn-secondary px-3 py-1.5 text-xs cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Uploading...' : 'Upload File'}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                      className="sr-only"
                      disabled={uploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        handleUpload(activeRecord.id, f);
                      }}
                    />
                  </label>
                )}
              </div>

              {activeRecord.documents?.length === 0 ? (
                <p className="text-xs text-charcoal-muted italic bg-mint-soft/50 rounded-xl p-4 border border-dashed border-sage-muted">
                  No documents attached yet. Uploaded files undergo server-side magic-byte verification.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeRecord.documents.map((doc) => (
                    <div
                      key={doc.docId}
                      className="flex items-center justify-between gap-3 rounded-xl border border-sage-border p-3 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-charcoal">{doc.originalName}</p>
                        <p className="text-xs text-charcoal-muted">
                          {doc.mimeType} &middot; {formatBytes(doc.sizeBytes)} &middot; {formatDateTime(doc.uploadedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownload(activeRecord.id, doc)}
                          className="mq-btn-secondary px-2.5 py-1.5 text-xs"
                          title="Download document"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {canAuthor && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ recordId: activeRecord.id, docId: doc.docId, name: doc.originalName })
                            }
                            className="rounded-xl p-2 text-rose-600 hover:bg-rose-50 transition-colors"
                            title="Delete document"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create Record Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Consultation Record"
        subtitle="One medical record is allowed per non-cancelled appointment."
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mq-label">Appointment</label>
            <select
              required
              className="mq-input"
              value={form.appointmentId}
              onChange={(e) => setForm({ ...form, appointmentId: e.target.value })}
            >
              <option value="">Choose an appointment...</option>
              {appointments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.appointmentId} — {a.patient?.fullName || a.patient?.patientCode} ({a.queueDate} {a.localStartTime})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mq-label">Diagnosis</label>
            <textarea
              required
              rows={2}
              className="mq-input"
              placeholder="Primary clinical diagnosis..."
              value={form.diagnosis}
              onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">Symptoms (comma-separated)</label>
              <input
                className="mq-input"
                placeholder="Fever, Headache"
                value={form.symptoms}
                onChange={(e) => setForm({ ...form, symptoms: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">Follow-up Date</label>
              <input
                type="date"
                className="mq-input"
                value={form.followUpDate}
                onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">Blood Pressure</label>
              <input
                className="mq-input"
                placeholder="120/80"
                value={form.bloodPressure}
                onChange={(e) => setForm({ ...form, bloodPressure: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">Heart Rate (BPM)</label>
              <input
                type="number"
                className="mq-input"
                placeholder="76"
                value={form.heartRateBpm}
                onChange={(e) => setForm({ ...form, heartRateBpm: e.target.value })}
              />
            </div>
          </div>

          <div className="rounded-2xl bg-mint-soft p-4 border border-sage-border space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-forest">
              Prescription Item (Optional)
            </p>
            <div className="grid gap-3 sm:grid-cols-4">
              <input
                className="mq-input sm:col-span-2"
                placeholder="Medicine name"
                value={form.medicineName}
                onChange={(e) => setForm({ ...form, medicineName: e.target.value })}
              />
              <input
                className="mq-input"
                placeholder="Dosage (500mg)"
                value={form.dosage}
                onChange={(e) => setForm({ ...form, dosage: e.target.value })}
              />
              <input
                className="mq-input"
                placeholder="Frequency"
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="mq-label">Notes</label>
            <textarea
              rows={2}
              className="mq-input"
              placeholder="Care advice..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="mq-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="mq-btn-primary">
              Save Record
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteDoc}
        title="Delete Medical Document"
        message={`Permanently delete "${deleteTarget?.name}" from this medical record and server storage?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
