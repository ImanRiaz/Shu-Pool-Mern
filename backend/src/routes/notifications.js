const express = require('express');

const Notification = require('../models/Notification');
const { requireAuth, httpError } = require('../middleware/auth');
const { isValidObjectId, parsePagination, paginationMeta } = require('../utils/document');

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const pagination = parsePagination(req.query);
    const filter = { user: req.user.id };
    const [total, unreadCount, notifications] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.countDocuments({ ...filter, readAt: null }),
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
    ]);

    res.json({
      notifications: notifications.map((notification) => notification.toJSON()),
      unreadCount,
      pagination: paginationMeta(pagination, total)
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/read-all', requireAuth, async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      { user: req.user.id, readAt: null },
      { $set: { readAt: new Date() } }
    );
    res.json({
      message: 'All notifications marked as read',
      markedRead: result.modifiedCount,
      unreadCount: 0
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/read', requireAuth, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) throw httpError(400, 'Invalid notification id');
    const notification = await Notification.findOne({ _id: req.params.id, user: req.user.id });
    if (!notification) throw httpError(404, 'Notification not found');
    if (!notification.readAt) {
      notification.readAt = new Date();
      await notification.save();
    }
    const unreadCount = await Notification.countDocuments({ user: req.user.id, readAt: null });
    res.json({
      message: 'Notification marked as read',
      notification: notification.toJSON(),
      unreadCount
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
