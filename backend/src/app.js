// =============================================================
// FILE: backend/src/app.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rotavo Motors API entry point. Loads the project-root
//   environment file, then builds the Express app with the full
//   security stack in this order:
//
//     0. Request ID (X-Request-Id) and one access-log line per request
//     1. Helmet security headers (strict API CSP, HSTS in production)
//     2. CORS allow-list (exact origins from CLIENT_URL, never "*")
//     3. Body parsers with small size limits, cookie parser
//     4. Global rate limit (runs before any database lookup)
//     5. Input sanitiser (strips $ and . keys from bodies/params)
//     6. "no-store" cache headers on every API response
//     7. The payment provider's result URL (no CSRF token possible; it is
//        protected by a secret in the URL, see routes/paymentRoutes.js),
//        then CSRF protection (Origin check + signed double-submit token)
//     8. attachUser (verifies the access cookie)
//     9. API routes, 404, and the central error handler
//
//   Slow-connection limits (utils/serverTimeouts.js) are set on the HTTP
//   server, and an uncaught exception is logged (name and message only)
//   before the process exits so the host restarts it cleanly.
//
//   The app is exported without listening, so tests can mount it.
//   The HTTP server, database connection, background jobs and
//   graceful shutdown only start when this file is run directly
//   (node src/app.js or npm start).
// =============================================================

'use strict';

const path = require('path');

// Load the .env file from the project root, not backend/.
require('dotenv').config({
  path: path.resolve(__dirname, '../../.env'),
});

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const apiRoutes = require('./routes');
const { webhookRouter: paymentWebhookRouter } = require('./routes/paymentRoutes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const { attachUser } = require('./middleware/auth');
const { csrfProtection } = require('./middleware/csrf');
const { sanitizeBody } = require('./middleware/validate');
const requestContext = require('./middleware/requestContext');
const logger = require('./utils/logger');
const { applyServerTimeouts } = require('./utils/serverTimeouts');
const viewingSweepCron = require('./jobs/viewingSweepCron');
const auctionSweepCron = require('./jobs/auctionSweepCron');
const { makeStore } = require('./middleware/rateLimitStore');
const listingExpiryCron = require('./jobs/listingExpiryCron');
const offerExpiryCron = require('./jobs/offerExpiryCron');
const promotionExpiryCron = require('./jobs/promotionExpiryCron');
const sellerDigestCron = require('./jobs/sellerDigestCron');
const buyerDigestCron = require('./jobs/buyerDigestCron');
const adminDigestCron = require('./jobs/adminDigestCron');
const { UPLOAD_ROOT } = require('./services/imageService');

const app = express();

app.disable('x-powered-by');

// Behind a hosting proxy (Render, Cloud Run, etc.) the real client IP
// is in X-Forwarded-For. Without this, every user shares one rate limit.
if (env.isProd) {
  app.set('trust proxy', 1);
}

// ---- 0. Request ID and access log -----------------------------
app.use(requestContext);

// ---- 1. Security headers --------------------------------------
// This server only returns JSON and image files, so the CSP is
// deliberately locked down: nothing may run, frame, or load from here.
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // photos are shown on the web app's origin
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'none'"],
        'img-src': ["'self'"],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'none'"],
        'form-action': ["'none'"],
      },
    },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: env.isProd ? { maxAge: 31536000, includeSubDomains: true, preload: false } : false,
  })
);

app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

// ---- 2. CORS ---------------------------------------------------
app.use(
  cors({
    origin(origin, callback) {
      // No Origin header: same-site navigation or a non-browser client.
      if (!origin) return callback(null, true);
      return callback(null, env.CLIENT_ORIGINS.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    exposedHeaders: ['RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After', 'X-Request-Id'],
    maxAge: 600,
  })
);

// ---- 3. Parsers ------------------------------------------------
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser(env.SESSION_SECRET));

// ---- 4. Global rate limit -------------------------------------
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
    store: makeStore('global'),
    passOnStoreError: true,
    skip: (req) => req.path === '/api/health' || req.path === '/api/ready',
  })
);

// ---- 5. Sanitise input ----------------------------------------
app.use(sanitizeBody);

// ---- 6. Never cache API responses -----------------------------
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// ---- 7. CSRF ---------------------------------------------------
// Applies to POST/PUT/PATCH/DELETE only. Browsers fetch a token from
// GET /api/auth/csrf and send it back in the X-CSRF-Token header.
// The payment provider's result URL is mounted BEFORE this check, because
// Safaricom cannot send a CSRF token. It is protected by the secret token in
// its URL, an amount check and a confirmation call (services/paymentService.js).
app.use('/api/payments/webhook', paymentWebhookRouter);
app.use('/api', csrfProtection);

// ---- 8. Who is calling? ---------------------------------------
app.use(attachUser);

// ---- Uploaded photos (local storage driver only) --------------
// With STORAGE_DRIVER=s3 photos are served from the bucket/CDN instead.
if (env.STORAGE_DRIVER === 'local') {
  app.use(
    '/uploads',
    express.static(UPLOAD_ROOT, {
      maxAge: '7d',
      index: false,
      dotfiles: 'deny',
      redirect: false,
      fallthrough: false,
      setHeaders(res) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      },
    })
  );
}

// ---- 9. Routes -------------------------------------------------
app.use('/api', apiRoutes);
app.use(notFound);
app.use(errorHandler);

// ---------------------------------------------------------------
async function start() {
  await connectDB();

  const server = app.listen(env.PORT, () => {
    logger.info('Rotavo Motors API listening', {
      port: env.PORT,
      env: env.NODE_ENV,
    });
  });
  applyServerTimeouts(server); // slow-connection limits, see utils/serverTimeouts.js

  viewingSweepCron.start();
  auctionSweepCron.start();
  listingExpiryCron.start();
  offerExpiryCron.start();
  promotionExpiryCron.start();
  sellerDigestCron.start();
  buyerDigestCron.start();
  adminDigestCron.start();

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down', { signal });

    viewingSweepCron.stop();
    auctionSweepCron.stop();
    listingExpiryCron.stop();
    offerExpiryCron.stop();
    promotionExpiryCron.stop();
    sellerDigestCron.stop();
    buyerDigestCron.stop();
    adminDigestCron.stop();

    // Do not hang forever if a connection refuses to close.
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();

    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  // An error nobody caught leaves the program in an unknown state. Record only its name and
  // message (never page or user data), then exit so the host starts a clean copy.
  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception; exiting so the host restarts the server', {
      name: err && err.name,
      message: err && err.message,
    });
    setTimeout(() => process.exit(1), 200).unref();
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', {
      message: reason && reason.message ? reason.message : String(reason),
    });
  });
}

if (require.main === module) {
  start();
}

module.exports = app;

// =============================================================
// END OF FILE: backend/src/app.js
// PROJECT: Rotavo Motors
// =============================================================