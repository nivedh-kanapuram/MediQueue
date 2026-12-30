import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  LogOut,
  Menu,
  X,
  KeyRound,
  LayoutDashboard,
  Users,
  Building2,
  Stethoscope,
  UserRound,
  CalendarClock,
  ListOrdered,
  FileText,
  BarChart3,
  ShieldCheck,
  Search,
  CalendarPlus,
  History,
  UserCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { BrandMark } from '../components/common/UI';
import { getInitials, getRoleHomePath } from '../utils/formatters';

const NAV_BY_ROLE = {
  admin: [
    { label: 'Overview', to: '/admin/dashboard', icon: LayoutDashboard },
    { label: 'Appointments', to: '/admin/appointments', icon: CalendarClock },
    { label: 'Live Queues', to: '/admin/queues', icon: ListOrdered },
    { label: 'Departments', to: '/admin/departments', icon: Building2 },
    { label: 'Doctors', to: '/admin/doctors', icon: Stethoscope },
    { label: 'Patients', to: '/admin/patients', icon: UserRound },
    { label: 'Users', to: '/admin/users', icon: Users },
    { label: 'Medical Records', to: '/admin/medical-records', icon: FileText },
    { label: 'Reports & SLA', to: '/admin/reports', icon: BarChart3 },
    { label: 'Audit Logs', to: '/admin/audit-logs', icon: ShieldCheck },
    { label: 'Notifications', to: '/admin/notifications', icon: Bell, badge: true },
  ],
  doctor: [
    { label: 'Dashboard', to: '/doctor/dashboard', icon: LayoutDashboard },
    { label: 'Live Queue', to: '/doctor/queue', icon: ListOrdered },
    { label: 'Appointments', to: '/doctor/appointments', icon: CalendarClock },
    { label: 'My Patients', to: '/doctor/patients', icon: UserRound },
    { label: 'Medical Records', to: '/doctor/medical-records', icon: FileText },
    { label: 'Schedule & Profile', to: '/doctor/profile', icon: Stethoscope },
    { label: 'Notifications', to: '/doctor/notifications', icon: Bell, badge: true },
  ],
  patient: [
    { label: 'Dashboard', to: '/patient/dashboard', icon: LayoutDashboard },
    { label: 'Find Doctors', to: '/patient/doctors', icon: Search },
    { label: 'Book Appointment', to: '/patient/book', icon: CalendarPlus },
    { label: 'My Appointments', to: '/patient/appointments', icon: History },
    { label: 'Medical Records', to: '/patient/medical-records', icon: FileText },
    { label: 'Notifications', to: '/patient/notifications', icon: Bell, badge: true },
    { label: 'My Profile', to: '/patient/profile', icon: UserCircle },
  ],
};

function SidebarContent({ role, navItems, unreadCount, onLinkClick, user, onLogout }) {
  const settingsPath = `/${role}/security`;

  return (
    <div className="flex h-full flex-col bg-gradient-forest text-white">
      <div className="flex h-16 items-center px-5 border-b border-white/10">
        <NavLink
          to={getRoleHomePath(role)}
          onClick={onLinkClick}
          className="outline-none focus:outline-none focus:ring-0 focus-visible:underline focus-visible:decoration-emerald-glow/70 focus-visible:underline-offset-4 transition-opacity duration-150 hover:opacity-90"
          aria-label="Go to dashboard"
        >
          <BrandMark light />
        </NavLink>
      </div>

      <div className="px-4 pt-5 pb-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-glow">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-glow" />
          {role} Workspace
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onLinkClick}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-gradient-to-r from-emerald-fresh/30 to-emerald-brand/15 text-white ring-1 ring-emerald-glow/30 shadow-sm'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="flex-1 truncate">{item.label}</span>
              {item.badge && unreadCount > 0 && (
                <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-emerald-glow px-1.5 py-0.5 text-[10px] font-bold text-forest-deep">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-2">
        <NavLink
          to={settingsPath}
          onClick={onLinkClick}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
              isActive ? 'bg-white/15 text-white' : 'text-white/65 hover:bg-white/10 hover:text-white'
            }`
          }
        >
          <KeyRound className="h-4 w-4" />
          Security & Password
        </NavLink>

        <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-glow/20 text-xs font-bold text-emerald-glow ring-1 ring-emerald-glow/30">
            {getInitials(user?.fullName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{user?.fullName}</p>
            <p className="truncate text-[11px] text-white/60">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-lg p-1.5 text-white/65 hover:bg-white/15 hover:text-white transition-colors"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DashboardLayout() {
  const { user, unreadCount, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const role = user?.role || 'patient';
  const navItems = NAV_BY_ROLE[role] || NAV_BY_ROLE.patient;

  const handleLogout = async () => {
    await logout();
    toast.info('Signed out successfully');
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-ivory bg-gradient-atmosphere flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen border-r border-forest-deep/10">
        <SidebarContent
          role={role}
          navItems={navItems}
          unreadCount={unreadCount}
          user={user}
          onLogout={handleLogout}
        />
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-forest-deep/50 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 w-[264px] max-w-[82vw] h-full shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-4 z-20 rounded-lg p-1.5 text-white/75 hover:bg-white/10"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
              <SidebarContent
                role={role}
                navItems={navItems}
                unreadCount={unreadCount}
                user={user}
                onLogout={handleLogout}
                onLinkClick={() => setMobileOpen(false)}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-sage-border bg-white/85 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-xl p-2 text-forest hover:bg-mint transition-colors"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-charcoal-muted">
              <span className="h-2 w-2 rounded-full bg-emerald-fresh" />
              <span>MediQueue Live &middot; Asia/Kolkata (IST)</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <NavLink
              to={`/${role}/notifications`}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-sage-border bg-white text-forest hover:bg-mint transition-colors"
              title="Notifications"
            >
              <Bell className="h-[18px] w-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-brand px-1 text-[10px] font-bold text-white ring-2 ring-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
            <button
              type="button"
              onClick={handleLogout}
              className="hidden sm:inline-flex mq-btn-secondary px-3 py-2 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}
