const jwt = require('jsonwebtoken');

function signingKey() {
  const configured = process.env.JWT_SECRET;
  if (!configured || configured.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.');
  }
  return configured;
}

function signToken(payload) {
  const expirationMs = Number(process.env.JWT_EXPIRATION || 86400000);
  const expiresInSeconds = Math.max(1, Math.floor(expirationMs / 1000));
  return jwt.sign(payload, signingKey(), { algorithm: 'HS256', expiresIn: expiresInSeconds });
}

function verifyToken(token) {
  return jwt.verify(token, signingKey(), { algorithms: ['HS256'] });
}

module.exports = { signToken, verifyToken, signingKey };
