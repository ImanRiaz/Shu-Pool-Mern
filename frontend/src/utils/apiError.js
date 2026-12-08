// Extract a human-readable message from an axios error, preferring the
// backend's { message } payload.
export const getApiErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
    const data = error?.response?.data;
    if (data && typeof data === 'object' && typeof data.message === 'string' && data.message) {
        return data.message;
    }
    if (typeof data === 'string' && data.trim()) {
        return data;
    }
    if (error?.message) {
        return error.message;
    }
    return fallback;
};

// Ride/booking objects expose `id` (virtual) but may also carry `_id`.
export const getId = (obj) => obj?.id || obj?._id || null;

// Notification relatedRide/relatedBooking arrive as id strings, but accept
// populated objects / { $id } shapes too.
export const extractRelatedId = (value) => {
    if (!value) return null;
    if (typeof value === 'string') return value;
    return value.id || value._id || value.$id || null;
};
