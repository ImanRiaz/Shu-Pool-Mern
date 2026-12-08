const User = require('../models/User');
const { verifyToken } = require('../utils/jwt');
const { getReferenceId, toClient } = require('../utils/document');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw httpError(401, 'Unauthorized');

    const payload = verifyToken(header.slice(7));
    const email = payload.sub || payload.email;
    if (!email) throw httpError(401, 'Unauthorized');

    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user) throw httpError(401, 'User not found');

    req.user = user;
    req.auth = payload;
    next();
  } catch (error) {
    if (error.status) return next(error);
    next(httpError(401, 'Unauthorized'));
  }
}

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    const roles = req.user.roles || [];
    if (roles.some((role) => allowedRoles.includes(role) || allowedRoles.includes(role.replace(/^ROLE_/i, '')))) {
      return next();
    }
    next(httpError(403, 'Forbidden'));
  };
}

function serializeUser(user) {
  const plain = toClient(user);
  return plain;
}

module.exports = { requireAuth, requireRole, httpError, serializeUser, getReferenceId };
