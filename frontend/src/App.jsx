import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { getRoleHomePath } from './utils/formatters';
import DashboardLayout from './layouts/DashboardLayout';

import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import { UnauthorizedPage, NotFoundPage } from './pages/errors/ErrorPages';

import NotificationsPage from './pages/shared/NotificationsPage';
import AccountSettingsPage from './pages/shared/AccountSettingsPage';
import MedicalRecordsPage from './pages/shared/MedicalRecordsPage';
import AppointmentsPage from './pages/shared/AppointmentsPage';
import QueueConsolePage from './pages/shared/QueueConsolePage';

import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import DepartmentsPage from './pages/admin/DepartmentsPage';
import DoctorsPage from './pages/admin/DoctorsPage';
import PatientsPage from './pages/admin/PatientsPage';
import UsersPage from './pages/admin/UsersPage';
import ReportsPage from './pages/admin/ReportsPage';
import AuditLogsPage from './pages/admin/AuditLogsPage';

import DoctorDashboardPage from './pages/doctor/DoctorDashboardPage';
import DoctorProfilePage from './pages/doctor/DoctorProfilePage';

import PatientDashboardPage from './pages/patient/PatientDashboardPage';
import FindDoctorsPage from './pages/patient/FindDoctorsPage';
import BookAppointmentPage from './pages/patient/BookAppointmentPage';
import PatientProfilePage from './pages/patient/PatientProfilePage';

function FullScreenLoader() {
  return (
    <div className="min-h-screen bg-ivory flex flex-col items-center justify-center gap-3">
      <div className="h-10 w-10 rounded-xl bg-gradient-emerald animate-pulse shadow-glow" />
      <p className="text-xs font-semibold uppercase tracking-widest text-forest">Loading MediQueue...</p>
    </div>
  );
}

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading, isAuthenticated } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }
  return children;
}

function PublicOnlyRoute({ children }) {
  const { user, loading, isAuthenticated } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (isAuthenticated) return <Navigate to={getRoleHomePath(user.role)} replace />;
  return children;
}

function RootRedirect() {
  const { user, loading, isAuthenticated } = useAuth();
  if (loading) return <FullScreenLoader />;
  return <Navigate to={isAuthenticated ? getRoleHomePath(user.role) : '/login'} replace />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
              <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />
              <Route path="/unauthorized" element={<UnauthorizedPage />} />

              {/* Admin Workspace */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<AdminDashboardPage />} />
                <Route path="appointments" element={<AppointmentsPage />} />
                <Route path="queues" element={<QueueConsolePage />} />
                <Route path="departments" element={<DepartmentsPage />} />
                <Route path="doctors" element={<DoctorsPage />} />
                <Route path="patients" element={<PatientsPage />} />
                <Route path="users" element={<UsersPage />} />
                <Route path="medical-records" element={<MedicalRecordsPage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="security" element={<AccountSettingsPage />} />
              </Route>

              {/* Doctor Workspace */}
              <Route
                path="/doctor"
                element={
                  <ProtectedRoute allowedRoles={['doctor']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<DoctorDashboardPage />} />
                <Route path="queue" element={<QueueConsolePage />} />
                <Route path="appointments" element={<AppointmentsPage />} />
                <Route path="patients" element={<PatientsPage />} />
                <Route path="medical-records" element={<MedicalRecordsPage />} />
                <Route path="profile" element={<DoctorProfilePage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="security" element={<AccountSettingsPage />} />
              </Route>

              {/* Patient Workspace */}
              <Route
                path="/patient"
                element={
                  <ProtectedRoute allowedRoles={['patient']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<PatientDashboardPage />} />
                <Route path="doctors" element={<FindDoctorsPage />} />
                <Route path="book" element={<BookAppointmentPage />} />
                <Route path="appointments" element={<AppointmentsPage />} />
                <Route path="medical-records" element={<MedicalRecordsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="profile" element={<PatientProfilePage />} />
                <Route path="security" element={<AccountSettingsPage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
