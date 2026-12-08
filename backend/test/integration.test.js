process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'integration-test-secret-with-32-plus-chars';
process.env.MONGODB_MEMORY = 'true';
process.env.EXPOSE_RESET_LINK = 'true';
process.env.SOLO_RATE_PER_KM = '55';
process.env.CO2_KG_PER_KM = '0.12';

const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../src/app');
const User = require('../src/models/User');
const Ride = require('../src/models/Ride');
const Booking = require('../src/models/Booking');
const Review = require('../src/models/Review');
const Notification = require('../src/models/Notification');

let mongo;
let server;
let baseUrl;

async function req(method, path, { token, body, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data, headers: response.headers };
}

let counter = 0;
function uniqueEmail(prefix) {
  counter += 1;
  return `${prefix}${counter}@test.local`;
}

async function makeUser({ role = 'passenger', password = 'password123', seats = 4 } = {}) {
  const email = uniqueEmail(role);
  const payload = {
    fullName: `${role} User ${counter}`,
    email,
    password,
    roles: [role]
  };
  if (role === 'driver') {
    payload.vehicleModel = 'Honda City';
    payload.vehicleNumber = `ABC-${100 + counter}`;
    payload.seatsAvailable = seats;
  }
  const signup = await req('POST', '/api/auth/signup', { body: payload });
  assert.equal(signup.status, 201, JSON.stringify(signup.data));
  const signin = await req('POST', '/api/auth/signin', { body: { email, password } });
  assert.equal(signin.status, 200, JSON.stringify(signin.data));
  return { email, password, token: signin.data.token, id: signin.data.id, roles: signin.data.roles };
}

function futureDate(daysAhead = 1, hourUtc = 9) {
  const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  date.setUTCHours(hourUtc, 0, 0, 0);
  if (date <= new Date()) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

async function offerRide(driver, overrides = {}) {
  const payload = {
    origin: 'Campus Gate',
    destination: 'City Mall',
    departureTime: futureDate(1).toISOString(),
    seatsOffered: 3,
    pricePerSeat: 100,
    startLat: 24.86,
    startLng: 67.0,
    endLat: 24.96,
    endLng: 67.0,
    ...overrides
  };
  const result = await req('POST', '/api/rides/offer', { token: driver.token, body: payload });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  return result.data;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const a =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lng2 - lng1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

test.before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'shupool-test' });
  await Promise.all([User.init(), Ride.init(), Booking.init(), Review.init(), Notification.init()]);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

