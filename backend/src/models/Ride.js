const mongoose = require('mongoose');

const rideSchema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.Mixed, required: true },
  origin: { type: String, required: true, trim: true, maxlength: 250 },
  destination: { type: String, required: true, trim: true, maxlength: 250 },
  startLat: { type: Number, default: 0, min: -90, max: 90 },
  startLng: { type: Number, default: 0, min: -180, max: 180 },
  endLat: { type: Number, default: 0, min: -90, max: 90 },
  endLng: { type: Number, default: 0, min: -180, max: 180 },
  departureTime: { type: Date, required: true },
  seatsOffered: { type: Number, required: true, min: 1, max: 8 },
  seatsAvailable: { type: Number, required: true, min: 0, max: 8 },
  pricePerSeat: { type: Number, required: true, min: 0, max: 10000 },
  status: {
    type: String,
    enum: ['OPEN', 'FULL', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED'],
    default: 'OPEN'
  },
  isRecurring: { type: Boolean, default: false },
  recurrenceGroupId: { type: String, index: true },
  recurrenceDays: [{ type: Number, min: 0, max: 6 }],
  recurrenceWeeks: { type: Number, min: 1, max: 4 }
}, {
  collection: 'rides',
  versionKey: false,
  timestamps: true
});

rideSchema.index({ status: 1, departureTime: 1 });
rideSchema.index({ 'driver.$id': 1, departureTime: -1 });

rideSchema.virtual('id').get(function () {
  return this._id?.toString();
});

rideSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.models.Ride || mongoose.model('Ride', rideSchema);
