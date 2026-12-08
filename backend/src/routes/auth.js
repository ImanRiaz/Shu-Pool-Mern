const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');

const User = require('../models/User');
const { signToken } = require('../utils/jwt');
const { serializeUser, normalizeRole } = require('../middleware/auth');
const { sendPasswordResetEmail } = require('../utils/email');

const router = express.Router();

function validate(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const message = result.array()[0]?.msg || 'Invalid request';
    return res.status(400).json({ message });
  }
  next();
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function exposeResetLink() {
  if (process.env.NODE_ENV === 'production') return false;
  return process.env.MONGODB_MEMORY === 'true' || process.env.EXPOSE_RESET_LINK === 'true';
}

router.post('/signin',
  body('email').trim().notEmpty().withMessage('Email is required').isEmail().withMessage('Invalid email'),
  body('password').notEmpty().withMessage('Password is required'),
  validate,
  async (req, res, next) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      const user = await User.findOne({ email }).select('+password +tokenVersion');
      if (!user || !(await bcrypt.compare(String(req.body.password), user.password))) {
        return res.status(401).json({ message: 'Invalid email or password' });
      }

      const token = signToken({
        sub: user.email,
        email: user.email,
        id: user.id,
        tv: user.tokenVersion || 0
      });
      const roles = (user.roles || []).map(normalizeRole);
      res.json({
        token,
        type: 'Bearer',
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        roles: [...new Set([...roles, ...roles.map((role) => `ROLE_${role}`)])],
        user: serializeUser(user)
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post('/signup',
  body('fullName').trim().isLength({ min: 3, max: 80 }).withMessage('Full name must be between 3 and 80 characters'),
  body('email').trim().isLength({ max: 254 }).withMessage('Email must be at most 254 characters').isEmail().withMessage('Invalid email'),
  body('password').isString().isLength({ min: 8, max: 72 }).withMessage('Password must be between 8 and 72 characters'),
  validate,
  async (req, res, next) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      if (await User.exists({ email })) {
        return res.status(409).json({ message: 'Error: Email is already in use!' });
      }

      // Self-signup can only ever create PASSENGER or DRIVER accounts.
      // ADMIN is never assignable here (seeded/managed out of band).
      const requested = Array.isArray(req.body.roles)
        ? req.body.roles
        : req.body.role
          ? [req.body.role]
          : [];
      const roles = [
        ...new Set(
          requested
            .map(normalizeRole)
            .filter((role) => role === 'PASSENGER' || role === 'DRIVER')
        )
      ];
      if (roles.length === 0) roles.push('PASSENGER');

      const userData = {
        fullName: req.body.fullName.trim(),
        email,
        password: await bcrypt.hash(String(req.body.password), 10),
        roles
      };

      for (const field of ['phone', 'studentId', 'department']) {
        if (typeof req.body[field] === 'string' && req.body[field].trim()) {
          userData[field] = req.body[field].trim().slice(0, field === 'phone' ? 30 : 80);
        }
      }

      if (roles.includes('DRIVER')) {
        const vehicleModel = String(req.body.vehicleModel || '').trim();
        const vehicleNumber = String(req.body.vehicleNumber || '').trim();
        const seats = Number(req.body.seatsAvailable ?? req.body.seats);
        if (!vehicleModel) {
          return res.status(400).json({ message: 'Vehicle model is required for drivers' });
        }
        if (!vehicleNumber) {
          return res.status(400).json({ message: 'Vehicle number is required for drivers' });
        }
        if (!Number.isInteger(seats) || seats < 1 || seats > 8) {
          return res.status(400).json({ message: 'Driver seats must be between 1 and 8' });
        }
        userData.vehicleModel = vehicleModel.slice(0, 80);
        userData.vehicleNumber = vehicleNumber.slice(0, 30);
        userData.seatsAvailable = seats;
      }

      const user = await User.create(userData);
      res.status(201).json({
        message: 'User registered successfully!',
        user: serializeUser(user)
      });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: 'Error: Email is already in use!' });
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
      const genericMessage =
        'If an account exists for that email, a password reset link has been sent.';
      const user = await User.findOne({ email }).select(
        '+passwordResetTokenHash +passwordResetExpires'
      );

      if (!user) {
        // Generic response either way: never reveal whether the email exists.
        return res.json({ message: genericMessage });
      }

      const resetToken = crypto.randomBytes(32).toString('hex');
      user.passwordResetTokenHash = hashResetToken(resetToken);
      user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
      await user.save();

      const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
      const resetLink = `${frontendUrl}/reset-password?token=${resetToken}`;
      await sendPasswordResetEmail(user.email, resetLink);

      const response = { message: genericMessage };
      if (exposeResetLink()) response.resetLink = resetLink;
      return res.json(response);
    } catch (error) {
      next(error);
    }
  }
);

router.post('/reset-password',
  body('token').isString().notEmpty().withMessage('Reset token is required'),
  body('password').isString().isLength({ min: 8, max: 72 }).withMessage('Password must be between 8 and 72 characters'),
  validate,
  async (req, res, next) => {
    try {
      const user = await User.findOne({
        passwordResetTokenHash: hashResetToken(req.body.token),
        passwordResetExpires: { $gt: new Date() }
      }).select('+password +tokenVersion +passwordResetTokenHash +passwordResetExpires');

      if (!user) {
        return res.status(400).json({ message: 'Invalid or expired reset token' });
      }

      user.password = await bcrypt.hash(String(req.body.password), 10);
      user.passwordResetTokenHash = undefined;
      user.passwordResetExpires = undefined;
      // Invalidate every token issued before this reset.
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();

      return res.json({ message: 'Password reset successfully. Please sign in.' });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
