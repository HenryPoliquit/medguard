// Login/logout are handled by Firebase Auth on the client; the server only
// verifies ID tokens. This route echoes the decoded token for the current user.
import { commonErrors, nullableString } from './schemas.js';

async function routes(fastify) {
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
              },
            },
          },
        },
        ...commonErrors,
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { uid, email, name } = request.user;
    // `role` is what the SPA routes on: pharmacists get /check and /ask, patients get
    // the dashboard. It comes from the account row, not from a token claim, so it is
    // the same value the API enforces with rather than a second copy that can drift.
    return {
      success: true,
      user: { uid, email, name: name || null, role: request.appUser.role },
    };
  });
}

export default routes;