// =============================================================
// FILE: backend/src/controllers/auctionController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Auction list, detail, create, bid, and cancel for Rotavo Motors.
//
// Rules enforced server-side:
//   - Only the vehicle owner can create an auction, and only for a
//     published vehicle that has no other open auction.
//   - Bids must be at least (current bid + minimum increment), or the
//     starting bid when there are no bids yet.
//   - Sellers cannot bid on their own auctions.
//   - Bids are only accepted while the auction is live and inside its
//     start/end window.
//   - Anti-sniping: a bid in the last N seconds extends the end time
//     (limited number of times; see AUCTION_* settings).
//
// Concurrency (why two simultaneous bids cannot both win):
//   A bid is accepted by ONE conditional findOneAndUpdate on the
//   auction document. The database applies the price check and the
//   update as a single atomic step, so when two bidders race with
//   the same amount, exactly one update matches and the other gets a
//   "you were outbid" response. No read-then-write gap exists.
//
// Privacy:
//   Public bid history shows masked bidder names. The reserve price
//   is visible only to the seller and administrators. Auctions that
//   are not live/ended/settled are visible only to their seller and
//   administrators. The photos of the car never include the fraud
//   fingerprints (sha256, phash) or the internal storage key.
// =============================================================

'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const Auction = require('../models/Auction');
const Bid = require('../models/Bid');
const Vehicle = require('../models/Vehicle');
const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { notify } = require('../services/notificationService');

const PUBLIC_STATUSES = ['live', 'ended', 'settled'];
const MIN_DURATION_MS = 60 * 60 * 1000; // 1 hour
const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_MINOR = 1_000_000_000_000; // sanity ceiling for any money field

function hashIp(ip) {
  return crypto.createHash('sha256').update(String(ip || '')).digest('hex').slice(0, 32);
}

function maskName(name) {
  const first = String(name || '').trim().charAt(0);
  return first ? `${first.toUpperCase()}***` : 'Bidder';
}

function isMoney(n) {
  return Number.isSafeInteger(n) && n >= 0 && n <= MAX_MINOR;
}

/** The car's photos without fraud fingerprints and the internal storage key. */
function publicVehicle(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.images)) return v;
  return {
    ...v,
    images: v.images.map((img) => {
      const { sha256, phash, storageKey, ...rest } = img; // eslint-disable-line no-unused-vars
      return rest;
    }),
  };
}

function serialize(a) {
  return {
    _id: a._id,
    title: a.title,
    currency: a.currency,
    startingBidMinor: a.startingBidMinor,
    minIncrementMinor: a.minIncrementMinor,
    buyNowMinor: a.buyNowMinor,
    currentBidMinor: a.currentBidMinor,
    bidCount: a.bidCount,
    status: a.status,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    vehicle: publicVehicle(a.vehicle),
    seller: a.seller,
  };
}

/** Smallest bid the auction will accept right now. */
function minimumNextBid(a) {
  return a.bidCount > 0 ? a.currentBidMinor + a.minIncrementMinor : a.startingBidMinor;
}

function canSeeAll(req, auction) {
  if (!req.userId) return false;
  const sellerId = auction.seller && auction.seller._id ? auction.seller._id : auction.seller;
  return String(req.userId) === String(sellerId) || (req.user && req.user.role === 'admin');
}

// ---- public read -------------------------------------------
const listAuctions = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);

  // Only public states can be listed, whatever the query asks for.
  const requested = Array.isArray(req.query.status) ? req.query.status[0] : req.query.status;
  const filter = {
    status: PUBLIC_STATUSES.includes(requested) ? requested : { $in: ['live', 'ended'] },
  };

  const [items, total] = await Promise.all([
    Auction.find(filter)
      .sort({ endsAt: 1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('vehicle', 'make model year images bodyType mileage mileageUnit')
      .populate('seller', 'name')
      .lean(),
    Auction.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items.map(serialize), total, p));
});

const getAuction = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const a = await Auction.findById(id)
    .populate('vehicle', 'make model year images bodyType mileage mileageUnit fuelType transmission location')
    .populate('seller', 'name')
    .lean();
  if (!a) throw ApiError.notFound('Auction not found');

  const privileged = canSeeAll(req, a);
  if (!PUBLIC_STATUSES.includes(a.status) && !privileged) {
    throw ApiError.notFound('Auction not found');
  }

  const bids = await Bid.find({ auction: a._id })
    .sort({ amountMinor: -1, createdAt: -1 })
    .limit(20)
    .populate('bidder', 'name')
    .lean();

  const out = serialize(a);
  out.description = a.description;
  out.minimumNextBidMinor = minimumNextBid(a);
  out.bids = bids.map((b) => ({
    _id: b._id,
    amountMinor: b.amountMinor,
    createdAt: b.createdAt,
    bidderName: maskName(b.bidder && b.bidder.name),
    isMine: !!req.userId && !!b.bidder && String(b.bidder._id) === String(req.userId),
    isWinning: b.amountMinor === a.currentBidMinor,
  }));
  out.iAmLeading =
    !!req.userId && !!a.currentBidder && String(a.currentBidder) === String(req.userId);

  if (privileged) out.reserveMinor = a.reserveMinor;
  res.json({ data: out });
});

