const jwt = require('jsonwebtoken');

const LEGACY_JWT_SECRET = '5367566B59703373367639792F423F4528482B4D6251655468576D5A71347437';

function signingKey() {
  const configured = process.env.JWT_SECRET;
  if (configured) return configured;
  return Buffer.from(LEGACY_JWT_SECRET, 'base64');
}

function signToken(payload) {
  const expirationMs = Number(process.env.JWT_EXPIRATION || 86400000);
  const expiresInSeconds = Math.max(1, Math.floor(expirationMs / 1000));
  return jwt.sign(payload, signingKey(), { algorithm: 'HS256', expiresIn: expiresInSeconds });
}

function verifyToken(token) {
  return jwt.verify(token, signingKey(), { algorithms: ['HS256'] });
}

module.exports = { signToken, verifyToken };
