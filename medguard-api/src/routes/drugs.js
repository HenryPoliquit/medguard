import { searchDrugs, getDrug, parsePrescription } from '../services/drugs.js';
import { heldBackFor } from '../services/heldBack.js';
import {
  nameParams, searchSchema, nullableString, ambiguousCandidate, ambiguousResponse,
  commonErrors, refused, notFound, heldBackNotFound, drugSearchRow, listResponse, objectResponse, presentations,
} from './schemas.js';

// Full profile from GET /api/drugs/:name — everything the drugs table holds for one
// drug, plus its class tags. Pharmacist-facing; the public equivalent in public.js
// deliberately exposes less. A combination brand is kind 'product' and a combination name
// (co-amoxiclav) kind 'combination', each with its drugs in `ingredients`.
const drugProfile = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['drug', 'product', 'combination'] },
    name: { type: 'string', description: 'A combination name: the approved name, e.g. Co-amoxiclav' },
    product_id: { type: 'integer' },
    brand: { type: 'string' },
    country_codes: { type: 'array', items: { type: 'string' } },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          drug_name: { type: 'string' },
          generic_name: nullableString,
          class_atc: nullableString,
          class_name: nullableString,
        },
      },
    },
    drug_id: { type: 'integer' },
    drug_name: { type: 'string' },
    ddinter_id: { ...nullableString, description: 'DDInter concept id, e.g. DDInter1951' },
    generic_name: nullableString,
    brand_names: {
      type: ['array', 'null'],
      items: { type: 'string' },
      description: 'Brands of the single-ingredient products this drug is, every country pooled: '
        + 'the first 20 in alphabetical order. brand_count says how many there are.',
    },
    brand_count: { type: 'integer', description: 'How many brands there are in all, however many brand_names shows' },
    markets: {
      type: 'array',
      description: 'Per country: the first 10 brands of its single-ingredient products, how many '
        + 'there are, and every distinct supply class recorded there. Each country\'s codes are its '
        + 'own: Singapore (HSA) rx, pharmacy, general; the Philippines (FDA) rx, otc, hr.',
      items: {
        type: 'object',
        properties: {
          country: { type: 'string', description: 'ISO 3166-1 alpha-2' },
          brands: { type: 'array', items: { type: 'string' } },
          brand_count: { type: 'integer' },
          legal_statuses: { type: 'array', items: { type: 'string', enum: ['rx', 'pharmacy', 'general', 'otc', 'hr'] } },
        },
      },
    },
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
    preValidation: [fastify.authenticateClient],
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
      response: { 200: objectResponse(drugProfile), 404: heldBackNotFound, 409: ambiguousResponse, ...commonErrors },
    },
    preValidation: [fastify.authenticateClient],
  }, async (request, reply) => {
    const drug = await getDrug(fastify.pg, request.params.name);
    if (!drug) {
      const held = (await heldBackFor(fastify.pg, [request.params.name])).get(request.params.name.trim().toLowerCase()) ?? [];
      return reply.code(404).send({ success: false, error: 'Drug not found', held_back: held });
    }
    if (drug.kind === 'ambiguous') {
      return reply.code(409).send({ success: false, error: 'ambiguous', candidates: drug.candidates });
    }
    return { success: true, data: drug };
  });

  // POST /api/drugs/parse — pull the drug names out of pasted prescription text, so a
  // ten-item regimen does not have to be typed one search at a time.
  //
  // Matching is exact against the same names everything else resolves on, so nothing
  // can be returned that is not already in the reference data. It reports what it
  // recognised and stays silent about the rest: an unmatched word is far more often a
  // dose or an abbreviation than a missed medicine, and listing those as unresolved
  // would devalue the unresolved signal that the interaction check depends on.
  fastify.post('/api/drugs/parse', {
    schema: {
      tags: ['Drugs'],
      summary: 'Extract drug names from prescription text',
      description:
        'Finds drug, generic, brand and alternative names in free text by exact matching, '
        + 'with no model involved. A convenience for filling the checker, not a reading of '
        + 'the prescription: the returned list is for the pharmacist to confirm, and words '
        + 'it did not recognise are not reported as missing drugs.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string', minLength: 1, maxLength: 4000 },
        },
      },
      response: {
        200: listResponse({
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['drug', 'combination', 'product', 'ambiguous'] },
            drug_name: { type: 'string', description: 'A drug: its canonical name, ready for the check' },
            name: { type: 'string', description: 'A combination name: the name to check it by, e.g. Co-amoxiclav' },
            product_id: { type: 'integer', description: 'A product: the id to check it by' },
            brand: { type: 'string' },
            ingredients: { type: 'array', items: { type: 'string' } },
            country_codes: {
              type: 'array', items: { type: 'string' }, description: 'A product: the countries its brand and ingredients are on record in',
            },
            presentations,
            candidates: {
              type: 'array',
              items: { ...ambiguousCandidate, properties: { ...ambiguousCandidate.properties, presentations } },
              description: 'Ambiguous: the products the words could mean, each with what it comes as, for the pharmacist to pick',
            },
            matched_text: { type: 'string', description: 'The words in the text that matched' },
          },
        }),
        400: refused,
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateClient],
  }, async (request) => {
    const rows = await parsePrescription(fastify.pg, request.body.text);
    return { success: true, data: rows, count: rows.length };
  });
}

export default routes;