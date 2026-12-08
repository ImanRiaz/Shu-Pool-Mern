import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Search, MapPin, Calendar, Clock, User, Armchair, Repeat, ChevronLeft, ChevronRight } from 'lucide-react';
import RideService from '../services/ride.service';
import RideMap from '../components/RideMap';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Badge from '../components/ui/Badge';
import Stars from '../components/Stars';
import { getApiErrorMessage, getId } from '../utils/apiError';
import { motion, AnimatePresence } from 'framer-motion';

const PAGE_SIZE = 10;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const statusVariant = (status) => {
    switch (status) {
        case 'OPEN': return 'success';
        case 'FULL': return 'warning';
        case 'IN_PROGRESS': return 'primary';
        case 'COMPLETED': return 'success';
        case 'CANCELLED':
        case 'EXPIRED': return 'danger';
        default: return 'default';
    }
};

const recurrenceLabel = (ride) => {
    if (!ride.isRecurring) return null;
    if (Array.isArray(ride.recurrenceDays) && ride.recurrenceDays.length > 0) {
        return ride.recurrenceDays.map((d) => DAY_NAMES[d]).join(', ');
    }
    return 'Recurring';
};

const FindRide = () => {
    const navigate = useNavigate();
    const [rides, setRides] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [filters, setFilters] = useState({
        origin: '',
        destination: '',
        date: '',
        maxPrice: '',
        minSeats: '',
        sort: 'departure_asc',
    });
    const [seatSelection, setSeatSelection] = useState({});
    const [bookingRideId, setBookingRideId] = useState(null);

    const loadRides = useCallback(async (page = 1, activeFilters = filters) => {
        setLoading(true);
        setError(null);
        try {
            const response = await RideService.searchRides({ ...activeFilters, page, limit: PAGE_SIZE });
            const data = response.data || {};
            const list = Array.isArray(data) ? data : (data.rides || []);
            setRides(list);
            setPagination(data.pagination || { page, limit: PAGE_SIZE, total: list.length, totalPages: 1 });
        } catch (err) {
            console.error(err);
            setError(getApiErrorMessage(err, 'Failed to load rides.'));
            setRides([]);
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        loadRides(1);
    }, [loadRides]);

    const handleSearch = (e) => {
        e.preventDefault();
        loadRides(1, filters);
    };

    const handlePageChange = (newPage) => {
        if (newPage < 1 || newPage > pagination.totalPages) return;
        loadRides(newPage, filters);
    };

    const getSelectedSeats = (ride) => {
        const id = getId(ride);
        const max = Math.min(4, ride.seatsAvailable || 1);
        const selected = seatSelection[id] || 1;
        return Math.min(selected, Math.max(1, max));
    };

    const handleBook = async (ride) => {
        const rideId = getId(ride);
        const seats = getSelectedSeats(ride);
        if (!window.confirm(`Confirm booking ${seats} seat(s) for this ride?`)) return;
        setBookingRideId(rideId);
        try {
            await RideService.bookRide(rideId, seats);
            toast.success('Booking Confirmed!');
            navigate('/bookings');
        } catch (err) {
            toast.error(getApiErrorMessage(err, 'Booking failed. Please try again.'));
        } finally {
            setBookingRideId(null);
        }
    };

    const selectClassName = 'w-full rounded-xl border border-gray-200 bg-white/50 px-4 py-3 text-gray-900 focus:border-red-500 focus:ring-red-500 outline-none';

    return (
        <div className="max-w-5xl mx-auto space-y-8">
            <div className="text-center mb-8">
                <h1 className="text-3xl font-bold text-dark-900 mb-2">Find a Ride</h1>
                <p className="text-dark-500">Search for available rides and book your seat instantly.</p>
            </div>

            {/* Search & Filters */}
            <Card className="p-6 md:p-8 bg-white/80 border border-primary-100 shadow-xl shadow-primary-500/5">
                <form onSubmit={handleSearch} className="space-y-4">
                    <div className="grid md:grid-cols-2 gap-4">
                        <Input
                            placeholder="From (Origin)"
                            icon={MapPin}
                            value={filters.origin}
                            onChange={(e) => setFilters({ ...filters, origin: e.target.value })}
                            containerClassName="w-full"
                        />
                        <Input
                            placeholder="To (Destination)"
                            icon={MapPin}
                            value={filters.destination}
                            onChange={(e) => setFilters({ ...filters, destination: e.target.value })}
                            containerClassName="w-full"
                        />
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
                        <Input
                            label="Date"
                            type="date"
                            value={filters.date}
                            onChange={(e) => setFilters({ ...filters, date: e.target.value })}
                            containerClassName="w-full"
                        />
                        <Input
                            label="Max price (Rs.)"
                            type="number"
                            min="0"
                            placeholder="Any"
                            value={filters.maxPrice}
                            onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
                            containerClassName="w-full"
                        />
                        <div className="w-full space-y-1">
                            <label className="block text-sm font-medium text-gray-900 ml-1">Min seats</label>
                            <select
                                value={filters.minSeats}
                                onChange={(e) => setFilters({ ...filters, minSeats: e.target.value })}
                                className={selectClassName}
                            >
                                <option value="">Any</option>
                                <option value="1">1+</option>
                                <option value="2">2+</option>
                                <option value="3">3+</option>
                                <option value="4">4+</option>
                            </select>
                        </div>
                        <div className="w-full space-y-1">
                            <label className="block text-sm font-medium text-gray-900 ml-1">Sort by</label>
                            <select
                                value={filters.sort}
                                onChange={(e) => setFilters({ ...filters, sort: e.target.value })}
                                className={selectClassName}
                            >
                                <option value="departure_asc">Departure: earliest first</option>
                                <option value="departure_desc">Departure: latest first</option>
                                <option value="price_asc">Price: low to high</option>
                                <option value="price_desc">Price: high to low</option>
                                <option value="seats_desc">Most seats available</option>
                            </select>
                        </div>
                    </div>
                    <Button type="submit" className="w-full md:w-auto" icon={Search} isLoading={loading}>
                        Search Rides
                    </Button>
                </form>
            </Card>

            {/* Map View */}
            <div className="rounded-3xl overflow-hidden shadow-lg border border-white/20">
                <RideMap rides={rides} height="350px" />
            </div>

            {/* Results */}
            <div className="space-y-4">
                <h3 className="text-xl font-bold text-dark-900 flex items-center gap-2">
                    Available Rides <Badge variant="primary" className="rounded-full px-2">{pagination.total}</Badge>
                </h3>

                {loading ? (
                    <div className="space-y-4">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="h-32 rounded-2xl bg-gray-100 animate-pulse" />
                        ))}
                    </div>
                ) : error ? (
                    <Card className="text-center p-10 border-red-100">
                        <h3 className="text-lg font-bold text-gray-900 mb-2">Couldn&apos;t load rides</h3>
                        <p className="text-gray-500 mb-6">{error}</p>
                        <Button onClick={() => loadRides(pagination.page, filters)}>Retry</Button>
                    </Card>
                ) : rides.length === 0 ? (
                    <div className="text-center py-16 bg-white/50 rounded-3xl border border-dashed border-dark-200">
                        <div className="w-16 h-16 bg-dark-50 rounded-full flex items-center justify-center mx-auto mb-4 grayscale opacity-50 text-4xl">🚖</div>
                        <h3 className="text-lg font-medium text-dark-900">No rides found</h3>
                        <p className="text-dark-500">Try adjusting your search criteria.</p>
                    </div>
                ) : (
                    <>
                        <div className="space-y-4">
                            <AnimatePresence>
                                {rides.map((ride, index) => {
                                    const rideId = getId(ride);
                                    const maxSeats = Math.min(4, ride.seatsAvailable || 0);
                                    const driver = ride.driver || {};
                                    const ratingCount = driver.ratingCount || 0;
                                    return (
                                        <motion.div
                                            key={rideId}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ delay: index * 0.05 }}
                                        >
                                            <Card hover className="p-0 overflow-hidden border-dark-100">
                                                <div className="flex flex-col md:flex-row">
                                                    {/* Ride Details */}
                                                    <div className="p-6 flex-grow space-y-4 relative">
                                                        <div className="flex items-center gap-3 mb-2 flex-wrap">
                                                            <Badge variant={statusVariant(ride.status)}>{ride.status || 'OPEN'}</Badge>
                                                            {ride.isRecurring && (
                                                                <Badge variant="primary" className="gap-1">
                                                                    <Repeat className="w-3 h-3" /> {recurrenceLabel(ride)}
                                                                </Badge>
                                                            )}
                                                            <span className="text-xs text-dark-400 font-mono">ID: #{String(rideId).substring(0, 6)}</span>
                                                        </div>

                                                        <div className="flex flex-col gap-1">
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-2 h-2 rounded-full bg-primary-500" />
                                                                <span className="text-lg font-bold text-dark-900">{ride.origin}</span>
                                                            </div>
                                                            <div className="ml-1 border-l-2 border-dashed border-dark-200 h-6" />
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-2 h-2 rounded-full bg-dark-900" />
                                                                <span className="text-lg font-bold text-dark-900">{ride.destination}</span>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-dark-50">
                                                            <div className="flex items-center gap-2 text-dark-600">
                                                                <Calendar className="w-4 h-4 text-primary-500" />
                                                                <div className="text-sm">
                                                                    <div className="font-medium text-dark-900">Date</div>
                                                                    <div>{new Date(ride.departureTime).toLocaleDateString()}</div>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-2 text-dark-600">
                                                                <Clock className="w-4 h-4 text-primary-500" />
                                                                <div className="text-sm">
                                                                    <div className="font-medium text-dark-900">Time</div>
                                                                    <div>{new Date(ride.departureTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-2 text-dark-600">
                                                                <User className="w-4 h-4 text-primary-500" />
                                                                <div className="text-sm">
                                                                    <div className="font-medium text-dark-900">Driver</div>
                                                                    <div className="truncate max-w-[140px]">{driver.fullName?.split(' ')[0] || 'Driver'}</div>
                                                                    {ratingCount > 0 ? (
                                                                        <div className="flex items-center gap-1 mt-0.5">
                                                                            <Stars value={driver.averageRating} size={12} />
                                                                            <span className="text-xs text-dark-500">({ratingCount})</span>
                                                                        </div>
                                                                    ) : (
                                                                        <div className="text-xs text-dark-400 mt-0.5">No ratings yet</div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-2 text-dark-600">
                                                                <Armchair className="w-4 h-4 text-primary-500" />
                                                                <div className="text-sm">
                                                                    <div className="font-medium text-dark-900">Seats</div>
                                                                    <div>{ride.seatsAvailable} left</div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Price & Action */}
                                                    <div className="bg-dark-50 p-6 md:w-56 flex flex-col justify-center items-center md:border-l border-dark-100 space-y-3">
                                                        <div className="text-center">
                                                            <div className="text-xs text-dark-500 uppercase font-bold tracking-wider">Price / seat</div>
                                                            <div className="text-3xl font-bold text-primary-600">Rs. {ride.pricePerSeat}</div>
                                                        </div>
                                                        <div className="w-full">
                                                            <label className="block text-xs font-medium text-dark-500 mb-1 text-center">Seats to book</label>
                                                            <select
                                                                value={getSelectedSeats(ride)}
                                                                onChange={(e) => setSeatSelection({ ...seatSelection, [rideId]: parseInt(e.target.value, 10) })}
                                                                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-center text-gray-900 focus:border-red-500 focus:ring-red-500 outline-none"
                                                                disabled={maxSeats < 1}
                                                            >
                                                                {Array.from({ length: maxSeats }, (_, i) => i + 1).map((n) => (
                                                                    <option key={n} value={n}>{n} seat{n > 1 ? 's' : ''}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                        <Button
                                                            className="w-full"
                                                            onClick={() => handleBook(ride)}
                                                            isLoading={bookingRideId === rideId}
                                                            disabled={maxSeats < 1 || bookingRideId !== null}
                                                        >
                                                            {maxSeats < 1 ? 'Full' : 'Book Now'}
                                                        </Button>
                                                    </div>
                                                </div>
                                            </Card>
                                        </motion.div>
                                    );
                                })}
                            </AnimatePresence>
                        </div>

                        {/* Pagination */}
                        <div className="flex items-center justify-between pt-2">
                            <Button
                                variant="outline"
                                size="sm"
                                icon={ChevronLeft}
                                onClick={() => handlePageChange(pagination.page - 1)}
                                disabled={pagination.page <= 1 || loading}
                            >
                                Previous
                            </Button>
                            <span className="text-sm text-dark-500">
                                Page {pagination.page} of {pagination.totalPages} · {pagination.total} ride{pagination.total === 1 ? '' : 's'}
                            </span>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePageChange(pagination.page + 1)}
                                disabled={pagination.page >= pagination.totalPages || loading}
                            >
                                Next <ChevronRight className="w-4 h-4 ml-1" />
                            </Button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default FindRide;
