import { createHash } from 'node:crypto';
import config from '../config/index.js';
import { photoUrl, defaultGetBucket, stripJpegMetadata } from '../services/photos.js';
import { getPharmacistApplication } from '../services/users.js';
import {
  canSendPhotos, submitPhoto, listOwnSubmissions, listWaitingSubmissions, submissionImage, approveSubmission, rejectSubmission,
  withdrawSubmission,
} from '../services/photoSubmissions.js';
import { noBucket, NO_BUCKET_WORDS } from './photos.js';
import { commonErrors, errorResponse, refused, nullableString, notFound } from './schemas.js';

// Box photos sent for review (docs/audit/2026-11-14-photo-contributions-plan.md): a professional
// with a checked PRC licence sends one, and the site administrator approves or rejects it. Every
// route checks who is asking before it reads or validates anything: the sending route in
// preParsing, so a 3 MB body from a stranger is refused unread, and the administrator's in
// preValidation, so a stranger never learns from a 400 what a form expects. Both hooks run after
// the rate limiter's, so a refused request still counts against it.
const forbidden = { ...errorResponse, description: 'Not the site administrator' };
const SENDER_WORDS = 'Sending photos needs an approved account with a PRC licence number.';

const ref = { type: 'string', minLength: 1, maxLength: 64, description: 'A Philippine or Singapore registration number' };
const status = { type: 'string', enum: ['pending', 'approved', 'rejected'] };
const dataResponse = (data) => ({ type: 'object', properties: { success: { type: 'boolean' }, data } });
const idParams = { type: 'object', required: ['id'], properties: { id: { type: 'integer', maximum: 2147483647, minimum: 1 } } };

// Burst control, keyed as chat's is on a hash of the credential, not the address, so a room on one
// wifi does not share it. The day's allowance, which survives a restart, is in the database.
const sendRateLimit = {
  rateLimit: {
    max: config.photos.rateMax,
    timeWindow: '1 minute',
    keyGenerator: (request) => (request.headers.authorization
      ? createHash('sha256').update(request.headers.authorization).digest('hex')
      : request.ip),
  },
};

