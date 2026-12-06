// =============================================================
// FILE: backend/scripts/devDb.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A throwaway LOCAL MongoDB for development when you have not installed
//   MongoDB and do not want to use Atlas. npm downloads a MongoDB program
//   the first time (about 100 MB) and this script runs it on
//   127.0.0.1:27017, the address the default .env already uses, so nothing
//   needs to be changed. Data is kept in backend/.devdb so what you seed
//   survives a restart. Delete that folder for a clean start.
//
//   Usage: leave this running in its own terminal
//     npm run dev:db
//   then, in other terminals: npm run seed:demo, npm run dev
//
//   Refuses to run in production. It listens on the loopback address only,
//   so nothing outside your computer can reach it.
// =============================================================

'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');

if (process.env.NODE_ENV === 'production') {
  console.error('[devdb] Refusing to run in production.');
  process.exit(1);
}

let MongoMemoryServer;
try {
  ({ MongoMemoryServer } = require('mongodb-memory-server'));
} catch {
  console.error('[devdb] mongodb-memory-server is not installed. Run: npm install');
  process.exit(1);
}

const PORT = Number(process.env.DEV_DB_PORT) || 27017;
const dbPath = path.resolve(__dirname, '..', '.devdb');
// Optional: pick another MongoDB version if the default cannot be downloaded (DEV_DB_VERSION=7.0.14).
const VERSION = process.env.DEV_DB_VERSION || undefined;

async function main() {
  fs.mkdirSync(dbPath, { recursive: true });
  const server = await MongoMemoryServer.create({
    instance: { ip: '127.0.0.1', port: PORT, dbPath, storageEngine: 'wiredTiger' },
    ...(VERSION ? { binary: { version: VERSION } } : {}),
  });
  console.log(`[devdb] MongoDB is running at ${server.getUri()}`);
  console.log('[devdb] Leave this window open. Press Ctrl+C to stop. Data is kept in backend/.devdb');

  // Keep this program alive: when it exits, the database it started stops too.
  setInterval(() => {}, 60 * 60 * 1000);

  // Say clearly if the database ever becomes unreachable.
  let up = true;
  setInterval(() => {
    const sock = net.connect({ host: '127.0.0.1', port: PORT });
    const done = (ok) => {
      sock.destroy();
      if (ok !== up) console.log(ok ? '[devdb] Database is reachable again.' : '[devdb] WARNING: the database is not answering on port ' + PORT + '.');
      up = ok;
    };
    sock.setTimeout(2000, () => done(false));
    sock.on('connect', () => done(true));
    sock.on('error', () => done(false));
  }, 10000);

  const stop = async () => {
    await server.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => {
  console.error('[devdb] Could not start:', err.message);
  if (/EADDRINUSE|address already in use/i.test(err.message)) console.error('[devdb] Port is busy: MongoDB may already be running. Try npm run seed:demo.');
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/devDb.js
// PROJECT: Rotavo Motors
// =============================================================
