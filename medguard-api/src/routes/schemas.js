// Response schemas are enforced: fast-json-stringify drops any undeclared field, which also keeps
// interaction fields off public routes.


const nameParams = {
  params: {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string', minLength: 1, maxLength: 200 } },
  },
};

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


// Enrichment is best-effort, so enriched columns are nullable; a plain string would turn NULL into
// "".
const nullableString = { type: ['string', 'null'] };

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

const refused = { ...errorResponse, description: 'A field was refused; `fields` says which and why' };

const commonErrors = {
  401: { ...errorResponse, description: 'Missing or invalid credentials' },
  500: { ...errorResponse, description: 'Internal server error' },
};

const notFound = { ...errorResponse, description: 'Not found' };

// Never a finding: nothing was checked for it.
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

const heldBackNotFound = {
  ...errorResponse,
  description: 'Not in the reference data. held_back lists registered products of this name that cannot be checked, and why.',
  properties: { ...errorResponse.properties, held_back: { type: 'array', items: heldBackRow } },
};

// Null is unknown, never a guess.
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

// matched_brand appears only when the query matched a brand. Drug rows come first.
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

const ambiguousCandidate = {
  type: 'object',
  properties: {
    productId: { type: 'integer' },
    brand: { type: 'string' },
    countryCodes: { type: 'array', items: { type: 'string' } },
    ingredients: { type: 'array', items: { type: 'string' } },
  },
};

const ambiguousResponse = {
  type: 'object',
  description: 'The name matches several products with different ingredients. Name one by its product id.',
  properties: {
    success: { type: 'boolean' },
    error: { type: 'string' },
    candidates: { type: 'array', items: ambiguousCandidate },
  },
};

// `between` is what the user combined, `inside` what a product's maker did; neither is a severity.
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

// Names only the other drug; repeating the queried one was ~37% of the payload.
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

// Valid credential, wrong tier: a fresh token will not help.
const forbidden = { ...errorResponse, description: 'Valid credential, wrong account tier' };

function objectResponse(dataSchema) {
  return {
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: dataSchema,
    },
  };
}

// Shared by both checks so they cannot drift. unresolved and ambiguous were NOT looked up.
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