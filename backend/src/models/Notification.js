const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: [
      'BOOKING_CREATED',
      'BOOKING_CANCELLED',
      'RIDE_STARTED',
      'RIDE_COMPLETED',
      'RIDE_CANCELLED',
      'RIDE_EXPIRED',
      'REVIEW_RECEIVED'
    ],
    required: true
  },
  title: { type: String, required: true, maxlength: 120 },
  message: { type: String, required: true, maxlength: 500 },
  relatedRide: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride' },
  relatedBooking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
  readAt: { type: Date, default: null }
}, {
  collection: 'notifications',
  versionKey: false,
  timestamps: true
});

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });

notificationSchema.virtual('id').get(function () {
  return this._id?.toString();
});

notificationSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    ret.id = ret._id?.toString();
    ret.user = ret.user?.toString();
    if (ret.relatedRide) ret.relatedRide = ret.relatedRide.toString();
    if (ret.relatedBooking) ret.relatedBooking = ret.relatedBooking.toString();
    ret.isRead = Boolean(ret.readAt);
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
