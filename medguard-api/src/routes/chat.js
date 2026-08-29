// Layer 6 (AI orchestration). Fastify stays the single front door: the SPA sees one
// origin, one CORS policy and one auth model, and this route proxies the authenticated
// pharmacist's question to the Google ADK agent in medguard-agent/.
//
// The agent's only data path is medguard-mcp, so nothing here touches the service layer
// or the database. `tool_calls` comes back with the answer deliberately: an answer with
// no lookups behind it is the failure this architecture exists to prevent, and the
// caller can see the difference.
//
// With MEDGUARD_AGENT_URL unset the route still answers 501. A missing agent is a
// deployment state, not an error, and saying so is better than a timeout.
import config from '../config/index.js';
import { commonErrors, errorResponse } from './schemas.js';

async function routes(fastify) {
  fastify.post('/api/chat', {
    schema: {
      tags: ['Agent'],
      summary: 'Natural-language enquiry, answered only from the reference lookups',
      description:
        'Proxies to the Google ADK agent, which reaches data only through the MedGuard MCP '
        + 'tools. Severity values are relayed from the lookup, never generated. Returns 501 '
        + 'when the agent is not deployed.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['message'],
        properties: {
          message: {
            type: 'string',
            minLength: 1,
            maxLength: 2000,
            description: 'The pharmacist\'s question',
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                answer: { type: 'string' },
                grounded: { type: 'boolean', description: 'Whether any lookup ran behind this answer' },
                tool_calls: {
                  type: 'array',
                  description: 'The MedGuard lookups the answer was composed from',
                  items: {
                    type: 'object',
                    properties: {
                      tool: { type: 'string' },
                      args: { type: 'object', additionalProperties: true },
                    },
                  },
                },
              },
            },
          },
        },
        403: { ...errorResponse, description: 'Not a pharmacist account' },
        501: { ...errorResponse, description: 'The agent is not deployed' },
        502: { ...errorResponse, description: 'The agent could not be reached' },
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticatePharmacist],
  }, async (request, reply) => {
    if (!config.agent.url) {
      return reply.code(501).send({
        success: false,
        error: 'Chat is not enabled on this deployment. MEDGUARD_AGENT_URL is not configured.',
      });
    }

    let res;
    try {
      res = await fetch(`${config.agent.url}/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: request.body.message }),
        signal: AbortSignal.timeout(config.agent.timeoutMs),
      });
    } catch (err) {
      request.log.error({ err }, 'agent unreachable');
      return reply.code(502).send({
        success: false,
        error: 'The enquiry agent could not be reached. No lookup was performed.',
      });
    }

    const body = await res.json().catch(() => null);
    if (!res.ok || !body) {
      request.log.error({ status: res.status, body }, 'agent returned an error');
      return reply.code(502).send({
        success: false,
        error: 'The enquiry agent returned an error. No answer can be given.',
      });
    }

    return {
      success: true,
      data: {
        answer: body.answer,
        grounded: Boolean(body.grounded),
        tool_calls: body.tool_calls || [],
      },
    };
  });
}

export default routes;
