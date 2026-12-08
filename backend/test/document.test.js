const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');

const { getReferenceId } = require('../src/utils/document');

test('getReferenceId extracts the id from a MongoDB DBRef', () => {
  const id = new mongoose.Types.ObjectId();
  const reference = new mongoose.mongo.DBRef('users', id);

  assert.equal(getReferenceId(reference), id.toString());
});