// ---- seller create -----------------------------------------
const createAuction = asyncHandler(async (req, res) => {
  const {
    vehicleId,
    title,
    description,
    currency,
    startingBidMinor,
    reserveMinor,
    minIncrementMinor,
    buyNowMinor,
    startsAt,
    endsAt,
  } = req.body;

  if (!mongoose.Types.ObjectId.isValid(vehicleId)) throw ApiError.badRequest('Invalid vehicleId');
  if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 200) {
    throw ApiError.badRequest('Title must be 3 to 200 characters');
  }
  if (description !== undefined && (typeof description !== 'string' || description.length > 4000)) {
    throw ApiError.badRequest('Description is too long');
  }
  const cur = currency || 'KES';
  if (!['KES', 'USD'].includes(cur)) throw ApiError.badRequest('Currency must be KES or USD');

  const starting = Number(startingBidMinor);
  const reserve = Number(reserveMinor ?? startingBidMinor);
  const increment = Number(minIncrementMinor ?? 1_000_000);
  const buyNow = buyNowMinor ? Number(buyNowMinor) : undefined;

  if (![starting, reserve, increment].every(isMoney) || increment < 1) {
    throw ApiError.badRequest('Prices must be whole numbers (minor units)');
  }
  if (reserve < starting) throw ApiError.badRequest('Reserve cannot be below the starting bid');
  if (buyNow !== undefined && (!isMoney(buyNow) || buyNow <= starting)) {
    throw ApiError.badRequest('Buy-now price must be above the starting bid');
  }

  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw ApiError.badRequest('Invalid start or end date');
  }
  if (end <= start) throw ApiError.badRequest('End must be after start');
  if (end.getTime() - start.getTime() < MIN_DURATION_MS) {
    throw ApiError.badRequest('An auction must run for at least 1 hour');
  }
  if (end.getTime() - start.getTime() > MAX_DURATION_MS) {
    throw ApiError.badRequest('An auction can run for at most 30 days');
  }
  if (end.getTime() <= Date.now()) throw ApiError.badRequest('End time must be in the future');

  const vehicle = await Vehicle.findById(vehicleId).select('seller status');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (String(vehicle.seller) !== String(req.userId)) {
    throw ApiError.forbidden('You can only auction your own vehicles');
  }
  if (vehicle.status !== 'published') {
    throw ApiError.badRequest('Publish the vehicle before auctioning it');
  }

  const open = await Auction.exists({
    vehicle: vehicle._id,
    status: { $in: ['pending', 'live'] },
  });
  if (open) throw ApiError.conflict('This vehicle already has an auction awaiting review or running');

  const auction = await Auction.create({
    seller: req.userId,
    vehicle: vehicle._id,
    title: title.trim(),
    description: description || '',
    currency: cur,
    startingBidMinor: starting,
    reserveMinor: reserve,
    minIncrementMinor: increment,
    buyNowMinor: buyNow,
    startsAt: start,
    endsAt: end,
    status: 'pending',
  });

  res.status(201).json({ data: serialize(auction) });
});

