const { searchDrugs, getDrug } = require('../services/drugs');

const searchSchema = {
  querystring: {
    type: 'object',
    properties: {
      q: { type: 'string' },
      limit: { type: 'integer', minimum: 1, maximum: 3000, default: 50 },
    },
  },
};

const nameParams = {
  params: {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string', minLength: 1, maxLength: 200 } },
  },
};

async function routes(fastify) {
  // GET /api/drugs?q=&limit= — search drugs by name / generic / brand.
  fastify.get('/api/drugs', {
    schema: searchSchema,
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    try {
      const { q, limit } = request.query;
      const rows = await searchDrugs(fastify.pg, q, limit);
      return { success: true, data: rows, count: rows.length };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({ success: false, error: 'Internal Server Error' });
    }
  });

  // GET /api/drugs/:name — full drug profile incl. brand/generic + class tags.
  fastify.get('/api/drugs/:name', {
    schema: nameParams,
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    try {
      const drug = await getDrug(fastify.pg, request.params.name);
      if (!drug) return reply.code(404).send({ success: false, error: 'Drug not found' });
      return { success: true, data: drug };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({ success: false, error: 'Internal Server Error' });
    }
  });
}

module.exports = routes;
