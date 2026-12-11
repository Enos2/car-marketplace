// =============================================================
// FILE: backend/src/controllers/seoController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public search-engine endpoints, mounted at /api/seo.
//     GET /api/seo/sitemap.xml    published listings, dealer pages, one
//                                 /cars/<make> page per make that has a
//                                 published listing, and the main pages
//     GET /api/seo/robots.txt     crawler rules
//     GET /api/seo/vehicles/:id   title, description, canonical URL and
//                                 JSON-LD for one published listing
//   The sitemap is cached in memory for 10 minutes so crawlers cannot
//   turn it into a database load.
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const SellerProfile = require('../models/SellerProfile');
const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const seo = require('../services/seoService');

const CACHE_MS = 10 * 60 * 1000;
const MAX_LISTINGS = 5000;
const MAX_MAKES = 200;
const STATIC_PAGES = [
  { path: '/', changefreq: 'daily', priority: 1 },
  { path: '/vehicles', changefreq: 'hourly', priority: 0.9 },
];

let cache = { at: 0, xml: '' };

function siteBase() {
  return String((env.CLIENT_ORIGINS && env.CLIENT_ORIGINS[0]) || '').replace(/\/+$/, '');
}

const sitemap = asyncHandler(async (req, res) => {
  if (!cache.xml || Date.now() - cache.at > CACHE_MS) {
    const vehicles = await Vehicle.find({ status: 'published' })
      .sort({ publishedAt: -1 })
      .limit(MAX_LISTINGS)
      .select('_id updatedAt publishedAt')
      .lean();
    const dealers = await SellerProfile.find({ slug: { $exists: true, $ne: null } }).select('slug updatedAt').limit(2000).lean();
    // One landing page per make that has at least one published listing.
    const makes = await Vehicle.distinct('make', { status: 'published' });
    const makeSlugs = [...new Set((makes || []).map(seo.makeSlug).filter(Boolean))].slice(0, MAX_MAKES);
    const entries = [
      ...STATIC_PAGES,
      ...makeSlugs.map((slug) => ({ path: `/cars/${slug}`, changefreq: 'daily', priority: 0.8 })),
      ...dealers.map((d) => ({ path: `/dealers/${d.slug}`, lastmod: d.updatedAt, changefreq: 'weekly', priority: 0.6 })),
      ...vehicles.map((v) => ({
        path: `/vehicles/${v._id}`,
        lastmod: v.updatedAt || v.publishedAt,
        changefreq: 'weekly',
        priority: 0.7,
      })),
    ];
    cache = { at: Date.now(), xml: seo.buildSitemap(entries, siteBase()) };
  }
  res.set('Content-Type', 'application/xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=600');
  res.send(cache.xml);
});

const robots = (req, res) => {
  res.set('Content-Type', 'text/plain; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.send(seo.buildRobotsTxt(`${siteBase()}/sitemap.xml`));
};

const vehicleSeo = asyncHandler(async (req, res) => {
  const v = await Vehicle.findOne({ _id: req.params.id, status: 'published' })
    .select('make model trim year priceAmount priceCurrency mileage mileageUnit condition bodyType fuelType transmission location description images.url')
    .lean();
  if (!v) throw ApiError.notFound('Listing not found');
  const data = seo.vehicleSeo(v, siteBase());
  res.set('Cache-Control', 'public, max-age=300');
  // jsonLdScript is ready to place inside <script type="application/ld+json">
  res.json({ data: { ...data, jsonLdScript: seo.safeJsonLd(data.jsonLd) } });
});

/** Test helper: forget the cached sitemap. */
function _resetCache() {
  cache = { at: 0, xml: '' };
}

module.exports = { sitemap, robots, vehicleSeo, _resetCache };

// =============================================================
// END OF FILE: backend/src/controllers/seoController.js
// PROJECT: Rotavo Motors
// =============================================================