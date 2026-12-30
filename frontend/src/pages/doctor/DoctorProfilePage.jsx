import React, { useEffect, useState } from 'react';
import { CalendarOff, Plus, Trash2, Save, Pencil, X } from 'lucide-react';
import { doctorService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader, LoadingSkeleton, ConfirmDialog } from '../../components/common/UI';
import { DAY_NAMES, formatTime12Hour } from '../../utils/formatters';

function buildSevenDayDraft(weeklySchedule = [], defaultDuration = 15) {
  return DAY_NAMES.map((name, dayOfWeek) => {
    const existing = weeklySchedule
      .filter((s) => s.dayOfWeek === dayOfWeek)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .map((s) => ({
        startTime: s.startTime,
        endTime: s.endTime,
        slotDurationMinutes: s.slotDurationMinutes || defaultDuration,
      }));
    return {
      dayOfWeek,
      name,
      enabled: existing.length > 0,
      windows:
        existing.length > 0
          ? existing
          : [
              { startTime: '09:00', endTime: '13:00', slotDurationMinutes: defaultDuration },
              { startTime: '16:00', endTime: '22:30', slotDurationMinutes: defaultDuration },
            ],
    };
  });
}

function validateScheduleDraft(days) {
  const flat = [];
  for (const day of days) {
    if (!day.enabled) continue;
    if (day.windows.length === 0) {
      return `Add at least one time window for ${day.name} or disable it.`;
    }
    const sorted = [...day.windows].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let i = 0; i < sorted.length; i += 1) {
      const w = sorted[i];
      if (!w.startTime || !w.endTime || w.endTime <= w.startTime) {
        return `${day.name}: end time must be later than start time.`;
      }
      const dur = Number(w.slotDurationMinutes);
      if (!Number.isInteger(dur) || dur < 5 || dur > 120) {
        return `${day.name}: slot duration must be between 5 and 120 minutes.`;
      }
      if (i > 0 && sorted[i].startTime < sorted[i - 1].endTime) {
        return `${day.name}: overlapping consultation windows (${formatTime12Hour(sorted[i - 1].startTime)}–${formatTime12Hour(sorted[i - 1].endTime)} and ${formatTime12Hour(sorted[i].startTime)}–${formatTime12Hour(sorted[i].endTime)}).`;
      }
      flat.push({
        dayOfWeek: day.dayOfWeek,
        startTime: w.startTime,
        endTime: w.endTime,
        slotDurationMinutes: dur,
      });
    }
  }
  if (flat.length > 21) {
    return 'A maximum of 21 weekly consultation windows is allowed.';
  }
  return { payload: flat };
}