async function routes(fastify, { bucketName = config.photos.bucket, getBucket = defaultGetBucket } = {}) {
  // After authenticatePharmacist: the professional tier alone is not enough to send.
  async function licensedSender(request, reply) {
    const application = await getPharmacistApplication(fastify.pg, request.appUser.user_id);
    if (!canSendPhotos(application, request.appUser.email, config.photos.blockedDomains)) {
      return reply.code(403).send({ success: false, error: SENDER_WORDS });
    }
  }

  fastify.post('/api/me/photo-submissions', {
    bodyLimit: 3145728,
    schema: {
      tags: ['Account'],
      summary: 'Send a photo of a registered box for review (a professional with an approved PRC licence)',
      description: 'The photo waits, private, until the site administrator approves it; its metadata (EXIF, '
        + 'XMP, IPTC, comments) is removed before it is stored. One photo waits per box, none for a box '
        + 'that has one, and an account sends at most PHOTO_DAILY_MAX a day.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['ref', 'image', 'confirmed'],
        properties: {
          ref,
          image: { type: 'string', minLength: 1, maxLength: 2800000, description: 'A JPEG, base64' },
          confirmed: {
            type: 'boolean', const: true,
            description: "The sender took the photo, it shows no patient's details, and MedGuard may show it",
          },
        },
      },
      response: {
        201: dataResponse({
          type: 'object',
          properties: { submissionId: { type: 'integer' }, status: { type: 'string', enum: ['pending'] } },
        }),
        400: refused,
        403: { ...errorResponse, description: 'Not a professional with an approved PRC licence number' },
        404: notFound,
        409: { ...errorResponse, description: 'A photo of this box is waiting already, or the box has one' },
        413: { ...errorResponse, description: 'The body is over the limit' },
        429: { ...errorResponse, description: "Burst limit, or today's allowance is spent" },
        501: noBucket,
        502: { ...errorResponse, description: 'The bucket refused the photo; nothing was kept' },
        ...commonErrors,
      },
    },
    config: sendRateLimit,
    preParsing: [fastify.authenticatePharmacist, licensedSender],
  }, async (request, reply) => {
    if (!bucketName) return reply.code(501).send({ success: false, error: NO_BUCKET_WORDS });
    const image = stripJpegMetadata(Buffer.from(request.body.image, 'base64'));
    if (!image) return reply.code(400).send({ success: false, error: 'That file is not a JPEG photo.' });
    const { submissionId } = await submitPhoto(fastify.pg, await getBucket(bucketName), {
      ref: request.body.ref, userId: request.appUser.user_id, image, dailyMax: config.photos.dailyMax, log: request.log,
    });
    return reply.code(201).send({ success: true, data: { submissionId, status: 'pending' } });
  });

  fastify.get('/api/me/photo-submissions', {
    schema: {
      tags: ['Account'],
      summary: 'The box photos I have sent, newest first, with what became of each',
      security: [{ bearerAuth: [] }],
      response: {
        200: dataResponse({
          type: 'array',
          items: {
            type: 'object',
            properties: {
              submissionId: { type: 'integer' },
              ref,
              brand: { ...nullableString, description: 'null: this registration has left the register' },
              presentation: nullableString,
              status,
              reason: { ...nullableString, description: 'Why it was not used, when the administrator gave a reason' },
              submittedAt: { type: 'string', format: 'date-time' },
            },
          },
        }),
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request) => ({ success: true, data: await listOwnSubmissions(fastify.pg, request.appUser.user_id) }));

  // Plain authenticate, not the professional's: someone whose access has ended can still take a photo back.
  fastify.delete('/api/me/photo-submissions/:id', {
    schema: {
      tags: ['Account'],
      summary: 'Withdraw a photo I sent that is still waiting: its image is deleted at once',
      description: 'Only the sender, and only while the photo is waiting; one already reviewed answers 409.',
      security: [{ bearerAuth: [] }],
      params: idParams,
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        404: { ...notFound, description: 'No such photo, or it is not mine' },
        409: { ...errorResponse, description: 'It has already been reviewed' },
        501: noBucket,
        502: { ...errorResponse, description: 'The bucket could not delete the image; the photo is still waiting' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request, reply) => {
    if (!bucketName) return reply.code(501).send({ success: false, error: NO_BUCKET_WORDS });
    await withdrawSubmission(fastify.pg, await getBucket(bucketName), {
      submissionId: request.params.id, userId: request.appUser.user_id, log: request.log,
    });
    return { success: true };
  });

  fastify.get('/api/admin/photo-submissions', {
    schema: {
      tags: ['Admin'],
      summary: 'Box photos waiting for review, oldest first, with who sent each (administrator only)',
      security: [{ bearerAuth: [] }],
      response: {
        200: dataResponse({
          type: 'array',
          items: {
            type: 'object',
            properties: {
              submissionId: { type: 'integer' },
              ref,
              brand: { ...nullableString, description: 'null: this registration has left the register' },
              productId: { type: ['integer', 'null'] },
              presentation: nullableString,
              submittedAt: { type: 'string', format: 'date-time' },
              fullName: nullableString,
              profession: nullableString,
              licenceNo: nullableString,
            },
          },
        }),
        403: forbidden,
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async () => ({ success: true, data: await listWaitingSubmissions(fastify.pg) }));

  fastify.get('/api/admin/photo-submissions/:id/image', {
    schema: {
      tags: ['Admin'],
      summary: 'A waiting photo itself, as base64 (administrator only)',
      security: [{ bearerAuth: [] }],
      params: idParams,
      response: {
        200: dataResponse({ type: 'object', properties: { image: { type: 'string', description: 'A JPEG, base64' } } }),
        403: forbidden,
        404: { ...notFound, description: 'No such photo, or its image has been deleted' },
        501: noBucket,
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request, reply) => {
    if (!bucketName) return reply.code(501).send({ success: false, error: NO_BUCKET_WORDS });
    const image = await submissionImage(fastify.pg, await getBucket(bucketName), request.params.id);
    return { success: true, data: { image: image.toString('base64') } };
  });

  const decisionErrors = {
    403: forbidden,
    404: { ...notFound, description: 'No such photo' },
    409: { ...errorResponse, description: 'It has already been reviewed' },
    501: noBucket,
    ...commonErrors,
  };

  fastify.post('/api/admin/photo-submissions/:id/approve', {
    schema: {
      tags: ['Admin'],
      summary: "Approve a waiting photo: it becomes the box's photo, credited to a MedGuard contributor (administrator only)",
      description: 'Replaces any photo the box has. The sender is never named: the credit is "Photo: MedGuard contributor", '
        + 'and the administrator is recorded as the uploader.',
      security: [{ bearerAuth: [] }],
      params: idParams,
      response: {
        200: dataResponse({
          type: 'object',
          properties: { ref, url: { type: 'string' }, credit: { type: 'string' }, uploadedAt: { type: 'string', format: 'date-time' } },
        }),
        ...decisionErrors,
        502: { ...errorResponse, description: 'The bucket could not copy the photo; it is still waiting' },
      },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request, reply) => {
    if (!bucketName) return reply.code(501).send({ success: false, error: NO_BUCKET_WORDS });
    const published = await approveSubmission(fastify.pg, await getBucket(bucketName), {
      submissionId: request.params.id, adminUid: request.user.uid, log: request.log,
    });
    return {
      success: true,
      data: { ref: published.ref, url: photoUrl(bucketName, published.object_path), credit: published.credit, uploadedAt: published.uploaded_at },
    };
  });

  fastify.post('/api/admin/photo-submissions/:id/reject', {
    schema: {
      tags: ['Admin'],
      summary: 'Reject a waiting photo: its image is deleted at once (administrator only)',
      description: 'The sender sees the reason, if one is given, beside the photo on their account.',
      security: [{ bearerAuth: [] }],
      params: idParams,
      body: { type: 'object', properties: { reason: { type: 'string', maxLength: 200, description: 'Shown to the sender' } } },
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        400: refused,
        ...decisionErrors,
        502: { ...errorResponse, description: 'The bucket could not delete the image; the photo is still waiting' },
      },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request, reply) => {
    if (!bucketName) return reply.code(501).send({ success: false, error: NO_BUCKET_WORDS });
    await rejectSubmission(fastify.pg, await getBucket(bucketName), {
      submissionId: request.params.id, reason: request.body?.reason ?? null, adminUid: request.user.uid, log: request.log,
    });
    return { success: true };
  });
}

export default routes;
