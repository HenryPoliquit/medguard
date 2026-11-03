import fp from 'fastify-plugin';

// A value of spaces is an empty value. Trimmed before the schema runs, so `minLength: 1` refuses it
// on every route, and nothing is stored or sent to the model with spaces around it. A question of
// spaces used to pass the schema and spend a billed turn.
const trim = (value) => (typeof value === 'string' ? value.trim() : value);

export default fp(async function trimBody(fastify) {
  fastify.addHook('preValidation', async ({ body }) => {
    if (!body || typeof body !== 'object') return;
    for (const key of Object.keys(body)) {
      body[key] = Array.isArray(body[key]) ? body[key].map(trim) : trim(body[key]);
    }
  });
});
