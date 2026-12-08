import axios from 'axios';

const instance = axios.create({
    baseURL: '/api',
    headers: {
        'Content-Type': 'application/json',
    },
});

instance.interceptors.request.use(
    (config) => {
        try {
            const user = JSON.parse(localStorage.getItem('user'));
            if (user && user.token) {
                config.headers['Authorization'] = 'Bearer ' + user.token;
            }
        } catch (error) {
            // Ignore malformed stored user; request goes out unauthenticated.
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Endpoints where a 401 is an expected answer (bad credentials, expired
// reset token, ...) and must not trigger the session-expired redirect.
const AUTH_ENDPOINTS = ['/auth/signin', '/auth/signup', '/auth/forgot-password', '/auth/reset-password'];

let redirectingToLogin = false;

instance.interceptors.response.use(
    (res) => {
        return res;
    },
    (err) => {
        const status = err.response?.status;
        const url = err.config?.url || '';
        const isAuthEndpoint = AUTH_ENDPOINTS.some((path) => url.includes(path));

        if (status === 401 && !isAuthEndpoint && !redirectingToLogin) {
            // Session expired or token invalid: clear the stored user and
            // send the browser to /login exactly once (no reload loop).
            redirectingToLogin = true;
            localStorage.removeItem('user');
            if (window.location.pathname !== '/login') {
                window.location.assign('/login');
            }
        }

        return Promise.reject(err);
    }
);

export default instance;