test('health, JSON 404, invalid ids, and CORS allow-list', async () => {
  const health = await req('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'UP');

  const missing = await req('GET', '/api/nope');
  assert.equal(missing.status, 404);
  assert.match(missing.data.message, /not found/i);

  const badId = await req('GET', '/api/rides/not-an-id');
  assert.equal(badId.status, 400);

  const absent = await req('GET', `/api/rides/${new mongoose.Types.ObjectId()}`);
  assert.equal(absent.status, 404);

  const allowed = await req('GET', '/api/health', { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');

  const blocked = await req('GET', '/api/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
});

test('signup enforces roles, driver vehicle data, and password length', async () => {
  const adminAttempt = await makeUser({ role: 'passenger' });
  const rawAdmin = await req('POST', '/api/auth/signup', {
    body: {
      fullName: 'Sneaky Admin',
      email: uniqueEmail('sneaky'),
      password: 'password123',
      roles: ['ADMIN']
    }
  });
  assert.equal(rawAdmin.status, 201);
  const sneakySignin = await req('POST', '/api/auth/signin', {
    body: { email: rawAdmin.data.user.email, password: 'password123' }
  });
  assert.ok(!sneakySignin.data.roles.includes('ADMIN'));
  assert.ok(!sneakySignin.data.roles.includes('ROLE_ADMIN'));

  const noVehicle = await req('POST', '/api/auth/signup', {
    body: {
      fullName: 'Driver No Car',
      email: uniqueEmail('nocar'),
      password: 'password123',
      roles: ['driver']
    }
  });
  assert.equal(noVehicle.status, 400);

  const badSeats = await req('POST', '/api/auth/signup', {
    body: {
      fullName: 'Driver Many Seats',
      email: uniqueEmail('manyseats'),
      password: 'password123',
      roles: ['driver'],
      vehicleModel: 'Bus',
      vehicleNumber: 'BUS-1',
      seatsAvailable: 9
    }
  });
  assert.equal(badSeats.status, 400);

  const shortPassword = await req('POST', '/api/auth/signup', {
    body: { fullName: 'Short Pass', email: uniqueEmail('short'), password: 'abc123', roles: ['passenger'] }
  });
  assert.equal(shortPassword.status, 400);

  const duplicate = await req('POST', '/api/auth/signup', {
    body: { fullName: 'Duplicate User', email: adminAttempt.email, password: 'password123', roles: ['passenger'] }
  });
  assert.equal(duplicate.status, 409);

  const profile = await req('GET', '/api/users/profile', { token: adminAttempt.token });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.password, undefined);
  assert.equal(profile.data.tokenVersion, undefined);

  const noToken = await req('GET', '/api/users/profile');
  assert.equal(noToken.status, 401);
});

test('password reset flow invalidates old tokens and passwords', async () => {
  const user = await makeUser({ role: 'passenger' });

  const unknown = await req('POST', '/api/auth/forgot-password', {
    body: { email: 'nobody@test.local' }
  });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.data.resetLink, undefined);

  const forgot = await req('POST', '/api/auth/forgot-password', { body: { email: user.email } });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.data.resetLink, 'demo mode exposes the reset link');
  const token = new URL(forgot.data.resetLink).searchParams.get('token');
  assert.ok(token);

  const badToken = await req('POST', '/api/auth/reset-password', {
    body: { token: 'deadbeef', password: 'newpassword456' }
  });
  assert.equal(badToken.status, 400);

  const reset = await req('POST', '/api/auth/reset-password', {
    body: { token, password: 'newpassword456' }
  });
  assert.equal(reset.status, 200);

  const reuse = await req('POST', '/api/auth/reset-password', {
    body: { token, password: 'anotherpassword789' }
  });
  assert.equal(reuse.status, 400);

  const staleToken = await req('GET', '/api/users/profile', { token: user.token });
  assert.equal(staleToken.status, 401);

  const oldPassword = await req('POST', '/api/auth/signin', {
    body: { email: user.email, password: user.password }
  });
  assert.equal(oldPassword.status, 401);

  const newSignin = await req('POST', '/api/auth/signin', {
    body: { email: user.email, password: 'newpassword456' }
  });
  assert.equal(newSignin.status, 200);
  const profile = await req('GET', '/api/users/profile', { token: newSignin.data.token });
  assert.equal(profile.status, 200);
});

test('search filters, sorting, pagination, and escaped regex', async () => {
  const driver = await makeUser({ role: 'driver', seats: 8 });
  const day = futureDate(2);
  await offerRide(driver, { origin: 'Campus Gate', destination: 'City Mall', pricePerSeat: 100, seatsOffered: 3, departureTime: day.toISOString() });
  await offerRide(driver, { origin: 'Campus Gate', destination: 'Airport', pricePerSeat: 200, seatsOffered: 2, departureTime: day.toISOString() });
  await offerRide(driver, { origin: 'Hostel Block', destination: 'City Mall', pricePerSeat: 50, seatsOffered: 5, departureTime: day.toISOString() });

  const byOrigin = await req('GET', '/api/rides/search?origin=campus');
  assert.equal(byOrigin.status, 200);
  assert.equal(byOrigin.data.pagination.total, 2);
  assert.equal(byOrigin.data.rides[0].driver.fullName.startsWith('driver'), true);
  assert.equal(byOrigin.data.rides[0].driver.email, undefined, 'public driver has no email');

  const cheap = await req('GET', '/api/rides/search?destination=city%20mall&maxPrice=80');
  assert.equal(cheap.data.pagination.total, 1);
  assert.equal(cheap.data.rides[0].pricePerSeat, 50);

  const sorted = await req('GET', '/api/rides/search?sort=price_desc&limit=50');
  const prices = sorted.data.rides.map((ride) => ride.pricePerSeat);
  assert.deepEqual(prices, [...prices].sort((a, b) => b - a));

  const page = await req('GET', '/api/rides?origin=campus&page=2&limit=1');
  assert.equal(page.data.rides.length, 1);
  assert.equal(page.data.pagination.total, 2);
  assert.equal(page.data.pagination.totalPages, 2);

  const dateStr = day.toISOString().slice(0, 10);
  const byDate = await req('GET', `/api/rides/search?date=${dateStr}&origin=campus`);
  assert.equal(byDate.data.pagination.total, 2);

  const minSeats = await req('GET', '/api/rides/search?minSeats=5');
  assert.ok(minSeats.data.rides.every((ride) => ride.seatsAvailable >= 5));

  const dotSearch = await req('GET', '/api/rides/search?origin=.');
  assert.equal(dotSearch.data.pagination.total, 0, 'regex metacharacters are escaped');

  const badSort = await req('GET', '/api/rides/search?sort=nope');
  assert.equal(badSort.status, 400);
});

test('offer validation and recurring rides', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });

  const tooManySeats = await req('POST', '/api/rides/offer', {
    token: driver.token,
    body: { origin: 'A Town', destination: 'B Town', departureTime: futureDate(1).toISOString(), seatsOffered: 5, pricePerSeat: 10 }
  });
  assert.equal(tooManySeats.status, 400);

  const past = await req('POST', '/api/rides/offer', {
    token: driver.token,
    body: { origin: 'A Town', destination: 'B Town', departureTime: new Date(Date.now() - 3600e3).toISOString(), seatsOffered: 2, pricePerSeat: 10 }
  });
  assert.equal(past.status, 400);

  const samePlace = await req('POST', '/api/rides/offer', {
    token: driver.token,
    body: { origin: 'Same', destination: 'same', departureTime: futureDate(1).toISOString(), seatsOffered: 2, pricePerSeat: 10 }
  });
  assert.equal(samePlace.status, 400);

  const badCoords = await req('POST', '/api/rides/offer', {
    token: driver.token,
    body: { origin: 'A Town', destination: 'B Town', departureTime: futureDate(1).toISOString(), seatsOffered: 2, pricePerSeat: 10, startLat: 999 }
  });
  assert.equal(badCoords.status, 400);

  // Next Monday (UTC) at 09:00, recurring Mon+Wed for 2 weeks => 4 rides.
  const monday = new Date();
  monday.setUTCHours(9, 0, 0, 0);
  do {
    monday.setUTCDate(monday.getUTCDate() + 1);
  } while (monday.getUTCDay() !== 1);

  const recurring = await req('POST', '/api/rides/offer', {
    token: driver.token,
    body: {
      origin: 'Recur Origin',
      destination: 'Recur Dest',
      departureTime: monday.toISOString(),
      seatsOffered: 2,
      pricePerSeat: 80,
      recurring: true,
      recurrenceDays: [1, 3],
      recurrenceWeeks: 2
    }
  });
  assert.equal(recurring.status, 201, JSON.stringify(recurring.data));
  assert.equal(recurring.data.rides.length, 4);
  const weekdays = recurring.data.rides.map((ride) => new Date(ride.departureTime).getUTCDay());
  assert.deepEqual(weekdays, [1, 3, 1, 3]);
  const groupIds = new Set(recurring.data.rides.map((ride) => ride.recurrenceGroupId));
  assert.equal(groupIds.size, 1);
  assert.ok(recurring.data.rides.every((ride) => new Date(ride.departureTime).getUTCHours() === 9));

  const badWeeks = await req('POST', '/api/rides/offer', {
    token: driver.token,
    body: {
      origin: 'Recur Origin', destination: 'Recur Dest', departureTime: monday.toISOString(),
      seatsOffered: 2, pricePerSeat: 80, recurring: true, recurrenceDays: [1], recurrenceWeeks: 5
    }
  });
  assert.equal(badWeeks.status, 400);

  const passenger = await makeUser({ role: 'passenger' });
  const passengerOffer = await req('POST', '/api/rides/offer', {
    token: passenger.token,
    body: { origin: 'A Town', destination: 'B Town', departureTime: futureDate(1).toISOString(), seatsOffered: 2, pricePerSeat: 10 }
  });
  assert.equal(passengerOffer.status, 403);
});

