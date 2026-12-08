const express = require('express');
const User = require('../models/User');
const { requireAuth, httpError, serializeUser, isAdmin } = require('../middleware/auth');
const { isValidObjectId } = require('../utils/document');
const { serializePublicUser } = require('../utils/populate');

const router = express.Router();

router.get('/profile', requireAuth, async (req, res) => {
  res.json(serializeUser(req.user));
});

const STRING_FIELDS = {
  fullName: { min: 3, max: 80, label: 'Full name' },
  phone: { max: 30, label: 'Phone', pattern: /^[+()\-.\s\d]{0,30}$/, patternMessage: 'Phone contains invalid characters' },
  vehicleModel: { max: 80, label: 'Vehicle model' },
  vehicleNumber: { max: 30, label: 'Vehicle number' },
  studentId: { max: 40, label: 'Student ID' },
  department: { max: 80, label: 'Department' },
  bio: { max: 1000, label: 'Bio' },
  profilePicUrl: { max: 1000, label: 'Profile picture URL' }
};

router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const body = req.body || {};

    for (const [field, rules] of Object.entries(STRING_FIELDS)) {
      if (body[field] === undefined || body[field] === null) continue;
      if (typeof body[field] !== 'string') {
        throw httpError(400, `${rules.label} must be text`);
      }
      const value = body[field].trim();
      if (rules.min && value.length < rules.min) {
        throw httpError(400, `${rules.label} must be at least ${rules.min} characters`);
      }
      if (value.length > rules.max) {
        throw httpError(400, `${rules.label} must be at most ${rules.max} characters`);
      }
      if (rules.pattern && value && !rules.pattern.test(value)) {
        throw httpError(400, rules.patternMessage);
      }
      if (field === 'profilePicUrl' && value) {
        let url;
        try {
          url = new URL(value);
        } catch {
          throw httpError(400, 'Profile picture URL is invalid');
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          throw httpError(400, 'Profile picture URL must start with http:// or https://');
        }
      }
      req.user[field] = value;
    }

    if (body.seatsAvailable !== undefined && body.seatsAvailable !== null) {
      const seats = Number(body.seatsAvailable);
      if (!Number.isInteger(seats) || seats < 0 || seats > 8) {
        throw httpError(400, 'Seats available must be between 0 and 8');
      }
      req.user.seatsAvailable = seats;
    }

    await req.user.save();
    res.json(serializeUser(req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) throw httpError(400, 'Invalid user id');
    const user = await User.findById(req.params.id);
    if (!user) throw httpError(404, 'User not found');
    // Full profile only for the user themselves or an admin; everyone else
    // gets the public profile (no email, phone, or student ID).
    if (req.user.id === user.id || isAdmin(req.user)) {
      return res.json(serializeUser(user));
    }
    return res.json(serializePublicUser(user));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
