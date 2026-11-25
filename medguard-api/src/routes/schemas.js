// Shared route-schema fragments so the routes can't drift — and, since @fastify/swagger
// generates the OpenAPI spec from exactly these, so the published docs can't drift from
// the code either.
//
// IMPORTANT: `response` schemas are ENFORCED, not just documentation. Fastify serializes
// through fast-json-stringify, which DROPS any property not declared here. Adding a field
// to a service without adding it below means the field silently disappears from the API.
// The trade is deliberate: it also guarantees the public routes can never leak an
// interaction field, whatever a future service change returns.

// ---------- request fragments ----------

// :name path param — identical across GET /api/drugs/:name and /api/public/drugs/:name.
const nameParams = {
  params: {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string', minLength: 1, maxLength: 200 } },
  },
};

// Drug-search querystring. The authenticated and public routes differ only in the
// limit ceiling/default and whether the query string is length-capped.
function searchSchema({ maxLimit, defaultLimit, qMaxLength } = {}) {
  const q = { type: 'string', description: 'Substring match on name, generic, or brand' };
  if (qMaxLength) q.maxLength = qMaxLength;
  return {
    querystring: {
      type: 'object',
      properties: {
        q,
        limit: { type: 'integer', minimum: 1, maximum: maxLimit, default: defaultLimit },
      },
    },
  };
}

// ---------- response fragments ----------

// Enrichment is best-effort (RxNorm resolves ~96.6% of drugs), so every enriched column
// is genuinely nullable. Declaring them as a plain string would make fast-json-stringify
// coerce NULL to "" — silently inventing data.
const nullableString = { type: ['string', 'null'] };

// The one error envelope, produced by src/plugins/errorHandler.js for every failure.
const errorResponse = {
  type: 'object',
  properties: {
    success: { type: 'boolean', enum: [false] },
    error: { type: 'string' },
    fields: {
      type: 'object',
      additionalProperties: { type: 'string' },
      description: 'A refused form field, by name, with why',
    },
  },
};

// A form field the schema refused: `fields` says which, in words for a reader.
const refused = { ...errorResponse, description: 'A field was refused; `fields` says which and why' };

// 401 is possible on every authenticated route; 500 on every route at all.
const commonErrors = {
  401: { ...errorResponse, description: 'Missing or invalid credentials' },
  500: { ...errorResponse, description: 'Internal server error' },
};

const notFound = { ...errorResponse, description: 'Not found' };

// A registered product MedGuard cannot check, because an ingredient is not a DDInter drug.
// Never a finding: nothing was checked for it (spec §6.3).
const heldBackRow = {
  type: 'object',
  properties: {
    brand: { type: 'string' },
    country_code: { type: 'string' },
    source: { type: 'string' },
    ingredients_known: { type: 'array', items: { type: 'string' }, description: 'The ingredients DDInter does hold' },
    ingredients_missing: {
      type: 'array',
      description: 'The ingredients that hold it back, each with why: not-in-ddinter (reviewed: DDInter has no data for it), '
        + "variants-only (DDInter holds it only as route or form variants, and the register does not say which), or "
        + "unmatched-text (MedGuard could not match the register's ingredient text)",
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          reason: { type: 'string', enum: ['not-in-ddinter', 'variants-only', 'unmatched-text'] },
        },
      },
    },
  },
};

// 404 for a name not in the reference data, with the registered products of that name
// MedGuard holds back, if any: still not found, but now saying why.
const heldBackNotFound = {
  ...errorResponse,
  description: 'Not in the reference data. held_back lists registered products of this name that cannot be checked, and why.',
  properties: { ...errorResponse.properties, held_back: { type: 'array', items: heldBackRow } },
};

