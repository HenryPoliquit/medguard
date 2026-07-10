const fastify = require('fastify')({ logger: true });
const cors = require('@fastify/cors');
const config = require('./config');
const dbConnector = require('./db');
const authPlugin = require('./plugins/auth');
const authRoutes = require('./routes/auth');
const drugsRoutes = require('./routes/drugs');
const patientsRoutes = require('./routes/patients');
const interactionsRoutes = require('./routes/interactions');
const classesRoutes = require('./routes/classes');
const chatRoutes = require('./routes/chat');
const mcpRoutes = require('./routes/mcp');

// CORS: '*' for any origin (dev), or a comma-separated allowlist.
const corsOrigin = config.cors.origin === '*'
  ? '*'
  : config.cors.origin.split(',').map((o) => o.trim());

fastify.register(cors, {
  origin: corsOrigin,
  methods: ['GET', 'POST', 'PUT', 'DELETE']
});

// Infrastructure plugins
fastify.register(dbConnector);
fastify.register(authPlugin);

// Routes
fastify.register(authRoutes);
fastify.register(drugsRoutes);
fastify.register(patientsRoutes);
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
