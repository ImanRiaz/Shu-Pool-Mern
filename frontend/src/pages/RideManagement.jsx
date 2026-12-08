import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import RideService from '../services/ride.service';
import { toast } from 'react-toastify';
import { ArrowLeft, User, MapPin, Calendar, CheckCircle, XCircle, Clock, Repeat } from 'lucide-react';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Card from '../components/ui/Card';
import ReviewForm from '../components/ReviewForm';
import { getApiErrorMessage, getId } from '../utils/apiError';

const RideManagement = () => {
    const { rideId } = useParams();
    const navigate = useNavigate();
    const [bookings, setBookings] = useState([]);
    const [ride, setRide] = useState(null); // Initially null, will try to fetch or derive
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);

    useEffect(() => {
        loadData();
    }, [rideId]);

    const loadData = async () => {
        setIsLoading(true);
        setLoadError(null);
        try {
            // Fetch bookings
            const resBookings = await RideService.getRideBookings(rideId);
            setBookings(resBookings.data);

            // Fetch Ride Details directly
            const resRide = await RideService.getRide(rideId);
            setRide(resRide.data); // Backend returns the object directly now
        } catch (error) {
            console.error(error);
            setLoadError(getApiErrorMessage(error, "Failed to load ride details."));
        } finally {
            setIsLoading(false);
        }
    };

    const handleStatusChange = async (newStatus) => {
        if (!window.confirm(`Are you sure you want to mark this ride as ${newStatus}?`)) return;
        try {
            await RideService.updateRideStatus(rideId, newStatus);
            toast.success(`Ride marked as ${newStatus}`);
            loadData(); // Refresh to update UI
        } catch (error) {
            toast.error(getApiErrorMessage(error, "Failed to update status"));
        }
    };

    if (isLoading) {
        return (
            <div className="flex justify-center items-center min-h-[50vh]">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary-600"></div>
            </div>
        );
    }

    if (!ride) {
        return (
            <div className="max-w-4xl mx-auto p-4">
                <Card className="text-center p-10 border-red-100">
                    <XCircle className="w-10 h-10 text-red-400 mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-gray-700 mb-2">Ride Not Found</h2>
                    <p className="text-gray-500 mb-6">{loadError || 'The ride you are looking for does not exist or has been deleted.'}</p>
                    <div className="flex justify-center gap-3">
                        <Button variant="outline" onClick={() => navigate('/my-rides')}>Back to My Rides</Button>
                        <Button onClick={loadData}>Retry</Button>
                    </div>
                </Card>
            </div>
        );
    }

    const isTerminal = ['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(ride.status);

    return (
        <div className="max-w-4xl mx-auto p-4 space-y-6">
            {/* Header */}
            <div className="flex items-center gap-4">
                <button onClick={() => navigate('/dashboard')} className="p-2 hover:bg-gray-100 rounded-full">
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Manage Ride</h1>
                    <p className="text-gray-500">Trip to {ride.destination}</p>
                </div>
            </div>

            {/* Ride Status Card */}
            <Card className="bg-white border-l-4 border-l-primary-500">
                <div className="flex justify-between items-start">
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant={ride.status === 'COMPLETED' ? 'success' : ride.status === 'IN_PROGRESS' ? 'warning' : ['CANCELLED', 'EXPIRED'].includes(ride.status) ? 'danger' : 'primary'}>
                                {ride.status}
                            </Badge>
                            {ride.isRecurring && (
                                <Badge variant="primary" className="gap-1"><Repeat className="w-3 h-3" /> Recurring</Badge>
                            )}
                        </div>
                        <h2 className="text-xl font-bold mt-2 flex items-center gap-2">
                            {ride.origin} <span className="text-gray-400">→</span> {ride.destination}
                        </h2>
                        <div className="flex items-center gap-4 mt-2 text-gray-600 text-sm">
                            <span className="flex items-center gap-1"><Calendar className="w-4 h-4" /> {new Date(ride.departureTime).toLocaleDateString()}</span>
                            <span className="flex items-center gap-1"><Clock className="w-4 h-4" /> {new Date(ride.departureTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            <span className="flex items-center gap-1"><User className="w-4 h-4" /> {ride.seatsAvailable} seats left</span>
                        </div>
                    </div>

                    <div className="flex flex-col gap-2">
                        {['OPEN', 'FULL'].includes(ride.status) && (
                            <Button size="sm" onClick={() => handleStatusChange('IN_PROGRESS')}>Start Ride</Button>
                        )}
                        {ride.status === 'IN_PROGRESS' && (
                            <Button size="sm" onClick={() => handleStatusChange('COMPLETED')}>Complete Ride</Button>
                        )}
                        {!isTerminal && (
                            <Button size="sm" variant="danger" onClick={() => handleStatusChange('CANCELLED')}>Cancel Ride</Button>
                        )}
                    </div>
                </div>
            </Card>

            {/* Passengers List */}
            <div>
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    Passengers <Badge variant="secondary">{bookings.filter(b => b.status === 'CONFIRMED').length}</Badge>
                </h3>

                {bookings.length === 0 ? (
                    <div className="p-8 text-center bg-gray-50 rounded-xl border border-dashed text-gray-500">
                        No bookings yet.
                    </div>
                ) : (
                    <div className="space-y-4">
                        {bookings.map(booking => (
                            <Card key={getId(booking)} className="group">
                              <div className="flex justify-between items-center">
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold">
                                        {booking.passenger?.fullName?.charAt(0) || 'U'}
                                    </div>
                                    <div>
                                        <p className="font-bold text-gray-900">{booking.passenger?.fullName}</p>
                                        <p className="text-xs text-gray-500">Booked {booking.seatsBooked} seat(s)</p>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <Badge variant={booking.status === 'CANCELLED' ? 'danger' : 'success'}>
                                        {booking.status}
                                    </Badge>
                                </div>
                              </div>
                                {ride.status === 'COMPLETED' && booking.status !== 'CANCELLED' && (
                                    <div className="mt-4 w-full">
                                        <ReviewForm bookingId={getId(booking)} />
                                    </div>
                                )}
                            </Card>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default RideManagement;
