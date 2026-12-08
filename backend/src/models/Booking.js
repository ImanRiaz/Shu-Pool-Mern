const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  passenger: { type: mongoose.Schema.Types.Mixed, required: true },
  ride: { type: mongoose.Schema.Types.Mixed, required: true },
  seatsBooked: { type: Number, required: true, min: 1, max: 8 },
  bookingTime: { type: Date, default: Date.now },
  status: {
    type: String,
    enum: ['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED'],
    default: 'CONFIRMED'
  }
}, {
  collection: 'bookings',
  versionKey: false,
  timestamps: true
});

bookingSchema.index({ 'passenger.$id': 1, bookingTime: -1 });
bookingSchema.index({ 'ride.$id': 1, status: 1 });
bookingSchema.index(
  { 'passenger.$id': 1, 'ride.$id': 1 },
  { unique: true, partialFilterExpression: { status: 'CONFIRMED' } }
);

bookingSchema.virtual('id').get(function () {
  return this._id?.toString();
});

bookingSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
