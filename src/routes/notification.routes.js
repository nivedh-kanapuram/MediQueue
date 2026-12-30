'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate } = require('../middleware/auth.middleware');
const notificationController = require('../controllers/notification.controller');
const {
  listMyNotificationsQuerySchema,
  notificationIdParamSchema,
} = require('../validators/notification.validator');

const router = express.Router();

router.use(authenticate);

router.get(
  '/me',
  validate(listMyNotificationsQuerySchema),
  notificationController.listMyNotifications
);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch(
  '/:id/read',
  validate(notificationIdParamSchema),
  notificationController.markAsRead
);

module.exports = router;
