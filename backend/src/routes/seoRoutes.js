// =============================================================
// FILE: backend/src/routes/seoRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public search-engine routes, mounted at /api/seo. Read-only,
//   no sign-in needed.
// =============================================================

'use strict';

const express = require('express');
const { param } = require('express-validator');
const { sitemap, robots, vehicleSeo } = require('../controllers/seoController');
const validate = require('../middleware/validate');

const router = express.Router();

router.get('/sitemap.xml', sitemap);
router.get('/robots.txt', robots);
router.get('/vehicles/:id', [param('id').isMongoId()], validate, vehicleSeo);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/seoRoutes.js
// =============================================================
