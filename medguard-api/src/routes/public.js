const { searchDrugs, getPublicDrug } = require('../services/drugs');

// Public, UNAUTHENTICATED endpoints for the general-public "Compare medicines" view.
// They serve drug IDENTITY only (name / generic / brand / class) by calling the drugs
// service, which never touches the interactions or patients tables. Interaction and
// severity data stay pharmacist-only. Each route sets a stricter per-route rate limit
// than the global default, since it is open to the internet.
const publicRateLimit = { rateLimit: { max: 30, timeWindow: '1 minute' } };

const searchSchema = {
  querystring: {
    type: 'object',
    properties: {
      q: { type: 'string', maxLength: 200 },
      limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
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
  // GET /api/public/drugs?q=&limit= — typeahead over drug / generic / brand names.
  // Returns a minimal shape (no interaction data).
  fastify.get('/api/public/drugs', {
    schema: searchSchema,
    config: publicRateLimit,
  }, async (request, reply) => {
    try {
      const { q, limit } = request.query;
      const rows = await searchDrugs(fastify.pg, q, limit);
      const data = rows.map((r) => ({
        drug_name: r.drug_name,
        generic_name: r.generic_name,
        matched_brand: r.matched_brand || null,
      }));
      return { success: true, data, count: data.length };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({ success: false, error: 'Internal Server Error' });
    }
  });

  // GET /api/public/drugs/:name — identity profile: active ingredient, class, and the
  // other brands the same medicine is sold as. No interaction/severity data.
  fastify.get('/api/public/drugs/:name', {
    schema: nameParams,
    config: publicRateLimit,
  }, async (request, reply) => {
    try {
      const drug = await getPublicDrug(fastify.pg, request.params.name);
      if (!drug) return reply.code(404).send({ success: false, error: 'Drug not found' });
      return { success: true, data: drug };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(500).send({ success: false, error: 'Internal Server Error' });
    }
  });
}

module.exports = routes;
