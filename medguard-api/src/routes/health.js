// Health check — verifies DB connectivity so Cloud Run doesn't route traffic to an
// instance whose database is unreachable.
//
// A route module rather than a `fastify.get()` in app.js, because that call runs
// synchronously at module load — before @fastify/swagger's plugin (and its onRoute
// hook) has loaded — so the endpoint was invisible to the generated spec. Everything
// registered through `fastify.register` is captured; direct calls on the root instance
// are not. Keep new routes in modules.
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
    // Exempt from the rate limit: a throttled probe reads as an unhealthy instance
    // and gets the container killed.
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