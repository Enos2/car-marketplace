// =============================================================
// FILE: backend/scripts/clearImages.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One-off development tool for Rotavo Motors: removes the images
//   array from every vehicle. Used to wipe mismatched demo photos
//   before real ones exist.
//
//   DESTRUCTIVE. It refuses to run when NODE_ENV=production or when
//   MONGODB_URI is a remote cluster (mongodb+srv://), unless you set
//   SEED_ALLOW_REMOTE=true on purpose. It does not delete the image
//   files from storage, only the database references.
//
// Usage:
//   cd backend
//   node scripts/clearImages.js
// =============================================================

'use strict';

const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { connectDB, disconnectDB } = require('../src/config/db');
const Vehicle = require('../src/models/Vehicle');

(async () => {
  try {
    if (process.env.NODE_ENV === 'production') {
      console.error('Refusing to run against production');
      process.exit(1);
    }
    if (/^mongodb\+srv:/i.test(process.env.MONGODB_URI || '') && process.env.SEED_ALLOW_REMOTE !== 'true') {
      console.error('MONGODB_URI is a remote cluster. Set SEED_ALLOW_REMOTE=true only if you are sure.');
      process.exit(1);
    }

    await connectDB();
    const r = await Vehicle.updateMany({}, { $set: { images: [] } });
    console.log(`Cleared images from ${r.modifiedCount} vehicles`);
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('Failed:', err.message);
    await disconnectDB();
    process.exit(1);
  }
})();

// =============================================================
// END OF FILE: backend/scripts/clearImages.js
// =============================================================
