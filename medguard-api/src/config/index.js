require('dotenv').config();

const isProd = process.env.NODE_ENV === 'production';

// CORS: an explicit allowlist is required in production; '*' is a dev-only default.
// Fail fast rather than silently allowing any origin on a deployed clinical API.
if (isProd && !process.env.CORS_ORIGIN) {
  throw new Error('CORS_ORIGIN must be set in production (refusing to default to "*").');
}

module.exports = {
  isProd,
  server: {
    port: process.env.PORT || 3000,
    host: process.env.HOST || '0.0.0.0'
  },
  cors: {
    // Comma-separated list, or '*' for any origin (dev only).
    origin: process.env.CORS_ORIGIN || '*'
  }
};
