const express = require('express');
const crypto = require('crypto');

const Ride = require('../models/Ride');
const Booking = require('../models/Booking');
const { requireAuth, requireRole, httpError, isAdmin } = require('../middleware/auth');
const {
  dbRef,
  getReferenceId,
  isValidObjectId,
  driverRefQuery,
  rideRefQuery,
  escapeRegex,
  parsePagination,
  paginationMeta
} = require('../utils/document');
const { populateRides, populateRide } = require('../utils/populate');
const { createNotifications } = require('../utils/notify');
const { expireStaleRides } = require('../utils/expireRides');

const router = express.Router();

const SORTS = {
  departure_asc: { departureTime: 1 },
  departure_desc: { departureTime: -1 },
  price_asc: { pricePerSeat: 1, departureTime: 1 },
  price_desc: { pricePerSeat: -1, departureTime: 1 },
  seats_desc: { seatsAvailable: -1, departureTime: 1 }
};

function parseDayRange(value) {
  // Accept YYYY-MM-DD (treated as a UTC day) or a full ISO timestamp.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const start = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) return null;
    return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  const start = new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

function parseDateBound(value, { endOfDay = false } = {}) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const range = parseDayRange(value);
    if (!range) return null;
    return endOfDay ? new Date(range.end.getTime() - 1) : range.start;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildSearchFilter(query) {
  const now = new Date();
  const filter = {
    status: 'OPEN',
    seatsAvailable: { $gt: 0 },
    departureTime: { $gt: now }
  };

  for (const field of ['origin', 'destination']) {
    const value = typeof query[field] === 'string' ? query[field].trim() : '';
    if (value) {
      filter[field] = { $regex: escapeRegex(value), $options: 'i' };
    }
  }

  let rangeStart = null;
  let rangeEnd = null;
  if (query.date) {
    const range = parseDayRange(String(query.date));
    if (!range) throw httpError(400, 'Invalid date');
    rangeStart = range.start;
    rangeEnd = range.end;
  }
  if (query.dateFrom) {
    rangeStart = parseDateBound(String(query.dateFrom));
    if (!rangeStart) throw httpError(400, 'Invalid dateFrom');
  }
  if (query.dateTo) {
    const bound = parseDateBound(String(query.dateTo), { endOfDay: true });
    if (!bound) throw httpError(400, 'Invalid dateTo');
    rangeEnd = new Date(bound.getTime() + 1); // exclusive upper bound
  }
  if (rangeStart && rangeEnd && rangeStart >= rangeEnd) {
    throw httpError(400, 'dateFrom must be before dateTo');
  }
  if (rangeStart && rangeStart > now) filter.departureTime.$gte = rangeStart;
  if (rangeEnd) filter.departureTime.$lt = rangeEnd;

  const numeric = (name) => {
    if (query[name] === undefined || query[name] === '') return undefined;
    const value = Number(query[name]);
    if (!Number.isFinite(value)) throw httpError(400, `Invalid ${name}`);
    return value;
  };

  const minPrice = numeric('minPrice');
  const maxPrice = numeric('maxPrice');
  if (minPrice !== undefined && minPrice < 0) throw httpError(400, 'minPrice cannot be negative');
  if (maxPrice !== undefined && maxPrice < 0) throw httpError(400, 'maxPrice cannot be negative');
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw httpError(400, 'minPrice cannot exceed maxPrice');
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.pricePerSeat = {};
    if (minPrice !== undefined) filter.pricePerSeat.$gte = minPrice;
    if (maxPrice !== undefined) filter.pricePerSeat.$lte = maxPrice;
  }

  const minSeats = numeric('minSeats');
  if (minSeats !== undefined) {
    if (!Number.isInteger(minSeats) || minSeats < 1 || minSeats > 8) {
      throw httpError(400, 'minSeats must be between 1 and 8');
    }
    filter.seatsAvailable = { $gte: minSeats };
  }

  return filter;
}

