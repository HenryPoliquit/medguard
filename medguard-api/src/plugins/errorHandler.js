const fp = require('fastify-plugin');

// One error handler for the whole API. Logs the error, then returns the standard
// { success: false, error } envelope. 4xx status codes (schema validation, rate
// limit, explicit aborts) are preserved with their own message; anything else is
// a 500 with a generic message so internals never leak. Replaces the identical
// try/catch that used to be copy-pasted into every route handler.
module.exports = fp(async function errorHandler(fastify) {
  fastify.setErrorHandler((err, request, reply) => {
    request.log.error(err);
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    reply.code(status).send({
      success: false,
      error: status === 500 ? 'Internal Server Error' : err.message,
    });
  });
});