test('booking rules: own ride, duplicate, atomic seats, cancel restores', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const passenger = await makeUser({ role: 'passenger' });
  const passenger2 = await makeUser({ role: 'passenger' });
  const { ride } = await offerRide(driver, { seatsOffered: 3 });

  const own = await req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: driver.token });
  assert.equal(own.status, 400);

  const tooMany = await req('POST', `/api/bookings/book/${ride.id}?seats=4`, { token: passenger.token });
  assert.equal(tooMany.status, 400);

  const booked = await req('POST', `/api/bookings/book/${ride.id}`, {
    token: passenger.token,
    body: { seats: 2 }
  });
  assert.equal(booked.status, 201, JSON.stringify(booked.data));
  const bookingId = booked.data.booking.id;
  assert.equal(booked.data.booking.ride.seatsAvailable, 1);

  const duplicate = await req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: passenger.token });
  assert.equal(duplicate.status, 409);

  const second = await req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: passenger2.token });
  assert.equal(second.status, 201);
  assert.equal(second.data.booking.ride.status, 'FULL');

  const full = await req('POST', `/api/bookings/book/${ride.id}?seats=1`, {
    token: (await makeUser({ role: 'passenger' })).token
  });
  assert.equal(full.status, 400);

  const cancelled = await req('POST', `/api/bookings/cancel/${bookingId}`, { token: passenger.token });
  assert.equal(cancelled.status, 200);
  const rideAfter = await req('GET', `/api/rides/${ride.id}`);
  assert.equal(rideAfter.data.seatsAvailable, 2);
  assert.equal(rideAfter.data.status, 'OPEN');

  const cancelAgain = await req('POST', `/api/bookings/cancel/${bookingId}`, { token: passenger.token });
  assert.equal(cancelAgain.status, 400);

  const driverNotifications = await req('GET', '/api/notifications', { token: driver.token });
  const types = driverNotifications.data.notifications.map((n) => n.type);
  assert.ok(types.includes('BOOKING_CREATED'));
  assert.ok(types.includes('BOOKING_CANCELLED'));

  const myBookings = await req('GET', '/api/bookings/my-bookings', { token: passenger2.token });
  assert.equal(myBookings.data.length, 1);
  assert.equal(myBookings.data[0].ride.driver.fullName.startsWith('driver'), true);

  const rideBookings = await req('GET', `/api/bookings/ride/${ride.id}`, { token: driver.token });
  assert.equal(rideBookings.data.length, 2);

  const details = await req('GET', `/api/bookings/details/${second.data.booking.id}`, { token: driver.token });
  assert.equal(details.status, 200);
  const stranger = await req('GET', `/api/bookings/details/${second.data.booking.id}`, { token: passenger.token });
  assert.equal(stranger.status, 403);
});

