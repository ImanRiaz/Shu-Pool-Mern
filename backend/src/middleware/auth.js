const User = require('../models/User');
const { verifyToken } = require('../utils/jwt');
const { getReferenceId, toClient } = require('../utils/document');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizeRole(role) {
  return String(role || '').replace(/^ROLE_/i, '').toUpperCase();
}

function userRoles(user) {
  return (user?.roles || []).map(normalizeRole);
}

function isAdmin(user) {
  return userRoles(user).includes('ADMIN');
}

async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw httpError(401, 'Unauthorized');

    const payload = verifyToken(header.slice(7));
    const email = payload.sub || payload.email;
    if (!email) throw httpError(401, 'Unauthorized');

    const user = await User.findOne({ email: String(email).toLowerCase() }).select(
      '+tokenVersion'
    );
    if (!user) throw httpError(401, 'User not found');

    // Tokens issued before a password reset carry an older tokenVersion.
    const tokenVersion = payload.tv ?? 0;
    if (tokenVersion !== (user.tokenVersion || 0)) {
      throw httpError(401, 'Session expired. Please sign in again.');
    }

    req.user = user;
    req.auth = payload;
    next();
  } catch (error) {
    if (error.status) return next(error);
    next(httpError(401, 'Unauthorized'));
  }
}

function requireRole(...allowedRoles) {
  const allowed = allowedRoles.map(normalizeRole);
  return (req, _res, next) => {
    const roles = userRoles(req.user);
    // ADMIN is a superuser and passes every role check.
    if (roles.includes('ADMIN') || roles.some((role) => allowed.includes(role))) {
      return next();
    }
    next(httpError(403, 'Forbidden'));
  };
}

function serializeUser(user) {
  const plain = toClient(user);
  if (!plain) return plain;
  delete plain.password;
  delete plain.tokenVersion;
  delete plain.passwordResetTokenHash;
  delete plain.passwordResetExpires;
  return plain;
}

module.exports = {
  requireAuth,
  requireRole,
  httpError,
  serializeUser,
  getReferenceId,
  normalizeRole,
  userRoles,
  isAdmin
};