async function searchRides(req, res, next) {
  try {
    await expireStaleRides();
    const filter = buildSearchFilter(req.query);
    const sortName = req.query.sort || 'departure_asc';
    if (!SORTS[sortName]) throw httpError(400, 'Invalid sort');
    const pagination = parsePagination(req.query);

    const [total, rides] = await Promise.all([
      Ride.countDocuments(filter),
      Ride.find(filter).sort(SORTS[sortName]).skip(pagination.skip).limit(pagination.limit).lean()
    ]);

    res.json({
      rides: await populateRides(rides),
      pagination: paginationMeta(pagination, total)
    });
  } catch (error) {
    next(error);
  }
}

router.get('/', searchRides);
router.get('/search', searchRides);

function validateCoordinate(value, min, max, name) {
  if (value === undefined || value === null || value === '') return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw httpError(400, `${name} must be between ${min} and ${max}`);
  }
  return number;
}

function generateOccurrences(baseDeparture, recurrenceDays, recurrenceWeeks) {
  // Occurrences fall on the chosen UTC weekdays at the base departure's UTC
  // time, within a window of recurrenceWeeks * 7 days starting on the base
  // departure's UTC date. Capped at 20 occurrences.
  const occurrences = [];
  const baseDayStart = Date.UTC(
    baseDeparture.getUTCFullYear(),
    baseDeparture.getUTCMonth(),
    baseDeparture.getUTCDate()
  );
  const timeOfDayMs = baseDeparture.getTime() - baseDayStart;
  const windowDays = recurrenceWeeks * 7;
  for (let offset = 0; offset < windowDays && occurrences.length < 20; offset += 1) {
    const dayStart = baseDayStart + offset * 24 * 60 * 60 * 1000;
    const weekday = new Date(dayStart).getUTCDay();
    if (recurrenceDays.includes(weekday)) {
      occurrences.push(new Date(dayStart + timeOfDayMs));
    }
  }
  return occurrences;
}

router.post('/offer', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    const origin = String(req.body.origin || '').trim();
    const destination = String(req.body.destination || '').trim();
    if (!origin) throw httpError(400, 'Origin is required');
    if (!destination) throw httpError(400, 'Destination is required');
    if (origin.toLowerCase() === destination.toLowerCase()) {
      throw httpError(400, 'Origin and destination must be different');
    }

    const departureTime = new Date(req.body.departureTime);
    if (Number.isNaN(departureTime.getTime())) throw httpError(400, 'Invalid departure time');
    if (departureTime <= new Date()) throw httpError(400, 'Departure time must be in the future');

    const seats = Number(req.body.seatsOffered);
    if (!Number.isInteger(seats) || seats < 1 || seats > 8) {
      throw httpError(400, 'Seats offered must be between 1 and 8');
    }
    const driverSeatLimit = Number(req.user.seatsAvailable || 0);
    if (driverSeatLimit > 0 && seats > driverSeatLimit) {
      throw httpError(400, `Seats offered cannot exceed your vehicle seats (${driverSeatLimit})`);
    }

    const price = Number(req.body.pricePerSeat);
    if (!Number.isFinite(price) || price < 0 || price > 10000) {
      throw httpError(400, 'Price per seat must be between 0 and 10000');
    }

    const coords = {
      startLat: validateCoordinate(req.body.startLat, -90, 90, 'startLat'),
      startLng: validateCoordinate(req.body.startLng, -180, 180, 'startLng'),
      endLat: validateCoordinate(req.body.endLat, -90, 90, 'endLat'),
      endLng: validateCoordinate(req.body.endLng, -180, 180, 'endLng')
    };

    const recurring = req.body.recurring === true || req.body.isRecurring === true;
    let departures = [departureTime];
    let recurrence = {};
    if (recurring) {
      const rawDays = Array.isArray(req.body.recurrenceDays) ? req.body.recurrenceDays : [];
      const recurrenceDays = [...new Set(rawDays.map(Number))];
      if (
        recurrenceDays.length === 0 ||
        recurrenceDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
      ) {
        throw httpError(400, 'recurrenceDays must be a list of weekdays between 0 and 6');
      }
      const recurrenceWeeks = Number(req.body.recurrenceWeeks ?? 1);
      if (!Number.isInteger(recurrenceWeeks) || recurrenceWeeks < 1 || recurrenceWeeks > 4) {
        throw httpError(400, 'recurrenceWeeks must be between 1 and 4');
      }
      departures = generateOccurrences(departureTime, recurrenceDays, recurrenceWeeks);
      if (departures.length === 0) {
        throw httpError(400, 'No ride occurrences fall in the selected recurrence window');
      }
      recurrence = {
        isRecurring: true,
        recurrenceGroupId: crypto.randomUUID(),
        recurrenceDays: recurrenceDays.sort((a, b) => a - b),
        recurrenceWeeks
      };
    }

    const baseRide = {
      driver: dbRef('users', req.user.id),
      origin,
      destination,
      ...coords,
      seatsOffered: seats,
      seatsAvailable: seats,
      pricePerSeat: price,
      status: 'OPEN',
      ...recurrence
    };

    const created = await Ride.insertMany(
      departures.map((departure) => ({ ...baseRide, departureTime: departure }))
    );
    const rides = await populateRides(created.map((ride) => ride.toObject()));

    res.status(201).json({
      message: recurring
        ? `${rides.length} recurring rides offered successfully!`
        : 'Ride offered successfully!',
      rides,
      ride: rides[0]
    });
  } catch (error) {
    next(error);
  }
});

