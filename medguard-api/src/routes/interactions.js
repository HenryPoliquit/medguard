import { checkInteractions, listForDrug } from '../services/interactions.js';
import { heldBackFor } from '../services/heldBack.js';
import {
  commonErrors, heldBackNotFound, errorResponse, checkExtras, publicEntries, ambiguousResponse,
  interactionPairRow, interactionListRow, severityCounts, listResponse,
} from './schemas.js';

// What a check may be given: names, and the product ids the website sends for what the
// user picked. Capped so the resolve + pairwise queries can't be handed an unbounded
// ANY($1) array: 25 entries in all, well clear of the UI's 10-slot ceiling. Each array is
// capped here and the two together in the handler, since JSON Schema cannot sum them.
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
      offset: { type: 'integer', maximum: 2147483647, minimum: 0, default: 0 },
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
    // A brand meaning several products: nothing was looked up, and it is not missing either.
    if (ambiguous.length) {
      return reply.code(409).send({ success: false, error: 'ambiguous', candidates: ambiguous[0].candidates });
    }
    if (unresolved.length) {
      const held = (await heldBackFor(fastify.pg, unresolved)).get(unresolved[0].trim().toLowerCase()) ?? [];
      return reply.code(404).send({ success: false, error: `Drug not found in the reference data: ${unresolved[0]}`, held_back: held });
    }
    // `count` is this page; `total` is everything matching. A caller that reads only
    // `count` and concludes it has the whole list is the failure this shape prevents.
    return {
      success: true, data: interactions, count: interactions.length, total, counts, limit, offset, combination,
    };
  });
}

export default routes;