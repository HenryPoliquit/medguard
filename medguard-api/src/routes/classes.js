import { getClass } from '../services/classes.js';
import { nullableString, commonErrors, notFound, objectResponse } from './schemas.js';

const atcParams = {
  params: {
    type: 'object',
    required: ['atc'],
    properties: {
      atc: {
        type: 'string', minLength: 1, maxLength: 20,
        description: 'Exact ATC code or a prefix, e.g. C10 for lipid agents',
      },
    },
  },
};

const classProfile = {
  type: 'object',
  properties: {
    atc_code: { type: 'string' },
    class_name: { type: 'string' },
    drugs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          drug_id: { type: 'integer' },
          drug_name: { type: 'string' },
          generic_name: nullableString,
          atc_code: nullableString,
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
        'Drugs tagged with an exact ATC code or any code starting with the given prefix. '
        + 'Class tags are best-effort, from RxClass.',
      security: [{ bearerAuth: [] }],
      ...atcParams,
      response: { 200: objectResponse(classProfile), 404: notFound, ...commonErrors },
    },
    preHandler: [fastify.authenticateClient],
  }, async (request, reply) => {
    const result = await getClass(fastify.pg, request.params.atc);
    if (!result) return reply.code(404).send({ success: false, error: 'Class not found' });
    return { success: true, data: result };
  });
}

export default routes;