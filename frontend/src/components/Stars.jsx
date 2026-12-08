import { Star } from 'lucide-react';

// Read-only star display for a 0-5 rating.
const Stars = ({ value = 0, size = 16, className = '' }) => {
    const filled = Math.round(Math.min(5, Math.max(0, Number(value) || 0)));
    return (
        <span className={`inline-flex items-center gap-0.5 ${className}`} aria-label={`Rated ${value} out of 5`}>
            {[1, 2, 3, 4, 5].map((star) => (
                <Star
                    key={star}
                    size={size}
                    className={star <= filled ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}
                />
            ))}
        </span>
    );
};

export default Stars;
