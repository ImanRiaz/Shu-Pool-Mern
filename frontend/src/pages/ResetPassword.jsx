import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Lock, ArrowLeft, CheckCircle, AlertTriangle } from 'lucide-react';
import AuthService from '../services/auth.service';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { getApiErrorMessage } from '../utils/apiError';

const ResetPassword = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const token = searchParams.get('token');

    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [done, setDone] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (password.length < 6) {
            toast.error('Password must be at least 6 characters long.');
            return;
        }
        if (password !== confirmPassword) {
            toast.error('Passwords do not match.');
            return;
        }
        setLoading(true);
        try {
            await AuthService.resetPassword(token, password);
            setDone(true);
            toast.success('Password reset successful. Please sign in.');
        } catch (error) {
            toast.error(getApiErrorMessage(error, 'Failed to reset password. The link may have expired.'));
        } finally {
            setLoading(false);
        }
    };

    if (!token) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <Card className="max-w-md text-center p-8 border-red-100 bg-red-50/50">
                    <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-6">
                        <AlertTriangle className="w-8 h-8" />
                    </div>
                    <h2 className="text-2xl font-bold text-dark-900 mb-2">Missing Reset Token</h2>
                    <p className="text-dark-500 mb-8">
                        This page needs a valid reset link. Please request a new password reset link and open it from there.
                    </p>
                    <Link to="/forgot-password">
                        <Button className="w-full">Request Reset Link</Button>
                    </Link>
                    <p className="mt-4">
                        <Link to="/login" className="text-sm font-semibold text-primary-600 hover:underline">
                            Back to Login
                        </Link>
                    </p>
                </Card>
            </div>
        );
    }

    if (done) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <Card className="max-w-md text-center p-8 border-green-100 bg-green-50/50">
                    <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-6">
                        <CheckCircle className="w-8 h-8" />
                    </div>
                    <h2 className="text-2xl font-bold text-dark-900 mb-2">Password Updated</h2>
                    <p className="text-dark-500 mb-8">Your password has been reset. Sign in with your new password.</p>
                    <Button className="w-full" onClick={() => navigate('/login')}>
                        Go to Login
                    </Button>
                </Card>
            </div>
        );
    }

    return (
        <div className="flex items-center justify-center min-h-[60vh]">
            <Card className="w-full max-w-md p-8">
                <div className="text-center mb-8">
                    <div className="w-12 h-12 bg-primary-100 text-primary-600 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Lock className="w-6 h-6" />
                    </div>
                    <h2 className="text-2xl font-bold text-dark-900 mb-2">Reset Password</h2>
                    <p className="text-dark-500">Choose a new password for your account.</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    <Input
                        label="New Password"
                        type="password"
                        icon={Lock}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                    />
                    <Input
                        label="Confirm New Password"
                        type="password"
                        icon={Lock}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                    />

                    <Button type="submit" className="w-full" isLoading={loading}>
                        Reset Password
                    </Button>
                </form>

                <p className="mt-6 text-center text-sm text-dark-500">
                    <Link to="/login" className="font-semibold text-primary-600 hover:text-primary-700 hover:underline flex items-center justify-center gap-2">
                        <ArrowLeft className="w-4 h-4" /> Back to Login
                    </Link>
                </p>
            </Card>
        </div>
    );
};

export default ResetPassword;
