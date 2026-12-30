import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  CheckCircle2,
  UserX,
  RotateCcw,
  RefreshCw,
  ListOrdered,
  Clock,
} from 'lucide-react';
import { doctorService, queueService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader, EmptyState, LoadingSkeleton, StatusBadge } from '../../components/common/UI';
import { getTodayLocalDate } from '../../utils/formatters';

const DEFAULT_REFRESH_SECONDS = 20;

export default function QueueConsolePage() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [doctors, setDoctors] = useState([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [date, setDate] = useState(getTodayLocalDate());
  const [queueData, setQueueData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [acting, setActing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const init = async () => {
      if (!isAdmin) {
        setSelectedDoctorId(profile?._id || '');
        return;
      }
      try {
        const res = await doctorService.list({ limit: 100 });
        const list = res.data || [];
        setDoctors(list);
        if (list.length > 0) setSelectedDoctorId(list[0].id);
        else setLoading(false);
      } catch (err) {
        toast.error(extractErrorMessage(err));
        setLoading(false);
      }
    };
    init();
  }, [isAdmin, profile, toast]);

  const loadQueue = useCallback(async ({ silent = false } = {}) => {
    if (!selectedDoctorId || inFlightRef.current) return;
    inFlightRef.current = true;
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await queueService.getDoctorQueue(selectedDoctorId, date);
      setQueueData(data);
      setLastUpdated(new Date());
    } catch (err) {
      // Suppress intrusive error toasts during background polling
      if (!silent) {
        toast.error(extractErrorMessage(err));
      }
    } finally {
      inFlightRef.current = false;
      if (silent) setRefreshing(false);
      else setLoading(false);
    }
  }, [selectedDoctorId, date, toast]);

  useEffect(() => {
    loadQueue({ silent: false });
  }, [loadQueue]);

  useEffect(() => {
    if (!autoRefresh || !selectedDoctorId) return undefined;
    const timer = setInterval(() => {
      loadQueue({ silent: true });
    }, DEFAULT_REFRESH_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, selectedDoctorId, loadQueue]);

  const runAction = async (fn, successMsg) => {
    setActing(true);
    try {
      await fn();
      toast.success(successMsg);
      await loadQueue({ silent: true });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setActing(false);
    }
  };

  const cap = queueData?.capacity || {};
  const consulting = queueData?.currentConsulting;
  const waiting = queueData?.waitingQueue || [];
  const missed = queueData?.missedQueue || [];
  const completed = queueData?.completedQueue || [];

  const updatedLabel = lastUpdated
    ? lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Smart Queue Engine"
        title="Live Queue Console"
        description="Slot-ordered waiting list with immutable MQxxx tokens, single consulting guard, and late-arrival re-queue."
        actions={
          <>
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                autoRefresh
                  ? 'border-emerald-brand/30 bg-mint text-forest'
                  : 'border-sage-border bg-white text-charcoal-muted hover:bg-mint-soft'
              }`}
              title={`Toggle ${DEFAULT_REFRESH_SECONDS}s automatic refresh`}
            >
              <span className={`h-2 w-2 rounded-full ${autoRefresh ? 'bg-emerald-brand animate-pulse' : 'bg-slate-300'}`} />
              Auto-refresh: {autoRefresh ? 'ON' : 'OFF'}
            </button>
            <input
              type="date"
              className="mq-input w-40 py-2"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <button
              type="button"
              onClick={() => loadQueue({ silent: true })}
              disabled={refreshing}
              className="mq-btn-secondary"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              disabled={acting || Boolean(consulting) || waiting.length === 0}
              onClick={() =>
                runAction(
                  () => queueService.callNext(selectedDoctorId, date),
                  'Next patient called into consultation'
                )
              }
              className="mq-btn-primary"
            >
              <Play className="h-4 w-4" /> Call Next
            </button>
          </>
        }
      />

      {updatedLabel && (
        <p className="-mt-4 text-xs text-charcoal-muted">
          Last updated: <span className="font-medium text-charcoal-secondary tabular-nums">{updatedLabel}</span>
          {autoRefresh && <> &middot; refreshing every {DEFAULT_REFRESH_SECONDS}s</>}
        </p>
      )}

      {isAdmin && (
        <div className="mq-card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-xs font-semibold uppercase tracking-wider text-charcoal-secondary whitespace-nowrap">
            Select Doctor
          </label>
          <select
            className="mq-input sm:max-w-sm"
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.user?.fullName} ({d.doctorCode}) — {d.department?.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            {[
              { label: 'Tokens Issued', value: cap.totalTokensIssued ?? 0 },
              { label: 'Daily Capacity Used', value: `${cap.capacityUsed ?? 0} / ${cap.maxDailyPatients ?? 0}` },
              { label: 'Remaining Capacity', value: cap.remainingCapacity ?? 0 },
              { label: 'Currently Active', value: cap.currentlyActive ?? 0 },
            ].map((s) => (
              <div key={s.label} className="mq-card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-muted">{s.label}</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-forest tabular-nums">{s.value}</p>
              </div>
            ))}
          </div>

          <div className="relative overflow-hidden rounded-3xl bg-gradient-forest text-white p-6 shadow-elevated">
            <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-fresh/20 blur-3xl" />
            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-emerald-glow">
                  <span className={`h-2 w-2 rounded-full bg-emerald-glow ${consulting ? 'animate-pulse' : ''}`} />
                  Now Consulting
                </p>
                {consulting ? (
                  <>
                    <p className="mt-2 font-display text-4xl font-bold tracking-tight">
                      {consulting.tokenCode}
                      <span className="ml-3 text-lg font-medium text-white/80">
                        {consulting.patient?.fullName || consulting.patient?.patientCode}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-white/70">
                      Appointment {consulting.appointmentId} &middot; {consulting.patient?.patientCode}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 font-display text-2xl font-semibold text-white/85">
                    Room Ready — No patient currently in consultation
                  </p>
                )}
              </div>

              {consulting && (
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() =>
                      runAction(
                        () => queueService.updateStatus(consulting.id, { status: 'completed', notes: 'Consultation finished' }),
                        `Token ${consulting.tokenCode} completed`
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-forest hover:bg-mint transition-colors"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Complete
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() =>
                      runAction(
                        () => queueService.updateStatus(consulting.id, { status: 'missed', bypassGracePeriod: true }),
                        `Token ${consulting.tokenCode} marked missed`
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-white/15 ring-1 ring-white/25 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/25 transition-colors"
                  >
                    <UserX className="h-4 w-4" /> Mark Missed
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8 mq-card p-5">
              <h2 className="font-display text-base font-bold text-charcoal mb-4">
                Waiting Queue ({waiting.length})
              </h2>
              {waiting.length === 0 ? (
                <EmptyState icon={ListOrdered} title="Waiting queue is empty" description="No waiting patients for this doctor and date." />
              ) : (
                <div className="space-y-2.5">
                  {waiting.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-sage-border bg-white p-4 hover:border-sage-muted transition-colors"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded-xl bg-mint text-forest font-display text-sm font-bold border border-sage-muted">
                          {entry.tokenCode}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-sm text-charcoal">
                              {entry.patient?.fullName || entry.patient?.patientCode}
                            </p>
                            {entry.isRequeued && (
                              <span className="rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Re-queued
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-charcoal-muted flex items-center gap-1.5 mt-0.5">
                            <Clock className="h-3 w-3" />
                            Pos #{entry.queuePosition} &middot; Est. wait {entry.estimatedWaitMinutes}m
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() =>
                          runAction(
                            () => queueService.updateStatus(entry.id, { status: 'missed', bypassGracePeriod: false }),
                            `Token ${entry.tokenCode} marked missed`
                          )
                        }
                        className="mq-btn-secondary px-3 py-1.5 text-xs self-start sm:self-center"
                      >
                        <UserX className="h-3.5 w-3.5" /> Mark Missed
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 space-y-5">
              <div className="mq-card p-5">
                <h2 className="font-display text-sm font-bold text-charcoal mb-3">
                  Missed ({missed.length})
                </h2>
                {missed.length === 0 ? (
                  <p className="text-xs text-charcoal-muted">No missed tokens.</p>
                ) : (
                  <div className="space-y-2">
                    {missed.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl bg-rose-50/60 border border-rose-200 px-3 py-2.5">
                        <div>
                          <p className="font-display text-xs font-bold text-rose-700">{m.tokenCode}</p>
                          <p className="text-[11px] text-charcoal-secondary">{m.patient?.fullName}</p>
                        </div>
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() =>
                            runAction(() => queueService.requeue(m.id, 'Late arrival re-queued'), `Token ${m.tokenCode} re-queued`)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-forest hover:bg-mint"
                        >
                          <RotateCcw className="h-3 w-3" /> Re-queue
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mq-card p-5">
                <h2 className="font-display text-sm font-bold text-charcoal mb-3">
                  Completed ({completed.length})
                </h2>
                {completed.length === 0 ? (
                  <p className="text-xs text-charcoal-muted">None completed yet today.</p>
                ) : (
                  <div className="space-y-2">
                    {completed.map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded-xl bg-mint-soft px-3 py-2">
                        <span className="font-display text-xs font-bold text-forest">{c.tokenCode}</span>
                        <StatusBadge status="completed" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
