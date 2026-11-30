import './env.js';
import { parseAdminUids } from './admin.js';

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.CORS_ORIGIN) {
  throw new Error('CORS_ORIGIN must be set in production (refusing to default to "*").');
}

export default {
  isProd,
  server: {
    port: process.env.PORT || 3000,
    // The router's default (100) answered a long name with a bare 414; 600 lets the schema answer
    // with a 400.
    routerOptions: { maxParamLength: 600 },
    host: process.env.HOST || '0.0.0.0',
    // Trust only the immediate peer (Cloud Run's front end): `true` lets a client pick its own
    // rate-limit bucket, and `1` trusts nothing in Fastify 5.12.
    trustProxy: (address, hop) => hop === 0
  },
  cors: {
    origin: process.env.CORS_ORIGIN || '*'
  },
  agent: {
    // Unset: chat answers 501.
    url: process.env.MEDGUARD_AGENT_URL || null,
    timeoutMs: Number(process.env.MEDGUARD_AGENT_TIMEOUT_MS || 60000)
  },
  admin: {
    uids: parseAdminUids(process.env.ADMIN_UIDS)
  },
  photos: {
    // Unset: no photos, and writes answer 501.
    bucket: process.env.PHOTOS_BUCKET || null,
    // dailyMax is counted in the database, since the API scales to zero; rateMax is an in-memory
    // burst limit.
    dailyMax: Number(process.env.PHOTO_DAILY_MAX || 10),
    rateMax: Number(process.env.PHOTO_RATE_MAX || 5),
    blockedDomains: (process.env.PHOTO_BLOCKED_DOMAINS ?? 'medguard.demo')
      .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean)
  },
  chat: {
    // dailyMax protects the bill (counted in the database); rateMax only stops a looping client.
    dailyMax: Number(process.env.CHAT_DAILY_MAX || 30),
    rateMax: Number(process.env.CHAT_RATE_MAX || 12)
  }
};
