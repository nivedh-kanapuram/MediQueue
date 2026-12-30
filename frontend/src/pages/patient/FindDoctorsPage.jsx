import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Stethoscope, CalendarPlus, Award, Building2 } from 'lucide-react';
import { doctorService, departmentService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { PageHeader, EmptyState, LoadingSkeleton, StatusBadge } from '../../components/common/UI';
import { formatCurrency, getInitials } from '../../utils/formatters';

export default function FindDoctorsPage() {
  const toast = useToast();
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [deptCode, setDeptCode] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('consultationFee');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    departmentService.list({ activeOnly: true, limit: 100 }).then((r) => setDepartments(r.data || [])).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await doctorService.list({
        departmentCode: deptCode || undefined,
        search: search.trim() || undefined,
        sortBy,
        order: sortBy === 'consultationFee' ? 'asc' : 'desc',
        isAvailable: true,
        limit: 50,
      });
      setDoctors(res.data || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [deptCode, search, sortBy, toast]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        eyebrow="Specialist Directory"
        title="Find Doctors"
        description="Browse available doctors by department, specialization, or consultation fee."
      />

      <div className="mb-5 mq-card p-4 flex flex-col md:flex-row gap-3">
        <div className="flex-1 flex items-center gap-2.5">
          <Search className="h-4 w-4 text-charcoal-muted" />
          <input
            className="w-full bg-transparent text-sm focus:outline-none"
            placeholder="Search by doctor name or specialization..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="mq-input md:w-48" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="consultationFee">Fee: Low to High</option>
          <option value="experienceYears">Experience: High to Low</option>
        </select>
      </div>

      {/* Department Pills */}
      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setDeptCode('')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
            !deptCode ? 'bg-forest text-white shadow-sm' : 'bg-white border border-sage-border text-charcoal-secondary hover:bg-mint'
          }`}
        >
          All Departments
        </button>
        {departments.map((d) => (
          <button
            key={d._id}
            type="button"
            onClick={() => setDeptCode(d.code)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
              deptCode === d.code ? 'bg-forest text-white shadow-sm' : 'bg-white border border-sage-border text-charcoal-secondary hover:bg-mint'
            }`}
          >
            {d.name}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : doctors.length === 0 ? (
        <EmptyState icon={Stethoscope} title="No matching doctors" description="Try clearing filters or selecting another department." />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {doctors.map((doc) => (
            <div key={doc.id} className="mq-card p-6 flex flex-col justify-between gap-5 hover:border-emerald-brand/35 transition-all">
              <div>
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-emerald text-white font-display font-bold text-sm shadow-sm">
                    {getInitials(doc.user?.fullName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-bold text-charcoal truncate">
                      {doc.user?.fullName}
                    </h3>
                    <p className="text-xs font-medium text-emerald-brand truncate">{doc.specialization}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <StatusBadge status="active" label="Available" />
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-charcoal-secondary">
                  <p className="flex items-center gap-2">
                    <Building2 className="h-3.5 w-3.5 text-charcoal-muted" />
                    {doc.department?.name} ({doc.department?.floor || 'Main Building'})
                  </p>
                  <p className="flex items-center gap-2">
                    <Award className="h-3.5 w-3.5 text-charcoal-muted" />
                    {doc.experienceYears} years experience &middot; {doc.avgConsultationMinutes}m avg consult
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-sage-border pt-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-charcoal-muted font-semibold">Fee</p>
                  <p className="font-display text-lg font-bold text-forest">{formatCurrency(doc.consultationFee)}</p>
                </div>
                <Link to={`/patient/book?doctorId=${doc.id}`} className="mq-btn-primary px-4 py-2 text-xs">
                  <CalendarPlus className="h-3.5 w-3.5" /> Book Slot
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
