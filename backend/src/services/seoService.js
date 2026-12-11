// =============================================================
// FILE: backend/src/services/seoService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Search-engine helpers. Pure functions, no database.
//     - escapeXml / buildSitemap: sitemap.xml text
//     - buildRobotsTxt: robots.txt text pointing at the sitemap
//     - vehicleSeo: page title, description, and schema.org JSON-LD
//       for one listing
//     - safeJsonLd: JSON that is safe to place inside a <script> tag
//     - makeSlug: the address part for a make landing page (/cars/<slug>)
//
//   Only PUBLISHED listings are ever passed in by the controller, and
//   only public fields are used here (no seller contact details, no
//   fraud flags, no storage keys).
// =============================================================

'use strict';

const MAX_SITEMAP_URLS = 50000; // the limit in the sitemap standard

const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

function escapeXml(value) {
  return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, (c) => XML_ESCAPES[c]);
}

function trimSlash(s) {
  return String(s || '').replace(/\/+$/, '');
}

/**
 * @param {Array<{path:string, lastmod?:(Date|string), changefreq?:string, priority?:number}>} entries
 * @param {string} baseUrl site origin, for example https://rotavo-motors.web.app
 */
function buildSitemap(entries, baseUrl) {
  const base = trimSlash(baseUrl);
  const list = (Array.isArray(entries) ? entries : []).slice(0, MAX_SITEMAP_URLS);
  const rows = list.map((e) => {
    const path = String(e.path || '/').startsWith('/') ? String(e.path || '/') : `/${e.path}`;
    const parts = [`<loc>${escapeXml(base + path)}</loc>`];
    const d = e.lastmod ? new Date(e.lastmod) : null;
    if (d && !Number.isNaN(d.getTime())) parts.push(`<lastmod>${d.toISOString()}</lastmod>`);
    if (e.changefreq) parts.push(`<changefreq>${escapeXml(e.changefreq)}</changefreq>`);
    if (typeof e.priority === 'number') parts.push(`<priority>${Math.min(1, Math.max(0, e.priority)).toFixed(1)}</priority>`);
    return `  <url>${parts.join('')}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}

/** Keep private areas out of search results and point crawlers at the sitemap. */
function buildRobotsTxt(sitemapUrl) {
  return [
    'User-agent: *',
    'Disallow: /admin',
    'Disallow: /dashboard',
    'Disallow: /account',
    'Disallow: /api/',
    'Allow: /',
    '',
    `Sitemap: ${sitemapUrl}`,
    '',
  ].join('\n');
}

/** JSON for a <script type="application/ld+json"> tag: "<" cannot close the tag early. */
function safeJsonLd(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function cleanText(s, max) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

const FUEL = { petrol: 'Petrol', diesel: 'Diesel', electric: 'Electric', hybrid: 'Hybrid' };

/**
 * @param {object} v public listing (plain object)
 * @param {string} baseUrl
 */
function vehicleSeo(v, baseUrl) {
  const base = trimSlash(baseUrl);
  const url = `${base}/vehicles/${v._id}`;
  const name = [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ');
  const price = Number(v.priceAmount || 0).toLocaleString('en-US');
  const place = [v.location && v.location.city, v.location && v.location.county].filter(Boolean).join(', ');
  const km = v.mileageUnit === 'mi' ? 'mi' : 'km';

  const title = cleanText(`${name} for sale${place ? ` in ${place}` : ''} | Rotavo Motors`, 70);
  const description = cleanText(
    `${name}, ${v.condition || 'used'}, ${Number(v.mileage || 0).toLocaleString('en-US')} ${km}, ${v.currency || v.priceCurrency || ''} ${price}. ${v.description || ''}`,
    160
  );

  const images = (Array.isArray(v.images) ? v.images : [])
    .map((i) => i && i.url)
    .filter((u) => typeof u === 'string' && /^https?:\/\//.test(u))
    .slice(0, 5);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Car',
    name,
    url,
    brand: { '@type': 'Brand', name: v.make },
    model: v.model,
    vehicleModelDate: String(v.year),
    mileageFromOdometer: { '@type': 'QuantitativeValue', value: Number(v.mileage || 0), unitCode: km === 'mi' ? 'SMI' : 'KMT' },
    fuelType: FUEL[v.fuelType] || v.fuelType,
    vehicleTransmission: v.transmission,
    bodyType: v.bodyType,
    itemCondition: v.condition === 'new' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition',
    description,
    offers: {
      '@type': 'Offer',
      price: Number(v.priceAmount || 0),
      priceCurrency: v.priceCurrency,
      availability: 'https://schema.org/InStock',
      url,
    },
  };
  if (images.length) jsonLd.image = images;
  for (const k of Object.keys(jsonLd)) if (jsonLd[k] === undefined || jsonLd[k] === '') delete jsonLd[k];

  return { title, description, canonical: url, image: images[0] || null, jsonLd };
}

/**
 * Address part of a make landing page: "Land Rover" -> "land-rover".
 * Returns '' for anything that is not a plain make name (so it never reaches the sitemap).
 */
function makeSlug(make) {
  const text = String(make === undefined || make === null ? '' : make).trim().toLowerCase();
  if (!text || text.length > 40 || !/^[a-z0-9][a-z0-9 .&-]*$/.test(text)) return '';
  const slug = text.replace(/[\s.&]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return slug;
}

module.exports = { MAX_SITEMAP_URLS, escapeXml, buildSitemap, buildRobotsTxt, safeJsonLd, vehicleSeo, makeSlug };

// =============================================================
// END OF FILE: backend/src/services/seoService.js
// PROJECT: Rotavo Motors
// =============================================================