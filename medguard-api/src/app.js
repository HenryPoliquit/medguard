import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import config from './config/index.js';
import dbConnector from './db/index.js';
import authPlugin from './plugins/auth.js';
import errorHandler from './plugins/errorHandler.js';
import trimBody from './plugins/trimBody.js';
import authRoutes from './routes/auth.js';
import drugsRoutes from './routes/drugs.js';
import interactionsRoutes from './routes/interactions.js';
import classesRoutes from './routes/classes.js';
import chatRoutes from './routes/chat.js';
import publicRoutes from './routes/public.js';
import medicinesRoutes from './routes/medicines.js';
import formularyRoutes from './routes/formulary.js';
import meRoutes from './routes/me.js';
import adminRoutes from './routes/admin.js';
import photoRoutes from './routes/photos.js';
import photoSubmissionRoutes from './routes/photoSubmissions.js';
import healthRoutes from './routes/health.js';

// trustProxy: see config.server; the rate limits below key on request.ip.
const fastify = Fastify({ logger: true, trustProxy: config.server.trustProxy, routerOptions: config.server.routerOptions });

// CORS. In production, honor the explicit allowlist (config throws if unset).
// In development, also accept any localhost/127.0.0.1 origin so the Vite dev
// server or preview works whatever port it lands on, without editing .env.
const allowList = config.cors.origin === '*'
  ? '*'
  : config.cors.origin.split(',').map((o) => o.trim());

function corsOrigin(origin, cb) {
  // No Origin header = same-origin, curl, or server-to-server: allow.
  if (!origin || allowList === '*') return cb(null, true);
  if (allowList.includes(origin)) return cb(null, true);
  if (!config.isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return cb(null, true);
  }
  return cb(null, false);
}

fastify.register(cors, {
  origin: corsOrigin,
  methods: ['GET', 'POST', 'PUT', 'DELETE']
});

// Security headers + a global rate limit (see docs/audit/archive/security.md). The public
// drug routes carry their own per-route limit on top of this (src/routes/public.js).
// contentSecurityPolicy off: helmet's default CSP blocks the Swagger UI bundle at
// /docs. Every other header stays on, and this API serves JSON, not a web origin.
fastify.register(helmet, { contentSecurityPolicy: false });
// RATE_LIMIT_MAX exists so the load benchmark (scripts/bench.js) can measure the API
// rather than the limiter. It is also set on Cloud Run: the limiter keys on client IP
// (trustProxy is on), so a roomful of pharmacists demoing from one wifi NAT shares a
// single bucket, and the 100/min default is ~10 requests each before they start seeing
// 429s. Unset is still the right default for local dev.
fastify.register(rateLimit, { max: Number(process.env.RATE_LIMIT_MAX || 100), timeWindow: '1 minute' });

// OpenAPI. The spec is GENERATED from the route schemas rather than hand-written, so it
// cannot drift from the code — which matters here: README has gone stale twice already.
// Response schemas are enforced by fast-json-stringify, so the documented shape and the
// served shape are the same object.
fastify.register(swagger, {
  openapi: {
    info: {
      title: 'MedGuard API',
      version: '1.0.0',
      description:
        'Drug-interaction reference API.\n\n'
        + '**Every severity value is a fixed lookup against published DDInter 2.0 data, never '
        + 'model-generated clinical advice.** Severity is derived once at import time and read '
        + 'back unchanged; no endpoint computes one.\n\n'
        + 'MedGuard holds two kinds of data. The reference tables (drugs, interactions, drug '
        + 'classes) are derived from DDInter and RxNorm and are never written at runtime. The '
        + 'account tables (app_users, patients, pharmacists, patient_medications) hold **personal '
        + 'health data**: the medicines a signed-in user has saved. `DELETE /api/me` erases them.\n\n'
        + '### Two negatives that are not the same\n'
        + 'An empty interaction result means *no known interaction*. A name returned in '
        + '`unresolved` — or a 404 from `/api/interactions/{drug}` — means **no lookup happened**. '
        + 'Never present the second as safety.\n\n'
        + '### Auth\n'
        + 'Send `Authorization: Bearer <token>`. Reference-data routes accept a Firebase ID token '
        + 'or the long-lived `MEDGUARD_SERVICE_KEY`. A **human** token must belong to a pharmacist '
        + 'account there; a patient account gets 403. `/api/auth/me` and `/api/me/*` take any '
        + 'signed-in user, `/api/chat` is pharmacist-only, and `/api/public/*` needs no credential.',
    },
    tags: [
      { name: 'Drugs', description: 'Drug identity, search, and ATC classes' },
      { name: 'Interactions', description: 'Fixed-lookup interaction severity' },
      { name: 'Public', description: 'Unauthenticated identity lookups — never interaction data' },
      { name: 'Auth', description: 'Firebase token introspection' },
      { name: 'Account', description: 'Profile and medicine list for the signed-in user' },
      { name: 'Agent', description: 'Natural-language enquiry, answered only from the lookups' },
      { name: 'System', description: 'Operational endpoints' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Firebase ID token, or MEDGUARD_SERVICE_KEY on the reference-data routes.',
        },
      },
    },
  },
});

// The generated spec, always available. This is the part the project actually relies on:
// it is derived from the route schemas, so the published contract cannot drift from the
// code. Serving it costs nothing and needs no dependency.
fastify.register(async (app) => {
  app.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
});

// The browsable UI at /docs is a development convenience and a devDependency, because it
// pulls ~8 MB of static-file machinery for something no deployed client calls. Loaded only
// when it is actually installed, so a production install without it still boots.
if (!config.isProd) {
  try {
    const { default: swaggerUi } = await import('@fastify/swagger-ui');
    fastify.register(swaggerUi, {
      routePrefix: '/docs',
      uiConfig: { docExpansion: 'list', deepLinking: true },
    });
  } catch {
    fastify.log.info('@fastify/swagger-ui not installed; the spec is still at /openapi.json');
  }
}

// Infrastructure plugins
fastify.register(errorHandler);
fastify.register(trimBody);
fastify.register(dbConnector);
fastify.register(authPlugin);

// Routes
fastify.register(authRoutes);
fastify.register(publicRoutes); // unauthenticated: general-public "Compare medicines" view
fastify.register(medicinesRoutes); // unauthenticated: the Medicines section
fastify.register(formularyRoutes); // unauthenticated: the Formulary page
fastify.register(drugsRoutes);
fastify.register(interactionsRoutes);
fastify.register(classesRoutes);
fastify.register(meRoutes);
fastify.register(adminRoutes); // the site administrator only (authenticateAdmin)
fastify.register(photoRoutes); // box photos: a public list, and the administrator's writes
fastify.register(photoSubmissionRoutes); // box photos sent by licensed professionals, and their review
fastify.register(chatRoutes);
fastify.register(healthRoutes);

// Register every route through `fastify.register`, never a direct fastify.get() here:
// direct calls run before the swagger plugin loads, so they are missing from the spec.
export default fastify;