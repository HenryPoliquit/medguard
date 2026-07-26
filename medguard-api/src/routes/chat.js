// Layer 4 (AI orchestration) — DEFERRED.
//
// This endpoint will take a pharmacist's natural-language question, let a model
// call the MCP tools (which wrap the same interaction/drug services), and return
// an answer composed ONLY from the looked-up reference data — never adding
// clinical reasoning beyond what the tools return. The LLM provider is not yet
// chosen, so the route is scaffolded and returns 501 until it is wired.
import { commonErrors, errorResponse } from './schemas.js';

async function routes(fastify) {
  fastify.post('/api/chat', {
    schema: {
      tags: ['Agent'],
      summary: 'Natural-language enquiry (not implemented)',
      description:
        'Will proxy to a Google ADK agent that answers only from the MCP tools\' output. '
        + 'Returns 501 until that agent is built.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: { message: { type: 'string', description: 'The pharmacist\'s question' } },
      },
      response: {
        501: { ...errorResponse, description: 'Not implemented yet' },
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    return reply.code(501).send({
      success: false,
      error: 'Chat is not enabled yet. The AI orchestration layer is pending provider selection.',
    });
  });
}

export default routes;