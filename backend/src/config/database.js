const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let memoryServer;

async function connectDatabase() {
  let uri = process.env.MONGODB_URI;

  if (!uri && process.env.MONGODB_MEMORY === 'true') {
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri();
  }

  if (!uri) {
    throw new Error('MONGODB_URI is required. Set MONGODB_MEMORY=true for local development without MongoDB.');
  }

  await mongoose.connect(uri, {
    dbName: process.env.MONGODB_DATABASE || 'shupool'
  });

  console.log(`Connected to MongoDB database: ${mongoose.connection.name}`);
}

module.exports = { connectDatabase };
