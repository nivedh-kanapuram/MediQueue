import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ListOrdered, CheckCircle2, Clock, ArrowRight } from 'lucide-react';
import { queueService, appointmentService } from '../../services';
import { useAuth } from '../../context/AuthContext';
import { PageHeader, StatCard, LoadingSkeleton, StatusBadge } from '../../components/common/UI';
import { formatTime12Hour, getTodayLocalDate } from '../../utils/formatters';

export default function DoctorDashboardPage() {
  const { user, profile } = useAuth();
  const [queueData, setQueueData] = useState(null);
  const [upcoming, setUpcoming] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const today = getTodayLocalDate();
        const [q, appts] = await Promise.all([
          profile?._id ? queueService.getDoctorQueue(profile._id, today).catch(() => null) : null,
          appointmentService.list({ limit: 6, sortBy: 'startAt', order: 'asc' }),
        ]);
        setQueueData(q);
        setUpcoming(appts.data || []);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [profile]);

  if (loading) return <LoadingSkeleton rows={5} />;

  const cap = queueData?.capacity || {};
  const waiting = queueData?.waitingQueue || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Doctor Workspace"
        title={`Good day, ${user?.fullName?.split(' ')[0] || 'Doctor'}`}
        description={`${profile?.departmentId?.name || 'Clinical Department'} · Daily limit ${cap.maxDailyPatients ?? profile?.maxDailyPatients ?? '—'} patients`}
        actions={
          <Link to="/doctor/queue" className="mq-btn-primary">
            Open Live Queue <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          featured
          label="Now Consulting"
          value={queueData?.currentConsulting?.tokenCode || 'Ready'}
          subtitle={queueData?.currentConsulting?.patient?.fullName || 'Call next patient when ready'}
          icon={ListOrdered}
        />
        <StatCard
          label="Waiting Today"
          value={waiting.length}
          subtitle={`${cap.totalTokensIssued ?? 0} tokens issued`}
          icon={Clock}
          delay={0.05}
        />
        <StatCard
          label="Completed Today"
          value={queueData?.completedQueue?.length ?? 0}
          subtitle="Consultations finished"
          icon={CheckCircle2}
          delay={0.1}
        />
        <StatCard
          label="Capacity Left"
          value={cap.remainingCapacity ?? '—'}
          subtitle={`${cap.capacityUsed ?? 0} / ${cap.maxDailyPatients ?? 0} used`}
          icon={CalendarClock}
          delay={0.15}
        />
      </div>

      <div className="mq-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-charcoal">Assigned Appointments</h2>
          <Link to="/doctor/appointments" className="text-xs font-semibold text-emerald-brand hover:underline">
            View All
          </Link>
        </div>
        {upcoming.length === 0 ? (
          <p className="text-sm text-charcoal-muted">No appointments assigned yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">Token</th>
                  <th className="mq-table-th">Patient</th>
                  <th className="mq-table-th">Date &amp; Slot</th>
                  <th className="mq-table-th">Status</th>
                </tr>
              </thead>
              <tbody>
                {upcoming.map((a) => (
                  <tr key={a.id}>
                    <td className="mq-table-td font-display font-bold text-forest">{a.currentQueue?.tokenCode || '—'}</td>
                    <td className="mq-table-td font-medium">{a.patient?.fullName || a.patient?.patientCode}</td>
                    <td className="mq-table-td text-xs tabular-nums">{a.queueDate} &middot; {formatTime12Hour(a.localStartTime)}</td>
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
