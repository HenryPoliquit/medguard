const { checkInteractions, listForDrug } = require('../services/interactions');

const checkSchema = {
  body: {
    type: 'object',
    required: ['drugs'],
    properties: {
      drugs: {
        type: 'array',
        items: { type: 'string', minLength: 1 },
        minItems: 1,
      },
    },
  },
};

// Only these two are ever stored on a row. "compatible" is the absence of a row,
// so it is not a valid filter value (see docs/audit/backend.md).
const severityValues = ['critical', 'caution'];

const drugParams = {
  params: {
    type: 'object',
    required: ['drug'],
    properties: { drug: { type: 'string', minLength: 1, maxLength: 200 } },
  },
  querystring: {
    type: 'object',
    properties: { severity: { type: 'string' } },
  },
};

async function routes(fastify) {
  // POST /api/interactions/check — every known interaction among the supplied
  // drug names, each carrying its fixed-lookup severity. Pairs not returned have
  // no known interaction (compatible).
  fastify.post('/api/interactions/check', {
    schema: checkSchema,
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const data = await checkInteractions(fastify.pg, request.body.drugs);
    return { success: true, data, count: data.length };
  });

  // GET /api/interactions/:drug?severity= — all interactions for one drug,
  // optionally filtered by severity level.
  fastify.get('/api/interactions/:drug', {
    schema: drugParams,
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { severity } = request.query;
    if (severity && !severityValues.includes(severity)) {
      return reply.code(400).send({ success: false, error: `severity must be one of ${severityValues.join(', ')}` });
    }
    const data = await listForDrug(fastify.pg, request.params.drug, severity);
    return { success: true, data, count: data.length };
  });
}

module.exports = routes;
