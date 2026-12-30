import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Eye, XCircle, RefreshCw, Clock } from 'lucide-react';
import { appointmentService, queueService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader,
  EmptyState,
  LoadingSkeleton,
  Pagination,
  Modal,
  ConfirmDialog,
  StatusBadge,
} from '../../components/common/UI';
import { formatDateOnly, formatTime12Hour, getTodayLocalDate } from '../../utils/formatters';

export default function AppointmentsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user?.role;
  const canReschedule = role === 'patient' || role === 'admin';

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [detail, setDetail] = useState(null);
  const [queueStatus, setQueueStatus] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [reschedForm, setReschedForm] = useState({ queueDate: getTodayLocalDate(), startTime: '09:00', reason: '' });
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await appointmentService.list({
        status: statusFilter || undefined,
        queueDate: dateFilter || undefined,
        page,
        limit: 15,
      });
      setItems(res.data || []);
      setMeta(res.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, dateFilter, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (id) => {
    try {
      const [appt, qs] = await Promise.all([
        appointmentService.getById(id),
        queueService.getMyStatus(id).catch(() => null),
      ]);
      setDetail(appt);
      setQueueStatus(qs);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    try {
      const res = await appointmentService.reschedule(rescheduleTarget.id, {
        queueDate: reschedForm.queueDate,
        startTime: reschedForm.startTime,
        reason: reschedForm.reason,
      });
      toast.success(`Rescheduled! Old token ${res.cancelledToken} retired; new token: ${res.newToken}`);
      setRescheduleTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    try {
      await appointmentService.cancel(cancelTarget.id, cancelReason);
      toast.success('Appointment cancelled and daily slot released');
      setCancelTarget(null);
      setCancelReason('');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Scheduling"
        title={role === 'patient' ? 'My Appointments' : 'Appointments'}
        description="Track scheduled visits, inspect immutable queue token history, reschedule, or cancel."
      />

      <div className="mb-5 mq-card p-4 flex flex-col sm:flex-row gap-3">
        <select
          className="mq-input sm:w-48"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Statuses</option>
          <option value="scheduled">Scheduled</option>
          <option value="consulting">Consulting</option>
          <option value="completed">Completed</option>
          <option value="missed">Missed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <input
          type="date"
          className="mq-input sm:w-48"
          value={dateFilter}
          onChange={(e) => {
            setDateFilter(e.target.value);
            setPage(1);
          }}
        />
        {(statusFilter || dateFilter) && (
          <button
            type="button"
            onClick={() => {
              setStatusFilter('');
              setDateFilter('');
              setPage(1);
            }}
            className="mq-btn-ghost text-xs"
          >
            Clear filters
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No appointments found"
          description="Scheduled appointments will appear here."
        />
      ) : (
        <div className="mq-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">Appointment ID</th>
                  <th className="mq-table-th">Token</th>
                  <th className="mq-table-th">{role === 'patient' ? 'Doctor' : 'Patient'}</th>
                  <th className="mq-table-th">Date &amp; Slot</th>
                  <th className="mq-table-th">Status</th>
                  <th className="mq-table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((a) => (
                  <tr key={a.id} className="hover:bg-mint-soft/40">
                    <td className="mq-table-td font-mono text-xs font-semibold text-forest">
                      {a.appointmentId}
                    </td>
                    <td className="mq-table-td">
                      <span className="inline-flex items-center rounded-lg bg-mint border border-sage-muted px-2.5 py-0.5 font-display text-xs font-bold text-forest">
                        {a.currentQueue?.tokenCode || '—'}
                      </span>
                    </td>
                    <td className="mq-table-td">
                      {role === 'patient' ? (
                        <div>
                          <p className="font-semibold text-charcoal">{a.doctor?.fullName || a.doctor?.doctorCode}</p>
                          <p className="text-xs text-charcoal-muted">{a.department?.name}</p>
                        </div>
                      ) : (
                        <div>
                          <p className="font-semibold text-charcoal">{a.patient?.fullName || a.patient?.patientCode}</p>
                          <p className="text-xs text-charcoal-muted">{a.patient?.patientCode}</p>
                        </div>
                      )}
                    </td>
                    <td className="mq-table-td text-xs tabular-nums">
                      <p className="font-semibold text-charcoal">{formatDateOnly(a.queueDate)}</p>
                      <p className="text-charcoal-muted">
                        {formatTime12Hour(a.localStartTime)} – {formatTime12Hour(a.localEndTime)}
                      </p>
                    </td>
                    <td className="mq-table-td"><StatusBadge status={a.status} /></td>
                    <td className="mq-table-td text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(a.id)}
                          className="rounded-lg p-2 text-forest hover:bg-mint"
                          title="View details & queue position"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {canReschedule && a.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleTarget(a);
                              setReschedForm({
                                queueDate: a.queueDate,
                                startTime: a.localStartTime,
                                reason: '',
                              });
                            }}
                            className="rounded-lg p-2 text-emerald-brand hover:bg-mint"
                            title="Reschedule"
                          >
                            <RefreshCw className="h-4 w-4" />
                          </button>
                        )}
                        {a.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(a)}
                            className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                            title="Cancel"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                      </div>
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

      {/* Detail + Queue Status Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => {
          setDetail(null);
          setQueueStatus(null);
        }}
        title={detail ? `${detail.appointmentId} — Visit Details` : ''}
        size="lg"
      >
        {detail && (
          <div className="space-y-5">
            {queueStatus && (
              <div className="rounded-2xl bg-gradient-forest text-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-glow">
                    Active Queue Token
                  </p>
                  <p className="font-display text-3xl font-bold mt-0.5">{queueStatus.tokenCode}</p>
                  <p className="text-xs text-white/75 mt-1 capitalize">
                    Status: {queueStatus.queueStatus}
                    {queueStatus.isRequeued ? ' (Re-queued late arrival)' : ''}
                  </p>
                </div>
                <div className="flex gap-5">
                  <div className="text-center">
                    <p className="text-2xl font-display font-bold tabular-nums">
                      {queueStatus.queuePosition ?? '—'}
                    </p>
                    <p className="text-[11px] text-white/70">Position</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-display font-bold tabular-nums">
                      {queueStatus.estimatedWaitMinutes !== null && queueStatus.estimatedWaitMinutes !== undefined
                        ? `${queueStatus.estimatedWaitMinutes}m`
                        : '—'}
                    </p>
                    <p className="text-[11px] text-white/70">Est. Wait</p>
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 text-sm">
              <div className="rounded-xl bg-mint-soft p-3.5 border border-sage-border">
                <p className="text-xs text-charcoal-muted">Doctor</p>
                <p className="font-semibold text-charcoal mt-0.5">{detail.doctor?.fullName}</p>
                <p className="text-xs text-charcoal-secondary">{detail.department?.name}</p>
              </div>
              <div className="rounded-xl bg-mint-soft p-3.5 border border-sage-border">
                <p className="text-xs text-charcoal-muted">Scheduled Window</p>
                <p className="font-semibold text-charcoal mt-0.5">
                  {formatDateOnly(detail.queueDate)} &middot; {formatTime12Hour(detail.localStartTime)} – {formatTime12Hour(detail.localEndTime)}
                </p>
                <p className="text-xs text-charcoal-secondary">{detail.timezone}</p>
              </div>
            </div>

            {detail.queueHistory?.length > 0 && (
              <div>
                <p className="mq-label">Immutable Token History</p>
                <div className="space-y-2">
                  {detail.queueHistory.map((q) => (
                    <div
                      key={q._id}
                      className="flex items-center justify-between rounded-xl border border-sage-border px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <Clock className="h-4 w-4 text-emerald-brand" />
                        <span className="font-display font-bold text-forest">{q.tokenCode}</span>
                        <span className="text-xs text-charcoal-muted">{q.queueDate}</span>
                      </div>
                      <StatusBadge status={q.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule ${rescheduleTarget?.appointmentId || ''}`}
        subtitle="Retains the same appointment ID, retires the old token, and issues a new sequential token."
      >
        <form onSubmit={handleReschedule} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">New Date</label>
              <input
                type="date"
                required
                className="mq-input"
                value={reschedForm.queueDate}
                onChange={(e) => setReschedForm({ ...reschedForm, queueDate: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">New Start Time (IST)</label>
              <input
                type="time"
                required
                className="mq-input"
                value={reschedForm.startTime}
                onChange={(e) => setReschedForm({ ...reschedForm, startTime: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="mq-label">Reason (Optional)</label>
            <input
              className="mq-input"
              placeholder="Schedule conflict..."
              value={reschedForm.reason}
              onChange={(e) => setReschedForm({ ...reschedForm, reason: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setRescheduleTarget(null)} className="mq-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="mq-btn-primary">
              Confirm Reschedule
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        title="Cancel Appointment"
        message={`Cancel ${cancelTarget?.appointmentId} (token ${cancelTarget?.currentQueue?.tokenCode})? The token will be permanently retired and the daily slot released.`}
        confirmLabel="Cancel Appointment"
      />
    </div>
  );
}
