import config from '../config/index.js';
import {
  listApplications, decide, listDomains, addDomain, editDomain, publishDomain, unpublishDomain, deleteDomain,
} from '../services/admin.js';
import { defaultGetBucket } from '../services/photos.js';
import { rejectWaitingOf } from '../services/photoSubmissions.js';
import { commonErrors, errorResponse, refused, nullableString, notFound } from './schemas.js';

// The site administrator's routes (docs/audit/2026-10-27-professional-access-spec.md §6–7): the
// professional applications and the decisions on them, and the work-email domains, managed from the
// page since 2026-11-06 (docs/audit/2026-11-06-email-domains-spec.md; the table's own CHECKs refuse
// public mail and malformed names, whatever the API sends). Every route is behind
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
  properties: { userId: { type: 'integer', maximum: 2147483647, minimum: 1 } },
};

const reasonBody = {
  type: 'object',
  properties: { reason: { type: 'string', maxLength: 200, description: 'Shown to the applicant' } },
};

// The application as the page showed it: a decision lands only on what the administrator read.
const seen = {
  type: 'object',
  required: ['status', 'licenceNo', 'fullName', 'profession'],
  properties: {
    status: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
    licenceNo: { type: ['string', 'null'], maxLength: 20 },
    fullName: { type: ['string', 'null'], maxLength: 120 },
    profession: { type: ['string', 'null'], maxLength: 20 },
  },
};
const decisionBody = (withReason) => ({
  type: 'object',
  required: ['seen'],
  properties: { ...(withReason ? reasonBody.properties : {}), seen },
});

// A work-email domain as the page sees it. The two counts come only with the list.
const domainRow = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    domain: { type: 'string' },
    institution: nullableString,
    note: { ...nullableString, description: 'Seen only by the administrator' },
    status: { type: 'string', enum: ['draft', 'published', 'unpublished'] },
    changed_by: { ...nullableString, description: 'Who last published or unpublished it' },
    changed_at: { type: ['string', 'null'], format: 'date-time' },
    created_at: { type: 'string', format: 'date-time' },
    accounts: { type: 'integer', description: 'Accounts with an email on this domain' },
    through_domain: { type: 'integer', description: 'People with access only through this domain' },
    removed: { type: 'integer', description: 'On unpublish: approvals taken back' },
    pending: { type: 'integer', description: 'On unpublish: approvals returned to waiting, since an application was behind them' },
  },
};
const domainBody = {
  type: 'object',
  required: ['domain'],
  additionalProperties: false,
  properties: {
    domain: { type: 'string', minLength: 1, maxLength: 260, description: 'Normalised: trimmed, lower-cased, a leading @ dropped' },
    institution: { type: ['string', 'null'], maxLength: 160 },
    note: { type: ['string', 'null'], maxLength: 200 },
  },
};
const domainParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'integer', maximum: 2147483647, minimum: 1 } },
};
const one = { type: 'object', properties: { success: { type: 'boolean' }, data: domainRow } };
const conflict = { ...errorResponse, description: 'The state does not allow it, or the domain is already listed' };
const domainErrors = { 403: forbidden, 404: { ...notFound, description: 'No such domain' }, 409: conflict, ...commonErrors };

