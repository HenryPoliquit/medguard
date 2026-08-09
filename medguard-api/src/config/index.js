import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

// CORS: an explicit allowlist is required in production; '*' is a dev-only default.
// Fail fast rather than silently allowing any origin on a deployed clinical API.
if (isProd && !process.env.CORS_ORIGIN) {
  throw new Error('CORS_ORIGIN must be set in production (refusing to default to "*").');
}

export default {
  isProd,
  server: {
    port: process.env.PORT || 3000,
    host: process.env.HOST || '0.0.0.0'
  },
  cors: {
    // Comma-separated list, or '*' for any origin (dev only).
    origin: process.env.CORS_ORIGIN || '*'
  },
  agent: {
    // The medguard-agent service POST /api/chat proxies to. Unset means the enquiry
    // layer is not deployed, and the route says so with a 501 rather than pretending.
    url: process.env.MEDGUARD_AGENT_URL || null,
    timeoutMs: Number(process.env.MEDGUARD_AGENT_TIMEOUT_MS || 60000)
  }
};
