import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock, MapPin, Search } from 'lucide-react';
import RideService from '../services/ride.service';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import ReviewForm from '../components/ReviewForm';
import { getApiErrorMessage, getId } from '../utils/apiError';

const MyBookings = () => {
    const [bookings, setBookings] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const loadBookings = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const response = await RideService.getMyBookings();
            setBookings(Array.isArray(response.data) ? response.data : []);
        } catch (err) {
            console.error('Failed to load bookings', err);
            setError(getApiErrorMessage(err, 'Could not load your booked rides.'));
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadBookings();
    }, [loadBookings]);

    return (
        <div className="max-w-6xl mx-auto space-y-6">
            <div>
                <h1 className="text-3xl font-bold text-gray-900">My Bookings</h1>
                <p className="text-gray-500 mt-1">View the rides you have booked.</p>
            </div>

            {isLoading ? (
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3].map((item) => (
                        <div key={item} className="h-56 rounded-2xl bg-gray-100 animate-pulse" />
                    ))}
                </div>
            ) : error ? (
                <Card className="text-center p-10 border-red-100">
                    <h2 className="text-lg font-bold text-gray-900 mb-2">Couldn&apos;t load your bookings</h2>
                    <p className="text-gray-500 mb-6">{error}</p>
                    <Button onClick={loadBookings}>Retry</Button>
                </Card>
            ) : bookings.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-gray-200">
                    <MapPin className="w-10 h-10 text-gray-400 mx-auto mb-4" />
                    <h2 className="text-lg font-bold text-gray-900">No booked rides yet</h2>
                    <p className="text-gray-500 mt-1 mb-6">Find a ride and it will appear here after you book it.</p>
                    <Link to="/find-ride">
                        <Button icon={Search}>Find a Ride</Button>
                    </Link>
                </div>
            ) : (
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {bookings.map((booking) => {
                        const ride = booking.ride;
                        const bookingId = getId(booking);
                        const departureTime = ride?.departureTime ? new Date(ride.departureTime) : null;
                        const isCompleted = ride?.status === 'COMPLETED' && booking.status !== 'CANCELLED';

                        return (
                            <Card key={bookingId} className="flex flex-col">
                                <div className="flex justify-between items-start mb-4">
                                    <Badge variant={booking.status === 'CANCELLED' ? 'danger' : 'success'}>
                                        {booking.status || 'CONFIRMED'}
                                    </Badge>
                                    <span className="text-sm text-gray-500">{booking.seatsBooked} seat(s)</span>
                                </div>

                                {ride ? (
                                    <>
                                        <div className="flex items-start gap-2 font-bold text-gray-900">
                                            <span className="line-clamp-2">{ride.origin}</span>
                                            <span className="text-gray-400">→</span>
                                            <span className="line-clamp-2">{ride.destination}</span>
                                        </div>
                                        <div className="space-y-2 mt-5 text-sm text-gray-600">
                                            {departureTime && (
                                                <>
                                                    <div className="flex items-center gap-2">
                                                        <Calendar className="w-4 h-4" />
                                                        {departureTime.toLocaleDateString()}
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Clock className="w-4 h-4" />
                                                        {departureTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </div>
                                                </>
                                            )}
                                            <p>Driver: {ride.driver?.fullName || 'Driver'}</p>
                                            {ride.status && <p>Ride status: {ride.status}</p>}
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-gray-500">Ride details are no longer available.</p>
                                )}

                                {isCompleted && (
                                    <div className="mt-4">
                                        <ReviewForm bookingId={bookingId} />
                                    </div>
                                )}

                                <Link to={`/booking-management/${bookingId}`} className="mt-5">
                                    <Button variant="outline" className="w-full">View Booking</Button>
                                </Link>
                            </Card>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default MyBookings;
