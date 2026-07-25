import { searchDrugs, getDrug } from '../services/drugs.js';
import {
  nameParams, searchSchema, nullableString,
  commonErrors, notFound, drugSearchRow, listResponse, objectResponse,
} from './schemas.js';

// Full profile from GET /api/drugs/:name — everything the drugs table holds for one
// drug, plus its class tags. Pharmacist-facing; the public equivalent in public.js
// deliberately exposes less.
const drugProfile = {
  type: 'object',
  properties: {
    drug_id: { type: 'integer' },
    drug_name: { type: 'string' },
    ddinter_id: { ...nullableString, description: 'DDInter concept id, e.g. DDInter1951' },
    generic_name: nullableString,
    brand_names: { type: ['array', 'null'], items: { type: 'string' } },
    class_atc: nullableString,
    class_name: nullableString,
    classes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          atc_code: nullableString,
          class_name: { type: 'string' },
          source: { type: 'string' },
        },
      },
    },
  },
};

async function routes(fastify) {
  // GET /api/drugs?q=&limit= — search drugs by name / generic / brand.
  fastify.get('/api/drugs', {
    schema: {
      tags: ['Drugs'],
      summary: 'Search drugs',
      description:
        'Substring search over drug name, generic name, and brand names. Omit `q` to list '
        + 'alphabetically. Identity only — no interaction data.',
      security: [{ bearerAuth: [] }],
      ...searchSchema({ maxLimit: 3000, defaultLimit: 50, qMaxLength: 200 }),
      response: { 200: listResponse(drugSearchRow), ...commonErrors },
    },
    preHandler: [fastify.authenticateClient],
  }, async (request) => {
    const { q, limit } = request.query;
    const rows = await searchDrugs(fastify.pg, q, limit);
    return { success: true, data: rows, count: rows.length };
  });

  // GET /api/drugs/:name — full drug profile incl. brand/generic + class tags.
  fastify.get('/api/drugs/:name', {
    schema: {
      tags: ['Drugs'],
      summary: 'Get one drug profile',
      description:
        'Resolves a name, generic, or brand to one drug and returns its identity and ATC '
        + 'class tags. No interaction data.',
      security: [{ bearerAuth: [] }],
      ...nameParams,
      response: { 200: objectResponse(drugProfile), 404: notFound, ...commonErrors },
    },
    preHandler: [fastify.authenticateClient],
  }, async (request, reply) => {
    const drug = await getDrug(fastify.pg, request.params.name);
    if (!drug) return reply.code(404).send({ success: false, error: 'Drug not found' });
    return { success: true, data: drug };
  });
}

export default routes;