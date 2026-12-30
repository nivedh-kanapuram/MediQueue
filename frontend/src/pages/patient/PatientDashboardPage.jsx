import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Search, FileText, Clock, ArrowRight, RefreshCw } from 'lucide-react';
import { appointmentService, queueService } from '../../services';
import { useAuth } from '../../context/AuthContext';
import { PageHeader, StatCard, LoadingSkeleton, StatusBadge } from '../../components/common/UI';
import { formatDateOnly, formatTime12Hour } from '../../utils/formatters';

const DEFAULT_REFRESH_SECONDS = 20;

export default function PatientDashboardPage() {
  const { user, profile } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [liveToken, setLiveToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);
  const inFlightRef = useRef(false);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (silent) setRefreshing(true);
    try {
      const res = await appointmentService.list({ limit: 20, sortBy: 'startAt', order: 'asc' });
      const list = res.data || [];
      setAppointments(list);
      const nextActive = list.find((a) => a.status === 'scheduled' || a.status === 'consulting');
      if (nextActive) {
        const status = await queueService.getMyStatus(nextActive.id).catch(() => null);
        setLiveToken(status);
      } else {
        setLiveToken(null);
      }
      setLastUpdated(new Date());
    } catch {
      // Silently ignore transient polling errors
    } finally {
      inFlightRef.current = false;
      if (silent) setRefreshing(false);
      else setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData({ silent: false });
  }, [loadData]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => {
      loadData({ silent: true });
    }, DEFAULT_REFRESH_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadData]);

  if (loading) return <LoadingSkeleton rows={5} />;

  const activeCount = appointments.filter((a) => a.status === 'scheduled' || a.status === 'consulting').length;
  const completedCount = appointments.filter((a) => a.status === 'completed').length;
  const updatedLabel = lastUpdated
    ? lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={profile?.patientCode || 'Patient Portal'}
        title={`Welcome, ${user?.fullName?.split(' ')[0] || 'Guest'}`}
        description="Track your live queue token, browse specialists, and manage your care history."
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
            <button
              type="button"
              onClick={() => loadData({ silent: true })}
              disabled={refreshing}
              className="mq-btn-secondary px-3 py-2"
              title="Refresh queue status"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <Link to="/patient/book" className="mq-btn-primary">
              <CalendarPlus className="h-4 w-4" /> Book Appointment
            </Link>
          </>
        }
      />

      {updatedLabel && (
        <p className="-mt-4 text-xs text-charcoal-muted">
          Last updated: <span className="font-medium text-charcoal-secondary tabular-nums">{updatedLabel}</span>
          {autoRefresh && <> &middot; refreshing every {DEFAULT_REFRESH_SECONDS}s</>}
        </p>
      )}

      {liveToken && (
        <div className="relative overflow-hidden rounded-3xl bg-gradient-forest text-white p-6 sm:p-7 shadow-elevated">
          <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-fresh/25 blur-3xl" />
          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-glow">
                <span className="h-2 w-2 rounded-full bg-emerald-glow animate-pulse" />
                Live Queue Token
              </p>
              <p className="mt-2 font-display text-4xl sm:text-5xl font-bold tracking-tight">
                {liveToken.tokenCode}
              </p>
              <p className="mt-1.5 text-sm text-white/75">
                {liveToken.appointmentId} &middot; {formatDateOnly(liveToken.queueDate)} &middot; Status:{' '}
                <span className="capitalize font-semibold text-white">{liveToken.queueStatus}</span>
              </p>
            </div>
            <div className="flex items-center gap-6">
              <div className="rounded-2xl bg-white/10 ring-1 ring-white/20 px-5 py-3.5 text-center">
                <p className="font-display text-3xl font-bold tabular-nums">
                  {liveToken.queuePosition ?? '—'}
                </p>
                <p className="text-[11px] uppercase tracking-wider text-white/70 mt-0.5">Position</p>
              </div>
              <div className="rounded-2xl bg-white/10 ring-1 ring-white/20 px-5 py-3.5 text-center">
                <p className="font-display text-3xl font-bold tabular-nums">
                  {liveToken.estimatedWaitMinutes !== null && liveToken.estimatedWaitMinutes !== undefined
                    ? `${liveToken.estimatedWaitMinutes}m`
                    : '—'}
                </p>
                <p className="text-[11px] uppercase tracking-wider text-white/70 mt-0.5">Est. Wait</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Upcoming Visits" value={activeCount} subtitle="Scheduled or consulting" icon={Clock} />
        <StatCard label="Completed Visits" value={completedCount} subtitle="Total consultations" icon={FileText} delay={0.05} />
        <Link to="/patient/doctors" className="mq-card p-5 flex items-center justify-between hover:border-emerald-brand/40 transition-colors">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-brand">Explore</p>
            <p className="mt-1 font-display text-lg font-bold text-charcoal">Find a Specialist</p>
            <p className="text-xs text-charcoal-muted mt-0.5">Filter by department &amp; fee</p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-mint text-forest">
            <Search className="h-5 w-5" />
          </div>
        </Link>
      </div>

      <div className="mq-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-charcoal">Recent Appointments</h2>
          <Link to="/patient/appointments" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-brand hover:underline">
            View All <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {appointments.length === 0 ? (
          <p className="text-sm text-charcoal-muted">You have no appointments yet. Book your first visit above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">Token</th>
                  <th className="mq-table-th">Doctor</th>
                  <th className="mq-table-th">Date &amp; Time</th>
                  <th className="mq-table-th">Status</th>
                </tr>
              </thead>
              <tbody>
                {appointments.slice(0, 5).map((a) => (
                  <tr key={a.id}>
                    <td className="mq-table-td font-display font-bold text-forest">{a.currentQueue?.tokenCode || '—'}</td>
                    <td className="mq-table-td">
                      <p className="font-semibold text-charcoal">{a.doctor?.fullName}</p>
                      <p className="text-xs text-charcoal-muted">{a.department?.name}</p>
                    </td>
                    <td className="mq-table-td text-xs tabular-nums">{formatDateOnly(a.queueDate)} &middot; {formatTime12Hour(a.localStartTime)}</td>
                    <td className="mq-table-td"><StatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