test('concurrent bookings cannot oversell the last seat', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const p1 = await makeUser({ role: 'passenger' });
  const p2 = await makeUser({ role: 'passenger' });
  const { ride } = await offerRide(driver, { seatsOffered: 1 });

  const results = await Promise.all([
    req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: p1.token }),
    req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: p2.token })
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 400]);

  const rideAfter = await Ride.findById(ride.id).lean();
  assert.equal(rideAfter.seatsAvailable, 0);
  assert.equal(rideAfter.status, 'FULL');
  const confirmed = await Booking.countDocuments({ status: 'CONFIRMED' });
  assert.ok(confirmed >= 1);
});

test('expired rides close, cancel bookings, and notify once', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const passenger = await makeUser({ role: 'passenger' });
  const { ride } = await offerRide(driver, { origin: 'Expire Origin', destination: 'Expire Dest' });
  const booked = await req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: passenger.token });
  assert.equal(booked.status, 201);

  await Ride.updateOne({ _id: ride.id }, { $set: { departureTime: new Date(Date.now() - 3600e3) } });

  const search = await req('GET', '/api/rides/search?origin=Expire');
  assert.equal(search.data.pagination.total, 0);

  const rideDoc = await Ride.findById(ride.id).lean();
  assert.equal(rideDoc.status, 'EXPIRED');
  const bookingDoc = await Booking.findById(booked.data.booking.id).lean();
  assert.equal(bookingDoc.status, 'CANCELLED');

  const passengerNotes = await req('GET', '/api/notifications', { token: passenger.token });
  const expiredNotes = passengerNotes.data.notifications.filter((n) => n.type === 'RIDE_EXPIRED');
  assert.equal(expiredNotes.length, 1);

  // Running expiry again must not notify twice.
  await req('GET', '/api/rides/search?origin=Expire');
  const passengerNotes2 = await req('GET', '/api/notifications', { token: passenger.token });
  assert.equal(passengerNotes2.data.notifications.filter((n) => n.type === 'RIDE_EXPIRED').length, 1);
});

