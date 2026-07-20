// Shared route-schema fragments so the drugs and public routes can't drift.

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
  const q = { type: 'string' };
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

module.exports = { nameParams, searchSchema };
