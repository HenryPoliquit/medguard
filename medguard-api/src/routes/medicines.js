import { listMedicines, getMedicine } from '../services/medicines.js';
import {
  nullableString, errorResponse, notFound, objectResponse, presentations,
} from './schemas.js';

// The Medicines section's endpoints (spec §7): public, UNAUTHENTICATED and identity only,
// served by src/services/medicines.js, which never reads the interaction table. Like the
// other public routes each carries its own per-route limit, and the response schemas are
// enforced, which strips anything a future service change might add (a severity, an id).
const publicRateLimit = { rateLimit: { max: 120, timeWindow: '1 minute' } };

const publicErrors = {
  400: { ...errorResponse, description: 'Invalid query' },
  429: { ...errorResponse, description: 'Rate limited — 120 requests/minute per client' },
  500: { ...errorResponse, description: 'Internal server error' },
};

const medicineRow = {
  type: 'object',
  properties: {
    slug: { type: 'string', description: "The address of the medicine's page" },
    name: { type: 'string', description: 'The base medicine: a DDInter route entry is a section of its base, not a row' },
    phName: { ...nullableString, description: 'The name to title it by where the Philippine formulary calls it otherwise (Paracetamol); null: its DDInter name' },
    aliases: { type: 'array', items: { type: 'string' }, description: 'Other names (INN, BAN, the Philippine formulary)' },
    className: nullableString,
    classAtc: nullableString,
    formulary: { type: 'boolean', description: 'Listed in the Philippine National Drug Formulary' },
    singles: { type: 'integer', description: 'Products with this medicine alone, in the chosen country (every country when none is chosen)' },
    combinations: { type: 'integer', description: 'Products combining it with others' },
  },
};

const countryCounts = {
  type: 'object',
  description: 'Base medicines per country, and in all, under the same letter and body-system filters',
  properties: {
    PH: { type: 'integer' }, SG: { type: 'integer' }, US: { type: 'integer' }, ALL: { type: 'integer' },
  },
};

const country = {
  type: 'object',
  properties: {
    country: { type: 'string', enum: ['PH', 'SG', 'US'] },
    supply: {
      type: 'array',
      items: { type: 'string' },
      description: "That country's own supply codes for the medicine (PH rx|otc|hr, SG rx|pharmacy|general); several when it varies by product",
    },
    singles: { type: 'integer' },
    combinations: { type: 'integer' },
    brands: {
      type: 'array',
      description: 'Single-ingredient products, by brand, each with its presentations (the forms and strengths the register lists)',
      items: {
        type: 'object',
        properties: { product_id: { type: 'integer' }, brand: { type: 'string' }, presentations },
      },
    },
    combos: {
      type: 'array',
      description: 'Combination products, with their other ingredients',
      items: {
        type: 'object',
        properties: {
          product_id: { type: 'integer' },
          brand: { type: 'string' },
          others: { type: 'array', items: { type: 'string' }, description: "The other ingredients' DDInter names" },
        },
      },
    },
  },
};

const medicine = {
  type: 'object',
  properties: {
    slug: { type: 'string' },
    name: { type: 'string' },
    phName: { ...nullableString, description: 'The name to title it by where the Philippine formulary calls it otherwise (Paracetamol); null: its DDInter name' },
    aliases: { type: 'array', items: { type: 'string' } },
    classes: {
      type: 'array',
      description: 'Every ATC class, the display class first',
      items: { type: 'object', properties: { atc_code: nullableString, class_name: { type: 'string' } } },
    },
    formulary: { type: 'boolean' },
    formularyRecord: {
      type: 'object',
      description: "What the documents show about the base medicine's PNDF listing",
      properties: {
        editions: {
          type: 'array',
          description: 'The editions that list it, oldest first',
          items: { type: 'object', properties: { source: { type: 'string' }, label: { type: 'string' } } },
        },
        added: {
          type: ['object', 'null'],
          description: 'The DOH Department Circular that added it, with the date printed on it; null when none is recorded',
          properties: { circular: { type: 'string' }, issued: { type: 'string' }, url: { type: 'string' } },
        },
      },
    },
    usBoxedWarning: {
      type: ['object', 'null'],
      description: "The boxed warning of the latest US prescribing label (openFDA) among the medicine's single-ingredient "
        + 'US products, as published; null when none has one. A combination\'s label never counts',
      properties: {
        setId: { type: 'string', description: "The label's DailyMed set id" },
        effective: { type: 'string', description: 'YYYY-MM-DD' },
        text: { type: 'string' },
      },
    },
    requested: { ...nullableString, description: 'The section the key named, when it was a DDInter route entry ("Hydrocortisone (topical)" -> topical)' },
    sections: {
      type: 'array',
      description: 'The plain medicine first (section null), then its routes',
      items: {
        type: 'object',
        properties: {
          section: nullableString,
          drugName: { type: 'string', description: "DDInter's name for the entry" },
          formulary: { type: 'boolean' },
          countries: { type: 'array', items: country },
        },
      },
    },
  },
};

async function routes(fastify) {
  fastify.get('/api/public/medicines', {
    schema: {
      tags: ['Public'],
      summary: 'Browse the medicines MedGuard holds (no auth)',
      description:
        'One row per base medicine: a DDInter route entry ("Hydrocortisone (topical)") is a section of its '
        + "base's page, not a row, and its products are counted with the base. Identity only: names, class, "
        + 'formulary listing and product counts. It does NOT say whether two medicines are safe together.',
      querystring: {
        type: 'object',
        properties: {
          country: { type: 'string', enum: ['PH', 'SG', 'US'], description: 'Only medicines with a live product there' },
          letter: { type: 'string', pattern: '^[A-Za-z]$', description: "The name's first letter" },
          group: { type: 'string', pattern: '^([A-Za-z]|none)$', description: "ATC first-level group, or none for no class on file" },
          limit: { type: 'integer', minimum: 1, maximum: 200, default: 100 },
          offset: { type: 'integer', maximum: 2147483647, minimum: 0, default: 0 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: medicineRow },
            total: { type: 'integer', description: 'Rows matching, before paging' },
            counts: countryCounts,
          },
        },
        ...publicErrors,
      },
    },
    config: publicRateLimit,
  }, async (request) => {
    const { country: c, letter, group, limit, offset } = request.query;
    const { rows, total, counts } = await listMedicines(fastify.pg, {
      country: c ?? null, letter: letter ?? null, group: group ? group.toUpperCase().replace('NONE', 'none') : null, limit, offset,
    });
    return { success: true, data: rows, total, counts };
  });

  fastify.get('/api/public/medicines/:key', {
    schema: {
      tags: ['Public'],
      summary: "One medicine's page: forms, brands and supply class by country (no auth)",
      description:
        'The key is the medicine\'s slug or a DDInter drug name (a route entry such as "Hydrocortisone (topical)" '
        + "answers with its base medicine and says which section it named). Identity only: it does NOT say whether "
        + 'two medicines are safe together.',
      params: {
        type: 'object',
        required: ['key'],
        properties: { key: { type: 'string', minLength: 1, maxLength: 200 } },
      },
      response: { 200: objectResponse(medicine), 404: notFound, ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request, reply) => {
    const found = await getMedicine(fastify.pg, request.params.key);
    if (!found) return reply.code(404).send({ success: false, error: 'Medicine not found' });
    return { success: true, data: found };
  });
}

export default routes;
