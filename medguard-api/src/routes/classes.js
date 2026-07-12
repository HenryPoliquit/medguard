const { getClass } = require('../services/classes');

const atcParams = {
  params: {
    type: 'object',
    required: ['atc'],
    properties: { atc: { type: 'string', minLength: 1, maxLength: 20 } },
  },
};

async function routes(fastify) {
  // GET /api/classes/:atc — drugs tagged with an ATC code or prefix.
  fastify.get('/api/classes/:atc', {
    schema: atcParams,
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    try {
      const result = await getClass(fastify.pg, request.params.atc);
      if (!result) return reply.code(404).send({ success: false, error: 'Class not found' });
      return { success: true, data: result };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({ success: false, error: 'Internal Server Error' });
    }
  });
}

module.exports = routes;
