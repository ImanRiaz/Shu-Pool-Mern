const express = require('express');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');

const User = require('../models/User');
const { signToken } = require('../utils/jwt');
const { httpError, serializeUser } = require('../middleware/auth');

const router = express.Router();

function validate(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const message = result.array()[0]?.msg || 'Invalid request';
    return res.status(400).json({ message });
  }
  next();
}

router.post('/signin',
  body('email').notEmpty().withMessage('Email is required').isEmail().withMessage('Invalid email'),
  body('password').notEmpty().withMessage('Password is required'),
  validate,
  async (req, res, next) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      const user = await User.findOne({ email }).select('+password');
      if (!user || !(await bcrypt.compare(req.body.password, user.password))) {
        return res.status(401).json({ message: 'Invalid email or password' });
      }

      const token = signToken({ sub: user.email, email: user.email, id: user.id });
      const roles = (user.roles || []).map((role) => role.replace(/^ROLE_/i, '').toUpperCase());
      res.json({
        token,
        type: 'Bearer',
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        roles: [...new Set([...roles, ...roles.map((role) => `ROLE_${role}`)])]
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post('/signup',
  body('fullName').trim().isLength({ min: 3, max: 50 }).withMessage('Full name must be between 3 and 50 characters'),
  body('email').trim().isLength({ max: 254 }).withMessage('Email must be at most 254 characters').isEmail().withMessage('Invalid email'),
  body('password').isLength({ min: 6, max: 40 }).withMessage('Password must be between 6 and 40 characters'),
  validate,
  async (req, res, next) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      if (await User.exists({ email })) {
        return res.status(400).json({ message: 'Error: Email is already in use!' });
      }

      const requestedRoles = Array.isArray(req.body.roles) ? req.body.roles : null;
      let roles = ['PASSENGER'];
      if (requestedRoles) {
        roles = [...new Set(requestedRoles.map((role) => {
          const normalized = String(role).replace(/^ROLE_/i, '').toUpperCase();
          return normalized === 'ADMIN' || normalized === 'DRIVER' ? normalized : 'PASSENGER';
        }))];
      }

      const userData = {
        fullName: req.body.fullName.trim(),
        email,
        password: await bcrypt.hash(req.body.password, 10),
        roles
      };

      if (roles.includes('DRIVER')) {
        userData.vehicleNumber = req.body.vehicleNumber;
        userData.vehicleModel = req.body.vehicleModel;
        userData.seatsAvailable = Number(req.body.seatsAvailable || 0);
      }

      await User.create(userData);
      res.json({ message: 'User registered successfully!' });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(400).json({ message: 'Error: Email is already in use!' });
      }
      next(error);
    }
  }
);

router.post('/forgot-password',
  body('email').trim().isEmail().withMessage('Invalid email'),
  validate,
  async (req, res, next) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      if (await User.exists({ email })) {
        return res.json({ message: 'Reset link sent.' });
      }
      return res.status(400).json({ message: 'Email not found.' });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
