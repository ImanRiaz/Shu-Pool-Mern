import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Bell, CheckCheck, ChevronRight } from 'lucide-react';
import RideService from '../services/ride.service';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import { getApiErrorMessage, extractRelatedId } from '../utils/apiError';

const PAGE_SIZE = 20;

const Notifications = () => {
    const navigate = useNavigate();
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(null);

    const load = useCallback(async (pageToLoad = 1, append = false) => {
        if (append) {
            setLoadingMore(true);
        } else {
            setLoading(true);
        }
        setError(null);
        try {
            const res = await RideService.getNotifications(pageToLoad, PAGE_SIZE);
            const data = res.data || {};
            const list = Array.isArray(data.notifications) ? data.notifications : [];
            setNotifications((prev) => (append ? [...prev, ...list] : list));
            setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : list.filter((n) => !n.isRead).length);
            setPage(data.pagination?.page || pageToLoad);
            setTotalPages(data.pagination?.totalPages || 1);
        } catch (err) {
            console.error('Failed to load notifications', err);
            setError(getApiErrorMessage(err, 'Could not load notifications.'));
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, []);

    useEffect(() => {
        load(1, false);
    }, [load]);

    const markReadLocally = (id) => {
        setNotifications((prev) => prev.map((n) => ((n.id || n._id) === id ? { ...n, isRead: true } : n)));
        setUnreadCount((prev) => Math.max(0, prev - 1));
    };

    const handleMarkAllRead = async () => {
        try {
            await RideService.markAllNotificationsRead();
            setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
            setUnreadCount(0);
            toast.success('All notifications marked as read.');
        } catch (err) {
            toast.error(getApiErrorMessage(err, 'Failed to mark notifications as read.'));
        }
    };

    const handleClick = async (notification) => {
        const id = notification.id || notification._id;
        if (!notification.isRead && id) {
            markReadLocally(id);
            try {
                await RideService.markNotificationRead(id);
            } catch (err) {
                console.error('Failed to mark notification as read', err);
            }
        }

        const bookingId = extractRelatedId(notification.relatedBooking);
        const rideId = extractRelatedId(notification.relatedRide);
        if (bookingId) {
            navigate(`/booking-management/${bookingId}`);
        } else if (rideId) {
            navigate(`/ride-management/${rideId}`);
        }
    };

    const hasMore = page < totalPages;

    return (
        <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
                        Notifications
                        {unreadCount > 0 && <Badge variant="danger">{unreadCount} unread</Badge>}
                    </h1>
                    <p className="text-gray-500 mt-1">Updates about your rides and bookings.</p>
                </div>
                {unreadCount > 0 && (
                    <Button variant="outline" icon={CheckCheck} onClick={handleMarkAllRead}>
                        Mark all read
                    </Button>
                )}
            </div>

            {loading ? (
                <div className="space-y-4">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="h-24 rounded-2xl bg-gray-100 animate-pulse" />
                    ))}
                </div>
            ) : error ? (
                <Card className="text-center p-10 border-red-100">
                    <Bell className="w-10 h-10 text-red-400 mx-auto mb-4" />
                    <h2 className="text-lg font-bold text-gray-900 mb-2">Couldn&apos;t load notifications</h2>
                    <p className="text-gray-500 mb-6">{error}</p>
                    <Button onClick={() => load(1, false)}>Retry</Button>
                </Card>
            ) : notifications.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-gray-200">
                    <Bell className="w-10 h-10 text-gray-400 mx-auto mb-4" />
                    <h2 className="text-lg font-bold text-gray-900">No notifications yet</h2>
                    <p className="text-gray-500 mt-1">Ride and booking updates will appear here.</p>
                </div>
            ) : (
                <>
                    <div className="space-y-3">
                        {notifications.map((notification) => {
                            const id = notification.id || notification._id;
                            const hasTarget = extractRelatedId(notification.relatedBooking) || extractRelatedId(notification.relatedRide);
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    onClick={() => handleClick(notification)}
                                    className={`w-full text-left rounded-2xl border p-5 transition-colors ${
                                        notification.isRead
                                            ? 'bg-white border-gray-100 hover:bg-gray-50'
                                            : 'bg-primary-50/60 border-primary-100 hover:bg-primary-50'
                                    }`}
                                >
                                    <div className="flex items-start gap-3">
                                        {!notification.isRead && (
                                            <span className="mt-1.5 w-2.5 h-2.5 rounded-full bg-primary-600 flex-shrink-0" aria-label="Unread" />
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className={`text-gray-900 ${notification.isRead ? 'font-medium' : 'font-bold'}`}>
                                                    {notification.title}
                                                </p>
                                                {notification.type && <Badge variant="primary">{notification.type}</Badge>}
                                            </div>
                                            <p className="text-sm text-gray-600 mt-1">{notification.message}</p>
                                            <p className="text-xs text-gray-400 mt-2">
                                                {notification.createdAt ? new Date(notification.createdAt).toLocaleString() : ''}
                                            </p>
                                        </div>
                                        {hasTarget && <ChevronRight className="w-5 h-5 text-gray-300 flex-shrink-0 mt-1" />}
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {hasMore && (
                        <div className="text-center">
                            <Button variant="outline" isLoading={loadingMore} onClick={() => load(page + 1, true)}>
                                Load more
                            </Button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default Notifications;
