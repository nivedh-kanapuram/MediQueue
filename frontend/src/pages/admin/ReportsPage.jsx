import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, RefreshCw, FileDown, Plus, Pencil, Trash2 } from 'lucide-react';
import { reportingService } from '../../services';
import { downloadBlob, extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader,
  EmptyState,
  LoadingSkeleton,
  Modal,
  ConfirmDialog,
  StatusBadge,
} from '../../components/common/UI';
import { formatDateTime, getTodayLocalDate } from '../../utils/formatters';

const emptySlaForm = {
  departmentCode: '',
  departmentName: '',
  maxWaitMinutes: 25,
  maxDailyLoad: 30,
  escalationNoShowRatePct: 20,
  isActive: true,
};

export default function ReportsPage() {
  const toast = useToast();
  const [targets, setTargets] = useState([]);
  const [perfRows, setPerfRows] = useState([]);
  const [exportsList, setExportsList] = useState([]);
  const [syncDate, setSyncDate] = useState(getTodayLocalDate());
  const [breachOnly, setBreachOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [slaModal, setSlaModal] = useState(false);
  const [editingTarget, setEditingTarget] = useState(null);
  const [savingSla, setSavingSla] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingSla, setDeletingSla] = useState(false);
  const [slaForm, setSlaForm] = useState(emptySlaForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, p, e] = await Promise.all([
        reportingService.listSlaTargets(),
        reportingService.getPerformance({ breachOnly: breachOnly ? 'true' : 'false' }),
        reportingService.listExports({ limit: 10 }),
      ]);
      setTargets(t || []);
      setPerfRows(p.data || []);
      setExportsList(e || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [breachOnly, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await reportingService.syncDaily(syncDate);
      toast.success(`Synced ${res.syncedCount} department(s) for ${res.metricDate}`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = async () => {
    try {
      const blob = await reportingService.exportCsv({ breachOnly: breachOnly ? 'true' : 'false' });
      downloadBlob(blob, `mediqueue-performance-${syncDate}.csv`);
      toast.success('CSV report exported & logged in SQLite');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const openCreateSla = () => {
    setEditingTarget(null);
    setSlaForm(emptySlaForm);
    setSlaModal(true);
  };

  const openEditSla = (target) => {
    setEditingTarget(target);
    setSlaForm({
      departmentCode: target.departmentCode,
      departmentName: target.departmentName,
      maxWaitMinutes: target.maxWaitMinutes,
      maxDailyLoad: target.maxDailyLoad,
      escalationNoShowRatePct: target.escalationNoShowRatePct,
      isActive: Boolean(target.isActive),
    });
    setSlaModal(true);
  };

  const handleSaveSla = async (e) => {
    e.preventDefault();
    setSavingSla(true);
    try {
      const payload = {
        departmentCode: slaForm.departmentCode.trim().toUpperCase(),
        departmentName: slaForm.departmentName.trim(),
        maxWaitMinutes: Number(slaForm.maxWaitMinutes),
        maxDailyLoad: Number(slaForm.maxDailyLoad),
        escalationNoShowRatePct: Number(slaForm.escalationNoShowRatePct),
        isActive: Boolean(slaForm.isActive),
      };
      if (editingTarget) {
        await reportingService.updateSlaTarget(editingTarget.id, payload);
        toast.success(`SLA target ${payload.departmentCode} updated`);
      } else {
        await reportingService.createSlaTarget(payload);
        toast.success('SQLite SLA target added');
      }
      setSlaModal(false);
      setEditingTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingSla(false);
    }
  };

  const handleConfirmDeleteSla = async () => {
    if (!deleteTarget) return;
    setDeletingSla(true);
    try {
      await reportingService.deleteSlaTarget(deleteTarget.id);
      toast.success(`Deleted SLA target ${deleteTarget.departmentCode}`);
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setDeletingSla(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SQLite Reporting Engine"
        title="Reports & SLA Compliance"
        description="Synchronize daily MongoDB aggregations into SQLite, inspect JOINed SLA compliance, and stream CSV exports."
        actions={
          <>
            <input
              type="date"
              className="mq-input w-40 py-2"
              value={syncDate}
              onChange={(e) => setSyncDate(e.target.value)}
            />
            <button type="button" onClick={handleSync} disabled={syncing} className="mq-btn-secondary">
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} /> Sync
            </button>
            <button type="button" onClick={handleExport} className="mq-btn-primary">
              <FileDown className="h-4 w-4" /> Export CSV
            </button>
          </>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <>
          <div className="mq-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-sage-border">
              <h2 className="font-display text-base font-bold text-charcoal">Department SLA Performance</h2>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-charcoal-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={breachOnly}
                  onChange={(e) => setBreachOnly(e.target.checked)}
                  className="rounded border-sage-muted text-forest focus:ring-emerald-brand"
                />
                Breaches only
              </label>
            </div>
            {perfRows.length === 0 ? (
              <div className="p-6">
                <EmptyState icon={BarChart3} title="No performance rows" description="Sync daily metrics from MongoDB or adjust the breach filter." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className="mq-table-th">Date</th>
                      <th className="mq-table-th">Department</th>
                      <th className="mq-table-th">Booked</th>
                      <th className="mq-table-th">Completed</th>
                      <th className="mq-table-th">Avg Wait</th>
                      <th className="mq-table-th">SLA Target</th>
                      <th className="mq-table-th">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {perfRows.map((r, idx) => (
                      <tr key={`${r.metricDate}-${r.departmentCode}-${idx}`} className="hover:bg-mint-soft/40">
                        <td className="mq-table-td tabular-nums">{r.metricDate}</td>
                        <td className="mq-table-td">
                          <span className="font-semibold text-charcoal">{r.departmentName}</span>{' '}
                          <span className="text-xs text-charcoal-muted">({r.departmentCode})</span>
                        </td>
                        <td className="mq-table-td tabular-nums">{r.metrics.totalBooked}</td>
                        <td className="mq-table-td tabular-nums">{r.metrics.completedCount} ({r.metrics.completionRatePct}%)</td>
                        <td className="mq-table-td tabular-nums">{r.metrics.avgWaitMinutes} mins</td>
                        <td className="mq-table-td tabular-nums text-xs text-charcoal-muted">
                          &le; {r.targets.maxWaitMinutes}m / {r.targets.maxDailyLoad} load
                        </td>
                        <td className="mq-table-td"><StatusBadge status={r.sla.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 mq-card overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-sage-border">
                <h2 className="font-display text-base font-bold text-charcoal">SLA Targets (SQLite)</h2>
                <button type="button" onClick={openCreateSla} className="mq-btn-secondary px-3 py-1.5 text-xs">
                  <Plus className="h-3.5 w-3.5" /> Add Target
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className="mq-table-th">Code</th>
                      <th className="mq-table-th">Name</th>
                      <th className="mq-table-th">Max Wait</th>
                      <th className="mq-table-th">Max Load</th>
                      <th className="mq-table-th">No-Show %</th>
                      <th className="mq-table-th text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targets.map((t) => (
                      <tr key={t.id} className="hover:bg-mint-soft/40">
                        <td className="mq-table-td font-bold text-forest">{t.departmentCode}</td>
                        <td className="mq-table-td">
                          <span className="font-medium text-charcoal">{t.departmentName}</span>
                          {!t.isActive && (
                            <span className="ml-2 text-[10px] font-semibold uppercase text-charcoal-muted">(Inactive)</span>
                          )}
                        </td>
                        <td className="mq-table-td tabular-nums">{t.maxWaitMinutes}m</td>
                        <td className="mq-table-td tabular-nums">{t.maxDailyLoad}</td>
                        <td className="mq-table-td tabular-nums">{t.escalationNoShowRatePct}%</td>
                        <td className="mq-table-td text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditSla(t)}
                              className="rounded-lg p-1.5 text-forest hover:bg-mint transition-colors"
                              title="Edit SLA target"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(t)}
                              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 transition-colors"
                              title="Delete SLA target"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 mq-card p-5">
              <h2 className="font-display text-base font-bold text-charcoal mb-3">Recent CSV Exports</h2>
              {exportsList.length === 0 ? (
                <p className="text-xs text-charcoal-muted">No CSV exports generated yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {exportsList.map((e) => (
                    <div key={e.id} className="rounded-xl bg-mint-soft/70 border border-sage-border p-3">
                      <p className="truncate text-xs font-semibold text-charcoal">{e.fileName}</p>
                      <p className="text-[11px] text-charcoal-muted mt-0.5">
                        {e.rowCount} row(s) &middot; {formatDateTime(e.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <Modal
        open={slaModal}
        onClose={() => {
          setSlaModal(false);
          setEditingTarget(null);
        }}
        title={editingTarget ? `Edit SLA Target (${editingTarget.departmentCode})` : 'Create SLA Target'}
      >
        <form onSubmit={handleSaveSla} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">Department Code</label>
              <input
                required
                className="mq-input uppercase"
                value={slaForm.departmentCode}
                onChange={(e) => setSlaForm({ ...slaForm, departmentCode: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">Department Name</label>
              <input
                required
                className="mq-input"
                value={slaForm.departmentName}
                onChange={(e) => setSlaForm({ ...slaForm, departmentName: e.target.value })}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mq-label">Max Wait (m)</label>
              <input
                type="number"
                min={5}
                max={240}
                required
                className="mq-input"
                value={slaForm.maxWaitMinutes}
                onChange={(e) => setSlaForm({ ...slaForm, maxWaitMinutes: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">Max Load</label>
              <input
                type="number"
                min={1}
                max={500}
                required
                className="mq-input"
                value={slaForm.maxDailyLoad}
                onChange={(e) => setSlaForm({ ...slaForm, maxDailyLoad: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">No-Show %</label>
              <input
                type="number"
                min={0}
                max={100}
                required
                className="mq-input"
                value={slaForm.escalationNoShowRatePct}
                onChange={(e) => setSlaForm({ ...slaForm, escalationNoShowRatePct: e.target.value })}
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm font-medium text-charcoal cursor-pointer">
            <input
              type="checkbox"
              checked={slaForm.isActive}
              onChange={(e) => setSlaForm({ ...slaForm, isActive: e.target.checked })}
              className="rounded border-sage-muted text-forest focus:ring-emerald-brand"
            />
            Active SLA target
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={savingSla}
              onClick={() => {
                setSlaModal(false);
                setEditingTarget(null);
              }}
              className="mq-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingSla} className="mq-btn-primary">
              {savingSla ? 'Saving...' : editingTarget ? 'Save Changes' : 'Create Target'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteSla}
        loading={deletingSla}
        title="Delete SLA Target"
        message={`Delete SLA target "${deleteTarget?.departmentName}" (${deleteTarget?.departmentCode})? Targets referenced by historical daily metrics cannot be deleted.`}
        confirmLabel="Delete Target"
      />
    </div>
  );
}
