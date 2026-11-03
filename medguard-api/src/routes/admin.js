import { listApplications, decide, listDomains } from '../services/admin.js';
import { commonErrors, errorResponse, refused, nullableString, notFound } from './schemas.js';

// The site administrator's routes (docs/audit/2026-10-27-professional-access-spec.md §6–7): the
// professional applications and the decisions on them, and the work-email domains, read-only (the
// database itself stops the API from writing pharmacist_domains). Every route is behind
// authenticateAdmin: anyone else, an approved professional included, gets 403. The response
// schemas are the boundary of what leaves: an application row and nothing else.
const forbidden = { ...errorResponse, description: 'Not the site administrator' };

const row = {
  type: 'object',
  properties: {
    user_id: { type: 'integer' },
    email: { type: 'string' },
    full_name: nullableString,
    licence_no: nullableString,
    profession: { ...nullableString, description: 'doctor, nurse or pharmacist; null for a row a work-email domain approved' },
    institution: nullableString,
    status: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
    created_at: { type: 'string', format: 'date-time' },
    decided_by: nullableString,
    decided_at: { type: ['string', 'null'], format: 'date-time' },
    decision_reason: nullableString,
  },
};

const userParams = {
  type: 'object',
  required: ['userId'],
  properties: { userId: { type: 'integer', minimum: 1 } },
};

const reasonBody = {
  type: 'object',
  properties: { reason: { type: 'string', maxLength: 200, description: 'Shown to the applicant' } },
};

async function routes(fastify) {
  fastify.get('/api/admin/applications', {
    schema: {
      tags: ['Admin'],
      summary: 'Professional applications, by status (administrator only)',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                pending: { type: 'array', items: row },
                approved: { type: 'array', items: row },
                rejected: { type: 'array', items: row },
                counts: { type: 'object', properties: { pending: { type: 'integer' } } },
              },
            },
          },
        },
        403: forbidden,
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticateAdmin],
  }, async () => ({ success: true, data: await listApplications(fastify.pg) }));

  for (const decision of ['approve', 'reject', 'revoke']) {
    fastify.post(`/api/admin/applications/:userId/${decision}`, {
      schema: {
        tags: ['Admin'],
        summary: `${decision[0].toUpperCase()}${decision.slice(1)} an application (administrator only)`,
        description: decision === 'approve'
          ? 'Grants the professional tier on the account\'s next request.'
          : 'Keeps or returns the account to a patient, with an optional reason the applicant sees; '
            + 'also blocks approval by a work-email domain for that email.',
        security: [{ bearerAuth: [] }],
        params: userParams,
        ...(decision === 'approve' ? {} : { body: reasonBody }),
        response: {
          200: { type: 'object', properties: { success: { type: 'boolean' }, data: row } },
          400: refused,
          403: forbidden,
          404: notFound,
          ...commonErrors,
        },
      },
      preHandler: [fastify.authenticateAdmin],
    }, async (request, reply) => {
      const decided = await decide(fastify.pg, {
        userId: request.params.userId,
        decision,
        reason: request.body?.reason ?? null,
        adminUid: request.user.uid,
      });
      if (!decided) return reply.code(404).send({ success: false, error: 'Application not found' });
      return { success: true, data: decided };
    });
  }

  fastify.get('/api/admin/domains', {
    schema: {
      tags: ['Admin'],
      summary: 'The allowlisted work-email domains, read-only (administrator only)',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  domain: { type: 'string' },
                  institution: nullableString,
                  note: nullableString,
                  created_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
        },
        403: forbidden,
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticateAdmin],
  }, async () => ({ success: true, data: await listDomains(fastify.pg) }));
}

export default routes;
