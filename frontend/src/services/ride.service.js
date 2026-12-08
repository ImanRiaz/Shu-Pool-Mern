import api from './api';

const getOpenRides = () => {
    return api.get('/rides');
};

// filters: { origin, destination, date, minPrice, maxPrice, minSeats,
//            sort, page, limit } — empty values are omitted from the query.
const searchRides = (filters = {}, legacyDestination) => {
    // Tolerate the legacy searchRides(origin, destination) call shape.
    const normalized = typeof filters === 'string'
        ? { origin: filters, destination: legacyDestination }
        : filters;

    const params = new URLSearchParams();
    Object.entries(normalized || {}).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
            params.append(key, value);
        }
    });

    const query = params.toString();
    return api.get(`/rides/search${query ? `?${query}` : ''}`);
};

const offerRide = (rideData) => {
    return api.post('/rides/offer', rideData);
};

const bookRide = (rideId, seats) => {
    return api.post(`/bookings/book/${rideId}?seats=${seats}`);
};

const getMyBookings = () => {
    return api.get('/bookings/my-bookings');
};

const updateRideStatus = (rideId, status) => {
    return api.put(`/rides/${rideId}/status?status=${status}`);
};

const cancelBooking = (bookingId) => {
    return api.post(`/bookings/cancel/${bookingId}`);
};

const getRideBookings = (rideId) => {
    return api.get(`/bookings/ride/${rideId}`);
};

const getBookingById = (bookingId) => {
    return api.get(`/bookings/details/${bookingId}`);
};

const getRide = (rideId) => {
    return api.get(`/rides/${rideId}`);
};

const getMyOfferedRides = () => {
    return api.get('/rides/my-rides');
};

// --- Stats ---
const getStats = () => {
    return api.get('/stats/me');
};

// --- Notifications ---
const getNotifications = (page = 1, limit = 20) => {
    return api.get(`/notifications?page=${page}&limit=${limit}`);
};

const markNotificationRead = (notificationId) => {
    return api.patch(`/notifications/${notificationId}/read`);
};

const markAllNotificationsRead = () => {
    return api.patch('/notifications/read-all');
};

// --- Reviews ---
const createReview = ({ bookingId, rating, comment }) => {
    return api.post('/reviews', { bookingId, rating, comment });
};

const getBookingReview = (bookingId) => {
    return api.get(`/reviews/booking/${bookingId}`);
};

const getUserReviews = (userId) => {
    return api.get(`/reviews/user/${userId}`);
};

const RideService = {
    getOpenRides,
    searchRides,
    offerRide,
    getMyOfferedRides,
    bookRide,
    getMyBookings,
    updateRideStatus,
    cancelBooking,
    getRideBookings,
    getBookingById,
    getRide,
    getStats,
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    createReview,
    getBookingReview,
    getUserReviews,
};

export default RideService;
