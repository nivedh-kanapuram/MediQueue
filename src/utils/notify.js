'use strict';

const { Notification } = require('../models');

/**
 * Creates an internal in-app notification (optionally inside a MongoDB transaction).
 */
async function createNotification({ userId, type, title, message, metadata = {}, session = null }) {
  const payload = {
    userId,
    type,
    title,
    message,
    metadata,
  };

  if (session) {
    const [created] = await Notification.create([payload], { session });
    return created;
  }
  return Notification.create(payload);
}

module.exports = {
  createNotification,
};
