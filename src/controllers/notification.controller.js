'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const notificationService = require('../services/notification.service');

const listMyNotifications = asyncHandler(async (req, res) => {
  const { items, meta } = await notificationService.listMyNotifications(
    req.user.id,
    req.validated.query
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Notifications retrieved',
    data: items,
    meta,
  });
});

const markAsRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markNotificationRead(
    req.user.id,
    req.validated.params.id
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Notification marked as read',
    data: notification,
  });
});

const markAllAsRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsRead(req.user.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'All notifications marked as read',
    data: result,
  });
});

module.exports = {
  listMyNotifications,
  markAsRead,
  markAllAsRead,
};
