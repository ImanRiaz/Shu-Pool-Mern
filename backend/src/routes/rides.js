const express = require('express');
const { body, query, validationResult } = require('express-validator');

const Ride = require('../models/Ride');
const User = require('../models/User');
const { requireAuth, requireRole, httpError } = require('../middleware/auth');
const { dbRef, getReferenceId, toClient } = require('../utils/document');

const router = express.Router();

function validate(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    return res.status(400).json({ message: result.array()[0]?.msg || 'Invalid request' });
  }
  next();
}

async function populateDriver(ride) {
  const plain = toClient(ride);
  const driverId = getReferenceId(plain.driver);
  if (driverId) {
    const driver = await User.findById(driverId).lean();
    plain.driver = driver ? toClient(driver) : null;
  }
  return plain;
}

router.get('/', async (_req, res, next) => {
  try {
    const rides = await Ride.find({ status: 'OPEN' }).lean();
    res.json(await Promise.all(rides.map(populateDriver)));
  } catch (error) {
    next(error);
  }
});

router.get('/search',
  query('origin').isString().withMessage('Origin is required'),
  query('destination').isString().withMessage('Destination is required'),
  validate,
  async (req, res, next) => {
    try {
      const origin = String(req.query.origin);
      const destination = String(req.query.destination);
      const rides = await Ride.find({
        status: 'OPEN',
        origin: { $regex: origin, $options: 'i' },
        destination: { $regex: destination, $options: 'i' }
      }).lean();
      res.json(await Promise.all(rides.map(populateDriver)));
    } catch (error) {
      next(error);
    }
  }
);

router.post('/offer',
  requireAuth,
  requireRole('DRIVER', 'ADMIN'),
  body('origin').trim().notEmpty().withMessage('Origin is required'),
  body('destination').trim().notEmpty().withMessage('Destination is required'),
  body('departureTime').notEmpty().withMessage('Departure time is required'),
  body('seatsOffered').isInt({ min: 1 }).withMessage('Seats offered must be at least 1'),
  body('pricePerSeat').isFloat({ min: 0 }).withMessage('Price per seat must be valid'),
  validate,
  async (req, res, next) => {
    try {
      const seats = Number(req.body.seatsOffered);
      const ride = await Ride.create({
        driver: dbRef('users', req.user.id),
        origin: req.body.origin,
        destination: req.body.destination,
        startLat: Number(req.body.startLat || 0),
        startLng: Number(req.body.startLng || 0),
        endLat: Number(req.body.endLat || 0),
        endLng: Number(req.body.endLng || 0),
        departureTime: new Date(req.body.departureTime),
        seatsOffered: seats,
        seatsAvailable: seats,
        pricePerSeat: Number(req.body.pricePerSeat),
        status: 'OPEN'
      });
      res.json('Ride offered successfully!');
    } catch (error) {
      next(error);
    }
  }
);

router.get('/my-rides', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    const allRides = await Ride.find({}).lean();
    const owned = allRides.filter((ride) => getReferenceId(ride.driver) === req.user.id);
    res.json(await Promise.all(owned.map(populateDriver)));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id).lean();
    if (!ride) throw httpError(404, 'Ride not found');
    res.json(await populateDriver(ride));
  } catch (error) {
    next(error);
  }
});

router.put('/:id/status',
  requireAuth,
  requireRole('DRIVER', 'ADMIN'),
  async (req, res, next) => {
    try {
      const status = String(req.query.status || '').toUpperCase();
      if (!['OPEN', 'FULL', 'COMPLETED', 'CANCELLED'].includes(status)) {
        throw httpError(400, 'Invalid ride status');
      }
      const ride = await Ride.findById(req.params.id);
      if (!ride) throw httpError(404, 'Ride not found');
      if (getReferenceId(ride.driver) !== req.user.id) {
        throw httpError(400, 'Not authorized to update this ride');
      }
      ride.status = status;
      await ride.save();
      res.json(`Ride status updated to ${status}`);
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
