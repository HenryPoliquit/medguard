// Checks the DB so Cloud Run never routes to an instance that cannot reach it. A module, not
// fastify.get() in app.js, so swagger sees it.
const healthBody = {
  type: 'object',
  properties: {
    status: { type: 'string' },
    db: { type: 'string' },
    timestamp: { type: 'string' },
  },
};

async function routes(fastify) {
  fastify.get('/health', {
    // A throttled probe would read as unhealthy and get the container killed.
    config: { rateLimit: false },
    schema: {
      tags: ['System'],
      summary: 'Liveness and database reachability',
      description:
        'No auth. Returns 503 when the database is unreachable, so Cloud Run stops routing '
        + 'traffic to this instance.',
      response: {
        200: { ...healthBody, description: 'Healthy' },
        503: { ...healthBody, description: 'Database unreachable' },
      },
    },
  }, async (request, reply) => {
    try {
      await fastify.pg.query('SELECT 1');
      return { status: 'ok', db: 'up', timestamp: new Date().toISOString() };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(503).send({ status: 'degraded', db: 'down', timestamp: new Date().toISOString() });
    }
  });
}

export default routes;