// What a product comes as, per registration: the register's own strength and form text, and
// the dosage form and route read from it. Null is unknown, never a guess. Identity only.
const presentations = {
  type: 'array',
  description: "A product's presentations: the register's strength and form, the form and route read from it, the country, and the strength of each ingredient",
  items: {
    type: 'object',
    properties: {
      label: { type: 'string' },
      dosage_form: { ...nullableString, description: 'tablet, capsule, syrup, solution, cream, …; null when unrecognised' },
      route: { ...nullableString, description: 'oral, topical, ophthalmic, otic, nasal, inhalation, parenteral, rectal, vaginal or transdermal; null when not stated' },
      country: { type: 'string', description: 'ISO 3166-1 alpha-2 of the register that lists it: the same label in two countries is two presentations' },
      strengths: {
        type: ['array', 'null'],
        description: "One strength per active ingredient, in the register's order; null when the register's strengths could not be paired with the ingredients (never guessed)",
        items: {
          type: 'object',
          properties: {
            ingredient: { type: 'string', description: "The ingredient as a profile names it: its generic name, else the lower-cased drug name" },
            strength: { type: 'string', description: 'Normalised spacing and case only, never a converted number or unit' },
          },
        },
      },
    },
  },
};

// A row from GET /api/drugs. `matched_brand` appears only when the query matched a brand
// rather than the drug/generic name, so it is present-but-null or absent.
// A drug row is found by the drug's own names; a product row by its brand
// (docs/audit/2026-10-21-combination-products-spec.md). Drug rows come first.
const drugSearchRow = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['drug', 'combination', 'product'] },
    name: { type: 'string', description: 'A combination row: the approved combination name, e.g. Co-amoxiclav' },
    drug_id: { type: 'integer' },
    drug_name: { type: 'string' },
    generic_name: nullableString,
    matched_alias: { ...nullableString, description: 'The alternative name (INN/BAN) the query hit, e.g. Paracetamol for Acetaminophen. Not a brand.' },
    product_id: { type: 'integer', description: 'A product row: the id to check or profile it by' },
    brand: { type: 'string', description: 'A product row: the brand the query hit' },
    country_codes: { type: 'array', items: { type: 'string' }, description: 'A product row: the countries listing this brand with these ingredients. A combination row: the countries with any product of its set' },
    ingredients: { type: 'array', items: { type: 'string' }, description: 'A product or combination row: the drugs it contains' },
    presentations,
  },
};

// One of the products a name could mean, when it means several.
const ambiguousCandidate = {
  type: 'object',
  properties: {
    productId: { type: 'integer' },
    brand: { type: 'string' },
    countryCodes: { type: 'array', items: { type: 'string' } },
    ingredients: { type: 'array', items: { type: 'string' } },
  },
};

// 409: the name matches several products with different ingredients. Nothing was looked
// up; name one, by its product id.
const ambiguousResponse = {
  type: 'object',
  description: 'The name matches several products with different ingredients. Name one by its product id.',
  properties: {
    success: { type: 'boolean' },
    error: { type: 'string' },
    candidates: { type: 'array', items: ambiguousCandidate },
  },
};

// A pair row from POST /api/interactions/check — both sides, with ATC class for each.
// The SPA renders every field here (SeverityBlock.vue).
// Which entered medicines a pair came through (src/services/attribution.js). Not a
// severity: `between` is what the user combined, `inside` what a product's maker did.
const pairSources = {
  between: {
    type: 'array',
    description: 'Pairs of entered medicines that bring these two drugs together',
    items: { type: 'array', items: { type: 'string' } },
  },
  inside: {
    type: 'array',
    description: 'Entered products that contain both drugs themselves',
    items: { type: 'string' },
  },
};

const interactionPairRow = {
  type: 'object',
  properties: {
    drug_1: { type: 'string' },
    drug_2: { type: 'string' },
    class_atc_1: nullableString,
    class_name_1: nullableString,
    class_atc_2: nullableString,
    class_name_2: nullableString,
    severity: { type: 'string', enum: ['critical', 'caution'], description: 'Fixed lookup from the DDInter level — never model-generated' },
    level: { type: 'string', description: 'Raw DDInter level: Major | Moderate | Minor | Unknown' },
    mechanism: { ...nullableString, description: "DDInter's mechanism flags, ';'-joined (metabolism;synergistic_effect); null where DDInter gives none" },
    ...pairSources,
  },
};

