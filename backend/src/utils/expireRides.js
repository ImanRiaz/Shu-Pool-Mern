const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const { getReferenceId, rideRefQuery } = require('./document');
const { createNotifications } = require('./notify');

/**
 * Close OPEN/FULL rides whose departure has passed:
 *   ride -> EXPIRED, its CONFIRMED bookings -> CANCELLED,
 *   driver + affected passengers notified exactly once
 * (the atomic status transition is what guarantees "once").
 */
async function expireStaleRides(now = new Date()) {
  const stale = await Ride.find({
    status: { $in: ['OPEN', 'FULL'] },
    departureTime: { $lte: now }
  })
    .select('_id driver origin destination')
    .lean();

  let expiredCount = 0;
  for (const ride of stale) {
    const transitioned = await Ride.findOneAndUpdate(
      { _id: ride._id, status: { $in: ['OPEN', 'FULL'] } },
      { $set: { status: 'EXPIRED' } },
      { new: true }
    );
    if (!transitioned) continue; // someone else already closed it
    expiredCount += 1;

    const confirmedBookings = await Booking.find({
      ...rideRefQuery(ride._id),
      status: 'CONFIRMED'
    }).lean();
    if (confirmedBookings.length) {
      await Booking.updateMany(
        { ...rideRefQuery(ride._id), status: 'CONFIRMED' },
        { $set: { status: 'CANCELLED' } }
      );
    }

    const recipientIds = [
      getReferenceId(ride.driver),
      ...confirmedBookings.map((booking) => getReferenceId(booking.passenger))
    ];
    await createNotifications(recipientIds, {
      type: 'RIDE_EXPIRED',
      title: 'Ride expired',
      message: `The ride from ${ride.origin} to ${ride.destination} has expired because its departure time passed.`,
      relatedRide: ride._id
    });
  }
  return expiredCount;
}

module.exports = { expireStaleRides };
