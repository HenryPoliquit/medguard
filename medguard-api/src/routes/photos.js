import config from '../config/index.js';
import {
  photoUrl, isJpeg, defaultGetBucket, listPhotos, listPhotosForAdmin, savePhoto, removePhoto,
} from '../services/photos.js';
import { publicRateLimit } from './public.js';
import { commonErrors, errorResponse, refused, nullableString, notFound } from './schemas.js';

// Box photos (docs/audit/2026-11-05-medicine-photos-plan.md). The public list is identity only: a
// photo of a box, by its registration number. It stays apart from the product record because
// medguard-mcp passes that record's registrations to the model, and a photo is nothing the agent
// needs. Writes are the administrator's. The response schemas are the boundary of what leaves.
const forbidden = { ...errorResponse, description: 'Not the site administrator' };
export const noBucket = { ...errorResponse, description: 'No photo bucket is configured on this deployment' };
export const NO_BUCKET_WORDS = 'Photos are not enabled on this deployment. PHOTOS_BUCKET is not configured.';

const ref = { type: 'string', minLength: 1, maxLength: 64, description: 'A Philippine or Singapore registration number' };
const url = { type: 'string', description: 'The image, public in the bucket' };

const dataResponse = (data) => ({ type: 'object', properties: { success: { type: 'boolean' }, data } });

async function routes(fastify, { bucketName = config.photos.bucket, getBucket = defaultGetBucket } = {}) {
  fastify.get('/api/public/photos', {
    schema: {
      tags: ['Public'],
      summary: 'Every box photo, by registration number (no auth)',
      response: {
        200: dataResponse({
          type: 'array',
          items: { type: 'object', properties: { ref, url, credit: { type: 'string' } } },
        }),
        ...commonErrors,
      },
    },
    config: publicRateLimit,
  }, async () => ({ success: true, data: bucketName ? await listPhotos(fastify.pg, bucketName) : [] }));

  fastify.get('/api/admin/photos', {
    schema: {
      tags: ['Admin'],
      summary: 'Every box photo with its box, newest first (administrator only)',
      security: [{ bearerAuth: [] }],
      response: {
        200: dataResponse({
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ref,
              url,
              credit: { type: 'string' },
              uploadedAt: { type: 'string', format: 'date-time' },
              brand: { ...nullableString, description: 'null: this registration has left the register' },
              productId: { type: ['integer', 'null'] },
              presentation: nullableString,
            },
          },
        }),
        403: forbidden,
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async () => ({ success: true, data: bucketName ? await listPhotosForAdmin(fastify.pg, bucketName) : [] }));

  fastify.post('/api/admin/photos', {
    bodyLimit: 3145728,
    schema: {
      tags: ['Admin'],
      summary: "Add or replace a box's photo (administrator only)",
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['ref', 'credit', 'image'],
        properties: {
          ref,
          credit: { type: 'string', minLength: 3, maxLength: 200 },
          image: { type: 'string', minLength: 1, maxLength: 2800000, description: 'A JPEG, base64' },
        },
      },
      response: {
        200: dataResponse({
          type: 'object',
          properties: { ref, url, credit: { type: 'string' }, uploadedAt: { type: 'string', format: 'date-time' } },
        }),
        400: refused,
        403: forbidden,
        404: notFound,
        413: { ...errorResponse, description: 'The body is over the limit' },
        501: noBucket,
        502: { ...errorResponse, description: 'The bucket refused the photo; nothing changed' },
        ...commonErrors,
      },
    },
    // preParsing, unlike the other admin routes: a stranger is refused before a 3 MB body is read.
    // Not onRequest, whose hooks run ahead of the rate limit, so a refusal there is never counted.
    preParsing: [fastify.authenticateAdmin],
  }, async (request, reply) => {
    if (!bucketName) return reply.code(501).send({ success: false, error: NO_BUCKET_WORDS });
    const image = Buffer.from(request.body.image, 'base64');
    if (!isJpeg(image)) return reply.code(400).send({ success: false, error: 'This file is not a JPEG.' });
    const saved = await savePhoto(fastify.pg, await getBucket(bucketName), {
      ref: request.body.ref, credit: request.body.credit, image, adminUid: request.user.uid, log: request.log,
    });
    if (!saved) {
      return reply.code(404).send({ success: false, error: 'That number is not a Philippine or Singapore registration.' });
    }
    return {
      success: true,
      data: { ref: saved.ref, url: photoUrl(bucketName, saved.object_path), credit: saved.credit, uploadedAt: saved.uploaded_at },
    };
  });

  fastify.delete('/api/admin/photos', {
    schema: {
      tags: ['Admin'],
      summary: "Remove a box's photo (administrator only)",
      security: [{ bearerAuth: [] }],
      querystring: { type: 'object', required: ['ref'], properties: { ref } },
      response: {
        200: { type: 'object', properties: { success: { type: 'boolean' } } },
        403: forbidden,
        404: notFound,
        501: noBucket,
        502: { ...errorResponse, description: 'The bucket could not delete the photo; nothing changed' },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticateAdmin],
  }, async (request, reply) => {
    if (!bucketName) return reply.code(501).send({ success: false, error: NO_BUCKET_WORDS });
    const removed = await removePhoto(fastify.pg, await getBucket(bucketName), { ref: request.query.ref, log: request.log });
    if (!removed) return reply.code(404).send({ success: false, error: 'This box has no photo.' });
    return { success: true };
  });
}

export default routes;