// ---- place a bid ------------------------------------------
const placeBid = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const bidAmount = Number(req.body && req.body.amountMinor);
  if (!isMoney(bidAmount) || bidAmount <= 0) {
    throw ApiError.badRequest('Invalid bid amount');
  }

  const now = new Date();
  const bidderId = new mongoose.Types.ObjectId(String(req.userId));

  // 1. Record the attempt first (not winning yet). If the atomic step
  //    below rejects it, the record is removed again.
  const bid = await Bid.create({
    auction: id,
    bidder: bidderId,
    amountMinor: bidAmount,
    isWinning: false,
    meta: {
      ipHash: hashIp(req.ip),
      userAgent: (req.get('user-agent') || '').slice(0, 500),
    },
  });

  // 2. The atomic step. Everything that must be true for the bid to
  //    count is inside the filter, so the database decides.
  const windowMs = env.AUCTION_ANTI_SNIPE_WINDOW_SECONDS * 1000;
  const extendMs = env.AUCTION_EXTENSION_SECONDS * 1000;
  const shouldExtend = {
    $and: [
      { $lte: [{ $subtract: ['$endsAt', now] }, windowMs] },
      { $lt: ['$extensionCount', env.AUCTION_MAX_EXTENSIONS] },
    ],
  };

  let before;
  try {
    before = await Auction.findOneAndUpdate(
      {
        _id: id,
        status: 'live',
        startsAt: { $lte: now },
        endsAt: { $gt: now },
        seller: { $ne: bidderId },
        $expr: {
          $gte: [
            bidAmount,
            {
              $cond: [
                { $gt: ['$bidCount', 0] },
                { $add: ['$currentBidMinor', '$minIncrementMinor'] },
                '$startingBidMinor',
              ],
            },
          ],
        },
      },
      [
        {
          $set: {
            currentBidMinor: bidAmount,
            currentBidder: bidderId,
            bidCount: { $add: ['$bidCount', 1] },
            endsAt: { $cond: [shouldExtend, { $add: ['$endsAt', extendMs] }, '$endsAt'] },
            extensionCount: {
              $cond: [shouldExtend, { $add: ['$extensionCount', 1] }, '$extensionCount'],
            },
          },
        },
      ],
      { new: false, updatePipeline: true }
    );
  } catch (err) {
    await Bid.deleteOne({ _id: bid._id }).catch(() => {});
    throw err;
  }

  // 3. Rejected: work out the honest reason for the bidder.
  if (!before) {
    await Bid.deleteOne({ _id: bid._id }).catch(() => {});

    const a = await Auction.findById(id).lean();
    if (!a) throw ApiError.notFound('Auction not found');
    if (String(a.seller) === String(req.userId)) {
      throw ApiError.forbidden('You cannot bid on your own auction');
    }
    if (a.status !== 'live') throw ApiError.badRequest('Auction is not live');
    if (now < a.startsAt) throw ApiError.badRequest('Auction has not started yet');
    if (now >= a.endsAt) throw ApiError.badRequest('Auction has ended');

    throw ApiError.conflict(
      `Bid too low or you were just outbid. The minimum bid is now ${minimumNextBid(a)}`
    ).withCode('BID_TOO_LOW');
  }

  // 4. Accepted: mark this bid as the leader and demote lower ones.
  await Bid.updateOne({ _id: bid._id }, { $set: { isWinning: true } });
  await Bid.updateMany(
    { auction: id, _id: { $ne: bid._id }, isWinning: true, amountMinor: { $lt: bidAmount } },
    { $set: { isWinning: false } }
  );

  const extended =
    before.endsAt.getTime() - now.getTime() <= windowMs &&
    (before.extensionCount || 0) < env.AUCTION_MAX_EXTENSIONS;

  // 5. Tell the person who was just outbid (best effort).
  if (before.bidCount > 0 && before.currentBidder && String(before.currentBidder) !== String(req.userId)) {
    notify(before.currentBidder, {
      type: 'auction.outbid',
      title: 'You have been outbid',
      body: `Someone placed a higher bid on "${before.title}".`,
      link: `/auctions/${id}`,
    });
  }

  logger.info('Bid accepted', { auctionId: String(id), bidId: String(bid._id), extended });

  res.status(201).json({
    data: {
      _id: bid._id,
      amountMinor: bidAmount,
      endsAt: extended
        ? new Date(before.endsAt.getTime() + env.AUCTION_EXTENSION_SECONDS * 1000)
        : before.endsAt,
      extended,
    },
  });
});

// ---- seller's own auctions --------------------------------
const listMyAuctions = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = { seller: req.userId };
  const [items, total] = await Promise.all([
    Auction.find(filter)
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('vehicle', 'make model year images')
      .lean(),
    Auction.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items.map(serialize), total, p));
});

// ---- seller cancel ----------------------------------------
const cancelMyAuction = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const auction = await Auction.findById(id);
  if (!auction) throw ApiError.notFound('Auction not found');
  if (String(auction.seller) !== String(req.userId)) {
    throw ApiError.forbidden('Not your auction');
  }
  if (!['draft', 'pending'].includes(auction.status)) {
    // Once bidding has opened, only an administrator can cancel, so a
    // seller cannot walk away after seeing the bids.
    throw ApiError.badRequest(
      'This auction is already open to bidders. Contact support to cancel it.'
    );
  }

  auction.status = 'cancelled';
  await auction.save();
  res.json({ data: serialize(auction) });
});

module.exports = {
  listAuctions,
  getAuction,
  createAuction,
  placeBid,
  listMyAuctions,
  cancelMyAuction,
  _internal: { serialize, publicVehicle },
};

// =============================================================
// END OF FILE: backend/src/controllers/auctionController.js
// PROJECT: Rotavo Motors
// =============================================================