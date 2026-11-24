import { getClass } from '../services/classes.js';
import { nullableString, commonErrors, notFound, objectResponse } from './schemas.js';

const atcParams = {
  params: {
    type: 'object',
    required: ['atc'],
    properties: {
      atc: {
        type: 'string', pattern: '^[A-Za-z0-9]{1,7}$',
        description: 'Exact ATC code or a prefix, e.g. C10 for lipid agents',
      },
    },
  },
  querystring: {
    type: 'object',
    properties: {
      country: { type: 'string', enum: ['PH', 'SG', 'US'], description: 'Only drugs with a live product there, alone or in a combination' },
      limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      offset: { type: 'integer', maximum: 2147483647, minimum: 0, default: 0 },
    },
  },
};

const classProfile = {
  type: 'object',
  properties: {
    atc_code: { type: 'string' },
    total: { type: 'integer', description: 'Rows matching, before paging' },
    drugs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          drug_id: { type: 'integer' },
          drug_name: { type: 'string' },
          generic_name: nullableString,
          atc_code: nullableString,
          class_name: nullableString,
        },
      },
    },
  },
};

async function routes(fastify) {
  // GET /api/classes/:atc — drugs tagged with an ATC code or prefix.
  fastify.get('/api/classes/:atc', {
    schema: {
      tags: ['Drugs'],
      summary: 'List drugs in an ATC class',
      description:
        'Drugs tagged with an exact ATC code or any code starting with the given prefix, by code and then '
        + 'by name. A drug tagged with several matching codes is a row for each. Class tags are best-effort, from RxClass.',
      security: [{ bearerAuth: [] }],
      ...atcParams,
      response: { 200: objectResponse(classProfile), 404: notFound, ...commonErrors },
    },
    preValidation: [fastify.authenticateClient],
  }, async (request, reply) => {
    const result = await getClass(fastify.pg, request.params.atc.toUpperCase(), request.query);
    if (!result) return reply.code(404).send({ success: false, error: 'Class not found' });
    return { success: true, data: result };
  });
}

export default routes;