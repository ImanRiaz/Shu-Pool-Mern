import { useCallback, useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { toast } from 'react-toastify';
import RideService from '../services/ride.service';
import Button from './ui/Button';
import Stars from './Stars';
import { getApiErrorMessage } from '../utils/apiError';

// Rating form for one completed booking. Loads the review state from
// GET /api/reviews/booking/:id ({ canReview, myReview, revieweeName }):
// shows the submitted review when one exists, otherwise the 5-star form
// when the backend allows reviewing. Renders nothing when reviewing is
// not applicable yet.
const ReviewForm = ({ bookingId }) => {
    const [state, setState] = useState(null); // { canReview, myReview, revieweeName }
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [rating, setRating] = useState(0);
    const [hoverRating, setHoverRating] = useState(0);
    const [comment, setComment] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const load = useCallback(async () => {
        if (!bookingId) return;
        setLoading(true);
        setLoadError(false);
        try {
            const res = await RideService.getBookingReview(bookingId);
            setState(res.data);
        } catch (error) {
            console.error('Failed to load review state', error);
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, [bookingId]);

    useEffect(() => {
        load();
    }, [load]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!rating) {
            toast.error('Please select a star rating.');
            return;
        }
        setSubmitting(true);
        try {
            await RideService.createReview({ bookingId, rating, comment: comment.trim() });
            toast.success('Thanks! Your review was submitted.');
            await load();
        } catch (error) {
            toast.error(getApiErrorMessage(error, 'Failed to submit review.'));
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return <p className="text-sm text-gray-400">Loading review…</p>;
    }

    if (loadError) {
        return (
            <p className="text-sm text-gray-500">
                Couldn&apos;t load review status.{' '}
                <button type="button" onClick={load} className="text-primary-600 font-medium hover:underline">
                    Retry
                </button>
            </p>
        );
    }

    if (!state) return null;

    if (state.myReview) {
        return (
            <div className="rounded-xl bg-yellow-50 border border-yellow-100 p-4 space-y-1">
                <div className="flex items-center gap-2">
                    <Stars value={state.myReview.rating} />
                    <span className="text-sm font-medium text-gray-700">Your review</span>
                </div>
                {state.myReview.comment && (
                    <p className="text-sm text-gray-600">{state.myReview.comment}</p>
                )}
            </div>
        );
    }

    if (!state.canReview) return null;

    return (
        <form onSubmit={handleSubmit} className="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-3">
            <p className="text-sm font-medium text-gray-800">
                Rate {state.revieweeName || 'your ride partner'}
            </p>
            <div className="flex items-center gap-1" onMouseLeave={() => setHoverRating(0)}>
                {[1, 2, 3, 4, 5].map((star) => (
                    <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        className="p-0.5"
                        aria-label={`${star} star${star > 1 ? 's' : ''}`}
                    >
                        <Star
                            size={26}
                            className={(hoverRating || rating) >= star ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}
                        />
                    </button>
                ))}
            </div>
            <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={2}
                placeholder="Add a comment (optional)"
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-red-500 focus:ring-red-500 outline-none resize-none"
            />
            <Button type="submit" size="sm" isLoading={submitting}>
                Submit Review
            </Button>
        </form>
    );
};

export default ReviewForm;
