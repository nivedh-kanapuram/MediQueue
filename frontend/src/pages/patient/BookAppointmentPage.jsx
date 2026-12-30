import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, CalendarDays, Sun, Moon } from 'lucide-react';
import { doctorService, appointmentService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { PageHeader, LoadingSkeleton, Modal } from '../../components/common/UI';
import {
  formatCurrency,
  formatDateOnly,
  formatTime12Hour,
  getTodayLocalDate,
} from '../../utils/formatters';

function getTomorrowLocalDate() {
  const today = getTodayLocalDate();
  const [y, m, d] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function getSlotStatusLabel(slot) {
  if (slot.isAvailable) return null;
  if (slot.reason === 'BOOKED') return 'Booked';
  if (slot.reason === 'PAST_SLOT') return 'Past';
  if (slot.reason === 'DAILY_LIMIT_REACHED') return 'Limit Full';
  return 'Unavailable';
}

function SlotSection({ icon: Icon, title, subtitle, slots, selectedSlot, onSelect }) {
  if (slots.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-sage-muted bg-mint-soft/40 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-charcoal-secondary mb-1">
          <Icon className="h-4 w-4 text-emerald-brand" />
          <span>{title}</span>
        </div>
        <p className="text-xs text-charcoal-muted">No consultation slots configured for this session.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-sage-border bg-mint-soft/30 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white border border-sage-border text-emerald-brand">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-forest">{title}</h3>
            {subtitle && <p className="text-[11px] text-charcoal-muted">{subtitle}</p>}
          </div>
        </div>
        <span className="text-[11px] font-semibold text-charcoal-secondary">
          {slots.filter((s) => s.isAvailable).length} available
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
        {slots.map((slot) => {
          const isSelected = selectedSlot?.startTime === slot.startTime;
          const statusLabel = getSlotStatusLabel(slot);
          const displayLabel = slot.displayStartTime || formatTime12Hour(slot.startTime);

          return (
            <button
              key={slot.startTime}
              type="button"
              disabled={!slot.isAvailable}
              onClick={() => onSelect(slot)}
              className={`rounded-xl border px-3 py-2.5 text-center transition-all ${
                isSelected
                  ? 'bg-gradient-emerald text-white border-transparent shadow-glow'
                  : slot.isAvailable
                    ? 'bg-white text-forest border-sage-border hover:border-emerald-brand hover:bg-mint'
                    : slot.reason === 'BOOKED'
                      ? 'bg-amber-50/70 text-amber-800/70 border-amber-200 cursor-not-allowed'
                      : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
              }`}
            >
              <span className={`block text-xs font-semibold tabular-nums ${!slot.isAvailable && !isSelected ? 'line-through' : ''}`}>
                {displayLabel}
              </span>
              {statusLabel && (
                <span className="block text-[10px] font-medium mt-0.5">{statusLabel}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function BookAppointmentPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState(searchParams.get('doctorId') || '');
  const [date, setDate] = useState(getTomorrowLocalDate());
  const [availability, setAvailability] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [reason, setReason] = useState('');
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    doctorService
      .list({ isAvailable: true, limit: 100 })
      .then((res) => {
        const list = res.data || [];
        setDoctors(list);
        if (!doctorId && list.length > 0) setDoctorId(list[0].id);
      })
      .catch((err) => toast.error(extractErrorMessage(err)))
      .finally(() => setLoadingDocs(false));
  }, []);

  useEffect(() => {
    if (!doctorId || !date) return;
    setLoadingSlots(true);
    setSelectedSlot(null);
    doctorService
      .getAvailability(doctorId, date)
      .then((data) => setAvailability(data))
      .catch((err) => {
        setAvailability(null);
        toast.error(extractErrorMessage(err));
      })
      .finally(() => setLoadingSlots(false));
  }, [doctorId, date]);

  const selectedDoctor = doctors.find((d) => d.id === doctorId);
  const allSlots = availability?.slots || [];
  const morningSlots = allSlots.filter((s) =>
    s.session ? s.session === 'morning' : s.startTime < '13:00'
  );
  const eveningSlots = allSlots.filter((s) =>
    s.session ? s.session === 'evening' : s.startTime >= '16:00'
  );

  const handleBook = async (e) => {
    e.preventDefault();
    if (!selectedSlot) {
      toast.error('Please pick an available time slot');
      return;
    }
    setSubmitting(true);
    try {
      const booked = await appointmentService.book({
        doctorId,
        queueDate: date,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        reason: reason.trim(),
      });
      setConfirmation(booked);
      toast.success(`Appointment confirmed! Queue token ${booked.currentQueue?.tokenCode}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingDocs) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Instant Token Booking"
        title="Book Appointment"
        description="Choose a specialist, pick a live slot from the Morning or Evening session, and receive your immutable MQxxx queue token immediately."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleBook} className="lg:col-span-8 mq-card p-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">1. Select Doctor</label>
              <select
                required
                className="mq-input"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.user?.fullName} — {d.department?.name} ({formatCurrency(d.consultationFee)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mq-label">2. Select Date</label>
              <input
                type="date"
                required
                min={getTodayLocalDate()}
                className="mq-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="mq-label mb-0">3. Pick Available Time Slot (IST)</label>
              {availability?.capacity && (
                <span className="text-xs font-medium text-emerald-brand">
                  {availability.capacity.remainingCapacity} / {availability.capacity.maxDailyPatients} daily capacity left
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] text-charcoal-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-white border border-sage-muted" /> Available
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-100 border border-amber-300" /> Booked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-100 border border-slate-300" /> Past / Unavailable
              </span>
            </div>

            {loadingSlots ? (
              <LoadingSkeleton rows={3} />
            ) : !availability || allSlots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-sage-muted bg-mint-soft/50 p-6 text-center text-sm text-charcoal-muted">
                {availability?.reason || 'No slots scheduled for this date. Try another day.'}
              </div>
            ) : (
              <div className="space-y-4">
                <SlotSection
                  icon={Sun}
                  title="Morning Slots – 09:00 AM to 01:00 PM"
                  subtitle="Hospital local time (IST)"
                  slots={morningSlots}
                  selectedSlot={selectedSlot}
                  onSelect={setSelectedSlot}
                />

                <div className="flex items-center gap-3 px-2">
                  <div className="h-px flex-1 bg-sage-border" />
                  <span className="text-[11px] font-medium text-charcoal-muted whitespace-nowrap">
                    Afternoon Break &middot; 01:00 PM to 04:00 PM (No Bookings)
                  </span>
                  <div className="h-px flex-1 bg-sage-border" />
                </div>

                <SlotSection
                  icon={Moon}
                  title="Evening Slots – 04:00 PM to 10:30 PM"
                  subtitle="Hospital local time (IST)"
                  slots={eveningSlots}
                  selectedSlot={selectedSlot}
                  onSelect={setSelectedSlot}
                />
              </div>
            )}
          </div>

          <div>
            <label className="mq-label">4. Reason for Visit (Optional)</label>
            <textarea
              rows={2}
              className="mq-input"
              placeholder="Briefly describe your symptoms or checkup purpose..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          <button type="submit" disabled={submitting || !selectedSlot} className="mq-btn-primary w-full py-3">
            {submitting ? 'Confirming & Issuing Token...' : 'Confirm Booking & Get Queue Token'}
          </button>
        </form>

        {/* Booking Summary */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl bg-gradient-forest text-white p-6 shadow-elevated">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-emerald-glow">
              Booking Summary
            </p>
            <h2 className="mt-2 font-display text-xl font-bold">
              {selectedDoctor?.user?.fullName || 'Select a doctor'}
            </h2>
            <p className="text-xs text-white/75 mt-0.5">
              {selectedDoctor?.specialization} &middot; {selectedDoctor?.department?.name}
            </p>

            <div className="mt-5 space-y-3 border-t border-white/15 pt-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-white/70 flex items-center gap-2"><CalendarDays className="h-4 w-4" /> Date</span>
                <span className="font-semibold">{formatDateOnly(date)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-white/70 flex items-center gap-2"><Clock className="h-4 w-4" /> Slot</span>
                <span className="font-semibold tabular-nums">
                  {selectedSlot
                    ? `${formatTime12Hour(selectedSlot.startTime)} – ${formatTime12Hour(selectedSlot.endTime)}`
                    : 'Not selected'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/15">
                <span className="text-white/70">Consultation Fee</span>
                <span className="font-display text-xl font-bold text-emerald-glow">
                  {selectedDoctor ? formatCurrency(selectedDoctor.consultationFee) : '—'}
                </span>
              </div>
            </div>
          </div>
          <p className="text-xs text-charcoal-muted px-2">
            Tokens are issued atomically at booking time and never reused. Bookings are unavailable during the 01:00 PM – 04:00 PM break.
          </p>
        </div>
      </div>

      {/* Confirmation Modal */}
      <Modal
        open={Boolean(confirmation)}
        onClose={() => {
          setConfirmation(null);
          navigate('/patient/appointments');
        }}
        title="Appointment Confirmed"
      >
        {confirmation && (
          <div className="text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-mint text-emerald-brand">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-widest font-semibold text-charcoal-muted">Your Queue Token</p>
              <p className="font-display text-4xl font-bold text-forest mt-1">
                {confirmation.currentQueue?.tokenCode}
              </p>
              <p className="text-xs text-charcoal-muted mt-1 font-mono">{confirmation.appointmentId}</p>
              <p className="text-sm font-medium text-charcoal-secondary mt-2">
                {formatDateOnly(confirmation.queueDate)} &middot;{' '}
                {formatTime12Hour(confirmation.localStartTime)} – {formatTime12Hour(confirmation.localEndTime)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm bg-mint-soft rounded-2xl p-4 border border-sage-border">
              <div>
                <p className="text-xs text-charcoal-muted">Queue Position</p>
                <p className="font-display text-xl font-bold text-forest">#{confirmation.queuePosition ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-charcoal-muted">Est. Wait</p>
                <p className="font-display text-xl font-bold text-forest">{confirmation.estimatedWaitMinutes ?? 0} mins</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/patient/appointments')}
              className="mq-btn-primary w-full"
            >
              View My Appointments
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
