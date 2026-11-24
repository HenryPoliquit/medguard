// Login/logout are handled by Firebase Auth on the client; the server only
// verifies ID tokens. This route echoes the decoded token for the current user.
import config from '../config/index.js';
import { getPharmacistApplication } from '../services/users.js';
import { countPending } from '../services/admin.js';
import { canSendPhotos } from '../services/photoSubmissions.js';
import { commonErrors, nullableString } from './schemas.js';

async function routes(fastify, { bucketName = config.photos.bucket } = {}) {
  // GET /api/auth/me — validate the Firebase ID token and return the user claims.
  fastify.get('/api/auth/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Who am I',
      description:
        'Verifies the Firebase ID token and echoes the caller\'s claims. Firebase tokens only — '
        + 'the service key is not accepted here, since this answers a question about a user.',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            user: {
              type: 'object',
              properties: {
                uid: { type: 'string' },
                email: nullableString,
                name: nullableString,
                role: { type: 'string', enum: ['patient', 'pharmacist'] },
                pharmacistStatus: nullableString,
                decisionReason: { ...nullableString, description: 'Why an application was not approved, when the administrator gave a reason' },
                profession: { ...nullableString, description: 'doctor, nurse or pharmacist, once an application is approved; null for access by work-email domain' },
                isAdmin: { type: 'boolean', description: 'The site administrator: offers the admin page' },
                pendingApplications: { type: 'integer', description: 'The administrator only: applications waiting' },
                canSendPhotos: { type: 'boolean', description: 'A professional with an approved PRC licence number: may send box photos for review' },
              },
            },
          },
        },
        ...commonErrors,
      },
    },
    preValidation: [fastify.authenticate],
  }, async (request) => {
    const { uid, email, name } = request.user;
    // `role` is what the SPA routes on: pharmacists get /check and /ask, patients get
    // the dashboard. It comes from the account row, not from a token claim, so it is
    // the same value the API enforces with rather than a second copy that can drift.
    // pharmacistStatus is null when they have never applied, so the dashboard can
    // tell "apply for access" from "your application is being reviewed".
    const application = await getPharmacistApplication(fastify.pg, request.appUser.user_id);
    return {
      success: true,
      user: {
        uid,
        email,
        name: name || null,
        role: request.appUser.role,
        pharmacistStatus: application ? application.status : null,
        decisionReason: application?.status === 'rejected' ? (application.decision_reason ?? null) : null,
        profession: application?.status === 'approved' ? (application.profession ?? null) : null,
        isAdmin: request.isAdmin === true,
        ...(request.isAdmin === true ? { pendingApplications: await countPending(fastify.pg) } : {}),
        // As POST /api/me/photo-submissions decides it: a bucket (it answers 501 without one), the
        // professional tier, then the licence.
        canSendPhotos: Boolean(bucketName) && request.appUser.role === 'pharmacist'
          && canSendPhotos(application, request.appUser.email, config.photos.blockedDomains),
      },
    };
  });
}

export default routes;