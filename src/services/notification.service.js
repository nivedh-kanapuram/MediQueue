'use strict';

const AppError = require('../utils/AppError');
const { ERROR_CODES } = require('../config/constants');
const { Notification } = require('../models');

function formatNotification(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    userId: String(obj.userId),
    type: obj.type,
    title: obj.title,
    message: obj.message,
    metadata: obj.metadata || {},
    isRead: Boolean(obj.isRead),
    readAt: obj.readAt,
    createdAt: obj.createdAt,
  };
}

async function listMyNotifications(userId, { isRead, type, page = 1, limit = 20 }) {
  const filter = { userId };
  if (isRead !== undefined) filter.isRead = isRead;
  if (type) filter.type = type;

  const skip = (page - 1) * limit;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, isRead: false }),
  ]);

  return {
    items: items.map(formatNotification),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      unreadCount,
    },
  };
}

async function markNotificationRead(userId, notificationId) {
  const notification = await Notification.findById(notificationId);
  if (!notification) {
    throw new AppError('Notification not found', 404, ERROR_CODES.NOT_FOUND);
  }

  // Ownership check prevents reading/mutating another user's notification
  if (String(notification.userId) !== String(userId)) {
    throw new AppError(
      'You can only manage your own notifications',
      403,
      ERROR_CODES.FORBIDDEN
    );
  }

  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }

  return formatNotification(notification);
}

async function markAllNotificationsRead(userId) {
  const result = await Notification.updateMany(
    { userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return { modifiedCount: result.modifiedCount || 0 };
}

module.exports = {
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
