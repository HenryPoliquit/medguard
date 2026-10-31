import { getFormulary } from '../services/formulary.js';
import { nullableString, errorResponse, notFound, objectResponse } from './schemas.js';

// The Formulary page's endpoint (docs/audit/2026-10-31-formulary-record-spec.md §2-3):
// public, UNAUTHENTICATED and identity only, served by src/services/formulary.js, which never
// reads the interaction table. Its own per-route limit, as the other public routes; the
// response schema is enforced, which strips anything a future service change might add.
const publicRateLimit = { rateLimit: { max: 120, timeWindow: '1 minute' } };

const publicErrors = {
  400: { ...errorResponse, description: 'Invalid query' },
  429: { ...errorResponse, description: 'Rate limited — 120 requests/minute per client' },
  500: { ...errorResponse, description: 'Internal server error' },
};

const named = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'As the edition writes it, misspellings corrected' },
    drugName: { ...nullableString, description: "DDInter's name for the drug it matched (the medicine page's key); null when none" },
  },
};

const formulary = {
  type: 'object',
  properties: {
    edition: { type: 'string', description: 'The edition these names are from' },
    editions: {
      type: 'array',
      description: 'Every edition held, latest first, each with its source document',
      items: {
        type: 'object',
        properties: {
          source: { type: 'string' }, label: { type: 'string' }, title: { type: 'string' },
          url: { ...nullableString, description: 'A public copy of the document; null when none is known' },
        },
      },
    },
    changes: {
      type: 'array',
      description: 'The DOH Department Circulars that added a medicine, newest first; the same for every edition',
      items: {
        type: 'object',
        properties: {
          circular: { type: 'string' },
          issued: { type: 'string', description: 'The date printed on the circular (YYYY-MM-DD)' },
          url: { type: 'string' },
          added: { type: 'array', items: named },
        },
      },
    },
    names: {
      type: 'array',
      description: 'Every name the edition lists, A to Z',
      items: {
        type: 'object',
        properties: {
          ...named.properties,
          parts: { type: ['array', 'null'], items: named, description: "A combination's parts, each with its own drug" },
          added: { ...nullableString, description: 'The date of the circular that added it (YYYY-MM-DD), if recorded' },
        },
      },
    },
  },
};

async function routes(fastify) {
  fastify.get('/api/public/formulary', {
    schema: {
      tags: ['Public'],
      summary: 'The Philippine National Drug Formulary: its editions, changes and names (no auth)',
      description:
        'Every edition MedGuard holds with its source document, the medicines DOH circulars added since the '
        + 'November 2022 list, and every name the chosen edition lists. Identity only: it does NOT say whether '
        + 'two medicines are safe together.',
      querystring: {
        type: 'object',
        properties: {
          edition: { type: 'string', pattern: '^[a-z0-9-]{1,40}$', description: 'An edition\'s source (pndf, pndf-2022-11); the latest when omitted' },
        },
      },
      response: { 200: objectResponse(formulary), 404: notFound, ...publicErrors },
    },
    config: publicRateLimit,
  }, async (request, reply) => {
    const found = await getFormulary(fastify.pg, { edition: request.query.edition });
    if (!found) return reply.code(404).send({ success: false, error: 'No such formulary edition' });
    return { success: true, data: found };
  });
}

export default routes;
