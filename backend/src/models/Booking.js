const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  passenger: { type: mongoose.Schema.Types.Mixed, required: true },
  ride: { type: mongoose.Schema.Types.Mixed, required: true },
  seatsBooked: { type: Number, required: true },
  bookingTime: { type: Date, default: Date.now },
  status: {
    type: String,
    enum: ['PENDING', 'CONFIRMED', 'CANCELLED'],
    default: 'CONFIRMED'
  }
}, {
  collection: 'bookings',
  versionKey: false
});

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

module.exports = mongoose.model('Booking', bookingSchema);
