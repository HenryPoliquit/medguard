import { searchDrugs, getPublicDrug } from '../services/drugs.js';
import {
  nameParams, searchSchema, nullableString,
  errorResponse, notFound, listResponse, objectResponse,
} from './schemas.js';

// Public, UNAUTHENTICATED endpoints for the general-public "Compare medicines" view.
// They serve drug IDENTITY only (name / generic / brand / class) by calling the drugs
// service, which never touches the interactions table. Interaction and severity data
// stay pharmacist-only. Each route sets a stricter per-route rate limit than the global
// default, since it is open to the internet.
const publicRateLimit = { rateLimit: { max: 30, timeWindow: '1 minute' } };

// Response schemas are enforced, which makes them a second, structural guarantee of the
// public boundary: even if a future service change started returning severity data,
// fast-json-stringify would strip it before it left the process.
const publicSearchRow = {
  type: 'object',
  properties: {
    drug_name: { type: 'string' },
    generic_name: nullableString,
    matched_brand: nullableString,
    matched_alias: nullableString,
  },
};

const publicProfile = {
  type: 'object',
  properties: {
    drugName: { type: 'string' },
    genericName: { ...nullableString, description: 'Active ingredient' },
    brandNames: { type: 'array', items: { type: 'string' } },
    className: nullableString,
    classAtc: nullableString,
  },
};

const publicErrors = {
  429: { ...errorResponse, description: 'Rate limited — 30 requests/minute per client' },
  500: { ...errorResponse, description: 'Internal server error' },
};

async function routes(fastify) {
  // GET /api/public/drugs?q=&limit= — typeahead over drug / generic / brand names.
  // Returns a minimal shape (no interaction data).
  fastify.get('/api/public/drugs', {
    schema: {
      tags: ['Public'],
      summary: 'Search drugs (no auth)',
      description:
        'Unauthenticated typeahead over drug, generic, and brand names. Identity only — '
        + 'this endpoint never touches the interactions table. Rate limited to 30/min.',
      ...searchSchema({ maxLimit: 50, defaultLimit: 20, qMaxLength: 200 }),
      response: { 200: listResponse(publicSearchRow), ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request) => {
    const { q, limit } = request.query;
    const rows = await searchDrugs(fastify.pg, q, limit);
    const data = rows.map((r) => ({
      drug_name: r.drug_name,
      generic_name: r.generic_name,
      matched_brand: r.matched_brand || null,
      matched_alias: r.matched_alias || null,
    }));
    return { success: true, data, count: data.length };
  });

  // GET /api/public/drugs/:name — identity profile: active ingredient, class, and the
  // other brands the same medicine is sold as. No interaction/severity data.
  fastify.get('/api/public/drugs/:name', {
    schema: {
      tags: ['Public'],
      summary: 'Get one drug identity (no auth)',
      description:
        'What a medicine actually is: active ingredient, drug class, and the other brands it '
        + 'is sold as. Identity only — it does NOT say whether two medicines are safe together.',
      ...nameParams,
      response: { 200: objectResponse(publicProfile), 404: notFound, ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request, reply) => {
    const drug = await getPublicDrug(fastify.pg, request.params.name);
    if (!drug) return reply.code(404).send({ success: false, error: 'Drug not found' });
    return { success: true, data: drug };
  });
}

export default routes;