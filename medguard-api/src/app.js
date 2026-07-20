const fastify = require('fastify')({ logger: true });
const cors = require('@fastify/cors');
const helmet = require('@fastify/helmet');
const rateLimit = require('@fastify/rate-limit');
const config = require('./config');
const dbConnector = require('./db');
const authPlugin = require('./plugins/auth');
const errorHandler = require('./plugins/errorHandler');
const authRoutes = require('./routes/auth');
const drugsRoutes = require('./routes/drugs');
const interactionsRoutes = require('./routes/interactions');
const classesRoutes = require('./routes/classes');
const chatRoutes = require('./routes/chat');
const mcpRoutes = require('./routes/mcp');
const publicRoutes = require('./routes/public');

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

// Security headers + a global rate limit (see docs/audit/security.md). The public
// drug routes carry a stricter per-route limit on top of this.
fastify.register(helmet);
fastify.register(rateLimit, { max: 100, timeWindow: '1 minute' });

// Infrastructure plugins
fastify.register(errorHandler);
fastify.register(dbConnector);
fastify.register(authPlugin);

// Routes
fastify.register(authRoutes);
fastify.register(publicRoutes); // unauthenticated: general-public "Compare medicines" view
fastify.register(drugsRoutes);
fastify.register(interactionsRoutes);
fastify.register(classesRoutes);
fastify.register(chatRoutes);
fastify.register(mcpRoutes);

// Health check — verifies DB connectivity so Cloud Run doesn't route traffic to
// an instance whose database is unreachable.
fastify.get('/health', async (request, reply) => {
  try {
    await fastify.pg.query('SELECT 1');
    return { status: 'ok', db: 'up', timestamp: new Date().toISOString() };
  } catch (err) {
    fastify.log.error(err);
    return reply.code(503).send({ status: 'degraded', db: 'down', timestamp: new Date().toISOString() });
  }
});

module.exports = fastify;
