import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, ArrowRight, ShieldCheck, Clock, Activity } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BrandMark } from '../../components/common/UI';
import { extractErrorMessage } from '../../services/api';
import { getRoleHomePath } from '../../utils/formatters';

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(form);
      toast.success(`Welcome back, ${user.fullName}`);
      navigate(getRoleHomePath(user.role), { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ivory grid lg:grid-cols-12">
      {/* Left Botanical Brand Composition */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative overflow-hidden bg-gradient-forest text-white p-12 flex-col justify-between">
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-emerald-fresh/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-emerald-glow/15 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
        />

        <div className="relative z-10">
          <BrandMark light />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="relative z-10 max-w-xl"
        >
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 ring-1 ring-white/20 px-3.5 py-1.5 text-xs font-medium text-emerald-glow mb-6">
            <Activity className="h-3.5 w-3.5" />
            Intelligent Clinical Queue Platform
          </p>
          <h1 className="font-display text-4xl xl:text-[46px] font-bold leading-[1.12] tracking-tight">
            Calm, orchestrated care from booking to consultation.
          </h1>
          <p className="mt-5 text-base text-white/75 leading-relaxed max-w-lg">
            MediQueue replaces hospital waiting-room uncertainty with atomic slot
            scheduling, real-time digital queue tokens, protected medical records,
            and SLA-driven operational insight.
          </p>

          <div className="mt-10 grid grid-cols-3 gap-4">
            {[
              { icon: Clock, title: 'Live Tokens', desc: 'Immutable MQxxx queue flow' },
              { icon: ShieldCheck, title: 'Role Secured', desc: 'JWT, RBAC & ownership guards' },
              { icon: Activity, title: 'Dual Engine', desc: 'MongoDB Atlas + SQLite SLA' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl bg-white/[0.08] ring-1 ring-white/15 p-4"
                >
                  <Icon className="h-5 w-5 text-emerald-glow mb-2.5" />
                  <p className="font-display text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs text-white/65">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </motion.div>

        <div className="relative z-10 flex items-center justify-between text-xs text-white/55">
          <span>MediQueue Clinical Care Suite</span>
          <span>Timezone: Asia/Kolkata (IST)</span>
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-14 bg-ivory">
        <div className="mx-auto w-full max-w-md">
          <div className="lg:hidden mb-8">
            <BrandMark />
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-brand">
              Secure Portal Access
            </p>
            <h2 className="mt-1.5 font-display text-3xl font-bold text-charcoal">
              Sign in to MediQueue
            </h2>
            <p className="mt-2 text-sm text-charcoal-muted">
              Enter your email and password to access your Admin, Doctor, or Patient workspace.
            </p>

            {error && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label className="mq-label" htmlFor="login-email">Email Address</label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  className="mq-input"
                  placeholder="you@hospital.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div>
                <label className="mq-label" htmlFor="login-password">Password</label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    className="mq-input pr-11"
                    placeholder="Enter your password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-charcoal-muted hover:text-forest transition-colors"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={submitting} className="mq-btn-primary w-full py-3">
                {submitting ? 'Signing in...' : 'Sign In'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-7 border-t border-sage-border pt-6 text-center text-sm text-charcoal-muted">
              New patient?{' '}
              <Link
                to="/register"
                className="font-semibold text-forest hover:text-emerald-brand transition-colors"
              >
                Create your patient account
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
