import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Stethoscope,
  UserRound,
  CalendarClock,
  RefreshCw,
  ArrowRight,
  Database,
  CheckCircle2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { reportingService, healthService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { PageHeader, StatCard, LoadingSkeleton, StatusBadge } from '../../components/common/UI';

const QUEUE_COLORS = {
  waiting: '#D97706',
  consulting: '#27875D',
  completed: '#174D3A',
  missed: '#DC2626',
  cancelled: '#94A3B8',
};

export default function AdminDashboardPage() {
  const toast = useToast();
  const [dashboard, setDashboard] = useState(null);
  const [perfRows, setPerfRows] = useState([]);
  const [dbStats, setDbStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [dash, perf, stats] = await Promise.all([
        reportingService.getDashboard(),
        reportingService.getPerformance({}),
        healthService.getDbStats().catch(() => null),
      ]);
      setDashboard(dash);
      setPerfRows((perf.data || []).slice(0, 8));
      setDbStats(stats);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await reportingService.syncDaily();
      toast.success(`Synced ${res.syncedCount} department metric(s) to SQLite`);
      await load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Hospital Operations" title="Admin Overview" />
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  const ops = dashboard?.operations || {};
  const rep = dashboard?.reporting || {};
  const breakdown = ops.todayQueueBreakdown || {};
  const pieData = Object.entries(breakdown)
    .filter(([, count]) => count > 0)
    .map(([status, value]) => ({ name: status, value, color: QUEUE_COLORS[status] || '#43A879' }));

  const barData = perfRows.map((r) => ({
    name: r.departmentCode,
    Booked: r.metrics.totalBooked,
    Completed: r.metrics.completedCount,
    AvgWait: r.metrics.avgWaitMinutes,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hospital Command Center"
        title="Admin Overview"
        description={`Live operational snapshot for ${dashboard?.date || 'today'} (${dashboard?.timezone || 'Asia/Kolkata'}) powered by MongoDB Atlas & SQLite SLA reporting.`}
        actions={
          <>
            <button type="button" onClick={handleSync} disabled={syncing} className="mq-btn-secondary">
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              Sync Daily Metrics
            </button>
            <Link to="/admin/reports" className="mq-btn-primary">
              Reports &amp; SLA <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {/* Primary KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          featured
          label="Today's Appointments"
          value={ops.todayAppointments ?? 0}
          subtitle={`${ops.totalMedicalRecords ?? 0} medical records filed`}
          icon={CalendarClock}
          delay={0}
        />
        <StatCard
          label="Active Doctors"
          value={ops.activeDoctors ?? 0}
          subtitle={`Across ${ops.activeDepartments ?? 0} departments`}
          icon={Stethoscope}
          delay={0.05}
        />
        <StatCard
          label="Registered Patients"
          value={ops.activePatients ?? 0}
          subtitle={`${ops.unreadNotifications ?? 0} unread alerts system-wide`}
          icon={UserRound}
          delay={0.1}
        />
        <StatCard
          label="SLA Compliance"
          value={rep.totalRows ? `${Math.round(((rep.compliantRows || 0) / rep.totalRows) * 100)}%` : '—'}
          subtitle={`${rep.compliantRows ?? 0} compliant · ${rep.breachedRows ?? 0} breached`}
          icon={CheckCircle2}
          delay={0.15}
        />
      </div>

      {/* Analytics Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 mq-card p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-charcoal">
                Department Performance (SQLite JOIN)
              </h2>
              <p className="text-xs text-charcoal-muted">Booked vs. completed appointments by department</p>
            </div>
            <Link to="/admin/reports" className="text-xs font-semibold text-emerald-brand hover:underline">
              Full Report
            </Link>
          </div>
          {barData.length === 0 ? (
            <div className="h-64 flex items-center justify-center rounded-xl bg-mint-soft text-sm text-charcoal-muted border border-dashed border-sage-muted">
              No daily metrics synced yet. Click &ldquo;Sync Daily Metrics&rdquo; after bookings occur.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E1EAE3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#526057' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#77847B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#fff',
                      borderColor: '#DCEBDF',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="Booked" fill="#DCEBDF" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Completed" fill="#174D3A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 mq-card p-6 flex flex-col">
          <h2 className="font-display text-base font-bold text-charcoal">Today&apos;s Queue Breakdown</h2>
          <p className="text-xs text-charcoal-muted mb-4">Live token distribution by status</p>
          {pieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-xl bg-mint-soft text-sm text-charcoal-muted border border-dashed border-sage-muted p-6 text-center">
              No queue tokens issued for today yet.
            </div>
          ) : (
            <>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3}>
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 space-y-2">
                {pieData.map((d) => (
                  <div key={d.name} className="flex items-center justify-between text-xs">
                    <StatusBadge status={d.name} />
                    <span className="font-semibold text-charcoal tabular-nums">{d.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Infrastructure & Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 mq-card p-6">
          <h2 className="font-display text-base font-bold text-charcoal mb-4">Quick Management</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Departments', desc: 'Manage clinical units', to: '/admin/departments', icon: Building2 },
              { label: 'Doctors', desc: 'Schedules & limits', to: '/admin/doctors', icon: Stethoscope },
              { label: 'Live Queues', desc: 'Monitor token flow', to: '/admin/queues', icon: CalendarClock },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="group rounded-2xl border border-sage-border bg-mint-soft/40 p-4 transition-all hover:bg-mint hover:border-emerald-brand/30"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border border-sage-border text-forest group-hover:bg-gradient-emerald group-hover:text-white group-hover:border-transparent transition-all">
                    <Icon className="h-4 w-4" />
                  </div>
                  <p className="mt-3 font-display text-sm font-bold text-charcoal">{item.label}</p>
                  <p className="text-xs text-charcoal-muted mt-0.5">{item.desc}</p>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 mq-card p-6">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint text-forest">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-charcoal">Database Engine Status</h2>
              <p className="text-xs text-charcoal-muted">Shared native MongoDB driver diagnostics</p>
            </div>
          </div>
          {dbStats ? (
            <div className="grid grid-cols-2 gap-3 mt-4">
              <div className="rounded-xl bg-mint-soft p-3 border border-sage-border">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-muted">Collections</p>
                <p className="mt-1 font-display text-xl font-bold text-forest">{dbStats.collectionsCount}</p>
              </div>
              <div className="rounded-xl bg-mint-soft p-3 border border-sage-border">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-muted">Indexes</p>
                <p className="mt-1 font-display text-xl font-bold text-forest">{dbStats.indexesCount}</p>
              </div>
              <div className="col-span-2 flex items-center justify-between text-xs text-charcoal-muted pt-1">
                <span>DB: <strong className="text-charcoal">{dbStats.databaseName}</strong></span>
                <span className="text-emerald-brand font-semibold">Connected</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-charcoal-muted mt-3">Diagnostics unavailable.</p>
          )}
        </div>
      </div>
    </div>
  );
}