test('ride lifecycle, reviews, and rating aggregates', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const passenger = await makeUser({ role: 'passenger' });
  const { ride } = await offerRide(driver, { seatsOffered: 2, pricePerSeat: 100 });
  const booked = await req('POST', `/api/bookings/book/${ride.id}?seats=2`, { token: passenger.token });
  const bookingId = booked.data.booking.id;

  const earlyReview = await req('POST', '/api/reviews', {
    token: passenger.token,
    body: { bookingId, rating: 5, comment: 'Too soon' }
  });
  assert.equal(earlyReview.status, 400);

  const directComplete = await req('PUT', `/api/rides/${ride.id}/status`, {
    token: driver.token,
    body: { status: 'COMPLETED' }
  });
  assert.equal(directComplete.status, 400, 'OPEN cannot jump straight to COMPLETED');

  const started = await req('PUT', `/api/rides/${ride.id}/status?status=IN_PROGRESS`, { token: driver.token });
  assert.equal(started.status, 200);
  const passengerNotes = await req('GET', '/api/notifications', { token: passenger.token });
  assert.ok(passengerNotes.data.notifications.some((n) => n.type === 'RIDE_STARTED'));

  const completed = await req('PUT', `/api/rides/${ride.id}/status`, {
    token: driver.token,
    body: { status: 'COMPLETED' }
  });
  assert.equal(completed.status, 200);
  const bookingDoc = await Booking.findById(bookingId).lean();
  assert.equal(bookingDoc.status, 'COMPLETED');

  const canReview = await req('GET', `/api/reviews/booking/${bookingId}`, { token: passenger.token });
  assert.equal(canReview.data.canReview, true);
  assert.equal(canReview.data.revieweeId, driver.id);
  assert.ok(canReview.data.revieweeName);

  const review = await req('POST', '/api/reviews', {
    token: passenger.token,
    body: { bookingId, rating: 5, comment: 'Great ride' }
  });
  assert.equal(review.status, 201, JSON.stringify(review.data));
  assert.equal(review.data.revieweeRating.averageRating, 5);
  assert.equal(review.data.revieweeRating.ratingCount, 1);

  const duplicateReview = await req('POST', '/api/reviews', {
    token: passenger.token,
    body: { bookingId, rating: 4 }
  });
  assert.equal(duplicateReview.status, 409);

  const driverReview = await req('POST', '/api/reviews', {
    token: driver.token,
    body: { bookingId, rating: 4, comment: 'Polite passenger' }
  });
  assert.equal(driverReview.status, 201);

  const driverReviews = await req('GET', `/api/reviews/user/${driver.id}`, { token: passenger.token });
  assert.equal(driverReviews.data.averageRating, 5);
  assert.equal(driverReviews.data.ratingCount, 1);
  assert.equal(driverReviews.data.reviews[0].reviewerName.startsWith('passenger'), true);

  const after = await req('GET', `/api/reviews/booking/${bookingId}`, { token: passenger.token });
  assert.equal(after.data.canReview, false);
  assert.equal(after.data.myReview.rating, 5);

  const driverDoc = await User.findById(driver.id).lean();
  assert.equal(driverDoc.averageRating, 5);
  assert.equal(driverDoc.ratingCount, 1);

  const driverNotes = await req('GET', '/api/notifications', { token: driver.token });
  assert.ok(driverNotes.data.notifications.some((n) => n.type === 'REVIEW_RECEIVED'));

  const stranger = await makeUser({ role: 'passenger' });
  const strangerReview = await req('POST', '/api/reviews', {
    token: stranger.token,
    body: { bookingId, rating: 1 }
  });
  assert.equal(strangerReview.status, 403);
});

test('ride cancellation cancels bookings and notifies passengers', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const passenger = await makeUser({ role: 'passenger' });
  const { ride } = await offerRide(driver, {});
  const booked = await req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: passenger.token });

  const cancelled = await req('PUT', `/api/rides/${ride.id}/status`, {
    token: driver.token,
    body: { status: 'CANCELLED' }
  });
  assert.equal(cancelled.status, 200);
  const bookingDoc = await Booking.findById(booked.data.booking.id).lean();
  assert.equal(bookingDoc.status, 'CANCELLED');
  const notes = await req('GET', '/api/notifications', { token: passenger.token });
  assert.ok(notes.data.notifications.some((n) => n.type === 'RIDE_CANCELLED'));

  const otherDriver = await makeUser({ role: 'driver', seats: 4 });
  const { ride: ride2 } = await offerRide(driver, {});
  const forbidden = await req('PUT', `/api/rides/${ride2.id}/status`, {
    token: otherDriver.token,
    body: { status: 'CANCELLED' }
  });
  assert.equal(forbidden.status, 403);
});

