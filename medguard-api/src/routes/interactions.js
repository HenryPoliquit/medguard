import { checkInteractions, listForDrug } from '../services/interactions.js';
import { heldBackFor } from '../services/heldBack.js';
import {
  commonErrors, heldBackNotFound, errorResponse, checkExtras, publicEntries, ambiguousResponse,
  interactionPairRow, interactionListRow, severityCounts, listResponse,
} from './schemas.js';

// Well over the UI's 10 slots; the sum is checked in the handler, since JSON Schema cannot.
const MAX_ENTRIES = 25;
const checkSchema = {
  body: {
    type: 'object',
    required: ['drugs'],
    properties: {
      drugs: {
        type: 'array',
        items: { type: 'string', minLength: 1, maxLength: 200 },
        maxItems: MAX_ENTRIES,
      },
      products: {
        type: 'array',
        items: { type: 'integer', maximum: 2147483647, minimum: 1 },
        maxItems: MAX_ENTRIES,
      },
    },
  },
};

// "compatible" is the absence of a row, so it is not a filter value.
const severityValues = ['critical', 'caution'];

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
      offset: { type: 'integer', maximum: 2147483647, minimum: 0, default: 0 },
    },
  },
};

async function routes(fastify) {
  // Pairs not returned have no known interaction, but only among `resolved` names.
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
        200: listResponse(interactionPairRow, checkExtras),
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateClient],
  }, async (request, reply) => {
    const drugs = request.body.drugs;
    const products = request.body.products ?? [];
    if (!drugs.length && !products.length) {
      return reply.code(400).send({ success: false, error: 'Enter at least one medicine to check' });
    }
    if (drugs.length + products.length > MAX_ENTRIES) {
      return reply.code(400).send({ success: false, error: `A check takes at most ${MAX_ENTRIES} medicines` });
    }
    const r = await checkInteractions(fastify.pg, drugs, products);
    return {
      success: true,
      data: r.interactions,
      count: r.interactions.length,
      unresolved: r.unresolved,
      heldBack: r.heldBack,
      ambiguous: r.ambiguous,
      duplications: r.duplications,
      unpublished: r.unpublished,
      sameIngredient: r.sameIngredient,
      entries: publicEntries(r.entries),
    };
  });

  // An unknown drug is a 404; an empty list means a known drug with nothing on record.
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
          combination: {
            type: ['object', 'null'],
            description:
              'Set when the name is a combination product: no list is given for it, because '
              + 'it is not one drug. Ask about each ingredient, or check them together.',
            properties: {
              name: { type: 'string' },
              ingredients: { type: 'array', items: { type: 'string' } },
            },
          },
        }),
        400: { ...errorResponse, description: 'Invalid severity filter' },
        404: heldBackNotFound,
        409: ambiguousResponse,
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateClient],
  }, async (request, reply) => {
    const { severity, limit, offset } = request.query;
    if (severity && !severityValues.includes(severity)) {
      return reply.code(400).send({ success: false, error: `severity must be one of ${severityValues.join(', ')}` });
    }
    const { interactions, total, counts, unresolved, ambiguous, combination } =
      await listForDrug(fastify.pg, request.params.drug, { severity, limit, offset });
    if (ambiguous.length) {
      return reply.code(409).send({ success: false, error: 'ambiguous', candidates: ambiguous[0].candidates });
    }
    if (unresolved.length) {
      const held = (await heldBackFor(fastify.pg, unresolved)).get(unresolved[0].trim().toLowerCase()) ?? [];
      return reply.code(404).send({ success: false, error: `Drug not found in the reference data: ${unresolved[0]}`, held_back: held });
    }
    return {
      success: true, data: interactions, count: interactions.length, total, counts, limit, offset, combination,
    };
  });
}

export default routes;