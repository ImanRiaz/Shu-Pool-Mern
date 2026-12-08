const mongoose = require('mongoose');

const rideSchema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.Mixed, required: true },
  origin: { type: String, required: true },
  destination: { type: String, required: true },
  startLat: { type: Number, default: 0 },
  startLng: { type: Number, default: 0 },
  endLat: { type: Number, default: 0 },
  endLng: { type: Number, default: 0 },
  departureTime: { type: Date, required: true },
  seatsOffered: { type: Number, required: true },
  seatsAvailable: { type: Number, required: true },
  pricePerSeat: { type: Number, required: true },
  status: {
    type: String,
    enum: ['OPEN', 'FULL', 'COMPLETED', 'CANCELLED'],
    default: 'OPEN'
  }
}, {
  collection: 'rides',
  versionKey: false
});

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

module.exports = mongoose.model('Ride', rideSchema);
