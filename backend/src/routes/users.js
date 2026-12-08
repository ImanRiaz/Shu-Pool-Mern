const express = require('express');
const User = require('../models/User');
const { requireAuth, httpError, serializeUser } = require('../middleware/auth');

const router = express.Router();

router.get('/profile', requireAuth, async (req, res) => {
  res.json(serializeUser(req.user));
});

router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const allowed = ['bio', 'profilePicUrl', 'fullName', 'phone', 'vehicleModel', 'vehicleNumber'];
    for (const field of allowed) {
      if (req.body[field] !== undefined && req.body[field] !== null) {
        req.user[field] = req.body[field];
      }
    }
    await req.user.save();
    res.json(serializeUser(req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) throw httpError(404, 'User not found');
    res.json(serializeUser(user));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
