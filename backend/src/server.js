require('dotenv').config();

const app = require('./app');
const { connectDatabase } = require('./config/database');

const port = Number(process.env.PORT || 8080);

async function start() {
  await connectDatabase();
  app.listen(port, () => {
    console.log(`SHU-Pool backend listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error('Failed to start SHU-Pool backend:', error);
  process.exit(1);
});
