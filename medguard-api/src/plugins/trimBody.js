import fp from 'fastify-plugin';

// Trimmed before the schema, so `minLength: 1` refuses a value of spaces.
const trim = (value) => (typeof value === 'string' ? value.trim() : value);

export default fp(async function trimBody(fastify) {
  fastify.addHook('preValidation', async ({ body }) => {
    if (!body || typeof body !== 'object') return;
    for (const key of Object.keys(body)) {
      body[key] = Array.isArray(body[key]) ? body[key].map(trim) : trim(body[key]);
    }
  });
});