export default function DoctorProfilePage() {
  const { profile, refreshSession } = useAuth();
  const toast = useToast();
  const [doctor, setDoctor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [blockDate, setBlockDate] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [unblockTarget, setUnblockTarget] = useState(null);
  const [unblocking, setUnblocking] = useState(false);

  const [form, setForm] = useState({
    consultationFee: 0,
    avgConsultationMinutes: 15,
    maxDailyPatients: 20,
    isAvailable: true,
  });

  const [editingSchedule, setEditingSchedule] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState([]);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState('');

  const load = async () => {
    if (!profile?._id) return;
    setLoading(true);
    try {
      const data = await doctorService.getById(profile._id);
      setDoctor(data);
      setForm({
        consultationFee: data.consultationFee,
        avgConsultationMinutes: data.avgConsultationMinutes,
        maxDailyPatients: data.maxDailyPatients,
        isAvailable: data.isAvailable,
      });
      setScheduleDraft(buildSevenDayDraft(data.weeklySchedule, data.avgConsultationMinutes || 15));
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [profile?._id]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await doctorService.update(profile._id, {
        consultationFee: Number(form.consultationFee),
        avgConsultationMinutes: Number(form.avgConsultationMinutes),
        maxDailyPatients: Number(form.maxDailyPatients),
        isAvailable: Boolean(form.isAvailable),
      });
      toast.success('Profile updated');
      await refreshSession();
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleBlock = async (e) => {
    e.preventDefault();
    if (!blockDate) return;
    try {
      await doctorService.addBlockedDate(profile._id, { date: blockDate, reason: blockReason || 'Unavailable' });
      toast.success(`Blocked ${blockDate}`);
      setBlockDate('');
      setBlockReason('');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleConfirmUnblock = async () => {
    if (!unblockTarget) return;
    setUnblocking(true);
    try {
      await doctorService.removeBlockedDate(profile._id, unblockTarget.date);
      toast.success(`Removed block on ${unblockTarget.date}`);
      setUnblockTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setUnblocking(false);
    }
  };

  const toggleDay = (dayOfWeek) => {
    setScheduleError('');
    setScheduleDraft((prev) =>
      prev.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, enabled: !d.enabled } : d))
    );
  };

  const updateWindow = (dayOfWeek, idx, field, value) => {
    setScheduleError('');
    setScheduleDraft((prev) =>
      prev.map((d) => {
        if (d.dayOfWeek !== dayOfWeek) return d;
        const windows = d.windows.map((w, i) => (i === idx ? { ...w, [field]: value } : w));
        return { ...d, windows };
      })
    );
  };

  const addWindow = (dayOfWeek) => {
    setScheduleError('');
    setScheduleDraft((prev) =>
      prev.map((d) => {
        if (d.dayOfWeek !== dayOfWeek) return d;
        if (d.windows.length >= 3) return d;
        const duration = doctor?.avgConsultationMinutes || 15;
        const hasEvening = d.windows.some((w) => w.startTime >= '13:00');
        const hasMorning = d.windows.some((w) => w.startTime < '13:00');
        const nextWindow = !hasEvening
          ? { startTime: '16:00', endTime: '22:30', slotDurationMinutes: duration }
          : !hasMorning
            ? { startTime: '09:00', endTime: '13:00', slotDurationMinutes: duration }
            : { startTime: '16:00', endTime: '18:00', slotDurationMinutes: duration };
        return {
          ...d,
          windows: [...d.windows, nextWindow],
        };
      })
    );
  };

  const removeWindow = (dayOfWeek, idx) => {
    setScheduleError('');
    setScheduleDraft((prev) =>
      prev.map((d) => {
        if (d.dayOfWeek !== dayOfWeek) return d;
        const windows = d.windows.filter((_, i) => i !== idx);
        return { ...d, windows, enabled: windows.length > 0 ? d.enabled : false };
      })
    );
  };

  const handleSaveSchedule = async () => {
    const check = validateScheduleDraft(scheduleDraft);
    if (typeof check === 'string') {
      setScheduleError(check);
      return;
    }
    setSavingSchedule(true);
    setScheduleError('');
    try {
      await doctorService.updateSchedule(profile._id, check.payload);
      toast.success('Weekly consultation schedule updated');
      setEditingSchedule(false);
      await load();
    } catch (err) {
      setScheduleError(extractErrorMessage(err));
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleCancelSchedule = () => {
    setScheduleDraft(buildSevenDayDraft(doctor?.weeklySchedule || [], doctor?.avgConsultationMinutes || 15));
    setScheduleError('');
    setEditingSchedule(false);
  };

  if (loading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={doctor?.doctorCode || 'Doctor Settings'}
        title="Schedule & Profile"
        description={`${doctor?.specialization || ''} · ${doctor?.department?.name || ''}`}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleSave} className="lg:col-span-6 mq-card p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-charcoal">Consultation Settings</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mq-label">Fee (INR)</label>
              <input type="number" min={0} className="mq-input" value={form.consultationFee} onChange={(e) => setForm({ ...form, consultationFee: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Avg Mins</label>
              <input type="number" min={5} max={120} className="mq-input" value={form.avgConsultationMinutes} onChange={(e) => setForm({ ...form, avgConsultationMinutes: e.target.value })} />
            </div>
            <div>
              <label className="mq-label">Daily Limit</label>
              <input type="number" min={1} max={200} className="mq-input" value={form.maxDailyPatients} onChange={(e) => setForm({ ...form, maxDailyPatients: e.target.value })} />
            </div>
          </div>
          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-charcoal cursor-pointer">
            <input type="checkbox" checked={form.isAvailable} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} className="rounded border-sage-muted text-forest" />
            Accepting new appointments
          </label>
          <div className="pt-2">
            <button type="submit" className="mq-btn-primary">
              <Save className="h-4 w-4" /> Save Changes
            </button>
          </div>
        </form>

        <div className="lg:col-span-6 mq-card p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-charcoal flex items-center gap-2">
            <CalendarOff className="h-4 w-4 text-emerald-brand" /> Blocked Dates / Leave
          </h2>
          <form onSubmit={handleBlock} className="flex flex-col sm:flex-row gap-2.5">
            <input type="date" required className="mq-input sm:w-44" value={blockDate} onChange={(e) => setBlockDate(e.target.value)} />
            <input className="mq-input flex-1" placeholder="Reason (e.g. Conference)" value={blockReason} onChange={(e) => setBlockReason(e.target.value)} />
            <button type="submit" className="mq-btn-secondary shrink-0">
              <Plus className="h-4 w-4" /> Block
            </button>
          </form>
          <div className="space-y-2">
            {(doctor?.blockedDates || []).length === 0 ? (
              <p className="text-xs text-charcoal-muted">No blocked dates scheduled.</p>
            ) : (
              doctor.blockedDates.map((b) => (
                <div key={b.date} className="flex items-center justify-between rounded-xl bg-mint-soft border border-sage-border px-3.5 py-2.5 text-sm">
                  <span><strong className="text-forest">{b.date}</strong> — {b.reason}</span>
                  <button
                    type="button"
                    onClick={() => setUnblockTarget(b)}
                    className="text-rose-600 hover:bg-rose-50 rounded-lg p-1.5"
                    title="Remove blocked date"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Interactive Weekly Schedule Editor */}
      <div className="mq-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-charcoal">Weekly Consultation Hours</h2>
            <p className="text-xs text-charcoal-muted mt-0.5">
              Configure availability windows and slot durations across all 7 days (up to 3 windows per day).
            </p>
          </div>
          {!editingSchedule ? (
            <button
              type="button"
              onClick={() => {
                setScheduleDraft(buildSevenDayDraft(doctor?.weeklySchedule || [], doctor?.avgConsultationMinutes || 15));
                setEditingSchedule(true);
              }}
              className="mq-btn-secondary px-3.5 py-2 text-xs"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Schedule
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelSchedule}
                disabled={savingSchedule}
                className="mq-btn-secondary px-3.5 py-2 text-xs"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSchedule}
                disabled={savingSchedule}
                className="mq-btn-primary px-3.5 py-2 text-xs"
              >
                <Save className="h-3.5 w-3.5" /> {savingSchedule ? 'Saving...' : 'Save Schedule'}
              </button>
            </div>
          )}
        </div>

        {scheduleError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {scheduleError}
          </div>
        )}

        {!editingSchedule ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {DAY_NAMES.map((dayName, dayOfWeek) => {
              const slots = (doctor?.weeklySchedule || [])
                .filter((s) => s.dayOfWeek === dayOfWeek)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
              return (
                <div
                  key={dayName}
                  className={`rounded-xl border p-3.5 ${
                    slots.length > 0
                      ? 'border-sage-border bg-mint-soft/60'
                      : 'border-dashed border-sage-border bg-white/60'
                  }`}
                >
                  <p className={`font-display text-sm font-bold ${slots.length > 0 ? 'text-forest' : 'text-charcoal-muted'}`}>
                    {dayName}
                  </p>
                  {slots.length === 0 ? (
                    <p className="text-xs text-charcoal-muted mt-1">Unavailable</p>
                  ) : (
                    <div className="mt-1 space-y-0.5">
                      {slots.map((slot, i) => (
                        <p key={i} className="text-xs text-charcoal-secondary tabular-nums">
                          {formatTime12Hour(slot.startTime)} – {formatTime12Hour(slot.endTime)} ({slot.slotDurationMinutes}m)
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-sage-border/70 border border-sage-border rounded-2xl overflow-hidden">
            {scheduleDraft.map((day) => (
              <div
                key={day.dayOfWeek}
                className={`p-4 flex flex-col lg:flex-row lg:items-start gap-4 transition-colors ${
                  day.enabled ? 'bg-white' : 'bg-mint-soft/35'
                }`}
              >
                <div className="flex items-center justify-between lg:justify-start gap-3 lg:w-44 shrink-0 pt-1">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={day.enabled}
                      onChange={() => toggleDay(day.dayOfWeek)}
                      className="rounded border-sage-muted text-forest focus:ring-emerald-brand"
                    />
                    <span className={`font-display text-sm font-bold ${day.enabled ? 'text-forest' : 'text-charcoal-muted'}`}>
                      {day.name}
                    </span>
                  </label>
                  {!day.enabled && (
                    <span className="text-[11px] text-charcoal-muted lg:hidden">Off</span>
                  )}
                </div>

                {!day.enabled ? (
                  <p className="text-xs text-charcoal-muted pt-1.5 hidden lg:block">Unavailable</p>
                ) : (
                  <div className="flex-1 space-y-2.5">
                    {day.windows.map((win, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-2.5">
                        <input
                          type="time"
                          className="mq-input w-32 py-1.5 text-xs"
                          value={win.startTime}
                          onChange={(e) => updateWindow(day.dayOfWeek, idx, 'startTime', e.target.value)}
                          aria-label={`${day.name} start time`}
                        />
                        <span className="text-xs text-charcoal-muted">to</span>
                        <input
                          type="time"
                          className="mq-input w-32 py-1.5 text-xs"
                          value={win.endTime}
                          onChange={(e) => updateWindow(day.dayOfWeek, idx, 'endTime', e.target.value)}
                          aria-label={`${day.name} end time`}
                        />
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={5}
                            max={120}
                            className="mq-input w-20 py-1.5 text-xs"
                            value={win.slotDurationMinutes}
                            onChange={(e) => updateWindow(day.dayOfWeek, idx, 'slotDurationMinutes', e.target.value)}
                            aria-label={`${day.name} slot duration`}
                          />
                          <span className="text-xs text-charcoal-muted">mins</span>
                        </div>
                        {win.startTime && win.endTime && (
                          <span className="rounded-lg bg-mint-soft border border-sage-border px-2 py-1 text-[11px] font-medium text-forest tabular-nums">
                            {formatTime12Hour(win.startTime)} – {formatTime12Hour(win.endTime)}
                          </span>
                        )}
                        {day.windows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeWindow(day.dayOfWeek, idx)}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Remove window"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    {day.windows.length < 3 && (
                      <button
                        type="button"
                        onClick={() => addWindow(day.dayOfWeek)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-brand hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add window
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(unblockTarget)}
        onClose={() => setUnblockTarget(null)}
        onConfirm={handleConfirmUnblock}
        loading={unblocking}
        danger={false}
        title="Remove Blocked Date"
        message={`Unblock ${unblockTarget?.date} ("${unblockTarget?.reason}")? Patients will be able to book appointments on this date again if it falls within your weekly schedule.`}
        confirmLabel="Remove Block"
      />
    </div>
  );
}
