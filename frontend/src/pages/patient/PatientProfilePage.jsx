import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { patientService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader, LoadingSkeleton } from '../../components/common/UI';

export default function PatientProfilePage() {
  const { refreshSession } = useAuth();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [code, setCode] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    dateOfBirth: '',
    gender: 'prefer_not_to_say',
    bloodGroup: '',
    allergies: '',
    address: '',
  });

  useEffect(() => {
    patientService
      .getMe()
      .then((p) => {
        setCode(p.patientCode);
        setForm({
          fullName: p.user?.fullName || '',
          phone: p.user?.phone || '',
          dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '',
          gender: p.gender || 'prefer_not_to_say',
          bloodGroup: p.bloodGroup || '',
          allergies: (p.allergies || []).join(', '),
          address: p.address || '',
        });
      })
      .catch((err) => toast.error(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await patientService.updateMe({
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || undefined,
        dateOfBirth: form.dateOfBirth || null,
        gender: form.gender,
        bloodGroup: form.bloodGroup || null,
        allergies: form.allergies.split(',').map((s) => s.trim()).filter(Boolean),
        address: form.address.trim(),
      });
      toast.success('Profile saved');
      await refreshSession();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;

  return (
    <div>
      <PageHeader
        eyebrow={code || 'Personal Information'}
        title="My Profile"
        description="Keep your health details and contact information up to date for your doctors."
      />

      <form onSubmit={handleSave} className="mq-card p-6 max-w-2xl space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mq-label">Full Name</label>
            <input required className="mq-input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div>
            <label className="mq-label">Phone</label>
            <input className="mq-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mq-label">Date of Birth</label>
            <input type="date" className="mq-input" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
          </div>
          <div>
            <label className="mq-label">Gender</label>
            <select className="mq-input" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="prefer_not_to_say">Prefer not to say</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="mq-label">Blood Group</label>
            <select className="mq-input" value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}>
              <option value="">Not specified</option>
              {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                <option key={bg} value={bg}>{bg}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="mq-label">Allergies (comma-separated)</label>
          <input className="mq-input" placeholder="Penicillin, Dust" value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} />
        </div>
        <div>
          <label className="mq-label">Address</label>
          <textarea rows={2} className="mq-input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </div>
        <div className="pt-2">
          <button type="submit" disabled={saving} className="mq-btn-primary">
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
