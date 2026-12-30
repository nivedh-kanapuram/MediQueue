'use strict';

const express = require('express');
const healthRoutes = require('./health.routes');
const reportingRoutes = require('./reporting.routes');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const diagnosticsRoutes = require('./diagnostics.routes');
const departmentRoutes = require('./department.routes');
const doctorRoutes = require('./doctor.routes');
const patientRoutes = require('./patient.routes');
const appointmentRoutes = require('./appointment.routes');
const queueRoutes = require('./queue.routes');
const medicalRecordRoutes = require('./medicalRecord.routes');
const notificationRoutes = require('./notification.routes');
const auditLogRoutes = require('./auditLog.routes');

const router = express.Router();

// Mount modular feature routers here as each phase is implemented
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/diagnostics', diagnosticsRoutes);
router.use('/departments', departmentRoutes);
router.use('/doctors', doctorRoutes);
router.use('/patients', patientRoutes);
router.use('/appointments', appointmentRoutes);
router.use('/queues', queueRoutes);
router.use('/medical-records', medicalRecordRoutes);
router.use('/notifications', notificationRoutes);
router.use('/audit-logs', auditLogRoutes);
router.use('/reports', reportingRoutes);

module.exports = router;
