const mongoose = require('mongoose');

function getReferenceId(reference) {
  if (!reference) return null;
  if (typeof reference === 'string') return reference;
  if (reference instanceof mongoose.Types.ObjectId) return reference.toString();
  if (reference.oid) return reference.oid.toString();
  if (reference.$id) return reference.$id.toString();
  if (reference._id) return reference._id.toString();
  if (reference.id) return reference.id.toString();
  return null;
}

function dbRef(collectionName, id) {
  return {
    $ref: collectionName,
    $id: new mongoose.Types.ObjectId(id.toString())
  };
}

function isValidObjectId(value) {
  return typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);
}

/**
 * Build a MongoDB filter that matches a reference field stored in any of the
 * shapes this codebase (and the legacy Java/Spring data) has used:
 *   - DBRef:            { $ref: 'users', $id: ObjectId }
 *   - DBRef with string $id
 *   - plain ObjectId
 *   - plain string id
 *   - { oid: ... } / { _id: ... } sub-documents
 * Lets routes query server-side instead of loading every document and
 * filtering in memory.
 */
function refQuery(field, id) {
  const idString = id.toString();
  const conditions = [
    { [`${field}.$id`]: idString },
    { [field]: idString },
    { [`${field}.oid`]: idString },
    { [`${field}._id`]: idString }
  ];
  if (mongoose.Types.ObjectId.isValid(idString)) {
    const oid = new mongoose.Types.ObjectId(idString);
    conditions.push(
      { [`${field}.$id`]: oid },
      { [field]: oid },
      { [`${field}.oid`]: oid },
      { [`${field}._id`]: oid }
    );
  }
  return { $or: conditions };
}

function driverRefQuery(driverId) {
  return refQuery('driver', driverId);
}

function passengerRefQuery(passengerId) {
  return refQuery('passenger', passengerId);
}

function rideRefQuery(rideId) {
  return refQuery('ride', rideId);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 50 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(maxLimit, Math.max(1, rawLimit))
    : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
}

function paginationMeta({ page, limit }, total) {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit)
  };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(a)));
}

const FALLBACK_DISTANCE_KM = 10;

function rideDistanceKm(ride) {
  const coords = [ride.startLat, ride.startLng, ride.endLat, ride.endLng].map(Number);
  if (coords.some((value) => !Number.isFinite(value))) return FALLBACK_DISTANCE_KM;
  const [startLat, startLng, endLat, endLng] = coords;
  // All-zero coordinates mean "not provided" in this schema.
  if (startLat === 0 && startLng === 0 && endLat === 0 && endLng === 0) {
    return FALLBACK_DISTANCE_KM;
  }
  const distance = haversineKm(startLat, startLng, endLat, endLng);
  return distance > 0 ? distance : FALLBACK_DISTANCE_KM;
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function toClient(document) {
  if (!document) return document;
  if (typeof document.toJSON === 'function') {
    return document.toJSON();
  }
  const copy = { ...document };
  if (copy._id && !copy.id) copy.id = copy._id.toString();
  delete copy._id;
  delete copy.__v;
  delete copy.password;
  delete copy.tokenVersion;
  delete copy.passwordResetTokenHash;
  delete copy.passwordResetExpires;
  return copy;
}

module.exports = {
  getReferenceId,
  dbRef,
  toClient,
  isValidObjectId,
  refQuery,
  driverRefQuery,
  passengerRefQuery,
  rideRefQuery,
  escapeRegex,
  parsePagination,
  paginationMeta,
  haversineKm,
  rideDistanceKm,
  round2,
  FALLBACK_DISTANCE_KM
};