test('notifications list, mark read, read-all, and ownership', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const passenger = await makeUser({ role: 'passenger' });
  const { ride } = await offerRide(driver, {});
  await req('POST', `/api/bookings/book/${ride.id}?seats=1`, { token: passenger.token });

  const list = await req('GET', '/api/notifications?page=1&limit=10', { token: driver.token });
  assert.equal(list.status, 200);
  assert.ok(list.data.unreadCount >= 1);
  assert.equal(list.data.notifications[0].isRead, false);
  const notificationId = list.data.notifications[0].id;

  const foreign = await req('PATCH', `/api/notifications/${notificationId}/read`, { token: passenger.token });
  assert.equal(foreign.status, 404);

  const read = await req('PATCH', `/api/notifications/${notificationId}/read`, { token: driver.token });
  assert.equal(read.status, 200);
  assert.equal(read.data.notification.isRead, true);

  const readAll = await req('PATCH', '/api/notifications/read-all', { token: driver.token });
  assert.equal(readAll.status, 200);
  const after = await req('GET', '/api/notifications', { token: driver.token });
  assert.equal(after.data.unreadCount, 0);
});

test('stats compute money saved, earnings, and CO2 from completed rides', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const passenger = await makeUser({ role: 'passenger' });
  const { ride } = await offerRide(driver, { seatsOffered: 3, pricePerSeat: 100 });
  const booked = await req('POST', `/api/bookings/book/${ride.id}?seats=2`, { token: passenger.token });
  assert.equal(booked.status, 201);
  await req('PUT', `/api/rides/${ride.id}/status`, { token: driver.token, body: { status: 'IN_PROGRESS' } });
  await req('PUT', `/api/rides/${ride.id}/status`, { token: driver.token, body: { status: 'COMPLETED' } });
  await req('POST', '/api/reviews', {
    token: passenger.token,
    body: { bookingId: booked.data.booking.id, rating: 5 }
  });

  const distanceKm = haversineKm(24.86, 67.0, 24.96, 67.0);
  const expectedMoneySaved = Math.max(0, distanceKm * 55 - 100 * 2);
  const expectedCo2 = distanceKm * 2 * 0.12;

  const passengerStats = await req('GET', '/api/stats/me', { token: passenger.token });
  assert.equal(passengerStats.status, 200, JSON.stringify(passengerStats.data));
  assert.equal(passengerStats.data.ridesTaken, 1);
  assert.equal(passengerStats.data.seatsBooked, 2);
  assert.ok(Math.abs(passengerStats.data.moneySaved - expectedMoneySaved) < 0.5);
  assert.ok(Math.abs(passengerStats.data.co2SavedKg - expectedCo2) < 0.05);
  assert.match(passengerStats.data.methodology, /haversine/i);

  const driverStats = await req('GET', '/api/stats/me', { token: driver.token });
  assert.equal(driverStats.data.ridesOffered, 1);
  assert.equal(driverStats.data.ridesCompletedAsDriver, 1);
  assert.equal(driverStats.data.passengersCarried, 2);
  assert.equal(driverStats.data.driverEarnings, 200);
  assert.ok(Math.abs(driverStats.data.co2SavedKg - expectedCo2) < 0.05);
  assert.equal(driverStats.data.averageRating, 5);
  assert.equal(driverStats.data.ratingCount, 1);
});

test('public vs private user profiles and profile update validation', async () => {
  const driver = await makeUser({ role: 'driver', seats: 4 });
  const passenger = await makeUser({ role: 'passenger' });

  const publicProfile = await req('GET', `/api/users/${driver.id}`, { token: passenger.token });
  assert.equal(publicProfile.status, 200);
  assert.equal(publicProfile.data.email, undefined);
  assert.equal(publicProfile.data.phone, undefined);
  assert.equal(publicProfile.data.vehicleModel, 'Honda City');

  const ownProfile = await req('GET', `/api/users/${driver.id}`, { token: driver.token });
  assert.equal(ownProfile.data.email, driver.email);

  const updated = await req('PUT', '/api/users/profile', {
    token: driver.token,
    body: { bio: '  Safe driver  ', seatsAvailable: 3, studentId: 'F24CSC001', department: 'CS' }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.bio, 'Safe driver');
  assert.equal(updated.data.seatsAvailable, 3);

  const badSeats = await req('PUT', '/api/users/profile', {
    token: driver.token,
    body: { seatsAvailable: 99 }
  });
  assert.equal(badSeats.status, 400);

  const badUrl = await req('PUT', '/api/users/profile', {
    token: driver.token,
    body: { profilePicUrl: 'javascript:alert(1)' }
  });
  assert.equal(badUrl.status, 400);

  const badId = await req('GET', '/api/users/nope', { token: driver.token });
  assert.equal(badId.status, 400);
});