async function routes(fastify, { bucketName = config.photos.bucket, getBucket = defaultGetBucket } = {}) {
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
    preValidation: [fastify.authenticateAdmin],
  }, async () => ({ success: true, data: await listApplications(fastify.pg) }));

  for (const decision of ['approve', 'reject', 'revoke']) {
    fastify.post(`/api/admin/applications/:userId/${decision}`, {
      schema: {
        tags: ['Admin'],
        summary: `${decision[0].toUpperCase()}${decision.slice(1)} an application (administrator only)`,
        description: decision === 'approve'
          ? 'Grants the professional tier on the account\'s next request.'
          : 'Keeps or returns the account to a patient, with an optional reason the applicant sees; '
            + 'also blocks approval by a work-email domain for that email, and rejects the photos they '
            + 'sent that are still waiting, deleting their images.',
        security: [{ bearerAuth: [] }],
        params: userParams,
        body: decisionBody(decision !== 'approve'),
        response: {
          200: { type: 'object', properties: { success: { type: 'boolean' }, data: row } },
          400: refused,
          403: forbidden,
          404: notFound,
          409: { ...errorResponse, description: 'The application changed after the page was read' },
          ...commonErrors,
        },
      },
      preValidation: [fastify.authenticateAdmin],
    }, async (request, reply) => {
      const decided = await decide(fastify.pg, {
        userId: request.params.userId,
        decision,
        reason: request.body.reason ?? null,
        adminUid: request.user.uid,
        seen: request.body.seen,
      });
      if (!decided) return reply.code(404).send({ success: false, error: 'Application not found' });
      // A waiting photo stands on a checked licence, so it does not outlive the access. The decision is
      // committed already: nothing here, the bucket lookup included, may fail it or change its answer.
      if (decision !== 'approve' && bucketName) {
        try {
          await rejectWaitingOf(fastify.pg, await getBucket(bucketName), {
            userId: request.params.userId, adminUid: request.user.uid, log: request.log,
          });
        } catch (err) {
          request.log.error({ err, userId: request.params.userId }, 'waiting photos could not be rejected');
        }
      }
      return { success: true, data: decided };
    });
  }

  fastify.get('/api/admin/domains', {
    schema: {
      tags: ['Admin'],
      summary: 'The work-email domains in every state, with their counts (administrator only)',
      security: [{ bearerAuth: [] }],
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' }, data: { type: 'array', items: domainRow } } },
        403: forbidden,
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async () => ({ success: true, data: await listDomains(fastify.pg) }));

  // Every route authenticates before validation (preValidation, not preHandler), so a stranger is
  // refused and never learns from a 400 what the form expects (test/auth-order.test.js).
  fastify.post('/api/admin/domains', {
    schema: {
      tags: ['Admin'],
      summary: 'Add a work-email domain as a draft, which gives no one access (administrator only)',
      security: [{ bearerAuth: [] }],
      body: domainBody,
      response: { 200: one, 400: refused, ...domainErrors },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request) => ({ success: true, data: await addDomain(fastify.pg, request.body) }));

  fastify.put('/api/admin/domains/:id', {
    schema: {
      tags: ['Admin'],
      summary: 'Edit a draft or an unpublished domain; a published one answers 409 (administrator only)',
      security: [{ bearerAuth: [] }],
      params: domainParams,
      body: domainBody,
      response: { 200: one, 400: refused, ...domainErrors },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request) => ({ success: true, data: await editDomain(fastify.pg, request.params.id, request.body) }));

  fastify.post('/api/admin/domains/:id/publish', {
    schema: {
      tags: ['Admin'],
      summary: 'Publish a domain: every verified email on it, signed in with a password, gets professional access (administrator only)',
      security: [{ bearerAuth: [] }],
      params: domainParams,
      response: { 200: one, ...domainErrors },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request) => ({ success: true, data: await publishDomain(fastify.pg, request.params.id, request.user.uid) }));

  fastify.post('/api/admin/domains/:id/unpublish', {
    schema: {
      tags: ['Admin'],
      summary: 'Unpublish a domain and take back the access it alone gave (administrator only)',
      security: [{ bearerAuth: [] }],
      params: domainParams,
      response: { 200: one, ...domainErrors },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request) => ({ success: true, data: await unpublishDomain(fastify.pg, request.params.id, request.user.uid) }));

  fastify.delete('/api/admin/domains/:id', {
    schema: {
      tags: ['Admin'],
      summary: 'Delete a draft or an unpublished domain for good; a published one answers 409 (administrator only)',
      security: [{ bearerAuth: [] }],
      params: domainParams,
      response: { 200: { type: 'object', properties: { success: { type: 'boolean' } } }, ...domainErrors },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request) => {
    await deleteDomain(fastify.pg, request.params.id);
    return { success: true };
  });
}

export default routes;
