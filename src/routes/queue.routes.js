'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const queueController = require('../controllers/queue.controller');
const {
  doctorQueueSchema,
  myQueueStatusSchema,
  callNextSchema,
  updateQueueStatusSchema,
  requeueSchema,
} = require('../validators/queue.validator');

const router = express.Router();

router.use(authenticate);

// Patient / owning Doctor / Admin: live queue position & estimated wait time
router.get(
  '/my-status/:appointmentId',
  validate(myQueueStatusSchema),
  queueController.getMyQueueStatus
);

// Owning Doctor / Admin: doctor daily queue view
router.get(
  '/doctor/:doctorId',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(doctorQueueSchema),
  queueController.getDoctorQueue
);

// Owning Doctor / Admin: call next patient in slot order
router.post(
  '/doctor/:doctorId/call-next',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(callNextSchema),
  queueController.callNext
);

// Owning Doctor / Admin: transition queue status (state-machine enforced)
router.patch(
  '/:queueId/status',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(updateQueueStatusSchema),
  queueController.updateStatus
);

// Owning Doctor / Admin: re-queue missed patient with same token at end of queue
router.post(
  '/:queueId/requeue',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(requeueSchema),
  queueController.requeue
);

module.exports = router;
