import './env.js';
import { parseAdminUids } from './admin.js';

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
    // The router's own cap (100) answered a longer name with a bare 414, outside the { success }
    // envelope, where the schemas allow 200 characters. 600 holds 200 percent-encoded, so the
    // schema decides, with a 400 that says so.
    routerOptions: { maxParamLength: 600 },
    host: process.env.HOST || '0.0.0.0',
    // On Cloud Run every request arrives from Google's front end, so without this
    // request.ip is the proxy's address and the rate limits bucket everyone together.
    // Trust the immediate peer and nothing behind it, not `true`: the front end appends
    // the address it saw to X-Forwarded-For, after whatever the client wrote there, and
    // `true` takes the left-most entry, which let any client choose its own bucket. Not
    // the hop count `1` either: Fastify 5.12 treats a number as "trust nothing", which
    // is the shared bucket again. On Cloud Run the immediate peer is always the front end.
    trustProxy: (address, hop) => hop === 0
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
  },
  // The site administrator's Firebase UIDs (src/config/admin.js); empty means nobody.
  admin: {
    uids: parseAdminUids(process.env.ADMIN_UIDS)
  },
  photos: {
    // The Firebase Storage bucket of the box photos. Unset means no photos: the lists are empty
    // and a write answers 501, as chat does with no agent.
    bucket: process.env.PHOTOS_BUCKET || null,
    // Photos sent for review (docs/audit/2026-11-14-photo-contributions-plan.md). dailyMax is per
    // account per rolling day, counted in medguard.photo_submissions because the API scales to zero;
    // rateMax is a burst limit a minute, keyed on the token, in memory. blockedDomains are email
    // domains that never send, whatever their row says: the shared demo login's. Set empty, none.
    dailyMax: Number(process.env.PHOTO_DAILY_MAX || 10),
    rateMax: Number(process.env.PHOTO_RATE_MAX || 5),
    blockedDomains: (process.env.PHOTO_BLOCKED_DOMAINS ?? 'medguard.demo')
      .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean)
  },
  chat: {
    // Two different limits, because they defend against two different things. dailyMax
    // is the money: every chat turn is a billed model call, so it is counted per account
    // and per UTC day in medguard.chat_usage and survives a restart. rateMax is the
    // burst: it stops a looping client, lives in memory, and resets whenever the
    // instance does — which is fine, because that is not the limit protecting the bill.
    dailyMax: Number(process.env.CHAT_DAILY_MAX || 30),
    rateMax: Number(process.env.CHAT_RATE_MAX || 12)
  }
};
