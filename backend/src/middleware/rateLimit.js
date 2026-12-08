/**
 * Minimal in-memory rate limiter (per IP + route group).
 * Good enough for a single-instance deployment; swap for a shared store
 * (e.g. Redis) if the backend is ever scaled horizontally.
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 100, message } = {}) {
  const hits = new Map();

  return function rateLimiter(req, res, next) {
    const key = `${req.ip || req.socket?.remoteAddress || 'unknown'}:${req.baseUrl || ''}`;
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || now - entry.startedAt >= windowMs) {
      hits.set(key, { startedAt: now, count: 1 });
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSeconds = Math.ceil((windowMs - (now - entry.startedAt)) / 1000);
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        message: message || 'Too many requests. Please try again later.'
      });
    }
    return next();
  };
}

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX || 100),
  message: 'Too many authentication attempts. Please try again later.'
});

module.exports = { createRateLimiter, authRateLimiter };
