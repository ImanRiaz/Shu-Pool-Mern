const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const rideRoutes = require('./routes/rides');
const bookingRoutes = require('./routes/bookings');
const reviewRoutes = require('./routes/reviews');
const notificationRoutes = require('./routes/notifications');
const statsRoutes = require('./routes/stats');
const { authRateLimiter } = require('./middleware/rateLimit');

const app = express();

function allowedOrigins() {
  return (process.env.FRONTEND_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function isLocalDevOrigin(origin) {
  try {
    const url = new URL(origin);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

function corsOrigin(origin, callback) {
  // Same-origin / non-browser requests have no Origin header.
  if (!origin) return callback(null, true);
  const allowed = allowedOrigins();
  if (allowed.includes('*') || allowed.includes(origin)) return callback(null, true);
  // Outside production, any localhost / 127.0.0.1 port is allowed for dev.
  if (process.env.NODE_ENV !== 'production' && isLocalDevOrigin(origin)) {
    return callback(null, true);
  }
  return callback(null, false);
}

app.use(
  cors({
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  })
);
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'UP' }));
app.use('/api/auth', authRateLimiter, authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/stats', statsRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.use((error, _req, res, _next) => {
  let status = error.status || 500;
  let message = error.message || 'Internal server error';

  if (error.name === 'CastError') {
    status = 400;
    message = 'Invalid id';
  } else if (error.name === 'ValidationError') {
    status = 400;
    message = Object.values(error.errors || {})[0]?.message || 'Validation failed';
  } else if (error.code === 11000) {
    status = 409;
    message = 'Duplicate value: a record with the same unique field already exists';
  } else if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
    status = 401;
    message = 'Unauthorized';
  } else if (error.type === 'entity.parse.failed' || error instanceof SyntaxError) {
    status = 400;
    message = 'Invalid JSON body';
  } else if (error.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large';
  }

  if (status >= 500) console.error(error);
  res.status(status).json({ message });
});

module.exports = app;
