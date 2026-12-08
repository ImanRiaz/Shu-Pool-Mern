const express = require('express');

const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const User = require('../models/User');
const { requireAuth, requireRole, httpError } = require('../middleware/auth');
const { dbRef, getReferenceId, toClient } = require('../utils/document');

const router = express.Router();

async function populateBooking(booking) {
  const plain = toClient(booking);
  const passengerId = getReferenceId(plain.passenger);
  const rideId = getReferenceId(plain.ride);

  if (passengerId) {
    const passenger = await User.findById(passengerId).lean();
    plain.passenger = passenger ? toClient(passenger) : null;
  }
  if (rideId) {
    const ride = await Ride.findById(rideId).lean();
    if (ride) {
      const driverId = getReferenceId(ride.driver);
      const driver = driverId ? await User.findById(driverId).lean() : null;
      plain.ride = toClient(ride);
      plain.ride.driver = driver ? toClient(driver) : null;
    } else {
      plain.ride = null;
    }
  }
  return plain;
}

router.post('/book/:rideId', requireAuth, async (req, res, next) => {
  try {
    const seats = Number(req.query.seats);
    if (!Number.isInteger(seats) || seats < 1) {
      throw httpError(400, 'Seats must be a positive integer');
    }

    const ride = await Ride.findOneAndUpdate(
      { _id: req.params.rideId, status: 'OPEN', seatsAvailable: { $gte: seats } },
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
      const existing = await Ride.findById(req.params.rideId);
      if (!existing) throw httpError(404, 'Ride not found');
      if (existing.status !== 'OPEN') throw httpError(400, 'Ride is not open for booking');
      throw httpError(400, 'Not enough seats available');
    }

    try {
      await Booking.create({
        passenger: dbRef('users', req.user.id),
        ride: dbRef('rides', ride.id),
        seatsBooked: seats,
        bookingTime: new Date(),
        status: 'CONFIRMED'
      });
    } catch (error) {
      await Ride.updateOne(
        { _id: ride.id },
        { $inc: { seatsAvailable: seats }, $set: { status: 'OPEN' } }
      );
      throw error;
    }

    res.json('Ride booked successfully');
  } catch (error) {
    next(error);
  }
});

router.get('/my-bookings', requireAuth, async (req, res, next) => {
  try {
    const bookings = await Booking.find({}).lean();
    const mine = bookings.filter((booking) => getReferenceId(booking.passenger) === req.user.id);
    res.json(await Promise.all(mine.map(populateBooking)));
  } catch (error) {
    next(error);
  }
});

router.post('/cancel/:bookingId', requireAuth, async (req, res, next) => {
  try {
    const booking = await Booking.findOne({
      _id: req.params.bookingId,
      status: { $ne: 'CANCELLED' }
    });
    if (!booking) throw httpError(400, 'Booking already cancelled');
    if (getReferenceId(booking.passenger) !== req.user.id) {
      throw httpError(400, 'Not authorized to cancel this booking');
    }

    const rideId = getReferenceId(booking.ride);
    await Ride.updateOne(
      { _id: rideId },
      [
        {
          $set: {
            seatsAvailable: { $add: ['$seatsAvailable', booking.seatsBooked] },
            status: {
              $cond: [{ $eq: ['$status', 'FULL'] }, 'OPEN', '$status']
            }
          }
        }
      ]
    );
    booking.status = 'CANCELLED';
    await booking.save();
    res.json('Booking cancelled successfully');
  } catch (error) {
    next(error);
  }
});

router.get('/ride/:rideId', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.rideId);
    if (!ride) throw httpError(404, 'Ride not found');
    if (getReferenceId(ride.driver) !== req.user.id) {
      throw httpError(400, 'Not authorized to view bookings for this ride');
    }

    const bookings = await Booking.find({}).lean();
    const rideBookings = bookings.filter((booking) => getReferenceId(booking.ride) === ride.id);
    res.json(await Promise.all(rideBookings.map(populateBooking)));
  } catch (error) {
    next(error);
  }
});

router.get('/details/:id', requireAuth, async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) throw httpError(404, 'Booking not found');

    const isPassenger = getReferenceId(booking.passenger) === req.user.id;
    const ride = await Ride.findById(getReferenceId(booking.ride));
    const isDriver = ride ? getReferenceId(ride.driver) === req.user.id : false;
    if (!isPassenger && !isDriver) {
      throw httpError(400, 'Not authorized to view this booking');
    }

    res.json(await populateBooking(booking));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
