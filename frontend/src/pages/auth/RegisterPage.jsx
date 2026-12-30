import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BrandMark } from '../../components/common/UI';
import { extractErrorMessage } from '../../services/api';

export default function RegisterPage() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
      };
      if (form.phone.trim()) payload.phone = form.phone.trim();

      const user = await register(payload);
      toast.success(`Account created! Welcome, ${user.fullName}`);
      navigate('/patient/dashboard', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to create account'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ivory grid lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 relative overflow-hidden bg-gradient-forest text-white p-12 flex-col justify-between">
        <div className="pointer-events-none absolute -top-20 -right-20 h-80 w-80 rounded-full bg-emerald-fresh/25 blur-3xl" />
        <div className="relative z-10">
          <BrandMark light />
        </div>
        <div className="relative z-10 max-w-md">
          <h1 className="font-display text-4xl font-bold leading-tight">
            Your care journey, simplified.
          </h1>
          <p className="mt-4 text-sm text-white/75 leading-relaxed">
            Register once to browse specialists, book live time slots, track your
            queue token in real time, and download prescriptions securely.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-white/85">
            {[
              'Instant MQxxx queue token at booking time',
              'Live queue position & estimated wait time',
              'Easy cancellation & reschedule history',
              'Secure medical records & prescription downloads',
            ].map((text) => (
              <li key={text} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-glow shrink-0" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 text-xs text-white/55">
          Public registration creates Patient accounts only. Staff accounts are managed by the Hospital Admin.
        </p>
      </div>

      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-ivory">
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
              Patient Registration
            </p>
            <h2 className="mt-1.5 font-display text-3xl font-bold text-charcoal">
              Create your account
            </h2>
            <p className="mt-2 text-sm text-charcoal-muted">
              Get started in less than a minute.
            </p>

            {error && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <div>
                <label className="mq-label" htmlFor="reg-name">Full Name</label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  minLength={2}
                  className="mq-input"
                  placeholder="Priya Nair"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                />
              </div>

              <div>
                <label className="mq-label" htmlFor="reg-email">Email Address</label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  className="mq-input"
                  placeholder="priya@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div>
                <label className="mq-label" htmlFor="reg-phone">Phone (Optional)</label>
                <input
                  id="reg-phone"
                  type="tel"
                  className="mq-input"
                  placeholder="9876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>

              <div>
                <label className="mq-label" htmlFor="reg-password">Password</label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    className="mq-input pr-11"
                    placeholder="Min. 8 chars with letter & number"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-charcoal-muted hover:text-forest"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={submitting} className="mq-btn-primary w-full py-3 mt-2">
                {submitting ? 'Creating account...' : 'Create Patient Account'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-7 border-t border-sage-border pt-6 text-center text-sm text-charcoal-muted">
              Already registered?{' '}
              <Link
                to="/login"
                className="font-semibold text-forest hover:text-emerald-brand transition-colors"
              >
                Sign in instead
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
