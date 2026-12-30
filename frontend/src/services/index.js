import api from './api';

export const healthService = {
  getHealth: () => api.get('/health').then((r) => r.data.data),
  getDbStats: () => api.get('/diagnostics/db-stats').then((r) => r.data.data),
};

export const authService = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data.data),
  changePassword: (payload) => api.patch('/auth/change-password', payload).then((r) => r.data),
};

export const userService = {
  list: (params) => api.get('/users', { params }).then((r) => r.data),
  getById: (id) => api.get(`/users/${id}`).then((r) => r.data.data),
  updateStatus: (id, isActive) => api.patch(`/users/${id}/status`, { isActive }).then((r) => r.data.data),
  updateRole: (id, role) => api.patch(`/users/${id}/role`, { role }).then((r) => r.data.data),
};

export const departmentService = {
  list: (params) => api.get('/departments', { params }).then((r) => r.data),
  getById: (id) => api.get(`/departments/${id}`).then((r) => r.data.data),
  create: (payload) => api.post('/departments', payload).then((r) => r.data.data),
  update: (id, payload) => api.patch(`/departments/${id}`, payload).then((r) => r.data.data),
  remove: (id) => api.delete(`/departments/${id}`),
};

export const doctorService = {
  list: (params) => api.get('/doctors', { params }).then((r) => r.data),
  getById: (id) => api.get(`/doctors/${id}`).then((r) => r.data.data),
  getAvailability: (id, date) =>
    api.get(`/doctors/${id}/availability`, { params: date ? { date } : {} }).then((r) => r.data.data),
  create: (payload) => api.post('/doctors', payload).then((r) => r.data.data),
  update: (id, payload) => api.patch(`/doctors/${id}`, payload).then((r) => r.data.data),
  updateSchedule: (id, weeklySchedule) =>
    api.put(`/doctors/${id}/schedule`, { weeklySchedule }).then((r) => r.data.data),
  addBlockedDate: (id, payload) =>
    api.post(`/doctors/${id}/blocked-dates`, payload).then((r) => r.data.data),
  removeBlockedDate: (id, date) =>
    api.delete(`/doctors/${id}/blocked-dates/${date}`).then((r) => r.data.data),
  remove: (id) => api.delete(`/doctors/${id}`),
};

export const patientService = {
  getMe: () => api.get('/patients/me').then((r) => r.data.data),
  updateMe: (payload) => api.patch('/patients/me', payload).then((r) => r.data.data),
  list: (params) => api.get('/patients', { params }).then((r) => r.data),
  getById: (id) => api.get(`/patients/${id}`).then((r) => r.data.data),
  updateByAdmin: (id, payload) => api.patch(`/patients/${id}`, payload).then((r) => r.data.data),
  remove: (id) => api.delete(`/patients/${id}`),
};

export const appointmentService = {
  list: (params) => api.get('/appointments', { params }).then((r) => r.data),
  getById: (id) => api.get(`/appointments/${id}`).then((r) => r.data.data),
  book: (payload) => api.post('/appointments', payload).then((r) => r.data.data),
  reschedule: (id, payload) => api.patch(`/appointments/${id}/reschedule`, payload).then((r) => r.data.data),
  cancel: (id, reason = '') => api.patch(`/appointments/${id}/cancel`, { reason }).then((r) => r.data.data),
};

export const queueService = {
  getDoctorQueue: (doctorId, date) =>
    api.get(`/queues/doctor/${doctorId}`, { params: date ? { date } : {} }).then((r) => r.data.data),
  getMyStatus: (appointmentId) =>
    api.get(`/queues/my-status/${appointmentId}`).then((r) => r.data.data),
  callNext: (doctorId, date) =>
    api.post(`/queues/doctor/${doctorId}/call-next`, date ? { date } : {}).then((r) => r.data.data),
  updateStatus: (queueId, payload) =>
    api.patch(`/queues/${queueId}/status`, payload).then((r) => r.data.data),
  requeue: (queueId, notes = '') =>
    api.post(`/queues/${queueId}/requeue`, { notes }).then((r) => r.data.data),
};

export const medicalRecordService = {
  create: (payload) => api.post('/medical-records', payload).then((r) => r.data.data),
  getById: (id) => api.get(`/medical-records/${id}`).then((r) => r.data.data),
  update: (id, payload) => api.patch(`/medical-records/${id}`, payload).then((r) => r.data.data),
  listByPatient: (patientId, params) =>
    api.get(`/medical-records/patient/${patientId}`, { params }).then((r) => r.data),
  uploadDocument: (id, file) => {
    const formData = new FormData();
    formData.append('document', file);
    return api
      .post(`/medical-records/${id}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.data);
  },
  downloadDocument: (id, docId) =>
    api.get(`/medical-records/${id}/documents/${docId}/download`, { responseType: 'blob' }).then((r) => r.data),
  deleteDocument: (id, docId) => api.delete(`/medical-records/${id}/documents/${docId}`),
  exportPatientCsv: (patientId) =>
    api.get(`/medical-records/patient/${patientId}/export`, { responseType: 'blob' }).then((r) => r.data),
};

export const notificationService = {
  listMe: (params) => api.get('/notifications/me', { params }).then((r) => r.data),
  markRead: (id) => api.patch(`/notifications/${id}/read`).then((r) => r.data.data),
  markAllRead: () => api.patch('/notifications/read-all').then((r) => r.data.data),
};

export const auditLogService = {
  list: (params) => api.get('/audit-logs', { params }).then((r) => r.data),
  getById: (id) => api.get(`/audit-logs/${id}`).then((r) => r.data.data),
};

export const reportingService = {
  getDashboard: () => api.get('/reports/dashboard').then((r) => r.data.data),
  listSlaTargets: (params) => api.get('/reports/sla-targets', { params }).then((r) => r.data.data),
  createSlaTarget: (payload) => api.post('/reports/sla-targets', payload).then((r) => r.data.data),
  updateSlaTarget: (id, payload) => api.patch(`/reports/sla-targets/${id}`, payload).then((r) => r.data.data),
  deleteSlaTarget: (id) => api.delete(`/reports/sla-targets/${id}`),
  syncDaily: (date) => api.post('/reports/sync-daily', date ? { date } : {}).then((r) => r.data.data),
  getPerformance: (params) => api.get('/reports/department-performance', { params }).then((r) => r.data),
  exportCsv: (params) => api.get('/reports/export', { params, responseType: 'blob' }).then((r) => r.data),
  listExports: (params) => api.get('/reports/exports', { params }).then((r) => r.data.data),
};
