// Login/logout are handled by Firebase Auth on the client; the server only
// verifies ID tokens. This route echoes the decoded token for the current user.
async function routes(fastify) {
  // GET /api/auth/me — validate the Firebase ID token and return the user claims.
  fastify.get('/api/auth/me', { preHandler: [fastify.authenticate] }, async (request) => {
    const { uid, email, name } = request.user;
    return { success: true, user: { uid, email, name: name || null } };
  });
}

module.exports = routes;
