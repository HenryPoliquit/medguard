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
  },
};

// 401 is possible on every authenticated route; 500 on every route at all.
const commonErrors = {
  401: { ...errorResponse, description: 'Missing or invalid credentials' },
  500: { ...errorResponse, description: 'Internal server error' },
};

const notFound = { ...errorResponse, description: 'Not found' };

// A row from GET /api/drugs. `matched_brand` appears only when the query matched a brand
// rather than the drug/generic name, so it is present-but-null or absent.
const drugSearchRow = {
  type: 'object',
  properties: {
    drug_id: { type: 'integer' },
    drug_name: { type: 'string' },
    generic_name: nullableString,
    matched_brand: { ...nullableString, description: 'The brand the query hit, when it was not the drug/generic name' },
    matched_alias: { ...nullableString, description: 'The alternative name (INN/BAN) the query hit, e.g. Paracetamol for Acetaminophen. Not a brand.' },
  },
};

// A pair row from POST /api/interactions/check — both sides, with ATC class for each.
// The SPA renders every field here (SeverityBlock.vue).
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

export {
  nameParams,
  searchSchema,
  nullableString,
  errorResponse,
  commonErrors,
  notFound,
  forbidden,
  drugSearchRow,
  interactionPairRow,
  interactionListRow,
  severityCounts,
  listResponse,
  objectResponse,
};