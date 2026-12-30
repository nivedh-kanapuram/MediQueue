import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';

export function BrandMark({ light = false }) {
  return (
    <div className="select-none leading-none">
      <span
        className={`font-display text-xl font-bold tracking-tight ${
          light ? 'text-white' : 'text-forest'
        }`}
      >
        Medi<span className={light ? 'text-emerald-glow' : 'text-emerald-brand'}>Queue</span>
      </span>
      <p
        className={`text-[10px] font-medium uppercase tracking-[0.16em] mt-1 ${
          light ? 'text-white/65' : 'text-charcoal-muted'
        }`}
      >
        Clinical Care Suite
      </p>
    </div>
  );
}

const STATUS_STYLES = {
  scheduled: 'bg-mint text-forest border-sage-muted',
  waiting: 'bg-amber-50 text-amber-800 border-amber-200',
  consulting: 'bg-gradient-emerald text-white border-transparent shadow-sm',
  completed: 'bg-emerald-50 text-emerald-brand border-emerald-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
  missed: 'bg-rose-50 text-rose-700 border-rose-200',
  COMPLIANT: 'bg-mint text-forest border-sage-muted',
  BREACH: 'bg-rose-50 text-rose-700 border-rose-200',
  active: 'bg-mint text-forest border-sage-muted',
  inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  admin: 'bg-forest text-white border-transparent',
  doctor: 'bg-mint text-forest border-sage-muted',
  patient: 'bg-slate-100 text-charcoal-secondary border-slate-200',
};

export function StatusBadge({ status, label }) {
  const key = String(status || '').trim();
  const style = STATUS_STYLES[key] || 'bg-mint-soft text-charcoal-secondary border-sage-border';
  const text = label || key.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize whitespace-nowrap ${style}`}
    >
      {key === 'consulting' && (
        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
      )}
      {text}
    </span>
  );
}

export function StatCard({ label, value, subtitle, icon: Icon, featured = false, delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay }}
      className={`relative overflow-hidden rounded-2xl p-5 border transition-all duration-200 ${
        featured
          ? 'bg-gradient-forest text-white border-forest-deep shadow-elevated'
          : 'bg-white text-charcoal border-sage-border shadow-card hover:border-sage-muted'
      }`}
    >
      {featured && (
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-emerald-fresh/20 blur-2xl" />
      )}
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p
            className={`text-xs font-semibold uppercase tracking-wider ${
              featured ? 'text-white/75' : 'text-charcoal-muted'
            }`}
          >
            {label}
          </p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight tabular-nums">
            {value}
          </p>
          {subtitle && (
            <p
              className={`mt-1.5 text-xs ${
                featured ? 'text-white/75' : 'text-charcoal-muted'
              }`}
            >
              {subtitle}
            </p>
          )}
        </div>
        {Icon && (
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              featured
                ? 'bg-white/15 text-emerald-glow ring-1 ring-white/15'
                : 'bg-mint text-forest'
            }`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </motion.div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-brand mb-1">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-2xl sm:text-[28px] font-bold text-charcoal tracking-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-charcoal-muted max-w-2xl">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-sage-muted bg-mint-soft/50 px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-sage-border text-forest shadow-sm">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <h3 className="font-display text-base font-semibold text-charcoal">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-charcoal-muted">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-14 w-full rounded-xl bg-sage/45" />
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, children, size = 'md' }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    if (open) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const maxW =
    size === 'lg' ? 'max-w-2xl' : size === 'xl' ? 'max-w-4xl' : 'max-w-lg';

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-forest-deep/45 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className={`relative z-10 w-full ${maxW} max-h-[90vh] overflow-y-auto rounded-3xl border border-sage-border bg-white shadow-elevated`}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-sage-border bg-white/95 backdrop-blur-sm px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-charcoal">{title}</h2>
                {subtitle && <p className="mt-0.5 text-xs text-charcoal-muted">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-1.5 text-charcoal-muted hover:bg-mint hover:text-forest transition-colors"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger = true, loading = false }) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            danger ? 'bg-rose-50 text-rose-600' : 'bg-mint text-forest'
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="text-sm text-charcoal-secondary leading-relaxed pt-1">{message}</p>
      </div>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button type="button" onClick={onClose} className="mq-btn-secondary" disabled={loading}>
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={danger ? 'mq-btn-danger' : 'mq-btn-primary'}
          disabled={loading}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Pagination({ page, totalPages, total, onPageChange }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-1">
      <p className="text-xs text-charcoal-muted">
        Page <span className="font-semibold text-charcoal">{page}</span> of{' '}
        <span className="font-semibold text-charcoal">{totalPages}</span>
        {total !== undefined && (
          <> &middot; <span className="font-semibold text-charcoal">{total}</span> total records</>
        )}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="mq-btn-secondary px-3 py-1.5 text-xs"
        >
          <ChevronLeft className="h-4 w-4" /> Prev
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="mq-btn-secondary px-3 py-1.5 text-xs"
        >
          Next <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
