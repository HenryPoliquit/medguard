import { searchDrugs, getPublicProfile, philippineNames } from '../services/drugs.js';
import { searchHeldBack } from '../services/heldBack.js';
import {
  nameParams, searchSchema, nullableString, ambiguousResponse,
  errorResponse, notFound, listResponse, objectResponse, presentations, heldBackRow,
} from './schemas.js';

// Public, UNAUTHENTICATED endpoints for the general-public "Compare medicines" view.
// They serve drug IDENTITY only (name / generic / brand / class) by calling the drugs
// service, which never touches the interactions table. Interaction and severity data
// stay pharmacist-only. Each route sets its own per-route rate limit, since it is open to the
// internet: 120 a minute, sized for a demo room behind one address (looser than the code's
// global default of 100, tighter than the deployed 600).
export const publicRateLimit = { rateLimit: { max: 120, timeWindow: '1 minute' } };

// Response schemas are enforced, which makes them a second, structural guarantee of the
// public boundary: even if a future service change started returning severity data,
// fast-json-stringify would strip it before it left the process.
// A drug row (found by its own names) or a product row (found by its brand). A product's id
// is the one unambiguous handle on it, since one brand string can be several products; it
// reveals nothing the row does not already show.
const publicSearchRow = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['drug', 'combination', 'product'] },
    name: { type: 'string', description: 'A combination row: the approved combination name, e.g. Co-amoxiclav' },
    drug_name: { type: 'string' },
    generic_name: nullableString,
    matched_alias: nullableString,
    product_id: { type: 'integer' },
    brand: { type: 'string' },
    country_codes: { type: 'array', items: { type: 'string' } },
    ingredients: { type: 'array', items: { type: 'string' } },
    presentations,
  },
};

