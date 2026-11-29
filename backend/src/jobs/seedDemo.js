// =============================================================
// FILE: backend/src/jobs/seedDemo.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One command that fills a LOCAL database with a realistic demo so
//   every screen can be tried:
//     - 1 administrator, 1 buyer
//     - 1 verified DEALER ("Demo Motors", page /dealers/demo-motors)
//       with 6 published cars
//     - 1 PRIVATE seller with 2 published cars and 1 draft
//     - 1 sample review of the dealer
//   Safe to re-run: existing accounts are kept (passwords unchanged),
//   and only the cars owned by the two demo sellers are replaced.
//   Refuses to run when NODE_ENV=production or when MONGODB_URI is a
//   remote cluster (mongodb+srv://) unless SEED_ALLOW_REMOTE=true.
//
//   Passwords: set SEED_PASSWORD to choose one shared password for the
//   demo accounts (10+ chars with upper, lower, digit, symbol);
//   otherwise a random one is created and printed ONCE. No password
//   is stored in this file.
//
//   Usage (from the backend folder):  npm run seed:demo
// =============================================================

'use strict';

const path = require('path');
const crypto = require('crypto');

require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const Vehicle = require('../models/Vehicle');
const Review = require('../models/Review');

const PASSWORD = process.env.SEED_PASSWORD || `${crypto.randomBytes(12).toString('base64url')}Aa1!`;

const ACCOUNTS = {
  admin: { name: 'Platform Admin', email: 'admin@rotavo.local', role: 'admin' },
  buyer: { name: 'Jane Wanjiru', email: 'buyer@rotavo.local', role: 'buyer' },
  dealer: { name: 'Demo Motors', email: 'dealer@rotavo.local', role: 'seller', verified: true },
  private: { name: 'Peter Otieno', email: 'seller@rotavo.local', role: 'seller' },
};

// Prices are stored in cents (KES 5,200,000 = 520000000), like the real API.
const DEALER_CARS = [
  { make: 'Toyota', model: 'Harrier', trim: 'Premium', year: 2021, priceAmount: 520000000, mileage: 45000, bodyType: 'suv', fuelType: 'petrol', transmission: 'automatic', city: 'Westlands', county: 'Nairobi', description: 'Locally used Toyota Harrier, full service history, accident-free.', features: ['Leather seats', 'Sunroof', 'Reverse camera'] },
  { make: 'Toyota', model: 'Land Cruiser Prado', trim: 'TX', year: 2022, priceAmount: 950000000, mileage: 28000, condition: 'certified', bodyType: 'suv', fuelType: 'diesel', transmission: 'automatic', city: 'Kilimani', county: 'Nairobi', description: 'Prado TX diesel, low mileage, inspected and certified.', features: ['Leather seats', '360 camera', 'Cruise control'] },
  { make: 'Subaru', model: 'Forester', trim: 'XT', year: 2019, priceAmount: 340000000, mileage: 78000, bodyType: 'suv', fuelType: 'petrol', transmission: 'automatic', city: 'Ruiru', county: 'Kiambu', description: 'Forester XT turbo, AWD, well serviced.', features: ['Turbo', 'AWD', 'Roof rails'] },
  { make: 'Mercedes-Benz', model: 'C200', trim: 'AMG Line', year: 2019, priceAmount: 490000000, mileage: 55000, bodyType: 'sedan', fuelType: 'petrol', transmission: 'automatic', city: 'Lavington', county: 'Nairobi', description: 'C200 AMG Line, elegant and well maintained.', features: ['Leather seats', 'Panoramic roof'] },
  { make: 'BMW', model: 'X3', trim: 'xDrive20d', year: 2020, priceAmount: 620000000, mileage: 48000, bodyType: 'suv', fuelType: 'diesel', transmission: 'automatic', city: 'Muthaiga', county: 'Nairobi', description: 'X3 xDrive20d diesel, AWD, loaded with options.', features: ['AWD', 'Heated seats', 'Sunroof'] },
  { make: 'Toyota', model: 'Hilux', trim: 'Double Cab', year: 2020, priceAmount: 620000000, mileage: 85000, bodyType: 'pickup', fuelType: 'diesel', transmission: 'manual', city: 'Nakuru', county: 'Nakuru', description: 'Hilux double cab 4WD diesel for work and family.', features: ['4WD', 'Bull bar', 'Tow hitch'] },
];