router.get('/my-rides', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    await expireStaleRides();
    const rides = await Ride.find(driverRefQuery(req.user.id))
      .sort({ departureTime: -1 })
      .lean();
    res.json(await populateRides(rides, { publicDriver: false }));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) throw httpError(400, 'Invalid ride id');
    await expireStaleRides();
    const ride = await Ride.findById(req.params.id).lean();
    if (!ride) throw httpError(404, 'Ride not found');
    res.json(await populateRide(ride));
  } catch (error) {
    next(error);
  }
});

const ALLOWED_TRANSITIONS = {
  OPEN: ['IN_PROGRESS', 'CANCELLED'],
  FULL: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED']
};

router.put('/:id/status', requireAuth, requireRole('DRIVER', 'ADMIN'), async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) throw httpError(400, 'Invalid ride id');
    const status = String(req.body?.status || req.query.status || '').toUpperCase();
    if (!['OPEN', 'FULL', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED'].includes(status)) {
      throw httpError(400, 'Invalid ride status');
    }

    await expireStaleRides();
    const ride = await Ride.findById(req.params.id);
    if (!ride) throw httpError(404, 'Ride not found');
    if (getReferenceId(ride.driver) !== req.user.id && !isAdmin(req.user)) {
      throw httpError(403, 'Not authorized to update this ride');
    }

    const allowed = ALLOWED_TRANSITIONS[ride.status] || [];
    if (!allowed.includes(status)) {
      throw httpError(400, `Cannot change ride status from ${ride.status} to ${status}`);
    }

    ride.status = status;
    await ride.save();

    const confirmedBookings = await Booking.find({
      ...rideRefQuery(ride.id),
      status: 'CONFIRMED'
    }).lean();
    const passengerIds = confirmedBookings.map((booking) => getReferenceId(booking.passenger));

    if (status === 'IN_PROGRESS') {
      await createNotifications(passengerIds, {
        type: 'RIDE_STARTED',
        title: 'Ride started',
        message: `Your ride from ${ride.origin} to ${ride.destination} has started.`,
        relatedRide: ride.id
      });
    } else if (status === 'CANCELLED') {
      await Booking.updateMany(
        { ...rideRefQuery(ride.id), status: 'CONFIRMED' },
        { $set: { status: 'CANCELLED' } }
      );
      await createNotifications(passengerIds, {
        type: 'RIDE_CANCELLED',
        title: 'Ride cancelled',
        message: `The ride from ${ride.origin} to ${ride.destination} was cancelled by the driver.`,
        relatedRide: ride.id
      });
    } else if (status === 'COMPLETED') {
      await Booking.updateMany(
        { ...rideRefQuery(ride.id), status: 'CONFIRMED' },
        { $set: { status: 'COMPLETED' } }
      );
      await createNotifications(passengerIds, {
        type: 'RIDE_COMPLETED',
        title: 'Ride completed',
        message: `Your ride from ${ride.origin} to ${ride.destination} is complete. Please rate your driver.`,
        relatedRide: ride.id
      });
    }

    res.json({
      message: `Ride status updated to ${status}`,
      ride: await populateRide(ride)
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