const publicProfile = {
  type: 'object',
  properties: {
    kind: {
      type: 'string',
      enum: ['drug', 'product', 'combination'],
      description: 'A drug (or a one-ingredient product, which is that drug), a combination product, '
        + 'or a combination name (co-amoxiclav): its ingredients, whoever makes them',
    },
    name: { type: 'string', description: 'A combination name: the approved name, e.g. Co-amoxiclav' },
    brand: { type: 'string', description: 'A product looked up as itself (a combination or not): its brand' },
    ingredients: {
      type: 'array',
      description: 'The active ingredients, each with its drug class. One for a drug.',
      items: {
        type: 'object',
        properties: {
          drugName: { type: 'string', description: "DDInter's name for it: the key of its medicine page" },
          genericName: nullableString,
          phName: { ...nullableString, description: 'The name to title it by where the Philippine formulary calls it otherwise (Paracetamol); null: its DDInter name' },
          className: nullableString,
          classAtc: nullableString,
        },
      },
    },
    drugName: { type: 'string' },
    genericName: { ...nullableString, description: 'Active ingredient' },
    phName: { ...nullableString, description: 'The name to title it by where the Philippine formulary calls it otherwise (Paracetamol); null: its DDInter name' },
    brandNames: {
      type: 'array',
      items: { type: 'string' },
      description: 'Every brand, all countries pooled. Says nothing about WHERE — see markets.',
    },
    className: nullableString,
    classAtc: nullableString,
    classes: {
      type: 'array',
      description: 'Every therapeutic ATC class of a drug, route groups (topical, eye, vaginal) left out. '
        + 'className is the one shown; this is what "same drug class" compares.',
      items: { type: 'object', properties: { atc: { type: 'string' }, name: nullableString } },
    },
    markets: {
      type: 'array',
      description:
        'Brands and legal supply status per country. A brand is only a fact about a country: '
        + 'the US names come from RxNorm, so presenting them to a reader elsewhere would name '
        + 'boxes they cannot buy.',
      items: {
        type: 'object',
        properties: {
          country: { type: 'string', description: 'ISO 3166-1 alpha-2' },
          brands: { type: 'array', items: { type: 'string' } },
          legalStatuses: {
            type: 'array',
            items: { type: 'string', enum: ['rx', 'pharmacy', 'general', 'otc', 'hr'] },
            description:
              'Every distinct status recorded in that country. More than one means it varies '
              + 'by preparation — deliberately not collapsed to a single value here, because '
              + "choosing one would be false about the others. Each country's codes are its "
              + 'own: Singapore (HSA) rx, pharmacy, general; the Philippines (FDA) rx, otc, hr.',
          },
          products: {
            type: 'array',
            description: "That country's products of this ingredient set, with the forms and routes they come in",
            items: {
              type: 'object',
              properties: {
                product_id: { type: 'integer' },
                brand: { type: 'string' },
                dosage_forms: { type: 'array', items: { type: 'string' } },
                routes: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
    },
    countryCodes: {
      type: 'array',
      items: { type: 'string' },
      description: 'A product looked up as itself: every country listing this brand with these ingredients',
    },
    presentations: { ...presentations, description: 'A product looked up as itself: what its brand comes as, in every country that lists it' },
    registrations: {
      type: 'array',
      description: "A product looked up as itself: its brand's registrations with these ingredients, as each "
        + 'register wrote them, by ref. fda-ph is a Philippine FDA registration, hsa a Singapore licence, '
        + 'rxnorm a US RxNorm branded drug (its rxcui, no other details). NULL is not stated.',
      items: {
        type: 'object',
        properties: {
          ref: { type: 'string' },
          kind: { type: 'string', enum: ['fda-ph', 'hsa', 'rxnorm'] },
          presentation: { ...nullableString, description: "Which box it is: the register's strength and form, as written" },
          holder: nullableString,
          manufacturer: nullableString,
          manufacturerCountry: nullableString,
          importer: nullableString,
          distributor: nullableString,
          trader: nullableString,
          packaging: nullableString,
          issued: { ...nullableString, description: 'YYYY-MM-DD' },
          expires: { ...nullableString, description: 'YYYY-MM-DD' },
          application: nullableString,
          leaflets: {
            type: ['array', 'null'],
            description: 'The package inserts (PI_) and patient leaflets (PIL_) the Philippine FDA publishes for it: links only',
            items: { type: 'object', properties: { version: { type: 'string' }, link: { type: 'string' } } },
          },
        },
      },
    },
    productId: { type: 'integer', description: 'A product looked up as itself: the product it is (a brand typed by name: the one it resolved to); absent for a drug' },
    registerDate: { ...nullableString, description: 'The date the Philippine register was read (YYYY-MM-DD); null when no Philippine registration' },
    usLabel: {
      type: ['object', 'null'],
      description: "A US product looked up as itself: the latest of its own US prescribing labels (openFDA), its text as "
        + 'published; null for any other product, and never another country\'s box',
      properties: {
        setId: { type: 'string', description: "The label's DailyMed set id" },
        effective: { type: 'string', description: 'YYYY-MM-DD' },
        boxedWarning: nullableString,
        storage: nullableString,
      },
    },
    sameBrand: {
      type: 'array',
      description: 'A product looked up as itself: other medicines under the same brand string, one per ingredient set',
      items: {
        type: 'object',
        properties: {
          productId: { type: 'integer' },
          countryCodes: { type: 'array', items: { type: 'string' } },
          ingredients: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    formularies: {
      type: 'array',
      items: { type: 'string' },
      description:
        'National formularies that list this drug: "pndf" is the Philippine National Drug '
        + 'Formulary. Empty means no listing was matched, not that the drug is unlisted.',
    },
  },
};

const publicErrors = {
  429: { ...errorResponse, description: 'Rate limited — 120 requests/minute per client' },
  500: { ...errorResponse, description: 'Internal server error' },
};

// The one answer for both profile lookups: not found, ambiguous, or the profile.
function sendProfile(reply, profile) {
  if (!profile) return reply.code(404).send({ success: false, error: 'Drug not found' });
  if (profile.kind === 'ambiguous') {
    return reply.code(409).send({ success: false, error: 'ambiguous', candidates: profile.candidates });
  }
  return { success: true, data: profile };
}

async function routes(fastify) {
  // GET /api/public/drugs?q=&limit= — typeahead over drug / generic / brand names.
  // Returns a minimal shape (no interaction data).
  fastify.get('/api/public/drugs', {
    schema: {
      tags: ['Public'],
      summary: 'Search drugs (no auth)',
      description:
        'Unauthenticated typeahead over drug, generic, and brand names. Identity only — '
        + 'this endpoint never touches the interactions table. Rate limited to 120/min.',
      ...searchSchema({ maxLimit: 50, defaultLimit: 20, qMaxLength: 200 }),
      response: { 200: listResponse(publicSearchRow), ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request) => {
    const { q, limit } = request.query;
    const rows = await searchDrugs(fastify.pg, q, limit);
    const data = rows.map((r) => (r.kind === 'combination'
      ? { kind: 'combination', name: r.name, ingredients: r.ingredients, country_codes: r.country_codes }
      : r.kind === 'product'
      ? {
        kind: 'product', product_id: r.product_id, brand: r.brand, country_codes: r.country_codes, ingredients: r.ingredients,
        presentations: r.presentations,
      }
      : {
        kind: 'drug', drug_name: r.drug_name, generic_name: r.generic_name, matched_alias: r.matched_alias || null,
      }));
    return { success: true, data, count: data.length };
  });

  // GET /api/public/held-back?q=&limit= — registered products MedGuard cannot check, with
  // what DDInter holds of them and why the rest holds them back. Kept out of search and the
  // profiles on purpose (spec §6.3): no page shows a row it was not designed for, and none
  // of these is ever an entry a check can take.
  fastify.get('/api/public/held-back', {
    schema: {
      tags: ['Public'],
      summary: 'Search registered products MedGuard cannot check (no auth)',
      description:
        'Brands a register lists whose ingredients MedGuard cannot all match to DDInter, each with '
        + 'the ingredients that are held and the ones that are not, and why. Identity only. '
        + 'Rate limited to 120/min.',
      ...searchSchema({ maxLimit: 50, defaultLimit: 20, qMaxLength: 200 }),
      response: { 200: listResponse(heldBackRow), ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request) => {
    const data = await searchHeldBack(fastify.pg, request.query.q, request.query.limit);
    return { success: true, data, count: data.length };
  });

  // GET /api/public/philippine-names — DDInter's name to the Philippine one, so a page can say
  // Paracetamol where it names an ingredient nobody typed (one inside Biogesic). Names only.
  fastify.get('/api/public/philippine-names', {
    schema: {
      tags: ['Public'],
      summary: 'The name each medicine goes by in the Philippines, where it differs (no auth)',
      description:
        'A map of DDInter drug name to the name the Philippine National Drug Formulary gives it. '
        + 'Identity only. Rate limited to 120/min.',
      response: { 200: objectResponse({ type: 'object', additionalProperties: { type: 'string' } }), ...publicErrors },
    },
    config: publicRateLimit,
  }, async () => ({ success: true, data: await philippineNames(fastify.pg) }));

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
      response: { 200: objectResponse(publicProfile), 404: notFound, 409: ambiguousResponse, ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request, reply) => sendProfile(reply, await getPublicProfile(fastify.pg, { name: request.params.name })));

  // GET /api/public/products/:id — the same identity profile for the exact product the user
  // picked from search, which is how the website asks: a brand string can name several
  // products with different ingredients, and an id cannot.
  fastify.get('/api/public/products/:id', {
    schema: {
      tags: ['Public'],
      summary: 'Get one product identity (no auth)',
      description:
        'What a product actually is: its active ingredients with their drug classes, and the '
        + 'other brands with exactly the same ingredients. Identity only — it does NOT say whether '
        + 'two medicines are safe together.',
      params: {
        type: 'object',
        required: ['id'],
        properties: { id: { type: 'integer', maximum: 2147483647, minimum: 1 } },
      },
      response: { 200: objectResponse(publicProfile), 404: notFound, ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request, reply) => sendProfile(reply, await getPublicProfile(fastify.pg, { productId: request.params.id })));
}

export default routes;