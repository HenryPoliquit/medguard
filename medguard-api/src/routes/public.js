const { searchDrugs, getPublicDrug } = require('../services/drugs');
const { nameParams, searchSchema } = require('./schemas');

// Public, UNAUTHENTICATED endpoints for the general-public "Compare medicines" view.
// They serve drug IDENTITY only (name / generic / brand / class) by calling the drugs
// service, which never touches the interactions table. Interaction and severity data
// stay pharmacist-only. Each route sets a stricter per-route rate limit than the global
// default, since it is open to the internet.
const publicRateLimit = { rateLimit: { max: 30, timeWindow: '1 minute' } };

async function routes(fastify) {
  // GET /api/public/drugs?q=&limit= — typeahead over drug / generic / brand names.
  // Returns a minimal shape (no interaction data).
  fastify.get('/api/public/drugs', {
    schema: searchSchema({ maxLimit: 50, defaultLimit: 20, qMaxLength: 200 }),
    config: publicRateLimit,
  }, async (request) => {
    const { q, limit } = request.query;
    const rows = await searchDrugs(fastify.pg, q, limit);
    const data = rows.map((r) => ({
      drug_name: r.drug_name,
      generic_name: r.generic_name,
      matched_brand: r.matched_brand || null,
    }));
    return { success: true, data, count: data.length };
  });

  // GET /api/public/drugs/:name — identity profile: active ingredient, class, and the
  // other brands the same medicine is sold as. No interaction/severity data.
  fastify.get('/api/public/drugs/:name', {
    schema: nameParams,
    config: publicRateLimit,
  }, async (request, reply) => {
    const drug = await getPublicDrug(fastify.pg, request.params.name);
    if (!drug) return reply.code(404).send({ success: false, error: 'Drug not found' });
    return { success: true, data: drug };
  });
}

module.exports = routes;
