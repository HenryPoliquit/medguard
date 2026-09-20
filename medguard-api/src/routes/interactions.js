import { checkInteractions, listForDrug } from '../services/interactions.js';
import {
  commonErrors, notFound, errorResponse,
  interactionPairRow, interactionListRow, severityCounts, listResponse,
} from './schemas.js';

const checkSchema = {
  body: {
    type: 'object',
    required: ['drugs'],
    properties: {
      drugs: {
        type: 'array',
        items: { type: 'string', minLength: 1, maxLength: 200 },
        minItems: 1,
        // Capped so the resolve + pairwise queries can't be handed an unbounded
        // ANY($1) array. 25 is well clear of the UI's 10-slot ceiling.
        maxItems: 25,
      },
    },
  },
};

// Only these two are ever stored on a row. "compatible" is the absence of a row,
// so it is not a valid filter value (see docs/audit/archive/backend.md).
const severityValues = ['critical', 'caution'];

// Paged: one drug can have hundreds of interactions (Warfarin has 864), and an
// unbounded list is both a large response and, for the MCP/agent consumer, a large
// context bill. The envelope carries `total` and `counts` so a caller can answer
// "how many, and how bad?" without asking for any rows at all.
const drugParams = {
  params: {
    type: 'object',
    required: ['drug'],
    properties: { drug: { type: 'string', minLength: 1, maxLength: 200 } },
  },
  querystring: {
    type: 'object',
    properties: {
      severity: { type: 'string' },
      limit: { type: 'integer', minimum: 1, maximum: 200, default: 20 },
      offset: { type: 'integer', minimum: 0, default: 0 },
    },
  },
};

async function routes(fastify) {
  // POST /api/interactions/check — every known interaction among the supplied
  // drug names, each carrying its fixed-lookup severity. Pairs not returned have
  // no known interaction (compatible) — but ONLY for names listed as resolved.
  // `unresolved` names were never looked up at all; a caller that ignores it will
  // present a typo as an all-clear.
  fastify.post('/api/interactions/check', {
    schema: {
      tags: ['Interactions'],
      summary: 'Cross-check a set of drugs',
      description:
        'Every known interaction among the supplied names, each with its fixed-lookup severity. '
        + 'A pair that is absent has no known interaction, EXCEPT where it is listed in '
        + '`unpublished`. **Names listed in `unresolved` were never looked up** — the set is '
        + 'not fully checked, and that is not a finding of compatibility.',
      security: [{ bearerAuth: [] }],
      ...checkSchema,
      response: {
        200: listResponse(interactionPairRow, {
          unresolved: {
            type: 'array',
            items: { type: 'string' },
            description: 'Supplied names that matched no drug, in the spelling given',
          },
          unpublished: {
            type: 'array',
            description:
              'Pairs whose absence carries no information: BOTH drugs sit wholly inside the '
              + 'six ATC categories DDInter publishes no bulk file for (C, G, J, M, N, S), so '
              + 'no lookup of that pair was possible. This is not a finding of compatibility '
              + 'and not a severity. Digoxin with amiodarone is the worked example.',
            items: {
              type: 'object',
              properties: {
                drug_1: { type: 'string' },
                drug_2: { type: 'string' },
              },
            },
          },
          duplications: {
            type: 'array',
            description:
              'Drugs in this set that share an ATC class. A grouping of published '
              + 'classifications, not a severity and not a recommendation.',
            items: {
              type: 'object',
              properties: {
                atc_code: { type: 'string' },
                class_name: { type: 'string' },
                drugs: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        }),
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticateClient],
  }, async (request) => {
    const { interactions, unresolved, duplications, unpublished } =
      await checkInteractions(fastify.pg, request.body.drugs);
    return {
      success: true,
      data: interactions,
      count: interactions.length,
      unresolved,
      duplications,
      unpublished,
    };
  });

  // GET /api/interactions/:drug?severity=&limit=&offset= — interactions for one drug,
  // most-severe-first, one page at a time. Each row names the OTHER drug only; the
  // queried one is implicit. A drug the dataset doesn't contain is a 404, not an empty
  // list: an empty list means "nothing on record for a known drug".
  fastify.get('/api/interactions/:drug', {
    schema: {
      tags: ['Interactions'],
      summary: 'List what one drug interacts with (paged)',
      description:
        'One page of interactions for a single drug, most-severe-first, plus `total` and '
        + '`counts` for the whole matching set — so "how many, and how bad?" costs one small '
        + 'request. Each row names only the OTHER drug. A drug absent from the dataset is a '
        + '404, not an empty list: an empty list means "nothing on record for a known drug".',
      security: [{ bearerAuth: [] }],
      ...drugParams,
      response: {
        200: listResponse(interactionListRow, {
          total: { type: 'integer', description: 'Rows matching in total, across all pages' },
          counts: severityCounts,
          limit: { type: 'integer' },
          offset: { type: 'integer' },
        }),
        400: { ...errorResponse, description: 'Invalid severity filter' },
        404: notFound,
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticateClient],
  }, async (request, reply) => {
    const { severity, limit, offset } = request.query;
    if (severity && !severityValues.includes(severity)) {
      return reply.code(400).send({ success: false, error: `severity must be one of ${severityValues.join(', ')}` });
    }
    const { interactions, total, counts, unresolved } =
      await listForDrug(fastify.pg, request.params.drug, { severity, limit, offset });
    if (unresolved.length) {
      return reply.code(404).send({ success: false, error: `Drug not found in the reference data: ${unresolved[0]}` });
    }
    // `count` is this page; `total` is everything matching. A caller that reads only
    // `count` and concludes it has the whole list is the failure this shape prevents.
    return { success: true, data: interactions, count: interactions.length, total, counts, limit, offset };
  });
}

export default routes;