const express = require('express');
const mongoose = require('mongoose');

const Review = require('../models/Review');
const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const User = require('../models/User');
const { requireAuth, httpError, isAdmin } = require('../middleware/auth');
const { getReferenceId, isValidObjectId, parsePagination, paginationMeta, round2 } = require('../utils/document');
const { createNotification } = require('../utils/notify');

const router = express.Router();

async function loadBookingContext(bookingId) {
  const booking = await Booking.findById(bookingId).lean();
  if (!booking) throw httpError(404, 'Booking not found');
  const ride = await Ride.findById(getReferenceId(booking.ride)).lean();
  if (!ride) throw httpError(404, 'Ride not found');
  return {
    booking,
    ride,
    passengerId: getReferenceId(booking.passenger),
    driverId: getReferenceId(ride.driver)
  };
}

async function recomputeRating(userId) {
  const [aggregate] = await Review.aggregate([
    { $match: { reviewee: new mongoose.Types.ObjectId(userId) } },
    { $group: { _id: null, averageRating: { $avg: '$rating' }, ratingCount: { $sum: 1 } } }
  ]);
  const averageRating = aggregate ? round2(aggregate.averageRating) : 0;
  const ratingCount = aggregate ? aggregate.ratingCount : 0;
  await User.updateOne({ _id: userId }, { $set: { averageRating, ratingCount } });
  return { averageRating, ratingCount };
}

async function serializeReviews(reviews) {
  const reviewerIds = [...new Set(reviews.map((review) => review.reviewer.toString()))];
  const reviewers = reviewerIds.length
    ? await User.find({ _id: { $in: reviewerIds } }).select('fullName profilePicUrl').lean()
    : [];
  const byId = new Map(reviewers.map((user) => [user._id.toString(), user]));
  return reviews.map((review) => {
    const plain = review.toJSON ? review.toJSON() : { ...review };
    const reviewer = byId.get(review.reviewer.toString());
    plain.reviewerName = reviewer ? reviewer.fullName : null;
    plain.reviewerProfilePicUrl = reviewer ? reviewer.profilePicUrl || null : null;
    return plain;
  });
}

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { bookingId, rating, comment } = req.body || {};
    if (!isValidObjectId(bookingId)) throw httpError(400, 'Invalid booking id');
    const ratingValue = Number(rating);
    if (!Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5) {
      throw httpError(400, 'Rating must be a whole number between 1 and 5');
    }
    const commentText = typeof comment === 'string' ? comment.trim() : '';
    if (commentText.length > 500) throw httpError(400, 'Comment must be at most 500 characters');

    const { booking, ride, passengerId, driverId } = await loadBookingContext(bookingId);
    const reviewerId = req.user.id;
    const isPassenger = reviewerId === passengerId;
    const isDriver = reviewerId === driverId;
    if (!isPassenger && !isDriver) {
      throw httpError(403, 'Only the booking passenger or the ride driver can review this booking');
    }
    if (ride.status !== 'COMPLETED' || booking.status !== 'COMPLETED') {
      throw httpError(400, 'You can review only after the ride is completed');
    }

    const revieweeId = isPassenger ? driverId : passengerId;
    const existing = await Review.findOne({ booking: booking._id, reviewer: reviewerId }).lean();
    if (existing) throw httpError(409, 'You have already reviewed this booking');

    let review;
    try {
      review = await Review.create({
        booking: booking._id,
        ride: ride._id,
        reviewer: reviewerId,
        reviewee: revieweeId,
        reviewerRole: isPassenger ? 'PASSENGER' : 'DRIVER',
        rating: ratingValue,
        comment: commentText
      });
    } catch (error) {
      if (error.code === 11000) throw httpError(409, 'You have already reviewed this booking');
      throw error;
    }

    const aggregate = await recomputeRating(revieweeId);

    await createNotification(revieweeId, {
      type: 'REVIEW_RECEIVED',
      title: 'New review',
      message: `${req.user.fullName} gave you a ${ratingValue}-star review.`,
      relatedRide: ride._id,
      relatedBooking: booking._id
    });

    const [serialized] = await serializeReviews([review]);
    res.status(201).json({
      message: 'Review submitted successfully',
      review: serialized,
      revieweeRating: aggregate
    });
  } catch (error) {
    next(error);
  }
});

router.get('/user/:id', requireAuth, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) throw httpError(400, 'Invalid user id');
    const user = await User.findById(req.params.id).lean();
    if (!user) throw httpError(404, 'User not found');

    const pagination = parsePagination(req.query);
    const filter = { reviewee: req.params.id };
    const [total, reviews] = await Promise.all([
      Review.countDocuments(filter),
      Review.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit)
    ]);
    const aggregate = await recomputeRating(req.params.id);

    res.json({
      reviews: await serializeReviews(reviews),
      averageRating: aggregate.averageRating,
      ratingCount: aggregate.ratingCount,
      aggregate,
      pagination: paginationMeta(pagination, total)
    });
  } catch (error) {
    next(error);
  }
});

router.get('/booking/:id', requireAuth, async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) throw httpError(400, 'Invalid booking id');
    const { booking, ride, passengerId, driverId } = await loadBookingContext(req.params.id);
    const isPassenger = req.user.id === passengerId;
    const isDriver = req.user.id === driverId;
    if (!isPassenger && !isDriver && !isAdmin(req.user)) {
      throw httpError(403, 'Not authorized to view reviews for this booking');
    }

    const myReviewDoc =
      isPassenger || isDriver
        ? await Review.findOne({ booking: booking._id, reviewer: req.user.id })
        : null;
    const revieweeId = isPassenger ? driverId : isDriver ? passengerId : null;
    const reviewee = revieweeId ? await User.findById(revieweeId).select('fullName').lean() : null;
    const completed = ride.status === 'COMPLETED' && booking.status === 'COMPLETED';

    res.json({
      canReview: Boolean(completed && !myReviewDoc && (isPassenger || isDriver)),
      myReview: myReviewDoc ? (await serializeReviews([myReviewDoc]))[0] : null,
      revieweeId,
      revieweeName: reviewee ? reviewee.fullName : null,
      rideStatus: ride.status,
      bookingStatus: booking.status
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
