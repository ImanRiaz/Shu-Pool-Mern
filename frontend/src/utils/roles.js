// Roles are stored as plain strings (e.g. 'DRIVER', 'PASSENGER'); older
// payloads used 'ROLE_DRIVER' / 'driver'. Tolerate all of them, plus the
// object shape ({ name: 'ROLE_DRIVER' }) just in case.
export const isDriverRole = (roles) => {
    if (!Array.isArray(roles)) return false;
    return roles.some((role) => {
        const value = typeof role === 'string' ? role : role?.name;
        return typeof value === 'string' && value.toUpperCase().includes('DRIVER');
    });
};

export const isDriverUser = (user) => isDriverRole(user?.roles);
