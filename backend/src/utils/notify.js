const mongoose = require('mongoose');
const Notification = require('../models/Notification');

/**
 * Notification creation is best-effort: a failure here must never fail the
 * booking / ride / review action that triggered it.
 */
async function createNotification(userId, { type, title, message, relatedRide, relatedBooking }) {
  try {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId.toString())) return null;
    return await Notification.create({
      user: new mongoose.Types.ObjectId(userId.toString()),
      type,
      title,
      message,
      relatedRide: relatedRide ? new mongoose.Types.ObjectId(relatedRide.toString()) : undefined,
      relatedBooking: relatedBooking ? new mongoose.Types.ObjectId(relatedBooking.toString()) : undefined
    });
  } catch (error) {
    console.error('Failed to create notification:', error.message);
    return null;
  }
}

async function createNotifications(userIds, payload) {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean).map((id) => id.toString()))];
  const results = [];
  for (const userId of uniqueIds) {
    results.push(await createNotification(userId, payload));
  }
  return results;
}

module.exports = { createNotification, createNotifications };