const PRIVATE_CARS = [
  { make: 'Mazda', model: 'Demio', trim: 'Skyactiv', year: 2018, priceAmount: 135000000, mileage: 92000, bodyType: 'hatchback', fuelType: 'petrol', transmission: 'automatic', city: 'Kasarani', county: 'Nairobi', description: 'Economical Demio, new tyres. First owner selling.', features: ['Bluetooth', 'Reverse camera'] },
  { make: 'Honda', model: 'Fit', trim: 'Hybrid', year: 2017, priceAmount: 115000000, mileage: 105000, bodyType: 'hatchback', fuelType: 'hybrid', transmission: 'automatic', city: 'Embakasi', county: 'Nairobi', description: 'Honda Fit hybrid, ideal for town driving.', features: ['Bluetooth'] },
  { make: 'Nissan', model: 'X-Trail', trim: 'Hybrid', year: 2020, priceAmount: 380000000, mileage: 62000, bodyType: 'suv', fuelType: 'hybrid', transmission: 'automatic', city: 'Karen', county: 'Nairobi', description: 'Draft example: not published yet.', features: ['Push start'], status: 'draft' },
];

function toVehicle(c, sellerId, i) {
  const status = c.status || 'published';
  return {
    seller: sellerId,
    make: c.make, model: c.model, trim: c.trim, year: c.year,
    priceAmount: c.priceAmount, priceCurrency: 'KES', negotiable: true,
    mileage: c.mileage, mileageUnit: 'km', condition: c.condition || 'used',
    bodyType: c.bodyType, fuelType: c.fuelType, transmission: c.transmission,
    location: { country: 'Kenya', county: c.county, city: c.city },
    description: c.description, features: c.features, images: [],
    status,
    publishedAt: status === 'published' ? new Date(Date.now() - i * 3600 * 1000) : undefined,
  };
}

async function ensureUser(a) {
  let user = await User.findOne({ email: a.email });
  let created = false;
  if (!user) {
    user = await User.create({
      name: a.name,
      email: a.email,
      passwordHash: PASSWORD, // hashed by the User model before saving
      role: a.role,
      verificationStatus: a.verified ? 'verified' : 'unverified',
      emailVerifiedAt: new Date(),
    });
    created = true;
  }
  return { user, created };
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('[seed] Refusing to run against production');
    process.exit(1);
  }
  if (/^mongodb\+srv:/i.test(process.env.MONGODB_URI || '') && process.env.SEED_ALLOW_REMOTE !== 'true') {
    console.error('[seed] MONGODB_URI is a remote cluster. Set SEED_ALLOW_REMOTE=true only if you are sure.');
    process.exit(1);
  }

  await connectDB();

  const made = {};
  for (const [k, a] of Object.entries(ACCOUNTS)) made[k] = await ensureUser(a);

  await SellerProfile.findOneAndUpdate(
    { user: made.dealer.user._id },
    { $set: { sellerType: 'dealer', businessName: 'Demo Motors Ltd', slug: 'demo-motors', about: 'Sample dealership used for local development. Nairobi-based, all cars inspected.', location: { country: 'Kenya', county: 'Nairobi', city: 'Westlands' }, publicEmail: ACCOUNTS.dealer.email, publicPhone: '+254700000000' } },
    { upsert: true, setDefaultsOnInsert: true }
  );
  await SellerProfile.findOneAndUpdate(
    { user: made.private.user._id },
    { $set: { sellerType: 'private', location: { country: 'Kenya', county: 'Nairobi', city: 'Kasarani' } } },
    { upsert: true, setDefaultsOnInsert: true }
  );

  const cleared = await Vehicle.deleteMany({ seller: { $in: [made.dealer.user._id, made.private.user._id] } });
  const docs = [
    ...DEALER_CARS.map((c, i) => toVehicle(c, made.dealer.user._id, i)),
    ...PRIVATE_CARS.map((c, i) => toVehicle(c, made.private.user._id, i + DEALER_CARS.length)),
  ];
  const inserted = await Vehicle.insertMany(docs);

  await Review.findOneAndUpdate(
    { seller: made.dealer.user._id, buyer: made.buyer.user._id },
    { $setOnInsert: { rating: 5, comment: 'Smooth viewing and honest answers about the car history.', verifiedBy: 'conversation', status: 'published' } },
    { upsert: true }
  );

  console.log(`[seed] Replaced ${cleared.deletedCount} demo cars with ${inserted.length}.`);
  console.log('[seed] Demo accounts:');
  for (const [k, a] of Object.entries(ACCOUNTS)) {
    console.log(`         ${k.padEnd(7)} ${a.email}${made[k].created ? '' : '  (already existed, password unchanged)'}`);
  }
  if (Object.values(made).some((m) => m.created)) {
    console.log(`[seed] Password for new accounts: ${PASSWORD}`);
    console.log('[seed] Save it now. It is not stored anywhere and will not be shown again.');
  }
  console.log('[seed] Dealer page: /dealers/demo-motors');

  await disconnectDB();
}

main().then(() => process.exit(0)).catch(async (err) => {
  console.error('[seed] Failed:', err.message);
  try { await disconnectDB(); } catch { /* ignore */ }
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/src/jobs/seedDemo.js
// PROJECT: Rotavo Motors
// =============================================================
