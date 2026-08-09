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
    return { success: true, user: { uid, email, name: name || null } };
  });
}

export default routes;