import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Pencil, Trash2, Search } from 'lucide-react';
import { departmentService } from '../../services';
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

const emptyForm = { code: '', name: '', description: '', floor: '', contactExtension: '' };

export default function DepartmentsPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await departmentService.list({ search: search.trim() || undefined, limit: 100 });
      setItems(res.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditing(dept);
    setForm({
      code: dept.code,
      name: dept.name,
      description: dept.description || '',
      floor: dept.floor || '',
      contactExtension: dept.contactExtension || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        description: form.description.trim(),
        floor: form.floor.trim(),
        contactExtension: form.contactExtension.trim(),
      };
      if (editing) {
        await departmentService.update(editing._id, payload);
        toast.success('Department updated');
      } else {
        await departmentService.create(payload);
        toast.success('Department created');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await departmentService.remove(deleteTarget._id);
      toast.success('Department deactivated');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Hospital Structure"
        title="Departments"
        description="Manage clinical departments, locations, and contact extensions."
        actions={
          <button type="button" onClick={openCreate} className="mq-btn-primary">
            <Plus className="h-4 w-4" /> Add Department
          </button>
        }
      />

      <div className="mb-5 mq-card p-4 flex items-center gap-3">
        <Search className="h-4 w-4 text-charcoal-muted" />
        <input
          className="w-full bg-transparent text-sm text-charcoal placeholder:text-charcoal-muted focus:outline-none"
          placeholder="Search departments by code or name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No departments found"
          description="Create your first clinical department to assign doctors."
        />
      ) : (
        <div className="mq-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">Code</th>
                  <th className="mq-table-th">Department</th>
                  <th className="mq-table-th">Floor</th>
                  <th className="mq-table-th">Extension</th>
                  <th className="mq-table-th">Status</th>
                  <th className="mq-table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((dept) => (
                  <tr key={dept._id} className="hover:bg-mint-soft/40 transition-colors">
                    <td className="mq-table-td font-display font-bold text-forest">{dept.code}</td>
                    <td className="mq-table-td">
                      <p className="font-semibold text-charcoal">{dept.name}</p>
                      {dept.description && (
                        <p className="text-xs text-charcoal-muted line-clamp-1">{dept.description}</p>
                      )}
                    </td>
                    <td className="mq-table-td text-charcoal-secondary">{dept.floor || '—'}</td>
                    <td className="mq-table-td text-charcoal-secondary">{dept.contactExtension || '—'}</td>
                    <td className="mq-table-td">
                      <StatusBadge status={dept.isActive ? 'active' : 'inactive'} />
                    </td>
                    <td className="mq-table-td text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(dept)}
                          className="rounded-lg p-2 text-forest hover:bg-mint"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(dept)}
                          className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                          title="Deactivate"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Department' : 'Create Department'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mq-label">Code</label>
              <input
                required
                className="mq-input uppercase"
                placeholder="CARD"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </div>
            <div>
              <label className="mq-label">Floor</label>
              <input
                className="mq-input"
                placeholder="2nd Floor"
                value={form.floor}
                onChange={(e) => setForm({ ...form, floor: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="mq-label">Department Name</label>
            <input
              required
              className="mq-input"
              placeholder="Cardiology"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="mq-label">Contact Extension</label>
            <input
              className="mq-input"
              placeholder="201"
              value={form.contactExtension}
              onChange={(e) => setForm({ ...form, contactExtension: e.target.value })}
            />
          </div>
          <div>
            <label className="mq-label">Description</label>
            <textarea
              rows={2}
              className="mq-input"
              placeholder="Heart and cardiovascular care"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="mq-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="mq-btn-primary">
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Department'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Deactivate Department"
        message={`Soft-delete "${deleteTarget?.name}" (${deleteTarget?.code})? Departments with active doctors cannot be deactivated.`}
        confirmLabel="Deactivate"
      />
    </div>
  );
}
