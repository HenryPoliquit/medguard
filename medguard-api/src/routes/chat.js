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
import { createHash } from 'node:crypto';
import config from '../config/index.js';
import { reserveChatTurn, releaseChatTurn } from '../services/chat.js';
import { commonErrors, errorResponse, refused } from './schemas.js';

// This is the only route where a request costs money, so it carries its own limits on top
// of the global one. The burst limit is keyed on the caller's credential rather than their
// IP: the global limiter keys on IP, and a roomful of pharmacists demoing from one wifi
// NAT would share a single bucket on the one endpoint where that matters most. The token
// is hashed because the limiter keeps its keys in memory and a bearer token is a
// credential. A request with no credential falls back to IP and is about to be 401'd
// anyway.
//
// This is burst control only. The limit that protects the bill is the per-account daily
// quota below, which lives in the database because this instance does not.
const chatRateLimit = {
  rateLimit: {
    max: config.chat.rateMax,
    timeWindow: '1 minute',
    keyGenerator: (request) => (request.headers.authorization
      ? createHash('sha256').update(request.headers.authorization).digest('hex')
      : request.ip),
  },
};

// Cloud Run to Cloud Run calls need an identity token minted for the target service as
// its audience; the metadata server issues one. This matters because the agent is
// deployed with authentication REQUIRED. It holds MEDGUARD_SERVICE_KEY, so a publicly
// reachable agent would hand interaction data to anyone who posted to it, bypassing the
// pharmacist tier entirely — the boundary this route's own auth hook enforces.
//
// K_SERVICE is set only on Cloud Run. Locally there is no metadata server and the agent
// runs on localhost unexposed, so the call goes out unauthenticated, which is correct.
// ponytail: no token cache. One metadata call per chat request is sub-millisecond
// against a model call measured in seconds; add caching if that stops being true.
async function agentIdToken(audience) {
  if (!process.env.K_SERVICE) return null;
  try {
    const res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/'
      + `default/identity?audience=${encodeURIComponent(audience)}`,
      { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(3000) },
    );
    return res.ok ? (await res.text()).trim() : null;
  } catch {
    return null;
  }
}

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
          history: {
            type: 'array',
            maxItems: 3,
            description: 'The earlier turns of this conversation, oldest first, so a follow-up can be understood. '
              + 'Held by the client and stored nowhere. Capped, since it is paid for on every model call in the turn.',
            items: {
              type: 'object',
              required: ['question'],
              properties: {
                question: { type: 'string', minLength: 1, maxLength: 2000 },
                answer: { type: 'string', maxLength: 2000, description: 'Left out when the answer had no lookup behind it' },
              },
            },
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
                refused: { type: 'boolean', description: "The answer is the agent's fixed refusal, exactly, and states nothing about a medicine" },
                remaining: {
                  type: 'integer',
                  description: 'Chat turns left on this account today, out of CHAT_DAILY_MAX',
                },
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
        400: refused,
        403: { ...errorResponse, description: 'Not a pharmacist account' },
        429: { ...errorResponse, description: 'Burst limit, or the daily quota is spent' },
        501: { ...errorResponse, description: 'The agent is not deployed' },
        502: { ...errorResponse, description: 'The agent could not be reached' },
        503: { ...errorResponse, description: "The model is busy (Google's usage limit); no answer was given" },
        ...commonErrors,
      },
    },
    config: chatRateLimit,
    preValidation: [fastify.authenticatePharmacist],
  }, async (request, reply) => {
    if (!config.agent.url) {
      return reply.code(501).send({
        success: false,
        error: 'Chat is not enabled on this deployment. MEDGUARD_AGENT_URL is not configured.',
      });
    }

    // Reserved before the call, not after: a turn that reaches the model has been paid
    // for whether or not the answer comes back, and erring toward under-spending is the
    // right direction on someone else's budget. The 501 above is checked first, so a
    // deployment with no agent configured never spends anybody's allowance.
    const quota = await reserveChatTurn(request.server.pg, request.appUser.user_id,
      config.chat.dailyMax);
    if (!quota.allowed) {
      return reply.code(429).send({
        success: false,
        error: `Daily chat limit reached (${quota.max} questions). `
          + 'It resets at midnight UTC. The interaction checker is not limited.',
      });
    }

    const idToken = await agentIdToken(config.agent.url);

    let res;
    try {
      res = await fetch(`${config.agent.url}/ask`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(idToken ? { authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ message: request.body.message, history: request.body.history }),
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
    // The model refused for quota: a failure, said plainly. The turn is given back only if
    // no model call had answered; one that had was billed, and stays counted.
    if (res.status === 503 && body?.error === 'model_busy') {
      if (body.billed === false) await releaseChatTurn(request.server.pg, request.appUser.user_id, quota.day);
      return reply.code(503).send({
        success: false,
        error: "The model is busy (Google's usage limit). Try again in a minute. No answer was given.",
      });
    }
    // A reply with no answer in it is a failure too: it would show as a blank answer.
    if (!res.ok || !body || typeof body.answer !== 'string' || !body.answer.trim()) {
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
        refused: Boolean(body.refused),
        remaining: quota.remaining,
        tool_calls: body.tool_calls || [],
      },
    };
  });
}

export default routes;
