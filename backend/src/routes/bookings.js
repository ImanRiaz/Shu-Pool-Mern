const express = require('express');

const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const { requireAuth, requireRole, httpError, isAdmin } = require('../middleware/auth');
const {
  dbRef,
  getReferenceId,
  isValidObjectId,
  passengerRefQuery,
  rideRefQuery
} = require('../utils/document');
const { populateBooking, populateBookings } = require('../utils/populate');
const { createNotification } = require('../utils/notify');
const { expireStaleRides } = require('../utils/expireRides');

const router = express.Router();

async function restoreSeats(rideId, seats) {
  await Ride.updateOne(
    { _id: rideId, status: { $in: ['OPEN', 'FULL'] } },
    [
      {
        $set: {
          seatsAvailable: {
            $min: ['$seatsOffered', { $add: ['$seatsAvailable', seats] }]
          },
          status: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'FULL'] },
                  { $gt: [{ $min: ['$seatsOffered', { $add: ['$seatsAvailable', seats] }] }, 0] }
                ]
              },
              'OPEN',
              '$status'
            ]
          }
        }
      }
    ]
  );
}

router.post('/book/:rideId', requireAuth, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.rideId)) throw httpError(400, 'Invalid ride id');
    const seats = Number(req.body?.seats ?? req.body?.seatsBooked ?? req.query.seats ?? 1);
    if (!Number.isInteger(seats) || seats < 1 || seats > 8) {
      throw httpError(400, 'Seats must be between 1 and 8');
    }

    await expireStaleRides();

    const existingRide = await Ride.findById(req.params.rideId).lean();
    if (!existingRide) throw httpError(404, 'Ride not found');
    const driverId = getReferenceId(existingRide.driver);
    if (driverId === req.user.id) {
      throw httpError(400, 'You cannot book your own ride');
    }
    if (new Date(existingRide.departureTime) <= new Date()) {
      throw httpError(400, 'Ride has already departed');
    }
    if (existingRide.status !== 'OPEN') {
      throw httpError(400, 'Ride is not open for booking');
    }

    const duplicate = await Booking.findOne({
      $and: [passengerRefQuery(req.user.id), rideRefQuery(req.params.rideId)],
      status: { $in: ['PENDING', 'CONFIRMED'] }
    }).lean();
    if (duplicate) throw httpError(409, 'You already have an active booking for this ride');

    // Atomic seat decrement: only succeeds while the ride is OPEN, has
    // enough seats, and has not departed yet.
    const ride = await Ride.findOneAndUpdate(
      {
        _id: req.params.rideId,
        status: 'OPEN',
        seatsAvailable: { $gte: seats },
        departureTime: { $gt: new Date() }
      },
      [
        {
          $set: {
            seatsAvailable: { $subtract: ['$seatsAvailable', seats] },
            status: {
              $cond: [
                { $eq: [{ $subtract: ['$seatsAvailable', seats] }, 0] },
                'FULL',
                '$status'
              ]
            }
          }
        }
      ],
      { new: true }
    );

    if (!ride) {
      const current = await Ride.findById(req.params.rideId).lean();
      if (!current) throw httpError(404, 'Ride not found');
      if (current.status !== 'OPEN') throw httpError(400, 'Ride is not open for booking');
      throw httpError(400, 'Not enough seats available');
    }

    let booking;
    try {
      booking = await Booking.create({
        passenger: dbRef('users', req.user.id),
        ride: dbRef('rides', ride.id),
        seatsBooked: seats,
        bookingTime: new Date(),
        status: 'CONFIRMED'
      });
    } catch (error) {
      await restoreSeats(ride.id, seats);
      if (error.code === 11000) {
        throw httpError(409, 'You already have an active booking for this ride');
      }
      throw error;
    }

    await createNotification(driverId, {
      type: 'BOOKING_CREATED',
      title: 'New booking',
      message: `${req.user.fullName} booked ${seats} seat(s) on your ride from ${ride.origin} to ${ride.destination}.`,
      relatedRide: ride.id,
      relatedBooking: booking.id
    });

    res.status(201).json({
      message: 'Ride booked successfully',
      booking: await populateBooking(booking)
    });
  } catch (error) {
    next(error);
  }
});

router.get('/my-bookings', requireAuth, async (req, res, next) => {
  try {
    await expireStaleRides();
    const bookings = await Booking.find(passengerRefQuery(req.user.id))
      .sort({ bookingTime: -1 })
      .lean();
    res.json(await populateBookings(bookings));
  } catch (error) {
    next(error);
  }
});

router.post('/cancel/:bookingId', requireAuth, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.bookingId)) throw httpError(400, 'Invalid booking id');

    const booking = await Booking.findById(req.params.bookingId).lean();
    if (!booking) throw httpError(404, 'Booking not found');
    if (getReferenceId(booking.passenger) !== req.user.id && !isAdmin(req.user)) {
      throw httpError(403, 'Not authorized to cancel this booking');
    }
    if (booking.status !== 'CONFIRMED') {
      throw httpError(400, 'Only a confirmed booking can be cancelled');
    }

    const rideId = getReferenceId(booking.ride);
    const ride = await Ride.findById(rideId).lean();
    if (!ride) throw httpError(404, 'Ride not found');
    if (!['OPEN', 'FULL'].includes(ride.status)) {
      throw httpError(400, 'Booking cannot be cancelled for this ride anymore');
    }
    if (new Date(ride.departureTime) <= new Date()) {
      throw httpError(400, 'Booking cannot be cancelled after departure');
    }

    // Atomic transition first, so seats are restored exactly once.
    const cancelled = await Booking.findOneAndUpdate(
      { _id: req.params.bookingId, status: 'CONFIRMED' },
      { $set: { status: 'CANCELLED' } },
      { new: true }
    );
    if (!cancelled) throw httpError(400, 'Booking already cancelled');

    await restoreSeats(rideId, cancelled.seatsBooked);

    await createNotification(getReferenceId(ride.driver), {
      type: 'BOOKING_CANCELLED',
      title: 'Booking cancelled',
      message: `${req.user.fullName} cancelled a booking of ${cancelled.seatsBooked} seat(s) on your ride from ${ride.origin} to ${ride.destination}.`,
      relatedRide: rideId,
      relatedBooking: cancelled.id
    });

    res.json({
      message: 'Booking cancelled successfully',
      booking: await populateBooking(cancelled)
    });
  } catch (error) {
    next(error);
  }
});

router.get('/ride/:rideId', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.rideId)) throw httpError(400, 'Invalid ride id');
    const ride = await Ride.findById(req.params.rideId).lean();
    if (!ride) throw httpError(404, 'Ride not found');
    if (getReferenceId(ride.driver) !== req.user.id && !isAdmin(req.user)) {
      throw httpError(403, 'Not authorized to view bookings for this ride');
    }

    const bookings = await Booking.find(rideRefQuery(ride._id))
      .sort({ bookingTime: 1 })
      .lean();
    res.json(await populateBookings(bookings));
  } catch (error) {
    next(error);
  }
});

router.get('/details/:id', requireAuth, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) throw httpError(400, 'Invalid booking id');
    const booking = await Booking.findById(req.params.id).lean();
    if (!booking) throw httpError(404, 'Booking not found');

    const isPassenger = getReferenceId(booking.passenger) === req.user.id;
    const ride = await Ride.findById(getReferenceId(booking.ride)).lean();
    const isDriver = ride ? getReferenceId(ride.driver) === req.user.id : false;
    if (!isPassenger && !isDriver && !isAdmin(req.user)) {
      throw httpError(403, 'Not authorized to view this booking');
    }

    res.json(await populateBooking(booking));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
