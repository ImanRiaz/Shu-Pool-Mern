const mongoose = require('mongoose');

function getReferenceId(reference) {
  if (!reference) return null;
  if (typeof reference === 'string') return reference;
  if (reference instanceof mongoose.Types.ObjectId) return reference.toString();
  if (reference.oid) return reference.oid.toString();
  if (reference._id) return reference._id.toString();
  if (reference.$id) return reference.$id.toString();
  return null;
}

function dbRef(collectionName, id) {
  return {
    $ref: collectionName,
    $id: new mongoose.Types.ObjectId(id.toString())
  };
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
  return copy;
}

module.exports = { getReferenceId, dbRef, toClient };
