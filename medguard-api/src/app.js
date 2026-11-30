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

const fastify = Fastify({ logger: true, trustProxy: config.server.trustProxy, routerOptions: config.server.routerOptions });

// In development, any localhost port is allowed so Vite works wherever it lands.
const allowList = config.cors.origin === '*'
  ? '*'
  : config.cors.origin.split(',').map((o) => o.trim());

function corsOrigin(origin, cb) {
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

// Helmet's CSP blocks the Swagger UI; this API serves JSON only.
fastify.register(helmet, { contentSecurityPolicy: false });
// Raised on Cloud Run: one demo room behind a NAT shares one IP bucket.
fastify.register(rateLimit, { max: Number(process.env.RATE_LIMIT_MAX || 100), timeWindow: '1 minute' });

// Generated from the route schemas, so it cannot drift from the code.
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

fastify.register(async (app) => {
  app.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
});

// The UI is a devDependency, loaded only when installed.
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

fastify.register(errorHandler);
fastify.register(trimBody);
fastify.register(dbConnector);
fastify.register(authPlugin);

fastify.register(authRoutes);
fastify.register(publicRoutes);
fastify.register(medicinesRoutes);
fastify.register(formularyRoutes);
fastify.register(drugsRoutes);
fastify.register(interactionsRoutes);
fastify.register(classesRoutes);
fastify.register(meRoutes);
fastify.register(adminRoutes);
fastify.register(photoRoutes);
fastify.register(photoSubmissionRoutes);
fastify.register(chatRoutes);
fastify.register(healthRoutes);

// Register routes through fastify.register only: a direct fastify.get() here misses the spec.
export default fastify;