// A row from GET /api/interactions/:drug. Names only the OTHER drug — the queried one is
// implicit, and repeating it per row was ~37% of the payload.
const interactionListRow = {
  type: 'object',
  properties: {
    drug: { type: 'string', description: 'The other drug in the pair' },
    class_atc: nullableString,
    class_name: nullableString,
    severity: { type: 'string', enum: ['critical', 'caution'] },
    level: { type: 'string' },
  },
};

const severityCounts = {
  type: 'object',
  description: 'Totals for the whole matching set, not just this page',
  properties: {
    critical: { type: 'integer' },
    caution: { type: 'integer' },
  },
};

// Wraps a list payload in the standard envelope.
function listResponse(itemSchema, extra = {}) {
  return {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: { type: 'array', items: itemSchema },
      count: { type: 'integer', description: 'Rows in this response' },
      ...extra,
    },
  };
}

// 403 is new with the two-tier account model: the credential is valid, the tier is
// not. Distinct from 401 on purpose — retrying with a fresh token will not help.
const forbidden = { ...errorResponse, description: 'Valid credential, wrong account tier' };

// Wraps a single-object payload in the standard envelope.
function objectResponse(dataSchema) {
  return {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: dataSchema,
    },
  };
}

// The parts of a check's answer beside its interactions, shared by POST
// /api/interactions/check and the shelf check so the two cannot drift. Two say what was NOT
// looked up (unresolved, ambiguous); the rest are findings that carry no severity.
const checkExtras = {
  unresolved: {
    type: 'array',
    items: { type: 'string' },
    description: 'Supplied names that matched no drug, in the spelling given',
  },
  ambiguous: {
    type: 'array',
    description:
      'Names that match several products with different ingredients. Nothing was checked for '
      + 'them: this is not a finding of compatibility. Name one product (by its product_id) to check it.',
    items: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        candidates: { type: 'array', items: ambiguousCandidate },
      },
    },
  },
  heldBack: {
    type: 'array',
    description:
      'Unresolved names that are registered products MedGuard holds back, each with its products and why. '
      + 'Nothing was checked for them: not a finding of compatibility.',
    items: {
      type: 'object',
      properties: { name: { type: 'string' }, products: { type: 'array', items: heldBackRow } },
    },
  },
  unpublished: {
    type: 'array',
    description:
      'Pairs whose absence carries no information: DDInter holds nothing for either drug, '
      + 'neither in its files (which omit ATC C, G, J, M, N and S) nor on its website, so '
      + 'no lookup of that pair was possible. This is not a finding of compatibility '
      + 'and not a severity.',
    items: {
      type: 'object',
      properties: {
        drug_1: { type: 'string' },
        drug_2: { type: 'string' },
        ...pairSources,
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
  sameIngredient: {
    type: 'array',
    description:
      'One drug reached through two or more entered medicines: the same ingredient taken twice. '
      + 'A classification, not a severity and not an interaction.',
    items: {
      type: 'object',
      properties: {
        drug: { type: 'string' },
        entries: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  entries: {
    type: 'array',
    description: 'What was entered, as resolved: each drug or product with its ingredients',
    items: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        kind: { type: 'string', enum: ['drug', 'product', 'combination'] },
        productId: { type: ['integer', 'null'] },
        ingredients: { type: 'array', items: { type: 'string' } },
      },
    },
  },
};

// The service's entries without the internal drug ids, which no caller needs.
const publicEntries = (entries) => entries.map((e) => ({
  name: e.name, kind: e.kind, productId: e.productId, ingredients: e.ingredients.map((i) => i.drugName),
}));

export {
  checkExtras,
  publicEntries,
  ambiguousCandidate,
  ambiguousResponse,
  nameParams,
  searchSchema,
  nullableString,
  errorResponse,
  refused,
  commonErrors,
  notFound,
  heldBackRow,
  heldBackNotFound,
  forbidden,
  drugSearchRow,
  presentations,
  interactionPairRow,
  interactionListRow,
  severityCounts,
  listResponse,
  objectResponse,
};