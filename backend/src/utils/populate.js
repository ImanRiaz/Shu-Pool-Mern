const mongoose = require('mongoose');
const User = require('../models/User');
const Ride = require('../models/Ride');
const { getReferenceId, toClient } = require('./document');

const PUBLIC_USER_FIELDS = [
  'id',
  'fullName',
  'roles',
  'bio',
  'profilePicUrl',
  'department',
  'vehicleModel',
  'vehicleNumber',
  'seatsAvailable',
  'averageRating',
  'ratingCount',
  'verified',
  'createdAt'
];

function serializePublicUser(user) {
  if (!user) return null;
  const plain = toClient(user);
  const publicUser = {};
  for (const field of PUBLIC_USER_FIELDS) {
    if (plain[field] !== undefined) publicUser[field] = plain[field];
  }
  return publicUser;
}

function validIds(ids) {
  return [...new Set(ids.filter((id) => id && mongoose.Types.ObjectId.isValid(id)))];
}

/** Batch-populate the driver of many lean rides with ONE user query. */
async function populateRides(rides, { publicDriver = true } = {}) {
  const driverIds = validIds(rides.map((ride) => getReferenceId(ride.driver)));
  const drivers = driverIds.length
    ? await User.find({ _id: { $in: driverIds } }).lean()
    : [];
  const byId = new Map(drivers.map((driver) => [driver._id.toString(), driver]));
  return rides.map((ride) => {
    const plain = toClient(ride);
    const driver = byId.get(getReferenceId(ride.driver));
    plain.driver = driver
      ? publicDriver
        ? serializePublicUser(driver)
        : toClient(driver)
      : null;
    return plain;
  });
}

async function populateRide(ride, options) {
  if (!ride) return null;
  const [populated] = await populateRides([ride.toObject ? ride.toObject() : ride], options);
  return populated;
}

/** Batch-populate passenger + ride (+ ride.driver) of many lean bookings. */
async function populateBookings(bookings) {
  const passengerIds = validIds(bookings.map((booking) => getReferenceId(booking.passenger)));
  const rideIds = validIds(bookings.map((booking) => getReferenceId(booking.ride)));

  const [passengers, rides] = await Promise.all([
    passengerIds.length ? User.find({ _id: { $in: passengerIds } }).lean() : [],
    rideIds.length ? Ride.find({ _id: { $in: rideIds } }).lean() : []
  ]);

  const populatedRides = await populateRides(rides);
  const rideById = new Map(populatedRides.map((ride) => [ride.id, ride]));
  const passengerById = new Map(
    passengers.map((passenger) => [passenger._id.toString(), passenger])
  );

  return bookings.map((booking) => {
    const plain = toClient(booking);
    const passenger = passengerById.get(getReferenceId(booking.passenger));
    plain.passenger = passenger ? toClient(passenger) : null;
    plain.ride = rideById.get(getReferenceId(booking.ride)) || null;
    return plain;
  });
}

async function populateBooking(booking) {
  if (!booking) return null;
  const [populated] = await populateBookings([
    booking.toObject ? booking.toObject() : booking
  ]);
  return populated;
}

module.exports = {
  serializePublicUser,
  populateRides,
  populateRide,
  populateBookings,
  populateBooking
};
