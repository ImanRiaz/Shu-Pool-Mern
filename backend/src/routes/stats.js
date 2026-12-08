const express = require('express');
const mongoose = require('mongoose');

const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const { requireAuth } = require('../middleware/auth');
const {
  getReferenceId,
  driverRefQuery,
  passengerRefQuery,
  rideRefQuery,
  rideDistanceKm,
  round2,
  FALLBACK_DISTANCE_KM
} = require('../utils/document');
const { expireStaleRides } = require('../utils/expireRides');

const router = express.Router();

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    await expireStaleRides();
    const userId = req.user.id;
    const soloRate = Number(process.env.SOLO_RATE_PER_KM || 55);
    const co2PerKm = Number(process.env.CO2_KG_PER_KM || 0.12);

    const [myRides, myBookings] = await Promise.all([
      Ride.find(driverRefQuery(userId)).lean(),
      Booking.find(passengerRefQuery(userId)).lean()
    ]);

    const completedRides = myRides.filter((ride) => ride.status === 'COMPLETED');
    const completedRideIds = new Set(completedRides.map((ride) => ride._id.toString()));

    // Completed bookings ON my rides (as driver) and BY me (as passenger).
    let driverBookings = [];
    if (completedRides.length) {
      const bookingsOnMyRides = await Booking.find({
        $or: completedRides.map((ride) => rideRefQuery(ride._id)),
        status: 'COMPLETED'
      }).lean();
      driverBookings = bookingsOnMyRides.filter((booking) =>
        completedRideIds.has(getReferenceId(booking.ride))
      );
    }
    const completedMyBookings = myBookings.filter((booking) => booking.status === 'COMPLETED');

    const bookedRideIds = [
      ...new Set(completedMyBookings.map((booking) => getReferenceId(booking.ride)).filter(Boolean))
    ];
    const bookedRides = bookedRideIds.length
      ? await Ride.find({ _id: { $in: bookedRideIds } }).lean()
      : [];
    const bookedRideById = new Map(bookedRides.map((ride) => [ride._id.toString(), ride]));

    let moneySaved = 0;
    let passengerCo2 = 0;
    let seatsBooked = 0;
    for (const booking of completedMyBookings) {
      const ride = bookedRideById.get(getReferenceId(booking.ride));
      if (!ride) continue;
      const distanceKm = rideDistanceKm(ride);
      seatsBooked += booking.seatsBooked;
      moneySaved += Math.max(0, distanceKm * soloRate - ride.pricePerSeat * booking.seatsBooked);
      passengerCo2 += distanceKm * booking.seatsBooked * co2PerKm;
    }

    let driverEarnings = 0;
    let passengersCarried = 0;
    let driverCo2 = 0;
    const seatsByRide = new Map();
    for (const booking of driverBookings) {
      const rideId = getReferenceId(booking.ride);
      seatsByRide.set(rideId, (seatsByRide.get(rideId) || 0) + booking.seatsBooked);
      passengersCarried += booking.seatsBooked;
    }
    for (const ride of completedRides) {
      const passengers = seatsByRide.get(ride._id.toString()) || 0;
      driverEarnings += ride.pricePerSeat * passengers;
      driverCo2 += rideDistanceKm(ride) * passengers * co2PerKm;
    }

    const [ratingAggregate] = await Review.aggregate([
      { $match: { reviewee: new mongoose.Types.ObjectId(userId) } },
      { $group: { _id: null, averageRating: { $avg: '$rating' }, ratingCount: { $sum: 1 } } }
    ]);

    res.json({
      ridesOffered: myRides.length,
      ridesCompletedAsDriver: completedRides.length,
      passengersCarried,
      ridesTaken: completedMyBookings.length,
      seatsBooked,
      moneySaved: round2(moneySaved),
      driverEarnings: round2(driverEarnings),
      co2SavedKg: round2(passengerCo2 + driverCo2),
      co2SavedAsPassengerKg: round2(passengerCo2),
      co2SavedAsDriverKg: round2(driverCo2),
      averageRating: ratingAggregate ? round2(ratingAggregate.averageRating) : 0,
      ratingCount: ratingAggregate ? ratingAggregate.ratingCount : 0,
      methodology:
        `Distance is the haversine distance between ride coordinates, or ${FALLBACK_DISTANCE_KM} km when coordinates are missing. ` +
        `Money saved per completed passenger booking = max(0, distanceKm * SOLO_RATE_PER_KM (${soloRate}) - pricePerSeat * seatsBooked). ` +
        `CO2 saved = distanceKm * seats * CO2_KG_PER_KM (${co2PerKm}) as passenger, plus distanceKm * passengers carried * CO2_KG_PER_KM as driver. ` +
        'Only completed rides and bookings are counted.'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
