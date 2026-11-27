// =============================================================
// FILE: backend/tests/helpers/testEnv.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Sets safe fake environment variables so the app and its
//   modules can be loaded in tests without a real database or real
//   secrets. Require this file FIRST in every test that loads app code.
// =============================================================

'use strict';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/rotavo-test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef0123456789';
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789';
process.env.CLIENT_URL = 'https://rotavo-motors.web.app,http://localhost:5173';
process.env.STORAGE_DRIVER = 'local';

// =============================================================
// END OF FILE: backend/tests/helpers/testEnv.js
// =============================================================
